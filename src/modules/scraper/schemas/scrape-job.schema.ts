import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type ScrapeJobDocument = ScrapeJob & Document;

@Schema({ timestamps: true, collection: 'scrape_jobs' })
export class ScrapeJob {
  @Prop({ required: true, unique: true, index: true })
  jobId!: string;

  @Prop({ required: true, enum: ['queued', 'processing', 'completed', 'failed'] })
  status!: string;

  @Prop({ required: true })
  totalUrls!: number;

  @Prop({ default: 0 })
  completedUrls!: number;

  @Prop({ default: 0 })
  failedUrls!: number;

  @Prop({ type: Array, default: [] })
  results!: Array<{
    url: string;
    status: 'success' | 'failed';
    images: number;
    videos: number;
    error?: string;
  }>;
}

export const ScrapeJobSchema = SchemaFactory.createForClass(ScrapeJob);

ScrapeJobSchema.index({ jobId: 1 });
ScrapeJobSchema.index({ status: 1 });
ScrapeJobSchema.index({ createdAt: -1 });
