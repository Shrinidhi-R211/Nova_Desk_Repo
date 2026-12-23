const express = require("express");
const {
    createRelationship,
    listRelationships,
    listReports,
    getRelationship,
    updateRelationship,
    deactivateRelationship
} = require("../controllers/reportingController");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");

const router = express.Router();

router.use(authenticate);

// Managers can read, but the controller limits them to links they are part of.
router.get("/", authorize("Admin", "Manager"), listRelationships);
// Must stay above "/:id", or Express would treat "reports" as an id.
router.get("/reports", authorize("Admin", "Manager"), listReports);
router.get("/:id", authorize("Admin", "Manager"), getRelationship);

// Only Admins change links, because links decide who can see whom.
router.post("/", authorize("Admin"), createRelationship);
router.patch("/:id", authorize("Admin"), updateRelationship);
router.patch("/:id/deactivate", authorize("Admin"), deactivateRelationship);

module.exports = router;
