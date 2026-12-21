const authorize = (...allowedRoles) => (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.user_systemRole)) {
        return res.status(403).json({ message: "You do not have permission to perform this action." });
    }
    next();
};

module.exports = authorize;
