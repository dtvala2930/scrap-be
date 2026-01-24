export enum DatabaseType {
  MONGODB = 'mongodb',
}

export interface DatabaseConfig {
  type: DatabaseType;
  uri?: string;
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  database?: string;
  options?: Record<string, unknown>;
}

export const getDatabaseConfig = (): DatabaseConfig => {
  const dbType = (process.env.DB_TYPE || 'mongodb').toLowerCase();
  const mongoUri = process.env.MONGODB_URI;

  if (dbType === DatabaseType.MONGODB) {
    return {
      type: DatabaseType.MONGODB,
      uri: mongoUri || 'mongodb://localhost:27017/scrape',
    };
  }

  throw new Error(`Unknown DB_TYPE: ${dbType}`);
};
