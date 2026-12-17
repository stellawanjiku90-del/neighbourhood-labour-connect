import { spawn, spawnSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';

const schema = process.env.DATABASE_SCHEMA?.trim();
const originalDatabaseUrl = process.env.DATABASE_URL;

if (!originalDatabaseUrl) {
  console.error('DATABASE_URL is required before the app can start.');
  process.exit(1);
}

if (schema) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(schema)) {
    console.error('DATABASE_SCHEMA must contain only letters, numbers, and underscores.');
    process.exit(1);
  }

  const publicUrl = new URL(originalDatabaseUrl);
  publicUrl.searchParams.set('schema', 'public');
  process.env.DATABASE_URL = publicUrl.toString();

  const prisma = new PrismaClient();
  try {
    const quotedSchema = '"' + schema.replaceAll('"', '""') + '"';
    await prisma.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS ${quotedSchema}`);
  } catch (error) {
    console.error('Could not prepare the app database schema:', error.message);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }

  if (process.exitCode) process.exit(process.exitCode);

  const appUrl = new URL(originalDatabaseUrl);
  appUrl.searchParams.set('schema', schema);
  process.env.DATABASE_URL = appUrl.toString();
}

const command = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const migrate = spawnSync(command, ['prisma', 'db', 'push', '--skip-generate'], {
  stdio: 'inherit',
  env: process.env,
  shell: process.platform === 'win32',
});

if (migrate.error) throw migrate.error;
if (migrate.status !== 0) process.exit(migrate.status ?? 1);

const server = spawn(process.execPath, ['server/index.js'], {
  stdio: 'inherit',
  env: process.env,
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.kill(signal));
}

server.on('exit', (code, signal) => {
  process.exit(signal ? 1 : code ?? 1);
});
