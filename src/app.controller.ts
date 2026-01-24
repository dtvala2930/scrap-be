import { Controller, Get, Inject, LoggerService } from '@nestjs/common';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';

@Controller()
export class AppController {
  constructor(
    @Inject(WINSTON_MODULE_NEST_PROVIDER)
    private readonly logger: LoggerService,
  ) {}

  @Get('health')
  getHealth() {
    this.logger.log(`call ${AppController.name}.getHealth`);
    return { status: 'ok', service: 'media-scraper-be' };
  }
}
