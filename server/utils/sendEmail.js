const nodemailer = require("nodemailer");

// All mail settings come from .env, so switching Gmail -> Brevo (or any SMTP
// provider) is a config change, not a code change.
//
// Gmail:  SMTP_HOST=smtp.gmail.com        SMTP_PORT=465 SMTP_SECURE=true
//         SMTP_USER=you@gmail.com          SMTP_PASS=<16-char App Password>
// Brevo:  SMTP_HOST=smtp-relay.brevo.com  SMTP_PORT=587 SMTP_SECURE=false
//         SMTP_USER=<Brevo SMTP login>     SMTP_PASS=<Brevo SMTP key>
//
// If SMTP_HOST is not set, emails are printed to the console instead of sent,
// so the app still works on a laptop without any mail account.
let transporter;
const getTransporter = () => {
    if (transporter) return transporter;
    if (!process.env.SMTP_HOST) {
        transporter = nodemailer.createTransport({ jsonTransport: true });
    } else {
        transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT) || 587,
            secure: process.env.SMTP_SECURE === "true", // true for port 465, false for 587
            auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        });
    }
    return transporter;
};

const sendEmail = async ({ to, subject, text, html }) => {
    const info = await getTransporter().sendMail({
        from: process.env.EMAIL_FROM || process.env.SMTP_USER || "NovaDesk <no-reply@novadesk.local>",
        to,
        subject,
        text,
        html
    });
    if (!process.env.SMTP_HOST) {
        console.log("[email not sent: SMTP_HOST not set]", JSON.parse(info.message).subject, "->", to);
        console.log(text);
    }
    return info;
};

module.exports = sendEmail;
