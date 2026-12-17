import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { CommunitySamplesService } from './modules/community-samples/community-samples.service';
import { DemoService } from './modules/demo/demo.service';
import type { Env } from './config/env';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  app.enableShutdownHooks();
  const port = app.get<ConfigService<Env, true>>(ConfigService).get('PORT', { infer: true });
  await app.listen(port, '0.0.0.0');
  // In the background: never blocks or fails the start (COMMUNITY_SAMPLES, off by default).
  app.get(CommunitySamplesService).start();
  app.get(DemoService).start(); // DEMO_ACCOUNT, off by default
}

void bootstrap();
