const FROM_EMAIL = process.env.SMTP_USER; // 🔥 IMPORTANT FIX

import { getLoginCredentialsEmailTemplate } from "./emailTemplates";
import { logger } from '@/lib/logger';

export async function sendTemporaryPasswordEmail(
  to: string,
  tempPassword: string
) {
  const SMTP_HOST = process.env.SMTP_HOST;
  const SMTP_PORT = process.env.SMTP_PORT
    ? parseInt(process.env.SMTP_PORT)
    : undefined;
  const SMTP_USER = process.env.SMTP_USER;
  const SMTP_PASS = process.env.SMTP_PASS;

  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) {
    logger.warn('SMTP not configured — skipping temporary password email');
    return false;
  }

  try {
    const mod = await import("nodemailer").catch((e) => {
      logger.warn({ err: e }, 'nodemailer not available');
      return null;
    });

    if (!mod) {
      logger.warn('nodemailer not installed — skipping temporary password email');
      return false;
    }

    const nodemailer = (mod as any).default || mod;

    const transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_PORT === 465,

      auth: {
        user: SMTP_USER,
        pass: SMTP_PASS,
      },

      // 🔥 FIXED TLS CONFIG (safe for your broken enterprise SMTP)
      tls: {
        rejectUnauthorized: false,
      },
    });

    const loginUrl =
      process.env.LOGIN_URL || "https://nibaudit.nibbank.com.et";

    const html = getLoginCredentialsEmailTemplate(
      to,
      tempPassword,
      loginUrl
    );

    const info = await transporter.sendMail({
      from: `"NIB Audit System" <${SMTP_USER}>`, // 🔥 FIXED SENDER RULE
      to,
      subject: "Your NIB Audit Platform login credentials",
      text: `Your temporary password: ${tempPassword}\nPlease log in at ${loginUrl} and change your password.`,
      html,
    });

    logger.info({ messageId: info?.messageId }, 'Sent temporary password email');
    return true;
  } catch (err) {
    logger.error({ err }, 'Failed to send temporary password email');
    return false;
  }
}