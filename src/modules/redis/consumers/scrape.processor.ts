/** biome-ignore-all lint/suspicious/noExplicitAny: we use any to avoid type errors */
import { Process, Processor } from '@nestjs/bull';
import { Inject, Injectable, LoggerService } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import axios from 'axios';
import { Job } from 'bull';
import * as cheerio from 'cheerio';
import { Model } from 'mongoose';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import puppeteer, { type Browser } from 'puppeteer';
import { SCRAPE_QUEUE } from '@/shares/constants/queue.constants';
import { CreateMediaDto } from '../../media/dto/create-media.dto';
import { MediaService } from '../../media/media.service';
import { ScrapeJob, ScrapeJobDocument } from '../../scraper/schemas/scrape-job.schema';
import { WebSocketService } from '../../websocket/websocket.service';
import { RedisService } from '../redis.service';

interface ScrapeUrlJob {
  url: string;
  jobId: string;
}

interface JobUpdateResult {
  completedUrls: number;
  failedUrls: number;
  totalUrls: number;
  status: string;
  jobId: string;
  results: Array<{
    url: string;
    status: string;
    images: number;
    videos: number;
    error?: string;
  }>;
}

const CACHE_PREFIX = 'scrape:url:';
const CACHE_TTL_SECONDS = 7200;

@Processor(SCRAPE_QUEUE.name)
@Injectable()
export class ScrapeProcessor {
  constructor(
    @InjectModel(ScrapeJob.name)
    private scrapeJobModel: Model<ScrapeJobDocument>,
    private mediaService: MediaService,
    @Inject(WINSTON_MODULE_NEST_PROVIDER)
    private readonly logger: LoggerService,
    @Inject('WebSocketGateway')
    private readonly webSocketService?: WebSocketService,
    private readonly redisService?: RedisService,
  ) {
    this.logger.log('ScrapeProcessor initialized and ready to process jobs');
  }

  @Process({
    name: SCRAPE_QUEUE.job.scrapeUrl,
    concurrency: SCRAPE_QUEUE.concurrency,
  })
  async handleScrapeUrl(job: Job<ScrapeUrlJob>) {
    const { url, jobId } = job.data;
    const startTime = Date.now();

    try {
      this.logger.log(
        `[Worker] [Job ${job.id}] ===== Starting scrape job ===== URL: ${url}, JobId: ${jobId}`,
      );

      const existingJob = await this.scrapeJobModel.findOne({ jobId }).exec();
      if (!existingJob) {
        this.logger.warn(`[Worker] [Job ${job.id}] Job ${jobId} not found in database, skipping`);
        return;
      }

      this.logger.log(
        `[Worker] [Job ${job.id}] Current job status: ${existingJob.status}, total URLs: ${existingJob.totalUrls}`,
      );
      const statusUpdated = await this.updateJobStatus(jobId, 'processing');
      if (statusUpdated) {
        this.logger.log(`[Worker] [Job ${job.id}] Job status updated to processing`);
      } else {
        this.logger.warn(`[Worker] [Job ${job.id}] Failed to update job status to processing`);
      }

      const normalizedUrl = this.normalizeUrl(url);
      const cacheKey = `${CACHE_PREFIX}${normalizedUrl}`;
      this.logger.log(`[Worker] [Job ${job.id}] Cache key: ${cacheKey} (normalized from: ${url})`);

      let cachedMediaItems: CreateMediaDto[] = [];
      if (this.redisService) {
        this.logger.log(`[Worker] [Job ${job.id}] Checking cache for ${url}...`);
        const cacheExists = await this.redisService.exist(cacheKey);
        this.logger.log(
          `[Worker] [Job ${job.id}] Cache key exists check: ${cacheExists ? 'YES' : 'NO'}`,
        );

        if (cacheExists) {
          const cacheTtl = await this.redisService.ttl(cacheKey);
          this.logger.log(`[Worker] [Job ${job.id}] Cache key found with TTL: ${cacheTtl}s`);
        }

        const cached = await this.redisService.getJson<Omit<CreateMediaDto, 'jobId'>[]>(cacheKey);
        if (cached && Array.isArray(cached)) {
          cachedMediaItems = cached.map((item) => ({
            ...item,
            jobId,
            sourceUrl: url,
          }));
          const cacheTtl = await this.redisService.ttl(cacheKey);
          this.logger.log(
            `[Worker] [Job ${job.id}] ✓ Found ${cachedMediaItems.length} cached media items for ${url} (TTL: ${cacheTtl}s remaining)`,
          );

          if (cacheTtl > 3600) {
            this.logger.log(
              `[Worker] [Job ${job.id}] Cache is still fresh (>1 hour remaining), will still scrape to get latest data and merge with cache`,
            );
          } else {
            this.logger.log(
              `[Worker] [Job ${job.id}] Cache exists but is expiring soon (${cacheTtl}s), will scrape to get latest data`,
            );
          }
        } else {
          this.logger.log(
            `[Worker] [Job ${job.id}] ✗ No cache found for ${url} (cached value: ${cached ? 'exists but invalid' : 'null'}), will scrape`,
          );
        }
      } else {
        this.logger.warn(
          `[Worker] [Job ${job.id}] RedisService not available, skipping cache check`,
        );
      }

      let scrapedMediaItems: CreateMediaDto[] = [];
      this.logger.log(`[Worker] [Job ${job.id}] Starting to scrape ${url} to get latest data...`);
      scrapedMediaItems = await this.scrapeMedia(url, jobId);
      this.logger.log(
        `[Worker] [Job ${job.id}] Scraped ${scrapedMediaItems.length} media items from ${url}`,
      );

      const allMediaItems = [...cachedMediaItems, ...scrapedMediaItems];
      const uniqueMediaItems = this.deduplicateMediaItems(allMediaItems);
      this.logger.log(
        `[Worker] [Job ${job.id}] After deduplication: ${uniqueMediaItems.length} unique items (${cachedMediaItems.length} cached + ${scrapedMediaItems.length} scraped)`,
      );

      const cachedUrls = new Set(cachedMediaItems.map((item) => this.normalizeUrl(item.url)));
      const newMediaItems = scrapedMediaItems.filter(
        (item) => !cachedUrls.has(this.normalizeUrl(item.url)),
      );
      this.logger.log(
        `[Worker] [Job ${job.id}] New items to save: ${newMediaItems.length} (${scrapedMediaItems.length - newMediaItems.length} duplicates from cache)`,
      );

      if (this.redisService && uniqueMediaItems.length > 0) {
        const itemsToCache: Omit<CreateMediaDto, 'jobId'>[] = uniqueMediaItems.map(
          ({ jobId: _, ...item }) => item,
        );
        await this.redisService.setJson(cacheKey, itemsToCache, CACHE_TTL_SECONDS);
        this.logger.log(
          `[Worker] [Job ${job.id}] ✓ Updated cache with ${uniqueMediaItems.length} media items for ${url} (TTL: ${CACHE_TTL_SECONDS}s = 2 hours)`,
        );
      }

      const totalUrls = existingJob.totalUrls;

      if (uniqueMediaItems.length === 0 && totalUrls === 1) {
        const errorMessage = `No media items found for ${url}`;
        this.logger.error(`[Job ${job.id}] ${errorMessage}`);
        throw new Error(errorMessage);
      }

      const itemsToSave: CreateMediaDto[] = [];
      if (newMediaItems.length > 0) {
        itemsToSave.push(...newMediaItems);
      }
      if (cachedMediaItems.length > 0) {
        const cachedUrlsToCheck = cachedMediaItems.map((item) => item.url);
        const existingCachedUrls = await this.mediaService.findExistingByJobIdAndUrls(
          jobId,
          cachedUrlsToCheck,
        );
        const cachedItemsNotInDb = cachedMediaItems.filter(
          (item) => !existingCachedUrls.has(item.url),
        );
        if (cachedItemsNotInDb.length > 0) {
          itemsToSave.push(...cachedItemsNotInDb);
          this.logger.log(
            `[Worker] [Job ${job.id}] Found ${existingCachedUrls.size} cached items already in DB, will save ${cachedItemsNotInDb.length} cached items not in DB`,
          );
        }
      }

      if (itemsToSave.length > 0) {
        const urlsToCheck = itemsToSave.map((item) => item.url);
        const existingUrls = await this.mediaService.findExistingByJobIdAndUrls(jobId, urlsToCheck);
        const itemsNotInDb = itemsToSave.filter((item) => !existingUrls.has(item.url));

        if (itemsNotInDb.length > 0) {
          this.logger.log(
            `[Worker] [Job ${job.id}] Found ${existingUrls.size} existing items in DB, saving ${itemsNotInDb.length} new items for ${url}`,
          );
          await this.mediaService.bulkCreate(itemsNotInDb);
          this.logger.log(
            `[Worker] [Job ${job.id}] Successfully saved ${itemsNotInDb.length} media items to database`,
          );
        } else {
          this.logger.log(
            `[Worker] [Job ${job.id}] All ${itemsToSave.length} items already exist in database for job ${jobId}, skipping save`,
          );
        }
      } else if (cachedMediaItems.length > 0 && newMediaItems.length === 0) {
        this.logger.log(
          `[Worker] [Job ${job.id}] All ${cachedMediaItems.length} items are from cache and already in database, skipping save`,
        );
      }

      const { imagesCount, videosCount } = this.countMedia(uniqueMediaItems);
      this.logger.log(
        `[Worker] [Job ${job.id}] Media counts for ${url}: ${imagesCount} images, ${videosCount} videos`,
      );

      const updateResult = await this.markUrlCompleted(jobId, url, imagesCount, videosCount);

      if (updateResult) {
        this.logger.log(
          `[Worker] [Job ${job.id}] Job progress updated: ${updateResult.completedUrls}/${updateResult.totalUrls} completed, ${updateResult.failedUrls} failed`,
        );
        await this.handleJobProgress(String(job.id), jobId, updateResult);
      } else {
        this.logger.warn(`[Worker] [Job ${job.id}] Failed to update job progress for ${url}`);
      }

      const duration = Date.now() - startTime;
      this.logger.log(
        `[Worker] [Job ${job.id}] Successfully processed ${url} in ${duration}ms (${uniqueMediaItems.length} total items: ${cachedMediaItems.length} from cache + ${scrapedMediaItems.length} newly scraped = ${uniqueMediaItems.length} unique)`,
      );
    } catch (error) {
      await this.handleScrapeError(job, url, jobId, error, startTime);
    }
  }

  private async scrapeMedia(url: string, jobId: string): Promise<CreateMediaDto[]> {
    let mediaItems = await this.scrapeWithCheerio(url, jobId);

    if (mediaItems.length === 0) {
      this.logger.log(`No media found with Cheerio, trying Puppeteer for ${url}`);
      mediaItems = await this.scrapeWithPuppeteer(url, jobId);
    }

    return mediaItems;
  }

  private countMedia(mediaItems: CreateMediaDto[]): { imagesCount: number; videosCount: number } {
    return {
      imagesCount: mediaItems.filter((m) => m.type === 'image').length,
      videosCount: mediaItems.filter((m) => m.type === 'video').length,
    };
  }

  private async updateJobStatus(jobId: string, status: string): Promise<boolean> {
    try {
      const result = await this.scrapeJobModel.updateOne(
        { jobId, status: { $in: ['queued', 'processing'] } },
        { $set: { status } },
      );
      if (result.matchedCount === 0) {
        this.logger.warn(
          `Failed to update job ${jobId} to ${status}: job not found or already in final state`,
        );
        return false;
      }
      return result.modifiedCount > 0;
    } catch (error) {
      this.logger.error(`Error updating job ${jobId} status to ${status}: ${error}`);
      return false;
    }
  }

  private async markUrlCompleted(
    jobId: string,
    url: string,
    imagesCount: number,
    videosCount: number,
  ): Promise<JobUpdateResult | null> {
    return this.scrapeJobModel.findOneAndUpdate(
      { jobId },
      {
        $inc: { completedUrls: 1 },
        $push: {
          results: {
            url,
            status: 'success',
            images: imagesCount,
            videos: videosCount,
          },
        },
      },
      { new: true },
    );
  }

  private async markUrlFailed(
    jobId: string,
    url: string,
    errorMessage: string,
    duration: number,
    isTimeout: boolean,
  ): Promise<JobUpdateResult | null> {
    return this.scrapeJobModel.findOneAndUpdate(
      { jobId },
      {
        $inc: { failedUrls: 1 },
        $push: {
          results: {
            url,
            status: 'failed',
            images: 0,
            videos: 0,
            error: errorMessage,
            duration,
            isTimeout,
          },
        },
      },
      { new: true },
    );
  }

  private async handleJobProgress(
    jobId: string,
    jobIdParam: string,
    updateResult: JobUpdateResult,
  ): Promise<void> {
    const totalProcessed = updateResult.completedUrls + updateResult.failedUrls;
    this.logger.log(
      `[Job ${jobId}] Progress: ${totalProcessed}/${updateResult.totalUrls} (completed: ${updateResult.completedUrls}, failed: ${updateResult.failedUrls})`,
    );

    if (totalProcessed >= updateResult.totalUrls) {
      await this.completeJob(jobId, jobIdParam, updateResult);
    } else {
      this.emitJobStatus(jobId, jobIdParam, {
        ...updateResult,
        status: 'processing',
      });
    }
  }

  private async completeJob(
    jobId: string,
    jobIdParam: string,
    updateResult: JobUpdateResult,
  ): Promise<void> {
    const allUrlsFailed =
      updateResult.completedUrls === 0 && updateResult.failedUrls === updateResult.totalUrls;
    const finalStatus = allUrlsFailed ? 'failed' : 'completed';

    const completedResult = await this.scrapeJobModel.findOneAndUpdate(
      { jobId: jobIdParam, status: { $nin: ['completed', 'failed'] } },
      { $set: { status: finalStatus } },
      { new: true },
    );

    if (completedResult) {
      this.logger.log(
        `[Job ${jobId}] Job ${jobIdParam} marked as ${finalStatus} (${completedResult.completedUrls} completed, ${completedResult.failedUrls} failed)`,
      );
      this.emitJobStatus(jobId, jobIdParam, {
        ...completedResult.toObject(),
        jobId: completedResult.jobId,
        status: finalStatus,
      });
    } else {
      await this.handleAlreadyCompleted(jobId, jobIdParam);
    }
  }

  private async handleAlreadyCompleted(jobId: string, jobIdParam: string): Promise<void> {
    const currentJob = await this.scrapeJobModel.findOne({ jobId: jobIdParam }).exec();
    if (currentJob?.status === 'completed') {
      this.logger.log(`[Job ${jobId}] Job ${jobIdParam} already completed by another process`);
      this.emitJobStatus(jobId, jobIdParam, {
        ...currentJob.toObject(),
        jobId: currentJob.jobId,
      });
    } else {
      this.logger.warn(
        `[Job ${jobId}] Failed to mark job ${jobIdParam} as completed. Current status: ${currentJob?.status}`,
      );
    }
  }

  private emitJobStatus(jobId: string, jobIdParam: string, updateResult: JobUpdateResult): void {
    if (!this.webSocketService) {
      this.logger.warn(`[Job ${jobId}] WebSocketService not available, cannot emit status`);
      return;
    }

    const status = updateResult.status || 'processing';
    this.logger.log(
      `[Job ${jobId}] Emitting job status: ${status} for job ${jobIdParam} (${updateResult.completedUrls}/${updateResult.totalUrls} completed, ${updateResult.failedUrls} failed)`,
    );

    this.webSocketService.emitJobStatus(jobIdParam, {
      jobId: updateResult.jobId,
      status,
      total: updateResult.totalUrls,
      completed: updateResult.completedUrls,
      failed: updateResult.failedUrls,
      results: updateResult.results,
    });
  }

  private async handleScrapeError(
    job: Job<ScrapeUrlJob>,
    url: string,
    jobId: string,
    error: unknown,
    startTime: number,
  ): Promise<void> {
    const duration = Date.now() - startTime;
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    const isTimeout = errorMessage.includes('timeout') || errorMessage.includes('Timeout');
    const maxAttempts = job.opts?.attempts || 3;
    const currentAttempt = job.attemptsMade + 1;

    this.logger.error(`[Job ${job.id}] Error scraping ${url} after ${duration}ms: ${errorMessage}`);

    if (currentAttempt < maxAttempts) {
      this.logger.warn(`[Job ${job.id}] Will retry (attempt ${currentAttempt}/${maxAttempts})`);
      throw error;
    }

    this.logger.error(
      `[Job ${job.id}] Max attempts reached (${currentAttempt}/${maxAttempts}), marking as failed`,
    );

    const existingJob = await this.scrapeJobModel.findOne({ jobId }).exec();
    if (!existingJob) {
      this.logger.warn(`[Job ${job.id}] Job ${jobId} not found, throwing error`);
      throw error;
    }

    const totalUrls = existingJob.totalUrls;

    if (totalUrls === 1) {
      this.logger.error(
        `[Job ${job.id}] Only 1 URL in job and max attempts reached, throwing error to fail the entire job: ${errorMessage}`,
      );
      await this.scrapeJobModel.findOneAndUpdate(
        { jobId },
        { $set: { status: 'failed' } },
        { new: true },
      );
      this.webSocketService?.emitJobStatus(jobId, {
        jobId,
        status: 'failed',
        total: totalUrls,
        completed: existingJob.completedUrls,
        failed: existingJob.failedUrls + 1,
        results: [
          ...existingJob.results,
          { url, status: 'failed', images: 0, videos: 0, error: errorMessage },
        ],
      });
      throw error;
    }

    this.logger.log(
      `[Job ${job.id}] Multiple URLs in job (${totalUrls}), marking this URL as failed and continuing`,
    );

    const updateResult = await this.markUrlFailed(jobId, url, errorMessage, duration, isTimeout);

    if (updateResult) {
      await this.handleJobProgress(String(job.id), jobId, updateResult);
    } else {
      this.logger.error(
        `[Job ${job.id}] Failed to update job ${jobId} after error - updateResult is null`,
      );
    }
  }

  private async scrapeWithCheerio(url: string, jobId: string): Promise<CreateMediaDto[]> {
    try {
      const userAgent =
        process.env.USER_AGENT ||
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

      const response = await axios.get(url, {
        timeout: 30000,
        headers: {
          'User-Agent': userAgent,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        },
      });

      const $ = cheerio.load(response.data);
      const mediaItems: CreateMediaDto[] = [];

      $('img').each((_, element) => {
        const imgSrc =
          $(element).attr('src') ||
          $(element).attr('data-src') ||
          $(element).attr('data-lazy-src') ||
          $(element).attr('data-original') ||
          $(element).attr('data-url');

        const alt = $(element).attr('alt') || '';
        const title = $(element).attr('title') || '';

        if (imgSrc) {
          const absoluteUrl = this.resolveUrl(url, imgSrc);

          if (this.isFavicon(absoluteUrl)) {
            return;
          }

          if (this.isImageUrl(absoluteUrl)) {
            mediaItems.push({
              url: absoluteUrl,
              type: 'image',
              sourceUrl: url,
              jobId,
              metadata: {
                alt,
                title,
              },
            });
          }
        }
      });

      $('video').each((_, element) => {
        const videoSrc =
          $(element).attr('src') || $(element).attr('data-src') || $(element).attr('data-url');
        const poster = $(element).attr('poster') || '';

        if (videoSrc) {
          const absoluteUrl = this.resolveUrl(url, videoSrc);
          mediaItems.push({
            url: absoluteUrl,
            type: 'video',
            sourceUrl: url,
            jobId,
            metadata: {
              poster,
            },
          });
        }
      });

      $('video source').each((_, element) => {
        const videoSrc = $(element).attr('src') || $(element).attr('data-src');
        if (videoSrc) {
          const absoluteUrl = this.resolveUrl(url, videoSrc);
          mediaItems.push({
            url: absoluteUrl,
            type: 'video',
            sourceUrl: url,
            jobId,
            metadata: {},
          });
        }
      });

      return mediaItems;
    } catch (_error) {
      this.logger.warn(`Cheerio scraping failed for ${url}, will try Puppeteer`);
      return [];
    }
  }

  private async scrapeWithPuppeteer(url: string, jobId: string): Promise<CreateMediaDto[]> {
    let browser: Browser | undefined;
    try {
      const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH || undefined;
      browser = await puppeteer.launch({
        headless: true,
        executablePath,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-blink-features=AutomationControlled',
          '--disable-features=IsolateOrigins,site-per-process',
          '--window-size=1920,1080',
          '--disable-gpu',
          '--disable-software-rasterizer',
          '--disable-extensions',
          '--disable-background-networking',
          '--disable-background-timer-throttling',
          '--disable-renderer-backgrounding',
          '--disable-backgrounding-occluded-windows',
          '--disable-ipc-flooding-protection',
          '--memory-pressure-off',
          '--max_old_space_size=256',
        ],
      });

      const page = await browser.newPage();
      const userAgent =
        process.env.USER_AGENT ||
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

      await page.setUserAgent(userAgent);
      await page.setExtraHTTPHeaders({
        'Accept-Language': 'en-US,en;q=0.9',
        Accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8',
        'Accept-Encoding': 'gzip, deflate, br',
        Connection: 'keep-alive',
        'Upgrade-Insecure-Requests': '1',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'none',
        'Cache-Control': 'max-age=0',
      });

      await page.evaluateOnNewDocument(() => {
        Object.defineProperty(navigator, 'webdriver', {
          get: () => false,
        });
      });

      await page.evaluateOnNewDocument(() => {
        (window as any).chrome = {
          runtime: {},
        };
      });

      await page.evaluateOnNewDocument(() => {
        const originalQuery = window.navigator.permissions.query.bind(window.navigator.permissions);
        (window.navigator.permissions as any).query = (parameters: PermissionDescriptor) =>
          parameters.name === 'notifications'
            ? Promise.resolve({ state: Notification.permission } as PermissionStatus)
            : originalQuery(parameters);
      });

      await page.setViewport({ width: 1920, height: 1080 });

      this.logger.log(`Navigating to ${url} with Puppeteer`);

      try {
        await page.goto(url, {
          waitUntil: 'domcontentloaded',
          timeout: 30000,
        });
      } catch (_error) {
        this.logger.warn(`Navigation timeout for ${url}, trying load`);
        try {
          await page.goto(url, {
            waitUntil: 'load',
            timeout: 30000,
          });
        } catch {
          this.logger.warn(`Failed to load ${url}, continuing anyway`);
        }
      }

      await new Promise((resolve) => setTimeout(resolve, 2000));

      try {
        const cookieSelectors = [
          'button[id*="accept"]',
          'button[id*="cookie"]',
          'button[class*="accept"]',
          'button[class*="cookie"]',
          '[data-testid*="accept"]',
          '[aria-label*="Accept"]',
          '[aria-label*="accept"]',
        ];

        for (const selector of cookieSelectors) {
          try {
            const button = await page.$(selector);
            if (button) {
              await button.click();
              this.logger.log(`Clicked cookie consent button: ${selector}`);
              await new Promise((resolve) => setTimeout(resolve, 1000));
              break;
            }
          } catch {
            this.logger.warn(`Failed to click cookie consent button: ${selector}`);
          }
        }
      } catch {
        this.logger.warn(`No cookie consent found on ${url}`);
      }

      try {
        await page.waitForSelector(
          'img[src], img[data-src], img[data-lazy-src], picture img, figure img',
          {
            timeout: 5000,
          },
        );
        this.logger.log(`Found images on ${url}`);
      } catch {
        this.logger.warn(`No images found immediately on ${url}, continuing anyway`);
      }

      await new Promise((resolve) => setTimeout(resolve, 1000));

      const scrollSteps = 3;
      for (let i = 0; i < scrollSteps; i++) {
        await page.evaluate(() => {
          window.scrollBy(0, window.innerHeight);
        });
        await new Promise((resolve) => setTimeout(resolve, 500));
      }

      await page.evaluate(() => {
        window.scrollTo(0, document.body.scrollHeight);
      });
      await new Promise((resolve) => setTimeout(resolve, 1000));

      await page.evaluate(() => {
        window.scrollTo(0, document.body.scrollHeight / 2);
      });
      await new Promise((resolve) => setTimeout(resolve, 500));

      const rawMediaItems = await page.evaluate(
        (baseUrl: string, _jobId: string) => {
          const items: Array<{
            url: string;
            type: 'image' | 'video';
            metadata: Record<string, unknown>;
          }> = [];
          const seenUrls = new Set<string>();

          const isFavicon = (url: string): boolean => {
            const lowerUrl = url.toLowerCase();
            return (
              lowerUrl.includes('favicon') ||
              lowerUrl.includes('/icon') ||
              lowerUrl.includes('apple-touch-icon') ||
              lowerUrl.includes('android-chrome') ||
              lowerUrl.endsWith('.ico')
            );
          };

          const isLargeEnough = (img: HTMLImageElement): boolean => {
            return img.naturalWidth >= 100 && img.naturalHeight >= 100;
          };

          document.querySelectorAll('picture source').forEach((source) => {
            const srcset = source.getAttribute('srcset');
            if (srcset) {
              const urls = srcset.split(',').map((s) => s.trim().split(' ')[0]);
              urls.forEach((imgSrc) => {
                if (imgSrc) {
                  try {
                    const absoluteUrl = new URL(imgSrc, baseUrl).href;
                    if (!seenUrls.has(absoluteUrl) && !isFavicon(absoluteUrl)) {
                      seenUrls.add(absoluteUrl);
                      items.push({
                        url: absoluteUrl,
                        type: 'image',
                        metadata: {},
                      });
                    }
                  } catch {}
                }
              });
            }
          });

          document.querySelectorAll('img').forEach((img) => {
            const imgElement = img as HTMLImageElement;
            const imgSrc =
              img.getAttribute('src') ||
              img.getAttribute('data-src') ||
              img.getAttribute('data-lazy-src') ||
              img.getAttribute('data-original') ||
              img.getAttribute('data-url') ||
              img.getAttribute('data-srcset')?.split(',')[0]?.trim().split(' ')[0] ||
              imgElement.currentSrc ||
              imgElement.src;

            if (imgSrc) {
              try {
                const absoluteUrl = new URL(imgSrc, baseUrl).href;

                if (seenUrls.has(absoluteUrl)) return;

                if (isFavicon(absoluteUrl)) return;
                if (!isLargeEnough(img as HTMLImageElement)) return;

                seenUrls.add(absoluteUrl);
                items.push({
                  url: absoluteUrl,
                  type: 'image',
                  metadata: {
                    alt: img.getAttribute('alt') || '',
                    title: img.getAttribute('title') || '',
                    width: (img as HTMLImageElement).naturalWidth,
                    height: (img as HTMLImageElement).naturalHeight,
                  },
                });
              } catch {}
            }
          });

          document.querySelectorAll('*').forEach((el) => {
            const style = window.getComputedStyle(el);
            const bgImage = style.backgroundImage;
            if (bgImage && bgImage !== 'none') {
              const match = bgImage.match(/url\(['"]?([^'"]+)['"]?\)/);
              if (match?.[1]) {
                try {
                  const absoluteUrl = new URL(match[1], baseUrl).href;
                  if (!seenUrls.has(absoluteUrl) && !isFavicon(absoluteUrl)) {
                    seenUrls.add(absoluteUrl);
                    items.push({
                      url: absoluteUrl,
                      type: 'image',
                      metadata: {},
                    });
                  }
                } catch {}
              }
            }
          });

          document.querySelectorAll('video').forEach((video) => {
            const videoSrc =
              video.getAttribute('src') ||
              video.getAttribute('data-src') ||
              video.getAttribute('data-url') ||
              (video as HTMLVideoElement).currentSrc;

            if (videoSrc) {
              try {
                const absoluteUrl = new URL(videoSrc, baseUrl).href;
                items.push({
                  url: absoluteUrl,
                  type: 'video',
                  metadata: {
                    poster: video.getAttribute('poster') || '',
                  },
                });
              } catch {}
            }
          });

          document.querySelectorAll('video source').forEach((source) => {
            const videoSrc = source.getAttribute('src') || source.getAttribute('data-src');
            if (videoSrc) {
              try {
                const absoluteUrl = new URL(videoSrc, baseUrl).href;
                items.push({
                  url: absoluteUrl,
                  type: 'video',
                  metadata: {},
                });
              } catch {}
            }
          });

          return items;
        },
        url,
        jobId,
      );

      await browser.close();

      const filteredItems = rawMediaItems.filter((item) => {
        if (item.type !== 'image') return true;
        const lowerUrl = item.url.toLowerCase();
        if (
          lowerUrl.includes('favicon') ||
          lowerUrl.includes('/icon') ||
          lowerUrl.includes('apple-touch-icon') ||
          lowerUrl.includes('android-chrome') ||
          lowerUrl.endsWith('.ico')
        ) {
          return false;
        }
        const width = (item.metadata.width as number) || 0;
        const height = (item.metadata.height as number) || 0;
        if (width > 0 && height > 0 && (width < 100 || height < 100)) {
          return false;
        }
        return true;
      });

      const mediaItems: CreateMediaDto[] = filteredItems.map((item) => ({
        url: item.url,
        type: item.type,
        sourceUrl: url,
        jobId,
        metadata: item.metadata,
      }));

      return mediaItems;
    } catch (error) {
      if (browser) {
        await browser.close();
      }
      throw error;
    }
  }

  private normalizeUrl(url: string): string {
    try {
      const urlObj = new URL(url);
      urlObj.hash = '';
      urlObj.search = '';
      let normalized = urlObj.toString();
      if (normalized.endsWith('/')) {
        normalized = normalized.slice(0, -1);
      }
      return normalized.toLowerCase();
    } catch {
      return url.toLowerCase().trim();
    }
  }

  private deduplicateMediaItems(mediaItems: CreateMediaDto[]): CreateMediaDto[] {
    const seenUrls = new Set<string>();
    const uniqueItems: CreateMediaDto[] = [];

    for (const item of mediaItems) {
      const normalizedUrl = this.normalizeUrl(item.url);
      if (!seenUrls.has(normalizedUrl)) {
        seenUrls.add(normalizedUrl);
        uniqueItems.push(item);
      }
    }

    return uniqueItems;
  }

  private resolveUrl(baseUrl: string, relativeUrl: string): string {
    try {
      return new URL(relativeUrl, baseUrl).href;
    } catch {
      return relativeUrl;
    }
  }

  private isImageUrl(url: string): boolean {
    const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.bmp'] as const;
    const lowerUrl = url.toLowerCase();
    return imageExtensions.some((ext) => lowerUrl.includes(ext));
  }

  private isFavicon(url: string): boolean {
    const lowerUrl = url.toLowerCase();
    return (
      lowerUrl.includes('favicon') ||
      lowerUrl.includes('/icon') ||
      lowerUrl.includes('apple-touch-icon') ||
      lowerUrl.includes('android-chrome') ||
      lowerUrl.endsWith('.ico') ||
      (lowerUrl.includes('logo') && lowerUrl.includes('small'))
    );
  }
}
