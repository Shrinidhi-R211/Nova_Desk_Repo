import { useEffect, useState } from "react";
import { matchPath, Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { api, SIGNED_OUT_EVENT } from "../utils/api";
import { clearSession, readSession, renewSession } from "../utils/auth";
import { personName } from "../utils/format";
import "../styles/ForgotPassword.css";
import "../styles/Workspace.css";

// The frame around every page after login: the menu, the top bar and the log out
// button. <Outlet /> is the place where the current page appears.
export default function Layout({ pages }) {
    const navigate = useNavigate();
    const { pathname } = useLocation();
    // undefined = still finding out, null = not logged in.
    const [session, setSession] = useState(() => {
        const saved = readSession();
        return saved?.expired ? undefined : saved ?? undefined;
    });
    const [offline, setOffline] = useState(false);
    const [logoutError, setLogoutError] = useState("");
    const [signedOutReason, setSignedOutReason] = useState("");
    const [loggingOut, setLoggingOut] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);

    useEffect(() => {
        // Look at the saved login every 5 seconds and renew it when it has expired. The
        // page stays open meanwhile, so a half-filled form is not lost.
        const checkSession = async () => {
            const saved = readSession();
            if (saved && !saved.expired) {
                setSession(saved);
                return;
            }
            try {
                const { renewed } = await renewSession();
                setSession(renewed ? readSession() : null);
                setOffline(false);
            } catch {
                // The server can't be reached. That is not a logout: try again in 5 seconds.
                setOffline(true);
            }
        };
        checkSession();
        const timer = setInterval(checkSession, 5000);
        // The Back button can bring back an old screen after logging out. Check at once.
        window.addEventListener("pageshow", checkSession);

        // The server refused the login token (see utils/api.js).
        const handleSignedOut = (e) => setSignedOutReason(e.detail || "Please sign in again.");
        window.addEventListener(SIGNED_OUT_EVENT, handleSignedOut);

        return () => {
            clearInterval(timer);
            window.removeEventListener("pageshow", checkSession);
            window.removeEventListener(SIGNED_OUT_EVENT, handleSignedOut);
        };
    }, []);

    if (signedOutReason) {
        return (
            <div className="fp-page">
                <div className="fp-scene">
                    <div className="fp-card">
                        <h2 className="fp-title">You have been signed out</h2>
                        <p className="fp-subtitle">{signedOutReason}</p>
                        <div className="fp-form">
                            <button className="fp-btn" type="button" onClick={() => navigate("/login", { replace: true })}>
                                Go to sign in
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    // Opening the app in a new tab: the cookie decides if there is still a login.
    if (session === undefined) {
        return (
            <div className="nd-app">
                <main className="nd-content" aria-live="polite">
                    <p>{offline ? "Could not reach the server. Trying again..." : "Loading..."}</p>
                </main>
            </div>
        );
    }

    // Login shows the "expired" message itself when it finds an expired session.
    if (!session) return <Navigate to="/login" replace />;

    const { user } = session;
    const allowedPages = pages.filter((page) => page.roles.includes(user.user_systemRole));

    // end: false makes /customers/123 count as part of /customers.
    const isCurrent = ({ path }) => matchPath({ path, end: path === "/" }, pathname);
    const currentPage = allowedPages.find(isCurrent);

    // This only keeps the screen tidy. The real protection is on the server, which
    // checks the role on every request.
    if (!currentPage) return <Navigate to="/" replace />;

    const handleLogout = async () => {
        setLoggingOut(true);
        setLogoutError("");
        try {
            await api("/auth/logout", { method: "POST" });
        } catch (error) {
            // Only the server can delete the login cookie. Pretending to be logged out
            // would let the next person on this computer back in.
            setLogoutError(`You are still signed in. ${error.message}`);
            setLoggingOut(false);
            return;
        }
        clearSession();
        navigate("/login", { replace: true });
    };

    return (
        <div className="nd-app">
            <aside className={menuOpen ? "nd-sidebar nd-sidebar--open" : "nd-sidebar"}>
                <p className="nd-brand">NovaDesk</p>
                <nav className="nd-nav" aria-label="Main menu">
                    {allowedPages.map(({ path, label }) => (
                        <NavLink key={path} to={path} end={path === "/"} className="nd-nav__link" onClick={() => setMenuOpen(false)}>
                            {label}
                        </NavLink>
                    ))}
                </nav>
            </aside>

            <div className="nd-main">
                <header className="nd-topbar">
                    <button
                        className="nd-btn nd-menu-button"
                        type="button"
                        aria-expanded={menuOpen}
                        onClick={() => setMenuOpen(!menuOpen)}
                    >
                        Menu
                    </button>
                    <h1 className="nd-topbar__title">{currentPage.label}</h1>
                    <div className="nd-topbar__user">
                        <span>{personName(user)}</span>
                        <span className="nd-muted">{user.user_systemRole}</span>
                    </div>
                    <button className="nd-btn" type="button" onClick={handleLogout} disabled={loggingOut}>
                        {loggingOut ? "Logging out..." : "Log out"}
                    </button>
                </header>

                {/* Pages read these with useOutletContext(). */}
                <main className="nd-content">
                    {logoutError && <p role="alert">{logoutError}</p>}
                    <Outlet context={{ user, pages: allowedPages }} />
                </main>
            </div>
        </div>
    );
}
