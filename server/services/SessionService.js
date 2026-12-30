const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const Session = require("../models/Session");

// How a login works:
// 1. A long-lived secret sits in a cookie that JavaScript in the page cannot read.
//    It is only good for asking for a new access token.
// 2. The access token (JWT) is short-lived and goes with every API request.
// When the access token expires, the page trades the cookie for a new one,
// until the session itself ends.

const COOKIE_NAME = "novadesk_session";
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

// The choices on the login page. The server decides what they mean, so nobody can
// ask for more than 30 days. Keep in step with STAY_OPTIONS in client Login.jsx.
const SESSION_LENGTHS = {
    "15m": 15 * MINUTE_MS,
    "1d": DAY_MS,
    "7d": 7 * DAY_MS,
    "30d": 30 * DAY_MS
};
const DEFAULT_SESSION_LENGTH = "1d";

const isSessionLength = (value) => Object.hasOwn(SESSION_LENGTHS, value);

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

const cookieOptions = () => ({
    httpOnly: true,
    // Other websites cannot make the browser send this cookie with their requests.
    sameSite: "lax",
    // HTTPS only once the app is live. Your own computer uses plain http.
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth"
});

const readCookie = (req) => {
    const start = `${COOKIE_NAME}=`;
    const cookie = (req.headers.cookie || "").split("; ").find((part) => part.startsWith(start));
    return cookie ? cookie.slice(start.length) : null;
};

const createSession = async (res, user, length) => {
    const rawToken = crypto.randomBytes(32).toString("hex");
    const lifetime = SESSION_LENGTHS[length];

    const session = await Session.create({
        session_user: user._id,
        session_tokenHash: hashToken(rawToken),
        session_expiresAt: new Date(Date.now() + lifetime)
    });

    // maxAge keeps the cookie when the browser is closed, until the chosen time is over.
    res.cookie(COOKIE_NAME, rawToken, { ...cookieOptions(), maxAge: lifetime });
    return session;
};

// The session that belongs to this browser's cookie, or null. MongoDB can take a
// minute to delete an expired session, so the date is checked here too.
const findSession = async (req) => {
    const rawToken = readCookie(req);
    if (!rawToken) return null;
    return Session.findOne({
        session_tokenHash: hashToken(rawToken),
        session_expiresAt: { $gt: new Date() }
    });
};

// Ends the login of this browser only. Returns the deleted session, or null.
const endSession = async (req, res) => {
    const rawToken = readCookie(req);
    res.clearCookie(COOKIE_NAME, cookieOptions());
    if (!rawToken) return null;
    return Session.findOneAndDelete({ session_tokenHash: hashToken(rawToken) });
};

// Ends every login of a user, on all their devices.
const endAllSessions = (userId) => Session.deleteMany({ session_user: userId });

// `sid` ties the token to its session, so authenticate.js can refuse the token as
// soon as the session is gone.
const createAccessToken = (user, session) => jwt.sign(
    {
        sub: user._id.toString(),
        role: user.user_systemRole,
        sid: session._id.toString()
    },
    process.env.JWT_SECRET,
    {
        algorithm: "HS256",
        expiresIn: process.env.JWT_EXPIRES_IN || "15m",
        issuer: "nova-desk"
    }
);

module.exports = {
    DEFAULT_SESSION_LENGTH,
    isSessionLength,
    createSession,
    findSession,
    endSession,
    endAllSessions,
    createAccessToken
};
