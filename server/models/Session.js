const mongoose = require("mongoose");

// One document per login (per browser). Deleting it ends that login at once.
const sessionSchema = new mongoose.Schema(
    {
        session_user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true
        },
        // SHA-256 hash of the secret in the browser's cookie. The secret itself is
        // never stored, so a leaked database cannot be used to log in.
        session_tokenHash: {
            type: String,
            required: true,
            unique: true
        },
        // Set once at login and never moved, so using the app does not extend it.
        session_expiresAt: {
            type: Date,
            required: true
        }
    },
    {
        timestamps: {
            createdAt: "session_createdAt",
            updatedAt: "session_updatedAt"
        }
    }
);

// MongoDB deletes a session by itself once session_expiresAt has passed.
sessionSchema.index({ session_expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("Session", sessionSchema);
