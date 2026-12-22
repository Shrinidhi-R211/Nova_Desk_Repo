// Run from the server folder: node scripts/testReportingValidation.js
// Creates temporary users (they have no password, so nobody can log in as them)
// and links, then deletes exactly those at the end. Real users are not touched.
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const ReportingRelationship = require("../models/ReportingRelationship");
const { checkNewRelationship } = require("../services/reportingService");

const userIds = [];
const linkIds = [];
let passed = 0;
let failed = 0;

const createUser = async (name, role, status = "Active") => {
    const _id = new mongoose.Types.ObjectId();
    userIds.push(_id);
    return User.create({
        _id,
        user_firstName: name,
        user_lastName: "Test",
        user_email: `reporting-test-${_id}@example.invalid`,
        user_designation: "Temporary test user",
        user_systemRole: role,
        user_accountStatus: status
    });
};

const saveLink = async (employee, manager, type = "Primary") => {
    const _id = new mongoose.Types.ObjectId();
    linkIds.push(_id);
    return ReportingRelationship.create({
        _id,
        reporting_employeeId: employee._id,
        reporting_managerId: manager._id,
        reporting_relationshipType: type,
        reporting_createdBy: manager._id
    });
};

// expectedStatus null means "this link should be allowed".
const check = async (label, input, expectedStatus, expectedText = "") => {
    const result = await checkNewRelationship(input);
    const ok = expectedStatus === null
        ? result === null
        : result !== null && result.status === expectedStatus && result.message.includes(expectedText);
    if (ok) passed += 1;
    else failed += 1;
    console.log(`${ok ? "PASS" : "FAIL"} ${label} | ${result ? `${result.status} ${result.message}` : "allowed"}`);
};

const link = (employee, manager, relationshipType) => ({
    employeeId: employee._id,
    managerId: manager._id,
    relationshipType
});

const run = async () => {
    await connectDB();
    try {
        await ReportingRelationship.init();

        const arjun = await createUser("Arjun", "Manager");
        const meera = await createUser("Meera", "Manager");
        const kiran = await createUser("Kiran", "Manager");
        const ravi = await createUser("Ravi", "Employee");
        const newJoiner = await createUser("Nisha", "Employee", "Invited");
        const leaver = await createUser("Dev", "Employee", "Deactivated");
        const suspendedManager = await createUser("Sonia", "Manager", "Suspended");
        const admin = await createUser("Asha", "Admin");

        // People
        await check("1: invalid id rejected", { employeeId: "abc", managerId: meera._id }, 400, "not a valid");
        await check("2: unknown employee rejected",
            { employeeId: new mongoose.Types.ObjectId(), managerId: meera._id }, 400, "does not exist");
        await check("3: self-reporting rejected", link(meera, meera), 400, "themselves");
        await check("4: Employee as manager rejected", link(newJoiner, ravi), 400, "Manager role");
        await check("5: suspended manager rejected", link(ravi, suspendedManager), 400, "active account");
        await check("6: deactivated employee rejected", link(leaver, meera), 400, "deactivated");
        await check("7: Admin as a report rejected", link(admin, meera), 400, "Admins");
        await check("8: invited employee allowed", link(newJoiner, meera), null);
        await check("9: Manager reporting to a Manager allowed", link(meera, arjun), null);

        // Ravi -> Meera -> Arjun
        await saveLink(ravi, meera);
        const meeraToArjun = await saveLink(meera, arjun);

        // Duplicates and multiple managers
        await check("10: duplicate link rejected", link(ravi, meera, "Functional"), 409, "already reports to");
        await check("11: second Primary rejected", link(ravi, kiran, "Primary"), 409, "Primary manager");
        await check("12: second manager as Functional allowed", link(ravi, kiran, "Functional"), null);

        // Circles. Kiran -> Meera makes the chain Kiran -> Meera -> Arjun.
        await check("13: direct circle rejected", link(arjun, meera), 409, "circle");
        await saveLink(kiran, meera);
        await check("14: indirect circle rejected", link(arjun, kiran), 409, "circle");

        meeraToArjun.reporting_status = "Inactive";
        await meeraToArjun.save();
        await check("15: allowed once the old link is inactive", link(arjun, kiran), null);
    } catch (error) {
        failed += 1;
        console.error("TEST ERROR:", error.message);
    } finally {
        const links = await ReportingRelationship.deleteMany({ _id: { $in: linkIds } });
        const users = await User.deleteMany({ _id: { $in: userIds } });
        console.log(`Cleanup: ${links.deletedCount} test links and ${users.deletedCount} test users deleted.`);
        console.log(failed === 0 ? `ALL ${passed} CHECKS PASSED` : `${failed} CHECK(S) FAILED`);
        await mongoose.disconnect();
        process.exitCode = failed === 0 ? 0 : 1;
    }
};

run().catch((error) => {
    console.error("TEST ERROR:", error.message);
    process.exitCode = 1;
});