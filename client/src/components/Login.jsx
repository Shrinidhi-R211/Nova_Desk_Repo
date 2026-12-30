import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { API_URL, readSession, saveSession } from "../utils/auth";
import "../styles/ForgotPassword.css";
import "../styles/SetPasswordForm.css";

// The server only accepts these values (SESSION_LENGTHS in sessionService.js).
const STAY_OPTIONS = [
    { value: "15m", label: "15 minutes" },
    { value: "1d", label: "1 day" },
    { value: "7d", label: "1 week" },
    { value: "30d", label: "1 month (30 days)" }
];

export default function Login() {
    const navigate = useNavigate();
    const [session] = useState(readSession);

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [sessionLength, setSessionLength] = useState("1d");
    const [error, setError] = useState(
        session?.expired ? "Your login has expired. Please sign in again." : ""
    );
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();

        setError("");
        setLoading(true);

        try {
            const response = await fetch(`${API_URL}/api/auth/login`, {
                method: "POST",
                // Lets the browser store the login cookie.
                credentials: "include",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ user_email: email, password, session_length: sessionLength })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Something went wrong.");
            }

            saveSession(data);
            // replace: the Back button should not return to the login form.
            navigate("/", { replace: true });

        } catch (err) {
            // fetch throws a TypeError when it cannot reach the server at all.
            setError(err instanceof TypeError
                ? "Could not reach the server. Please try again."
                : err.message);

        } finally {
            setLoading(false);
        }
    };

    // Already logged in: skip the form.
    if (session && !session.expired) return <Navigate to="/" replace />;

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

                    <h2 className="fp-title">Sign in to NovaDesk</h2>
                    <p className="fp-subtitle">Use the email address your invitation was sent to.</p>

                    <form className="fp-form" onSubmit={handleSubmit}>
                        <div className="fp-field">
                            <svg className="fp-field__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <rect x="3" y="5" width="18" height="14" rx="3" />
                                <path d="m4 7.5 8 5.5 8-5.5" />
                            </svg>
                            <input
                                className="fp-input"
                                type="email"
                                placeholder="Email address"
                                aria-label="Email address"
                                autoComplete="username"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                            />
                        </div>

                        <div className="fp-field">
                            <svg className="fp-field__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <circle cx="8" cy="15" r="4" />
                                <path d="m11 12 8-8M16 7l3 3" />
                            </svg>
                            <input
                                className="fp-input"
                                type={showPassword ? "text" : "password"}
                                placeholder="Password"
                                aria-label="Password"
                                autoComplete="current-password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                            />
                        </div>

                        <div className="sp-options">
                            <label>
                                Stay signed in for{" "}
                                <select style={{ colorScheme: "dark" }} value={sessionLength} onChange={(e) => setSessionLength(e.target.value)}>
                                    {STAY_OPTIONS.map(({ value, label }) => (
                                        <option key={value} value={value}>{label}</option>
                                    ))}
                                </select>
                            </label>
                            <label className="sp-toggle">
                                <input
                                    type="checkbox"
                                    checked={showPassword}
                                    onChange={(e) => setShowPassword(e.target.checked)}
                                />
                                Show password
                            </label>
                        </div>

                        <button className="fp-btn" type="submit" disabled={loading}>
                            {loading && <span className="fp-spinner" aria-hidden="true" />}
                            <span>{loading ? "Signing in..." : "Sign in"}</span>
                        </button>
                    </form>

                    <div className="fp-status" aria-live="polite">
                        {error && <p className="fp-alert fp-alert--error" role="alert">{error}</p>}
                    </div>

                    <p className="sp-help">
                        Forgot your password? <Link to="/forgot-password">Reset it</Link>
                    </p>
                </div>
            </div>
        </div>
    );
}
