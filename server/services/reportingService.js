const mongoose = require("mongoose");
const User = require("../models/User");
const ReportingRelationship = require("../models/ReportingRelationship");

// The model checks ONE document at a time. The rules in this file need to look
// at other documents (users and existing links), so they live here instead.

const fullName = (user) => `${user.user_firstName} ${user.user_lastName}`;

// 400 = the request itself is wrong.
// 409 = the request is fine, but it conflicts with links that already exist.
const problem = (status, message) => ({ status, message });

// Rule 1: both ids must point to real users with a suitable role and status.
const checkPeople = (employee, manager) => {
    if (!employee) return problem(400, "The employee does not exist.");
    if (!manager) return problem(400, "The manager does not exist.");

    if (manager.user_systemRole !== "Manager") {
        return problem(400, `${fullName(manager)} does not have the Manager role.`);
    }
    if (manager.user_accountStatus !== "Active") {
        return problem(400, `${fullName(manager)} does not have an active account.`);
    }

    // Managers are allowed here because a Manager can report to another Manager.
    if (!["Employee", "Manager"].includes(employee.user_systemRole)) {
        return problem(400, "Admins cannot be added as someone's report.");
    }
    // Invited is allowed so the reporting line can be ready before the first login.
    if (!["Active", "Invited"].includes(employee.user_accountStatus)) {
        return problem(400, `${fullName(employee)} has a deactivated or suspended account.`);
    }
    return null;
};

// Rule 2: no second active link to the same manager, and only one active Primary.
// The unique indexes also block this. Checking here gives a readable message.
const checkDuplicates = async (employee, manager, relationshipType) => {
    const activeLinks = await ReportingRelationship.find({
        reporting_employeeId: employee._id,
        reporting_status: "Active"
    });

    if (activeLinks.some((link) => link.reporting_managerId.equals(manager._id))) {
        return problem(409, `${fullName(employee)} already reports to ${fullName(manager)}.`);
    }
    if (
        relationshipType === "Primary" &&
        activeLinks.some((link) => link.reporting_relationshipType === "Primary")
    ) {
        return problem(409, `${fullName(employee)} already has an active Primary manager.`);
    }
    return null;
};

// Does this person report to this manager, at any level? Start at the person and
// walk UP through everyone they report to, following active links only.
const reportsTo = async (personId, managerId) => {
    const [result] = await User.aggregate([
        // aggregate() does not convert text to ObjectId the way find() does.
        { $match: { _id: new mongoose.Types.ObjectId(personId) } },
        {
            $graphLookup: {
                from: ReportingRelationship.collection.name,
                startWith: "$_id",
                connectToField: "reporting_employeeId", // find links where this person is the employee
                connectFromField: "reporting_managerId", // then repeat from that link's manager
                restrictSearchWithMatch: { reporting_status: "Active" },
                as: "linksAbove"
            }
        },
        { $project: { linksAbove: 1 } }
    ]);
    if (!result) return false;
    return result.linksAbove.some((link) => link.reporting_managerId.equals(managerId));
};

// Rule 3: no circles. If the new manager already reports to the employee,
// this link would close a circle.
const wouldCreateCircle = (employeeId, managerId) => reportsTo(managerId, employeeId);

// Everyone below a manager. Same idea as reportsTo, but walking DOWN.
// Returns [{ userId, level }], where level 1 = direct report, 2+ = indirect.
const getReports = async (managerId) => {
    const rows = await User.aggregate([
        { $match: { _id: new mongoose.Types.ObjectId(managerId) } },
        {
            $graphLookup: {
                from: ReportingRelationship.collection.name,
                startWith: "$_id",
                connectToField: "reporting_managerId", // find links where this person is the manager
                connectFromField: "reporting_employeeId", // then repeat from that link's employee
                restrictSearchWithMatch: { reporting_status: "Active" },
                depthField: "depth", // 0 for the first step down
                as: "linksBelow"
            }
        },
        { $unwind: "$linksBelow" },
        // Someone reachable by two paths has two links here. Grouping by person
        // leaves one row each, and $min keeps the shortest path.
        { $group: { _id: "$linksBelow.reporting_employeeId", depth: { $min: "$linksBelow.depth" } } }
    ]);

    return rows
        .filter((row) => !row._id.equals(managerId)) // never list managers as their own report
        .map((row) => ({ userId: row._id, level: Number(row.depth) + 1 }));
};

// Runs every rule, cheapest first. Returns { status, message } for the first
// problem found, or null when the link is safe to save.
const checkNewRelationship = async ({ employeeId, managerId, relationshipType = "Primary" }) => {
    if (!mongoose.isObjectIdOrHexString(employeeId)) {
        return problem(400, "reporting_employeeId is not a valid user id.");
    }
    if (!mongoose.isObjectIdOrHexString(managerId)) {
        return problem(400, "reporting_managerId is not a valid user id.");
    }
    if (String(employeeId).toLowerCase() === String(managerId).toLowerCase()) {
        return problem(400, "An employee cannot report to themselves.");
    }

    const fields = "user_firstName user_lastName user_systemRole user_accountStatus";
    const [employee, manager] = await Promise.all([
        User.findById(employeeId).select(fields),
        User.findById(managerId).select(fields)
    ]);

    const peopleProblem = checkPeople(employee, manager);
    if (peopleProblem) return peopleProblem;

    const duplicateProblem = await checkDuplicates(employee, manager, relationshipType);
    if (duplicateProblem) return duplicateProblem;

    if (await wouldCreateCircle(employee._id, manager._id)) {
        return problem(
            409,
            `This would create a circle: ${fullName(manager)} already reports to ${fullName(employee)}, directly or through other managers.`
        );
    }
    return null;
};

module.exports = { checkNewRelationship, wouldCreateCircle, reportsTo, getReports };
