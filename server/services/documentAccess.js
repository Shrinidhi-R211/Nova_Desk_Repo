const Customer = require("../models/Customer");
const { customerIdsOfPeople } = require("./customerAccess");
const { getReports } = require("./reportingService");

// Every rule about who may see or change a document lives in this file, so the
// API (and later the AI chatbot) always use the same rules.

// A Manager's team: the Manager plus everyone who reports to them, directly or not.
const getTeamIds = async (manager) => {
    const reports = await getReports(manager._id);
    return [manager._id, ...reports.map(({ userId }) => userId)];
};

// Documents uploaded by these people, or linked to a customer they work with (on the
// customer's team, or through a task). This is looked up on every request, so someone
// who joins a team today also sees the documents uploaded before they joined.
const documentsOfPeople = async (userIds) => {
    const customerIds = await customerIdsOfPeople(userIds);
    return {
        $or: [{ document_uploadedBy: { $in: userIds } }, { document_customer: { $in: customerIds } }]
    };
};

const NOTHING = { _id: { $in: [] } };

// A customer login sees a document only when ALL of these are true: it is linked to
// their own company, its "visible to customer" switch is on, and it is not archived.
const documentsForCustomer = async (user) => {
    // Without this check, a login with no company would match documents with no customer.
    if (!user.user_customer) return NOTHING;

    // Archiving a customer also closes the documents to all of that company's logins.
    const isOpen = await Customer.exists({ _id: user.user_customer, customer_status: { $ne: "Archived" } });
    if (!isOpen) return NOTHING;

    return {
        document_customer: user.user_customer,
        document_visibleToCustomer: true,
        document_status: "Active"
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
        case "Customer":
            return documentsForCustomer(user);
        // A role this file does not know sees nothing. This keeps a role added
        // later locked out until someone writes a rule for it.
        default:
            return NOTHING;
    }
};

// May this user edit or archive a document they can already see? Seeing a customer's
// document is not enough: it must be uploaded by them, or by their team for a Manager.
// Customers never change documents, so they fall under "default" below.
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

// Who may decide whether customers can see a document? Managers and Admins only.
// An Employee can edit their own upload, but must ask one of them to share it.
const mayShareWithCustomer = (user) => ["Admin", "Manager"].includes(user.user_systemRole);

module.exports = { visibleDocuments, mayChangeDocument, mayShareWithCustomer };
