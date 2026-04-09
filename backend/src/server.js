const express = require("express");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const nodemailer = require("nodemailer");
const { Resend } = require("resend");
require("dotenv").config();

const { buildEmergencyEmail } = require("./emailTemplates");

const app = express();
const PORT = process.env.PORT || 3000;

const allowedOrigins = (process.env.ALLOWED_ORIGINS || "*")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(express.json({ limit: "1mb" }));
app.use(express.static("public"));
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes("*") || allowedOrigins.includes(origin)) {
        return cb(null, true);
      }
      return cb(new Error("Origin not allowed by CORS"));
    }
  })
);

const alertLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false
});

function normalizeContacts(contacts) {
  if (!Array.isArray(contacts)) return [];
  return contacts
    .filter((c) => c && typeof c.email === "string")
    .map((c) => ({
      name: typeof c.name === "string" ? c.name.trim() : "",
      email: c.email.trim().toLowerCase(),
      phone: typeof c.phone === "string" ? c.phone.trim() : ""
    }))
    .filter((c) => c.email.length > 0);
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function normalizeDangerUserName(payload) {
  const candidates = [payload?.dangerUserName, payload?.userName, payload?.name];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return "";
}

async function sendWithGmail(payload, contacts) {
  const { userEmail, userEmailPassword, userName } = payload;
  if (!userEmail || !userEmailPassword) {
    throw new Error("Missing Gmail credentials");
  }

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: userEmail, pass: userEmailPassword }
  });

  const emailContent = buildEmergencyEmail(userName);
  const toList = contacts.map((c) => c.email).join(",");

  await transporter.sendMail({
    from: userEmail,
    to: toList,
    subject: emailContent.subject,
    text: emailContent.text,
    html: emailContent.html
  });

  return { provider: "gmail", recipients: contacts.length };
}

async function sendWithResend(payload, contacts) {
  const { resendApiKey, userName } = payload;
  const fromEmail = payload.fromEmail || process.env.DEFAULT_FROM_EMAIL;

  if (!resendApiKey) {
    throw new Error("Missing Resend API key");
  }

  if (!fromEmail) {
    throw new Error("Missing fromEmail for Resend");
  }

  const resend = new Resend(resendApiKey);
  const emailContent = buildEmergencyEmail(userName);
  const toList = contacts.map((c) => c.email);

  const result = await resend.emails.send({
    from: fromEmail,
    to: toList,
    subject: emailContent.subject,
    text: emailContent.text,
    html: emailContent.html
  });

  return { provider: "resend", recipients: contacts.length, id: result?.data?.id || null };
}

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "safety-checkin-backend", timestamp: Date.now() });
});

app.post("/send-alert", alertLimiter, async (req, res) => {
  try {
    const payload = req.body || {};
    const contacts = normalizeContacts(payload.contacts);
    const userName = normalizeDangerUserName(payload);

    if (!userName) {
      return res.status(400).json({ success: false, error: "userName is required" });
    }

    if (contacts.length === 0) {
      return res.status(400).json({ success: false, error: "At least one contact email is required" });
    }

    if (contacts.some((c) => !isValidEmail(c.email))) {
      return res.status(400).json({ success: false, error: "One or more contact emails are invalid" });
    }

    const method = (payload.method || "gmail").toLowerCase();
    let result;

    const normalizedPayload = { ...payload, userName };

    if (method === "gmail") {
      result = await sendWithGmail(normalizedPayload, contacts);
    } else if (method === "resend") {
      result = await sendWithResend(normalizedPayload, contacts);
    } else {
      return res.status(400).json({ success: false, error: `Unsupported method: ${method}` });
    }

    console.log("Alert sent", {
      method,
      recipients: contacts.length,
      userName
    });

    return res.json({ success: true, message: "Alerts sent successfully", userNameUsed: userName, result });
  } catch (error) {
    console.error("send-alert error", {
      message: error.message,
      stack: process.env.NODE_ENV === "production" ? undefined : error.stack
    });

    return res.status(500).json({ success: false, error: "Failed to send alerts", detail: error.message });
  }
});

app.post("/test-email", alertLimiter, async (req, res) => {
  try {
    const payload = req.body || {};
    const userName = normalizeDangerUserName(payload);
    const email = (payload.email || "").trim().toLowerCase();

    if (!isValidEmail(email)) {
      return res.status(400).json({ success: false, error: "Valid email is required" });
    }

    if (!userName) {
      return res.status(400).json({ success: false, error: "userName is required" });
    }

    const fakeContact = [{ name: "Test Contact", email }];
    const method = (payload.method || "gmail").toLowerCase();
    const normalizedPayload = { ...payload, userName };
    let result;

    if (method === "gmail") {
      result = await sendWithGmail(normalizedPayload, fakeContact);
    } else if (method === "resend") {
      result = await sendWithResend(normalizedPayload, fakeContact);
    } else {
      return res.status(400).json({ success: false, error: `Unsupported method: ${method}` });
    }

    return res.json({ success: true, message: "Test email sent", userNameUsed: userName, result });
  } catch (error) {
    console.error("test-email error", { message: error.message });
    return res.status(500).json({ success: false, error: "Failed to send test email", detail: error.message });
  }
});

app.listen(PORT, () => {
  console.log(`Safety Check-In backend listening on port ${PORT}`);
});
