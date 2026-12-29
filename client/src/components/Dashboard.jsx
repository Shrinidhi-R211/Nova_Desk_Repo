import { Link, useOutletContext } from "react-router";
import { api, toQuery, useApi, useLoad } from "../utils/api";
import { dayText, formatDate, formatDay, isOverdue, personName } from "../utils/format";
import { YourTeam } from "./CustomerTeam";
import { Badge, ListState } from "./ui";

const OPEN_STATUSES = ["To Do", "In Progress"];
const LIST_SIZE = 6;

// Every list answer says how many items exist in total, so asking for one item
// is enough to get a number.
const countItems = async (path, filters = {}) => {
    const data = await api(path + toQuery({ ...filters, limit: 1 }));
    return data.pagination.total;
};

// The server filters on one status at a time. "Open" means two of them, so add both.
const countOpenTasks = async (filters = {}) => {
    const counts = await Promise.all(
        OPEN_STATUSES.map((status) => countItems("/tasks", { ...filters, status }))
    );
    return counts[0] + counts[1];
};

const countOverdueTasks = (filters = {}) => countOpenTasks({ ...filters, dueBefore: dayText(-1) });

// The open tasks with the earliest due dates.
const loadNextTasks = async (filters = {}) => {
    const answers = await Promise.all(
        OPEN_STATUSES.map((status) =>
            // The old dueAfter date leaves out tasks that have no due date.
            api("/tasks" + toQuery({ ...filters, status, dueAfter: "1970-01-01", limit: LIST_SIZE }))
        )
    );
    return answers
        .flatMap((answer) => answer.tasks)
        .sort((a, b) => a.task_dueDate.localeCompare(b.task_dueDate))
        .slice(0, LIST_SIZE);
};

// What each role sees at the top. `to` is the page a card opens.
const STATS = {
    Admin: [
        { label: "Open tasks", to: "/tasks", load: () => countOpenTasks() },
        { label: "Overdue tasks", to: "/tasks", warn: true, load: () => countOverdueTasks() },
        { label: "Unassigned open tasks", to: "/tasks?assignedTo=unassigned", load: () => countOpenTasks({ assignedTo: "unassigned" }) },
        { label: "Active customers", to: "/customers?status=Active", load: () => countItems("/customers", { status: "Active" }) },
        { label: "Leads", to: "/customers?status=Lead", load: () => countItems("/customers", { status: "Lead" }) },
        { label: "Documents", to: "/documents", load: () => countItems("/documents") },
        { label: "Active users", to: "/users?status=Active", load: () => countItems("/users", { status: "Active" }) },
        { label: "Invitations waiting", to: "/users?status=Invited", load: () => countItems("/users", { status: "Invited" }) }
    ],
    Manager: [
        { label: "Open tasks", to: "/tasks", load: () => countOpenTasks() },
        { label: "Overdue tasks", to: "/tasks", warn: true, load: () => countOverdueTasks() },
        { label: "My own open tasks", to: "/tasks?assignedTo=me", load: () => countOpenTasks({ assignedTo: "me" }) },
        { label: "People in my team", to: "/users", load: () => countItems("/reporting-relationships/reports") },
        { label: "Active customers", to: "/customers?status=Active", load: () => countItems("/customers", { status: "Active" }) },
        { label: "Documents", to: "/documents", load: () => countItems("/documents") }
    ],
    Employee: [
        { label: "To do", to: "/tasks?status=To+Do", load: () => countItems("/tasks", { status: "To Do" }) },
        { label: "In progress", to: "/tasks?status=In+Progress", load: () => countItems("/tasks", { status: "In Progress" }) },
        { label: "Overdue", to: "/tasks", warn: true, load: () => countOverdueTasks() },
        { label: "Completed", to: "/tasks?status=Completed", load: () => countItems("/tasks", { status: "Completed" }) },
        { label: "My customers", to: "/customers", load: () => countItems("/customers") },
        { label: "Documents", to: "/documents", load: () => countItems("/documents") }
    ],
    Customer: [
        { label: "Documents shared with you", to: "/documents", load: () => countItems("/documents") }
    ]
};

// A link that turns into plain content when this app has no such page (yet).
function PageLink({ to, className, children }) {
    const { pages } = useOutletContext();
    const exists = pages.some((page) => page.path === to.split("?")[0]);
    return exists
        ? <Link className={className} to={to}>{children}</Link>
        : <div className={className}>{children}</div>;
}

function StatCard({ label, to, warn, load }) {
    const { data, error } = useLoad(label, load);
    const isWarning = warn && data > 0;
    return (
        <PageLink className={isWarning ? "nd-stat nd-stat--warn" : "nd-stat"} to={to}>
            <span className="nd-stat__label">{label}</span>
            <span className="nd-stat__value">{data ?? (error ? "–" : "...")}</span>
            {error && <span className="nd-stat__error">{error}</span>}
        </PageLink>
    );
}

function Panel({ title, to, children }) {
    const { pages } = useOutletContext();
    return (
        <section className="nd-panel">
            <header className="nd-panel__header">
                <h2>{title}</h2>
                {pages.some((page) => page.path === to) && <Link to={to}>View all</Link>}
            </header>
            {children}
        </section>
    );
}

function NextTasks({ title, showAssignee }) {
    const { data: tasks, loading, error, reload } = useLoad("next tasks", () => loadNextTasks());
    return (
        <Panel title={title} to="/tasks">
            <ListState loading={loading} error={error} onRetry={reload} isEmpty={!tasks?.length} emptyText="No open tasks with a due date.">
                <ul className="nd-rows">
                    {tasks?.map((task) => (
                        <li key={task.task_id}>
                            <div>
                                <strong>{task.task_title}</strong>
                                <span className={isOverdue(task) ? "nd-overdue" : "nd-muted"}>
                                    {isOverdue(task) ? "Overdue, was due " : "Due "}{formatDay(task.task_dueDate)}
                                    {showAssignee && `, ${personName(task.task_assignedTo) || "unassigned"}`}
                                </span>
                            </div>
                            <Badge>{task.task_status}</Badge>
                        </li>
                    ))}
                </ul>
            </ListState>
        </Panel>
    );
}

function NewestDocuments({ title, emptyText }) {
    const { data, loading, error, reload } = useApi(`/documents${toQuery({ limit: LIST_SIZE })}`);
    const documents = data?.documents;
    return (
        <Panel title={title} to="/documents">
            <ListState loading={loading} error={error} onRetry={reload} isEmpty={!documents?.length} emptyText={emptyText}>
                <ul className="nd-rows">
                    {documents?.map((document) => (
                        <li key={document.document_id}>
                            <div>
                                <strong>{document.document_title}</strong>
                                <span className="nd-muted">Added {formatDate(document.document_createdAt)}</span>
                            </div>
                        </li>
                    ))}
                </ul>
            </ListState>
        </Panel>
    );
}

function MyTeam() {
    const { data, loading, error, reload } = useApi(`/reporting-relationships/reports${toQuery({ limit: LIST_SIZE })}`);
    const reports = data?.reports;
    return (
        <Panel title="My team" to="/users">
            <ListState loading={loading} error={error} onRetry={reload} isEmpty={!reports?.length} emptyText="Nobody reports to you yet. An Admin adds people to your team.">
                <ul className="nd-rows">
                    {reports?.map((person) => (
                        <li key={person.user_id}>
                            <div>
                                <strong>{personName(person)}</strong>
                                <span className="nd-muted">{person.user_designation}</span>
                            </div>
                            <span className="nd-muted">{person.reporting_level === 1 ? "Reports to you" : "Indirect report"}</span>
                        </li>
                    ))}
                </ul>
            </ListState>
        </Panel>
    );
}

const INTRO = {
    Admin: "Everything in NovaDesk at a glance.",
    Manager: "Your own work and your team's.",
    Employee: "Your tasks, customers and documents.",
    Customer: "The people who work with you, and the documents we have shared with you."
};

export default function Dashboard() {
    const { user } = useOutletContext();
    const role = user.user_systemRole;

    return (
        <>
            <div className="nd-page-intro">
                <h2>Welcome, {user.user_firstName}</h2>
                <p className="nd-muted">{INTRO[role]}</p>
            </div>

            <div className="nd-stats">
                {STATS[role].map((stat) => <StatCard key={stat.label} {...stat} />)}
            </div>

            <div className="nd-panels">
                {role !== "Customer" && (
                    <NextTasks title={role === "Employee" ? "My next tasks" : "Next due tasks"} showAssignee={role !== "Employee"} />
                )}
                {role === "Manager" && <MyTeam />}
                {role === "Customer" && <YourTeam />}
                <NewestDocuments
                    title="Newest documents"
                    emptyText={role === "Customer" ? "Nothing has been shared with you yet." : "No documents yet."}
                />
            </div>
        </>
    );
}
