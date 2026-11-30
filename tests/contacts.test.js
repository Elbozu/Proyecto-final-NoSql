import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { setRedisClient } from '../src/config/redis.js';
import { Contact } from '../src/models/contact.model.js';
import { resetCacheMetrics } from '../src/services/cache.service.js';

/**
 * Lightweight in-memory Redis mock implementing the redis v4 methods
 * used by cache.service.js so cache HIT/MISS and invalidation are tested end-to-end.
 */
function createMockRedis() {
  const store = new Map();

  function globToRegex(pattern) {
    const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    return new RegExp(`^${escaped}$`);
  }

  return {
    isReady: true,
    isOpen: true,
    async get(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async set(key, value) {
      store.set(key, value);
      return 'OK';
    },
    async del(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      let removed = 0;
      for (const k of list) {
        if (store.delete(k)) removed += 1;
      }
      return removed;
    },
    async *scanIterator({ MATCH = '*' } = {}) {
      const regex = globToRegex(MATCH);
      for (const key of store.keys()) {
        if (regex.test(key)) {
          yield key;
        }
      }
    },
    async flushAll() {
      store.clear();
    }
  };
}

let mongoServer;
let app;
let mockRedis;

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());
  await Contact.syncIndexes();

  mockRedis = createMockRedis();
  setRedisClient(mockRedis);
  app = createApp();
});

after(async () => {
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

beforeEach(async () => {
  await Contact.deleteMany({});
  await mockRedis.flushAll();
  resetCacheMetrics();
});

const baseContact = {
  firstName: 'Ana',
  lastName: 'Martínez',
  email: 'ana.martinez@techcorp.com',
  phones: [
    { label: 'mobile', number: '+1-809-555-0101', isPrimary: true },
    { label: 'work', number: '+1-809-555-0199', isPrimary: false }
  ],
  address: {
    street: 'Av. Winston Churchill 45',
    city: 'Santo Domingo',
    state: 'Distrito Nacional',
    country: 'República Dominicana',
    zipCode: '10147'
  },
  category: 'work',
  tags: ['VIP', 'MongoDB', 'vip'],
  company: 'TechCorp',
  jobTitle: 'Arquitecta de Software',
  isFavorite: true
};

describe('Contact Book REST API (MongoDB + Redis)', () => {
  it('GET /api/v1/health reports MongoDB and Redis status', async () => {
    const res = await request(app).get('/api/v1/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.dependencies.mongodb, 'connected');
    assert.equal(res.body.dependencies.redis, 'connected');
  });

  it('performs full CRUD lifecycle with validation, duplicate check, and cache invalidation', async () => {
    // 1. Create
    const createRes = await request(app).post('/api/v1/contacts').send(baseContact);
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.success, true);
    assert.equal(createRes.body.data.fullName, 'Ana Martínez');
    assert.deepEqual(createRes.body.data.tags, ['vip', 'mongodb']);

    const contactId = createRes.body.data._id;

    // 2. Duplicate email -> 409
    const dupRes = await request(app).post('/api/v1/contacts').send(baseContact);
    assert.equal(dupRes.status, 409);

    // 3. Invalid payload -> 400
    const badRes = await request(app).post('/api/v1/contacts').send({ firstName: '' });
    assert.equal(badRes.status, 400);

    // 4. Get by ID -> MISS then HIT
    const getMiss = await request(app).get(`/api/v1/contacts/${contactId}`);
    assert.equal(getMiss.status, 200);
    assert.equal(getMiss.headers['x-cache'], 'MISS');

    const getHit = await request(app).get(`/api/v1/contacts/${contactId}`);
    assert.equal(getHit.status, 200);
    assert.equal(getHit.headers['x-cache'], 'HIT');
    assert.equal(getHit.body.data.email, 'ana.martinez@techcorp.com');

    // 5. Partial update (PATCH) invalidates detail & list caches
    const patchRes = await request(app)
      .patch(`/api/v1/contacts/${contactId}`)
      .send({ company: 'MongoLabs' });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.data.company, 'MongoLabs');

    const getAfterPatch = await request(app).get(`/api/v1/contacts/${contactId}`);
    assert.equal(getAfterPatch.headers['x-cache'], 'MISS');
    assert.equal(getAfterPatch.body.data.company, 'MongoLabs');

    // 6. Toggle favorite
    const favRes = await request(app).patch(`/api/v1/contacts/${contactId}/favorite`);
    assert.equal(favRes.status, 200);
    assert.equal(favRes.body.data.isFavorite, false);

    // 7. Full replace (PUT)
    const putRes = await request(app)
      .put(`/api/v1/contacts/${contactId}`)
      .send({
        firstName: 'Ana',
        lastName: 'Martínez',
        email: 'ana.martinez@techcorp.com',
        phones: [{ label: 'mobile', number: '+1-809-555-9999' }],
        category: 'friends'
      });
    assert.equal(putRes.status, 200);
    assert.equal(putRes.body.data.category, 'friends');
    assert.equal(putRes.body.data.phones[0].isPrimary, true);

    // 8. Delete and confirm 404
    const delRes = await request(app).delete(`/api/v1/contacts/${contactId}`);
    assert.equal(delRes.status, 200);

    const afterDel = await request(app).get(`/api/v1/contacts/${contactId}`);
    assert.equal(afterDel.status, 404);
  });

  it('supports filtering, text search, pagination, and Redis list caching', async () => {
    await Contact.create([
      baseContact,
      {
        firstName: 'Diego',
        lastName: 'Hernández',
        email: 'diego@techcorp.com',
        phones: [{ label: 'mobile', number: '+1-829-555-0106', isPrimary: true }],
        address: { city: 'Santiago' },
        category: 'work',
        tags: ['mongodb', 'nodejs'],
        company: 'TechCorp',
        isFavorite: false
      },
      {
        firstName: 'Carlos',
        lastName: 'Gómez',
        email: 'carlos@gmail.com',
        phones: [{ label: 'home', number: '+1-809-555-0102', isPrimary: true }],
        address: { city: 'Santo Domingo' },
        category: 'friends',
        tags: ['universidad'],
        isFavorite: true
      }
    ]);

    // First list call -> MISS
    const res1 = await request(app).get('/api/v1/contacts?category=work&sortBy=lastName&order=asc');
    assert.equal(res1.status, 200);
    assert.equal(res1.headers['x-cache'], 'MISS');
    assert.equal(res1.body.pagination.total, 2);
    assert.equal(res1.body.data[0].lastName, 'Hernández');

    // Second identical call -> HIT
    const res2 = await request(app).get('/api/v1/contacts?category=work&sortBy=lastName&order=asc');
    assert.equal(res2.status, 200);
    assert.equal(res2.headers['x-cache'], 'HIT');
    assert.equal(res2.body.data.length, 2);

    // Text search using text index
    const searchRes = await request(app).get('/api/v1/contacts?q=TechCorp');
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.body.pagination.total, 2);

    // Cache metrics verify hits and misses
    const metricsRes = await request(app).get('/api/v1/cache/stats');
    assert.equal(metricsRes.status, 200);
    assert.equal(metricsRes.body.metrics.hits, 1);
    assert.equal(metricsRes.body.metrics.misses, 2);
  });

  it('executes MongoDB aggregation pipelines (by-category, tags, summary) with Redis caching', async () => {
    await Contact.create([
      baseContact,
      {
        firstName: 'Diego',
        lastName: 'Hernández',
        email: 'diego@cloudia.io',
        phones: [{ label: 'mobile', number: '+1-829-555-0106', isPrimary: true }],
        address: { city: 'Santiago' },
        category: 'work',
        tags: ['mongodb', 'redis'],
        company: 'Cloudia',
        isFavorite: false
      },
      {
        firstName: 'Carlos',
        lastName: 'Gómez',
        email: 'carlos@gmail.com',
        phones: [{ label: 'home', number: '+1-809-555-0102', isPrimary: true }],
        address: { city: 'Santo Domingo' },
        category: 'friends',
        tags: ['vip'],
        isFavorite: true
      }
    ]);

    // Aggregation 1: by-category
    const catMiss = await request(app).get('/api/v1/contacts/stats/by-category');
    assert.equal(catMiss.status, 200);
    assert.equal(catMiss.headers['x-cache'], 'MISS');
    const workStats = catMiss.body.data.find((item) => item.category === 'work');
    assert.equal(workStats.totalContacts, 2);
    assert.equal(workStats.favoritesCount, 1);
    assert.equal(workStats.uniqueCompaniesCount, 2);
    assert.equal(workStats.avgPhonesPerContact, 1.5);

    const catHit = await request(app).get('/api/v1/contacts/stats/by-category');
    assert.equal(catHit.headers['x-cache'], 'HIT');

    // Aggregation 2: top tags ($unwind)
    const tagsRes = await request(app).get('/api/v1/contacts/stats/tags?limit=2');
    assert.equal(tagsRes.status, 200);
    assert.equal(tagsRes.body.data.length, 2);
    assert.equal(tagsRes.body.data[0].count, 2);

    // Aggregation 3: summary ($facet)
    const summaryRes = await request(app).get('/api/v1/contacts/stats/summary');
    assert.equal(summaryRes.status, 200);
    assert.equal(summaryRes.body.data.overview.totalContacts, 3);
    assert.equal(summaryRes.body.data.overview.favoritesCount, 2);
    assert.equal(summaryRes.body.data.overview.totalPhones, 4);
    assert.equal(summaryRes.body.data.topCities[0].city, 'Santo Domingo');
    assert.equal(summaryRes.body.data.topCities[0].count, 2);
  });

  it('uses justified MongoDB indexes (IXSCAN) instead of COLLSCAN', async () => {
    await Contact.create(baseContact);

    const compoundExplain = await Contact.find({ category: 'work', isFavorite: true })
      .sort({ lastName: 1, firstName: 1 })
      .explain('executionStats');

    const winningStage = JSON.stringify(compoundExplain.queryPlanner.winningPlan);
    assert.match(winningStage, /IXSCAN/);
    assert.match(winningStage, /idx_contact_category_fav_name/);

    const emailExplain = await Contact.find({ email: 'ana.martinez@techcorp.com' }).explain(
      'executionStats'
    );
    const emailPlan = JSON.stringify(emailExplain.queryPlanner.winningPlan);
    assert.match(emailPlan, /IXSCAN/);
    assert.match(emailPlan, /idx_contact_email_unique/);
  });

  it('degrades gracefully when Redis is unavailable and rejects invalid ObjectIds', async () => {
    await Contact.create(baseContact);

    setRedisClient(null);
    try {
      const listRes = await request(app).get('/api/v1/contacts');
      assert.equal(listRes.status, 200);
      assert.equal(listRes.headers['x-cache'], 'MISS');
      assert.equal(listRes.body.data.length, 1);

      const invalidIdRes = await request(app).get('/api/v1/contacts/not-a-valid-id');
      assert.equal(invalidIdRes.status, 400);

      const docsRes = await request(app).get('/api-docs/');
      assert.equal(docsRes.status, 200);
    } finally {
      setRedisClient(mockRedis);
    }
  });
});
