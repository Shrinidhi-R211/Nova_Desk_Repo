const mongoose = require("mongoose");

// One document = one DIRECT link: "this employee reports to this manager".
// Indirect links (my report's report) are never stored. They are worked out
// by following the direct links.
const reportingRelationshipSchema = new mongoose.Schema(
    {
        // The person who reports to someone. This can be an Employee OR a Manager,
        // because Managers report to other Managers in a multi-level hierarchy.
        // immutable: cannot change after creation. To move someone, deactivate
        // this link and create a new one, so the history stays true.
        reporting_employeeId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: [true, "The employee is required"],
            immutable: true
        },
        // The person they report to.
        reporting_managerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: [true, "The manager is required"],
            immutable: true
        },
        // Primary = main line manager (only one active per employee).
        // Functional = any additional manager. Both types give visibility.
        reporting_relationshipType: {
            type: String,
            enum: {
                values: ["Primary", "Functional"],
                message: "Relationship type must be Primary or Functional"
            },
            default: "Primary",
            required: true
        },
        // Optional label, kept for future use. It never affects who can see whom.
        reporting_department: {
            type: String,
            trim: true,
            maxlength: 100,
            default: null
        },
        // Optional, kept for future use. There is no Project model yet, so leave it
        // null and do not populate() it until models/Project.js exists.
        reporting_projectId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Project",
            default: null
        },
        // The only on/off switch for visibility. The dates below never affect access.
        reporting_status: {
            type: String,
            enum: {
                values: ["Active", "Inactive"],
                message: "Status must be Active or Inactive"
            },
            default: "Active",
            required: true
        },
        // History only: when the relationship started and ended.
        reporting_effectiveFrom: {
            type: Date,
            default: Date.now,
            required: true,
            validate: {
                validator: (date) => date.getTime() <= Date.now(),
                message: "The start date cannot be in the future"
            }
        },
        // null while the link is Active. Filled in when it is deactivated.
        reporting_effectiveUntil: {
            type: Date,
            default: null
        },
        // These links control who can see whom, so record who changed them.
        reporting_createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: [true, "The creating user is required"],
            immutable: true
        },
        reporting_updatedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        }
    },
    {
        timestamps: {
            createdAt: "reporting_createdAt",
            updatedAt: "reporting_updatedAt"
        },
        toJSON: { virtuals: true },
        toObject: { virtuals: true }
    }
);

reportingRelationshipSchema.virtual("reporting_id").get(function () {
    return this._id ? this._id.toString() : undefined;
});

// Rules that compare two fields. This runs before create() and save(), but NOT
// before updateOne() or findOneAndUpdate(), so always change a link with save().
reportingRelationshipSchema.pre("validate", function () {
    // Nobody can report to themselves.
    if (
        this.reporting_employeeId &&
        this.reporting_managerId &&
        this.reporting_employeeId.equals(this.reporting_managerId)
    ) {
        this.invalidate("reporting_managerId", "An employee cannot report to themselves");
    }

    // Keep the end date in step with the status.
    if (this.reporting_status === "Active") {
        this.reporting_effectiveUntil = null;
    } else if (this.reporting_status === "Inactive" && !this.reporting_effectiveUntil) {
        this.reporting_effectiveUntil = new Date();
    }

    if (
        this.reporting_effectiveUntil &&
        this.reporting_effectiveFrom &&
        this.reporting_effectiveUntil < this.reporting_effectiveFrom
    ) {
        this.invalidate("reporting_effectiveUntil", "The end date cannot be before the start date");
    }
});

// Rule: only one ACTIVE link between the same employee and manager.
// partialFilterExpression limits the rule to Active links, so old Inactive ones can stay.
reportingRelationshipSchema.index(
    { reporting_employeeId: 1, reporting_managerId: 1 },
    {
        name: "unique_active_employee_manager",
        unique: true,
        partialFilterExpression: { reporting_status: "Active" }
    }
);

// Rule: only one ACTIVE PRIMARY manager per employee.
reportingRelationshipSchema.index(
    { reporting_employeeId: 1 },
    {
        name: "unique_active_primary_manager",
        unique: true,
        partialFilterExpression: {
            reporting_status: "Active",
            reporting_relationshipType: "Primary"
        }
    }
);

// Speed: walking DOWN ("who reports to this manager?") and
// walking UP ("who does this employee report to?").
reportingRelationshipSchema.index({ reporting_managerId: 1, reporting_status: 1 });
reportingRelationshipSchema.index({ reporting_employeeId: 1, reporting_status: 1 });

// Mongoose turns this model name into the collection "reportingrelationships",
// which is the collection that already exists in Atlas.
module.exports = mongoose.model("ReportingRelationship", reportingRelationshipSchema);
