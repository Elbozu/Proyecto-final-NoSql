export const swaggerSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Libreta de Contactos API (MongoDB + Redis)',
    version: '1.0.0',
    description:
      'API REST de libreta de contactos con operaciones CRUD completas, pipelines de agregación en MongoDB, índices justificados y caché Cache-Aside con Redis.'
  },
  servers: [
    {
      url: 'http://localhost:3000',
      description: 'Servidor local'
    }
  ],
  tags: [
    { name: 'Contacts', description: 'Operaciones CRUD sobre contactos' },
    { name: 'Aggregations', description: 'Consultas analíticas con Aggregation Pipeline' },
    { name: 'System', description: 'Estado del sistema y métricas de caché Redis' }
  ],
  components: {
    schemas: {
      Phone: {
        type: 'object',
        required: ['number'],
        properties: {
          label: {
            type: 'string',
            enum: ['mobile', 'home', 'work', 'other'],
            example: 'mobile'
          },
          number: { type: 'string', example: '+1-809-555-0142' },
          isPrimary: { type: 'boolean', example: true }
        }
      },
      Address: {
        type: 'object',
        properties: {
          street: { type: 'string', example: 'Av. Winston Churchill 45' },
          city: { type: 'string', example: 'Santo Domingo' },
          state: { type: 'string', example: 'Distrito Nacional' },
          country: { type: 'string', example: 'República Dominicana' },
          zipCode: { type: 'string', example: '10147' }
        }
      },
      ContactInput: {
        type: 'object',
        required: ['firstName', 'lastName', 'email', 'phones'],
        properties: {
          firstName: { type: 'string', example: 'Ana' },
          lastName: { type: 'string', example: 'Martínez' },
          email: { type: 'string', format: 'email', example: 'ana.martinez@example.com' },
          phones: {
            type: 'array',
            minItems: 1,
            items: { $ref: '#/components/schemas/Phone' }
          },
          address: { $ref: '#/components/schemas/Address' },
          category: {
            type: 'string',
            enum: ['family', 'friends', 'work', 'services', 'other'],
            example: 'work'
          },
          tags: {
            type: 'array',
            items: { type: 'string' },
            example: ['vip', 'backend']
          },
          company: { type: 'string', example: 'TechCorp' },
          jobTitle: { type: 'string', example: 'Arquitecta de Software' },
          birthday: { type: 'string', format: 'date', example: '1994-05-12' },
          notes: { type: 'string', example: 'Contacto principal del proyecto MongoDB' },
          isFavorite: { type: 'boolean', example: true }
        }
      }
    }
  },
  paths: {
    '/api/v1/health': {
      get: {
        tags: ['System'],
        summary: 'Verifica estado de MongoDB, Redis y métricas de caché',
        responses: {
          200: { description: 'Servicio operativo' },
          503: { description: 'Base de datos desconectada' }
        }
      }
    },
    '/api/v1/cache/stats': {
      get: {
        tags: ['System'],
        summary: 'Métricas de hits, misses e invalidaciones de Redis',
        responses: {
          200: { description: 'Métricas actuales' }
        }
      }
    },
    '/api/v1/cache': {
      delete: {
        tags: ['System'],
        summary: 'Limpia manualmente la caché de contactos en Redis',
        responses: {
          200: { description: 'Caché invalidada' }
        }
      }
    },
    '/api/v1/contacts': {
      get: {
        tags: ['Contacts'],
        summary: 'Listar contactos con filtros, búsqueda de texto, paginación y caché Redis',
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 10 } },
          {
            name: 'category',
            in: 'query',
            schema: { type: 'string', enum: ['family', 'friends', 'work', 'services', 'other'] }
          },
          { name: 'isFavorite', in: 'query', schema: { type: 'boolean' } },
          { name: 'tag', in: 'query', schema: { type: 'string' } },
          { name: 'city', in: 'query', schema: { type: 'string' } },
          { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Búsqueda por índice de texto' },
          {
            name: 'sortBy',
            in: 'query',
            schema: { type: 'string', enum: ['lastName', 'firstName', 'createdAt', 'updatedAt'] }
          },
          { name: 'order', in: 'query', schema: { type: 'string', enum: ['asc', 'desc'] } }
        ],
        responses: {
          200: { description: 'Listado paginado (header X-Cache: HIT | MISS)' }
        }
      },
      post: {
        tags: ['Contacts'],
        summary: 'Crear un nuevo contacto',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ContactInput' }
            }
          }
        },
        responses: {
          201: { description: 'Contacto creado' },
          400: { description: 'Error de validación' },
          409: { description: 'Correo duplicado' }
        }
      }
    },
    '/api/v1/contacts/{id}': {
      get: {
        tags: ['Contacts'],
        summary: 'Obtener un contacto por ID (con caché Redis)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Detalle del contacto' },
          404: { description: 'Contacto no encontrado' }
        }
      },
      put: {
        tags: ['Contacts'],
        summary: 'Reemplazar un contacto completo',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ContactInput' }
            }
          }
        },
        responses: {
          200: { description: 'Contacto reemplazado' },
          404: { description: 'Contacto no encontrado' }
        }
      },
      patch: {
        tags: ['Contacts'],
        summary: 'Actualizar parcialmente un contacto',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ContactInput' }
            }
          }
        },
        responses: {
          200: { description: 'Contacto actualizado' },
          404: { description: 'Contacto no encontrado' }
        }
      },
      delete: {
        tags: ['Contacts'],
        summary: 'Eliminar un contacto',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Contacto eliminado' },
          404: { description: 'Contacto no encontrado' }
        }
      }
    },
    '/api/v1/contacts/{id}/favorite': {
      patch: {
        tags: ['Contacts'],
        summary: 'Alternar estado favorito de un contacto',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Favorito actualizado' },
          404: { description: 'Contacto no encontrado' }
        }
      }
    },
    '/api/v1/contacts/stats/by-category': {
      get: {
        tags: ['Aggregations'],
        summary: 'Agregación 1: Estadísticas de contactos agrupados por categoría',
        responses: {
          200: { description: 'Totales, favoritos, promedio de teléfonos y empresas únicas por categoría' }
        }
      }
    },
    '/api/v1/contacts/stats/tags': {
      get: {
        tags: ['Aggregations'],
        summary: 'Agregación 2: Top etiquetas más usadas ($unwind + $group)',
        parameters: [
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 10 } }
        ],
        responses: {
          200: { description: 'Ranking de etiquetas' }
        }
      }
    },
    '/api/v1/contacts/stats/summary': {
      get: {
        tags: ['Aggregations'],
        summary: 'Agregación 3: Resumen multidimensional con $facet (resumen general, top ciudades y tipos de teléfono)',
        responses: {
          200: { description: 'Resumen general de la libreta' }
        }
      }
    }
  }
};
