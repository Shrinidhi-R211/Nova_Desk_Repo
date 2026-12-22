const mongoose = require("mongoose");

const taskSchema = new mongoose.Schema(
    {
        task_title: {
            type: String,
            required: [true, "Task title is required"],
            trim: true,
            maxlength: 150
        },
        task_description: {
            type: String,
            trim: true,
            maxlength: 2000,
            default: null
        },
        task_status: {
            type: String,
            enum: {
                values: ["To Do", "In Progress", "Completed", "Cancelled"],
                message: "Status must be To Do, In Progress, Completed or Cancelled"
            },
            default: "To Do",
            required: true
        },
        task_priority: {
            type: String,
            enum: {
                values: ["Low", "Medium", "High"],
                message: "Priority must be Low, Medium or High"
            },
            default: "Medium",
            required: true
        },
        task_dueDate: {
            type: Date,
            default: null
        },
        // Optional relationships: null means "unassigned" or "not linked to a customer".
        task_assignedTo: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },
        task_customer: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Customer",
            default: null
        },
        // Required relationship: every task records who created it.
        task_createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: [true, "The creating user is required"]
        },
        task_updatedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        }
    },
    {
        timestamps: {
            createdAt: "task_createdAt",
            updatedAt: "task_updatedAt"
        },
        toJSON: { virtuals: true },
        toObject: { virtuals: true }
    }
);

taskSchema.virtual("task_id").get(function () {
    return this._id ? this._id.toString() : undefined;
});

// Speeds up "tasks assigned to me" and the Employee customer lookup.
taskSchema.index({ task_assignedTo: 1, task_status: 1 });
taskSchema.index({ task_customer: 1 });

module.exports = mongoose.model("Task", taskSchema);