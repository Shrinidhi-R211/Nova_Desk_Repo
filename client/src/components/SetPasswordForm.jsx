import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import "../styles/ForgotPassword.css";
import "../styles/SetPasswordForm.css";

const API_URL = (
    import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/$/, "");

// Same rules as the server, so mistakes show up before a request is sent.
// The server still checks again, because browser checks can be bypassed.
const findPasswordProblem = (password, confirmPassword) => {
    if (password.length < 8) return "Password must be at least 8 characters.";
    if (new TextEncoder().encode(password).length > 72) return "Password is too long. Please use a shorter one.";
    if (password !== confirmPassword) return "The two passwords do not match.";
    return "";
};

// Shared by the Reset Password and Activate Account pages. Both send
// { token, password } to the server; only the endpoint and wording differ.
export default function SetPasswordForm({ endpoint, title, subtitle, buttonText, help }) {
    // Reads the token from the emailed link: /reset-password?token=...
    const [searchParams] = useSearchParams();
    const token = searchParams.get("token");

    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();

        const problem = findPasswordProblem(password, confirmPassword);
        setError(problem);
        if (problem) return;

        setLoading(true);

        try {
            const response = await fetch(`${API_URL}${endpoint}`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ token, password })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Something went wrong.");
            }

            setMessage(data.message);

        } catch (err) {
            // fetch throws a TypeError when it cannot reach the server at all.
            setError(err instanceof TypeError
                ? "Could not reach the server. Please try again."
                : err.message);

        } finally {
            setLoading(false);
        }
    };

    const visibleError = token
        ? error
        : "This link is incomplete. Open the link from your email again.";

    const passwordFields = [
        { label: "New password", value: password, onChange: setPassword },
        { label: "Confirm new password", value: confirmPassword, onChange: setConfirmPassword }
    ];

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

                    <h2 className="fp-title">{title}</h2>
                    <p className="fp-subtitle">{subtitle}</p>

                    {/* The link works only once, so the form goes away after success. */}
                    {token && !message && (
                        <form className="fp-form" onSubmit={handleSubmit}>
                            {passwordFields.map(({ label, value, onChange }) => (
                                <div className="fp-field" key={label}>
                                    <svg className="fp-field__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                        <circle cx="8" cy="15" r="4" />
                                        <path d="m11 12 8-8M16 7l3 3" />
                                    </svg>
                                    <input
                                        className="fp-input"
                                        type={showPassword ? "text" : "password"}
                                        placeholder={label}
                                        aria-label={label}
                                        autoComplete="new-password"
                                        value={value}
                                        onChange={(e) => onChange(e.target.value)}
                                        required
                                    />
                                </div>
                            ))}

                            <div className="sp-options">
                                <span>At least 8 characters</span>
                                <label className="sp-toggle">
                                    <input
                                        type="checkbox"
                                        checked={showPassword}
                                        onChange={(e) => setShowPassword(e.target.checked)}
                                    />
                                    Show passwords
                                </label>
                            </div>

                            <button className="fp-btn" type="submit" disabled={loading}>
                                {loading && <span className="fp-spinner" aria-hidden="true" />}
                                <span>{loading ? "Saving..." : buttonText}</span>
                            </button>
                        </form>
                    )}

                    <div className="fp-status" aria-live="polite">
                        {message && <p className="fp-alert fp-alert--success">{message}</p>}
                        {visibleError && <p className="fp-alert fp-alert--error" role="alert">{visibleError}</p>}
                    </div>

                    <p className="sp-help">
                        {message ? <Link to="/login">Go to sign in</Link> : help}
                    </p>
                </div>
            </div>
        </div>
    );
}
