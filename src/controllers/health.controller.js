import { getDatabaseStatus } from '../config/db.js';
import { getRedisStatus } from '../config/redis.js';
import { getCacheMetrics, invalidateContactCaches } from '../services/cache.service.js';

export function getHealth(_req, res) {
  const dbStatus = getDatabaseStatus();
  const redisStatus = getRedisStatus();
  const isHealthy = dbStatus === 'connected';

  return res.status(isHealthy ? 200 : 503).json({
    success: isHealthy,
    service: 'contact-book-api',
    timestamp: new Date().toISOString(),
    dependencies: {
      mongodb: dbStatus,
      redis: redisStatus.status
    },
    cacheMetrics: getCacheMetrics()
  });
}

export function getCacheStats(_req, res) {
  return res.status(200).json({
    success: true,
    redis: getRedisStatus(),
    metrics: getCacheMetrics()
  });
}

export async function flushContactCache(_req, res, next) {
  try {
    await invalidateContactCaches();
    return res.status(200).json({
      success: true,
      message: 'Caché de contactos invalidada manualmente'
    });
  } catch (err) {
    return next(err);
  }
}
