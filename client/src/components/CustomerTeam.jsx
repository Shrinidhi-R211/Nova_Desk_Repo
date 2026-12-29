import { useState } from "react";
import { api, fetchAll, useApi, useLoad } from "../utils/api";
import { personName } from "../utils/format";
import { Badge, Field, ListState, ModalForm, Notice } from "./ui";

const jobText = (person) => [person.user_designation, person.user_systemRole].filter(Boolean).join(", ");

// Same limits as the server: active or invited Managers and Employees. People already
// on the team stay in the list, so the Admin can also remove someone suspended.
const loadChoices = async (team) => {
    const [managers, employees] = await Promise.all([
        fetchAll("/users", "users", { role: "Manager" }),
        fetchAll("/users", "users", { role: "Employee" })
    ]);
    const available = [...managers, ...employees].filter((person) => ["Active", "Invited"].includes(person.user_accountStatus));
    const missing = team.filter((member) => !available.some((person) => person.user_id === member.user_id));
    return [...missing, ...available];
};

function TeamForm({ customer, onClose, onSaved }) {
    const [chosen, setChosen] = useState(() => customer.customer_team.map((person) => person.user_id));
    const [search, setSearch] = useState("");
    const { data: people, loading, error, reload } = useLoad("team choices", () => loadChoices(customer.customer_team));

    const toggle = (id) =>
        setChosen(chosen.includes(id) ? chosen.filter((chosenId) => chosenId !== id) : [...chosen, id]);

    const words = search.trim().toLowerCase();
    const shown = (people || []).filter((person) => `${personName(person)} ${jobText(person)}`.toLowerCase().includes(words));

    const handleSave = async () => {
        const data = await api(`/customers/${customer.customer_id}/team`, { method: "PUT", body: { memberIds: chosen } });
        onSaved(data.message);
    };

    return (
        <ModalForm title={`Team for ${customer.customer_companyName}`} onSave={handleSave} onClose={onClose}>
            <Field label="Find a person">
                <input className="nd-input" type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
            </Field>
            <ListState loading={loading} error={error} onRetry={reload} isEmpty={!shown.length} emptyText="No Managers or Employees found.">
                <ul className="nd-rows">
                    {shown.map((person) => (
                        <li key={person.user_id}>
                            <label className="nd-check">
                                <input type="checkbox" checked={chosen.includes(person.user_id)} onChange={() => toggle(person.user_id)} />
                                {personName(person)}
                            </label>
                            <span className="nd-muted">
                                {jobText(person)}{person.user_accountStatus !== "Active" && ` (${person.user_accountStatus})`}
                            </span>
                        </li>
                    ))}
                </ul>
            </ListState>
            <Notice>{chosen.length} chosen. This customer will see their name, job title, role and email.</Notice>
        </ModalForm>
    );
}

// On the page of one customer: the staff who work with them. Only Admins change it.
export default function CustomerTeam({ customer, canEdit, onSaved }) {
    const [editing, setEditing] = useState(false);
    const team = customer.customer_team;

    const handleSaved = (text) => {
        setEditing(false);
        onSaved(text);
    };

    return (
        <section className="nd-panel">
            <header className="nd-panel__header">
                <h2>Team</h2>
                {canEdit && customer.customer_status !== "Archived" && (
                    <button className="nd-btn" type="button" onClick={() => setEditing(true)}>Choose team</button>
                )}
            </header>
            <ListState isEmpty={!team.length} emptyText="Nobody is assigned to this customer yet.">
                <ul className="nd-rows">
                    {team.map((person) => (
                        <li key={person.user_id}>
                            <div>
                                <strong>{personName(person)}</strong>
                                <span className="nd-muted">{jobText(person)}</span>
                            </div>
                            {person.user_accountStatus !== "Active" && <Badge>{person.user_accountStatus}</Badge>}
                        </li>
                    ))}
                </ul>
            </ListState>
            {editing && <TeamForm customer={customer} onClose={() => setEditing(false)} onSaved={handleSaved} />}
        </section>
    );
}

// On the dashboard of a customer login: the people who work with their company.
export function YourTeam() {
    const { data, loading, error, reload } = useApi("/customers/my-team");
    const team = data?.team;
    return (
        <section className="nd-panel">
            <header className="nd-panel__header">
                <h2>Your team</h2>
            </header>
            <ListState loading={loading} error={error} onRetry={reload} isEmpty={!team?.length} emptyText="Nobody has been assigned to you yet.">
                <ul className="nd-rows">
                    {team?.map((person) => (
                        <li key={person.user_id}>
                            <div>
                                <strong>{personName(person)}</strong>
                                <span className="nd-muted">{jobText(person)}</span>
                            </div>
                            <a href={`mailto:${person.user_email}`}>{person.user_email}</a>
                        </li>
                    ))}
                </ul>
            </ListState>
        </section>
    );
}
