import { useCallback, useState } from "react";
import { useOutletContext } from "react-router";
import { api, toQuery, useApi } from "../utils/api";
import { formatDate, personName } from "../utils/format";
import useFilters from "../utils/useFilters";
import InviteUser from "./InviteUser";
import { Badge, Field, FilterSelect, ListState, ModalForm, Notice, Pagination, SearchBox } from "./ui";

const ROLES = ["Admin", "Manager", "Employee", "Customer"];
const TEAM_ROLES = ["Manager", "Employee"];
const STATUSES = ["Invited", "Active", "Deactivated", "Suspended"];

// Sends a fresh activation link. The email address can be typed, because a Manager
// does not see a new person in the list until an Admin adds them to the team.
function ResendInvitation({ email: startEmail, onClose, onSent }) {
    const [email, setEmail] = useState(startEmail);

    const handleSave = async () => {
        onSent(await api("/users/invitations/resend", { method: "POST", body: { email } }));
    };

    return (
        <ModalForm title="Resend invitation" saveText="Resend" onSave={handleSave} onClose={onClose}>
            <Field label="Email of the invited person" hint="They get a new link. The earlier link stops working.">
                <input className="nd-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </Field>
        </ModalForm>
    );
}

// Admins see everyone. A Manager sees the people in their own team.
export default function Users() {
    const { user } = useOutletContext();
    const isManager = user.user_systemRole === "Manager";

    const { filters, setFilter } = useFilters(["search", "role", "status"]);
    const { data, error, loading, reload } = useApi(`/users${toQuery(filters)}`);
    const people = data?.users || [];

    const [inviting, setInviting] = useState(false);
    const [resendEmail, setResendEmail] = useState(null); // null = window closed
    const [notice, setNotice] = useState(null);

    const handleSearch = useCallback((text) => setFilter("search", text), [setFilter]);

    const handleSent = (answer, extraText = "") => {
        setInviting(false);
        setResendEmail(null);
        setNotice({ type: answer.emailSent ? "success" : "warning", text: answer.message + extraText });
        reload();
    };

    return (
        <>
            <div className="nd-toolbar">
                <SearchBox label="Search people" value={filters.search} onSearch={handleSearch} />
                <FilterSelect label="Role" allText="All roles" value={filters.role} options={isManager ? TEAM_ROLES : ROLES} onChange={(value) => setFilter("role", value)} />
                <FilterSelect label="Status" allText="All statuses" value={filters.status} options={STATUSES} onChange={(value) => setFilter("status", value)} />
                <div className="nd-toolbar__end">
                    <button className="nd-btn" type="button" onClick={() => setResendEmail("")}>Resend invitation</button>
                    <button className="nd-btn nd-btn--primary" type="button" onClick={() => setInviting(true)}>Invite</button>
                </div>
            </div>

            {notice && <Notice type={notice.type}>{notice.text}</Notice>}

            <ListState
                loading={loading}
                error={error}
                onRetry={reload}
                isEmpty={!people.length}
                emptyText={isManager ? "Nobody found. An Admin adds people to your team." : "Nobody found."}
            >
                <div className="nd-table-wrap">
                    <table className="nd-table">
                        <thead>
                            <tr>
                                <th>Name</th>
                                <th>Role</th>
                                <th>Status</th>
                                <th>Job title or company</th>
                                <th>Department</th>
                                <th>Added</th>
                                <th><span aria-label="Actions" /></th>
                            </tr>
                        </thead>
                        <tbody>
                            {people.map((person) => (
                                <tr key={person.user_id}>
                                    <td className="nd-table__main">
                                        {personName(person)}
                                        <small>{person.user_email}</small>
                                    </td>
                                    <td>{person.user_systemRole}</td>
                                    <td><Badge>{person.user_accountStatus}</Badge></td>
                                    <td>{person.user_customer?.customer_companyName || person.user_designation || "–"}</td>
                                    <td>{person.user_department || "–"}</td>
                                    <td className="nd-nowrap">{formatDate(person.user_createdAt)}</td>
                                    <td>
                                        <div className="nd-table__actions">
                                            {person.user_accountStatus === "Invited" && (
                                                <button className="nd-btn" type="button" onClick={() => setResendEmail(person.user_email)}>Resend</button>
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

            {inviting && (
                <InviteUser
                    inviter={user}
                    onClose={() => setInviting(false)}
                    onInvited={(answer) => handleSent(answer, isManager ? " They appear in your team after an Admin links them to you." : "")}
                />
            )}
            {resendEmail !== null && <ResendInvitation email={resendEmail} onClose={() => setResendEmail(null)} onSent={handleSent} />}
        </>
    );
}
