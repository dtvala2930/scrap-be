import { BullModule } from '@nestjs/bull';
import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { RedisModule } from '../redis/redis.module';
import { WebSocketModule } from '../websocket/websocket.module';
import { ScrapeJob, ScrapeJobSchema } from './schemas/scrape-job.schema';
import { ScraperController } from './scraper.controller';
import { ScraperService } from './scraper.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: ScrapeJob.name, schema: ScrapeJobSchema }]),
    BullModule.registerQueue({
      name: 'scrape',
    }),
    forwardRef(() => RedisModule),
    WebSocketModule,
  ],
  controllers: [ScraperController],
  providers: [ScraperService],
  exports: [ScraperService],
})
export class ScraperModule {}
