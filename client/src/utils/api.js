import { useCallback, useEffect, useState } from "react";
import { API_URL, clearSession, readSession, renewSession } from "./auth";

// Every page talks to the server through this file, so the login token and
// the error messages are handled in one place.

// The Layout listens for this event and shows the "signed out" screen.
export const SIGNED_OUT_EVENT = "novadesk:signed-out";

// "Task details are invalid." does not tell a person what to fix, so prefer
// the message of each wrong field when the server sends them.
const getErrorMessage = (data) => {
    if (data.errors) return Object.values(data.errors).join(" ");
    return data.message || "Something went wrong. Please try again.";
};

const sendRequest = (path, method, body) => {
    const headers = {};
    const session = readSession();
    if (session) headers.Authorization = `Bearer ${session.token}`;

    // FormData carries a file. The browser must set its Content-Type itself.
    const isForm = body instanceof FormData;
    if (body && !isForm) headers["Content-Type"] = "application/json";

    return fetch(`${API_URL}/api${path}`, {
        method,
        headers,
        credentials: "include",
        body: body && !isForm ? JSON.stringify(body) : body
    });
};

// Examples: api("/tasks"), api("/tasks", { method: "POST", body: { task_title: "Call" } })
export const api = async (path, { method = "GET", body } = {}) => {
    let response;
    let signedOutMessage;
    try {
        response = await sendRequest(path, method, body);
        // 401 = the token expired or was refused. Renew it and try once more. The
        // server checks the token before doing anything, so nothing happens twice.
        if (response.status === 401) {
            const { renewed, message } = await renewSession();
            if (renewed) response = await sendRequest(path, method, body);
            else signedOutMessage = message;
        }
    } catch {
        // fetch only fails like this when it cannot reach the server at all.
        throw new Error("Could not reach the server. Check that it is running and try again.");
    }

    // If the answer is not JSON (a proxy's error page, for example), use {}.
    const data = await response.json().catch(() => ({}));

    // Still 401: the login has really ended, or the account was suspended.
    if (response.status === 401) {
        clearSession();
        window.dispatchEvent(new CustomEvent(SIGNED_OUT_EVENT, { detail: signedOutMessage || data.message }));
    }
    if (!response.ok) throw new Error(getErrorMessage(data));
    return data;
};

// Turns { status: "Active", search: "" } into "?status=Active". Empty values are left out.
export const toQuery = (values) => {
    const filled = Object.entries(values).filter(([, value]) => value !== "" && value != null);
    return filled.length ? `?${new URLSearchParams(filled)}` : "";
};

// The server sends lists in pages of 50 at most. Dropdowns need every item, so
// this asks for page after page. Example: fetchAll("/customers", "customers")
export const fetchAll = async (path, key, filters = {}) => {
    const items = [];
    let page = 1;
    let totalPages = 1;
    while (page <= totalPages) {
        const data = await api(path + toQuery({ ...filters, page, limit: 50 }));
        items.push(...data[key]);
        totalPages = data.pagination.totalPages;
        page += 1;
    }
    return items;
};

// Loads data when a page opens, and again when `key` changes or reload() is called.
// `load` is the function that fetches. `key` is a text that describes what it fetches.
export const useLoad = (key, load) => {
    const [version, setVersion] = useState(0);
    const [result, setResult] = useState({ request: null, data: null, error: "" });
    const request = `${version} ${key}`;

    useEffect(() => {
        // When the filters change quickly, an old answer can arrive after a new
        // one. `current` makes sure only the newest answer is used.
        let current = true;
        load().then(
            (data) => current && setResult({ request, data, error: "" }),
            (error) => current && setResult({ request, data: null, error: error.message })
        );
        return () => { current = false; };
        // `load` is a new function on every render, so `request` decides when to run.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [request]);

    const reload = useCallback(() => setVersion((number) => number + 1), []);

    return { data: result.data, error: result.error, loading: result.request !== request, reload };
};

// The most common case: load one address of the API.
export const useApi = (path) => useLoad(path, () => api(path));
