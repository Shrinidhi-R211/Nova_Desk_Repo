require("dotenv").config();
const mongoose = require("mongoose");
const User = require("../models/User");

async function createInitialAdmin() {
    const { MONGODB_URI, ADMIN_FIRST_NAME, ADMIN_LAST_NAME, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_DESIGNATION } = process.env;
    if (!MONGODB_URI || !ADMIN_FIRST_NAME || !ADMIN_LAST_NAME || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
        throw new Error("Set MONGODB_URI, ADMIN_FIRST_NAME, ADMIN_LAST_NAME, ADMIN_EMAIL and ADMIN_PASSWORD in .env first.");
    }
    if (ADMIN_PASSWORD.length < 8) throw new Error("ADMIN_PASSWORD must be at least 8 characters.");

    await mongoose.connect(MONGODB_URI);
    const email = ADMIN_EMAIL.trim().toLowerCase();
    const existing = await User.findOne({ user_email: email });
    if (existing) throw new Error("A user with ADMIN_EMAIL already exists; no changes were made.");

    await User.create({
        user_firstName: ADMIN_FIRST_NAME,
        user_lastName: ADMIN_LAST_NAME,
        user_email: email,
        user_passwordHash: ADMIN_PASSWORD,
        user_designation: ADMIN_DESIGNATION || "Administrator",
        user_systemRole: "Admin",
        user_accountStatus: "Active",
        user_invitationAcceptedAt: new Date()
    });
    console.log(`Initial Admin created: ${email}`);
}

createInitialAdmin()
    .catch((error) => {
        console.error("Admin setup failed:", error.message);
        process.exitCode = 1;
    })
    .finally(async () => mongoose.connection.close());
