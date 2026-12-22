// Run from the server folder: node scripts/testReportingRelationship.js
// Uses made-up user ids, so no real user is touched. Every link this script
// creates is deleted at the end.
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const ReportingRelationship = require("../models/ReportingRelationship");

const newId = () => new mongoose.Types.ObjectId();
const ravi = newId();
const meera = newId();
const arjun = newId();
const admin = newId();

const createdIds = [];
let failed = 0;

const check = (label, ok, detail = "") => {
    if (!ok) failed += 1;
    console.log(`${ok ? "PASS" : "FAIL"} ${label}${detail ? ` | ${detail}` : ""}`);
};

const createLink = async (employee, manager, extra = {}) => {
    const link = await ReportingRelationship.create({
        reporting_employeeId: employee,
        reporting_managerId: manager,
        reporting_createdBy: admin,
        ...extra
    });
    createdIds.push(link._id);
    return link;
};

// Passes only if the action fails for the expected reason.
const expectRejected = async (label, action, isExpected) => {
    try {
        await action();
        check(label, false, "it was saved, but should have been rejected");
    } catch (error) {
        check(label, isExpected(error), error.message);
    }
};
const invalidField = (field) => (error) => Boolean(error.errors && error.errors[field]);
const duplicateOn = (indexName) => (error) => error.code === 11000 && error.message.includes(indexName);

const run = async () => {
    await connectDB();
    try {
        // Wait until MongoDB has built the indexes, or the duplicate tests mean nothing.
        await ReportingRelationship.init();
        console.log("Collection:", ReportingRelationship.collection.name);

        const first = await createLink(ravi, meera);
        check("1: valid link saved with defaults",
            first.reporting_relationshipType === "Primary" &&
            first.reporting_status === "Active" &&
            first.reporting_effectiveUntil === null &&
            first.reporting_department === null &&
            first.reporting_projectId === null);

        await expectRejected("2: self-reporting rejected",
            () => createLink(ravi, ravi), invalidField("reporting_managerId"));

        await expectRejected("3: invalid type rejected",
            () => createLink(ravi, arjun, { reporting_relationshipType: "Boss" }),
            invalidField("reporting_relationshipType"));

        await expectRejected("4: duplicate active link rejected",
            () => createLink(ravi, meera, { reporting_relationshipType: "Functional" }),
            duplicateOn("unique_active_employee_manager"));

        await expectRejected("5: second active Primary manager rejected",
            () => createLink(ravi, arjun), duplicateOn("unique_active_primary_manager"));

        await createLink(ravi, arjun, { reporting_relationshipType: "Functional" });
        check("6: second manager allowed as Functional", true);

        first.reporting_status = "Inactive";
        await first.save();
        check("7: deactivating fills in the end date", first.reporting_effectiveUntil instanceof Date);

        await createLink(ravi, meera);
        const history = await ReportingRelationship.countDocuments({
            reporting_employeeId: ravi,
            reporting_managerId: meera
        });
        check("8: same pair can be linked again, old record kept", history === 2);
    } catch (error) {
        failed += 1;
        console.error("TEST ERROR:", error.message);
    } finally {
        const { deletedCount } = await ReportingRelationship.deleteMany({ _id: { $in: createdIds } });
        console.log(`Cleanup: ${deletedCount} test links deleted.`);
        console.log(failed === 0 ? "ALL 8 CHECKS PASSED" : `${failed} CHECK(S) FAILED`);
        await mongoose.disconnect();
        process.exitCode = failed === 0 ? 0 : 1;
    }
};

run().catch((error) => {
    console.error("TEST ERROR:", error.message);
    process.exitCode = 1;
});
