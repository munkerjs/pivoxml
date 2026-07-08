import nodemailer from "nodemailer";
import { getPlatformSettings, getDecryptedSecret, getSmtpCredentials } from "@velocity/db";

/** Tenant'ın KENDİ SMTP'siyle e-posta gönderir (satın alma → tedarikçi maili vb.).
 *  Ayar yoksa/pasifse anlaşılır hata fırlatır. */
export async function sendTenantMail(tenantId: string, opts: { to: string; subject: string; html: string }): Promise<void> {
  const c = await getSmtpCredentials(tenantId);
  if (!c || !c.host || !c.port) throw new Error("SMTP_NOT_CONFIGURED");
  if (!c.active) throw new Error("SMTP_INACTIVE");
  const transport = nodemailer.createTransport({
    host: c.host, port: c.port, secure: c.secure,
    auth: c.username ? { user: c.username, pass: c.password ?? undefined } : undefined,
  });
  const from = c.fromEmail ? (c.fromName ? `"${c.fromName}" <${c.fromEmail}>` : c.fromEmail) : (c.username ?? "no-reply@velocity.app");
  await transport.sendMail({ from, to: opts.to, subject: opts.subject, html: opts.html });
}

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
