import { InjectQueue } from '@nestjs/bull';
import { Inject, Injectable, LoggerService } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Queue } from 'bull';
import { Model } from 'mongoose';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { SCRAPE_QUEUE } from '@/shares/constants/queue.constants';
import { generateUUID } from '@/shares/helpers/utils.helper';
import { WebSocketService } from '../websocket/websocket.service';
import { ScrapeJob, ScrapeJobDocument } from './schemas/scrape-job.schema';

@Injectable()
export class ScraperService {
  constructor(
    @InjectModel(ScrapeJob.name)
    private scrapeJobModel: Model<ScrapeJobDocument>,
    @InjectQueue(SCRAPE_QUEUE.name) private scrapeQueue: Queue,
    @Inject(WINSTON_MODULE_NEST_PROVIDER)
    private readonly logger: LoggerService,
    private readonly webSocketService: WebSocketService,
  ) {}

  async createScrapeJob(urls: string[]): Promise<{
    jobId: string;
    status: string;
    totalUrls: number;
    uniqueUrls: number;
    duplicateUrls: number;
  }> {
    this.logger.log(
      `call ${ScraperService.name}.createScrapeJob with params ${JSON.stringify({ urls })}`,
    );
    const jobId = generateUUID();

    const normalizeUrl = (url: string): string => {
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
    };

    const seenUrls = new Set<string>();
    const uniqueUrls: string[] = [];
    const duplicateUrls: string[] = [];

    for (const url of urls) {
      const normalized = normalizeUrl(url);
      if (seenUrls.has(normalized)) {
        duplicateUrls.push(url);
        this.logger.log(`Duplicate URL detected and skipped: ${url}`);
      } else {
        seenUrls.add(normalized);
        uniqueUrls.push(url);
      }
    }

    const uniqueCount = uniqueUrls.length;
    const duplicateCount = duplicateUrls.length;

    if (duplicateCount > 0) {
      this.logger.log(
        `Filtered ${duplicateCount} duplicate URL(s) from ${urls.length} total. Processing ${uniqueCount} unique URL(s).`,
      );
    }

    const scrapeJob = new this.scrapeJobModel({
      jobId,
      status: 'queued',
      totalUrls: uniqueCount,
      completedUrls: 0,
      failedUrls: 0,
      results: [],
    });

    await scrapeJob.save();

    const jobs = uniqueUrls.map((url) =>
      this.scrapeQueue.add(
        SCRAPE_QUEUE.job.scrapeUrl,
        { url, jobId },
        {
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 2000,
          },
          timeout: 120000,
          removeOnComplete: true,
          removeOnFail: false,
          jobId: `${jobId}-${url}`,
        },
      ),
    );

    await Promise.all(jobs);

    this.logger.log(`Emitting initial job status: queued for job ${jobId} (${uniqueCount} URLs)`);
    this.webSocketService.emitJobStatus(jobId, {
      jobId,
      status: 'queued',
      total: uniqueCount,
      completed: 0,
      failed: 0,
      results: [],
    });

    return {
      jobId,
      status: 'queued',
      totalUrls: uniqueCount,
      uniqueUrls: uniqueCount,
      duplicateUrls: duplicateCount,
    };
  }

  async getJobStatus(jobId: string) {
    this.logger.log(
      `call ${ScraperService.name}.getJobStatus with params ${JSON.stringify({ jobId })}`,
    );
    const job = await this.scrapeJobModel.findOne({ jobId }).exec();

    if (!job) {
      this.logger.warn(`job ${jobId} not found`);
      return null;
    }

    const totalProcessed = job.completedUrls + job.failedUrls;
    let status = job.status;

    if (status === 'processing' && totalProcessed >= job.totalUrls) {
      this.logger.log(
        `Job ${jobId} is marked as processing but all URLs are done. Updating to completed.`,
      );
      const updatedJob = await this.scrapeJobModel.findOneAndUpdate(
        { jobId, status: 'processing' },
        { $set: { status: 'completed' } },
        { new: true },
      );

      if (updatedJob) {
        status = 'completed';
        this.logger.log(`Job ${jobId} status updated to completed`);
      }
    }

    return {
      jobId: job.jobId,
      status,
      total: job.totalUrls,
      completed: job.completedUrls,
      failed: job.failedUrls,
      results: job.results,
    };
  }
}
