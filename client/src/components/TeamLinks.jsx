import { useState } from "react";
import { useOutletContext } from "react-router";
import { api, fetchAll, toQuery, useApi, useLoad } from "../utils/api";
import { changedFields, formatDate, personName } from "../utils/format";
import useFilters from "../utils/useFilters";
import { Badge, Field, FilterSelect, ListState, ModalForm, Notice, Pagination } from "./ui";

const TYPES = ["Primary", "Functional"];

// Same limits as the server: a report is an active or invited Employee or Manager,
// and a manager is an active Manager.
const loadPeople = async () => {
    const [employees, managers] = await Promise.all([
        fetchAll("/users", "users", { role: "Employee" }),
        fetchAll("/users", "users", { role: "Manager" })
    ]);
    return {
        reports: [...employees, ...managers]
            .filter((person) => ["Active", "Invited"].includes(person.user_accountStatus))
            .sort((a, b) => personName(a).localeCompare(personName(b))),
        managers: managers.filter((person) => person.user_accountStatus === "Active")
    };
};

const toForm = (link) => ({
    reporting_employeeId: link?.reporting_employeeId?._id || "",
    reporting_managerId: link?.reporting_managerId?._id || "",
    reporting_relationshipType: link?.reporting_relationshipType || "Primary",
    reporting_department: link?.reporting_department || ""
});

// Creates a new link, or edits `link` when one is given. The two people of a link
// can never change: end the link and create a new one, so the history stays true.
function LinkForm({ link, onClose, onSaved }) {
    const [form, setForm] = useState(() => toForm(link));
    const { data: people, error } = useLoad("link people", async () => (link ? null : loadPeople()));

    const setField = (e) => setForm({ ...form, [e.target.name]: e.target.value });

    const handleSave = async () => {
        if (!link) {
            const data = await api("/reporting-relationships", { method: "POST", body: form });
            return onSaved(data.message);
        }
        const changes = changedFields(toForm(link), form);
        if (Object.keys(changes).length === 0) return onClose();
        const data = await api(`/reporting-relationships/${link.reporting_id}`, { method: "PATCH", body: changes });
        onSaved(data.message);
    };

    const personOptions = (list) => list?.map((person) => (
        <option key={person.user_id} value={person.user_id}>{personName(person)} ({person.user_systemRole})</option>
    ));

    return (
        <ModalForm title={link ? "Edit team link" : "New team link"} onSave={handleSave} onClose={onClose}>
            {link ? (
                <p>{personName(link.reporting_employeeId)} reports to {personName(link.reporting_managerId)}.</p>
            ) : (
                <>
                    <Field label="Person">
                        <select className="nd-input" name="reporting_employeeId" value={form.reporting_employeeId} onChange={setField} disabled={!people} required>
                            <option value="">Choose a person</option>
                            {personOptions(people?.reports)}
                        </select>
                    </Field>
                    <Field label="Reports to">
                        <select className="nd-input" name="reporting_managerId" value={form.reporting_managerId} onChange={setField} disabled={!people} required>
                            <option value="">Choose a manager</option>
                            {personOptions(people?.managers)}
                        </select>
                    </Field>
                </>
            )}
            <Field label="Type" hint="Primary is the main manager, one per person. Functional is any extra manager. Both see the person's work.">
                <select className="nd-input" name="reporting_relationshipType" value={form.reporting_relationshipType} onChange={setField}>
                    {TYPES.map((type) => <option key={type}>{type}</option>)}
                </select>
            </Field>
            <Field label="Department (optional)" hint="A label only. It does not change who sees what.">
                <input className="nd-input" name="reporting_department" value={form.reporting_department} onChange={setField} maxLength={100} />
            </Field>
            <Notice type="error">{error}</Notice>
        </ModalForm>
    );
}

// Who reports to whom. This decides whose tasks and documents a Manager sees.
// Admins change the links. A Manager can only read the links they are part of.
export default function TeamLinks() {
    const { user } = useOutletContext();
    const isAdmin = user.user_systemRole === "Admin";

    const { filters, setFilter } = useFilters(["type", "status"]);
    const { data, error, loading, reload } = useApi(`/reporting-relationships${toQuery(filters)}`);
    const links = data?.relationships || [];

    // null = closed, "new" = empty form, otherwise the link being edited.
    const [openLink, setOpenLink] = useState(null);
    const [ending, setEnding] = useState(null);
    const [message, setMessage] = useState("");

    const handleSaved = (text) => {
        setOpenLink(null);
        setEnding(null);
        setMessage(text);
        reload();
    };

    const handleEnd = async () => {
        await api(`/reporting-relationships/${ending.reporting_id}/deactivate`, { method: "PATCH" });
        handleSaved("Team link ended.");
    };

    return (
        <>
            <div className="nd-toolbar">
                <FilterSelect label="Status" allText="Active and ended" value={filters.status} options={[{ value: "Active", text: "Active" }, { value: "Inactive", text: "Ended" }]} onChange={(value) => setFilter("status", value)} />
                <FilterSelect label="Type" allText="All types" value={filters.type} options={TYPES} onChange={(value) => setFilter("type", value)} />
                {isAdmin && (
                    <div className="nd-toolbar__end">
                        <button className="nd-btn nd-btn--primary" type="button" onClick={() => setOpenLink("new")}>New team link</button>
                    </div>
                )}
            </div>

            <Notice type="success">{message}</Notice>

            <ListState loading={loading} error={error} onRetry={reload} isEmpty={!links.length} emptyText="No team links found.">
                <div className="nd-table-wrap">
                    <table className="nd-table">
                        <thead>
                            <tr>
                                <th>Person</th>
                                <th>Reports to</th>
                                <th>Type</th>
                                <th>Department</th>
                                <th>From</th>
                                <th>Until</th>
                                {isAdmin && <th><span aria-label="Actions" /></th>}
                            </tr>
                        </thead>
                        <tbody>
                            {links.map((link) => (
                                <tr key={link.reporting_id}>
                                    <td>{personName(link.reporting_employeeId) || "–"}</td>
                                    <td>{personName(link.reporting_managerId) || "–"}</td>
                                    <td><Badge>{link.reporting_relationshipType}</Badge></td>
                                    <td>{link.reporting_department || "–"}</td>
                                    <td className="nd-nowrap">{formatDate(link.reporting_effectiveFrom)}</td>
                                    <td className="nd-nowrap">{link.reporting_status === "Active" ? "Active now" : formatDate(link.reporting_effectiveUntil)}</td>
                                    {isAdmin && (
                                        <td>
                                            {link.reporting_status === "Active" && (
                                                <div className="nd-table__actions">
                                                    <button className="nd-btn" type="button" onClick={() => setOpenLink(link)}>Edit</button>
                                                    <button className="nd-btn nd-btn--danger" type="button" onClick={() => setEnding(link)}>End</button>
                                                </div>
                                            )}
                                        </td>
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </ListState>

            <Pagination pagination={data?.pagination} onPage={(page) => setFilter("page", String(page))} />

            {openLink && <LinkForm link={openLink === "new" ? null : openLink} onClose={() => setOpenLink(null)} onSaved={handleSaved} />}

            {ending && (
                <ModalForm title="End team link" saveText="End link" danger onSave={handleEnd} onClose={() => setEnding(null)}>
                    <p>
                        {personName(ending.reporting_employeeId)} will no longer report to {personName(ending.reporting_managerId)}.
                        Through this link, the manager stops seeing their tasks and documents. An ended link cannot be
                        switched on again, but you can create a new one.
                    </p>
                </ModalForm>
            )}
        </>
    );
}
