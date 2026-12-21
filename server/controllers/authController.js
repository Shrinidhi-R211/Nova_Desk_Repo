const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const User = require("../models/User");

// A real bcrypt hash of a random value. Comparing against it when the email
// does not exist makes "unknown email" take as long as "wrong password",
// so response time cannot reveal which emails have accounts.
const DUMMY_PASSWORD_HASH = "$2b$12$CwTycUXWue0Thq9StjUM0uJ8.q0eY8BiqNm6YpCGpu5DhxJxL5U4G";

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

const activateAccount = async (req, res) => {
    try {
        const { token, password } = req.body;
        if (typeof token !== "string" || !token || typeof password !== "string") {
            return res.status(400).json({ message: "A valid invitation token and password are required." });
        }
        if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
            return res.status(400).json({ message: "Password must be at least 8 characters and no more than 72 UTF-8 bytes." });
        }

        const user = await User.findOne({
            user_invitationTokenHash: hashToken(token),
            user_invitationExpiresAt: { $gt: new Date() },
            user_accountStatus: "Invited"
        }).select("+user_invitationTokenHash");

        if (!user) return res.status(400).json({ message: "Invitation is invalid or has expired." });

        // The User model hashes this value in its save middleware.
        user.user_passwordHash = password;
        user.user_accountStatus = "Active";
        user.user_invitationAcceptedAt = new Date();
        user.user_invitationTokenHash = undefined;
        user.user_invitationExpiresAt = null;
        await user.save();

        return res.status(200).json({ message: "Account activated successfully. You can now sign in." });
    } catch (error) {
        return res.status(500).json({ message: "Unable to activate account." });
    }
};

const login = async (req, res) => {
    try {
        const email = typeof req.body.user_email === "string"
            ? req.body.user_email.trim().toLowerCase()
            : "";

        const password = req.body.password;

        if (!email || typeof password !== "string" || !password) {
            return res.status(400).json({
                message: "Enter valid Email and Password."
            });
        }

        const user = await User.findOne({
            user_email: email
        }).select("+user_passwordHash");

        // Temporary debugging logs
        console.log("Login email:", email);
        console.log("User found:", !!user);
        console.log("Account status:", user?.user_accountStatus);
        console.log("Password hash loaded:", !!user?.user_passwordHash);

        const passwordMatches = user
            ? await user.comparePassword(password)
            : await bcrypt.compare(password, DUMMY_PASSWORD_HASH).then(() => false);

        console.log("Password matches:", passwordMatches);

        if (
            !user ||
            user.user_accountStatus !== "Active" ||
            !passwordMatches
        ) {
            return res.status(401).json({
                message: "Invalid email or password."
            });
        }

        user.user_lastLoginAt = new Date();
        await user.save();

        const token = jwt.sign(
            {
                sub: user._id.toString(),
                role: user.user_systemRole
            },
            process.env.JWT_SECRET,
            {
                algorithm: "HS256",
                expiresIn: process.env.JWT_EXPIRES_IN || "15m",
                issuer: "nova-desk"
            }
        );

        return res.status(200).json({
            message: "Signed in successfully.",
            token,
            user: {
                user_id: user._id.toString(),
                user_firstName: user.user_firstName,
                user_lastName: user.user_lastName,
                user_email: user.user_email,
                user_designation: user.user_designation,
                user_department: user.user_department,
                user_systemRole: user.user_systemRole
            }
        });

    } catch (error) {
        console.error("Login error:", error.message);

        return res.status(500).json({
            message: "Unable to sign in."
        });
    }
};


const logout = async (req, res) => {
    try {
        await User.findByIdAndUpdate(req.user._id, { user_lastLogoutAt: new Date() });
        return res.status(200).json({
            message: "Logout recorded. Discard the access token on the client.",
            note: "JWT access tokens remain valid until expiry. Server-side token revocation will be added with the authSessions collection."
        });
    } catch (error) {
        return res.status(500).json({ message: "Unable to record logout." });
    }
};

module.exports = { activateAccount, login, logout };
