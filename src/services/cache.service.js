import { env } from '../config/env.js';
import { getRedisClient } from '../config/redis.js';

const metrics = {
  hits: 0,
  misses: 0,
  sets: 0,
  invalidations: 0,
  errors: 0
};

function isCacheAvailable() {
  const client = getRedisClient();
  return Boolean(client && client.isReady);
}

/**
 * Retrieves and deserializes a cached JSON payload by key.
 * Returns null on cache miss or when Redis is unavailable.
 */
export async function getFromCache(key) {
  if (!isCacheAvailable()) {
    return null;
  }

  try {
    const client = getRedisClient();
    const raw = await client.get(key);
    if (!raw) {
      metrics.misses += 1;
      return null;
    }
    metrics.hits += 1;
    return JSON.parse(raw);
  } catch (err) {
    metrics.errors += 1;
    console.warn(`[Cache] Error al leer clave "${key}": ${err.message}`);
    return null;
  }
}

/**
 * Stores a JSON-serializable payload in Redis with an expiration TTL.
 */
export async function setInCache(key, value, ttlSeconds = env.cacheTtlSeconds) {
  if (!isCacheAvailable()) {
    return false;
  }

  try {
    const client = getRedisClient();
    await client.set(key, JSON.stringify(value), { EX: ttlSeconds });
    metrics.sets += 1;
    return true;
  } catch (err) {
    metrics.errors += 1;
    console.warn(`[Cache] Error al escribir clave "${key}": ${err.message}`);
    return false;
  }
}

/**
 * Deletes one or more exact cache keys.
 */
export async function deleteKeys(...keys) {
  if (!isCacheAvailable() || keys.length === 0) {
    return 0;
  }

  try {
    const client = getRedisClient();
    const deleted = await client.del(keys);
    metrics.invalidations += deleted;
    return deleted;
  } catch (err) {
    metrics.errors += 1;
    console.warn(`[Cache] Error al eliminar claves: ${err.message}`);
    return 0;
  }
}

/**
 * Invalidates all keys matching a glob pattern using non-blocking SCAN.
 */
export async function invalidateByPattern(pattern) {
  if (!isCacheAvailable()) {
    return 0;
  }

  try {
    const client = getRedisClient();
    const keysToDelete = [];

    for await (const key of client.scanIterator({ MATCH: pattern, COUNT: 100 })) {
      keysToDelete.push(key);
    }

    if (keysToDelete.length === 0) {
      return 0;
    }

    const deleted = await client.del(keysToDelete);
    metrics.invalidations += deleted;
    return deleted;
  } catch (err) {
    metrics.errors += 1;
    console.warn(`[Cache] Error invalidando patrón "${pattern}": ${err.message}`);
    return 0;
  }
}

/**
 * Invalidates cached contact lists, stats, and optionally a specific contact detail.
 */
export async function invalidateContactCaches(contactId = null) {
  const tasks = [
    invalidateByPattern('contacts:list:*'),
    invalidateByPattern('contacts:stats:*')
  ];

  if (contactId) {
    tasks.push(deleteKeys(`contacts:detail:${contactId}`));
  }

  await Promise.all(tasks);
}

export function getCacheMetrics() {
  const totalLookups = metrics.hits + metrics.misses;
  const hitRate = totalLookups > 0 ? Number(((metrics.hits / totalLookups) * 100).toFixed(2)) : 0;
  return {
    ...metrics,
    hitRatePercent: hitRate
  };
}

export function resetCacheMetrics() {
  metrics.hits = 0;
  metrics.misses = 0;
  metrics.sets = 0;
  metrics.invalidations = 0;
  metrics.errors = 0;
}
