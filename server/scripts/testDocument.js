require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const Customer = require("../models/Customer");
const DocumentModel = require("../models/Document");

// true  = keep the valid test record so you can inspect it in Atlas.
// false = delete it at the end.
const KEEP_TEST_DATA = true;

const run = async () => {
    await connectDB();
    try {
        const admin = await User.findOne({ user_systemRole: "Admin" });
        if (!admin) throw new Error("No Admin user found. Run `npm run create:admin` first.");

        let customer = await Customer.findOne();
        if (!customer) {
            customer = await Customer.create({
                customer_companyName: "Test Company Pvt Ltd",
                customer_createdBy: admin._id
            });
        }

        // Test 1: valid metadata record. No real file is involved; we only test the model.
        const doc = await DocumentModel.create({
            document_title: "  Sample Policy Document  ",
            document_originalFileName: "sample-policy.pdf",
            document_mimeType: "Application/PDF",
            document_sizeBytes: 20480,
            document_storageKey: "test/sample-policy.pdf",
            document_customer: customer._id,
            document_uploadedBy: admin._id
        });
        console.log("PASS 1: document metadata saved.",
            "| title =", doc.document_title,
            "| mimeType =", doc.document_mimeType,
            "| status =", doc.document_status,
            "| indexing =", doc.document_indexingStatus);

        // Test 2: the storage key must be hidden from normal queries.
        const normalRead = await DocumentModel.findById(doc._id);
        console.log("PASS 2: normal read storage key =", normalRead.document_storageKey, "(undefined means hidden)");
        const explicitRead = await DocumentModel.findById(doc._id).select("+document_storageKey");
        console.log("        explicit read storage key =", explicitRead.document_storageKey);

        // Test 3: invalid data should be rejected.
        try {
            await DocumentModel.create({
                document_sizeBytes: 0,
                document_indexingStatus: "Done",
                document_uploadedBy: admin._id
            });
            console.log("FAIL 3: invalid document was saved (it should have been rejected).");
        } catch (error) {
            console.log("PASS 3: invalid document rejected. Failed fields:", Object.keys(error.errors).join(", "));
        }

        if (!KEEP_TEST_DATA) {
            await DocumentModel.deleteOne({ _id: doc._id });
            console.log("Cleanup: test document deleted.");
        } else {
            console.log("Test document kept in the database (KEEP_TEST_DATA = true).");
        }
    } catch (error) {
        console.error("TEST ERROR:", error.message);
    } finally {
        await mongoose.disconnect();
    }
};

run();