const Task = require("../models/Task");
const Customer = require("../models/Customer");

// Which customers do these people work with? The ones where an Admin put them on the
// team, plus the ones linked to a task assigned to them. The customer pages and the
// documents both use this, so they always agree.
const customerIdsOfPeople = async (userIds) => {
    const [fromTeams, fromTasks] = await Promise.all([
        Customer.distinct("_id", { customer_team: { $in: userIds } }),
        Task.distinct("task_customer", { task_assignedTo: { $in: userIds }, task_customer: { $ne: null } })
    ]);
    // A customer can be in both lists. That is harmless, because every caller only
    // asks "is this customer in the list?".
    return [...fromTeams, ...fromTasks];
};

const customerIdsOfEmployee = (userId) => customerIdsOfPeople([userId]);

module.exports = { customerIdsOfPeople, customerIdsOfEmployee };
