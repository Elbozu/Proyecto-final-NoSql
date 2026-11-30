import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { connectRedis, disconnectRedis } from '../config/redis.js';
import { Contact } from '../models/contact.model.js';
import { invalidateContactCaches } from '../services/cache.service.js';

const sampleContacts = [
  {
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
    tags: ['vip', 'arquitectura', 'mongodb'],
    company: 'TechCorp',
    jobTitle: 'Arquitecta de Software',
    birthday: new Date('1994-05-12'),
    notes: 'Líder técnica del equipo de datos',
    isFavorite: true
  },
  {
    firstName: 'Carlos',
    lastName: 'Gómez',
    email: 'carlos.gomez@gmail.com',
    phones: [{ label: 'mobile', number: '+1-809-555-0102', isPrimary: true }],
    address: {
      street: 'Calle El Conde 112',
      city: 'Santo Domingo',
      state: 'Distrito Nacional',
      country: 'República Dominicana',
      zipCode: '10210'
    },
    category: 'friends',
    tags: ['universidad', 'futbol'],
    company: 'Freelance',
    jobTitle: 'Diseñador UX',
    birthday: new Date('1995-11-03'),
    isFavorite: true
  },
  {
    firstName: 'Lucía',
    lastName: 'Fernández',
    email: 'lucia.fernandez@cloudia.io',
    phones: [
      { label: 'work', number: '+1-809-555-0103', isPrimary: true },
      { label: 'mobile', number: '+1-829-555-0133', isPrimary: false }
    ],
    address: {
      street: 'Av. Juan Pablo Duarte 88',
      city: 'Santiago',
      state: 'Santiago',
      country: 'República Dominicana',
      zipCode: '51000'
    },
    category: 'work',
    tags: ['vip', 'devops', 'redis'],
    company: 'Cloudia',
    jobTitle: 'SRE Lead',
    isFavorite: false
  },
  {
    firstName: 'Miguel',
    lastName: 'Rodríguez',
    email: 'miguel.rodriguez@familia.org',
    phones: [
      { label: 'home', number: '+1-809-555-0104', isPrimary: true },
      { label: 'mobile', number: '+1-849-555-0144', isPrimary: false }
    ],
    address: {
      street: 'Calle Las Carreras 24',
      city: 'Santiago',
      state: 'Santiago',
      country: 'República Dominicana',
      zipCode: '51000'
    },
    category: 'family',
    tags: ['emergencia', 'familia'],
    birthday: new Date('1968-02-20'),
    notes: 'Contacto de emergencia familiar',
    isFavorite: true
  },
  {
    firstName: 'Sofía',
    lastName: 'Pérez',
    email: 'sofia.perez@clinica.do',
    phones: [{ label: 'work', number: '+1-809-555-0105', isPrimary: true }],
    address: {
      street: 'Av. Abraham Lincoln 310',
      city: 'Santo Domingo',
      state: 'Distrito Nacional',
      country: 'República Dominicana',
      zipCode: '10127'
    },
    category: 'services',
    tags: ['salud', 'odontologia'],
    company: 'Clínica Dental Central',
    jobTitle: 'Odontóloga',
    isFavorite: false
  },
  {
    firstName: 'Diego',
    lastName: 'Hernández',
    email: 'diego.hernandez@techcorp.com',
    phones: [{ label: 'mobile', number: '+1-829-555-0106', isPrimary: true }],
    address: {
      street: 'Calle 27 de Febrero 201',
      city: 'La Romana',
      state: 'La Romana',
      country: 'República Dominicana',
      zipCode: '22000'
    },
    category: 'work',
    tags: ['backend', 'mongodb', 'nodejs'],
    company: 'TechCorp',
    jobTitle: 'Backend Developer',
    isFavorite: false
  },
  {
    firstName: 'Elena',
    lastName: 'Castillo',
    email: 'elena.castillo@gmail.com',
    phones: [{ label: 'mobile', number: '+1-809-555-0107', isPrimary: true }],
    address: {
      street: 'Av. España 19',
      city: 'Punta Cana',
      state: 'La Altagracia',
      country: 'República Dominicana',
      zipCode: '23000'
    },
    category: 'friends',
    tags: ['universidad', 'viajes'],
    company: 'Resort Analytics',
    jobTitle: 'Data Analyst',
    isFavorite: false
  },
  {
    firstName: 'Mateo',
    lastName: 'Vargas',
    email: 'mateo.vargas@tallerexpress.do',
    phones: [
      { label: 'work', number: '+1-809-555-0108', isPrimary: true },
      { label: 'other', number: '+1-809-555-0188', isPrimary: false }
    ],
    address: {
      street: 'Autopista Duarte Km 9',
      city: 'Santo Domingo',
      state: 'Distrito Nacional',
      country: 'República Dominicana',
      zipCode: '10501'
    },
    category: 'services',
    tags: ['mecanica', 'emergencia'],
    company: 'Taller Express',
    jobTitle: 'Mecánico Jefe',
    isFavorite: false
  }
];

async function runSeed() {
  await connectDatabase();
  await connectRedis();

  await Contact.deleteMany({});
  await Contact.syncIndexes();
  const inserted = await Contact.insertMany(sampleContacts);
  await invalidateContactCaches();

  console.log(`[Seed] ${inserted.length} contactos insertados correctamente.`);

  await Promise.allSettled([disconnectDatabase(), disconnectRedis()]);
}

runSeed().catch((err) => {
  console.error('[Seed] Error:', err);
  process.exit(1);
});
