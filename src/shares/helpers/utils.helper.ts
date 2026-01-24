import type { LoggerService } from '@nestjs/common';
import * as cls from 'cls-hooked';
import { isObject } from 'lodash';
import { v4 as uuidv4 } from 'uuid';

import { EXCEPTION_LOG_ENV, LOG_PREFIX, SUPPORT_LOG_METHOD } from '../constants/log.constants';

type LogUser = {
  userId?: string;
  adminId?: string;
  appId?: string;
};

type LogProfile = {
  user?: {
    userId?: string;
    adminId?: string;
  };
  app?: {
    appId?: string;
  };
};

type LogRequest = {
  method: string;
  url: string;
  body?: unknown;
  query?: unknown;
  params?: unknown;
  hostname?: string;
  headers: Record<string, string | string[] | undefined>;
  user?: LogUser;
  profile?: LogProfile;
};

export function getTraceId(): string | undefined {
  const namespace = cls.getNamespace('namespace');
  return namespace?.get('traceId') as string | undefined;
}

export const logInfo = (
  request: LogRequest,
  statusCode: number,
  logger: LoggerService,
  err: unknown = {},
): void => {
  const { method, url, body, query, params, hostname } = request;
  if (!SUPPORT_LOG_METHOD.includes(method) || (method === 'GET' && url.includes('/health'))) {
    return;
  }
  const forwardedFor = request.headers['x-forwarded-for'];
  const realIp = request.headers['x-real-ip'];

  const ip =
    (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor?.split(',')[0])?.trim() ||
    (Array.isArray(realIp) ? realIp[0] : realIp);

  const userAgent = request.headers['user-agent'];

  const namespace = cls.getNamespace('namespace');

  const executeTime = namespace?.get('executeTime') as number | undefined;

  const elapsedTime = executeTime ? Date.now() - executeTime : undefined;

  const user = request.user || request.profile?.user;

  const appId = request.user?.appId || request.profile?.app?.appId;

  const userId = user?.userId;

  const adminId = user?.adminId;

  const _url = url.replace(/\?.*$/, '');
  const info = {
    statusCode,
    elapsedTime,
    requestBody: filterSensitiveData(body),
    queryParameters: filterSensitiveData(query),
    routeParameters: filterSensitiveData(params),
    ip,
    hostname,
    userAgent,
    userId,
    adminId,
    appId,
    method,
    url: _url,
  };

  const logMsg = adminId
    ? `${LOG_PREFIX.ADMIN}:${adminId}`
    : userId
      ? `${LOG_PREFIX.USER}:${userId}`
      : LOG_PREFIX.OTHER;

  if (statusCode < 400) {
    logger.log(logMsg, info);
  } else {
    logger.error(logMsg, err as string | Record<string, unknown>, info);
  }
};

export const filterSensitiveData = <T>(payload: T): T => {
  const exceptEnv = EXCEPTION_LOG_ENV;
  const env = process.env.API_ENV ?? '';

  if (exceptEnv.includes(env) || !isObject(payload)) {
    return payload;
  }
  const sensitiveFields = [
    'password',
    'newPassword',
    'otp',
    'fcmToken',
    'accessToken',
    'refreshToken',
    'authToken',
    'token',
    'pin',
  ];

  const newPayload: Record<string, unknown> = { ...(payload as Record<string, unknown>) };

  for (const field of sensitiveFields) {
    if (newPayload[field]) {
      newPayload[field] = '*****';
    }
  }

  return newPayload as T;
};

export const generateEntityId = (): number =>
  Date.now() * 100 + Math.floor(Math.random() * (100 + 1));

export const generateUUID = (): string => {
  const uuid = uuidv4();
  return uuid;
};

export const isNullOrUndefined = (data: unknown): data is null | undefined => {
  return data === null || data === undefined;
};

export const getClientIp = (request: {
  headers?: Record<string, string | string[] | undefined>;
  ip?: string;
}): string | undefined => {
  const forwardedFor = request.headers?.['x-forwarded-for'];
  if (forwardedFor) {
    const ip = Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor.split(',')[0];
    const trimmedIp = ip?.trim();
    if (trimmedIp) {
      return trimmedIp;
    }
  }

  const realIp = request.headers?.['x-real-ip'];
  if (realIp) {
    const ip = Array.isArray(realIp) ? realIp[0] : realIp;
    if (ip) {
      return ip;
    }
  }

  const ip = request.ip;

  if (ip === '::1' || ip === '::ffff:127.0.0.1') {
    return '127.0.0.1';
  }

  return ip;
};
