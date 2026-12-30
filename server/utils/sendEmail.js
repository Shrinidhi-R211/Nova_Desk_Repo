const nodemailer = require("nodemailer");

// All mail settings come from .env, so switching Gmail -> Brevo (or any SMTP
// provider) is a config change, not a code change.
//
// Gmail:  SMTP_HOST=smtp.gmail.com        SMTP_PORT=465 SMTP_SECURE=true
//         SMTP_USER=you@gmail.com          SMTP_PASS=<16-char App Password>
// Brevo:  SMTP_HOST=smtp-relay.brevo.com  SMTP_PORT=587 SMTP_SECURE=false
//         SMTP_USER=<Brevo SMTP login>     SMTP_PASS=<Brevo SMTP key>
//
// On the live server set BREVO_API_KEY instead. Render's free plan blocks the SMTP
// ports, so there the email goes to Brevo as a normal HTTPS request. When
// BREVO_API_KEY is set, the SMTP settings are not used.
//
// If neither is set, emails are printed to the console instead of sent,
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

// "NovaDesk <hello@example.com>" -> { name: "NovaDesk", email: "hello@example.com" }
const parseSender = (from) => {
    const match = from.match(/^\s*"?(.*?)"?\s*<([^<>]+)>\s*$/);
    return match ? { name: match[1] || "NovaDesk", email: match[2].trim() } : { name: "NovaDesk", email: from.trim() };
};

// https://developers.brevo.com/docs/send-a-transactional-email
const sendWithBrevo = async ({ to, subject, html }) => {
    if (!process.env.EMAIL_FROM) {
        throw new Error("EMAIL_FROM must be set to the sender address you verified in Brevo.");
    }

    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
            "api-key": process.env.BREVO_API_KEY,
            "content-type": "application/json",
            accept: "application/json"
        },
        body: JSON.stringify({
            sender: parseSender(process.env.EMAIL_FROM),
            to: [{ email: to }],
            subject,
            htmlContent: html
        }),
        // Don't let an invitation request hang if Brevo is not answering.
        signal: AbortSignal.timeout(10000)
    });

    const data = await response.json().catch(() => ({}));
    // For example: a wrong API key, or a sender address that is not verified.
    if (!response.ok) throw new Error(`Brevo refused the email (${response.status}): ${data.message || "no reason given"}`);
    return data;
};

const sendEmail = async ({ to, subject, text, html }) => {
    if (process.env.BREVO_API_KEY) return sendWithBrevo({ to, subject, html });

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
