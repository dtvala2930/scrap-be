import type { LoggerService } from '@nestjs/common';
import { Inject, Injectable } from '@nestjs/common';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';

@Injectable()
export class AppService {
  constructor(
    @Inject(WINSTON_MODULE_NEST_PROVIDER)
    private readonly logger: LoggerService,
  ) {}

  getHello() {
    this.logger.log('Media Scraper BE ready');
    console.log('Media Scraper BE ready');
    return { message: 'Media Scraper BE ready' };
  }
}
