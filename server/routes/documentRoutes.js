const express = require("express");
const {
    uploadDocument,
    listDocuments,
    getDocument,
    downloadDocument,
    updateDocument
} = require("../controllers/documentController");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");
const uploadFile = require("../middleware/uploadFile");

const router = express.Router();

router.use(authenticate);

// The order matters: check who is asking first, and only then read the file.
router.post("/", authorize("Admin", "Manager", "Employee"), uploadFile, uploadDocument);

// Which documents each person gets is decided in services/documentAccess.js.
// Customers can only read. Uploading and editing stay with staff.
router.get("/", authorize("Admin", "Manager", "Employee", "Customer"), listDocuments);
router.get("/:id", authorize("Admin", "Manager", "Employee", "Customer"), getDocument);
router.get("/:id/download", authorize("Admin", "Manager", "Employee", "Customer"), downloadDocument);
router.patch("/:id", authorize("Admin", "Manager", "Employee"), updateDocument);

module.exports = router;
