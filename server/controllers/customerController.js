const mongoose = require("mongoose");
const Customer = require("../models/Customer");
const User = require("../models/User");
const { customerIdsOfEmployee } = require("../services/customerAccess");

// Fields a client is allowed to set. Anything else in req.body (createdBy,
// _id, timestamps...) is ignored, so nobody can forge who created a record.
const EDITABLE_FIELDS = [
    "customer_companyName",
    "customer_contactName",
    "customer_contactEmail",
    "customer_contactPhone",
    "customer_status",
    "customer_notes"
];

const pickEditable = (body = {}) =>
    EDITABLE_FIELDS.reduce((picked, field) => {
        if (body[field] !== undefined) picked[field] = body[field];
        return picked;
    }, {});

// Turn a Mongoose validation error into { field: message } for the frontend.
const validationErrors = (error) =>
    Object.fromEntries(Object.entries(error.errors).map(([field, err]) => [field, err.message]));

// Escape user input before putting it in a regex, so "a.*" is searched literally.
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Employees only see their own customers (see services/customerAccess.js).
// Returns null for Admin/Manager, meaning "no restriction".
const employeeCustomerIds = async (user) => {
    if (user.user_systemRole !== "Employee") return null;
    return customerIdsOfEmployee(user._id);
};

// Who may be on a customer's team. Invited people are allowed, so the team can be
// ready before their first login. The customer sees them once they are active.
const TEAM_ROLES = ["Manager", "Employee"];
const TEAM_STATUSES = ["Active", "Invited"];
const MAX_TEAM_SIZE = 50;

const TEAM = {
    path: "customer_team",
    select: "user_firstName user_lastName user_email user_designation user_systemRole user_accountStatus"
};

const createCustomer = async (req, res) => {
    try {
        const customer = await Customer.create({
            ...pickEditable(req.body),
            customer_createdBy: req.user._id
        });
        return res.status(201).json({ message: "Customer created.", customer });
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({ message: "Customer details are invalid.", errors: validationErrors(error) });
        }
        return res.status(500).json({ message: "Unable to create customer." });
    }
};

// GET /api/customers?search=acme&status=Active&page=1&limit=20
const listCustomers = async (req, res) => {
    try {
        const filter = {};

        const { search, status } = req.query;
        if (typeof status === "string" && status) {
            filter.customer_status = status;
        } else {
            // Archived customers are hidden unless asked for explicitly.
            filter.customer_status = { $ne: "Archived" };
        }
        if (typeof search === "string" && search.trim()) {
            const pattern = new RegExp(escapeRegex(search.trim().slice(0, 100)), "i");
            filter.$or = [
                { customer_companyName: pattern },
                { customer_contactName: pattern },
                { customer_contactEmail: pattern }
            ];
        }

        const allowedIds = await employeeCustomerIds(req.user);
        if (allowedIds) filter._id = { $in: allowedIds };

        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);

        const [customers, total] = await Promise.all([
            Customer.find(filter)
                .select("-customer_team") // only the page of one customer needs the team
                .sort({ customer_updatedAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .populate("customer_createdBy", "user_firstName user_lastName"),
            Customer.countDocuments(filter)
        ]);

        return res.status(200).json({
            customers,
            pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
        });
    } catch (error) {
        return res.status(500).json({ message: "Unable to load customers." });
    }
};

const getCustomer = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({ message: "Invalid customer id." });
        }

        // An Employee asking for an unrelated customer gets the same 404 as a
        // missing one, so they cannot discover which customers exist.
        const allowedIds = await employeeCustomerIds(req.user);
        if (allowedIds && !allowedIds.some((allowedId) => allowedId.equals(id))) {
            return res.status(404).json({ message: "Customer not found." });
        }

        const customer = await Customer.findById(id)
            .populate("customer_createdBy", "user_firstName user_lastName")
            .populate("customer_updatedBy", "user_firstName user_lastName")
            .populate(TEAM);
        if (!customer) return res.status(404).json({ message: "Customer not found." });

        return res.status(200).json({ customer });
    } catch (error) {
        return res.status(500).json({ message: "Unable to load customer." });
    }
};

// PATCH: send only the fields that change. Archiving is an update of
// customer_status to "Archived"; customers are never hard-deleted.
const updateCustomer = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({ message: "Invalid customer id." });
        }

        const changes = pickEditable(req.body);
        if (Object.keys(changes).length === 0) {
            return res.status(400).json({ message: "No editable fields were provided." });
        }

        const customer = await Customer.findById(id);
        if (!customer) return res.status(404).json({ message: "Customer not found." });

        // Load, change, save: save() runs every schema validator.
        Object.assign(customer, changes);
        customer.customer_updatedBy = req.user._id;
        await customer.save();

        return res.status(200).json({ message: "Customer updated.", customer });
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({ message: "Customer details are invalid.", errors: validationErrors(error) });
        }
        return res.status(500).json({ message: "Unable to update customer." });
    }
};

// Returns an error message, or null when all these people may join the team.
const checkNewMembers = async (userIds) => {
    const people = await User.find({ _id: { $in: userIds } })
        .select("user_firstName user_lastName user_systemRole user_accountStatus");
    if (people.length !== userIds.length) return "One of the chosen people does not exist.";

    for (const person of people) {
        const name = `${person.user_firstName} ${person.user_lastName}`;
        if (!TEAM_ROLES.includes(person.user_systemRole)) {
            return `${name} is not a Manager or an Employee.`;
        }
        if (!TEAM_STATUSES.includes(person.user_accountStatus)) {
            return `${name} has a deactivated or suspended account.`;
        }
    }
    return null;
};

// PUT /api/customers/:id/team  { memberIds: ["<user id>", ...] }
// Send the complete team every time: the new list replaces the old one, and an
// empty list removes everyone.
const updateCustomerTeam = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({ message: "Invalid customer id." });
        }

        const { memberIds } = req.body;
        if (!Array.isArray(memberIds) || !memberIds.every((memberId) => mongoose.isObjectIdOrHexString(memberId))) {
            return res.status(400).json({ message: "memberIds must be a list of user ids." });
        }
        // A Set keeps each value once, so nobody can be on the team twice.
        const teamIds = [...new Set(memberIds.map((memberId) => memberId.toLowerCase()))];
        if (teamIds.length > MAX_TEAM_SIZE) {
            return res.status(400).json({ message: `A team can have at most ${MAX_TEAM_SIZE} people.` });
        }

        const customer = await Customer.findById(id);
        if (!customer) return res.status(404).json({ message: "Customer not found." });
        if (customer.customer_status === "Archived") {
            return res.status(400).json({ message: "The team of an archived customer cannot be changed." });
        }

        // Only check people who are new. Someone suspended after joining must not
        // block the Admin from changing the rest of the team.
        const currentIds = customer.customer_team.map(String);
        const memberError = await checkNewMembers(teamIds.filter((teamId) => !currentIds.includes(teamId)));
        if (memberError) return res.status(400).json({ message: memberError });

        customer.customer_team = teamIds;
        customer.customer_updatedBy = req.user._id;
        await customer.save();

        await customer.populate(TEAM);
        return res.status(200).json({ message: "Team updated.", team: customer.customer_team });
    } catch (error) {
        console.error("Update customer team error:", error.message);
        return res.status(500).json({ message: "Unable to update the team." });
    }
};

// GET /api/customers/my-team, for customer logins only. The company comes from the
// login itself, never from the request, so nobody can ask for another company's team.
const getMyTeam = async (req, res) => {
    try {
        const customer = await Customer.findOne({
            _id: req.user.user_customer,
            customer_status: { $ne: "Archived" }
        }).populate({
            ...TEAM,
            match: { user_accountStatus: "Active", user_systemRole: { $in: TEAM_ROLES } }
        });

        // Only these fields leave the server. Notes and account statuses stay internal.
        const team = (customer?.customer_team || [])
            .map((person) => ({
                user_id: person.user_id,
                user_firstName: person.user_firstName,
                user_lastName: person.user_lastName,
                user_email: person.user_email,
                user_designation: person.user_designation,
                user_systemRole: person.user_systemRole
            }))
            // Managers first, then by name.
            .sort((a, b) =>
                TEAM_ROLES.indexOf(a.user_systemRole) - TEAM_ROLES.indexOf(b.user_systemRole) ||
                a.user_firstName.localeCompare(b.user_firstName)
            );

        return res.status(200).json({ team });
    } catch (error) {
        console.error("Load my team error:", error.message);
        return res.status(500).json({ message: "Unable to load your team." });
    }
};

module.exports = { createCustomer, listCustomers, getCustomer, updateCustomer, updateCustomerTeam, getMyTeam };
