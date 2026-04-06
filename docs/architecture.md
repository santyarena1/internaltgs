# The Gamer Shop ERP - Arquitectura

## A) Arquitectura elegida y por qué
- Se implementa **Next.js fullstack (App Router + Route Handlers + Server Actions)** para arrancar rápido en localhost y mantener una base deployable sin re-arquitectura.
- Se usa una **estructura por dominios** y una capa `lib` para autenticación, permisos, auditoría, formateos y acceso a datos.
- **PostgreSQL + Prisma** como núcleo persistente, con esquema normalizado, enums, índices y soft delete donde aporta.
- **RBAC + permisos granulares** por módulo/acción con overrides por usuario.
- **Aislamiento por local/sucursal** en modelo de datos y reglas de acceso.
- **Uploads desacoplados**: driver local hoy, preparado para reemplazar por S3/Cloudinary.
- Preparado para escalar a backend separado (NestJS) sin romper UI porque las reglas quedan en capa server clara.

## B) Modelo de datos (resumen)
- Núcleo seguridad: `User`, `Role`, `Permission`, `RolePermission`, `UserPermission`, `Branch`, `UserBranch`.
- Operativo: `Notice`, `NoticeComment`, `Attachment`.
- RRHH/finanzas: `Employee`, `EmployeePayroll`, `EmployeeAdjustment`, `RecurrentPayment`, `RecurrentPaymentRun`, `Card`, `CardMonthlySummary`, `BankAccount`, `MonthlyHolding`, `BillingRecord`, `QuickPurchase`.
- Solicitudes: `BudgetRequest`, `BudgetResponse`, `PurchaseRequest`, `PurchaseRequestItem`, `InvoiceRequest`, `InvoiceRequestItem`, `ShippingRequest`, `ShippingRequestItem`, `ShippingConfirmation`.
- Comunicación interna: `Conversation`, `ConversationParticipant`, `Message`, `ReadReceipt`.
- Transversal: `Notification`, `AuditLog`.

## C) Estructura de carpetas
- `apps/web/src/app`: rutas, páginas, server actions.
- `apps/web/src/components`: shell, tablas y componentes reutilizables.
- `apps/web/src/lib`: auth, prisma, permisos, utilidades.
- `apps/web/prisma`: `schema.prisma`, `seed.ts`.
- `docs`: decisiones de arquitectura y roadmap.
- raíz: `docker-compose.yml`.

## D) Rutas/pantallas
- `/login`
- `/` dashboard principal
- `/avisos`
- `/sueldos`
- `/pagos-recurrentes`
- `/tarjetas`
- `/tenencias`
- `/facturacion`
- `/compras-rapidas`
- `/presupuestos`
- `/solicitudes-compra`
- `/solicitudes-factura`
- `/usuarios`
- `/chats`
- `/envios`
- `/notificaciones`
- `/auditoria`

## E) Plan de implementación
1. Base técnica: scaffold, Prisma, auth, middleware, layout, navegación.
2. Seguridad: RBAC, permisos por acción, local selector y restricciones backend.
3. Módulos: lista + detalle + alta + filtros + estados para los 17 módulos.
4. Transversal: notificaciones, auditoría, adjuntos desacoplados, exportación.
5. Datos iniciales: 2 locales, admin global, usuarios, muestras por módulo.
6. Operación: Docker, `.env.example`, scripts de migración/seed y README.
