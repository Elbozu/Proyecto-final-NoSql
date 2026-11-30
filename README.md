# Libreta de Contactos — API REST con MongoDB y Redis

API REST desarrollada con **Node.js**, **Express**, **MongoDB (Mongoose)** y **Redis** para gestionar una libreta de contactos con operaciones CRUD completas, consultas analíticas mediante **Aggregation Pipelines**, **índices justificados** y **caché distribuida con Redis** siguiendo el patrón *Cache-Aside*.

---

## Tabla de contenidos

- [Características principales](#características-principales)
- [Stack tecnológico](#stack-tecnológico)
- [Arquitectura y estructura del proyecto](#arquitectura-y-estructura-del-proyecto)
- [Diseño del modelo de datos](#diseño-del-modelo-de-datos)
- [Índices implementados y justificación](#índices-implementados-y-justificación)
- [Estrategia de caché con Redis](#estrategia-de-caché-con-redis)
- [Cómo ejecutar el proyecto](#cómo-ejecutar-el-proyecto)
  - [Opción 1: Docker Compose (Recomendada)](#opción-1-docker-compose-recomendada)
  - [Opción 2: Ejecución local](#opción-2-ejecución-local)
- [Documentación de Endpoints](#documentación-de-endpoints)
- [Pruebas automatizadas y verificación de índices](#pruebas-automatizadas-y-verificación-de-índices)

---

## Características principales

- **CRUD completo** sobre la colección `contacts` (`POST`, `GET` listado con filtros/paginación/ordenamiento, `GET` por ID, `PUT`, `PATCH`, `PATCH /:id/favorite`, `DELETE`).
- **3 consultas de agregación en MongoDB**:
  1. Estadísticas por categoría (`$group`, `$project`, `$sort`, `$addToSet`, `$filter`).
  2. Ranking de etiquetas más usadas (`$match`, `$unwind`, `$group`, `$slice`, `$sort`, `$limit`).
  3. Resumen multidimensional con `$facet` (métricas globales, top ciudades y distribución por tipo de teléfono).
- **4 índices justificados** (único, compuesto ESR, multikey y texto ponderado) verificables con `.explain('executionStats')`.
- **Caché con Redis (Cache-Aside)**: almacenamiento con TTL configurable, cabecera HTTP `X-Cache: HIT | MISS`, métricas en `/api/v1/cache/stats` e invalidación automática en escrituras (`POST`, `PUT`, `PATCH`, `DELETE`) usando `SCAN`.
- **Validación estricta** con Zod + validaciones del esquema Mongoose + manejo centralizado de errores (`400`, `404`, `409`).
- **Documentación interactiva OpenAPI / Swagger UI** en `/api-docs`.

---

## Stack tecnológico

| Componente | Tecnología |
| --- | --- |
| Runtime | Node.js 22+ (ES Modules) |
| Framework HTTP | Express 4 |
| Base de datos | MongoDB 7 + Mongoose 8 |
| Caché | Redis 7 (`redis` v4) |
| Validación | Zod |
| Documentación | Swagger UI Express (OpenAPI 3.0) |
| Contenedores | Docker & Docker Compose |
| Testing | `node:test` + Supertest + `mongodb-memory-server` |

---

## Arquitectura y estructura del proyecto

```text
├── src/
│   ├── config/
│   │   ├── db.js              # Conexión y estado de MongoDB
│   │   ├── env.js             # Variables de entorno centralizadas
│   │   ├── redis.js           # Cliente Redis con reconexión y tolerancia a fallos
│   │   └── swagger.js         # Especificación OpenAPI 3.0
│   ├── controllers/
│   │   ├── contact.controller.js
│   │   └── health.controller.js
│   ├── middlewares/
│   │   ├── errorHandler.js    # Manejo centralizado (11000 -> 409, Zod -> 400, etc.)
│   │   └── validate.js        # Validación de params, query y body con Zod
│   ├── models/
│   │   └── contact.model.js   # Esquema Contact, subdocumentos embebidos e índices
│   ├── routes/
│   │   ├── contact.routes.js
│   │   └── health.routes.js
│   ├── scripts/
│   │   ├── explainIndexes.js  # Demostración práctica con .explain('executionStats')
│   │   └── seed.js            # Datos iniciales de prueba
│   ├── services/
│   │   ├── cache.service.js   # Cache-Aside, SCAN invalidation y métricas
│   │   └── contact.service.js # Lógica de negocio CRUD + Agregaciones
│   ├── utils/
│   │   └── AppError.js
│   ├── validators/
│   │   └── contact.validator.js
│   ├── app.js                 # Configuración de Express (desacoplada para testing)
│   └── server.js              # Arranque del servidor y cierre limpio (graceful shutdown)
├── tests/
│   └── contacts.test.js       # Suite de pruebas de integración
├── Dockerfile
├── docker-compose.yml
├── requests.http              # Colección rápida de peticiones HTTP
├── .env.example
└── package.json
```

---

## Diseño del modelo de datos

La colección principal **`contacts`** aprovecha el modelado orientado a documentos de MongoDB combinando **subdocumentos embebidos** y **arreglos normalizados**:

```json
{
  "_id": "674a1f...",
  "firstName": "Ana",
  "lastName": "Martínez",
  "fullName": "Ana Martínez",
  "email": "ana.martinez@techcorp.com",
  "phones": [
    { "label": "mobile", "number": "+1-809-555-0101", "isPrimary": true },
    { "label": "work", "number": "+1-809-555-0199", "isPrimary": false }
  ],
  "address": {
    "street": "Av. Winston Churchill 45",
    "city": "Santo Domingo",
    "state": "Distrito Nacional",
    "country": "República Dominicana",
    "zipCode": "10147"
  },
  "category": "work",
  "tags": ["vip", "arquitectura", "mongodb"],
  "company": "TechCorp",
  "jobTitle": "Arquitecta de Software",
  "birthday": "1994-05-12T00:00:00.000Z",
  "notes": "Líder técnica del equipo de datos",
  "isFavorite": true,
  "createdAt": "2026-11-30T02:00:00.000Z",
  "updatedAt": "2026-11-30T02:00:00.000Z"
}
```

### Decisiones de diseño (Embebido vs. Referenciado)

- **`phones` (Array de subdocumentos embebidos):** relación *1-a-pocos* (entre 1 y 5 teléfonos por contacto). Se embeben porque siempre se consultan y actualizan junto con el contacto, evitando `$lookup` y garantizando atomicidad en una sola operación de documento.
- **`address` (Subdocumento embebido 1:1):** agrupa los datos postales dentro del mismo documento sin requerir otra colección ni uniones.
- **`tags` (Array de strings normalizados):** se almacenan en minúsculas, sin espacios extra y sin duplicados mediante un *setter* en Mongoose, facilitando filtros y agregaciones con `$unwind`.
- **Propiedad virtual `fullName`:** calculada dinámicamente (`firstName + lastName`) sin duplicar almacenamiento en disco.

---

## Índices implementados y justificación

Definidos en [`src/models/contact.model.js`](src/models/contact.model.js):

1. **Índice Único (`idx_contact_email_unique`):** `{ email: 1 }` (`unique: true`)
   - **Justificación:** garantiza la unicidad del correo electrónico a nivel de base de datos (evitando duplicados y condiciones de carrera) y permite búsquedas exactas en `O(log N)` mediante `IXSCAN`.
2. **Índice Compuesto ESR (`idx_contact_category_fav_name`):** `{ category: 1, isFavorite: -1, lastName: 1, firstName: 1 }`
   - **Justificación (Regla Equality - Sort - Range):** cubre el patrón de consulta más frecuente de la libreta (`GET /api/v1/contacts?category=work&isFavorite=true` ordenado alfabéticamente por apellido y nombre). Permite resolver filtro y ordenamiento directamente con el índice (`IXSCAN`), evitando `COLLSCAN` y `SORT` en memoria.
3. **Índice Multikey (`idx_contact_tags_multikey`):** `{ tags: 1 }`
   - **Justificación:** MongoDB indexa cada elemento del arreglo `tags`, acelerando las consultas filtradas por etiqueta (`?tag=mongodb`).
4. **Índice de Texto Ponderado (`idx_contact_text_search`):** `{ firstName: 'text', lastName: 'text', company: 'text', email: 'text' }`
   - **Justificación:** permite búsquedas de texto libre (`?q=TechCorp`) asignando mayor peso a nombre/apellido (`10`) que a empresa (`5`) o correo (`3`).

---

## Estrategia de caché con Redis

La API implementa el patrón **Cache-Aside (Lazy Loading)** en [`src/services/cache.service.js`](src/services/cache.service.js):

1. **Lecturas (`GET /contacts`, `GET /contacts/:id`, `GET /contacts/stats/*`):**
   - Primero consulta Redis usando claves estructuradas (`contacts:list:<filtros>`, `contacts:detail:<id>`, `contacts:stats:<tipo>`).
   - Si existe (*Cache Hit*), devuelve los datos inmediatamente desde Redis con la cabecera **`X-Cache: HIT`**.
   - Si no existe (*Cache Miss*), consulta MongoDB, guarda el resultado serializado en Redis con expiración TTL (`CACHE_TTL_SECONDS`, por defecto `60` segundos) y responde con **`X-Cache: MISS`**.
2. **Escrituras (`POST`, `PUT`, `PATCH`, `DELETE`):**
   - Cualquier modificación en MongoDB invalida automáticamente en Redis el detalle afectado (`contacts:detail:<id>`), las listas (`contacts:list:*`) y las estadísticas (`contacts:stats:*`) usando `SCAN` (no bloqueante, a diferencia de `KEYS *`).
3. **Tolerancia a fallos (*Graceful Degradation*):**
   - Si Redis no está disponible temporalmente, la API registra una advertencia y continúa respondiendo directamente desde MongoDB sin interrumpir el servicio.

---

## Cómo ejecutar el proyecto

### Opción 1: Docker Compose (Recomendada)

Requiere **Docker** y **Docker Compose**. Levanta automáticamente **MongoDB 7**, **Redis 7** y la **API** en un solo comando:

```bash
# 1. Clonar el repositorio
git clone <URL_DEL_REPOSITORIO>
cd ProyectoFinal_MongoDB

# 2. Levantar los servicios (MongoDB + Redis + API)
docker compose up -d --build

# 3. (Opcional) Cargar contactos de prueba
docker compose exec api npm run seed

# 4. (Opcional) Verificar uso real de índices con explain()
docker compose exec api npm run explain
```

La API quedará disponible en:
- **API Base:** `http://localhost:3000/api/v1/contacts`
- **Swagger UI:** `http://localhost:3000/api-docs`
- **Health & Cache Metrics:** `http://localhost:3000/api/v1/health`

Para detener los servicios:

```bash
docker compose down
```

---

### Opción 2: Ejecución local

Requiere **Node.js 20+** y tener instancias locales de **MongoDB** (`27017`) y **Redis** (`6379`) activas.

```bash
# 1. Instalar dependencias
npm install

# 2. Configurar variables de entorno
cp .env.example .env

# 3. Cargar datos iniciales (opcional)
npm run seed

# 4. Iniciar la API en modo desarrollo o producción
npm run dev
# o: npm start
```

---

## Documentación de Endpoints

También puedes probar todos los endpoints de forma interactiva en **`http://localhost:3000/api-docs`** o usando el archivo [`requests.http`](requests.http).

### CRUD de Contactos

| Método | Ruta | Descripción |
| --- | --- | --- |
| `POST` | `/api/v1/contacts` | Crear un contacto |
| `GET` | `/api/v1/contacts` | Listar contactos (`page`, `limit`, `category`, `isFavorite`, `tag`, `city`, `q`, `sortBy`, `order`) |
| `GET` | `/api/v1/contacts/:id` | Obtener contacto por ID (cacheado) |
| `PUT` | `/api/v1/contacts/:id` | Reemplazar contacto completo |
| `PATCH` | `/api/v1/contacts/:id` | Actualizar parcialmente un contacto |
| `PATCH` | `/api/v1/contacts/:id/favorite` | Alternar estado favorito |
| `DELETE` | `/api/v1/contacts/:id` | Eliminar contacto |

### Consultas de Agregación

| Método | Ruta | Pipeline utilizado |
| --- | --- | --- |
| `GET` | `/api/v1/contacts/stats/by-category` | `$group`, `$addToSet`, `$filter`, `$project`, `$sort` — totales, favoritos, promedio de teléfonos y empresas únicas por categoría |
| `GET` | `/api/v1/contacts/stats/tags?limit=10` | `$match`, `$unwind`, `$group`, `$slice`, `$sort`, `$limit` — ranking de etiquetas más utilizadas |
| `GET` | `/api/v1/contacts/stats/summary` | `$facet` — resumen general, top 5 ciudades y conteo por tipo de teléfono en una sola consulta |

### Sistema y Caché

| Método | Ruta | Descripción |
| --- | --- | --- |
| `GET` | `/api/v1/health` | Estado de MongoDB, Redis y métricas de caché |
| `GET` | `/api/v1/cache/stats` | Hits, misses, hit-rate e invalidaciones de Redis |
| `DELETE` | `/api/v1/cache` | Limpiar caché manualmente |

### Ejemplos rápidos con `curl`

```bash
# Crear un contacto
curl -X POST http://localhost:3000/api/v1/contacts \
  -H "Content-Type: application/json" \
  -d '{
    "firstName": "Laura",
    "lastName": "Sánchez",
    "email": "laura.sanchez@example.com",
    "phones": [{ "label": "mobile", "number": "+1-809-555-0190", "isPrimary": true }],
    "address": { "city": "Santo Domingo", "country": "República Dominicana" },
    "category": "work",
    "tags": ["vip", "mongodb"],
    "company": "DataLabs",
    "isFavorite": true
  }'

# Verificar caché Redis (observa el header X-Cache: MISS en la 1ra llamada y HIT en la 2da)
curl -i "http://localhost:3000/api/v1/contacts?category=work"
curl -i "http://localhost:3000/api/v1/contacts?category=work"

# Consultar agregaciones
curl http://localhost:3000/api/v1/contacts/stats/by-category
curl http://localhost:3000/api/v1/contacts/stats/tags?limit=5
curl http://localhost:3000/api/v1/contacts/stats/summary
```

---

## Pruebas automatizadas y verificación de índices

La suite de pruebas utiliza **`mongodb-memory-server`** (instancia real de MongoDB en memoria con índices y agregaciones reales) y un cliente Redis en memoria para verificar el flujo completo de caché e invalidación sin depender de servicios externos:

```bash
npm test
```

Para inspeccionar el plan de ejecución (`IXSCAN` vs `COLLSCAN`) contra tu instancia de MongoDB configurada en `.env`:

```bash
npm run explain
```
