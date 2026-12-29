const path = require("path");
const mongoose = require("mongoose");
// Not named "Document", because that is already a built-in name in browsers.
const DocumentModel = require("../models/Document");
const Customer = require("../models/Customer");
const { identifyFile } = require("../services/fileTypes");
const { saveFile, deleteFile, createFileLink } = require("../services/storageService");
const { customerIdsOfEmployee } = require("../services/customerAccess");
const { visibleDocuments, mayChangeDocument, mayShareWithCustomer } = require("../services/documentAccess");

// Fields that may change after upload. The file itself never changes: a new
// version of a file is a new document.
const EDITABLE_FIELDS = [
    "document_title",
    "document_description",
    "document_customer",
    "document_visibleToCustomer",
    "document_status"
];

// The only fields a customer login receives. Staff names and internal statuses are
// left out. A field added to the model later stays private until it is named here.
const CUSTOMER_FIELDS = [
    "document_id",
    "document_title",
    "document_description",
    "document_originalFileName",
    "document_mimeType",
    "document_sizeBytes",
    "document_createdAt",
    "document_updatedAt"
];

const SHARE_ERROR = "Only Managers and Admins can change whether a customer sees a document.";

const FILE_LINK_SECONDS = 60;

const POPULATE = [
    { path: "document_customer", select: "customer_companyName customer_status" },
    { path: "document_uploadedBy", select: "user_firstName user_lastName" },
    { path: "document_updatedBy", select: "user_firstName user_lastName" }
];

const validationErrors = (error) =>
    Object.fromEntries(Object.entries(error.errors).map(([field, err]) => [field, err.message]));

// Escape user input before putting it in a regex, so "a.*" is searched literally.
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A document this user may not see looks exactly like a missing one (null), so
// nobody can discover which documents exist.
const findVisible = async (user, id, fields = "") =>
    DocumentModel.findOne({ $and: [{ _id: id }, await visibleDocuments(user)] }).select(fields);

// select: false hides document_storageKey when a document is READ from MongoDB, but
// not on one we just created in memory. Remove it before sending a response.
const toSafeDocument = (document) => {
    const safe = document.toJSON();
    delete safe.document_storageKey;
    return safe;
};

// What this user receives for a document they may see.
const forViewer = (user, document) => {
    if (user.user_systemRole !== "Customer") return document;
    const full = document.toJSON();
    return Object.fromEntries(CUSTOMER_FIELDS.map((field) => [field, full[field]]));
};

// Returns an error message, or null when this user may link to this customer.
const checkCustomer = async (user, customerId) => {
    if (!mongoose.isObjectIdOrHexString(customerId)) return "document_customer is not a valid customer id.";

    // Same rule as the Customer API: Employees only know their own customers.
    // Both cases share one message, so ids cannot be guessed.
    const notFound = "The linked customer does not exist.";
    if (user.user_systemRole === "Employee") {
        const ownIds = await customerIdsOfEmployee(user._id);
        if (!ownIds.some((ownId) => ownId.equals(customerId))) return notFound;
    }

    const customer = await Customer.findById(customerId).select("customer_status");
    if (!customer) return notFound;
    if (customer.customer_status === "Archived") return "Documents cannot be linked to an archived customer.";
    return null;
};

// POST /api/documents (multipart/form-data)
// Fields: file (required), document_title, document_description, document_customer,
// document_visibleToCustomer (true or false, false when not sent)
const uploadDocument = async (req, res) => {
    try {
        const { originalname, buffer, size } = req.file;

        const fileType = identifyFile(originalname, buffer);
        if (fileType.error) return res.status(400).json({ message: fileType.error });

        // A form sends an empty text box as "", so treat that as "not provided".
        const { document_title, document_description, document_customer, document_visibleToCustomer } = req.body;

        // A form sends text, so "false" (the normal starting value) is fine for everyone.
        const wantsSharing = document_visibleToCustomer && document_visibleToCustomer !== "false";
        if (wantsSharing && !mayShareWithCustomer(req.user)) {
            return res.status(403).json({ message: SHARE_ERROR });
        }
        if (document_customer) {
            const customerError = await checkCustomer(req.user, document_customer);
            if (customerError) return res.status(400).json({ message: customerError });
        }

        const document = new DocumentModel({
            document_title: document_title || path.parse(originalname).name.slice(0, 200),
            document_description: document_description || null,
            document_originalFileName: originalname,
            document_mimeType: fileType.mimeType,
            document_sizeBytes: size,
            document_customer: document_customer || null,
            document_visibleToCustomer: document_visibleToCustomer || false,
            document_uploadedBy: req.user._id
        });
        // Mongoose creates _id straight away, before saving. Using it as the stored
        // name keeps names unique and keeps user-typed text out of the path.
        document.document_storageKey = `${document._id}${fileType.extension}`;

        // Check every field BEFORE uploading, so bad input never leaves a file behind.
        await document.validate();

        try {
            await saveFile(document.document_storageKey, buffer, fileType.mimeType);
        } catch (error) {
            console.error("Document storage error:", error.message);
            return res.status(502).json({ message: "The file could not be stored. Please try again." });
        }

        try {
            await document.save();
        } catch (error) {
            // The file is stored but its record is not. Remove the file, because
            // without a record nobody could ever find it.
            await deleteFile(document.document_storageKey).catch((cleanupError) =>
                console.error(`Could not remove unused file ${document.document_storageKey}:`, cleanupError.message)
            );
            throw error;
        }

        await document.populate(POPULATE);
        return res.status(201).json({ message: "Document uploaded.", document: toSafeDocument(document) });
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({ message: "Document details are invalid.", errors: validationErrors(error) });
        }
        console.error("Upload document error:", error.message);
        return res.status(500).json({ message: "Unable to upload document." });
    }
};

// GET /api/documents?search=policy&customer=<id>&uploadedBy=me&status=Archived&page=1&limit=20
const listDocuments = async (req, res) => {
    try {
        const { search, customer, uploadedBy, status } = req.query;
        const filter = {};

        // Archived documents are hidden unless asked for explicitly.
        filter.document_status = typeof status === "string" && status ? status : { $ne: "Archived" };

        if (typeof customer === "string" && customer) {
            if (!mongoose.isObjectIdOrHexString(customer)) {
                return res.status(400).json({ message: "Invalid customer id." });
            }
            filter.document_customer = customer;
        }
        if (typeof uploadedBy === "string" && uploadedBy) {
            if (uploadedBy !== "me" && !mongoose.isObjectIdOrHexString(uploadedBy)) {
                return res.status(400).json({ message: "Invalid uploadedBy value." });
            }
            filter.document_uploadedBy = uploadedBy === "me" ? req.user._id : uploadedBy;
        }
        if (typeof search === "string" && search.trim()) {
            const pattern = new RegExp(escapeRegex(search.trim().slice(0, 100)), "i");
            filter.$or = [
                { document_title: pattern },
                { document_description: pattern },
                { document_originalFileName: pattern }
            ];
        }

        // $and keeps the access rule separate, so no filter can replace it.
        const query = { $and: [filter, await visibleDocuments(req.user)] };

        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);

        const [documents, total] = await Promise.all([
            DocumentModel.find(query)
                .sort({ document_createdAt: -1, _id: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .populate(POPULATE),
            DocumentModel.countDocuments(query)
        ]);

        return res.status(200).json({
            documents: documents.map((document) => forViewer(req.user, document)),
            pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
        });
    } catch (error) {
        console.error("List documents error:", error.message);
        return res.status(500).json({ message: "Unable to load documents." });
    }
};

const getDocument = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.isObjectIdOrHexString(id)) return res.status(400).json({ message: "Invalid document id." });

        const document = await findVisible(req.user, id);
        if (!document) return res.status(404).json({ message: "Document not found." });

        await document.populate(POPULATE);
        return res.status(200).json({ document: forViewer(req.user, document) });
    } catch (error) {
        console.error("Get document error:", error.message);
        return res.status(500).json({ message: "Unable to load document." });
    }
};

// GET /api/documents/:id/download           -> link that downloads the file
// GET /api/documents/:id/download?view=true -> link that opens it in the browser
// The bucket is private, so we check access here and then ask Supabase for a link
// that works for a short time only.
const downloadDocument = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.isObjectIdOrHexString(id)) return res.status(400).json({ message: "Invalid document id." });

        // "+" asks for the storage key, which normal queries hide.
        const document = await findVisible(req.user, id, "+document_storageKey");
        if (!document) return res.status(404).json({ message: "Document not found." });

        const downloadName = req.query.view === "true" ? null : document.document_originalFileName;
        try {
            const url = await createFileLink(document.document_storageKey, FILE_LINK_SECONDS, downloadName);
            return res.status(200).json({ url, expiresInSeconds: FILE_LINK_SECONDS });
        } catch (error) {
            console.error("Document storage error:", error.message);
            if (error.code === "NoSuchKey" || String(error.statusCode) === "404") {
                return res.status(404).json({ message: "The stored file for this document is missing." });
            }
            return res.status(502).json({ message: "The file could not be reached. Please try again." });
        }
    } catch (error) {
        console.error("Download document error:", error.message);
        return res.status(500).json({ message: "Unable to download document." });
    }
};

// PATCH: send only the fields that change. Archiving is an update of
// document_status to "Archived"; "Active" brings the document back.
const updateDocument = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.isObjectIdOrHexString(id)) return res.status(400).json({ message: "Invalid document id." });

        const changes = {};
        for (const field of EDITABLE_FIELDS) {
            if (req.body[field] !== undefined) changes[field] = req.body[field];
        }
        if (Object.keys(changes).length === 0) {
            return res.status(400).json({ message: "No editable fields were provided." });
        }

        const document = await findVisible(req.user, id);
        if (!document) return res.status(404).json({ message: "Document not found." });
        if (!(await mayChangeDocument(req.user, document))) {
            return res.status(403).json({ message: "You can only change documents uploaded by you or your team." });
        }

        // "" or null removes the customer link. Only check a link that really changes,
        // so other fields stay editable after a customer is archived.
        if (changes.document_customer === "") changes.document_customer = null;
        const newCustomer = changes.document_customer;
        const customerChanges =
            newCustomer !== undefined && String(newCustomer) !== String(document.document_customer);
        if (customerChanges && newCustomer) {
            const customerError = await checkCustomer(req.user, newCustomer);
            if (customerError) return res.status(400).json({ message: customerError });
        }
        // The switch was turned on for the previous customer. Turn it off when the customer
        // changes, unless this request asks for it, so a new one never sees a file by accident.
        if (customerChanges && changes.document_visibleToCustomer === undefined) {
            changes.document_visibleToCustomer = false;
        }
        // An Employee may send the switch back unchanged (a form sends every field), but
        // not a different value. After a customer change, the only value allowed is false.
        if (changes.document_visibleToCustomer !== undefined && !mayShareWithCustomer(req.user)) {
            const allowedValue = customerChanges ? false : document.document_visibleToCustomer;
            if (String(changes.document_visibleToCustomer) !== String(allowedValue)) {
                return res.status(403).json({ message: SHARE_ERROR });
            }
        }

        document.set(changes);
        document.document_updatedBy = req.user._id;
        await document.save();

        await document.populate(POPULATE);
        return res.status(200).json({ message: "Document updated.", document });
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({ message: "Document details are invalid.", errors: validationErrors(error) });
        }
        console.error("Update document error:", error.message);
        return res.status(500).json({ message: "Unable to update document." });
    }
};

module.exports = { uploadDocument, listDocuments, getDocument, downloadDocument, updateDocument };
