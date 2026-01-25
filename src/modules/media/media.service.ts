import { Inject, Injectable, LoggerService } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { CreateMediaDto } from './dto/create-media.dto';
import { GetMediaQueryDto } from './dto/get-media-query.dto';
import { Media, MediaDocument } from './schemas/media.schema';

@Injectable()
export class MediaService {
  constructor(
    @InjectModel(Media.name) private mediaModel: Model<MediaDocument>,
    @Inject(WINSTON_MODULE_NEST_PROVIDER)
    private readonly logger: LoggerService,
  ) {}

  async create(data: CreateMediaDto): Promise<Media> {
    const media = new this.mediaModel(data);
    return media.save();
  }

  async findAll(query: GetMediaQueryDto) {
    const { cursor, limit = 20, type, search, jobId, sourceUrl, fromDate, toDate } = query;
    const queryFilter: Record<string, unknown> = {};

    if (type) {
      queryFilter.type = type;
    }

    if (jobId) {
      queryFilter.jobId = jobId;
    }

    if (sourceUrl) {
      queryFilter.sourceUrl = sourceUrl;
    }

    if (search) {
      queryFilter.$or = [
        { url: { $regex: search, $options: 'i' } },
        { sourceUrl: { $regex: search, $options: 'i' } },
        { 'metadata.title': { $regex: search, $options: 'i' } },
      ];
    }

    if (fromDate || toDate) {
      const dateFilter: Record<string, Date> = {};
      if (fromDate) {
        dateFilter.$gte = new Date(fromDate);
      }
      if (toDate) {
        const toDateEnd = new Date(toDate);
        toDateEnd.setHours(23, 59, 59, 999);
        dateFilter.$lte = toDateEnd;
      }
      queryFilter.createdAt = dateFilter;
    }

    if (cursor) {
      try {
        const cursorObjectId = new Types.ObjectId(cursor);
        queryFilter._id = { $lt: cursorObjectId };
      } catch {
        this.logger.warn(`Invalid cursor: ${cursor}`);
      }
    }

    const data = await this.mediaModel
      .find(queryFilter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .exec();

    const hasNextPage = data.length > limit;
    const items = hasNextPage ? data.slice(0, limit) : data;
    const nextCursor =
      hasNextPage && items.length > 0 ? items[items.length - 1]._id.toString() : null;

    return {
      data: items,
      pagination: {
        limit,
        hasNextPage,
        nextCursor,
      },
    };
  }

  async findById(id: string): Promise<Media | null> {
    return this.mediaModel.findById(id).exec();
  }

  async bulkCreate(mediaArray: CreateMediaDto[]): Promise<Media[]> {
    return this.mediaModel.insertMany(mediaArray);
  }

  async findExistingByJobIdAndUrls(jobId: string, urls: string[]): Promise<Set<string>> {
    const existingMedia = await this.mediaModel
      .find({
        jobId,
        url: { $in: urls },
      })
      .select('url')
      .exec();

    return new Set(existingMedia.map((media) => media.url));
  }

  async deleteById(id: string): Promise<boolean> {
    const result = await this.mediaModel.deleteOne({ _id: id }).exec();
    return result.deletedCount > 0;
  }

  async findByJobId(jobId: string, query: GetMediaQueryDto) {
    const { cursor, limit = 20, type, search, fromDate, toDate } = query;
    const queryFilter: Record<string, unknown> = { jobId };

    if (type) {
      queryFilter.type = type;
    }

    if (search) {
      queryFilter.$or = [
        { url: { $regex: search, $options: 'i' } },
        { sourceUrl: { $regex: search, $options: 'i' } },
        { 'metadata.title': { $regex: search, $options: 'i' } },
      ];
    }

    if (fromDate || toDate) {
      const dateFilter: Record<string, Date> = {};
      if (fromDate) {
        dateFilter.$gte = new Date(fromDate);
      }
      if (toDate) {
        const toDateEnd = new Date(toDate);
        toDateEnd.setHours(23, 59, 59, 999);
        dateFilter.$lte = toDateEnd;
      }
      queryFilter.createdAt = dateFilter;
    }

    if (cursor) {
      try {
        const cursorObjectId = new Types.ObjectId(cursor);
        queryFilter._id = { $lt: cursorObjectId };
      } catch {
        this.logger.warn(`Invalid cursor: ${cursor}`);
      }
    }

    const data = await this.mediaModel
      .find(queryFilter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .exec();

    const hasNextPage = data.length > limit;
    const items = hasNextPage ? data.slice(0, limit) : data;
    const nextCursor =
      hasNextPage && items.length > 0 ? items[items.length - 1]._id.toString() : null;

    return {
      data: items,
      pagination: {
        limit,
        hasNextPage,
        nextCursor,
      },
    };
  }
}
