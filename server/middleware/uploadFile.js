const multer = require("multer");
const { MAX_FILE_BYTES } = require("../services/fileTypes");

// express.json() cannot read files. Files arrive as "multipart/form-data", which
// multer reads: the file goes to req.file and the text fields go to req.body.
// memoryStorage keeps the file in memory, so nothing is written to this server's disk.
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 10, fieldSize: 10 * 1024 },
    defParamCharset: "utf8" // keeps names such as "résumé.pdf" readable
}).single("file");

const uploadFile = (req, res, next) => {
    upload(req, res, (error) => {
        if (error) {
            if (error.code === "LIMIT_FILE_SIZE") {
                return res.status(413).json({
                    message: `The file is too large. The limit is ${MAX_FILE_BYTES / (1024 * 1024)} MB.`
                });
            }
            if (error.code === "LIMIT_UNEXPECTED_FILE" || error.code === "LIMIT_FILE_COUNT") {
                return res.status(400).json({ message: 'Send exactly one file, in a form field named "file".' });
            }
            return res.status(400).json({ message: "The upload could not be read. Please try again." });
        }
        if (!req.file) {
            return res.status(400).json({ message: 'Attach a file in a form field named "file".' });
        }
        next();
    });
};

module.exports = uploadFile;
