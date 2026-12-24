const { getStorage, getBucketName } = require("../config/supabase");

// The only file that talks to Supabase Storage about documents. Controllers call
// these functions, so changing the storage provider later means changing this file only.

const saveFile = async (storageKey, buffer, mimeType) => {
    const { error } = await getStorage()
        .from(getBucketName())
        // upsert: false = never overwrite a file that already exists.
        .upload(storageKey, buffer, { contentType: mimeType, upsert: false });
    if (error) throw error;
};

const deleteFile = async (storageKey) => {
    const { error } = await getStorage().from(getBucketName()).remove([storageKey]);
    if (error) throw error;
};

// A temporary link to a private file. Anyone holding the link can open it until it
// expires, so keep the time short. With downloadName the browser saves the file
// under that name; without it the browser tries to show the file.
const createFileLink = async (storageKey, seconds, downloadName) => {
    const { data, error } = await getStorage()
        .from(getBucketName())
        .createSignedUrl(storageKey, seconds, downloadName ? { download: downloadName } : {});
    if (error) throw error;
    return data.signedUrl;
};

module.exports = { saveFile, deleteFile, createFileLink };
