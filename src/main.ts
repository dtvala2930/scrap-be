import * as dotenv from 'dotenv';

dotenv.config();

import 'tsconfig-paths/register';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as express from 'express';
import { isEmpty } from 'lodash';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';

import { AppModule } from './app.module';
import { HttpExceptionFilter } from './shares/filters/http-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  const logger = app.get(WINSTON_MODULE_NEST_PROVIDER);
  app.useLogger(logger);
  app.setGlobalPrefix('api');

  app.set('trust proxy', true);

  app.use(express.json());

  const originStr = process.env.CORS_ORIGIN?.split(',') || [];
  const origin = originStr.map((expression) => new RegExp(expression));

  app.enableCors({
    origin: isEmpty(origin) ? '*' : origin,
  });

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new HttpExceptionFilter(logger));

  const port = process.env.PORT ?? 5000;
  await app.listen(port, () => {
    console.log(`Server is running at port ${port}`);
  });
}
bootstrap();
