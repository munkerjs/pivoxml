import nodemailer from "nodemailer";
import { getPlatformSettings, getDecryptedSecret } from "@velocity/db";

/** SMTP ayarlarıyla nodemailer üzerinden e-posta gönderir. SMTP yoksa hata fırlatır. */
export async function sendMail(opts: { to: string; subject: string; html: string }): Promise<void> {
  const s = await getPlatformSettings();
  if (!s.smtpHost || !s.smtpPort) throw new Error("SMTP_NOT_CONFIGURED");
  const pass = (await getDecryptedSecret("smtpPass")) ?? undefined;
  const transport = nodemailer.createTransport({
    host: s.smtpHost,
    port: s.smtpPort,
    secure: s.smtpPort === 465,
    auth: s.smtpUser ? { user: s.smtpUser, pass } : undefined,
  });
  await transport.sendMail({
    from: s.smtpFrom || s.smtpUser || "no-reply@velocity.app",
    to: opts.to,
    subject: opts.subject,
    html: opts.html,
  });
}
