# The Gamer Shop ERP

ERP web interno para operar The Gamer Shop con enfoque multi-local, permisos granulares, módulos operativos/financieros, trazabilidad y despliegue productivo.

## Stack
- Next.js 16 (App Router) + React + TypeScript
- Tailwind CSS
- PostgreSQL
- Prisma ORM
- JWT + bcrypt
- Docker + Docker Compose

## Requisitos
- Node.js 22+
- npm
- PostgreSQL local o Docker

## Configuración local
1. Copiar variables:
   - `cp apps/web/.env.example apps/web/.env` (en Windows PowerShell: `Copy-Item apps/web/.env.example apps/web/.env`)
2. Instalar dependencias:
   - `cd apps/web`
   - `npm install`
3. Generar cliente prisma:
   - `npm run db:generate`
4. Crear esquema DB:
   - `npm run db:push`
5. Cargar seed:
   - `npm run db:seed`
6. Iniciar app:
   - `npm run dev`

## Credenciales de desarrollo
- Admin global:
  - Email: `admin@thegamershop.local`
  - Password: `Admin1234!`
- Usuario operador:
  - Email: `lucia@thegamershop.local`
  - Password: `User1234!`

## Docker (local o producción simple)
Desde la raíz:
- `docker compose up -d --build`

Servicios:
- App web: `http://localhost:3000`
- PostgreSQL: `localhost:5432`

## Módulos incluidos
1. Dashboard principal
2. Avisos operativos
3. Sueldos y gastos por empleado
4. Pagos recurrentes
5. Tarjetas y extensiones
6. Tenencias por banco
7. Facturación mensual
8. Compras rápidas
9. Solicitudes de presupuesto
10. Solicitudes de compra
11. Solicitudes de factura
12. Usuarios / roles / permisos / locales
13. Chats internos
14. Solicitudes de envío
15. Auditoría
16. Notificaciones internas
17. Adjuntos

## Migraciones
Este proyecto parte con `db push` para bootstrap rápido. Para entorno productivo:
1. Crear migración:
   - `npm run db:migrate -- --name init`
2. Aplicar en deploy:
   - `npx prisma migrate deploy`

## Deploy recomendado
- Vercel (web) + PostgreSQL administrado (Railway/Neon/Supabase/RDS)
- o VPS/Render con Docker Compose

Variables mínimas en producción:
- `DATABASE_URL`
- `JWT_SECRET`
- `UPLOAD_DRIVER` (`local` / `s3`)

## Arquitectura
Ver `docs/architecture.md`.
