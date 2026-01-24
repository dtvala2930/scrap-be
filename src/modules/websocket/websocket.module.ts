import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ScrapeJob, ScrapeJobSchema } from '../scraper/schemas/scrape-job.schema';
import { WebSocketGateway } from './websocket.gateway';
import { WebSocketService } from './websocket.service';

@Global()
@Module({
  imports: [MongooseModule.forFeature([{ name: ScrapeJob.name, schema: ScrapeJobSchema }])],
  providers: [
    WebSocketService,
    WebSocketGateway,
    {
      provide: 'WebSocketGateway',
      useExisting: WebSocketService,
    },
  ],
  exports: [WebSocketService, WebSocketGateway, 'WebSocketGateway'],
})
export class WebSocketModule {}
