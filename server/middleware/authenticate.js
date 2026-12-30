const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Session = require("../models/Session");

const authenticate = async (req, res, next) => {
    try {
        const authorization = req.headers.authorization || "";
        const [scheme, token] = authorization.split(" ");

        if (scheme !== "Bearer" || !token) {
            return res.status(401).json({ message: "Authentication required." });
        }

        const payload = jwt.verify(token, process.env.JWT_SECRET, {
            issuer: "nova-desk",
            algorithms: ["HS256"]
        });

        // The session is gone after a logout, a password reset or when its time is over.
        const session = payload.sid && await Session.exists({
            _id: payload.sid,
            session_user: payload.sub,
            session_expiresAt: { $gt: new Date() }
        });
        if (!session) {
            return res.status(401).json({ message: "Your login has ended. Please sign in again." });
        }

        const user = await User.findById(payload.sub);
        if (!user || user.user_accountStatus !== "Active") {
            return res.status(401).json({ message: "This account cannot access the application." });
        }

        req.user = user;
        next();
    } catch (error) {
        return res.status(401).json({ message: "Invalid or expired authentication token." });
    }
};

module.exports = authenticate;
