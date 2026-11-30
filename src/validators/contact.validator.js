import { z } from 'zod';
import { CONTACT_CATEGORIES, PHONE_LABELS } from '../models/contact.model.js';

const phoneSchema = z.object({
  label: z.enum(PHONE_LABELS).default('mobile'),
  number: z
    .string({ required_error: 'El número de teléfono es obligatorio' })
    .trim()
    .min(5, 'El teléfono debe tener al menos 5 caracteres')
    .max(30, 'El teléfono no puede superar 30 caracteres'),
  isPrimary: z.boolean().optional().default(false)
});

const addressSchema = z
  .object({
    street: z.string().trim().max(150).optional(),
    city: z.string().trim().max(80).optional(),
    state: z.string().trim().max(80).optional(),
    country: z.string().trim().max(80).optional(),
    zipCode: z.string().trim().max(20).optional()
  })
  .optional();

export const createContactSchema = z.object({
  firstName: z.string().trim().min(1, 'El nombre es obligatorio').max(60),
  lastName: z.string().trim().min(1, 'El apellido es obligatorio').max(60),
  email: z.string().trim().toLowerCase().email('Correo electrónico inválido').max(120),
  phones: z
    .array(phoneSchema)
    .min(1, 'Debe proporcionar al menos un número de teléfono')
    .max(5, 'Máximo 5 teléfonos por contacto'),
  address: addressSchema,
  category: z.enum(CONTACT_CATEGORIES).optional().default('other'),
  tags: z.array(z.string().trim().min(1).max(30)).max(15).optional().default([]),
  company: z.string().trim().max(100).optional(),
  jobTitle: z.string().trim().max(100).optional(),
  birthday: z.coerce.date().optional(),
  notes: z.string().trim().max(500).optional(),
  isFavorite: z.boolean().optional().default(false)
});

export const updateContactSchema = createContactSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Debe enviar al menos un campo para actualizar'
  });

export const objectIdParamSchema = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'ID de contacto inválido (ObjectId requerido)')
});

export const listContactsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  category: z.enum(CONTACT_CATEGORIES).optional(),
  isFavorite: z
    .enum(['true', 'false'])
    .transform((val) => val === 'true')
    .optional(),
  tag: z.string().trim().toLowerCase().min(1).optional(),
  city: z.string().trim().min(1).optional(),
  q: z.string().trim().min(1).optional(),
  sortBy: z.enum(['lastName', 'firstName', 'createdAt', 'updatedAt']).default('lastName'),
  order: z.enum(['asc', 'desc']).default('asc')
});
