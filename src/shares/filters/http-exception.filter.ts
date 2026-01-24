import {
  type ArgumentsHost,
  BadRequestException,
  Catch,
  type ExceptionFilter,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  InternalServerErrorException,
  type LoggerService,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { API_ENV } from '../constants/log.constants';
import { getTraceId, logInfo } from '../helpers/utils.helper';
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(
    @Inject(WINSTON_MODULE_NEST_PROVIDER)
    private readonly logger: LoggerService,
  ) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const error =
      exception instanceof HttpException
        ? exception.getResponse()
        : filterExceptionByStatus(
            status,
            exception instanceof Error ? exception.message : 'Internal server error',
          );
    let err = typeof error === 'string' ? { error } : error;

    const request = context.getRequest();

    logInfo(request, status, this.logger, err);

    if ([API_ENV.production, API_ENV.staging].includes(process.env.API_ENV ?? '')) {
      err = status < 500 ? err : {};
    }

    response.status(status).json({
      statusCode: status,
      timestamp: new Date().toISOString(),
      traceId: getTraceId(),
      ...err,
    });
  }
}

function filterExceptionByStatus(status: number, message: string): HttpException {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return new BadRequestException(message);
    case HttpStatus.UNAUTHORIZED:
      return new UnauthorizedException(message);
    case HttpStatus.FORBIDDEN:
      return new ForbiddenException(message);
    case HttpStatus.NOT_FOUND:
      return new NotFoundException(message);

    default:
      return new InternalServerErrorException(message);
  }
}
