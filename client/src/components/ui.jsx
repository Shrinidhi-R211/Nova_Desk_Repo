import { useEffect, useRef, useState } from "react";

// Small building blocks shared by every page. To restyle the app later,
// change styles/Workspace.css. These should not need to change.

export function Notice({ type = "info", children }) {
    if (!children) return null;
    return (
        <p className={`nd-notice nd-notice--${type}`} role={type === "error" ? "alert" : "status"}>
            {children}
        </p>
    );
}

// "In Progress" gets the class nd-badge--in-progress, which sets its colour.
export function Badge({ children }) {
    const name = String(children).toLowerCase().replace(/\s+/g, "-");
    return <span className={`nd-badge nd-badge--${name}`}>{children}</span>;
}

// Handles the three states every list has: loading, failed and empty.
export function ListState({ loading, error, isEmpty, emptyText, onRetry, children }) {
    if (error) {
        return (
            <div className="nd-empty">
                <Notice type="error">{error}</Notice>
                {onRetry && <button className="nd-btn" type="button" onClick={onRetry}>Try again</button>}
            </div>
        );
    }
    if (loading && isEmpty) return <p className="nd-empty">Loading...</p>;
    if (isEmpty) return <p className="nd-empty">{emptyText}</p>;
    // While newer data loads, the old rows stay visible but look faded.
    return <div className={loading ? "nd-refreshing" : undefined} aria-busy={loading}>{children}</div>;
}

export function Pagination({ pagination, onPage }) {
    if (!pagination || pagination.totalPages <= 1) return null;
    const { page, totalPages, total } = pagination;
    return (
        <nav className="nd-pagination" aria-label="Pages">
            <button className="nd-btn" type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
            <span>Page {page} of {totalPages} ({total} in total)</span>
            <button className="nd-btn" type="button" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next</button>
        </nav>
    );
}

// Waits until the person stops typing, so the server is not asked for every letter.
export function SearchBox({ label, value, onSearch }) {
    const [text, setText] = useState(value);
    const [lastValue, setLastValue] = useState(value);

    // The search was changed from outside (a menu link clears it), so follow it.
    if (value !== lastValue) {
        setLastValue(value);
        setText(value);
    }

    useEffect(() => {
        if (text === value) return;
        const timer = setTimeout(() => onSearch(text), 300);
        return () => clearTimeout(timer);
    }, [text, value, onSearch]);

    return (
        <input
            className="nd-input nd-search"
            type="search"
            placeholder={label}
            aria-label={label}
            value={text}
            onChange={(e) => setText(e.target.value)}
        />
    );
}

// A dropdown used as a list filter. The first choice, "", means "no filter".
export function FilterSelect({ label, value, onChange, options, allText }) {
    return (
        <select className="nd-input" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
            <option value="">{allText}</option>
            {options.map((option) => {
                const { value: optionValue, text } = typeof option === "string" ? { value: option, text: option } : option;
                return <option key={optionValue} value={optionValue}>{text}</option>;
            })}
        </select>
    );
}

// A label above any input. `hint` is small text below it.
export function Field({ label, hint, wide, children }) {
    return (
        <label className={wide ? "nd-field nd-field--wide" : "nd-field"}>
            <span className="nd-field__label">{label}</span>
            {children}
            {hint && <span className="nd-field__hint">{hint}</span>}
        </label>
    );
}

// <dialog> is built into the browser: it keeps the keyboard inside the window,
// and Esc closes it.
export function Modal({ title, onClose, children }) {
    const dialog = useRef(null);

    useEffect(() => {
        const element = dialog.current;
        element.showModal();
        return () => element.close();
    }, []);

    return (
        <dialog
            ref={dialog}
            className="nd-modal"
            aria-label={title}
            onCancel={(e) => {
                // Closing a file chooser also sends a "cancel" event. Ignore that one.
                if (e.target !== dialog.current) return;
                e.preventDefault();
                onClose();
            }}
        >
            <header className="nd-modal__header">
                <h2>{title}</h2>
                <button className="nd-btn nd-btn--plain" type="button" onClick={onClose} aria-label="Close">✕</button>
            </header>
            {children}
        </dialog>
    );
}

// A form inside a modal. onSave does the request: when it throws, the message is
// shown and the window stays open, so nothing the person typed is lost.
export function ModalForm({ title, saveText = "Save", danger, onSave, onClose, children }) {
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setSaving(true);
        try {
            await onSave();
        } catch (err) {
            setError(err.message);
            setSaving(false);
        }
    };

    return (
        <Modal title={title} onClose={onClose}>
            <form className="nd-form" onSubmit={handleSubmit}>
                {children}
                <Notice type="error">{error}</Notice>
                <footer className="nd-modal__footer">
                    <button className="nd-btn" type="button" onClick={onClose}>Cancel</button>
                    <button className={danger ? "nd-btn nd-btn--danger" : "nd-btn nd-btn--primary"} type="submit" disabled={saving}>
                        {saving ? "Please wait..." : saveText}
                    </button>
                </footer>
            </form>
        </Modal>
    );
}
