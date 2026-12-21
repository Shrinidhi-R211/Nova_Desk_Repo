const crypto = require("crypto");
const User = require("../models/User");

const createInvitation = async (req, res) => {
    try {
        const { firstName, lastName, email, designation, department, systemRole } = req.body;
        const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

        if (!firstName || !lastName || !normalizedEmail || !designation) {
            return res.status(400).json({ message: "First name, last name, email and designation are required." });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
            return res.status(400).json({ message: "Enter a valid email address." });
        }

        const role = systemRole || "Employee";
        if (!["Admin", "Manager", "Employee"].includes(role)) {
            return res.status(400).json({ message: "Invalid system role." });
        }
        // Only an Admin may grant the Admin role; this endpoint itself is Admin-only.
        const existing = await User.findOne({ user_email: normalizedEmail });
        if (existing) return res.status(409).json({ message: "A user with this email already exists." });

        const rawToken = crypto.randomBytes(32).toString("hex");
        const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
        const user = await User.create({
            user_firstName: firstName,
            user_lastName: lastName,
            user_email: normalizedEmail,
            user_designation: designation,
            user_department: department || null,
            user_systemRole: role,
            user_accountStatus: "Invited",
            user_invitationTokenHash: tokenHash,
            user_invitationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
            user_createdBy: req.user._id
        });

        const response = {
            message: "Invitation created. Connect an email provider to deliver the activation link.",
            user: {
                user_id: user._id.toString(),
                user_firstName: user.user_firstName,
                user_lastName: user.user_lastName,
                user_email: user.user_email,
                user_systemRole: user.user_systemRole,
                user_accountStatus: user.user_accountStatus
            }
        };

        // Development only, and only when explicitly switched on in .env.
        // Production must deliver this token by email and never return it.
        if (process.env.RETURN_DEV_TOKENS === "true" && process.env.NODE_ENV !== "production") {
            response.developmentOnly = { activationToken: rawToken };
        }
        return res.status(201).json(response);
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ message: "A user with this email already exists." });
        return res.status(500).json({ message: "Unable to create invitation." });
    }
};

module.exports = { createInvitation };
