const path = require("path");

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

// A file name or browser-sent type is easy to fake (rename virus.exe to report.pdf),
// so each type also has a check on the real contents of the file.

// The PDF format puts "%PDF-" at the start of the file.
const looksLikePdf = (buffer) => buffer.subarray(0, 1024).includes("%PDF-");

// A DOCX is a ZIP file (starts with "PK") that contains a "word/" folder.
const looksLikeDocx = (buffer) =>
    buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) &&
    buffer.includes("[Content_Types].xml") &&
    buffer.includes("word/");

// Plain text must be valid UTF-8 and have no zero bytes, which binary files do have.
const looksLikeText = (buffer) => {
    if (buffer.includes(0)) return false;
    try {
        new TextDecoder("utf-8", { fatal: true }).decode(buffer);
        return true;
    } catch {
        return false;
    }
};

const FILE_TYPES = {
    ".pdf": { mimeType: "application/pdf", matches: looksLikePdf },
    ".docx": {
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        matches: looksLikeDocx
    },
    ".txt": { mimeType: "text/plain", matches: looksLikeText }
};

const ALLOWED_MIME_TYPES = Object.values(FILE_TYPES).map(({ mimeType }) => mimeType);

// Returns { extension, mimeType } for an accepted file, or { error }.
const identifyFile = (fileName, buffer) => {
    const extension = path.extname(fileName).toLowerCase();
    const type = FILE_TYPES[extension];

    if (!type) return { error: "Only PDF, DOCX and TXT files are allowed." };
    if (buffer.length === 0) return { error: "The file is empty." };
    if (!type.matches(buffer)) {
        const hint = extension === ".txt" ? " Text files must be saved as UTF-8." : "";
        return { error: `The contents of this file do not match its ${extension} extension.${hint}` };
    }
    return { extension, mimeType: type.mimeType };
};

module.exports = { MAX_FILE_BYTES, ALLOWED_MIME_TYPES, identifyFile };
