import nodemailer from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';

let transport: nodemailer.Transporter | null = null;
export const sentMail: { to: string; subject: string; text: string }[] = [];

/**
 * SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS têm precedência sobre SMTP_URL: senhas geradas
 * (ex.: SES) costumam ter # ^ } & = que quebram a URL se não forem codificadas.
 * No plano grátis do Render as portas 25/465/587 de saída são bloqueadas: use 2465 (TLS) do SES.
 */
function smtpOptions(): SMTPTransport.Options | string {
  const host = process.env.SMTP_HOST;
  if (!host) return process.env.SMTP_URL ?? 'smtp://localhost:1025';
  const port = Number(process.env.SMTP_PORT ?? 465);
  const user = process.env.SMTP_USER;
  return {
    host,
    port,
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465 || port === 2465,
    // falha rápido em vez de segurar a requisição por ~2 min quando a porta está bloqueada
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    auth: user ? { user, pass: process.env.SMTP_PASS ?? '' } : undefined,
  };
}

/** E-mails transacionais apenas (convite, magic link, recuperação) — D3: sem notificações na v1 */
export async function sendMail(to: string, subject: string, text: string, html?: string) {
  if (process.env.MAIL_DISABLED === '1') {
    sentMail.push({ to, subject, text });
    return;
  }
  transport ??= nodemailer.createTransport(smtpOptions());
  await transport.sendMail({ from: process.env.MAIL_FROM ?? 'DocBase <no-reply@docbase.local>', to, subject, text, html });
}
