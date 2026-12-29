const Task = require("../models/Task");
const Customer = require("../models/Customer");

// Which customers does this Employee work with? The ones where an Admin put them on
// the team, plus the ones linked to a task assigned to them. The customer pages and
// document uploads both use this, so they always agree.
const customerIdsOfEmployee = async (userId) => {
    const [fromTeams, fromTasks] = await Promise.all([
        Customer.distinct("_id", { customer_team: userId }),
        Task.distinct("task_customer", { task_assignedTo: userId, task_customer: { $ne: null } })
    ]);
    // A customer can be in both lists. That is harmless, because every caller only
    // asks "is this customer in the list?".
    return [...fromTeams, ...fromTasks];
};

module.exports = { customerIdsOfEmployee };
