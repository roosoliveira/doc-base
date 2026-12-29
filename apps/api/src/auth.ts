import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { magicLink } from 'better-auth/plugins';
import { systemDb, users, sessions, accounts, verifications } from '@docbase/db';
import { mail } from '@docbase/core';

const superAdmins = () => (process.env.SUPER_ADMIN_EMAILS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

export const auth = betterAuth({
  appName: 'DocBase',
  // o navegador fala com a API via o mesmo origin do app (proxy) — links de e-mail apontam para o app
  baseURL: process.env.APP_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: [process.env.APP_URL!, process.env.API_URL!].filter(Boolean),
  database: drizzleAdapter(systemDb(), { provider: 'pg', schema: { user: users, session: sessions, account: accounts, verification: verifications } }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    sendResetPassword: async ({ user, url }) => {
      await mail.sendMail(user.email, 'Redefinição de senha — DocBase', `Para redefinir sua senha acesse: ${url}\n\nSe não foi você, ignore este e-mail.`);
    },
  },
  user: {
    additionalFields: {
      isSuperAdmin: { type: 'boolean', defaultValue: false, input: false, fieldName: 'isSuperAdmin' },
      locale: { type: 'string', defaultValue: 'pt-BR', input: true, fieldName: 'locale' },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (u) => ({ data: { ...u, isSuperAdmin: superAdmins().includes(u.email.toLowerCase()) } }),
      },
    },
  },
  plugins: [
    magicLink({
      expiresIn: 15 * 60,
      sendMagicLink: async ({ email, url }) => {
        await mail.sendMail(email, 'Seu link de acesso — DocBase', `Entre no DocBase com este link (válido por 15 minutos):\n\n${url}`);
      },
    }),
  ],
  advanced: { database: { generateId: () => crypto.randomUUID() } },
});
