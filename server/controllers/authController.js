const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const sendEmail = require("../utils/sendEmail");
const {
    DEFAULT_SESSION_LENGTH,
    isSessionLength,
    createSession,
    findSession,
    endSession,
    endAllSessions,
    createAccessToken
} = require("../services/sessionService");

// A real bcrypt hash of a random value. Comparing against it when the email
// does not exist makes "unknown email" take as long as "wrong password",
// so response time cannot reveal which emails have accounts.
const DUMMY_PASSWORD_HASH = "$2b$12$CwTycUXWue0Thq9StjUM0uJ8.q0eY8BiqNm6YpCGpu5DhxJxL5U4G";

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

// What the frontend receives after a login and after every renewal.
const signedInResponse = (user, session) => ({
    token: createAccessToken(user, session),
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

        // How long to stay signed in: "15m", "1d", "7d" or "30d".
        const sessionLength = req.body.session_length ?? DEFAULT_SESSION_LENGTH;
        if (typeof sessionLength !== "string" || !isSessionLength(sessionLength)) {
            return res.status(400).json({
                message: "Choose 15 minutes, 1 day, 1 week or 1 month."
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

        // Someone may still be logged in on this browser. End that login first.
        await endSession(req, res);
        const session = await createSession(res, user, sessionLength);

        return res.status(200).json({
            message: "Signed in successfully.",
            ...signedInResponse(user, session)
        });

    } catch (error) {
        console.error("Login error:", error.message);

        return res.status(500).json({
            message: "Unable to sign in."
        });
    }
};


// POST /api/auth/refresh
// Trades the cookie for a new access token. The session's end date stays the same.
const refresh = async (req, res) => {
    try {
        const session = await findSession(req);
        if (!session) {
            return res.status(401).json({ message: "Your login has ended. Please sign in again." });
        }

        const user = await User.findById(session.session_user);
        if (!user || user.user_accountStatus !== "Active") {
            await endAllSessions(session.session_user);
            return res.status(401).json({ message: "This account cannot access the application." });
        }

        return res.status(200).json(signedInResponse(user, session));
    } catch (error) {
        console.error("Refresh error:", error.message);
        return res.status(500).json({ message: "Unable to renew the login." });
    }
};

// POST /api/auth/logout
// Uses the cookie, so it also works when the access token has just expired.
const logout = async (req, res) => {
    try {
        const session = await endSession(req, res);
        if (session) {
            await User.findByIdAndUpdate(session.session_user, { user_lastLogoutAt: new Date() });
        }
        return res.status(200).json({ message: "Signed out." });
    } catch (error) {
        return res.status(500).json({ message: "Unable to sign out." });
    }
};

const RESET_TOKEN_MINUTES = 30;
const FORGOT_PASSWORD_REPLY = "If an active account exists for this email, a password reset link has been sent.";

// POST /api/auth/forgot-password  { user_email }
// Always gives the same answer, so this endpoint cannot be used to find out
// which emails have accounts.
const forgotPassword = async (req, res) => {
    try {
        const email = typeof req.body.user_email === "string" ? req.body.user_email.trim().toLowerCase() : "";
        if (!email) return res.status(400).json({ message: "Enter your email address." });

        const user = await User.findOne({ user_email: email, user_accountStatus: "Active" });
        if (!user) return res.status(200).json({ message: FORGOT_PASSWORD_REPLY });

        // Same pattern as invitations: the raw token goes in the email,
        // only its SHA-256 hash is stored. A leaked database can't reset passwords.
        const rawToken = crypto.randomBytes(32).toString("hex");
        user.user_passwordResetTokenHash = hashToken(rawToken);
        user.user_passwordResetExpiresAt = new Date(Date.now() + RESET_TOKEN_MINUTES * 60 * 1000);
        await user.save();

        const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";
        const resetLink = `${clientUrl}/reset-password?token=${rawToken}`;

        // Not awaited: replying before the email is sent keeps the response time
        // the same whether or not the account exists.
        sendEmail({
            to: user.user_email,
            subject: "Reset your NovaDesk password",
            text: `Hi ${user.user_firstName},\n\nUse this link to set a new password. It expires in ${RESET_TOKEN_MINUTES} minutes:\n${resetLink}\n\nIf you did not ask for this, ignore this email. Your password will not change.`,
            html: `<p>Hi ${user.user_firstName},</p><p>Use this link to set a new password. It expires in ${RESET_TOKEN_MINUTES} minutes:</p><p><a href="${resetLink}">Reset my password</a></p><p>If you did not ask for this, ignore this email. Your password will not change.</p>`
        }).catch((error) => console.error("Password reset email failed:", error.message));

        const response = { message: FORGOT_PASSWORD_REPLY };
        if (process.env.RETURN_DEV_TOKENS === "true" && process.env.NODE_ENV !== "production") {
            response.developmentOnly = { resetToken: rawToken };
        }
        return res.status(200).json(response);
    } catch (error) {
        return res.status(500).json({ message: "Unable to process the request." });
    }
};

// POST /api/auth/reset-password  { token, password }
const resetPassword = async (req, res) => {
    try {
        const { token, password } = req.body;
        if (typeof token !== "string" || !token || typeof password !== "string") {
            return res.status(400).json({ message: "A valid reset token and new password are required." });
        }
        if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
            return res.status(400).json({ message: "Password must be at least 8 characters and no more than 72 UTF-8 bytes." });
        }

        const user = await User.findOne({
            user_passwordResetTokenHash: hashToken(token),
            user_passwordResetExpiresAt: { $gt: new Date() },
            user_accountStatus: "Active"
        }).select("+user_passwordResetTokenHash");

        if (!user) return res.status(400).json({ message: "Reset link is invalid or has expired." });

        // The User model hashes this value in its save middleware.
        user.user_passwordHash = password;
        // Clear the token so the same link cannot be used twice.
        user.user_passwordResetTokenHash = null;
        user.user_passwordResetExpiresAt = null;
        await user.save();
        // Whoever was logged in with the old password is signed out on every device.
        await endAllSessions(user._id);

        return res.status(200).json({ message: "Password updated. You can now sign in with your new password." });
    } catch (error) {
        return res.status(500).json({ message: "Unable to reset password." });
    }
};

module.exports = { activateAccount, login, refresh, logout, forgotPassword, resetPassword };
