import mongoose from 'mongoose';

export const CONTACT_CATEGORIES = ['family', 'friends', 'work', 'services', 'other'];
export const PHONE_LABELS = ['mobile', 'home', 'work', 'other'];

/**
 * Embedded subdocument for contact phone numbers.
 * Embedded instead of a separate collection because a contact has a bounded
 * list of phones (1-to-few) that are always read and updated with the contact.
 */
const phoneSchema = new mongoose.Schema(
  {
    label: {
      type: String,
      enum: PHONE_LABELS,
      default: 'mobile',
      required: true
    },
    number: {
      type: String,
      required: [true, 'El número de teléfono es obligatorio'],
      trim: true,
      maxlength: [30, 'El teléfono no puede superar 30 caracteres']
    },
    isPrimary: {
      type: Boolean,
      default: false
    }
  },
  { _id: false }
);

/**
 * Embedded 1:1 subdocument for physical address.
 * Avoids unnecessary $lookup joins while keeping address fields grouped cleanly.
 */
const addressSchema = new mongoose.Schema(
  {
    street: { type: String, trim: true, maxlength: 150 },
    city: { type: String, trim: true, maxlength: 80 },
    state: { type: String, trim: true, maxlength: 80 },
    country: { type: String, trim: true, maxlength: 80 },
    zipCode: { type: String, trim: true, maxlength: 20 }
  },
  { _id: false }
);

const contactSchema = new mongoose.Schema(
  {
    firstName: {
      type: String,
      required: [true, 'El nombre es obligatorio'],
      trim: true,
      minlength: [1, 'El nombre no puede estar vacío'],
      maxlength: [60, 'El nombre no puede superar 60 caracteres']
    },
    lastName: {
      type: String,
      required: [true, 'El apellido es obligatorio'],
      trim: true,
      minlength: [1, 'El apellido no puede estar vacío'],
      maxlength: [60, 'El apellido no puede superar 60 caracteres']
    },
    email: {
      type: String,
      required: [true, 'El correo electrónico es obligatorio'],
      trim: true,
      lowercase: true,
      maxlength: [120, 'El correo no puede superar 120 caracteres'],
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Formato de correo electrónico inválido']
    },
    phones: {
      type: [phoneSchema],
      validate: {
        validator: (value) => Array.isArray(value) && value.length > 0,
        message: 'Debe incluir al menos un número de teléfono'
      }
    },
    address: {
      type: addressSchema,
      default: () => ({})
    },
    category: {
      type: String,
      enum: CONTACT_CATEGORIES,
      default: 'other'
    },
    tags: {
      type: [String],
      default: [],
      set: (values) => {
        if (!Array.isArray(values)) return [];
        const normalized = values
          .map((tag) => String(tag).trim().toLowerCase())
          .filter(Boolean);
        return [...new Set(normalized)];
      }
    },
    company: {
      type: String,
      trim: true,
      maxlength: [100, 'La empresa no puede superar 100 caracteres']
    },
    jobTitle: {
      type: String,
      trim: true,
      maxlength: [100, 'El cargo no puede superar 100 caracteres']
    },
    birthday: {
      type: Date
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [500, 'Las notas no pueden superar 500 caracteres']
    },
    isFavorite: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
  }
);

contactSchema.virtual('fullName').get(function getFullName() {
  return `${this.firstName} ${this.lastName}`.trim();
});

// Ensure at least one phone is marked primary when phones are provided.
contactSchema.pre('save', function ensurePrimaryPhone(next) {
  if (Array.isArray(this.phones) && this.phones.length > 0) {
    const hasPrimary = this.phones.some((phone) => phone.isPrimary);
    if (!hasPrimary) {
      this.phones[0].isPrimary = true;
    }
  }
  next();
});

/*
 * ============================================================================
 * ÍNDICES JUSTIFICADOS DE MONGODB
 * ============================================================================
 * 1. Índice Único en `email`:
 *    Garantiza integridad (sin correos duplicados) y búsquedas O(log N) exactas.
 */
contactSchema.index({ email: 1 }, { unique: true, name: 'idx_contact_email_unique' });

/*
 * 2. Índice Compuesto (Regla ESR: Equality -> Sort -> Range):
 *    Optimiza el caso de uso principal de la libreta: filtrar por `category`
 *    y/o `isFavorite` y devolver los contactos ordenados alfabéticamente por
 *    `lastName` y `firstName`, evitando COLLSCAN y ordenamientos en memoria.
 */
contactSchema.index(
  { category: 1, isFavorite: -1, lastName: 1, firstName: 1 },
  { name: 'idx_contact_category_fav_name' }
);

/*
 * 3. Índice Multikey en `tags`:
 *    Permite filtrar y ejecutar la agregación de etiquetas frecuentes de forma
 *    eficiente sobre el arreglo `tags`.
 */
contactSchema.index({ tags: 1 }, { name: 'idx_contact_tags_multikey' });

/*
 * 4. Índice de Texto ponderado:
 *    Acelera búsquedas de texto libre (`?q=...`) sobre nombre, apellido, empresa
 *    y correo electrónico.
 */
contactSchema.index(
  { firstName: 'text', lastName: 'text', company: 'text', email: 'text' },
  {
    weights: { firstName: 10, lastName: 10, company: 5, email: 3 },
    name: 'idx_contact_text_search'
  }
);

export const Contact = mongoose.model('Contact', contactSchema);
