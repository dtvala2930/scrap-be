import { DynamicModule, Module } from '@nestjs/common';
import { DatabaseConfig, DatabaseType, getDatabaseConfig } from './database.config';
import { MongodbProvider } from './providers/mongodb.provider';

@Module({})
export class DatabaseModule {
  static forRoot(config?: DatabaseConfig): DynamicModule {
    const dbConfig = config || getDatabaseConfig();

    let databaseModule: DynamicModule;

    switch (dbConfig.type) {
      case DatabaseType.MONGODB:
        databaseModule = MongodbProvider.forRoot(dbConfig);
        break;

      default:
        throw new Error(
          `Unsupported database type: ${dbConfig.type}. Supported types: mongodb, postgresql, mysql, sqlite`,
        );
    }

    return {
      module: DatabaseModule,
      imports: databaseModule.imports,
      exports: databaseModule.exports,
    };
  }
}
