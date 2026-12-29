import { useState } from "react";
import { Link, useOutletContext, useParams } from "react-router";
import { fetchAll, toQuery, useApi, useLoad } from "../utils/api";
import { formatDate, formatDay, personName } from "../utils/format";
import { CustomerForm } from "./Customers";
import CustomerTeam from "./CustomerTeam";
import InviteUser from "./InviteUser";
import { Badge, ListState, Notice } from "./ui";

const LIST_SIZE = 10;

function CustomerTasks({ customerId }) {
    const { data, loading, error, reload } = useApi(`/tasks${toQuery({ customer: customerId, limit: LIST_SIZE })}`);
    return (
        <section className="nd-panel">
            <header className="nd-panel__header">
                <h2>Tasks</h2>
                <Link to={`/tasks?customer=${customerId}`}>View all</Link>
            </header>
            <ListState loading={loading} error={error} onRetry={reload} isEmpty={!data?.tasks.length} emptyText="No tasks you can see for this customer.">
                <ul className="nd-rows">
                    {data?.tasks.map((task) => (
                        <li key={task.task_id}>
                            <div>
                                <strong>{task.task_title}</strong>
                                <span className="nd-muted">
                                    {task.task_dueDate ? `Due ${formatDay(task.task_dueDate)}` : "No due date"}, {personName(task.task_assignedTo) || "not assigned"}
                                </span>
                            </div>
                            <Badge>{task.task_status}</Badge>
                        </li>
                    ))}
                </ul>
            </ListState>
        </section>
    );
}

function CustomerDocuments({ customerId }) {
    const { pages } = useOutletContext();
    const { data, loading, error, reload } = useApi(`/documents${toQuery({ customer: customerId, limit: LIST_SIZE })}`);
    return (
        <section className="nd-panel">
            <header className="nd-panel__header">
                <h2>Documents</h2>
                {pages.some((page) => page.path === "/documents") && <Link to={`/documents?customer=${customerId}`}>View all</Link>}
            </header>
            <ListState loading={loading} error={error} onRetry={reload} isEmpty={!data?.documents.length} emptyText="No documents you can see for this customer.">
                <ul className="nd-rows">
                    {data?.documents.map((document) => (
                        <li key={document.document_id}>
                            <div>
                                <strong>{document.document_title}</strong>
                                <span className="nd-muted">Added {formatDate(document.document_createdAt)}</span>
                            </div>
                            <span className="nd-muted">{document.document_visibleToCustomer ? "Customer can see it" : "Staff only"}</span>
                        </li>
                    ))}
                </ul>
            </ListState>
        </section>
    );
}

// The people at this company who can log in. Only Admins may create these.
function CustomerLogins({ customer }) {
    const { user } = useOutletContext();
    const [inviting, setInviting] = useState(false);
    const [notice, setNotice] = useState(null);

    // The server cannot filter users by company yet, so load all customer logins and pick.
    const { data: logins, loading, error, reload } = useLoad("customer logins", async () => {
        const people = await fetchAll("/users", "users", { role: "Customer" });
        return people.filter((person) => person.user_customer?._id === customer.customer_id);
    });

    const handleInvited = (data) => {
        setInviting(false);
        setNotice({ type: data.emailSent ? "success" : "warning", text: data.message });
        reload();
    };

    return (
        <section className="nd-panel">
            <header className="nd-panel__header">
                <h2>Customer logins</h2>
                {customer.customer_status !== "Archived" && (
                    <button className="nd-btn" type="button" onClick={() => setInviting(true)}>Invite</button>
                )}
            </header>
            {notice && <Notice type={notice.type}>{notice.text}</Notice>}
            <ListState loading={loading} error={error} onRetry={reload} isEmpty={!logins?.length} emptyText="Nobody at this company can log in yet.">
                <ul className="nd-rows">
                    {logins?.map((person) => (
                        <li key={person.user_id}>
                            <div>
                                <strong>{personName(person)}</strong>
                                <span className="nd-muted">{person.user_email}</span>
                            </div>
                            <Badge>{person.user_accountStatus}</Badge>
                        </li>
                    ))}
                </ul>
            </ListState>
            {inviting && <InviteUser inviter={user} customer={customer} onClose={() => setInviting(false)} onInvited={handleInvited} />}
        </section>
    );
}

export default function CustomerDetails() {
    const { id } = useParams();
    const { user } = useOutletContext();
    const { data, loading, error, reload } = useApi(`/customers/${id}`);
    const [editing, setEditing] = useState(false);
    const [message, setMessage] = useState("");

    const customer = data?.customer;
    const role = user.user_systemRole;

    const handleSaved = (text) => {
        setEditing(false);
        setMessage(text);
        reload();
    };

    return (
        <>
            <div><Link to="/customers">← All customers</Link></div>
            <Notice type="success">{message}</Notice>

            <ListState loading={loading} error={error} onRetry={reload} isEmpty={!customer} emptyText="Customer not found.">
                {customer && (
                    <section className="nd-panel">
                        <header className="nd-panel__header">
                            <h2>{customer.customer_companyName}</h2>
                            {role !== "Employee" && (
                                <button className="nd-btn" type="button" onClick={() => setEditing(true)}>Edit</button>
                            )}
                        </header>
                        <dl className="nd-details">
                            <div><dt>Status</dt><dd><Badge>{customer.customer_status}</Badge></dd></div>
                            <div><dt>Contact person</dt><dd>{customer.customer_contactName || "–"}</dd></div>
                            <div><dt>Email</dt><dd>{customer.customer_contactEmail || "–"}</dd></div>
                            <div><dt>Phone</dt><dd>{customer.customer_contactPhone || "–"}</dd></div>
                            <div><dt>Added by</dt><dd>{personName(customer.customer_createdBy) || "–"}</dd></div>
                            <div><dt>Last change</dt><dd>{formatDate(customer.customer_updatedAt)}</dd></div>
                            <div className="nd-details__wide"><dt>Notes</dt><dd>{customer.customer_notes || "–"}</dd></div>
                        </dl>
                    </section>
                )}
            </ListState>

            {customer && (
                <div className="nd-panels">
                    <CustomerTeam customer={customer} canEdit={role === "Admin"} onSaved={handleSaved} />
                    <CustomerTasks customerId={customer.customer_id} />
                    <CustomerDocuments customerId={customer.customer_id} />
                    {role === "Admin" && <CustomerLogins customer={customer} />}
                </div>
            )}

            {editing && <CustomerForm customer={customer} onClose={() => setEditing(false)} onSaved={handleSaved} />}
        </>
    );
}
