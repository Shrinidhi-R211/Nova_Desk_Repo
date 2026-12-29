import { useCallback, useState } from "react";
import { Link, useOutletContext } from "react-router";
import { api, toQuery, useApi } from "../utils/api";
import { changedFields } from "../utils/format";
import useFilters from "../utils/useFilters";
import { Badge, Field, FilterSelect, ListState, ModalForm, Notice, Pagination, SearchBox } from "./ui";

const STATUSES = ["Lead", "Active", "Inactive", "Archived"];

const toForm = (customer) => ({
    customer_companyName: customer?.customer_companyName || "",
    customer_contactName: customer?.customer_contactName || "",
    customer_contactEmail: customer?.customer_contactEmail || "",
    customer_contactPhone: customer?.customer_contactPhone || "",
    customer_status: customer?.customer_status || "Lead",
    customer_notes: customer?.customer_notes || ""
});

// Creates a new customer, or edits `customer` when one is given. Also used by the
// page of a single customer.
export function CustomerForm({ customer, onClose, onSaved }) {
    const [form, setForm] = useState(() => toForm(customer));
    const setField = (e) => setForm({ ...form, [e.target.name]: e.target.value });

    const handleSave = async () => {
        const changes = changedFields(toForm(customer), form);
        if (customer && Object.keys(changes).length === 0) return onClose();

        const data = customer
            ? await api(`/customers/${customer.customer_id}`, { method: "PATCH", body: changes })
            : await api("/customers", { method: "POST", body: changes });
        onSaved(data.message);
    };

    const isArchiving = form.customer_status === "Archived" && customer?.customer_status !== "Archived";

    return (
        <ModalForm title={customer ? "Edit customer" : "New customer"} onSave={handleSave} onClose={onClose}>
            <div className="nd-form__grid">
                <Field label="Company name" wide>
                    <input className="nd-input" name="customer_companyName" value={form.customer_companyName} onChange={setField} maxLength={150} required />
                </Field>
                <Field label="Contact person">
                    <input className="nd-input" name="customer_contactName" value={form.customer_contactName} onChange={setField} maxLength={100} />
                </Field>
                <Field label="Status">
                    <select className="nd-input" name="customer_status" value={form.customer_status} onChange={setField}>
                        {STATUSES.map((status) => <option key={status}>{status}</option>)}
                    </select>
                </Field>
                <Field label="Contact email">
                    <input className="nd-input" type="email" name="customer_contactEmail" value={form.customer_contactEmail} onChange={setField} maxLength={254} />
                </Field>
                <Field label="Contact phone">
                    <input className="nd-input" type="tel" name="customer_contactPhone" value={form.customer_contactPhone} onChange={setField} maxLength={20} />
                </Field>
                <Field label="Notes" hint="Only staff can see these." wide>
                    <textarea className="nd-input" name="customer_notes" value={form.customer_notes} onChange={setField} maxLength={5000} />
                </Field>
            </div>
            {isArchiving && (
                <Notice type="warning">
                    Archiving hides this customer from the list. Their logins will no longer see any documents.
                </Notice>
            )}
        </ModalForm>
    );
}

export default function Customers() {
    const { user } = useOutletContext();
    const isEmployee = user.user_systemRole === "Employee";

    const { filters, setFilter } = useFilters(["search", "status"]);
    const { data, error, loading, reload } = useApi(`/customers${toQuery(filters)}`);
    const customers = data?.customers || [];

    const [creating, setCreating] = useState(false);
    const [message, setMessage] = useState("");

    const handleSearch = useCallback((text) => setFilter("search", text), [setFilter]);

    const handleSaved = (text) => {
        setCreating(false);
        setMessage(text);
        reload();
    };

    const emptyText = isEmployee
        ? "No customers found. You see a customer here when you are on their team, or when one of your tasks is linked to them."
        : "No customers found.";

    return (
        <>
            <div className="nd-toolbar">
                <SearchBox label="Search customers" value={filters.search} onSearch={handleSearch} />
                <FilterSelect label="Status" allText="All except archived" value={filters.status} options={STATUSES} onChange={(value) => setFilter("status", value)} />
                {!isEmployee && (
                    <div className="nd-toolbar__end">
                        <button className="nd-btn nd-btn--primary" type="button" onClick={() => setCreating(true)}>New customer</button>
                    </div>
                )}
            </div>

            <Notice type="success">{message}</Notice>

            <ListState loading={loading} error={error} onRetry={reload} isEmpty={!customers.length} emptyText={emptyText}>
                <div className="nd-table-wrap">
                    <table className="nd-table">
                        <thead>
                            <tr>
                                <th>Company</th>
                                <th>Status</th>
                                <th>Contact</th>
                                <th>Phone</th>
                            </tr>
                        </thead>
                        <tbody>
                            {customers.map((customer) => (
                                <tr key={customer.customer_id}>
                                    <td className="nd-table__main">
                                        <Link to={`/customers/${customer.customer_id}`}>{customer.customer_companyName}</Link>
                                    </td>
                                    <td><Badge>{customer.customer_status}</Badge></td>
                                    <td>
                                        {customer.customer_contactName || "–"}
                                        <small>{customer.customer_contactEmail}</small>
                                    </td>
                                    <td className="nd-nowrap">{customer.customer_contactPhone || "–"}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </ListState>

            <Pagination pagination={data?.pagination} onPage={(page) => setFilter("page", String(page))} />

            {creating && <CustomerForm onClose={() => setCreating(false)} onSaved={handleSaved} />}
        </>
    );
}
