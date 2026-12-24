# Social Panel — Plataforma de Pedidos y Motor de Simulación

Plataforma desacoplada para gestión de pedidos, catálogo de servicios, pagos de prueba y procesamiento asíncrono mediante un **Mock Fulfillment Engine** (entorno de desarrollo y pruebas, sin automatización de cuentas de Instagram).

## Arquitectura

- `web/` — Next.js (App Router) + TypeScript + Tailwind CSS
- `api/` — NestJS + TypeScript + Prisma + PostgreSQL + Zod + JWT
- `workers/mock-fulfillment/` — Espacio reservado para desacoplar el worker de BullMQ en un proceso independiente (Etapa 3)
- `docker-compose.yml` — PostgreSQL 16 + Redis 7 con volúmenes persistentes y healthchecks

## Puesta en marcha local (Etapa 1)

1. **Inicia Docker Desktop** y levanta PostgreSQL y Redis:
   ```bash
   docker compose up -d
   ```

2. **Aplica migraciones y carga datos iniciales** (admin, cliente demo y catálogo inicial):
   ```bash
   cd api
   npx prisma migrate dev --name init
   npm run prisma:seed
   ```

3. **Arranca el backend (puerto 4000)**:
   ```bash
   cd api
   npm run start:dev
   ```

4. **Arranca el frontend (puerto 3000)**:
   ```bash
   cd web
   npm run dev
   ```

## Cuentas de prueba (después de `prisma:seed`)

- **Admin:** `admin@socialpanel.local` / `Admin1234!`
- **Cliente:** `demo@socialpanel.local` / `Cliente1234!`

## Progreso por etapas

- [x] **Etapa 1:** Base del proyecto (Docker, PostgreSQL/Prisma, NestJS + Auth JWT, Next.js + Tailwind)
- [ ] **Etapa 2:** Sistema de pedidos y catálogo
- [ ] **Etapa 3:** Proveedor de simulación (Redis + BullMQ)
- [ ] **Etapa 4:** Checkout de pruebas y webhooks firmados
- [ ] **Etapa 5:** Dashboard y panel administrativo
- [ ] **Etapa 6:** Pruebas de seguridad y despliegue
