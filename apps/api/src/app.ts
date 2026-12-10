/**
 * API entrypoint. The `src/app.ts` name follows the convention Vercel
 * detects automatically for NestJS projects (zero configuration).
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './setup.js';
import { env } from './common/env.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn', 'log'], rawBody: true });
  configureApp(app);
  await app.listen(env.port);
}

// ! No top-level await: Vercel loads this file with require(), which does not accept
// ! ESM modules with top-level await (ERR_REQUIRE_ASYNC_MODULE).
bootstrap().catch((error: unknown) => {
  console.error('Falha ao iniciar a API', error);
  process.exit(1);
});
