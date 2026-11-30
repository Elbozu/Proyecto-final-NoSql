import { Contact } from '../models/contact.model.js';
import { AppError } from '../utils/AppError.js';
import {
  getFromCache,
  invalidateContactCaches,
  setInCache
} from './cache.service.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildListCacheKey(query) {
  const normalized = {
    page: query.page,
    limit: query.limit,
    category: query.category ?? null,
    isFavorite: query.isFavorite ?? null,
    tag: query.tag ?? null,
    city: query.city?.toLowerCase() ?? null,
    q: query.q ?? null,
    sortBy: query.sortBy,
    order: query.order
  };
  return `contacts:list:${JSON.stringify(normalized)}`;
}

function buildContactFilter(query) {
  const filter = {};

  if (query.category) {
    filter.category = query.category;
  }
  if (typeof query.isFavorite === 'boolean') {
    filter.isFavorite = query.isFavorite;
  }
  if (query.tag) {
    filter.tags = query.tag;
  }
  if (query.city) {
    filter['address.city'] = new RegExp(`^${escapeRegex(query.city)}$`, 'i');
  }
  if (query.q) {
    filter.$text = { $search: query.q };
  }

  return filter;
}

/**
 * Lists contacts with pagination, filtering, text search, and Redis caching.
 */
export async function listContacts(query) {
  const cacheKey = buildListCacheKey(query);
  const cached = await getFromCache(cacheKey);
  if (cached) {
    return { ...cached, cacheStatus: 'HIT' };
  }

  const filter = buildContactFilter(query);
  const sortDirection = query.order === 'desc' ? -1 : 1;
  const sort = query.q
    ? { score: { $meta: 'textScore' }, [query.sortBy]: sortDirection }
    : { [query.sortBy]: sortDirection, firstName: 1 };

  const skip = (query.page - 1) * query.limit;

  const findQuery = Contact.find(filter);
  if (query.q) {
    findQuery.select({ score: { $meta: 'textScore' } });
  }

  const [contacts, total] = await Promise.all([
    findQuery.sort(sort).skip(skip).limit(query.limit),
    Contact.countDocuments(filter)
  ]);

  const payload = {
    data: contacts.map((doc) => doc.toJSON()),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit) || 1
    }
  };

  await setInCache(cacheKey, payload);
  return { ...payload, cacheStatus: 'MISS' };
}

/**
 * Retrieves a single contact by ObjectId with Redis cache-aside.
 */
export async function getContactById(id) {
  const cacheKey = `contacts:detail:${id}`;
  const cached = await getFromCache(cacheKey);
  if (cached) {
    return { data: cached, cacheStatus: 'HIT' };
  }

  const contact = await Contact.findById(id);
  if (!contact) {
    throw new AppError('Contacto no encontrado', 404);
  }

  const serialized = contact.toJSON();
  await setInCache(cacheKey, serialized);
  return { data: serialized, cacheStatus: 'MISS' };
}

/**
 * Creates a new contact and invalidates affected cache entries.
 */
export async function createContact(data) {
  const contact = await Contact.create(data);
  await invalidateContactCaches();
  return contact.toJSON();
}

/**
 * Updates an existing contact (full or partial) and invalidates caches.
 */
export async function updateContact(id, data, { replace = false } = {}) {
  const contact = await Contact.findById(id);
  if (!contact) {
    throw new AppError('Contacto no encontrado', 404);
  }

  if (replace) {
    const optionalKeys = ['address', 'company', 'jobTitle', 'birthday', 'notes'];
    for (const key of optionalKeys) {
      if (!(key in data)) {
        contact.set(key, undefined);
      }
    }
  }

  contact.set(data);
  await contact.save();
  await invalidateContactCaches(id);
  return contact.toJSON();
}

/**
 * Toggles the favorite flag of a contact and invalidates caches.
 */
export async function toggleFavorite(id) {
  const contact = await Contact.findById(id);
  if (!contact) {
    throw new AppError('Contacto no encontrado', 404);
  }

  contact.isFavorite = !contact.isFavorite;
  await contact.save();
  await invalidateContactCaches(id);
  return contact.toJSON();
}

/**
 * Deletes a contact by ID and invalidates caches.
 */
export async function deleteContact(id) {
  const contact = await Contact.findByIdAndDelete(id);
  if (!contact) {
    throw new AppError('Contacto no encontrado', 404);
  }

  await invalidateContactCaches(id);
  return contact.toJSON();
}

/**
 * Aggregation 1: Contact metrics grouped by category ($group, $project, $sort).
 */
export async function getStatsByCategory() {
  const cacheKey = 'contacts:stats:by-category';
  const cached = await getFromCache(cacheKey);
  if (cached) {
    return { data: cached, cacheStatus: 'HIT' };
  }

  const results = await Contact.aggregate([
    {
      $group: {
        _id: '$category',
        totalContacts: { $sum: 1 },
        favoritesCount: {
          $sum: { $cond: ['$isFavorite', 1, 0] }
        },
        totalPhones: {
          $sum: { $size: { $ifNull: ['$phones', []] } }
        },
        companies: { $addToSet: '$company' }
      }
    },
    {
      $project: {
        _id: 0,
        category: '$_id',
        totalContacts: 1,
        favoritesCount: 1,
        avgPhonesPerContact: {
          $round: [{ $divide: ['$totalPhones', '$totalContacts'] }, 2]
        },
        uniqueCompaniesCount: {
          $size: {
            $filter: {
              input: '$companies',
              as: 'companyName',
              cond: {
                $and: [
                  { $ne: ['$$companyName', null] },
                  { $ne: ['$$companyName', ''] }
                ]
              }
            }
          }
        }
      }
    },
    { $sort: { totalContacts: -1, category: 1 } }
  ]);

  await setInCache(cacheKey, results);
  return { data: results, cacheStatus: 'MISS' };
}

/**
 * Aggregation 2: Most frequently used tags ($match, $unwind, $group, $project, $sort, $limit).
 */
export async function getTopTags(limit = 10) {
  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);
  const cacheKey = `contacts:stats:tags:${safeLimit}`;
  const cached = await getFromCache(cacheKey);
  if (cached) {
    return { data: cached, cacheStatus: 'HIT' };
  }

  const results = await Contact.aggregate([
    { $match: { tags: { $exists: true, $ne: [] } } },
    { $unwind: '$tags' },
    {
      $group: {
        _id: '$tags',
        count: { $sum: 1 },
        favoritesWithTag: {
          $sum: { $cond: ['$isFavorite', 1, 0] }
        },
        sampleContacts: {
          $push: { $concat: ['$firstName', ' ', '$lastName'] }
        }
      }
    },
    {
      $project: {
        _id: 0,
        tag: '$_id',
        count: 1,
        favoritesWithTag: 1,
        sampleContacts: { $slice: ['$sampleContacts', 3] }
      }
    },
    { $sort: { count: -1, tag: 1 } },
    { $limit: safeLimit }
  ]);

  await setInCache(cacheKey, results);
  return { data: results, cacheStatus: 'MISS' };
}

/**
 * Aggregation 3: Multi-dimensional contact book summary using $facet.
 */
export async function getSummaryStats() {
  const cacheKey = 'contacts:stats:summary';
  const cached = await getFromCache(cacheKey);
  if (cached) {
    return { data: cached, cacheStatus: 'HIT' };
  }

  const [facetResult] = await Contact.aggregate([
    {
      $facet: {
        overview: [
          {
            $group: {
              _id: null,
              totalContacts: { $sum: 1 },
              favoritesCount: { $sum: { $cond: ['$isFavorite', 1, 0] } },
              withCompanyCount: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $ne: ['$company', null] },
                        { $ne: ['$company', ''] }
                      ]
                    },
                    1,
                    0
                  ]
                }
              },
              totalPhones: { $sum: { $size: { $ifNull: ['$phones', []] } } }
            }
          },
          { $project: { _id: 0 } }
        ],
        topCities: [
          {
            $match: {
              'address.city': { $exists: true, $nin: [null, ''] }
            }
          },
          {
            $group: {
              _id: '$address.city',
              count: { $sum: 1 }
            }
          },
          {
            $project: {
              _id: 0,
              city: '$_id',
              count: 1
            }
          },
          { $sort: { count: -1, city: 1 } },
          { $limit: 5 }
        ],
        byPhoneLabel: [
          { $unwind: '$phones' },
          {
            $group: {
              _id: '$phones.label',
              count: { $sum: 1 }
            }
          },
          {
            $project: {
              _id: 0,
              label: '$_id',
              count: 1
            }
          },
          { $sort: { count: -1, label: 1 } }
        ]
      }
    }
  ]);

  const overview = facetResult?.overview?.[0] || {
    totalContacts: 0,
    favoritesCount: 0,
    withCompanyCount: 0,
    totalPhones: 0
  };

  const payload = {
    overview,
    topCities: facetResult?.topCities || [],
    byPhoneLabel: facetResult?.byPhoneLabel || []
  };

  await setInCache(cacheKey, payload);
  return { data: payload, cacheStatus: 'MISS' };
}
