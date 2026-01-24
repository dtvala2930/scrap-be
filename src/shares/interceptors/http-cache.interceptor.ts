import { CACHE_KEY_METADATA, CacheInterceptor } from '@nestjs/cache-manager';
import { ExecutionContext, Injectable } from '@nestjs/common';
import { CACHE_CONFIG, CACHE_PROFILE, CACHE_USER } from '../constants/redis.constants';

@Injectable()
export class HttpCacheInterceptor extends CacheInterceptor {
  trackBy(context: ExecutionContext): string | undefined {
    const cacheKey = this.reflector.get<string>(CACHE_KEY_METADATA, context.getHandler());

    const cacheUser = this.reflector.get<boolean>(CACHE_USER, context.getHandler());

    const cacheConfig = this.reflector.get<boolean>(CACHE_CONFIG, context.getHandler());

    const cacheProfile = this.reflector.get<boolean>(CACHE_PROFILE, context.getHandler());

    let cacheString = `${cacheKey}`;

    if (cacheConfig) {
      const request = context.switchToHttp().getRequest();
      cacheString += `:${request.params.key}`;
      return cacheString;
    }

    if (cacheKey) {
      const request = context.switchToHttp().getRequest();

      if (request.user && cacheUser) {
        cacheString += `:${request.user.userId}`;
      } else if (request.profile && cacheProfile) {
        cacheString += `:${request.profile.user.userId}`;
      } else if (request.params?.merchant_id) {
        cacheString += `:${request.params.merchant_id}`;
      } else if (request.query?.type) {
        cacheString += `:${request.query.type}`;
      } else if (request.query?.membershipId) {
        cacheString += `:${request.query?.membershipId}`;
      }

      const { page, perPage } = request.query;
      if (page !== undefined && perPage !== undefined) {
        cacheString += '?';
        const queryString = Object.keys(request.query)
          .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(request.query[key])}`)
          .join('&');

        cacheString += queryString;
      }

      return cacheString;
    }

    return undefined;
  }
}
