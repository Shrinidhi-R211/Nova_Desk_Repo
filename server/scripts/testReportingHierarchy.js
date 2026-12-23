// Run from the server folder: node scripts/testReportingHierarchy.js
// Creates temporary users (they have no password, so nobody can log in as them)
// and links, then deletes exactly those at the end. Real users are not touched.
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const ReportingRelationship = require("../models/ReportingRelationship");
const { getReports, reportsTo } = require("../services/reportingService");

const userIds = [];
const linkIds = [];
const names = new Map();
let passed = 0;
let failed = 0;

const createUser = async (name, role) => {
    const _id = new mongoose.Types.ObjectId();
    userIds.push(_id);
    names.set(_id.toString(), name);
    return User.create({
        _id,
        user_firstName: name,
        user_lastName: "Test",
        user_email: `reporting-test-${_id}@example.invalid`,
        user_designation: "Temporary test user",
        user_systemRole: role,
        user_accountStatus: "Active"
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

const check = (label, actual, expected) => {
    const ok = actual === expected;
    if (ok) passed += 1;
    else failed += 1;
    console.log(`${ok ? "PASS" : "FAIL"} ${label} | ${actual || "(nobody)"}${ok ? "" : ` | expected ${expected}`}`);
};

// Turns the result into text such as "Meera:1, Ravi:2" (name:level).
const team = async (manager) =>
    (await getReports(manager._id))
        .map(({ userId, level }) => `${names.get(userId.toString())}:${level}`)
        .sort()
        .join(", ");

const run = async () => {
    await connectDB();
    try {
        const arjun = await createUser("Arjun", "Manager");
        const meera = await createUser("Meera", "Manager");
        const kiran = await createUser("Kiran", "Manager");
        const zoya = await createUser("Zoya", "Manager");
        const ravi = await createUser("Ravi", "Employee");
        const nisha = await createUser("Nisha", "Employee");

        // Arjun
        //   |- Meera -> Ravi
        //   |- Kiran -> Ravi (Functional)
        // Zoya -> Nisha (a separate team)
        const meeraToArjun = await saveLink(meera, arjun);
        await saveLink(kiran, arjun);
        await saveLink(ravi, meera);
        const raviToKiran = await saveLink(ravi, kiran, "Functional");
        await saveLink(nisha, zoya);

        check("1: direct and indirect reports, Ravi listed once", await team(arjun), "Kiran:1, Meera:1, Ravi:2");
        check("2: first manager sees Ravi", await team(meera), "Ravi:1");
        check("3: second manager sees Ravi too", await team(kiran), "Ravi:1");
        check("4: separate team stays separate", await team(zoya), "Nisha:1");
        check("5: someone with no reports", await team(ravi), "");
        check("6: Ravi is in Arjun's hierarchy", String(await reportsTo(ravi._id, arjun._id)), "true");
        check("7: Nisha is outside Arjun's hierarchy", String(await reportsTo(nisha._id, arjun._id)), "false");
        check("8: visibility never goes upward", String(await reportsTo(arjun._id, ravi._id)), "false");

        const raviToArjun = await saveLink(ravi, arjun, "Functional");
        check("9: shortest path decides the level", await team(arjun), "Kiran:1, Meera:1, Ravi:1");
        raviToArjun.reporting_status = "Inactive";
        await raviToArjun.save();

        raviToKiran.reporting_status = "Inactive";
        await raviToKiran.save();
        check("10: Ravi still visible through Meera", await team(arjun), "Kiran:1, Meera:1, Ravi:2");

        meeraToArjun.reporting_status = "Inactive";
        await meeraToArjun.save();
        check("11: ending Meera's link hides her whole branch", await team(arjun), "Kiran:1");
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
