import nodemailer from "nodemailer";
import { logger } from '@/lib/logger';

type EmailPayload = {
  to: string;
  subject: string;
  html: string;
};

// --------------------
// ENV VALIDATION
// --------------------
if (!process.env.SMTP_HOST) throw new Error("SMTP_HOST is required");
if (!process.env.SMTP_PORT) throw new Error("SMTP_PORT is required");
if (!process.env.SMTP_USER) throw new Error("SMTP_USER is required");
if (!process.env.SMTP_PASS) throw new Error("SMTP_PASS is required");
if (!process.env.SMTP_FROM) throw new Error("SMTP_FROM is required");

const port = parseInt(process.env.SMTP_PORT, 10);

if (port !== 587) {
  throw new Error("Only SMTP_PORT=587 is allowed (STARTTLS mode)");
}

// Some deployments relay through an internal SMTP server whose TLS certificate is
// signed by a private/enterprise CA that Node does not trust out of the box
// (fails with "self-signed certificate"). The correct fix is to trust that CA via
// NODE_EXTRA_CA_CERTS; where that isn't possible, set SMTP_ALLOW_SELF_SIGNED=true
// to skip certificate verification for the SMTP connection ONLY (this does not
// affect any other HTTPS traffic, unlike NODE_TLS_REJECT_UNAUTHORIZED=0).
const allowSelfSigned = process.env.SMTP_ALLOW_SELF_SIGNED === "true";
if (allowSelfSigned) {
  logger.warn('SMTP_ALLOW_SELF_SIGNED=true — SMTP TLS certificate verification is disabled');
}

// --------------------
// TRANSPORTER
// --------------------
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port,
  secure: false, // STARTTLS
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
  tls: {
    rejectUnauthorized: !allowSelfSigned,
    minVersion: "TLSv1.2",
  },
});

// --------------------
// VERIFY CONNECTION (RUN ON STARTUP)
// --------------------
export const verifySMTP = async () => {
  try {
    await transporter.verify();
    logger.info('SMTP connection successful');
  } catch (err) {
    logger.error({ err }, 'SMTP verification failed');
  }
};

// --------------------
// SEND EMAIL
// --------------------
export const sendEmail = async (data: EmailPayload) => {
  try {
    const info = await transporter.sendMail({
      from: process.env.SMTP_FROM,
      ...data,
    });

    logger.info(
      { messageId: info.messageId, accepted: info.accepted.length, rejected: info.rejected.length },
      'Email sent'
    );

    return info;
  } catch (error) {
    logger.error({ err: error }, 'Error sending email');
    throw error;
  }
};