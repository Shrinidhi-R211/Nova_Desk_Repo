// Everything about "who is logged in" lives in this file, so pages never
// touch the browser's storage themselves.

// On your computer the API has its own address. On the live site this is empty, so
// requests go to the site's own address and Vercel passes them on to the server
// (see vercel.json). The browser then treats both as one website. If the live site
// called the server directly, browsers could block the login cookie.
export const API_URL = import.meta.env.DEV
    ? (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/$/, "")
    : "";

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

const requestRenewal = async () => {
    const before = readSession();
    // credentials: "include" sends the login cookie. This code cannot read that cookie.
    const response = await fetch(`${API_URL}/api/auth/refresh`, {
        method: "POST",
        credentials: "include"
    });
    const data = await response.json().catch(() => ({}));

    if (response.status === 401) return { renewed: false, message: data.message };
    if (!response.ok) throw new Error(data.message || "Could not renew the login.");

    saveSession(data);
    // Someone else logged in from another tab. Start again, so that this tab
    // doesn't keep showing the previous person's data.
    if (before && before.user.user_id !== data.user.user_id) window.location.replace("/");
    return { renewed: true };
};

// Gets a new token without asking for the password. Returns { renewed, message }.
// Throws when the server can't be reached, because that does not mean "signed out".
// Several requests can need this at the same moment: they all share one renewal.
let renewal = null;
export const renewSession = () => {
    renewal ??= requestRenewal().finally(() => { renewal = null; });
    return renewal;
};
