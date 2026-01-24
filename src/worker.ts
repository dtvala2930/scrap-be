// Load environment variables FIRST, before any other imports
import * as dotenv from 'dotenv';

dotenv.config();

import 'tsconfig-paths/register'; // Ensure path aliases work at runtime
import { NestFactory } from '@nestjs/core';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { WorkerModule } from './worker.module';

async function bootstrap() {
  const app = await NestFactory.create(WorkerModule);
  const logger = app.get(WINSTON_MODULE_NEST_PROVIDER);
  app.useLogger(logger);
  app.init();
  logger.log(`Worker is running PID: ${process.pid}`);
}

bootstrap();
