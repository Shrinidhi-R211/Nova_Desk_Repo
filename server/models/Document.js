const mongoose = require("mongoose");

const documentSchema = new mongoose.Schema(
    {
        document_title: {
            type: String,
            required: [true, "Document title is required"],
            trim: true,
            maxlength: 200
        },
        document_description: {
            type: String,
            trim: true,
            maxlength: 1000,
            default: null
        },

        // ---- File metadata (the file itself is NOT stored in MongoDB) ----
        document_originalFileName: {
            type: String,
            required: [true, "Original file name is required"],
            trim: true,
            maxlength: 255
        },
        document_mimeType: {
            type: String,
            required: [true, "File type is required"],
            trim: true,
            lowercase: true,
            maxlength: 150
        },
        document_sizeBytes: {
            type: Number,
            required: [true, "File size is required"],
            min: [1, "Empty files are not allowed"]
        },
        // Internal location of the file in private storage. It is never a public URL
        // and is hidden from normal queries, like user_passwordHash in the User model.
        document_storageKey: {
            type: String,
            required: [true, "Storage key is required"],
            trim: true,
            maxlength: 500,
            select: false
        },

        // ---- Lifecycle ----
        document_status: {
            type: String,
            enum: {
                values: ["Active", "Archived"],
                message: "Status must be Active or Archived"
            },
            default: "Active",
            required: true
        },
        // Provisional: the final values depend on the API contract with the AI service.
        document_indexingStatus: {
            type: String,
            enum: {
                values: ["Not Indexed", "Pending", "Indexed", "Failed"],
                message: "Indexing status must be Not Indexed, Pending, Indexed or Failed"
            },
            default: "Not Indexed",
            required: true
        },

        // ---- Relationships ----
        document_customer: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Customer",
            default: null
        },
        // Off by default: a customer login sees a document only after someone switches
        // this on. On its own, linking a document to a customer shows them nothing.
        document_visibleToCustomer: {
            type: Boolean,
            cast: "Visible to customer must be true or false",
            default: false,
            validate: {
                validator: function (value) { return !value || Boolean(this.document_customer); },
                message: "Link the document to a customer before making it visible to them"
            }
        },
        document_uploadedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: [true, "The uploading user is required"]
        },
        document_updatedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        }
    },
    {
        timestamps: {
            createdAt: "document_createdAt",
            updatedAt: "document_updatedAt"
        },
        toJSON: { virtuals: true },
        toObject: { virtuals: true }
    }
);

documentSchema.virtual("document_id").get(function () {
    return this._id ? this._id.toString() : undefined;
});

module.exports = mongoose.model("Document", documentSchema);