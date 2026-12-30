const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
require("dotenv").config();

const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const customerRoutes = require("./routes/customerRoutes");
const taskRoutes = require("./routes/taskRoutes");
const reportingRoutes = require("./routes/reportingRoutes");
const documentRoutes = require("./routes/documentRoutes");

const app = express();
const PORT = process.env.PORT || 5000;

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be set to a random value of at least 32 characters.");
}

// Only the NovaDesk frontend may call this API from a browser.
// CLIENT_ORIGIN can hold several origins separated by commas.
const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim());

app.use(helmet());
// credentials: lets the browser send and store the login cookie.
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: "10kb" }));

// Express 5 leaves req.body undefined when a request has no JSON body. Reading a
// field from it would crash the controller (500), so give every request an object.
app.use((req, res, next) => {
    if (req.body === undefined) req.body = {};
    next();
});

app.get("/", (req, res) => {
    res.send("NovaDesk Backend is running!");
});

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/reporting-relationships", reportingRoutes);
app.use("/api/documents", documentRoutes);

app.use((err, req, res, next) => {
    // Malformed or oversized JSON is the client's mistake, not a server error.
    if (err.type === "entity.parse.failed") {
        return res.status(400).json({ message: "Request body must be valid JSON." });
    }
    if (err.type === "entity.too.large") {
        return res.status(413).json({ message: "Request body is too large." });
    }
    console.error(err);
    res.status(500).json({ message: "An unexpected server error occurred." });
});

const startServer = async () => {
    await connectDB();
    app.listen(PORT, () => console.log(`NovaDesk server running on port ${PORT}`));
};

// Start only when run directly (node server.js), so tests can import the app.
if (require.main === module) {
    startServer().catch((error) => {
        console.error("Server startup failed:", error.message);
        process.exit(1);
    });
}

module.exports = app;
