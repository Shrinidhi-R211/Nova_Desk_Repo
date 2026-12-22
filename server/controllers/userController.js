const crypto = require("crypto");
const User = require("../models/User");
const sendEmail = require("../utils/sendEmail");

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
        // Admins can invite any role. Managers can only invite Employees,
        // otherwise a Manager could create an Admin and give themselves full control.
        if (req.user.user_systemRole === "Manager" && role !== "Employee") {
            return res.status(403).json({ message: "Managers can only invite users with the Employee role." });
        }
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

        const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";
        const activationLink = `${clientUrl}/activate?token=${rawToken}`;
        let emailSent = true;
        try {
            await sendEmail({
                to: user.user_email,
                subject: "You're invited to NovaDesk",
                text: `Hi ${user.user_firstName},\n\nYou have been invited to NovaDesk. Set your password here (link expires in 24 hours):\n${activationLink}`,
                html: `<p>Hi ${user.user_firstName},</p><p>You have been invited to NovaDesk.</p><p><a href="${activationLink}">Set your password</a> (link expires in 24 hours)</p>`
            });
        } catch (emailError) {
            // The invitation is still saved; the Admin can see the email failed.
            console.error("Invitation email failed:", emailError.message);
            emailSent = false;
        }

        const response = {
            message: emailSent
                ? "Invitation created and activation email sent."
                : "Invitation created, but the activation email could not be sent. Check the SMTP settings.",
            emailSent,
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
