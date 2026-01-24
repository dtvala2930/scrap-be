import {
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  LoggerService,
  NestInterceptor,
} from '@nestjs/common';

import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { getTraceId, logInfo } from '../helpers/utils.helper';

@Injectable()
export class LogInterceptor implements NestInterceptor {
  constructor(
    @Inject(WINSTON_MODULE_NEST_PROVIDER)
    private readonly logger: LoggerService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest();
    return next.handle().pipe(
      tap(() => {
        const { statusCode } = context.switchToHttp().getResponse();
        logInfo(request, statusCode, this.logger);
      }),
      map((data) => {
        return {
          statusCode: 200,
          data,
          timestamp: new Date().toISOString(),
          error: null,
          traceId: getTraceId(),
        };
      }),
    );
  }
}
