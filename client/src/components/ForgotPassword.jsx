import { useState } from "react";
import { Link } from "react-router";
import "../styles/ForgotPassword.css";
import "../styles/SetPasswordForm.css";

const API_URL = (
    import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/$/, "");

export default function ForgotPassword() {
    const [email, setEmail] = useState("");
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();

        setMessage("");
        setError("");
        setLoading(true);

        try {
            const response = await fetch(
                `${API_URL}/api/auth/forgot-password`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        user_email: email
                    })
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Something went wrong.");
            }

            setMessage(data.message);
            setEmail("");

        } catch (err) {
            setError(err.message);

        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fp-page">
            <div className="fp-scene">
                <div className="fp-card">
                    <div className="fp-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="4" y="10.5" width="16" height="10" rx="3" />
                            <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
                            <circle cx="12" cy="15.5" r="1.2" />
                        </svg>
                    </div>

                    <h2 className="fp-title">Forgot Password?</h2>

                    <p className="fp-subtitle">
                        Enter your registered email address.
                        We will send you instructions to reset your password.
                    </p>

                    <form className="fp-form" onSubmit={handleSubmit}>
                        <div className="fp-field">
                            <svg className="fp-field__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <rect x="3" y="5" width="18" height="14" rx="3" />
                                <path d="m4 7.5 8 5.5 8-5.5" />
                            </svg>
                            <input
                                className="fp-input"
                                type="email"
                                placeholder="Enter your email"
                                aria-label="Email address"
                                autoComplete="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                            />
                        </div>

                        <button className="fp-btn" type="submit" disabled={loading}>
                            {loading && <span className="fp-spinner" aria-hidden="true" />}
                            <span>{loading ? "Sending..." : "Send Reset Link"}</span>
                        </button>
                    </form>

                    <div className="fp-status" aria-live="polite">
                        {message && <p className="fp-alert fp-alert--success">{message}</p>}
                        {error && <p className="fp-alert fp-alert--error" role="alert">{error}</p>}
                    </div>

                    <p className="sp-help"><Link to="/login">Back to sign in</Link></p>
                </div>
            </div>
        </div>
    );
}