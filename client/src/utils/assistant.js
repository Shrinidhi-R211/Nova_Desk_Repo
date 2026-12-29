import { formatSize } from "./format";

// The only place the chat screen talks to the assistant. The server has no chat
// address yet, so every question ends in the message below. When it exists, replace
// the inside of askAssistant and nothing on the screen has to change.
//
// It must return { answer, sources }, where sources is a list of { document_id, file_name },
// the same names as in the agreement with the AI service.

export const ASSISTANT_CONNECTED = false;

// eslint-disable-next-line no-unused-vars
export const askAssistant = async ({ question, file }) => {
    throw new Error("Not answered: the assistant is not connected yet. Your question and file were not sent anywhere.");
};

const FILE_TYPES = [".pdf", ".docx", ".txt"];
const MAX_FILE_BYTES = 10 * 1024 * 1024;

// The same limits as the Documents page. Returns a message, or "" when the file is fine.
export const findFileProblem = (file) => {
    if (!FILE_TYPES.some((type) => file.name.toLowerCase().endsWith(type))) return "Only PDF, DOCX and TXT files can be attached.";
    if (file.size === 0) return "This file is empty.";
    if (file.size > MAX_FILE_BYTES) return `This file is ${formatSize(file.size)}. The limit is 10 MB.`;
    return "";
};
