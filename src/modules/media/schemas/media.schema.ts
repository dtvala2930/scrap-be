import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type MediaDocument = Media & Document;

@Schema({ timestamps: true, collection: 'medias' })
export class Media {
  @Prop({ required: true })
  url!: string;

  @Prop({ required: true, enum: ['image', 'video'] })
  type!: string;

  @Prop({ required: true })
  sourceUrl!: string;

  @Prop({ index: true })
  jobId?: string;

  @Prop({ type: Object, default: {} })
  metadata!: Record<string, unknown>;
}

export const MediaSchema = SchemaFactory.createForClass(Media);

MediaSchema.index({ type: 1 });
MediaSchema.index({ sourceUrl: 1 });
MediaSchema.index({ jobId: 1 });
MediaSchema.index({ createdAt: -1 });
MediaSchema.index({ url: 'text', 'metadata.title': 'text' });
