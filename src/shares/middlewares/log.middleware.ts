import { Inject, Injectable, type LoggerService, type NestMiddleware } from '@nestjs/common';
import * as cls from 'cls-hooked';
import type { NextFunction, Request, Response } from 'express';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class LoggerMiddleware implements NestMiddleware {
  private namespace;

  constructor(
    @Inject(WINSTON_MODULE_NEST_PROVIDER)
    private readonly logger: LoggerService,
  ) {
    this.namespace = cls.createNamespace('namespace');
  }

  use(request: Request, response: Response, next: NextFunction): void {
    let traceId: string;
    if (typeof request.query.traceId === 'string') {
      traceId = request.query.traceId;
    } else if (
      Array.isArray(request.query.traceId) &&
      typeof request.query.traceId[0] === 'string'
    ) {
      traceId = request.query.traceId[0];
    } else {
      traceId = uuidv4();
    }

    (request as Request & { traceId?: string }).traceId = traceId;

    this.namespace.run(() => {
      this.namespace.set('traceId', traceId);
      this.namespace.set('executeTime', Date.now());

      response.on('close', () => {
        const { ip, method, path: url } = request;
        const userAgent = request.get('user-agent') || '';
        const { statusCode } = response;
        const contentLength = response.get('content-length') ?? 0;

        this.logger.log(
          `${method} ${url} ${statusCode} ${contentLength} - ${userAgent} ${ip} traceId=${traceId}`,
        );
      });

      next();
    });
  }
}
