import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ScrapeUrlsDto } from './dto/scrape-urls.dto';
import { ScraperService } from './scraper.service';

@Controller('scrape')
export class ScraperController {
  constructor(private readonly scraperService: ScraperService) {}

  @Post()
  async scrapeUrls(@Body() scrapeUrlsDto: ScrapeUrlsDto) {
    const result = await this.scraperService.createScrapeJob(scrapeUrlsDto.urls);
    return {
      ...result,
      message: 'Scraping job created successfully',
    };
  }

  @Get('status/:jobId')
  async getStatus(@Param('jobId') jobId: string) {
    const status = await this.scraperService.getJobStatus(jobId);

    if (!status) {
      return { error: 'Job not found' };
    }

    return status;
  }
}
