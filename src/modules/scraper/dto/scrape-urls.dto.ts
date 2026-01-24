import { ArrayMinSize, IsArray, IsString, IsUrl } from 'class-validator';

export class ScrapeUrlsDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsUrl({}, { each: true })
  @IsString({ each: true })
  urls!: string[];
}
