const crypto = require("crypto");
const mongoose = require("mongoose");
const User = require("../models/User");
const Customer = require("../models/Customer");
const sendEmail = require("../utils/sendEmail");
const { getReports, reportsTo } = require("../services/reportingService");

const INVITATION_HOURS = 24;

// The raw token goes in the email. Only its SHA-256 hash is stored.
const newInvitationToken = () => {
    const rawToken = crypto.randomBytes(32).toString("hex");
    return {
        rawToken,
        tokenHash: crypto.createHash("sha256").update(rawToken).digest("hex"),
        expiresAt: new Date(Date.now() + INVITATION_HOURS * 60 * 60 * 1000)
    };
};

// Names are typed by a person, so escape them before putting them in HTML.
const HTML_ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);

// Returns true if the email was sent. A failed email never loses the invitation.
const sendInvitationEmail = async (user, rawToken) => {
    const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";
    const activationLink = `${clientUrl}/activate?token=${rawToken}`;
    try {
        await sendEmail({
            to: user.user_email,
            subject: "You're invited to NovaDesk",
            text: `Hi ${user.user_firstName},\n\nYou have been invited to NovaDesk. Set your password here (link expires in ${INVITATION_HOURS} hours):\n${activationLink}`,
            html: `<p>Hi ${escapeHtml(user.user_firstName)},</p><p>You have been invited to NovaDesk.</p><p><a href="${activationLink}">Set your password</a> (link expires in ${INVITATION_HOURS} hours)</p>`
        });
        return true;
    } catch (emailError) {
        console.error("Invitation email failed:", emailError.message);
        return false;
    }
};

const validationErrors = (error) =>
    Object.fromEntries(Object.entries(error.errors).map(([field, err]) => [field, err.message]));

// Returns an error message, or null when a login may be created for this customer.
const checkLoginCustomer = async (customerId) => {
    if (!mongoose.isObjectIdOrHexString(customerId)) {
        return "Send a valid customerId to choose the company this login belongs to.";
    }
    const customer = await Customer.findById(customerId).select("customer_status");
    if (!customer) return "The linked customer does not exist.";
    if (customer.customer_status === "Archived") return "Logins cannot be created for an archived customer.";
    return null;
};

// POST /api/users/invitations
// Staff:    { firstName, lastName, email, designation, department, systemRole }
// Customer: { firstName, lastName, email, systemRole: "Customer", customerId }
const createInvitation = async (req, res) => {
    try {
        const { firstName, lastName, email, designation, department, systemRole, customerId } = req.body;
        const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

        const role = systemRole || "Employee";
        if (!ROLES.includes(role)) {
            return res.status(400).json({ message: "Invalid system role." });
        }
        const isCustomer = role === "Customer";

        if (!firstName || !lastName || !normalizedEmail) {
            return res.status(400).json({ message: "First name, last name and email are required." });
        }
        if (!isCustomer && !designation) {
            return res.status(400).json({ message: "Designation is required for staff." });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
            return res.status(400).json({ message: "Enter a valid email address." });
        }

        // Admins can invite any role. Managers can only invite Employees,
        // otherwise a Manager could create an Admin and give themselves full control.
        if (req.user.user_systemRole === "Manager" && role !== "Employee") {
            return res.status(403).json({ message: "Managers can only invite users with the Employee role." });
        }
        if (isCustomer) {
            const customerError = await checkLoginCustomer(customerId);
            if (customerError) return res.status(400).json({ message: customerError });
        } else if (customerId) {
            // Refuse instead of ignoring it, so nobody creates a staff account by mistake.
            return res.status(400).json({ message: 'customerId can only be used with the "Customer" role.' });
        }
        const existing = await User.findOne({ user_email: normalizedEmail });
        if (existing) return res.status(409).json({ message: "A user with this email already exists." });

        const { rawToken, tokenHash, expiresAt } = newInvitationToken();
        const user = await User.create({
            user_firstName: firstName,
            user_lastName: lastName,
            user_email: normalizedEmail,
            user_designation: designation || undefined,
            user_department: department || null,
            user_systemRole: role,
            user_customer: isCustomer ? customerId : null,
            user_accountStatus: "Invited",
            user_invitationTokenHash: tokenHash,
            user_invitationExpiresAt: expiresAt,
            user_createdBy: req.user._id
        });

        const emailSent = await sendInvitationEmail(user, rawToken);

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
                user_customer: user.user_customer,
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
        if (error.name === "ValidationError") {
            return res.status(400).json({ message: "Invitation details are invalid.", errors: validationErrors(error) });
        }
        console.error("Create invitation error:", error.message);
        return res.status(500).json({ message: "Unable to create invitation." });
    }
};

// POST /api/users/invitations/resend  { email }
// Without this, a person whose link expired or whose email failed is stuck:
// they cannot activate, and inviting them again answers 409.
const resendInvitation = async (req, res) => {
    try {
        const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
        if (!email) return res.status(400).json({ message: "Enter the email address of the invited user." });

        // Admins can resend any invitation. Managers can only resend Employee
        // invitations they created. Anything else looks the same as "not found".
        const filter = { user_email: email, user_accountStatus: "Invited" };
        if (req.user.user_systemRole === "Manager") {
            filter.user_systemRole = "Employee";
            filter.user_createdBy = req.user._id;
        }
        const user = await User.findOne(filter);
        if (!user) return res.status(404).json({ message: "No pending invitation found for this email." });

        // Replacing the hash also makes the earlier link stop working.
        const { rawToken, tokenHash, expiresAt } = newInvitationToken();
        user.user_invitationTokenHash = tokenHash;
        user.user_invitationExpiresAt = expiresAt;
        await user.save();

        const emailSent = await sendInvitationEmail(user, rawToken);
        const response = {
            message: emailSent
                ? "A new activation email has been sent. The earlier link no longer works."
                : "The invitation was renewed, but the email could not be sent. Check the SMTP settings.",
            emailSent
        };
        if (process.env.RETURN_DEV_TOKENS === "true" && process.env.NODE_ENV !== "production") {
            response.developmentOnly = { activationToken: rawToken };
        }
        return res.status(200).json(response);
    } catch (error) {
        console.error("Resend invitation error:", error.message);
        return res.status(500).json({ message: "Unable to resend invitation." });
    }
};

// A list of what MAY be returned, not what to hide. If a secret field is ever
// added to the User model, it stays private because it is not named here.
const SAFE_FIELDS = [
    "user_firstName",
    "user_lastName",
    "user_email",
    "user_designation",
    "user_department",
    "user_systemRole",
    "user_customer",
    "user_accountStatus",
    "user_createdAt",
    "user_updatedAt"
].join(" ");

const ROLES = ["Admin", "Manager", "Employee", "Customer"];
const CUSTOMER_NAME = { path: "user_customer", select: "customer_companyName customer_status" };
const ACCOUNT_STATUSES = ["Invited", "Active", "Deactivated", "Suspended"];

// Makes user input safe inside a RegExp, so "." or "*" are treated as plain text.
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// GET /api/users?search=ravi&role=Employee&status=Active&department=Sales&page=1&limit=20
// Admin: every user. Manager: only their direct and indirect reports.
const listUsers = async (req, res) => {
    try {
        const { search, role, status, department } = req.query;
        const filter = {};

        if (role) {
            if (!ROLES.includes(role)) {
                return res.status(400).json({ message: `role must be one of: ${ROLES.join(", ")}.` });
            }
            filter.user_systemRole = role;
        }
        if (status) {
            if (!ACCOUNT_STATUSES.includes(status)) {
                return res.status(400).json({ message: `status must be one of: ${ACCOUNT_STATUSES.join(", ")}.` });
            }
            filter.user_accountStatus = status;
        }
        if (typeof department === "string" && department.trim()) {
            // Whole department name, ignoring upper and lower case.
            filter.user_department = new RegExp(`^${escapeRegex(department.trim().slice(0, 100))}$`, "i");
        }
        if (typeof search === "string" && search.trim()) {
            // Every word must match somewhere, so "ravi kumar" finds first name + last name.
            filter.$and = search.trim().slice(0, 100).split(/\s+/).map((word) => {
                const pattern = new RegExp(escapeRegex(word), "i");
                return {
                    $or: [
                        { user_firstName: pattern },
                        { user_lastName: pattern },
                        { user_email: pattern },
                        { user_designation: pattern }
                    ]
                };
            });
        }

        // The filters above can only narrow a Manager's team, never widen it.
        if (req.user.user_systemRole !== "Admin") {
            const reports = await getReports(req.user._id);
            filter._id = { $in: reports.map(({ userId }) => userId) };
        }

        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);

        const [users, total] = await Promise.all([
            User.find(filter)
                .select(SAFE_FIELDS)
                .sort({ user_firstName: 1, user_lastName: 1, _id: 1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .populate(CUSTOMER_NAME),
            User.countDocuments(filter)
        ]);

        return res.status(200).json({
            users,
            pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
        });
    } catch (error) {
        console.error("List users error:", error.message);
        return res.status(500).json({ message: "Unable to load users." });
    }
};

// GET /api/users/:id
const getUser = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.isObjectIdOrHexString(id)) {
            return res.status(400).json({ message: "Invalid user id." });
        }

        const allowed = req.user.user_systemRole === "Admin" || (await reportsTo(id, req.user._id));
        const user = allowed ? await User.findById(id).select(SAFE_FIELDS).populate(CUSTOMER_NAME) : null;

        // Same 404 for "missing" and "not in your team", so Managers can't probe ids.
        if (!user) return res.status(404).json({ message: "User not found." });
        return res.status(200).json({ user });
    } catch (error) {
        console.error("Get user error:", error.message);
        return res.status(500).json({ message: "Unable to load user." });
    }
};

module.exports = { createInvitation, resendInvitation, listUsers, getUser };
