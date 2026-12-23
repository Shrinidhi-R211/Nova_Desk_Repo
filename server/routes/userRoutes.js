const express = require("express");
const { createInvitation, resendInvitation, listUsers, getUser } = require("../controllers/userController");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");

const router = express.Router();

router.post(
    "/invitations",
    authenticate,
    authorize("Admin", "Manager"),
    createInvitation
);

router.post(
    "/invitations/resend",
    authenticate,
    authorize("Admin", "Manager"),
    resendInvitation
);

// Admins see everyone. The controller limits Managers to their own team.
// Employees are stopped here with a 403.
router.get("/", authenticate, authorize("Admin", "Manager"), listUsers);
router.get("/:id", authenticate, authorize("Admin", "Manager"), getUser);

module.exports = router;
