// Small helpers that turn server data into text for the screen.

export const personName = (person) =>
    person ? `${person.user_firstName} ${person.user_lastName}` : "";

const DATE_STYLE = { day: "numeric", month: "short", year: "numeric" };

// For moments, such as "created at". Shown in the time zone of the person.
export const formatDate = (value) =>
    value ? new Date(value).toLocaleDateString(undefined, DATE_STYLE) : "–";

// For calendar days, such as a due date. The server stores these as midnight UTC,
// so reading them in another time zone could show the day before.
export const formatDay = (value) =>
    value ? new Date(value).toLocaleDateString(undefined, { ...DATE_STYLE, timeZone: "UTC" }) : "–";

// A Date as "YYYY-MM-DD" on this person's calendar. daysAhead: -1 is yesterday.
export const dayText = (daysAhead = 0) => {
    const date = new Date();
    date.setDate(date.getDate() + daysAhead);
    const twoDigits = (number) => String(number).padStart(2, "0");
    return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
};

export const isOverdue = (task) =>
    Boolean(task.task_dueDate) &&
    ["To Do", "In Progress"].includes(task.task_status) &&
    task.task_dueDate.slice(0, 10) < dayText();

export const formatSize = (bytes) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

// Returns only the fields that differ, so a form never sends back values the
// person did not touch. Empty text boxes are sent as null, which clears the field.
export const changedFields = (before, after) =>
    Object.fromEntries(
        Object.entries(after)
            .filter(([field, value]) => value !== before[field])
            .map(([field, value]) => [field, value === "" ? null : value])
    );
