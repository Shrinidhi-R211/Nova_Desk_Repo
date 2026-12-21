const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { activateAccount, login, logout } = require("../controllers/authController");
const authenticate = require("../middleware/authenticate");

const router = express.Router();

// Slow down password guessing: 10 attempts per IP every 15 minutes.
const credentialLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 3,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { message: "Too many attempts. Please try again in 15 minutes." }
});

router.post("/activate", credentialLimiter, activateAccount);
router.post("/login", credentialLimiter, login);
router.post("/logout", authenticate, logout);

module.exports = router;
