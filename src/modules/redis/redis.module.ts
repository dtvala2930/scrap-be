import { BullModule } from '@nestjs/bull';
import type { BullRootModuleOptions } from '@nestjs/bull/dist/interfaces/bull-module-options.interface';
import { forwardRef, Global, Module, type Provider } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import Redis from 'ioredis';
import { ConfigurationModule } from '../configuration/configuration.module';
import { ConfigurationService } from '../configuration/configuration.service';
import { MediaModule } from '../media/media.module';
import { ScrapeJob, ScrapeJobSchema } from '../scraper/schemas/scrape-job.schema';
import { ScraperModule } from '../scraper/scraper.module';
import { WebSocketModule } from '../websocket/websocket.module';
import { ScrapeProcessor } from './consumers/scrape.processor';
import { RedisService } from './redis.service';

const redisProvider: Provider = {
  provide: 'REDIS_PUB_SUB',
  useFactory: (configurationService: ConfigurationService): Redis => {
    const config = configurationService.getRedisConfig();
    return new Redis({
      host: config.host,
      port: config.port ? Number.parseInt(config.port, 10) : undefined,
      password: config.password,
    });
  },
  inject: [ConfigurationService],
};

@Global()
@Module({
  imports: [
    ConfigurationModule,
    MongooseModule.forFeature([{ name: ScrapeJob.name, schema: ScrapeJobSchema }]),
    MediaModule,
    forwardRef(() => ScraperModule),
    WebSocketModule,
    BullModule.forRootAsync({
      inject: [ConfigurationService],
      useFactory: (configurationService: ConfigurationService): BullRootModuleOptions => {
        const config = configurationService.getRedisConfig();
        const port = config.port ? Number.parseInt(config.port, 10) : 6379;

        const redisConfig: {
          host: string;
          port: number;
          password?: string;
        } = {
          host: config.host || 'localhost',
          port,
        };

        if (config.password) {
          redisConfig.password = config.password;
        }

        return {
          redis: redisConfig,
        } as BullRootModuleOptions;
      },
    }),
    BullModule.registerQueue({
      name: 'scrape',
      settings: {
        stalledInterval: 30000, // Check for stalled jobs every 30 seconds
        maxStalledCount: 1, // Mark job as failed after 1 stalled check
      },
    }),
  ],
  providers: [RedisService, redisProvider, ScrapeProcessor],
  exports: [RedisService, BullModule, MongooseModule],
})
export class RedisModule {}
