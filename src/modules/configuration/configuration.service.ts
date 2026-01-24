import { Injectable } from '@nestjs/common';

@Injectable()
export class ConfigurationService {
  getRedisConfig() {
    return {
      host: process.env.REDIS_HOST || 'localhost',
      port: process.env.REDIS_PORT || '6379',
      password: process.env.REDIS_PASSWORD,
    };
  }

  async getJWTConfig() {
    return {
      secret: process.env.ENCRYPTION_SECRET_KEY,
      expiresIn: process.env.JWT_EXPIRES_IN,
    };
  }

  async getEncryptionSecretKey() {
    return process.env.ENCRYPTION_SECRET_KEY;
  }

  async getJWTRefreshTokenConfig() {
    return {
      secret: process.env.REFRESH_TOKEN_SECRET_KEY_ENCRYPTED,
      expiresIn: process.env.REFRESH_TOKEN_EXPIRES_IN,
    };
  }

  async getApiKey() {
    return process.env.API_KEY_ENCRYPTED;
  }

  async getAdminCreateApiKey() {
    return process.env.ADMIN_CREATE_API_KEY_ENCRYPTED;
  }

  getSmtpConfig() {
    return {
      user: process.env.MAIL_USER,
      password: process.env.MAIL_PASSWORD,
      host: process.env.MAIL_HOST,
      from: process.env.MAIL_FROM,
    };
  }

  async getAdminJWTConfig() {
    return {
      secret: process.env.JWT_ADMIN_SECRET_KEY_ENCRYPTED || '',
      expiresIn: process.env.JWT_ADMIN_EXPIRES_IN || '',
    };
  }

  async getAdminJWTRefreshTokenConfig() {
    return {
      secret: process.env.REFRESH_TOKEN_ADMIN_SECRET_KEY_ENCRYPTED || '',
      expireIn: process.env.REFRESH_TOKEN_ADMIN_EXPIRES_IN || '',
    };
  }

  getCloudinaryConfig() {
    return {
      cloudName: process.env.CLOUDINARY_CLOUD_NAME,
      apiKey: process.env.CLOUDINARY_API_KEY,
      apiSecret: process.env.CLOUDINARY_API_SECRET,
    };
  }
}
