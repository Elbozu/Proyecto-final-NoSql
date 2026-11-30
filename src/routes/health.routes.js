import { Router } from 'express';
import {
  flushContactCache,
  getCacheStats,
  getHealth
} from '../controllers/health.controller.js';

const router = Router();

router.get('/health', getHealth);
router.get('/cache/stats', getCacheStats);
router.delete('/cache', flushContactCache);

export default router;
