const mongoose = require("mongoose");
const Task = require("../models/Task");
const User = require("../models/User");
const Customer = require("../models/Customer");
const { getReports, reportsTo } = require("../services/reportingService");

// Fields Admins and Managers may set. createdBy/updatedBy are set by the server.
const EDITABLE_FIELDS = [
    "task_title",
    "task_description",
    "task_status",
    "task_priority",
    "task_dueDate",
    "task_assignedTo",
    "task_customer"
];

// Employees may only move their own task through these statuses.
const EMPLOYEE_STATUSES = ["To Do", "In Progress", "Completed"];

const pickFields = (body = {}, fields) =>
    fields.reduce((picked, field) => {
        if (body[field] !== undefined) picked[field] = body[field];
        return picked;
    }, {});

const validationErrors = (error) =>
    Object.fromEntries(Object.entries(error.errors).map(([field, err]) => [field, err.message]));

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const isEmployee = (user) => user.user_systemRole === "Employee";
const isManager = (user) => user.user_systemRole === "Manager";

// Which tasks may this user see? Returned as a MongoDB filter.
// Admin: all. Employee: assigned to them. Manager: tasks they created, plus
// tasks assigned to them or to anyone in their team (direct or indirect).
const visibleTasks = async (user) => {
    if (isEmployee(user)) return { task_assignedTo: user._id };
    if (isManager(user)) {
        const reports = await getReports(user._id);
        const team = [user._id, ...reports.map(({ userId }) => userId)];
        return { $or: [{ task_createdBy: user._id }, { task_assignedTo: { $in: team } }] };
    }
    return {};
};

// Managers may only assign tasks to themselves or their team. null = unassign.
const canAssignTo = async (user, assigneeId) => {
    if (!isManager(user) || assigneeId === undefined || assigneeId === null) return true;
    if (!mongoose.isObjectIdOrHexString(assigneeId)) return true; // checkReferences reports bad ids
    return user._id.equals(assigneeId) || reportsTo(assigneeId, user._id);
};
const ASSIGN_ERROR = "You can only assign tasks to yourself or to people in your team.";

const POPULATE = [
    { path: "task_assignedTo", select: "user_firstName user_lastName user_email" },
    { path: "task_customer", select: "customer_companyName customer_status" },
    { path: "task_createdBy", select: "user_firstName user_lastName" },
    { path: "task_updatedBy", select: "user_firstName user_lastName" }
];

// The Task model only stores ids; it does not check that they point to real
// records (your testTasks.js showed this). So we check here, before saving.
// Returns an error message, or null when the references are fine.
const checkReferences = async ({ task_assignedTo, task_customer }) => {
    if (task_assignedTo !== undefined && task_assignedTo !== null) {
        if (!mongoose.isValidObjectId(task_assignedTo)) return "task_assignedTo is not a valid user id.";
        const assignee = await User.findById(task_assignedTo).select("user_accountStatus user_systemRole");
        if (!assignee) return "The assigned user does not exist.";
        if (assignee.user_systemRole === "Customer") return "Tasks cannot be assigned to a customer login.";
        if (assignee.user_accountStatus !== "Active") return "Tasks can only be assigned to active users.";
    }
    if (task_customer !== undefined && task_customer !== null) {
        if (!mongoose.isValidObjectId(task_customer)) return "task_customer is not a valid customer id.";
        const customer = await Customer.findById(task_customer).select("customer_status");
        if (!customer) return "The linked customer does not exist.";
        if (customer.customer_status === "Archived") return "Tasks cannot be linked to an archived customer.";
    }
    return null;
};

const createTask = async (req, res) => {
    try {
        const fields = pickFields(req.body, EDITABLE_FIELDS);

        if (!(await canAssignTo(req.user, fields.task_assignedTo))) {
            return res.status(403).json({ message: ASSIGN_ERROR });
        }
        const referenceError = await checkReferences(fields);
        if (referenceError) return res.status(400).json({ message: referenceError });

        const task = await Task.create({ ...fields, task_createdBy: req.user._id });
        await task.populate(POPULATE);
        return res.status(201).json({ message: "Task created.", task });
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({ message: "Task details are invalid.", errors: validationErrors(error) });
        }
        return res.status(500).json({ message: "Unable to create task." });
    }
};

// GET /api/tasks?status=In Progress&priority=High&assignedTo=<id>&customer=<id>
//               &search=report&dueBefore=2027-01-31&page=1&limit=20
const listTasks = async (req, res) => {
    try {
        const { status, priority, assignedTo, customer, search, dueBefore, dueAfter } = req.query;
        const filter = {};

        if (typeof status === "string" && status) filter.task_status = status;
        if (typeof priority === "string" && priority) filter.task_priority = priority;

        if (typeof customer === "string" && customer) {
            if (!mongoose.isValidObjectId(customer)) return res.status(400).json({ message: "Invalid customer id." });
            filter.task_customer = customer;
        }

        if (typeof assignedTo === "string" && assignedTo) {
            if (assignedTo === "unassigned") filter.task_assignedTo = null;
            else if (assignedTo === "me") filter.task_assignedTo = req.user._id;
            else if (mongoose.isValidObjectId(assignedTo)) filter.task_assignedTo = assignedTo;
            else return res.status(400).json({ message: "Invalid assignedTo value." });
        }

        if (dueBefore || dueAfter) {
            filter.task_dueDate = {};
            if (dueAfter) filter.task_dueDate.$gte = new Date(dueAfter);
            if (dueBefore) filter.task_dueDate.$lte = new Date(dueBefore);
            if (Object.values(filter.task_dueDate).some((date) => isNaN(date))) {
                return res.status(400).json({ message: "dueBefore and dueAfter must be valid dates (YYYY-MM-DD)." });
            }
        }

        if (typeof search === "string" && search.trim()) {
            const pattern = new RegExp(escapeRegex(search.trim().slice(0, 100)), "i");
            filter.$or = [{ task_title: pattern }, { task_description: pattern }];
        }

        // Employees only ever see tasks assigned to them, whatever filters they send.
        if (isEmployee(req.user)) filter.task_assignedTo = req.user._id;
        // Managers: $and means their filters can only narrow what they may see.
        if (isManager(req.user)) filter.$and = [await visibleTasks(req.user)];

        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);

        const [tasks, total] = await Promise.all([
            Task.find(filter)
                .sort({ task_dueDate: 1, task_updatedAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .populate(POPULATE),
            Task.countDocuments(filter)
        ]);

        return res.status(200).json({
            tasks,
            pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
        });
    } catch (error) {
        return res.status(500).json({ message: "Unable to load tasks." });
    }
};

// Loads a task the current user is allowed to see, or sends the error response.
const loadVisibleTask = async (req, res) => {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
        res.status(400).json({ message: "Invalid task id." });
        return null;
    }
    const task = await Task.findOne({ $and: [{ _id: id }, await visibleTasks(req.user)] });
    // Same 404 for "missing" and "not yours", so nobody can probe other tasks.
    if (!task) {
        res.status(404).json({ message: "Task not found." });
        return null;
    }
    return task;
};

const getTask = async (req, res) => {
    try {
        const task = await loadVisibleTask(req, res);
        if (!task) return;
        await task.populate(POPULATE);
        return res.status(200).json({ task });
    } catch (error) {
        return res.status(500).json({ message: "Unable to load task." });
    }
};

// PATCH /api/tasks/:id — send only the fields that change.
// Admin/Manager: any editable field, including assignment (task_assignedTo: null unassigns).
// Managers can only assign within their team.
// Employee: only task_status on their own task, and not "Cancelled".
const updateTask = async (req, res) => {
    try {
        const task = await loadVisibleTask(req, res);
        if (!task) return;

        let changes;
        if (isEmployee(req.user)) {
            const extraFields = Object.keys(req.body || {}).filter((field) => field !== "task_status");
            if (extraFields.length) {
                return res.status(403).json({ message: "Employees can only change the status of their own tasks." });
            }
            if (!EMPLOYEE_STATUSES.includes(req.body.task_status)) {
                return res.status(400).json({ message: `Status must be one of: ${EMPLOYEE_STATUSES.join(", ")}.` });
            }
            changes = { task_status: req.body.task_status };
        } else {
            changes = pickFields(req.body, EDITABLE_FIELDS);
            // Only a NEW assignee is checked, so sending the current one back is fine.
            const sameAssignee = String(changes.task_assignedTo) === String(task.task_assignedTo);
            if (!sameAssignee && !(await canAssignTo(req.user, changes.task_assignedTo))) {
                return res.status(403).json({ message: ASSIGN_ERROR });
            }
            const referenceError = await checkReferences(changes);
            if (referenceError) return res.status(400).json({ message: referenceError });
        }

        if (Object.keys(changes).length === 0) {
            return res.status(400).json({ message: "No editable fields were provided." });
        }

        Object.assign(task, changes);
        task.task_updatedBy = req.user._id;
        await task.save();
        await task.populate(POPULATE);

        return res.status(200).json({ message: "Task updated.", task });
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({ message: "Task details are invalid.", errors: validationErrors(error) });
        }
        return res.status(500).json({ message: "Unable to update task." });
    }
};

module.exports = { createTask, listTasks, getTask, updateTask };
