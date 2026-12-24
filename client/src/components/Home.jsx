import { useEffect, useState } from "react";
import { Navigate } from "react-router";
import { API_URL, clearSession, readSession } from "../utils/auth";
import "../styles/ForgotPassword.css";

// Simple signed-in page. The dashboard will replace what it shows.
export default function Home() {
    const [session, setSession] = useState(readSession);
    const [loading, setLoading] = useState(false);

    // Look at the saved login every 5 seconds, so the page notices when it expires.
    useEffect(() => {
        const timer = setInterval(() => setSession(readSession()), 5000);
        return () => clearInterval(timer);
    }, []);

    // Login shows the "expired" message itself when it finds an expired session.
    if (!session || session.expired) return <Navigate to="/login" replace />;

    const { token, user } = session;

    const handleLogout = async () => {
        setLoading(true);

        try {
            await fetch(`${API_URL}/api/auth/logout`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${token}`
                }
            });
        } catch {
            // The server only records the logout time. If it can't be reached,
            // the person must still be able to log out of this browser.
        }

        clearSession();
        setSession(null);
    };

    return (
        <div className="fp-page">
            <div className="fp-scene">
                <div className="fp-card">
                    <div className="fp-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="8" r="4" />
                            <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
                        </svg>
                    </div>

                    <h2 className="fp-title">Welcome, {user.user_firstName}</h2>
                    <p className="fp-subtitle">
                        Signed in as {user.user_email}<br />
                        Role: {user.user_systemRole}
                    </p>

                    <div className="fp-form">
                        <button className="fp-btn" type="button" onClick={handleLogout} disabled={loading}>
                            {loading && <span className="fp-spinner" aria-hidden="true" />}
                            <span>{loading ? "Logging out..." : "Log out"}</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
