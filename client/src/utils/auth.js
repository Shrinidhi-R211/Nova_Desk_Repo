// Everything about "who is logged in" lives in this file, so pages never
// touch the browser's storage themselves.

export const API_URL = (
    import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/$/, "");

const STORAGE_KEY = "novadesk_session";

// A login token has three parts: header.payload.signature. The payload can be
// read by anyone and says when the token was issued (iat) and ends (exp), in seconds.
const getLifetimeMs = (token) => {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { iat, exp } = JSON.parse(atob(payload));
    return (exp - iat) * 1000;
};

// sessionStorage survives a page refresh and is emptied when the tab is closed.
export const saveSession = ({ token, user }) => {
    // Counted from now, so a wrong clock on this computer does not matter.
    const expiresAt = Date.now() + getLifetimeMs(token);
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ token, user, expiresAt }));
};

// Returns null when nobody has logged in, otherwise { token, user, expired }.
// This only decides which page to show. The server checks the token on every request.
export const readSession = () => {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (!saved) return null;

    const { token, user, expiresAt } = JSON.parse(saved);
    return { token, user, expired: Date.now() >= expiresAt };
};

export const clearSession = () => sessionStorage.removeItem(STORAGE_KEY);
