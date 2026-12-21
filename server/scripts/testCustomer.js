require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const Customer = require("../models/Customer");

const run = async () => {
    await connectDB();
    try {
        const admin = await User.findOne({ user_systemRole: "Admin" });
        if (!admin) throw new Error("No Admin user found. Run `npm run create:admin` first.");

        // Test 1: a valid customer should save.
        const customer = await Customer.create({
            customer_companyName: "Test Company Pvt Ltd",
            customer_contactEmail: "Contact@Test.com",
            customer_createdBy: admin._id
        });
        console.log("PASS 1: valid customer saved. id =", customer.customer_id,
            "| status =", customer.customer_status,
            "| email =", customer.customer_contactEmail);

        // Test 2: invalid data should be rejected.
        try {
            await Customer.create({
                customer_contactEmail: "not-an-email",
                customer_status: "Banana",
                customer_createdBy: admin._id
            });
            console.log("FAIL 2: invalid customer was saved (it should have been rejected).");
        } catch (error) {
            console.log("PASS 2: invalid customer rejected. Failed fields:", Object.keys(error.errors).join(", "));
        }

        // Clean up the test record.
       // await Customer.deleteOne({ _id: customer._id });
       // console.log("Cleanup: test customer deleted.");
    } catch (error) {
        console.error("TEST ERROR:", error.message);
    } finally {
        await mongoose.disconnect();
    }
};

run();