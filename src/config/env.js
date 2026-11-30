import 'dotenv/config';

/**
 * Centralized application configuration loaded from environment variables.
 */
export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number.parseInt(process.env.PORT || '3000', 10),
  mongodbUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/contact_book',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  cacheTtlSeconds: Number.parseInt(process.env.CACHE_TTL_SECONDS || '60', 10)
};
