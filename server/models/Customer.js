const mongoose = require("mongoose");

const customerSchema = new mongoose.Schema(
    {
        customer_companyName: {
            type: String,
            required: [true, "Company name is required"],
            trim: true,
            maxlength: 150
        },
        customer_contactName: {
            type: String,
            trim: true,
            maxlength: 100,
            default: null
        },
        customer_contactEmail: {
            type: String,
            trim: true,
            lowercase: true,
            maxlength: 254,
            default: null,
            match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid contact email address"]
        },
        customer_contactPhone: {
            type: String,
            trim: true,
            maxlength: 20,
            default: null,
            match: [/^[0-9+()\-\s]{7,20}$/, "Enter a valid phone number"]
        },
        customer_status: {
            type: String,
            enum: {
                values: ["Lead", "Active", "Inactive", "Archived"],
                message: "Status must be Lead, Active, Inactive or Archived"
            },
            default: "Lead",
            required: true
        },
        customer_notes: {
            type: String,
            trim: true,
            maxlength: 5000,
            default: null
        },
        // Relationships: these store a User's _id, not a copy of the user.
        // The Managers and Employees who work with this customer. An Admin chooses them,
        // and the customer's own logins see them as "Your team".
        customer_team: {
            type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
            default: []
        },
        customer_createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: [true, "The creating user is required"]
        },
        customer_updatedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        }
    },
    {
        timestamps: {
            createdAt: "customer_createdAt",
            updatedAt: "customer_updatedAt"
        },
        toJSON: { virtuals: true },
        toObject: { virtuals: true }
    }
);

// Same pattern as the User model: expose _id as customer_id without storing a duplicate.
customerSchema.virtual("customer_id").get(function () {
    return this._id ? this._id.toString() : undefined;
});

module.exports = mongoose.model("Customer", customerSchema);