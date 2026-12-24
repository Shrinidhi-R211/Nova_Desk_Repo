const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const SALT_ROUNDS = 12;

const userSchema = new mongoose.Schema(
    {
        user_firstName: {
            type: String,
            required: [true, "First name is required"],
            trim: true,
            minlength: 1,
            maxlength: 60
        },
        user_lastName: {
            type: String,
            required: [true, "Last name is required"],
            trim: true,
            minlength: 1,
            maxlength: 60
        },
        user_email: {
            type: String,
            required: [true, "Email is required"],
            unique: true,
            lowercase: true,
            trim: true,
            maxlength: 254,
            match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address"]
        },
        // This field contains only a bcrypt hash, never a plaintext password.
        user_passwordHash: {
            type: String,
            select: false,
            default: undefined
        },
        user_passwordResetTokenHash: {
            type: String,
            default: null,
            select: false
        },
        user_passwordResetExpiresAt: {
            type: Date,
            default: null
        },
        user_designation: {
            type: String,
            // A designation is a job title inside our company, so customers don't need one.
            required: [
                function () { return this.user_systemRole !== "Customer"; },
                "Designation is required"
            ],
            trim: true,
            maxlength: 100
        },
        user_department: {
            type: String,
            trim: true,
            maxlength: 100,
            default: null
        },
        user_systemRole: {
            type: String,
            enum: ["Admin", "Manager", "Employee", "Customer"],
            default: "Employee",
            required: true
        },
        // The company this login belongs to. Customer logins must have one, because it
        // decides which documents they see. Staff must not have one.
        user_customer: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Customer",
            default: null,
            required: [
                function () { return this.user_systemRole === "Customer"; },
                "A customer login must be linked to a customer"
            ],
            validate: {
                validator: function (value) { return !value || this.user_systemRole === "Customer"; },
                message: "Only customer logins can be linked to a customer"
            }
        },
        user_accountStatus: {
            type: String,
            enum: ["Invited", "Active", "Deactivated", "Suspended"],
            default: "Invited",
            required: true
        },
        user_invitationTokenHash: {
            type: String,
            select: false,
            default: undefined
        },
        user_invitationExpiresAt: {
            type: Date,
            default: null
        },
        user_invitationAcceptedAt: {
            type: Date,
            default: null
        },
        user_createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },
        user_lastLoginAt: {
            type: Date,
            default: null
        },
        user_lastLogoutAt: {
            type: Date,
            default: null
        }
    },
    {
        timestamps: {
            createdAt: "user_createdAt",
            updatedAt: "user_updatedAt"
        },
        toJSON: { virtuals: true },
        toObject: { virtuals: true }
    }
);

// Expose MongoDB's _id as user_id without storing a duplicate identifier.
userSchema.virtual("user_id").get(function () {
    return this._id ? this._id.toString() : undefined;
});

// Hash a newly assigned password before it is written to MongoDB.
userSchema.pre("save", async function () {
    if (!this.isModified("user_passwordHash") || !this.user_passwordHash) return;

    // New passwords must meet the same minimum policy wherever they are set.
    if (this.user_passwordHash.length < 8 || Buffer.byteLength(this.user_passwordHash, "utf8") > 72) {
        throw new Error("Password must be at least 8 characters and no more than 72 UTF-8 bytes.");
    }

    this.user_passwordHash = await bcrypt.hash(this.user_passwordHash, SALT_ROUNDS);
});

userSchema.methods.comparePassword = function (candidatePassword) {
    if (!this.user_passwordHash) return Promise.resolve(false);
    return bcrypt.compare(candidatePassword, this.user_passwordHash);
};

// Passwords are only hashed by the save middleware above. Query updates such as
// updateOne or findOneAndUpdate skip it, so they would store plain text.
// Block them: always change a password with `user.user_passwordHash = x; await user.save()`.
const blockPasswordQueryUpdate = function () {
    const update = this.getUpdate() || {};
    const touchesPassword = (obj) => obj && Object.prototype.hasOwnProperty.call(obj, "user_passwordHash");
    if (touchesPassword(update) || touchesPassword(update.$set) || touchesPassword(update.$setOnInsert)) {
        throw new Error("Change passwords with user.save(), not with a query update.");
    }
};
userSchema.pre(["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace"], blockPasswordQueryUpdate);

// `unique: true` on user_email creates the MongoDB unique index.

module.exports = mongoose.model("User", userSchema);
