import { createClient } from 'redis';
import { env } from './env.js';

let redisClient = null;
let lastRedisError = null;

/**
 * Initializes and connects the Redis client.
 * Fails gracefully so the API continues serving from MongoDB if Redis is unavailable.
 */
export async function connectRedis(url = env.redisUrl) {
  if (redisClient?.isOpen) {
    return redisClient;
  }

  const client = createClient({
    url,
    socket: {
      reconnectStrategy: (retries) => {
        if (retries > 5) {
          return false;
        }
        return Math.min(retries * 200, 1500);
      }
    }
  });

  client.on('error', (err) => {
    lastRedisError = err.message;
  });

  client.on('ready', () => {
    lastRedisError = null;
  });

  redisClient = client;

  try {
    await client.connect();
  } catch (err) {
    lastRedisError = err.message;
    console.warn(`[Redis] No disponible al iniciar (${err.message}). La API funcionará sin caché.`);
  }

  return redisClient;
}

/**
 * Allows injecting a custom/mock Redis client (useful in automated tests).
 */
export function setRedisClient(client) {
  redisClient = client;
  lastRedisError = null;
}

export function getRedisClient() {
  return redisClient;
}

export async function disconnectRedis() {
  if (redisClient?.isOpen) {
    await redisClient.quit();
  }
  redisClient = null;
}

export function getRedisStatus() {
  if (!redisClient) {
    return { status: 'not_initialized', ready: false };
  }
  return {
    status: redisClient.isReady ? 'connected' : 'disconnected',
    ready: Boolean(redisClient.isReady),
    lastError: lastRedisError
  };
}
