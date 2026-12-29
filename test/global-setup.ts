/**
 * Sobe um Postgres real (pgvector) via Testcontainers, aplica as migrações e
 * expõe as URLs para os testes de integração (D46).
 */
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { migrate } from '../packages/db/src/migrate.ts';
import { config } from '../packages/db/src/env.ts';

let container: StartedPostgreSqlContainer;

export default async function setup({ provide }: any) {
  config();
  container = await new PostgreSqlContainer('pgvector/pgvector:pg16').withDatabase('docbase_test').withUsername('postgres').withPassword('postgres').start();
  const host = container.getHost(), port = container.getPort();
  const owner = `postgres://postgres:postgres@${host}:${port}/docbase_test`;
  await migrate(owner);
  provide('DATABASE_OWNER_URL', owner);
  provide('DATABASE_APP_URL', `postgres://docbase_app:docbase_app@${host}:${port}/docbase_test`);
  return async () => { await container.stop(); };
}
