import { IsEnum, IsNotEmpty, IsObject, IsOptional, IsString } from 'class-validator';

export class CreateMediaDto {
  @IsNotEmpty()
  @IsString()
  url!: string;

  @IsNotEmpty()
  @IsEnum(['image', 'video'])
  type!: 'image' | 'video';

  @IsNotEmpty()
  @IsString()
  sourceUrl!: string;

  @IsOptional()
  @IsString()
  jobId?: string;

  @IsOptional()
  @IsObject()
  metadata!: Record<string, unknown>;
}
