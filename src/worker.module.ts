import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { modules } from './app.module';
import { MediaModule } from './modules/media/media.module';
import { ScrapeJob, ScrapeJobSchema } from './modules/scraper/schemas/scrape-job.schema';

@Module({
  imports: [
    ...modules,
    MongooseModule.forFeature([{ name: ScrapeJob.name, schema: ScrapeJobSchema }]),
    MediaModule,
  ],
  providers: [],
  exports: [],
})
export class WorkerModule {}
