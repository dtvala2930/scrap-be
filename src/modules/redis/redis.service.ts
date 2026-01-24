import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable, type LoggerService } from '@nestjs/common';
import { Cache } from 'cache-manager';
import { Redis } from 'ioredis';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { ConfigurationService } from '../configuration/configuration.service';

@Injectable()
export class RedisService {
  private readonly redisClient: Redis;

  constructor(
    private readonly configurationService: ConfigurationService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
    @Inject(WINSTON_MODULE_NEST_PROVIDER)
    private readonly logger: LoggerService,
  ) {
    const config = this.configurationService.getRedisConfig();
    this.redisClient = new Redis({
      host: config.host,
      port: config.port ? Number.parseInt(config.port, 10) : undefined,
      password: config.password,
    });
  }

  async set(key: string, value: string, expire?: number) {
    if (expire) {
      return await this.redisClient.set(key, value, 'EX', expire);
    }
    return await this.redisClient.set(key, value);
  }

  async hset(key: string, value: (string | number)[], second?: number) {
    await this.redisClient.hset(key, ...value);
    if (second) {
      await this.redisClient.pexpire(key, second * 1000);
    }
  }

  async hgetall(key: string) {
    return await this.redisClient.hgetall(key);
  }

  async get(key: string) {
    return await this.redisClient.get(key);
  }

  async del(key: string) {
    return await this.redisClient.del(key);
  }

  async ttl(key: string) {
    return await this.redisClient.ttl(key);
  }

  async removeTll(key: string) {
    await this.redisClient.persist(key);
  }

  async clearCacheByKey(key: string | string[]) {
    if (Array.isArray(key)) {
      await Promise.all(key.map((k) => this.cacheManager.del(k)));
    } else {
      await this.cacheManager.del(key);
    }
    this.logger.log(
      `Call RedisService:clearCacheByKey() to clear cache by key ${JSON.stringify(key)}`,
    );
  }

  async incr(key: string) {
    return await this.redisClient.incr(key);
  }

  async decr(key: string) {
    return await this.redisClient.decr(key);
  }

  async decrby(key: string, decrement: number) {
    return await this.redisClient.decrby(key, decrement);
  }

  async exists(key: string) {
    return await this.redisClient.exists(key);
  }

  async setnx(key: string, value: string) {
    return await this.redisClient.setnx(key, value);
  }

  async expire(key: string, time: number) {
    return await this.redisClient.expire(key, time);
  }

  async deleteKeysByPrefix(prefix: string): Promise<void> {
    const keys = await this.redisClient.keys(`${prefix}*`);
    if (keys.length > 0) {
      await this.redisClient.del(...keys);
    }
  }

  async exist(key: string): Promise<boolean> {
    return (await this.redisClient.exists([key])) > 0;
  }

  async setExpireAt(key: string, expireTime: number) {
    return await this.redisClient.expireat(key, expireTime);
  }

  async handleClearCacheByPrefix(pattern: string) {
    try {
      const stream = this.redisClient.scanStream({
        match: `${pattern}*`,
        count: 20,
      });
      return await new Promise((res, _rej) => {
        stream.on('data', (keys: string[]) => {
          if (keys.length) {
            for (const i of keys) {
              this.del(i).catch();
            }
          }
        });

        stream.on('end', () => {
          this.logger.log(
            `Call RedisService:clearCacheByPrefix() to clear cache by prefix ${pattern}`,
          );
          res('Ok');
        });
      });
    } catch (error) {
      this.logger.warn(
        `Call RedisService:clearCacheByPrefix() to clear cache by prefix ${pattern}`,
        error,
      );
    }
  }

  async setJson(key: string, value: unknown, expireSeconds?: number) {
    const jsonValue = JSON.stringify(value);
    if (expireSeconds) {
      return await this.redisClient.set(key, jsonValue, 'EX', expireSeconds);
    }
    return await this.redisClient.set(key, jsonValue);
  }

  async getJson<T>(key: string): Promise<T | null> {
    const value = await this.redisClient.get(key);
    if (!value) {
      return null;
    }
    try {
      return JSON.parse(value) as T;
    } catch {
      this.logger.warn(`Failed to parse JSON for key: ${key}`);
      return null;
    }
  }
}
