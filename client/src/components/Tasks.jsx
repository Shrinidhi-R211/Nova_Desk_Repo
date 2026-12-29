import { useCallback, useState } from "react";
import { useOutletContext } from "react-router";
import { api, fetchAll, toQuery, useApi, useLoad } from "../utils/api";
import { changedFields, formatDay, isOverdue, personName } from "../utils/format";
import useFilters from "../utils/useFilters";
import { Badge, Field, FilterSelect, ListState, Modal, ModalForm, Notice, Pagination, SearchBox } from "./ui";

const STATUSES = ["To Do", "In Progress", "Completed", "Cancelled"];
// The server does not let an Employee cancel a task.
const EMPLOYEE_STATUSES = ["To Do", "In Progress", "Completed"];
const PRIORITIES = ["Low", "Medium", "High"];

// The choices for "Assigned to" and "Customer". Same limits as the server: tasks go
// to active staff only, and a Manager may choose themselves or their own team.
const loadChoices = async (user) => {
    const [people, customers] = await Promise.all([
        fetchAll("/users", "users", { status: "Active" }),
        fetchAll("/customers", "customers")
    ]);
    const staff = people.filter((person) => person.user_systemRole !== "Customer");
    // The server leaves a Manager out of their own team list, so add them.
    if (!staff.some((person) => person.user_id === user.user_id)) staff.unshift(user);

    return {
        people: staff.map((person) => ({ value: person.user_id, text: personName(person) })),
        customers: customers.map((customer) => ({ value: customer.customer_id, text: customer.customer_companyName }))
    };
};

// A task can point to someone who is no longer a choice, such as a suspended user.
// Add that one, so the form shows the real value instead of an empty box.
const withCurrent = (options, value, text) =>
    !value || options.some((option) => option.value === value) ? options : [{ value, text }, ...options];

const toForm = (task) => ({
    task_title: task?.task_title || "",
    task_description: task?.task_description || "",
    task_status: task?.task_status || "To Do",
    task_priority: task?.task_priority || "Medium",
    task_dueDate: task?.task_dueDate?.slice(0, 10) || "",
    task_assignedTo: task?.task_assignedTo?._id || "",
    task_customer: task?.task_customer?._id || ""
});

// Creates a new task, or edits `task` when one is given.
function TaskForm({ task, user, onClose, onSaved }) {
    const [form, setForm] = useState(() => toForm(task));
    const { data: choices, error } = useLoad("task choices", () => loadChoices(user));

    const setField = (e) => setForm({ ...form, [e.target.name]: e.target.value });

    const handleSave = async () => {
        const changes = changedFields(toForm(task), form);
        if (task && Object.keys(changes).length === 0) return onClose();

        const data = task
            ? await api(`/tasks/${task.task_id}`, { method: "PATCH", body: changes })
            : await api("/tasks", { method: "POST", body: changes });
        onSaved(data.message);
    };

    const people = withCurrent(choices?.people || [], task?.task_assignedTo?._id, personName(task?.task_assignedTo));
    const customers = withCurrent(choices?.customers || [], task?.task_customer?._id, task?.task_customer?.customer_companyName);

    return (
        <ModalForm title={task ? "Edit task" : "New task"} onSave={handleSave} onClose={onClose}>
            <div className="nd-form__grid">
                <Field label="Title" wide>
                    <input className="nd-input" name="task_title" value={form.task_title} onChange={setField} maxLength={150} required />
                </Field>
                <Field label="Description" wide>
                    <textarea className="nd-input" name="task_description" value={form.task_description} onChange={setField} maxLength={2000} />
                </Field>
                <Field label="Status">
                    <select className="nd-input" name="task_status" value={form.task_status} onChange={setField}>
                        {STATUSES.map((status) => <option key={status}>{status}</option>)}
                    </select>
                </Field>
                <Field label="Priority">
                    <select className="nd-input" name="task_priority" value={form.task_priority} onChange={setField}>
                        {PRIORITIES.map((priority) => <option key={priority}>{priority}</option>)}
                    </select>
                </Field>
                <Field label="Due date">
                    <input className="nd-input" type="date" name="task_dueDate" value={form.task_dueDate} onChange={setField} />
                </Field>
                <Field label="Assigned to" hint={user.user_systemRole === "Manager" ? "You or someone in your team." : undefined}>
                    <select className="nd-input" name="task_assignedTo" value={form.task_assignedTo} onChange={setField} disabled={!choices}>
                        <option value="">Nobody yet</option>
                        {people.map(({ value, text }) => <option key={value} value={value}>{text}</option>)}
                    </select>
                </Field>
                <Field label="Customer" wide>
                    <select className="nd-input" name="task_customer" value={form.task_customer} onChange={setField} disabled={!choices}>
                        <option value="">No customer</option>
                        {customers.map(({ value, text }) => <option key={value} value={value}>{text}</option>)}
                    </select>
                </Field>
            </div>
            <Notice type="error">{error}</Notice>
        </ModalForm>
    );
}

// Employees can read a task but only change its status, which is done in the list.
function TaskDetails({ task, onClose }) {
    return (
        <Modal title={task.task_title} onClose={onClose}>
            <dl className="nd-details">
                <div className="nd-details__wide"><dt>Description</dt><dd>{task.task_description || "–"}</dd></div>
                <div><dt>Status</dt><dd>{task.task_status}</dd></div>
                <div><dt>Priority</dt><dd>{task.task_priority}</dd></div>
                <div><dt>Due date</dt><dd>{formatDay(task.task_dueDate)}</dd></div>
                <div><dt>Customer</dt><dd>{task.task_customer?.customer_companyName || "–"}</dd></div>
                <div><dt>Created by</dt><dd>{personName(task.task_createdBy) || "–"}</dd></div>
            </dl>
        </Modal>
    );
}

export default function Tasks() {
    const { user } = useOutletContext();
    const isEmployee = user.user_systemRole === "Employee";

    const { filters, setFilter } = useFilters(["search", "status", "priority", "assignedTo", "customer"]);
    const { data, error, loading, reload } = useApi(`/tasks${toQuery(filters)}`);
    const tasks = data?.tasks || [];

    // null = closed, "new" = empty form, otherwise the task that is open.
    const [openTask, setOpenTask] = useState(null);
    const [notice, setNotice] = useState(null);

    const handleSearch = useCallback((text) => setFilter("search", text), [setFilter]);

    const handleSaved = (message) => {
        setOpenTask(null);
        setNotice({ type: "success", text: message });
        reload();
    };

    const handleStatus = async (task, status) => {
        try {
            const answer = await api(`/tasks/${task.task_id}`, { method: "PATCH", body: { task_status: status } });
            setNotice({ type: "success", text: `"${task.task_title}": ${answer.message}` });
        } catch (err) {
            setNotice({ type: "error", text: err.message });
        }
        reload();
    };

    const assignedOptions = [{ value: "me", text: "Assigned to me" }, { value: "unassigned", text: "Not assigned" }];

    return (
        <>
            <div className="nd-toolbar">
                <SearchBox label="Search tasks" value={filters.search} onSearch={handleSearch} />
                <FilterSelect label="Status" allText="All statuses" value={filters.status} options={STATUSES} onChange={(value) => setFilter("status", value)} />
                <FilterSelect label="Priority" allText="All priorities" value={filters.priority} options={PRIORITIES} onChange={(value) => setFilter("priority", value)} />
                {!isEmployee && (
                    <FilterSelect label="Assigned to" allText="Assigned to anyone" value={filters.assignedTo} options={assignedOptions} onChange={(value) => setFilter("assignedTo", value)} />
                )}
                {/* Set by the "View all" link on a customer's page. */}
                {filters.customer && (
                    <button className="nd-btn" type="button" onClick={() => setFilter("customer", "")}>One customer only ✕</button>
                )}
                {!isEmployee && (
                    <div className="nd-toolbar__end">
                        <button className="nd-btn nd-btn--primary" type="button" onClick={() => setOpenTask("new")}>New task</button>
                    </div>
                )}
            </div>

            {notice && <Notice type={notice.type}>{notice.text}</Notice>}

            <ListState loading={loading} error={error} onRetry={reload} isEmpty={!tasks.length} emptyText="No tasks found.">
                <div className="nd-table-wrap">
                    <table className="nd-table">
                        <thead>
                            <tr>
                                <th>Task</th>
                                <th>Status</th>
                                <th>Priority</th>
                                <th>Due</th>
                                {!isEmployee && <th>Assigned to</th>}
                                <th>Customer</th>
                                <th><span aria-label="Actions" /></th>
                            </tr>
                        </thead>
                        <tbody>
                            {tasks.map((task) => (
                                <tr key={task.task_id}>
                                    <td className="nd-table__main">{task.task_title}</td>
                                    <td>
                                        {isEmployee && task.task_status === "Cancelled" ? (
                                            <Badge>{task.task_status}</Badge>
                                        ) : (
                                            <select
                                                className="nd-input"
                                                aria-label={`Status of ${task.task_title}`}
                                                value={task.task_status}
                                                disabled={loading}
                                                onChange={(e) => handleStatus(task, e.target.value)}
                                            >
                                                {(isEmployee ? EMPLOYEE_STATUSES : STATUSES).map((status) => <option key={status}>{status}</option>)}
                                            </select>
                                        )}
                                    </td>
                                    <td><Badge>{task.task_priority}</Badge></td>
                                    <td className={isOverdue(task) ? "nd-nowrap nd-overdue" : "nd-nowrap"}>
                                        {formatDay(task.task_dueDate)}{isOverdue(task) && " (overdue)"}
                                    </td>
                                    {!isEmployee && <td>{personName(task.task_assignedTo) || <span className="nd-muted">Nobody yet</span>}</td>}
                                    <td>{task.task_customer?.customer_companyName || "–"}</td>
                                    <td>
                                        <div className="nd-table__actions">
                                            <button className="nd-btn" type="button" onClick={() => setOpenTask(task)}>{isEmployee ? "Details" : "Edit"}</button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </ListState>

            <Pagination pagination={data?.pagination} onPage={(page) => setFilter("page", String(page))} />

            {openTask && (isEmployee
                ? <TaskDetails task={openTask} onClose={() => setOpenTask(null)} />
                : <TaskForm task={openTask === "new" ? null : openTask} user={user} onClose={() => setOpenTask(null)} onSaved={handleSaved} />
            )}
        </>
    );
}
