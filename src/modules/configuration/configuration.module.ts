import { CacheModule } from '@nestjs/cache-manager';
import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { redisStore } from 'cache-manager-ioredis-yet';
import * as dotenv from 'dotenv';
import { HttpCacheInterceptor } from '@/shares/interceptors/http-cache.interceptor';
import { LogInterceptor } from '@/shares/interceptors/log.interceptor';
import { ConfigurationService } from './configuration.service';

dotenv.config();

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: process.env.NODE_ENV ? `.env.${process.env.NODE_ENV}` : '.env',
      isGlobal: true,
    }),
    ThrottlerModule.forRoot([
      {
        name: 'short',
        ttl: 1000,
        limit: 3,
      },
      {
        name: 'medium',
        ttl: 10000,
        limit: 20,
      },
      {
        name: 'long',
        ttl: 60000,
        limit: 100,
      },
      {
        name: 'default',
        ttl: 60000,
        limit: 60,
      },
    ]),
    CacheModule.registerAsync({
      inject: [ConfigurationService],
      isGlobal: true,
      useFactory: async (configService: ConfigurationService) => {
        const redisConfig = configService.getRedisConfig();
        return {
          store: redisStore,
          host: redisConfig.host,
          port: redisConfig.port,
          password: redisConfig.password,
        };
      },
    }),
  ],
  providers: [
    ConfigurationService,
    {
      provide: APP_INTERCEPTOR,
      useClass: HttpCacheInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: LogInterceptor,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
  exports: [ConfigurationService],
})
export class ConfigurationModule {}
