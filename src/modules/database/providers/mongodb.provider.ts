import { DynamicModule } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import type { DatabaseConfig } from '../database.config';

export class MongodbProvider {
  static forRoot(config: DatabaseConfig): DynamicModule {
    const uri = config.uri || 'mongodb://localhost:27017/scrape';
    return {
      module: MongodbProvider,
      imports: [
        MongooseModule.forRoot(uri, {
          retryWrites: true,
          w: 'majority',
          maxPoolSize: Number.parseInt(process.env.MONGODB_MAX_POOL_SIZE || '10', 10),
          minPoolSize: Number.parseInt(process.env.MONGODB_MIN_POOL_SIZE || '2', 10),
          serverSelectionTimeoutMS: 5000,
          socketTimeoutMS: 45000,
          maxIdleTimeMS: 30000,
          ...config.options,
        }),
      ],
      exports: [MongooseModule],
    };
  }
}
