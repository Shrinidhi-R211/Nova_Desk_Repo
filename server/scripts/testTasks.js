require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const Customer = require("../models/Customer");
const Task = require("../models/Task");

// true  = keep the valid test task so you can inspect it in Atlas.
// false = delete it at the end. (The deliberately broken task in Test 3 is always deleted.)
const KEEP_TEST_DATA = true;

const run = async () => {
    await connectDB();
    try {
        const admin = await User.findOne({ user_systemRole: "Admin" });
        if (!admin) throw new Error("No Admin user found. Run `npm run create:admin` first.");

        // Reuse a customer from the earlier test, or create one.
        let customer = await Customer.findOne();
        if (!customer) {
            customer = await Customer.create({
                customer_companyName: "Test Company Pvt Ltd",
                customer_createdBy: admin._id
            });
        }

        // Test 1: a valid task linked to a user and a customer, read back with populate().
        const task = await Task.create({
            task_title: "  Prepare onboarding documents  ",
            task_priority: "High",
            task_assignedTo: admin._id,
            task_customer: customer._id,
            task_createdBy: admin._id
        });
        const populated = await Task.findById(task._id)
            .populate("task_assignedTo", "user_firstName user_lastName")
            .populate("task_customer", "customer_companyName");
        console.log("PASS 1: valid task saved.",
            "| title =", populated.task_title,
            "| status =", populated.task_status,
            "| assigned to =", populated.task_assignedTo.user_firstName,
            "| customer =", populated.task_customer.customer_companyName);

        // Test 2: invalid data should be rejected.
        try {
            await Task.create({
                task_status: "Done",
                task_priority: "Urgent",
                task_createdBy: admin._id
            });
            console.log("FAIL 2: invalid task was saved (it should have been rejected).");
        } catch (error) {
            console.log("PASS 2: invalid task rejected. Failed fields:", Object.keys(error.errors).join(", "));
        }

        // Test 3: the model does NOT check that a referenced user exists.
        const ghostUserId = new mongoose.Types.ObjectId();
        const dangling = await Task.create({
            task_title: "Task assigned to a user that does not exist",
            task_assignedTo: ghostUserId,
            task_createdBy: admin._id
        });
        const check = await Task.findById(dangling._id).populate("task_assignedTo", "user_firstName");
        console.log("NOTE 3: saved with a non-existent assignee. populate() returned:", check.task_assignedTo);
        await Task.deleteOne({ _id: dangling._id });

        if (!KEEP_TEST_DATA) {
            await Task.deleteOne({ _id: task._id });
            console.log("Cleanup: test task deleted.");
        } else {
            console.log("Test task kept in the database (KEEP_TEST_DATA = true).");
        }
    } catch (error) {
        console.error("TEST ERROR:", error.message);
    } finally {
        await mongoose.disconnect();
    }
};

run();