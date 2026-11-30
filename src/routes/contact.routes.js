import { Router } from 'express';
import * as contactController from '../controllers/contact.controller.js';
import { validate } from '../middlewares/validate.js';
import {
  createContactSchema,
  listContactsQuerySchema,
  objectIdParamSchema,
  updateContactSchema
} from '../validators/contact.validator.js';

const router = Router();

// Aggregation endpoints (must be registered before /:id)
router.get('/stats/by-category', contactController.getStatsByCategory);
router.get('/stats/tags', contactController.getTopTags);
router.get('/stats/summary', contactController.getSummaryStats);

// Full CRUD endpoints
router.get(
  '/',
  validate({ query: listContactsQuerySchema }),
  contactController.listContacts
);
router.get(
  '/:id',
  validate({ params: objectIdParamSchema }),
  contactController.getContactById
);
router.post(
  '/',
  validate({ body: createContactSchema }),
  contactController.createContact
);
router.put(
  '/:id',
  validate({ params: objectIdParamSchema, body: createContactSchema }),
  contactController.replaceContact
);
router.patch(
  '/:id',
  validate({ params: objectIdParamSchema, body: updateContactSchema }),
  contactController.patchContact
);
router.patch(
  '/:id/favorite',
  validate({ params: objectIdParamSchema }),
  contactController.toggleFavorite
);
router.delete(
  '/:id',
  validate({ params: objectIdParamSchema }),
  contactController.deleteContact
);

export default router;
