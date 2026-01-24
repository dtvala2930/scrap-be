import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigurationModule } from './modules/configuration/configuration.module';
import { DatabaseModule } from './modules/database/database.module';
import { CustomWinstonModule } from './modules/logger/logger.module';
import { MediaModule } from './modules/media/media.module';
import { RedisModule } from './modules/redis/redis.module';
import { ScraperModule } from './modules/scraper/scraper.module';
import { WebSocketModule } from './modules/websocket/websocket.module';
import { LoggerMiddleware } from './shares/middlewares/log.middleware';

export const modules = [
  ConfigurationModule,
  CustomWinstonModule,
  DatabaseModule.forRoot(),
  WebSocketModule,
  RedisModule,
  MediaModule,
  ScraperModule,
];

@Module({
  imports: [...modules],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(LoggerMiddleware).forRoutes('*');
  }
}
