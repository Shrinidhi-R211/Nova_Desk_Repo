// Run once after adding the Supabase values to .env:  node scripts/setupStorage.js
// Creates the private bucket if it is missing, then stores, reads back and deletes
// a small test file. It does not touch MongoDB. Safe to run again.
require("dotenv").config();
const { getStorage, getBucketName } = require("../config/supabase");
const { saveFile, deleteFile } = require("../services/storageService");
const { MAX_FILE_BYTES, ALLOWED_MIME_TYPES } = require("../services/fileTypes");

const run = async () => {
    const storage = getStorage();
    const bucketName = getBucketName();

    const { data: buckets, error: listError } = await storage.listBuckets();
    if (listError) throw listError;
    console.log("PASS 1: connected to Supabase.");

    const bucket = buckets.find(({ name }) => name === bucketName);
    if (!bucket) {
        const { error } = await storage.createBucket(bucketName, {
            public: false,
            fileSizeLimit: MAX_FILE_BYTES,
            allowedMimeTypes: ALLOWED_MIME_TYPES
        });
        if (error) throw error;
        console.log(`PASS 2: private bucket "${bucketName}" created.`);
    } else if (bucket.public) {
        throw new Error(`Bucket "${bucketName}" is PUBLIC. Make it private in the Supabase dashboard, then run this again.`);
    } else {
        console.log(`PASS 2: private bucket "${bucketName}" already exists.`);
    }

    const testKey = `setup-test-${Date.now()}.txt`;
    await saveFile(testKey, Buffer.from("Nova Desk storage test"), "text/plain");
    try {
        const { data, error } = await storage.from(bucketName).download(testKey);
        if (error) throw error;
        if ((await data.text()) !== "Nova Desk storage test") throw new Error("The test file came back changed.");
        console.log("PASS 3: test file stored and read back.");
    } finally {
        await deleteFile(testKey);
    }
    console.log("PASS 4: test file deleted. Storage is ready.");
};

run().catch((error) => {
    console.error("STORAGE SETUP FAILED:", error.message);
    process.exitCode = 1;
});
