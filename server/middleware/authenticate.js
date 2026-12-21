const jwt = require("jsonwebtoken");
const User = require("../models/User");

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
