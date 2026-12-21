require("dotenv").config();

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");

async function checkAdmin() {
    try {
        await mongoose.connect(process.env.MONGODB_URI);

        const email = process.env.ADMIN_EMAIL.trim().toLowerCase();

        const user = await User.findOne({
            user_email: email
        }).select("+user_passwordHash");

        if (!user) {
            console.log("Admin account not found.");
            return;
        }

        console.log("Admin account found.");
        console.log("Account status:", user.user_accountStatus);

        const passwordMatches = await bcrypt.compare(
            process.env.ADMIN_PASSWORD,
            user.user_passwordHash
        );

        console.log("Password matches:", passwordMatches);

    } catch (error) {
        console.error("Diagnostic error:", error.message);
    } finally {
        await mongoose.connection.close();
    }
}

checkAdmin();