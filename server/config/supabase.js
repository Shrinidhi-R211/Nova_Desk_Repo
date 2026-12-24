const { createClient } = require("@supabase/supabase-js");

// The client is made on first use, not at startup. If the Supabase values are
// missing from .env, only document uploads fail; the rest of the server works.
let storage = null;

const getBucketName = () => process.env.SUPABASE_BUCKET || "documents";

const getStorage = () => {
    if (storage) return storage;

    const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
    if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
        throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY must be set in .env.");
    }

    // The secret key bypasses every Supabase access rule, so it must stay on this
    // server. Never put it in the React code or in a VITE_ variable.
    const client = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
        auth: { persistSession: false, autoRefreshToken: false }
    });
    storage = client.storage;
    return storage;
};

module.exports = { getStorage, getBucketName };
