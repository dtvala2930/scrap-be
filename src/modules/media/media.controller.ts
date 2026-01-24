import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { CreateMediaDto } from './dto/create-media.dto';
import { GetMediaQueryDto } from './dto/get-media-query.dto';
import { MediaService } from './media.service';

@Controller('media')
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Get()
  async findAll(@Query() query: GetMediaQueryDto) {
    return this.mediaService.findAll(query);
  }

  @Get('job/:jobId')
  async findByJobId(@Param('jobId') jobId: string, @Query() query: GetMediaQueryDto) {
    return this.mediaService.findByJobId(jobId, query);
  }

  @Get(':id')
  async findById(@Param('id') id: string) {
    return this.mediaService.findById(id);
  }

  @Post()
  async create(@Body() createMediaDto: CreateMediaDto) {
    return this.mediaService.create(createMediaDto);
  }

  @Delete(':id')
  async delete(@Param('id') id: string) {
    const deleted = await this.mediaService.deleteById(id);
    return { success: deleted, message: deleted ? 'Media deleted' : 'Media not found' };
  }
}
