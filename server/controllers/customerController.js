const mongoose = require("mongoose");
const Customer = require("../models/Customer");
const Task = require("../models/Task");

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

// Employees only see customers linked to a task assigned to them.
// Returns null for Admin/Manager, meaning "no restriction".
const employeeCustomerIds = async (user) => {
    if (user.user_systemRole !== "Employee") return null;
    return Task.distinct("task_customer", {
        task_assignedTo: user._id,
        task_customer: { $ne: null }
    });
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
            .populate("customer_updatedBy", "user_firstName user_lastName");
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

module.exports = { createCustomer, listCustomers, getCustomer, updateCustomer };
