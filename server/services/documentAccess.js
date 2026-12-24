const Task = require("../models/Task");
const { getReports } = require("./reportingService");

// Every rule about who may see or change a document lives in this file, so the
// API (and later the AI chatbot) always use the same rules.

// A Manager's team: the Manager plus everyone who reports to them, directly or not.
const getTeamIds = async (manager) => {
    const reports = await getReports(manager._id);
    return [manager._id, ...reports.map(({ userId }) => userId)];
};

// Documents uploaded by these people, or linked to a customer from their tasks.
const documentsOfPeople = async (userIds) => {
    const customerIds = await Task.distinct("task_customer", {
        task_assignedTo: { $in: userIds },
        task_customer: { $ne: null }
    });
    return {
        $or: [{ document_uploadedBy: { $in: userIds } }, { document_customer: { $in: customerIds } }]
    };
};

// Which documents may this user see? Returned as a MongoDB filter.
const visibleDocuments = async (user) => {
    switch (user.user_systemRole) {
        case "Admin":
            return {};
        // The same rule as an Employee, but for the whole team. So a Manager
        // always sees at least what each person in their team sees.
        case "Manager":
            return documentsOfPeople(await getTeamIds(user));
        case "Employee":
            return documentsOfPeople([user._id]);
        // A role this file does not know sees nothing. This keeps a role added
        // later locked out until someone writes a rule for it.
        default:
            return { _id: { $in: [] } };
    }
};

// May this user edit or archive a document they can already see? Seeing a customer's
// document is not enough: it must be uploaded by them, or by their team for a Manager.
// This is async, so always call it with await.
const mayChangeDocument = async (user, document) => {
    switch (user.user_systemRole) {
        case "Admin":
            return true;
        case "Manager":
            return (await getTeamIds(user)).some((id) => id.equals(document.document_uploadedBy));
        case "Employee":
            return document.document_uploadedBy.equals(user._id);
        default:
            return false;
    }
};

module.exports = { visibleDocuments, mayChangeDocument };
