import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import express from 'express';
import { toNodeHandler, fromNodeHeaders } from 'better-auth/node';
import { AppModule } from './app.module.js';
import { ErrorFilter, type AuthedRequest } from './http.js';
import { auth } from './auth.js';

export async function createApp() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false, logger: ['error', 'warn'] });
  app.set('trust proxy', 1);
  const http = app.getHttpAdapter().getInstance() as express.Express;
  // Better Auth precisa do corpo cru: montado antes do body parser
  http.all('/api/auth/{*any}', toNodeHandler(auth));
  http.use(express.json({ limit: '5mb' }));
  http.use(express.urlencoded({ extended: false }));
  // sessão (cookie) → req.user
  http.use(async (req: AuthedRequest, _res, next) => {
    try {
      const s = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
      if (s) req.user = { id: s.user.id, name: s.user.name, email: s.user.email, isSuperAdmin: (s.user as any).isSuperAdmin };
    } catch { /* sem sessão */ }
    next();
  });
  app.enableCors({ origin: [process.env.APP_URL!, process.env.PUBLIC_SITE_URL!].filter(Boolean), credentials: true });
  app.useGlobalFilters(new ErrorFilter());
  return app;
}
