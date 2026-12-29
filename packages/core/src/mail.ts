import nodemailer from 'nodemailer';

let transport: nodemailer.Transporter | null = null;
export const sentMail: { to: string; subject: string; text: string }[] = [];

/** E-mails transacionais apenas (convite, magic link, recuperação) — D3: sem notificações na v1 */
export async function sendMail(to: string, subject: string, text: string, html?: string) {
  if (process.env.MAIL_DISABLED === '1') {
    sentMail.push({ to, subject, text });
    return;
  }
  transport ??= nodemailer.createTransport(process.env.SMTP_URL ?? 'smtp://localhost:1025');
  await transport.sendMail({ from: process.env.MAIL_FROM ?? 'DocBase <no-reply@docbase.local>', to, subject, text, html });
}
