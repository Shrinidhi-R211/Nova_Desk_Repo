import { useCallback, useState } from "react";
import { useOutletContext } from "react-router";
import { api, fetchAll, toQuery, useApi, useLoad } from "../utils/api";
import { changedFields, formatDate, formatSize, personName } from "../utils/format";
import useFilters from "../utils/useFilters";
import { Badge, Field, FilterSelect, ListState, ModalForm, Notice, Pagination, SearchBox } from "./ui";

const MAX_FILE_BYTES = 10 * 1024 * 1024; // same limit as the server
// A browser can show these two itself. Word files can only be downloaded.
const VIEWABLE_TYPES = ["application/pdf", "text/plain"];

const canShare = (user) => ["Admin", "Manager"].includes(user.user_systemRole);

const toForm = (document) => ({
    document_title: document?.document_title || "",
    document_description: document?.document_description || "",
    document_customer: document?.document_customer?._id || "",
    document_visibleToCustomer: document?.document_visibleToCustomer || false
});

// Uploads a new document, or edits `document` when one is given. The file itself
// cannot be replaced: a new version is a new document.
function DocumentForm({ document, user, customers, onClose, onSaved }) {
    const [form, setForm] = useState(() => toForm(document));
    const [file, setFile] = useState(null);

    const setField = (e) => setForm({ ...form, [e.target.name]: e.target.value });

    // Turn sharing off when the company changes, so a new company never sees a
    // file by accident. The server does the same.
    const handleCustomer = (e) =>
        setForm({ ...form, document_customer: e.target.value, document_visibleToCustomer: false });

    const saveNew = () => {
        if (file.size > MAX_FILE_BYTES) throw new Error("The file is too large. The limit is 10 MB.");
        const body = new FormData();
        for (const [field, value] of Object.entries(form)) {
            if (value) body.append(field, value);
        }
        body.append("file", file);
        return api("/documents", { method: "POST", body });
    };

    const saveChanges = () => {
        const changes = changedFields(toForm(document), form);
        // The server resets the switch for a new company, so always say what it should be.
        if ("document_customer" in changes) changes.document_visibleToCustomer = form.document_visibleToCustomer;
        if (Object.keys(changes).length === 0) return null;
        return api(`/documents/${document.document_id}`, { method: "PATCH", body: changes });
    };

    const handleSave = async () => {
        const data = await (document ? saveChanges() : saveNew());
        if (data) onSaved(data.message);
        else onClose();
    };

    // Keep the current company in the list, even when it has been archived since.
    const current = document?.document_customer;
    const options = !current || customers.some((customer) => customer.customer_id === current._id)
        ? customers
        : [{ customer_id: current._id, customer_companyName: current.customer_companyName }, ...customers];

    return (
        <ModalForm title={document ? "Edit document" : "Upload document"} saveText={document ? "Save" : "Upload"} onSave={handleSave} onClose={onClose}>
            {!document && (
                <Field label="File" hint="PDF, DOCX or TXT, up to 10 MB.">
                    <input className="nd-input" type="file" accept=".pdf,.docx,.txt" onChange={(e) => setFile(e.target.files[0] || null)} required />
                </Field>
            )}
            <Field label="Title" hint={document ? undefined : "Leave empty to use the file name."}>
                <input className="nd-input" name="document_title" value={form.document_title} onChange={setField} maxLength={200} required={Boolean(document)} />
            </Field>
            <Field label="Description">
                <textarea className="nd-input" name="document_description" value={form.document_description} onChange={setField} maxLength={1000} />
            </Field>
            <Field label="Customer">
                <select className="nd-input" value={form.document_customer} onChange={handleCustomer}>
                    <option value="">No customer</option>
                    {options.map(({ customer_id, customer_companyName }) => (
                        <option key={customer_id} value={customer_id}>{customer_companyName}</option>
                    ))}
                </select>
            </Field>
            {canShare(user) ? (
                <label className="nd-check">
                    <input
                        type="checkbox"
                        checked={form.document_visibleToCustomer}
                        disabled={!form.document_customer}
                        onChange={(e) => setForm({ ...form, document_visibleToCustomer: e.target.checked })}
                    />
                    This customer can see the document
                </label>
            ) : (
                <Notice>Only a Manager or Admin can make a document visible to a customer.</Notice>
            )}
        </ModalForm>
    );
}

// Whose uploads may this person change? null = everyone's (Admin). This only decides
// which buttons to show. The server checks again.
const loadEditableUploaders = async (user) => {
    if (user.user_systemRole === "Admin") return null;
    if (user.user_systemRole !== "Manager") return [user.user_id];
    const team = await fetchAll("/reporting-relationships/reports", "reports");
    return [user.user_id, ...team.map((person) => person.user_id)];
};

export default function Documents() {
    const { user } = useOutletContext();
    const isCustomer = user.user_systemRole === "Customer";

    const { filters, setFilter } = useFilters(["search", "customer", "uploadedBy", "status"]);
    const { data, error, loading, reload } = useApi(`/documents${toQuery(filters)}`);
    const documents = data?.documents || [];

    // Customers may not ask for either of these, and don't need them.
    const { data: staffData, error: staffError } = useLoad("document choices", async () => {
        if (isCustomer) return null;
        const [customers, uploaders] = await Promise.all([
            fetchAll("/customers", "customers"),
            loadEditableUploaders(user)
        ]);
        return { customers, uploaders };
    });
    const customers = staffData?.customers || [];

    // null = closed, "new" = upload form, otherwise the document being edited.
    const [openDocument, setOpenDocument] = useState(null);
    const [archiving, setArchiving] = useState(null);
    const [notice, setNotice] = useState(null);

    const handleSearch = useCallback((text) => setFilter("search", text), [setFilter]);

    const canEdit = (document) => {
        if (isCustomer || !staffData) return false;
        return !staffData.uploaders || staffData.uploaders.includes(document.document_uploadedBy?._id);
    };

    const handleSaved = (message) => {
        setOpenDocument(null);
        setArchiving(null);
        setNotice({ type: "success", text: message });
        reload();
    };

    const setStatus = async (document, status) => {
        await api(`/documents/${document.document_id}`, { method: "PATCH", body: { document_status: status } });
        handleSaved(status === "Archived" ? "Document archived." : "Document restored.");
    };

    const showError = (err) => setNotice({ type: "error", text: err.message });

    // The server gives a private link that works for 60 seconds.
    const handleDownload = async (document) => {
        setNotice(null);
        try {
            const { url } = await api(`/documents/${document.document_id}/download`);
            window.location.assign(url);
        } catch (err) {
            showError(err);
        }
    };

    const handleView = async (document) => {
        setNotice(null);
        // Open the tab first: browsers block a new tab that opens long after the click.
        const tab = window.open("", "_blank");
        try {
            const { url } = await api(`/documents/${document.document_id}/download?view=true`);
            if (!tab) throw new Error("Your browser blocked the new tab. Allow pop-ups for this site, or use Download.");
            tab.opener = null; // the opened page must not be able to control this one
            tab.location.replace(url);
        } catch (err) {
            tab?.close();
            showError(err);
        }
    };

    const customerOptions = customers.map(({ customer_id, customer_companyName }) => ({ value: customer_id, text: customer_companyName }));

    return (
        <>
            <div className="nd-toolbar">
                <SearchBox label="Search documents" value={filters.search} onSearch={handleSearch} />
                {!isCustomer && (
                    <>
                        <FilterSelect label="Customer" allText="All customers" value={filters.customer} options={customerOptions} onChange={(value) => setFilter("customer", value)} />
                        <FilterSelect label="Uploaded by" allText="Uploaded by anyone" value={filters.uploadedBy} options={[{ value: "me", text: "Uploaded by me" }]} onChange={(value) => setFilter("uploadedBy", value)} />
                        <FilterSelect label="Status" allText="Active" value={filters.status} options={["Archived"]} onChange={(value) => setFilter("status", value)} />
                        <div className="nd-toolbar__end">
                            <button className="nd-btn nd-btn--primary" type="button" onClick={() => setOpenDocument("new")}>Upload document</button>
                        </div>
                    </>
                )}
            </div>

            <Notice type="error">{staffError}</Notice>
            {notice && <Notice type={notice.type}>{notice.text}</Notice>}

            <ListState
                loading={loading}
                error={error}
                onRetry={reload}
                isEmpty={!documents.length}
                emptyText={isCustomer && !filters.search ? "Nothing has been shared with you yet." : "No documents found."}
            >
                <div className="nd-table-wrap">
                    <table className="nd-table">
                        <thead>
                            <tr>
                                <th>Document</th>
                                {!isCustomer && <th>Customer</th>}
                                {!isCustomer && <th>Uploaded by</th>}
                                <th>Added</th>
                                <th>Size</th>
                                <th><span aria-label="Actions" /></th>
                            </tr>
                        </thead>
                        <tbody>
                            {documents.map((document) => (
                                <tr key={document.document_id}>
                                    <td className="nd-table__main">
                                        {document.document_title}
                                        <small>{document.document_description || document.document_originalFileName}</small>
                                    </td>
                                    {!isCustomer && (
                                        <td>
                                            {document.document_customer?.customer_companyName || "–"}
                                            {document.document_customer && (
                                                <small>{document.document_visibleToCustomer ? "Customer can see it" : "Staff only"}</small>
                                            )}
                                        </td>
                                    )}
                                    {!isCustomer && <td>{personName(document.document_uploadedBy) || "–"}</td>}
                                    <td className="nd-nowrap">{formatDate(document.document_createdAt)}</td>
                                    <td className="nd-nowrap">{formatSize(document.document_sizeBytes)}</td>
                                    <td>
                                        <div className="nd-table__actions">
                                            {document.document_status === "Archived" && <Badge>Archived</Badge>}
                                            {VIEWABLE_TYPES.includes(document.document_mimeType) && (
                                                <button className="nd-btn" type="button" onClick={() => handleView(document)}>View</button>
                                            )}
                                            <button className="nd-btn" type="button" onClick={() => handleDownload(document)}>Download</button>
                                            {canEdit(document) && (
                                                <>
                                                    <button className="nd-btn" type="button" onClick={() => setOpenDocument(document)}>Edit</button>
                                                    {document.document_status === "Archived" ? (
                                                        <button className="nd-btn" type="button" onClick={() => setStatus(document, "Active").catch(showError)}>Restore</button>
                                                    ) : (
                                                        <button className="nd-btn nd-btn--danger" type="button" onClick={() => setArchiving(document)}>Archive</button>
                                                    )}
                                                </>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </ListState>

            <Pagination pagination={data?.pagination} onPage={(page) => setFilter("page", String(page))} />

            {openDocument && (
                <DocumentForm
                    document={openDocument === "new" ? null : openDocument}
                    user={user}
                    customers={customers}
                    onClose={() => setOpenDocument(null)}
                    onSaved={handleSaved}
                />
            )}

            {archiving && (
                <ModalForm title="Archive document" saveText="Archive" danger onSave={() => setStatus(archiving, "Archived")} onClose={() => setArchiving(null)}>
                    <p>
                        Archive "{archiving.document_title}"? It leaves the list, and a customer can no longer see it.
                        You can restore it later from the Archived filter.
                    </p>
                </ModalForm>
            )}
        </>
    );
}
