const mongoose = require("mongoose");
const ReportingRelationship = require("../models/ReportingRelationship");
const User = require("../models/User");
const { checkNewRelationship, wouldCreateCircle, getReports } = require("../services/reportingService");

// Fields an Admin may send. Status, createdBy and updatedBy are set by the server.
const CREATE_FIELDS = [
    "reporting_employeeId",
    "reporting_managerId",
    "reporting_relationshipType",
    "reporting_department",
    "reporting_projectId",
    "reporting_effectiveFrom"
];
// The two people cannot be edited: deactivate the link and create a new one.
const EDITABLE_FIELDS = [
    "reporting_relationshipType",
    "reporting_department",
    "reporting_projectId",
    "reporting_effectiveFrom"
];

const pickFields = (body, fields) =>
    fields.reduce((picked, field) => {
        if (body && body[field] !== undefined) picked[field] = body[field];
        return picked;
    }, {});

const validationErrors = (error) =>
    Object.fromEntries(Object.entries(error.errors).map(([field, err]) => [field, err.message]));

// Only safe user fields are returned, never password or token fields.
const PERSON_FIELDS = "user_firstName user_lastName user_email user_designation user_department user_systemRole user_accountStatus";
const POPULATE = [
    { path: "reporting_employeeId", select: PERSON_FIELDS },
    { path: "reporting_managerId", select: PERSON_FIELDS },
    { path: "reporting_createdBy", select: "user_firstName user_lastName" },
    { path: "reporting_updatedBy", select: "user_firstName user_lastName" }
];

// Turns known errors into 400 or 409. Anything unexpected becomes a 500.
const sendError = (res, error, fallbackMessage) => {
    if (error.name === "ValidationError") {
        return res.status(400).json({
            message: "Reporting relationship details are invalid.",
            errors: validationErrors(error)
        });
    }
    // 11000 = a unique index blocked the save.
    if (error.code === 11000) {
        const message = error.message.includes("unique_active_primary_manager")
            ? "This employee already has an active Primary manager."
            : "This employee already reports to this manager.";
        return res.status(409).json({ message });
    }
    console.error(error);
    return res.status(500).json({ message: fallbackMessage });
};

// POST /api/reporting-relationships (Admin)
const createRelationship = async (req, res) => {
    try {
        const fields = pickFields(req.body, CREATE_FIELDS);

        const problem = await checkNewRelationship({
            employeeId: fields.reporting_employeeId,
            managerId: fields.reporting_managerId,
            relationshipType: fields.reporting_relationshipType
        });
        if (problem) return res.status(problem.status).json({ message: problem.message });

        const relationship = await ReportingRelationship.create({
            ...fields,
            reporting_createdBy: req.user._id
        });

        // Two Admins could save opposite links at the same moment, and both would
        // pass the check above. So check again now that the link is saved, and
        // remove it if a circle appeared (or if this second check itself fails).
        let safeToKeep = false;
        try {
            safeToKeep = !(await wouldCreateCircle(
                relationship.reporting_employeeId,
                relationship.reporting_managerId
            ));
        } finally {
            if (!safeToKeep) await ReportingRelationship.deleteOne({ _id: relationship._id });
        }
        if (!safeToKeep) {
            return res.status(409).json({ message: "This would create a circular reporting structure." });
        }

        await relationship.populate(POPULATE);
        return res.status(201).json({ message: "Reporting relationship created.", relationship });
    } catch (error) {
        return sendError(res, error, "Unable to create reporting relationship.");
    }
};

// Admins see every link. Managers see only links they are part of,
// either as the manager or as the person reporting.
const visibleTo = (user) =>
    user.user_systemRole === "Admin"
        ? {}
        : { $or: [{ reporting_managerId: user._id }, { reporting_employeeId: user._id }] };

// GET /api/reporting-relationships?employeeId=<id>&managerId=<id>
//     &type=Primary&status=Active&page=1&limit=20
const listRelationships = async (req, res) => {
    try {
        const { employeeId, managerId, type, status } = req.query;
        const filter = visibleTo(req.user);

        if (employeeId) {
            if (!mongoose.isObjectIdOrHexString(employeeId)) {
                return res.status(400).json({ message: "Invalid employeeId." });
            }
            filter.reporting_employeeId = employeeId;
        }
        if (managerId) {
            if (!mongoose.isObjectIdOrHexString(managerId)) {
                return res.status(400).json({ message: "Invalid managerId." });
            }
            filter.reporting_managerId = managerId;
        }
        if (type) {
            if (!["Primary", "Functional"].includes(type)) {
                return res.status(400).json({ message: "type must be Primary or Functional." });
            }
            filter.reporting_relationshipType = type;
        }
        if (status) {
            if (!["Active", "Inactive"].includes(status)) {
                return res.status(400).json({ message: "status must be Active or Inactive." });
            }
            filter.reporting_status = status;
        }

        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);

        const [relationships, total] = await Promise.all([
            ReportingRelationship.find(filter)
                .sort({ reporting_createdAt: -1, _id: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .populate(POPULATE),
            ReportingRelationship.countDocuments(filter)
        ]);

        return res.status(200).json({
            relationships,
            pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
        });
    } catch (error) {
        return sendError(res, error, "Unable to load reporting relationships.");
    }
};

// GET /api/reporting-relationships/reports?scope=all&page=1&limit=20
// scope: all (default), direct or indirect.
// Managers always get their own team. Admins choose whose team with managerId=<id>.
const listReports = async (req, res) => {
    try {
        const { managerId, scope = "all" } = req.query;
        if (!["all", "direct", "indirect"].includes(scope)) {
            return res.status(400).json({ message: "scope must be all, direct or indirect." });
        }

        let teamOwnerId = req.user._id;
        if (req.user.user_systemRole === "Admin") {
            if (!mongoose.isObjectIdOrHexString(managerId)) {
                return res.status(400).json({ message: "Admins must send a valid managerId." });
            }
            teamOwnerId = managerId;
        } else if (managerId && managerId !== req.user._id.toString()) {
            return res.status(403).json({ message: "Managers can only view their own team." });
        }

        const reports = (await getReports(teamOwnerId)).filter(({ level }) => {
            if (scope === "direct") return level === 1;
            if (scope === "indirect") return level > 1;
            return true;
        });
        const levelById = new Map(reports.map(({ userId, level }) => [userId.toString(), level]));
        const filter = { _id: { $in: reports.map(({ userId }) => userId) } };

        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);

        const [users, total] = await Promise.all([
            User.find(filter)
                .select(PERSON_FIELDS)
                .sort({ user_firstName: 1, user_lastName: 1, _id: 1 })
                .skip((page - 1) * limit)
                .limit(limit),
            User.countDocuments(filter)
        ]);

        return res.status(200).json({
            // reporting_level: 1 = direct report, 2 or more = indirect.
            reports: users.map((user) => ({ ...user.toJSON(), reporting_level: levelById.get(user.id) })),
            pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
        });
    } catch (error) {
        return sendError(res, error, "Unable to load reports.");
    }
};

// Loads a link the current user may see, or sends the error response.
const loadVisibleRelationship = async (req, res) => {
    const { id } = req.params;
    if (!mongoose.isObjectIdOrHexString(id)) {
        res.status(400).json({ message: "Invalid reporting relationship id." });
        return null;
    }
    const relationship = await ReportingRelationship.findOne({ _id: id, ...visibleTo(req.user) });
    // Same 404 for "missing" and "not yours", so Managers can't probe other links.
    if (!relationship) {
        res.status(404).json({ message: "Reporting relationship not found." });
        return null;
    }
    return relationship;
};

// GET /api/reporting-relationships/:id
const getRelationship = async (req, res) => {
    try {
        const relationship = await loadVisibleRelationship(req, res);
        if (!relationship) return;
        await relationship.populate(POPULATE);
        return res.status(200).json({ relationship });
    } catch (error) {
        return sendError(res, error, "Unable to load reporting relationship.");
    }
};

// PATCH /api/reporting-relationships/:id (Admin): send only the fields that change.
const updateRelationship = async (req, res) => {
    try {
        const relationship = await loadVisibleRelationship(req, res);
        if (!relationship) return;

        // Say so clearly instead of silently ignoring fields that can't be changed here.
        const blocked = Object.keys(req.body || {}).filter((field) => !EDITABLE_FIELDS.includes(field));
        if (blocked.length) {
            return res.status(400).json({
                message: `These fields cannot be changed here: ${blocked.join(", ")}. To change the people, deactivate this relationship and create a new one.`
            });
        }

        const changes = pickFields(req.body, EDITABLE_FIELDS);
        if (Object.keys(changes).length === 0) {
            return res.status(400).json({ message: "No editable fields were provided." });
        }
        if (relationship.reporting_status === "Inactive") {
            return res.status(409).json({ message: "An inactive relationship is history and cannot be edited." });
        }

        Object.assign(relationship, changes);
        relationship.reporting_updatedBy = req.user._id;
        // save(), not updateOne(), so the model's rules run.
        await relationship.save();
        await relationship.populate(POPULATE);
        return res.status(200).json({ message: "Reporting relationship updated.", relationship });
    } catch (error) {
        return sendError(res, error, "Unable to update reporting relationship.");
    }
};

// PATCH /api/reporting-relationships/:id/deactivate (Admin): no body needed.
// Only the link is switched off. The employee's account is not touched.
const deactivateRelationship = async (req, res) => {
    try {
        const relationship = await loadVisibleRelationship(req, res);
        if (!relationship) return;
        if (relationship.reporting_status === "Inactive") {
            return res.status(409).json({ message: "This relationship is already inactive." });
        }

        relationship.reporting_status = "Inactive"; // the model fills in the end date
        relationship.reporting_updatedBy = req.user._id;
        await relationship.save();
        await relationship.populate(POPULATE);
        return res.status(200).json({ message: "Reporting relationship deactivated.", relationship });
    } catch (error) {
        return sendError(res, error, "Unable to deactivate reporting relationship.");
    }
};

module.exports = {
    createRelationship,
    listRelationships,
    listReports,
    getRelationship,
    updateRelationship,
    deactivateRelationship
};
