const express = require("express");
const { createInvitation } = require("../controllers/userController");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");

const router = express.Router();

router.post(
    "/invitations",
    authenticate,
    authorize("Admin", "Manager"),
    createInvitation
);

module.exports = router;