import { notFound, redirect } from "next/navigation";
import { format } from "date-fns";
import type { Prisma } from "@prisma/client";
import { Sidebar } from "@/components/shell";
import { RecurrentPaymentsPanel } from "@/components/recurrent-payments-panel";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { currentPeriod, formatARS } from "@/lib/format";
import { buildWhatsAppUrl, OPERATIONAL_WHATSAPP_PRESETS } from "@/lib/whatsapp";
import { OperationalWhatsAppActions } from "@/components/shipping-whatsapp-actions";
import { CardTarjetasDetailModal, type TarjetaModalCard } from "@/components/card-tarjetas-detail-modal";
import { createRecord, updateRecord } from "./actions";

const MODULE_TITLES: Record<string, { title: string; description: string }> = {
  avisos: {
    title: "Avisos de pedidos / comunicación operativa",
    description:
      "Avisos tipo chat con formato: N° de pedido, texto y teléfono del cliente. Acciones rápidas WhatsApp para avisar que el pedido está listo.",
  },
  sueldos: {
    title: "Sueldos y gastos por empleado",
    description: "Liquidaciones mensuales, aumentos, deudas/descuentos y formas de pago (solo admin).",
  },
  "pagos-recurrentes": {
    title: "Pagos recurrentes",
    description: "Control mensual de proveedores recurrentes y alertas de pagos pendientes.",
  },
  tarjetas: {
    title: "Resumen de tarjetas y extensiones",
    description:
      "Por tarjeta y período: consumos, reparto por persona (empleados como en Sueldos), pagado y saldo. El detalle se abre en un modal.",
  },
  tenencias: {
    title: "Tenencias mensuales por banco",
    description: "Saldos de cierre por cuenta, comparativa mensual y consolidados por moneda.",
  },
  facturacion: {
    title: "Facturación mensual resumida",
    description: "Carga de facturado total e IVA (10.5% y 21%) por local o consolidado.",
  },
  "compras-rapidas": {
    title: "Compras rápidas / recordatorio",
    description: "Checklist operativo de compras con estado de pago y carga en sistema.",
  },
  presupuestos: {
    title: "Solicitudes de presupuesto",
    description: "Solicitud, respuesta con adjuntos y envío por WhatsApp al cliente.",
  },
  "solicitudes-compra": {
    title: "Solicitudes de compra",
    description: "Cabecera + ítems con estado independiente por línea.",
  },
  "solicitudes-factura": {
    title: "Solicitudes de facturas específicas",
    description: "Bandeja de solicitudes con datos fiscales y detalle de productos.",
  },
  usuarios: {
    title: "Gestión de usuarios / roles / permisos / locales",
    description: "RBAC con permisos granulares por módulo y acción.",
  },
  chats: {
    title: "Chats internos",
    description: "Mensajería 1 a 1 y grupal con adjuntos, leído/no leído y notificaciones.",
  },
  envios: {
    title: "Solicitudes de envío de pedidos",
    description: "Seguimiento de envíos con estado, timeline y confirmaciones.",
  },
  auditoria: {
    title: "Auditoría y trazabilidad",
    description: "Registro de acciones críticas con metadata antes/después.",
  },
  notificaciones: {
    title: "Notificaciones internas",
    description: "Campanita, listado y marcado leído/no leído para eventos del ERP.",
  },
};

type StatusOption = { value: string; label: string };
const STATUS_OPTIONS: Record<string, StatusOption[]> = {
  avisos: [
    { value: "PENDING", label: "Pendiente" },
    { value: "IN_PROGRESS", label: "En proceso" },
    { value: "RESOLVED", label: "Resuelto" },
    { value: "ARCHIVED", label: "Archivado" },
  ],
  sueldos: [
    { value: "PENDING", label: "Pendiente" },
    { value: "PARTIAL", label: "Parcial" },
    { value: "PAID", label: "Pagado" },
  ],
  "pagos-recurrentes": [
    { value: "ACTIVE", label: "Activo" },
    { value: "INACTIVE", label: "Inactivo" },
  ],
  tenencias: [{ value: "CERRADO", label: "Cargado" }],
  facturacion: [{ value: "CARGADO", label: "Cargado" }],
  "compras-rapidas": [
    { value: "PENDING", label: "Pendiente" },
    { value: "PAID", label: "Pagado" },
  ],
  presupuestos: [
    { value: "PENDING", label: "Pendiente" },
    { value: "QUOTING", label: "En cotización" },
    { value: "ANSWERED", label: "Respondido" },
    { value: "SENT_TO_CLIENT", label: "Enviado al cliente" },
    { value: "CLOSED", label: "Cerrado" },
    { value: "CANCELED", label: "Cancelado" },
  ],
  "solicitudes-compra": [
    { value: "PENDING", label: "Pendiente" },
    { value: "IN_PROGRESS", label: "En proceso" },
    { value: "CLOSED", label: "Cerrada" },
    { value: "CANCELED", label: "Cancelada" },
  ],
  "solicitudes-factura": [
    { value: "PENDING", label: "Pendiente" },
    { value: "IN_PROGRESS", label: "En proceso" },
    { value: "ISSUED", label: "Emitida" },
    { value: "REJECTED", label: "Rechazada" },
    { value: "CANCELED", label: "Cancelada" },
  ],
  usuarios: [
    { value: "ACTIVE", label: "Activo" },
    { value: "INACTIVE", label: "Inactivo" },
  ],
  chats: [{ value: "ACTIVO", label: "Activo" }],
  envios: [
    { value: "PENDING", label: "Pendiente" },
    { value: "COORDINATING", label: "Coordinando" },
    { value: "CONFIRMED", label: "Confirmado" },
    { value: "DISPATCHED", label: "Despachado" },
    { value: "CANCELED", label: "Cancelado" },
  ],
  auditoria: [{ value: "LOG", label: "Log" }],
  notificaciones: [
    { value: "UNREAD", label: "No leída" },
    { value: "READ", label: "Leída" },
  ],
};

function statusLabel(modulo: string, status: string) {
  const found = STATUS_OPTIONS[modulo]?.find((s) => s.value === status);
  return found?.label ?? status;
}

function normalizeStatus(status: string) {
  const s = status.toUpperCase();
  if (["PENDING", "UNREAD"].includes(s)) return "pending";
  if (["IN_PROGRESS", "QUOTING", "COORDINATING", "PARTIAL"].includes(s)) return "in_progress";
  if (["RESOLVED", "PAID", "CLOSED", "DISPATCHED", "ISSUED", "READ", "CARGADO", "CERRADO", "ACTIVO", "ACTIVE", "LOG"].includes(s)) return "done";
  if (["CANCELED", "REJECTED", "ARCHIVED", "INACTIVE"].includes(s)) return "closed";
  return "other";
}

function buildModuleSearchString(query: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") continue;
    params.set(key, value);
  }
  return params.toString();
}

/** Conserva filtros actuales; `patch` con `null` borra la clave (ej. cerrar edición o detalle). */
function modulePath(
  modulo: string,
  query: Record<string, string | undefined>,
  patch?: Record<string, string | null | undefined>,
) {
  const merged: Record<string, string | undefined> = { ...query };
  if (patch) {
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === undefined || v === "") delete merged[k];
      else merged[k] = v;
    }
  }
  const qs = buildModuleSearchString(merged);
  return qs ? `/${modulo}?${qs}` : `/${modulo}`;
}

export default async function GenericModulePage({
  params,
  searchParams,
}: {
  params: Promise<{ modulo: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { modulo } = await params;
  const query = await searchParams;
  const moduleConfig = MODULE_TITLES[modulo];
  if (!moduleConfig) notFound();
  const permissionBase = ({
    avisos: "notices",
    sueldos: "payroll",
    "pagos-recurrentes": "recurrent",
    tarjetas: "cards",
    tenencias: "holdings",
    facturacion: "billing",
    "compras-rapidas": "quick-purchases",
    presupuestos: "budgets",
    "solicitudes-compra": "purchase-requests",
    "solicitudes-factura": "invoice-requests",
    usuarios: "users",
    chats: "chat",
    envios: "shipping",
    auditoria: "audit",
    notificaciones: "notifications",
  } as const)[modulo];
  const statusOptions = STATUS_OPTIONS[modulo] ?? [];

  if (!can(user as never, `${permissionBase}.view`)) {
    return (
      <main className="min-h-screen flex">
        <Sidebar />
        <section className="flex-1 min-w-0 overflow-y-auto p-6">
          <div className="card p-6">No tenés permisos para ver este módulo.</div>
        </section>
      </main>
    );
  }

  const q = query.q?.toLowerCase() ?? "";
  const statusFilter = query.estado ?? "";
  const isCreating = query.nuevo === "1";
  const isRecurrentModule = modulo === "pagos-recurrentes";
  const selectedBranch = query.local ?? "all";
  const userBranchIds = user.branches.map((b) => b.branchId);
  const branchIds =
    user.role.key === "admin"
      ? selectedBranch === "all"
        ? undefined
        : [selectedBranch]
      : userBranchIds;
  const branchWhere = branchIds?.length ? { in: branchIds } : undefined;

  const y = new Date().getFullYear();
  const defaultDesde = `${y}-01`;
  const defaultHasta = format(new Date(), "yyyy-MM");
  function parseMonthParam(s: string | undefined, fallback: string) {
    const t = String(s ?? "").trim();
    return /^\d{4}-\d{2}$/.test(t) ? t : fallback;
  }
  let desde = parseMonthParam(query.desde, defaultDesde);
  let hasta = parseMonthParam(query.hasta, defaultHasta);
  if (desde > hasta) {
    const t = desde;
    desde = hasta;
    hasta = t;
  }

  const branches = await prisma.branch.findMany({ where: { isActive: true } });
  const roles = await prisma.role.findMany();
  const employees = await prisma.employee.findMany({ where: { deletedAt: null } });

  const cardPeriod =
    modulo === "tarjetas"
      ? /^\d{4}-\d{2}$/.test(String(query.periodo ?? "").trim())
        ? String(query.periodo).trim()
        : format(new Date(), "yyyy-MM")
      : "";

  let rows: ModuleRow[];
  let tarjetasModalCards: TarjetaModalCard[] = [];
  if (modulo === "tarjetas") {
    const t = await loadTarjetasModule(cardPeriod, q);
    rows = t.moduleRows;
    tarjetasModalCards = t.modalCards;
  } else {
    rows = await getRows(modulo, q, statusFilter, branchIds);
  }

  const recurrentSerial =
    isRecurrentModule && !(branchIds !== undefined && branchIds.length === 0)
      ? (
          await prisma.recurrentPayment.findMany({
            where: {
              deletedAt: null,
              ...(q ? { providerName: { contains: q, mode: "insensitive" } } : {}),
              ...(branchWhere ? { branchId: branchWhere } : {}),
            },
            include: { runs: { orderBy: { period: "desc" } } },
            orderBy: { providerName: "asc" },
          })
        ).map((p) => ({
          id: p.id,
          providerName: p.providerName,
          category: p.category,
          productService: p.productService,
          dueDayFrom: p.dueDayFrom,
          dueDayTo: p.dueDayTo,
          isActive: p.isActive,
          runs: p.runs.map((r) => ({
            id: r.id,
            period: r.period,
            amountPreviousMonth: r.amountPreviousMonth?.toString() ?? null,
            amountDue: r.amountDue?.toString() ?? null,
            amountCurrent: r.amountCurrent.toString(),
            status: r.status,
            paymentDate: r.paymentDate?.toISOString() ?? null,
            paymentMethod: r.paymentMethod,
          })),
        }))
      : [];
  const recurrentCategories =
    isRecurrentModule
      ? await prisma.recurrentCategory.findMany({ orderBy: { name: "asc" } })
      : [];

  if (isRecurrentModule) {
    return (
      <main className="min-h-screen flex">
        <Sidebar />
        <section className="flex-1 min-w-0 overflow-y-auto p-6">
          <section className="space-y-4">
            <header className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-semibold">{moduleConfig.title}</h1>
                <p className="text-zinc-400 text-sm">{moduleConfig.description}</p>
              </div>
              {user.role.key === "admin" && (
                <form className="flex items-center gap-2">
                  <label className="text-sm text-zinc-300">Local:</label>
                  <select
                    name="local"
                    defaultValue={selectedBranch}
                    className="rounded-lg bg-zinc-950 border border-zinc-700 p-2 text-sm"
                  >
                    <option value="all">Todos</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                  <button className="rounded-lg border border-zinc-700 px-3 py-2 text-sm">Aplicar</button>
                </form>
              )}
            </header>

            <article className="card p-4 space-y-3">
              <h2 className="font-semibold">Nuevo pago recurrente</h2>
              <form action={createRecord.bind(null, modulo)} className="grid gap-2 md:grid-cols-2">
                <input
                  type="hidden"
                  name="redirectTo"
                  value={`/${modulo}${selectedBranch !== "all" ? `?local=${selectedBranch}` : ""}`}
                />
                {user.role.key === "admin" && (
                  <select
                    name="branchId"
                    defaultValue={selectedBranch === "all" ? branches[0]?.id : selectedBranch}
                    className="rounded-lg bg-zinc-950 border border-zinc-700 p-2"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  name="providerName"
                  required
                  placeholder="Proveedor (ej: AYSA)"
                  className="rounded-lg bg-zinc-950 border border-zinc-700 p-2"
                />
                <input
                  name="newCategory"
                  placeholder="Nueva categoría (opcional)"
                  className="rounded-lg bg-zinc-950 border border-zinc-700 p-2"
                />
                <select name="category" className="rounded-lg bg-zinc-950 border border-zinc-700 p-2">
                  {([...
                    new Set([
                      ...recurrentSerial.map((r) => r.category),
                      ...recurrentCategories.map((c) => c.name),
                      "Servicios",
                      "Impuestos",
                      "Alquiler",
                      "Software",
                      "General",
                    ])
                  ]).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  name="productService"
                  placeholder="Producto/servicio"
                  className="rounded-lg bg-zinc-950 border border-zinc-700 p-2"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    name="dueDayFrom"
                    type="number"
                    min={1}
                    max={31}
                    defaultValue={1}
                    placeholder="Día desde"
                    className="rounded-lg bg-zinc-950 border border-zinc-700 p-2"
                  />
                  <input
                    name="dueDayTo"
                    type="number"
                    min={1}
                    max={31}
                    defaultValue={10}
                    placeholder="Día hasta"
                    className="rounded-lg bg-zinc-950 border border-zinc-700 p-2"
                  />
                </div>
                <select
                  name="status"
                  defaultValue="ACTIVE"
                  className="rounded-lg bg-zinc-950 border border-zinc-700 p-2"
                >
                  <option value="ACTIVE">Activo</option>
                  <option value="INACTIVE">Inactivo</option>
                </select>
                <button className="rounded-lg bg-red-600 hover:bg-red-500 p-2 font-medium">
                  Crear recurrente
                </button>
              </form>
            </article>

            <RecurrentPaymentsPanel
              payments={recurrentSerial}
              categories={[
                ...new Set([
                  ...recurrentSerial.map((r) => r.category),
                  ...recurrentCategories.map((c) => c.name),
                ]),
              ].filter(Boolean)}
              period={hasta}
              canEdit={can(user as never, "recurrent.edit")}
            />
          </section>
        </section>
      </main>
    );
  }
  const detailId = query.detalle;
  const editId = query.editar;
  const detail = detailId ? rows.find((r) => r.id === detailId) : null;
  const edit = editId ? rows.find((r) => r.id === editId) : null;
  const stats =
    modulo === "tarjetas"
      ? {
          total: rows.length,
          pending: rows.reduce((acc, row) => acc + (row.tarjetaFalta ?? 0), 0),
          inProgress: rows.reduce((acc, row) => acc + (row.tarjetaPersonas ?? 0), 0),
          done: rows.filter((row) => row.tarjetaTieneResumen).length,
          closed: 0,
        }
      : rows.reduce(
          (acc, row) => {
            acc.total += 1;
            const category = normalizeStatus(row.status);
            if (category === "pending") acc.pending += 1;
            if (category === "in_progress") acc.inProgress += 1;
            if (category === "done") acc.done += 1;
            if (category === "closed") acc.closed += 1;
            return acc;
          },
          { total: 0, pending: 0, inProgress: 0, done: 0, closed: 0 },
        );

  return (
    <main className="min-h-screen flex">
      <Sidebar />
      <section className="flex-1 min-w-0 overflow-y-auto p-6">
        <section className="space-y-4">
          <header className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-semibold">{moduleConfig.title}</h1>
              <p className="text-zinc-400 text-sm">{moduleConfig.description}</p>
            </div>
            {user.role.key === "admin" && (
              <form className="flex items-center gap-2">
                <label className="text-sm text-zinc-300">Local:</label>
                <select
                  name="local"
                  defaultValue={selectedBranch}
                  className="rounded-lg bg-zinc-950 border border-zinc-700 p-2 text-sm"
                >
                  <option value="all">Todos</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <button className="rounded-lg border border-zinc-700 px-3 py-2 text-sm">Aplicar</button>
              </form>
            )}
            {isCreating ? (
              <a
                href={`/${modulo}${selectedBranch !== "all" ? `?local=${selectedBranch}` : ""}`}
                className="rounded-lg border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800"
              >
                Cerrar formulario
              </a>
            ) : (
              <a
                href={`/${modulo}?nuevo=1${selectedBranch !== "all" ? `&local=${selectedBranch}` : ""}`}
                className="rounded-lg bg-red-600 hover:bg-red-500 px-3 py-2 text-sm font-medium"
              >
                Crear nuevo
              </a>
            )}
          </header>

          {modulo !== "pagos-recurrentes" && modulo !== "tarjetas" && (
            <div className="grid md:grid-cols-5 gap-3">
              <article className="card p-3">
                <p className="text-xs text-zinc-400">Total</p>
                <p className="text-xl font-semibold">{stats.total}</p>
              </article>
              <article className="card p-3">
                <p className="text-xs text-zinc-400">Pendientes</p>
                <p className="text-xl font-semibold text-amber-300">{stats.pending}</p>
              </article>
              <article className="card p-3">
                <p className="text-xs text-zinc-400">En proceso</p>
                <p className="text-xl font-semibold text-blue-300">{stats.inProgress}</p>
              </article>
              <article className="card p-3">
                <p className="text-xs text-zinc-400">Completadas</p>
                <p className="text-xl font-semibold text-emerald-300">{stats.done}</p>
              </article>
              <article className="card p-3">
                <p className="text-xs text-zinc-400">Cerradas</p>
                <p className="text-xl font-semibold text-zinc-300">{stats.closed}</p>
              </article>
            </div>
          )}

          {modulo === "tarjetas" && (
            <div className="grid gap-3 md:grid-cols-4">
              <article className="card p-3">
                <p className="text-xs text-zinc-400">Tarjetas</p>
                <p className="text-xl font-semibold">{stats.total}</p>
              </article>
              <article className="card p-3">
                <p className="text-xs text-zinc-400">Con resumen en el período</p>
                <p className="text-xl font-semibold text-emerald-300">{stats.done}</p>
              </article>
              <article className="card p-3">
                <p className="text-xs text-zinc-400">Líneas por persona</p>
                <p className="text-xl font-semibold text-blue-300">{stats.inProgress}</p>
              </article>
              <article className="card p-3">
                <p className="text-xs text-zinc-400">Falta cobrar (personas)</p>
                <p className="text-xl font-semibold text-amber-200">{formatARS(stats.pending)}</p>
              </article>
            </div>
          )}

          <div className="card p-4">
            <form method="get" className="grid gap-3 md:grid-cols-4">
              <input name="q" placeholder="Buscar..." defaultValue={query.q ?? ""} className="rounded-lg bg-zinc-950 border border-zinc-700 p-2 text-sm" />
              {modulo !== "tarjetas" && statusOptions.length > 0 ? (
                <select name="estado" defaultValue={query.estado ?? ""} className="rounded-lg bg-zinc-950 border border-zinc-700 p-2 text-sm">
                  <option value="">Todos los estados</option>
                  {statusOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              ) : null}
              {user.role.key === "admin" && (
                <select name="local" defaultValue={selectedBranch} className="rounded-lg bg-zinc-950 border border-zinc-700 p-2 text-sm">
                  <option value="all">Todos los locales</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              )}
              <input name="periodo" placeholder="Período (YYYY-MM)" defaultValue={query.periodo ?? currentPeriod()} className="rounded-lg bg-zinc-950 border border-zinc-700 p-2 text-sm" />
              <button className="rounded-lg border border-zinc-700 px-3 py-2">Filtrar</button>
            </form>
          </div>

          <div className="grid gap-4 lg:grid-cols-1">
            <article className={`card p-4 ${isCreating ? "order-2" : "order-1"}`}>
              <h2 className="font-semibold mb-3">Listado</h2>
              <div className="rounded-lg border border-zinc-800 overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-zinc-900 text-zinc-300">
                    <tr>
                      <th className="text-left p-2">
                        {modulo === "avisos"
                          ? "Enviado por"
                          : modulo === "pagos-recurrentes"
                            ? "Proveedor"
                            : modulo === "tarjetas"
                              ? "Tarjeta"
                              : "ID"}
                      </th>
                      <th className="text-left p-2">
                        {modulo === "avisos"
                          ? "N° pedido / aviso"
                          : modulo === "pagos-recurrentes"
                            ? "Categoría"
                            : modulo === "tarjetas"
                              ? "Identificador"
                              : "Título"}
                      </th>
                      {modulo === "avisos" && <th className="text-left p-2">Teléfono cliente</th>}
                      {modulo !== "tarjetas" && <th className="text-left p-2">Estado</th>}
                      {modulo === "tarjetas" && (
                        <>
                          <th className="text-left p-2">Titular</th>
                          <th className="text-left p-2">Personas</th>
                          <th className="text-left p-2">Falta pagar</th>
                        </>
                      )}
                      <th className="text-left p-2">
                        {modulo === "avisos" ? "—" : modulo === "tarjetas" ? "Total ARS período" : "Monto"}
                      </th>
                      {modulo === "avisos" && <th className="text-left p-2">WhatsApp</th>}
                      <th className="text-left p-2">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id} className="border-t border-zinc-800">
                        <td className="p-2">
                          {modulo === "avisos"
                            ? (row.senderName ?? "Usuario no identificado")
                            : modulo === "pagos-recurrentes" || modulo === "tarjetas"
                              ? row.title
                              : row.id.slice(0, 6)}
                        </td>
                        <td className="p-2">
                          {modulo === "avisos"
                            ? (row.orderRef ?? row.title)
                            : modulo === "pagos-recurrentes"
                              ? row.description
                              : row.title}
                        </td>
                        {modulo === "avisos" && (
                          <td className="p-2 text-zinc-300">{row.clientPhone ?? "—"}</td>
                        )}
                        {modulo !== "tarjetas" && (
                          <td className="p-2">
                            <span className="badge border-zinc-700">{statusLabel(modulo, row.status)}</span>
                          </td>
                        )}
                        {modulo === "tarjetas" && (
                          <>
                            <td className="p-2 text-zinc-300">{row.tarjetaTitular ?? "—"}</td>
                            <td className="p-2 text-zinc-200">{row.tarjetaPersonas ?? 0}</td>
                            <td className="p-2 text-amber-200">{formatARS(row.tarjetaFalta ?? 0)}</td>
                          </>
                        )}
                        <td className="p-2">{modulo === "avisos" ? "—" : formatARS(row.amount ?? 0)}</td>
                        {modulo === "avisos" && (
                          <td className="p-2">
                            {row.clientPhone ? (
                              <a
                                href={buildWhatsAppUrl(
                                  row.clientPhone,
                                  OPERATIONAL_WHATSAPP_PRESETS[0].getText(row.orderRef ?? row.title),
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-emerald-400 hover:text-emerald-300 text-sm font-medium"
                              >
                                Avisar listo
                              </a>
                            ) : (
                              <span className="text-zinc-500">—</span>
                            )}
                          </td>
                        )}
                        <td className="p-2 space-x-3">
                          {modulo === "sueldos" ? (
                            <a href={row.profileHref ?? "#"} className="text-emerald-400 hover:text-emerald-300">
                              Ver ficha
                            </a>
                          ) : modulo === "tarjetas" ? (
                            <a
                              href={
                                detailId === row.id
                                  ? modulePath(modulo, query, { detalle: null })
                                  : modulePath(modulo, query, { detalle: row.id })
                              }
                              className="text-red-400 hover:text-red-300"
                            >
                              {detailId === row.id ? "Cerrar modal" : "Detalle"}
                            </a>
                          ) : (
                            <>
                              <a
                                href={
                                  detailId === row.id
                                    ? modulePath(modulo, query, { detalle: null })
                                    : modulePath(modulo, query, { detalle: row.id })
                                }
                                className="text-red-400"
                              >
                                {detailId === row.id ? "Ocultar detalle" : "Detalle"}
                              </a>
                              <a href={modulePath(modulo, query, { editar: row.id })} className="text-zinc-300">
                                Editar
                              </a>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>

            {isCreating && (
              <article className="card p-4 space-y-4 order-1">
                <h2 className="font-semibold">Creación</h2>
                <form action={createRecord.bind(null, modulo)} className="space-y-2">
                  <input type="hidden" name="redirectTo" value={modulePath(modulo, query, { nuevo: null })} />
                  {user.role.key === "admin" && (
                    <select name="branchId" defaultValue={selectedBranch === "all" ? branches[0]?.id : selectedBranch} className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2">
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {modulo === "avisos" && (
                    <>
                      <p className="text-xs text-zinc-500">
                        Comunicación operativa: cargá el pedido, el texto y el teléfono del cliente para avisarle por WhatsApp cuando corresponda.
                      </p>
                      <input name="orderNumber" placeholder="N° de pedido" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <textarea name="noticeDescription" required placeholder="Observación o descripción del aviso" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2 min-h-[96px]" />
                      <input name="clientPhone" placeholder="Teléfono del cliente (ej: 11 2345-6789)" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="noticeType" placeholder="Tipo (ej: pedido realizado, retiro, consulta)" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="noticeTitle" placeholder="Título alternativo (solo si no cargás N° pedido)" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <select name="priority" defaultValue="MEDIUM" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2">
                        <option value="LOW">Baja</option>
                        <option value="MEDIUM">Media</option>
                        <option value="HIGH">Alta</option>
                        <option value="URGENT">Urgente</option>
                      </select>
                    </>
                  )}
                  {modulo === "sueldos" && (
                    <>
                      <select name="employeeId" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2">
                        {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.firstName} {emp.lastName}</option>)}
                      </select>
                      <input name="period" defaultValue={currentPeriod()} placeholder="Período YYYY-MM" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="baseSalaryPreviousMonth" type="number" step="0.01" placeholder="Sueldo base mes anterior" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="increasePercentage" type="number" step="0.01" placeholder="% aumento" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="calculatedNewSalary" type="number" step="0.01" placeholder="Sueldo nuevo calculado (opcional)" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="manualFinalSalary" type="number" step="0.01" placeholder="Sueldo final manual (opcional)" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="paymentDate" type="date" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <select name="paymentMethod" defaultValue="TRANSFER" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2">
                        <option value="CASH">Efectivo</option>
                        <option value="TRANSFER">Transferencia</option>
                        <option value="MIXED">Mixto</option>
                        <option value="OTHER">Otro</option>
                      </select>
                      <input name="adjustmentAmount" type="number" step="0.01" placeholder="Deuda/consumo/descuento (opcional)" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <select name="adjustmentType" defaultValue="DEBT" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2">
                        <option value="DEBT">Deuda</option>
                        <option value="CONSUMPTION">Consumo</option>
                        <option value="DISCOUNT">Descuento</option>
                        <option value="ADVANCE">Anticipo</option>
                        <option value="CORPORATE_CARD">Tarjeta corporativa</option>
                        <option value="OTHER">Otro</option>
                      </select>
                      <input name="adjustmentDescription" placeholder="Descripción deuda/consumo" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                    </>
                  )}
                  {modulo === "pagos-recurrentes" && (
                    <>
                      <input name="providerName" required placeholder="Proveedor (ej: AYSA)" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="category" placeholder="Categoría" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="productService" placeholder="Producto/servicio" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <textarea name="description" placeholder="Observaciones" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                    </>
                  )}
                  {modulo === "tarjetas" && (
                    <>
                      <input name="bank" required placeholder="Banco" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="cardName" required placeholder="Nombre de tarjeta" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <select name="cardType" defaultValue="EXTENSION" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2">
                        <option value="PRIMARY">Titular</option>
                        <option value="EXTENSION">Extensión</option>
                      </select>
                      <input name="mainHolder" placeholder="Titular principal" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="identifier" placeholder="Identificador (últimos 4/alias)" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                    </>
                  )}
                  {modulo === "tenencias" && (
                    <>
                      <input name="entity" required placeholder="Entidad bancaria" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="displayName" required placeholder="Nombre identificatorio" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="accountNumber" placeholder="Número de cuenta" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="cvu" placeholder="CVU" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="alias" placeholder="Alias" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <select name="accountType" defaultValue="CHECKING" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2">
                        <option value="CHECKING">Cuenta corriente</option>
                        <option value="SAVINGS">Caja de ahorro</option>
                        <option value="WALLET">Billetera</option>
                        <option value="OTHER">Otra</option>
                      </select>
                      <select name="currency" defaultValue="ARS" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2">
                        <option value="ARS">ARS</option>
                        <option value="USD">USD</option>
                        <option value="OTHER">Otra</option>
                      </select>
                      <input name="period" defaultValue={currentPeriod()} placeholder="Período YYYY-MM" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="closingBalance" type="number" step="0.01" placeholder="Saldo de cierre" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                    </>
                  )}
                  {modulo === "facturacion" && (
                    <>
                      <input name="period" defaultValue={currentPeriod()} placeholder="Período YYYY-MM" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="totalBilled" type="number" step="0.01" placeholder="Facturado total" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="iva105" type="number" step="0.01" placeholder="IVA 10.5%" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="iva21" type="number" step="0.01" placeholder="IVA 21%" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                    </>
                  )}
                  {modulo === "compras-rapidas" && (
                    <>
                      <input name="provider" required placeholder="Proveedor" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="purchaseAmount" type="number" step="0.01" placeholder="Monto" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <label className="flex items-center gap-2 text-sm"><input name="paid" type="checkbox" /> Pagado</label>
                      <label className="flex items-center gap-2 text-sm"><input name="loadedInManagementSystem" type="checkbox" /> Cargado en sistema de gestión</label>
                    </>
                  )}
                  {modulo === "presupuestos" && (
                    <>
                      <input name="subject" required placeholder="Asunto" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <textarea name="budgetDescription" placeholder="Descripción del presupuesto" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="clientName" placeholder="Nombre cliente" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="clientPhone" placeholder="Teléfono cliente (+54...)" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <select name="priority" defaultValue="MEDIUM" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2">
                        <option value="LOW">Baja</option>
                        <option value="MEDIUM">Media</option>
                        <option value="HIGH">Alta</option>
                        <option value="URGENT">Urgente</option>
                      </select>
                    </>
                  )}
                  {modulo === "solicitudes-compra" && (
                    <>
                      <input name="product" required placeholder="Producto" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="quantity" type="number" placeholder="Cantidad" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="idealPrice" type="number" step="0.01" placeholder="Precio ideal" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <select name="lineStatus" defaultValue="PENDING" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2">
                        <option value="PENDING">Pendiente</option>
                        <option value="CONFIRMED">Confirmada</option>
                        <option value="PARTIALLY_CONFIRMED">Confirmada parcialmente</option>
                        <option value="WILL_NOT_BE_DONE">No se va a realizar</option>
                      </select>
                    </>
                  )}
                  {modulo === "solicitudes-factura" && (
                    <>
                      <input name="orderNumber" required placeholder="N° pedido" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="invoiceType" placeholder="Tipo de factura" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="clientDocument" placeholder="DNI/CUIT/CUIL" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="invoiceAddress" placeholder="Dirección" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="paymentMethod" placeholder="Forma de pago" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="itemProduct" placeholder="Producto" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="itemQuantity" type="number" placeholder="Cantidad" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="itemUnitPrice" type="number" step="0.01" placeholder="Precio unitario" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                    </>
                  )}
                  {modulo === "envios" && (
                    <>
                      <input name="orderNumber" required placeholder="N° de pedido" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="shippingProduct" placeholder="Producto" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="shippingQuantity" type="number" placeholder="Cantidad" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="suggestedPrice" type="number" step="0.01" placeholder="Precio sugerido" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="shippingAddress" placeholder="Dirección" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="postalCode" placeholder="Código postal" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <textarea name="shippingObservation" placeholder="Observaciones (ej: Se despacha en 2hs)" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2 min-h-[88px]" />
                    </>
                  )}
                  {(modulo === "usuarios" || modulo === "chats" || modulo === "notificaciones") && (
                    <>
                      <input name="title" required placeholder="Título / referencia" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <textarea name="description" placeholder="Descripción / observaciones" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                    </>
                  )}
                  {modulo === "usuarios" && (
                    <>
                      <input name="email" type="email" placeholder="Email" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <input name="username" placeholder="Username" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                      <select name="roleId" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2">
                        {roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
                      </select>
                    </>
                  )}
                  {modulo !== "tarjetas" && statusOptions.length > 0 ? (
                    <select name="status" defaultValue={statusOptions[0]?.value ?? ""} className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2">
                      {statusOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  <button className="w-full rounded-lg bg-red-600 hover:bg-red-500 p-2">Crear</button>
                </form>
              </article>
            )}
          </div>

          {edit && (
            <article className="card p-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h2 className="font-semibold">Edición</h2>
                <a
                  href={modulePath(modulo, query, { editar: null })}
                  className="text-sm text-zinc-400 hover:text-zinc-200 shrink-0"
                >
                  Cerrar
                </a>
              </div>
              <form action={updateRecord.bind(null, modulo)} className="grid md:grid-cols-4 gap-2">
                <input type="hidden" name="id" defaultValue={edit.id} />
                <input type="hidden" name="redirectTo" value={modulePath(modulo, query, { editar: null })} />
                {modulo === "avisos" ? (
                  <>
                    <input name="orderNumber" defaultValue={edit.orderRef ?? ""} className="rounded-lg bg-zinc-950 border border-zinc-700 p-2" placeholder="N° pedido" />
                    <input name="clientPhone" defaultValue={edit.clientPhone ?? ""} className="rounded-lg bg-zinc-950 border border-zinc-700 p-2" placeholder="Teléfono cliente" />
                    <input name="noticeTitle" defaultValue={edit.title} className="rounded-lg bg-zinc-950 border border-zinc-700 p-2 md:col-span-2" placeholder="Título" />
                    <textarea name="description" defaultValue={edit.description} className="rounded-lg bg-zinc-950 border border-zinc-700 p-2 md:col-span-4 min-h-[80px]" placeholder="Descripción" />
                  </>
                ) : modulo === "envios" ? (
                  <>
                    <input name="orderNumber" defaultValue={edit.title} className="rounded-lg bg-zinc-950 border border-zinc-700 p-2" placeholder="N° pedido" />
                    <textarea name="generalObservations" defaultValue={edit.description} className="rounded-lg bg-zinc-950 border border-zinc-700 p-2 md:col-span-2 min-h-[80px]" placeholder="Observación" />
                  </>
                ) : (
                  <>
                    <input name="title" defaultValue={edit.title} className="rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                    <input name="description" defaultValue={edit.description} className="rounded-lg bg-zinc-950 border border-zinc-700 p-2" />
                  </>
                )}
                <select name="status" defaultValue={edit.status} className="rounded-lg bg-zinc-950 border border-zinc-700 p-2">
                  {statusOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button className="rounded-lg bg-zinc-100 text-zinc-900 p-2">Guardar cambios</button>
              </form>
            </article>
          )}

          {modulo === "tarjetas" && (
            <CardTarjetasDetailModal
              detailId={detailId ?? null}
              closeHref={modulePath(modulo, query, { detalle: null })}
              period={cardPeriod}
              cards={tarjetasModalCards}
              employees={employees
                .filter((e) =>
                  user.role.key === "admin"
                    ? selectedBranch === "all" || e.branchId === selectedBranch
                    : userBranchIds.includes(e.branchId),
                )
                .map((e) => ({ id: e.id, firstName: e.firstName, lastName: e.lastName, branchId: e.branchId }))}
              branches={branches
                .filter((b) => user.role.key === "admin" || userBranchIds.includes(b.id))
                .map((b) => ({ id: b.id, name: b.name }))}
              canEdit={can(user as never, "cards.edit")}
            />
          )}

          {detail && modulo !== "tarjetas" && (
            <article className="card p-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h2 className="font-semibold">Detalle</h2>
                <a
                  href={modulePath(modulo, query, { detalle: null })}
                  className="text-sm text-zinc-400 hover:text-zinc-200 shrink-0"
                >
                  Cerrar
                </a>
              </div>
              <div className="grid md:grid-cols-2 gap-3">
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3">
                  <p className="text-xs text-zinc-400">Registro</p>
                  <p className="font-semibold">{detail.title}</p>
                  <p className="text-sm text-zinc-400 mt-1">{detail.description || "Sin descripción"}</p>
                </div>
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3">
                  <p className="text-xs text-zinc-400">Estado actual</p>
                  <p className="font-semibold">{statusLabel(modulo, detail.status)}</p>
                  <p className="text-sm text-zinc-400 mt-1">Monto asociado: {formatARS(detail.amount)}</p>
                </div>
              </div>
              {modulo === "avisos" && (
                <div className="mt-4 rounded-lg border border-emerald-900/50 bg-emerald-950/20 p-4">
                  <h3 className="text-sm font-semibold text-emerald-200 mb-2">WhatsApp al cliente (pedido listo)</h3>
                  <OperationalWhatsAppActions
                    orderNumber={detail.orderRef ?? detail.title}
                    clientPhone={detail.clientPhone ?? null}
                  />
                </div>
              )}
              {detail.detailFields.length > 0 && (
                <div className="mt-3 rounded-lg border border-zinc-800 overflow-hidden">
                  <table className="w-full text-sm">
                    <tbody>
                      {detail.detailFields.map((field) => (
                        <tr key={field.label} className="border-t border-zinc-800">
                          <td className="p-2 text-zinc-400 w-56">{field.label}</td>
                          <td className="p-2">{field.value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          )}
        </section>
      </section>
    </main>
  );
}

type ModuleRow = {
  id: string;
  title: string;
  description: string;
  status: string;
  amount: number;
  detailFields: { label: string; value: string }[];
  senderName?: string;
  clientPhone?: string | null;
  observation?: string | null;
  /** N° pedido para WhatsApp / listado */
  orderRef?: string | null;
  profileHref?: string;
  tarjetaTitular?: string;
  tarjetaPersonas?: number;
  tarjetaFalta?: number;
  tarjetaTieneResumen?: boolean;
};

async function loadTarjetasModule(
  period: string,
  q: string,
): Promise<{ moduleRows: ModuleRow[]; modalCards: TarjetaModalCard[] }> {
  const search = q.trim();
  const cards = await prisma.card.findMany({
    where: {
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { bank: { contains: search, mode: "insensitive" } },
              { name: { contains: search, mode: "insensitive" } },
              { identifier: { contains: search, mode: "insensitive" } },
              { mainHolder: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: {
      monthlySummaries: {
        where: { period },
        include: {
          personShares: { include: { employee: true } },
        },
      },
    },
    orderBy: [{ bank: "asc" }, { name: "asc" }],
  });

  const modalCards: TarjetaModalCard[] = cards.map((c) => {
    const sum = c.monthlySummaries[0] ?? null;
    return {
      id: c.id,
      bank: c.bank,
      name: c.name,
      type: c.type,
      mainHolder: c.mainHolder,
      identifier: c.identifier,
      summary: sum
        ? {
            id: sum.id,
            spendingArs: sum.spendingArs.toString(),
            spendingUsd: sum.spendingUsd.toString(),
            manualIva: sum.manualIva.toString(),
            totalArs: sum.totalArs.toString(),
            totalUsd: sum.totalUsd.toString(),
            dueDate: sum.dueDate?.toISOString() ?? null,
            paymentDate: sum.paymentDate?.toISOString() ?? null,
            paymentMethod: sum.paymentMethod,
            observations: sum.observations,
            personShares: sum.personShares.map((sh) => ({
              id: sh.id,
              employeeId: sh.employeeId,
              employeeName: `${sh.employee.firstName} ${sh.employee.lastName}`.trim(),
              shareAmount: sh.shareAmount.toString(),
              amountPaid: sh.amountPaid.toString(),
            })),
          }
        : null,
    };
  });

  const moduleRows: ModuleRow[] = cards.map((c) => {
    const sum = c.monthlySummaries[0] ?? null;
    const shares = sum?.personShares ?? [];
    const tarjetaFalta = shares.reduce(
      (acc, sh) => acc + Math.max(0, Number(sh.shareAmount) - Number(sh.amountPaid)),
      0,
    );
    return {
      id: c.id,
      title: `${c.bank} — ${c.name}`,
      description: c.identifier,
      status: sum ? "RESUMEN" : "SIN_RESUMEN",
      amount: sum ? Number(sum.totalArs) : 0,
      detailFields: [],
      tarjetaTitular: c.mainHolder,
      tarjetaPersonas: shares.length,
      tarjetaFalta,
      tarjetaTieneResumen: Boolean(sum),
    };
  });

  return { moduleRows, modalCards };
}

async function getRows(modulo: string, q: string, status: string, branchIds?: string[]): Promise<ModuleRow[]> {
  if (branchIds !== undefined && branchIds.length === 0) {
    return [];
  }
  const branchWhere = branchIds?.length ? { in: branchIds } : undefined;
  switch (modulo) {
    case "avisos": {
      const search = q.trim();
      const where: Prisma.NoticeWhereInput = {
        deletedAt: null,
        ...(branchWhere ? { branchId: branchWhere } : {}),
        ...(status ? { status: status as never } : {}),
      };
      if (search) {
        where.OR = [
          { title: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
          { orderNumber: { contains: search, mode: "insensitive" } },
        ];
      }
      const rows = await prisma.notice.findMany({
        where,
        include: {
          creator: {
            select: {
              firstName: true,
              lastName: true,
              username: true,
              email: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });
      return rows.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description,
        status: r.status,
        amount: 0,
        senderName:
          `${r.creator.firstName} ${r.creator.lastName}`.trim() ||
          r.creator.username ||
          r.creator.email,
        orderRef: r.orderNumber,
        clientPhone: r.clientPhone,
        observation: r.description,
        detailFields: [
          { label: "N° pedido", value: r.orderNumber ?? "—" },
          { label: "Teléfono cliente", value: r.clientPhone ?? "—" },
          { label: "Tipo de aviso", value: r.type },
          { label: "Prioridad", value: r.priority },
          { label: "Link WhatsApp guardado", value: r.whatsappLinkGenerated ?? "—" },
          { label: "Creado", value: r.createdAt.toLocaleString("es-AR") },
        ],
      }));
    }
    case "sueldos": {
      const employees = await prisma.employee.findMany({
        where: {
          deletedAt: null,
          OR: q
            ? [
                { firstName: { contains: q, mode: "insensitive" } },
                { lastName: { contains: q, mode: "insensitive" } },
              ]
            : undefined,
          ...(branchWhere ? { branchId: branchWhere } : {}),
          payrolls: status ? { some: { paymentStatus: status as never } } : { some: {} },
        },
        include: {
          payrolls: { orderBy: { createdAt: "desc" } },
          adjustments: true,
        },
        orderBy: { firstName: "asc" },
      });
      return employees.map((e) => {
        const latestPayroll = e.payrolls[0];
        const pendingDebt = e.adjustments
          .filter((a) => a.status === "APPLY_TO_SALARY" || a.status === "PENDING")
          .reduce((acc, a) => acc + Number(a.amount), 0);
        return {
          id: e.id,
          title: `${e.firstName} ${e.lastName}`,
          description: e.roleTitle,
          status: latestPayroll?.paymentStatus ?? "PENDING",
          amount: Number(latestPayroll?.finalSalaryToPay ?? 0),
          profileHref: `/sueldos/${e.id}`,
          detailFields: [
            { label: "Último período", value: latestPayroll?.period ?? "Sin liquidaciones" },
            { label: "Forma de pago actual", value: latestPayroll?.paymentMethod ?? "Sin definir" },
            { label: "Deuda pendiente", value: formatARS(pendingDebt) },
          ],
        };
      });
    }
    case "pagos-recurrentes": {
      const rows = await prisma.recurrentPayment.findMany({
        where: {
          deletedAt: null,
          providerName: { contains: q, mode: "insensitive" },
          branchId: branchWhere,
        },
        orderBy: { createdAt: "desc" },
      });
      return rows.map((r) => ({
        id: r.id,
        title: r.providerName,
        description: r.category,
        status: r.isActive ? "ACTIVE" : "INACTIVE",
        amount: 0,
        detailFields: [
          { label: "Frecuencia", value: r.frequency },
          { label: "Producto/servicio", value: r.productService ?? "N/A" },
        ],
      }));
    }
    case "tarjetas":
      throw new Error("Tarjetas: usar loadTarjetasModule");
    case "tenencias": {
      const rows = await prisma.monthlyHolding.findMany({ include: { account: true }, orderBy: { createdAt: "desc" } });
      return rows.map((r) => ({ id: r.id, title: `${r.account.entity} ${r.period}`, description: r.account.displayName, status: "CERRADO", amount: Number(r.closingBalance), detailFields: [{ label: "Moneda", value: r.account.currency }, { label: "Tipo de cuenta", value: r.account.accountType }, { label: "Fecha de carga", value: r.loadedAt.toLocaleString("es-AR") }] }));
    }
    case "facturacion": {
      const rows = await prisma.billingRecord.findMany({ where: { branchId: branchWhere, period: { contains: q } }, orderBy: { createdAt: "desc" } });
      return rows.map((r) => ({ id: r.id, title: r.period, description: "Resumen mensual", status: "CARGADO", amount: Number(r.totalBilled), detailFields: [{ label: "IVA 10.5%", value: formatARS(Number(r.iva105)) }, { label: "IVA 21%", value: formatARS(Number(r.iva21)) }, { label: "IVA total", value: formatARS(Number(r.iva105) + Number(r.iva21)) }] }));
    }
    case "compras-rapidas": {
      const rows = await prisma.quickPurchase.findMany({ where: { branchId: branchWhere, provider: { contains: q, mode: "insensitive" } }, orderBy: { createdAt: "desc" } });
      return rows.map((r) => ({ id: r.id, title: r.provider, description: r.observations ?? "", status: r.paid ? "PAID" : "PENDING", amount: Number(r.amount), detailFields: [{ label: "Cargado en sistema gestión", value: r.loadedInManagementSystem ? "Sí" : "No" }, { label: "Fecha", value: r.date.toLocaleDateString("es-AR") }] }));
    }
    case "presupuestos": {
      const rows = await prisma.budgetRequest.findMany({ where: { branchId: branchWhere, subject: { contains: q, mode: "insensitive" }, ...(status ? { status: status as never } : {}) }, orderBy: { requestedAt: "desc" } });
      return rows.map((r) => ({ id: r.id, title: r.subject, description: r.description ?? "", status: r.status, amount: 0, detailFields: [{ label: "Cliente", value: r.clientName ?? "Sin nombre" }, { label: "Teléfono", value: r.clientPhone }, { label: "Enviado al cliente", value: r.sentToClient ? "Sí" : "No" }, { label: "WhatsApp", value: r.whatsappLinkGenerated ?? "No generado" }] }));
    }
    case "solicitudes-compra": {
      const rows = await prisma.purchaseRequest.findMany({ where: { branchId: branchWhere }, orderBy: { requestedAt: "desc" } });
      return rows.map((r) => ({ id: r.id, title: `Solicitud ${r.id.slice(0, 6)}`, description: r.observations ?? "", status: r.generalStatus ?? "PENDING", amount: 0, detailFields: [{ label: "Prioridad", value: r.priority }, { label: "Fecha solicitud", value: r.requestedAt.toLocaleString("es-AR") }] }));
    }
    case "solicitudes-factura": {
      const rows = await prisma.invoiceRequest.findMany({ where: { branchId: branchWhere, orderNumber: { contains: q, mode: "insensitive" }, ...(status ? { status: status as never } : {}) }, orderBy: { requestedAt: "desc" } });
      return rows.map((r) => ({ id: r.id, title: r.orderNumber, description: r.address, status: r.status, amount: 0, detailFields: [{ label: "Tipo de factura", value: r.invoiceType }, { label: "Documento cliente", value: r.clientDocument }, { label: "Forma de pago", value: r.paymentMethod }] }));
    }
    case "usuarios": {
      const rows = await prisma.user.findMany({ where: { deletedAt: null, firstName: { contains: q, mode: "insensitive" } }, include: { role: true }, orderBy: { createdAt: "desc" } });
      return rows.map((r) => ({ id: r.id, title: `${r.firstName} ${r.lastName}`, description: r.role.name, status: r.status, amount: 0, detailFields: [{ label: "Email", value: r.email }, { label: "Usuario", value: r.username ?? "-" }] }));
    }
    case "chats": {
      const rows = await prisma.conversation.findMany({ where: { title: { contains: q, mode: "insensitive" } }, orderBy: { createdAt: "desc" } });
      return rows.map((r) => ({ id: r.id, title: r.title ?? "Sin título", description: r.type, status: "ACTIVO", amount: 0, detailFields: [{ label: "Tipo conversación", value: r.type }, { label: "Creada", value: r.createdAt.toLocaleString("es-AR") }] }));
    }
    case "envios": {
      const rows = await prisma.shippingRequest.findMany({ where: { branchId: branchWhere, orderNumber: { contains: q, mode: "insensitive" }, ...(status ? { status: status as never } : {}) }, orderBy: { requestedAt: "desc" } });
      return rows.map((r) => ({
        id: r.id,
        title: r.orderNumber,
        description: r.generalObservations ?? "",
        status: r.status,
        amount: 0,
        clientPhone: r.clientPhone,
        observation: r.generalObservations,
        detailFields: [
          { label: "N° pedido", value: r.orderNumber },
          { label: "Teléfono cliente", value: r.clientPhone ?? "—" },
          { label: "Observación", value: r.generalObservations ?? "—" },
          { label: "Dirección", value: r.address },
          { label: "Código postal", value: r.postalCode },
          { label: "Link WhatsApp", value: r.whatsappLinkGenerated ?? "—" },
          { label: "Solicitado", value: r.requestedAt.toLocaleString("es-AR") },
        ],
      }));
    }
    case "auditoria": {
      const rows = await prisma.auditLog.findMany({ where: { module: { contains: q, mode: "insensitive" } }, orderBy: { createdAt: "desc" }, take: 200 });
      return rows.map((r) => ({ id: r.id, title: `${r.module} - ${r.action}`, description: r.entity, status: "LOG", amount: 0, detailFields: [{ label: "Entidad ID", value: r.entityId ?? "-" }, { label: "Fecha", value: r.createdAt.toLocaleString("es-AR") }] }));
    }
    case "notificaciones": {
      const rows = await prisma.notification.findMany({ where: { title: { contains: q, mode: "insensitive" } }, orderBy: { createdAt: "desc" } });
      return rows.map((r) => ({ id: r.id, title: r.title, description: r.body, status: r.isRead ? "READ" : "UNREAD", amount: 0, detailFields: [{ label: "Tipo", value: r.type }, { label: "Ruta relacionada", value: r.relatedPath ?? "-" }, { label: "Fecha", value: r.createdAt.toLocaleString("es-AR") }] }));
    }
    default:
      return [];
  }
}
