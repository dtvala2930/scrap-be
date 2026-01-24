import { Module } from '@nestjs/common';
import { WinstonModule } from 'nest-winston';
import * as winston from 'winston';
import { filterSensitiveData, getTraceId } from '../../shares/helpers/utils.helper';

const myFormatter = winston.format((info) => {
  const { context } = info;
  const traceId = getTraceId();

  if (typeof traceId !== 'undefined') {
    info.traceId = traceId;
  }

  if (typeof context === 'object' && context !== null && !('method' in context)) {
    info.context = filterSensitiveData(context);
  }

  return info;
})();

const formatConfig =
  process.env.NODE_ENV === 'local'
    ? {
        format: winston.format.combine(
          winston.format.colorize({ all: true }),
          winston.format.timestamp({ format: 'MM/DD/YYYY, hh:mm:ss A' }),
          myFormatter,
          winston.format.printf(({ level, message, timestamp, context, stack, traceId }) => {
            return `[${timestamp}] ${level}: ${message} ${JSON.stringify({
              context,
              stack,
              traceId,
            })}`;
          }),
        ),
      }
    : {
        format: winston.format.combine(
          winston.format.timestamp({ format: 'MM/DD/YYYY, hh:mm:ss A' }),
          myFormatter,
          winston.format.json(),
        ),
      };

@Module({
  imports: [
    WinstonModule.forRootAsync({
      useFactory() {
        return {
          ...formatConfig,
          transports: [
            new winston.transports.Console(),
            new winston.transports.File({
              filename: 'logs/error.log',
              level: 'error',
            }),
            new winston.transports.File({ filename: 'logs/combined.log' }),
          ],
        };
      },
    }),
  ],
  controllers: [],
  providers: [],
})
export class CustomWinstonModule {}
