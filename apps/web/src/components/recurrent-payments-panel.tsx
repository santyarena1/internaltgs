"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import { es } from "date-fns/locale";
import { formatARS } from "@/lib/format";
import {
  upsertRecurrentPaymentRun,
  createRecurrentCategory,
  renameRecurrentCategory,
  type RecurrentRunActionState,
} from "@/lib/recurrent-run-actions";

export type RecurrentPaymentSerial = {
  id: string;
  providerName: string;
  category: string;
  productService: string | null;
  dueDayFrom: number | null;
  dueDayTo: number | null;
  isActive: boolean;
  runs: {
    id: string;
    period: string;
    amountPreviousMonth: string | null;
    amountDue: string | null;
    amountCurrent: string;
    status: string;
    paymentDate: string | null;
    paymentMethod: string | null;
  }[];
};

type Props = {
  payments: RecurrentPaymentSerial[];
  categories: string[];
  period: string;
  canEdit: boolean;
};

type ProviderRow = {
  recurrentPaymentId: string;
  providerName: string;
  category: string;
  dueDayFrom: number | null;
  dueDayTo: number | null;
  currentRun: RecurrentPaymentSerial["runs"][number] | null;
  latestPaid: RecurrentPaymentSerial["runs"][number] | null;
};

function isMonthPeriod(value: string) {
  return /^\d{4}-\d{2}$/.test(value.trim());
}

function monthLabel(period: string) {
  if (!isMonthPeriod(period)) return period;
  return format(parseISO(`${period}-01`), "MMM yyyy", { locale: es });
}

function effectiveDueForRun(run: RecurrentPaymentSerial["runs"][number] | null): number {
  if (!run) return 0;
  const explicit = run.amountDue != null ? Number(run.amountDue) : NaN;
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  const fromPrev = run.amountPreviousMonth != null ? Number(run.amountPreviousMonth) : NaN;
  if (Number.isFinite(fromPrev) && fromPrev > 0) return fromPrev;
  return 0;
}

function paidForRun(run: RecurrentPaymentSerial["runs"][number] | null): number {
  if (!run) return 0;
  const p = Number(run.amountCurrent);
  return Number.isFinite(p) ? p : 0;
}

function isRowFullyPaid(row: ProviderRow): boolean {
  const run = row.currentRun;
  if (!run) return false;
  const due = effectiveDueForRun(run);
  if (due > 0) return paidForRun(run) >= due;
  return run.status === "PAID";
}

function remainingForRow(row: ProviderRow): number | null {
  const run = row.currentRun;
  if (!run) return null;
  const due = effectiveDueForRun(run);
  if (due <= 0) return null;
  return Math.max(0, due - paidForRun(run));
}

function statusFromWindow(row: ProviderRow, period: string): "PAGADO" | "PENDIENTE" | "VENCIDO" {
  if (isRowFullyPaid(row)) return "PAGADO";
  const now = new Date();
  const currentPeriod = format(now, "yyyy-MM");
  if (period < currentPeriod) return "VENCIDO";
  if (period > currentPeriod) return "PENDIENTE";
  if (row.dueDayTo && now.getDate() > row.dueDayTo) return "VENCIDO";
  return "PENDIENTE";
}

function statusBadge(status: "PAGADO" | "PENDIENTE" | "VENCIDO") {
  if (status === "PAGADO") return "border-emerald-700/50 bg-emerald-950/40 text-emerald-200";
  if (status === "VENCIDO") return "border-rose-700/50 bg-rose-950/40 text-rose-200";
  return "border-amber-700/50 bg-amber-950/40 text-amber-200";
}

export function RecurrentPaymentsPanel({ payments, categories, period, canEdit }: Props) {
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const rows = useMemo<ProviderRow[]>(() => {
    return payments
      .filter((p) => p.isActive)
      .map((p) => {
        const currentRun = p.runs.find((r) => r.period === period) ?? null;
        const latestPaid =
          p.runs
            .filter((r) => r.status === "PAID")
            .sort((a, b) => {
              const da = a.paymentDate ?? `${a.period}-01T00:00:00.000Z`;
              const db = b.paymentDate ?? `${b.period}-01T00:00:00.000Z`;
              return db.localeCompare(da);
            })[0] ?? null;
        return {
          recurrentPaymentId: p.id,
          providerName: p.providerName,
          category: p.category,
          dueDayFrom: p.dueDayFrom,
          dueDayTo: p.dueDayTo,
          currentRun,
          latestPaid,
        };
      })
      .sort((a, b) => a.providerName.localeCompare(b.providerName));
  }, [payments, period]);

  const pendingRows = useMemo(
    () => rows.filter((r) => statusFromWindow(r, period) !== "PAGADO"),
    [rows, period],
  );
  const doneRows = useMemo(
    () => rows.filter((r) => statusFromWindow(r, period) === "PAGADO"),
    [rows, period],
  );

  const totalPending = useMemo(
    () =>
      pendingRows.reduce((acc, r) => {
        const run = r.currentRun;
        if (run) {
          const due = effectiveDueForRun(run);
          const paid = paidForRun(run);
          if (due > 0) return acc + Math.max(0, due - paid);
          if (run.status !== "PAID") return acc + paid;
          return acc;
        }
        const amount = Number(r.latestPaid?.amountCurrent ?? 0);
        return acc + (Number.isFinite(amount) ? amount : 0);
      }, 0),
    [pendingRows],
  );

  const totalDone = useMemo(
    () =>
      doneRows.reduce((acc, r) => {
        const amount = Number(r.currentRun?.amountCurrent ?? 0);
        return acc + (Number.isFinite(amount) ? amount : 0);
      }, 0),
    [doneRows],
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        <article className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
          <p className="text-xs text-zinc-400 uppercase tracking-wide">Período operativo</p>
          <p className="mt-1 text-xl font-semibold text-zinc-100">{monthLabel(period)}</p>
        </article>
        <article className="rounded-xl border border-amber-800/50 bg-amber-950/30 p-4">
          <p className="text-xs text-amber-200/80 uppercase tracking-wide">Pendiente</p>
          <p className="mt-1 text-xl font-semibold text-amber-100">{formatARS(totalPending)}</p>
        </article>
        <article className="rounded-xl border border-emerald-800/50 bg-emerald-950/30 p-4">
          <p className="text-xs text-emerald-200/80 uppercase tracking-wide">Pagado</p>
          <p className="mt-1 text-xl font-semibold text-emerald-100">{formatARS(totalDone)}</p>
        </article>
      </div>

      <section className="rounded-xl border border-zinc-800 bg-zinc-950/40 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-zinc-200">Categorías</h3>
          <button
            type="button"
            onClick={() => setCategoryModalOpen(true)}
            disabled={!canEdit}
            className="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800 disabled:opacity-50"
          >
            Gestionar categorías
          </button>
        </div>
        <p className="text-sm text-zinc-400">
          Categorías disponibles: {categories.length > 0 ? categories.join(", ") : "sin categorías"}
        </p>
      </section>

      <section className="rounded-xl border border-zinc-800 bg-zinc-950/40 p-4">
        <h3 className="mb-3 text-sm font-semibold text-zinc-200">Pendientes</h3>
        <PaymentList rows={pendingRows} period={period} canEdit={canEdit} />
      </section>

      <section className="rounded-xl border border-zinc-800 bg-zinc-950/40 p-4">
        <h3 className="mb-3 text-sm font-semibold text-zinc-200">Pagos hechos</h3>
        <PaymentList rows={doneRows} period={period} canEdit={canEdit} />
      </section>

      {categoryModalOpen && (
        <CategoryModal
          categories={categories}
          canEdit={canEdit}
          onClose={() => setCategoryModalOpen(false)}
        />
      )}
    </div>
  );
}

function PaymentList({
  rows,
  period,
  canEdit,
}: {
  rows: ProviderRow[];
  period: string;
  canEdit: boolean;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-zinc-500">No hay registros para mostrar.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-800">
      <table className="w-full min-w-[1100px] text-sm">
        <thead className="bg-zinc-900 text-zinc-300">
          <tr>
            <th className="p-2 text-left">PROVEEDOR</th>
            <th className="p-2 text-left">VENTANA</th>
            <th className="p-2 text-left">ULTIMO PAGO</th>
            <th className="p-2 text-left">ULTIMA FECHA DE PAGO</th>
            <th className="p-2 text-left">FALTA PAGAR</th>
            <th className="p-2 text-left">ESTADO</th>
            <th className="p-2 text-left">ACCIÓN</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <PaymentRow key={row.recurrentPaymentId} row={row} period={period} canEdit={canEdit} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PaymentRow({
  row,
  period,
  canEdit,
}: {
  row: ProviderRow;
  period: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [showForm, setShowForm] = useState(false);
  const [state, action, pending] = useActionState(upsertRecurrentPaymentRun, null as RecurrentRunActionState | null);

  useEffect(() => {
    if (state?.ok) {
      setShowForm(false);
      router.refresh();
    }
  }, [state, router]);

  const status = statusFromWindow(row, period);
  const latestAmount = row.latestPaid ? Number(row.latestPaid.amountCurrent) : 0;
  const latestDate = row.latestPaid?.paymentDate
    ? new Date(row.latestPaid.paymentDate).toLocaleDateString("es-AR")
    : "—";
  const defaultAmountPaid = row.currentRun ? Number(row.currentRun.amountCurrent) : latestAmount || "";
  const defaultAmountDue =
    row.currentRun?.amountDue ??
    row.currentRun?.amountPreviousMonth ??
    (row.latestPaid ? String(row.latestPaid.amountCurrent) : "");
  const defaultDate = row.currentRun?.paymentDate
    ? format(parseISO(row.currentRun.paymentDate), "yyyy-MM-dd")
    : format(new Date(), "yyyy-MM-dd");
  const remaining = remainingForRow(row);
  const dueLabel = effectiveDueForRun(row.currentRun);

  return (
    <>
      <tr className="border-t border-zinc-800">
        <td className="p-2 font-medium text-zinc-100">{row.providerName}</td>
        <td className="p-2 text-zinc-300">
          {row.dueDayFrom || row.dueDayTo
            ? `Día ${row.dueDayFrom ?? row.dueDayTo} al ${row.dueDayTo ?? row.dueDayFrom}`
            : "Sin ventana"}
        </td>
        <td className="p-2 text-zinc-200">{latestAmount > 0 ? formatARS(latestAmount) : "—"}</td>
        <td className="p-2 text-zinc-300">{latestDate}</td>
        <td className="p-2 text-zinc-200">
          {remaining != null ? (
            <span className={remaining > 0 ? "font-medium text-amber-200" : "text-zinc-400"}>
              {formatARS(remaining)}
            </span>
          ) : (
            <span className="text-zinc-500">—</span>
          )}
        </td>
        <td className="p-2">
          <span className={`inline-flex rounded-full border px-2 py-1 text-xs ${statusBadge(status)}`}>
            {status}
          </span>
        </td>
        <td className="p-2">
          <button
            type="button"
            onClick={() => setShowForm((s) => !s)}
            disabled={!canEdit}
            className="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800 disabled:opacity-50"
          >
            {showForm ? "Cerrar" : "Agregar pago"}
          </button>
        </td>
      </tr>
      {showForm && (
        <tr className="border-t border-zinc-800 bg-zinc-900/40">
          <td colSpan={7} className="p-3">
            <form action={action} className="grid gap-2 md:grid-cols-6">
              <input type="hidden" name="recurrentPaymentId" value={row.recurrentPaymentId} />
              <input type="hidden" name="period" value={period} />
              <input type="hidden" name="status" value="PAID" />
              <label className="space-y-1 md:col-span-2">
                <span className="text-xs text-zinc-500">
                  Total del período (referencia; si no cargás, se usa el monto del mes anterior)
                </span>
                <input
                  name="amountDue"
                  defaultValue={defaultAmountDue}
                  inputMode="decimal"
                  placeholder={dueLabel > 0 ? String(dueLabel) : "Ej. factura del mes"}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2"
                />
              </label>
              <label className="space-y-1 md:col-span-2">
                <span className="text-xs text-zinc-500">Monto pagado (acumulado en el período)</span>
                <input
                  name="amountCurrent"
                  defaultValue={defaultAmountPaid as string | number}
                  required
                  inputMode="decimal"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2"
                />
              </label>
              <label className="space-y-1 md:col-span-2">
                <span className="text-xs text-zinc-500">Fecha</span>
                <input
                  name="paymentDate"
                  type="date"
                  defaultValue={defaultDate}
                  required
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-zinc-500">Método</span>
                <select name="paymentMethod" defaultValue={row.currentRun?.paymentMethod ?? "TRANSFER"} className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2">
                  <option value="TRANSFER">Transferencia</option>
                  <option value="CASH">Efectivo</option>
                  <option value="MIXED">Mixto</option>
                  <option value="CARD">Tarjeta</option>
                  <option value="DEBIT">Débito</option>
                  <option value="OTHER">Otro</option>
                </select>
              </label>
              <label className="space-y-1 md:col-span-2">
                <span className="text-xs text-zinc-500">Nota</span>
                <input
                  name="observations"
                  placeholder="Observación opcional"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2"
                />
              </label>
              <div className="md:col-span-6 flex items-center gap-2">
                <button
                  type="submit"
                  disabled={pending}
                  className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium hover:bg-emerald-500 disabled:opacity-50"
                >
                  {pending ? "Guardando..." : "Guardar pago"}
                </button>
                {state?.error && <p className="text-sm text-red-300">{state.error}</p>}
              </div>
            </form>
          </td>
        </tr>
      )}
    </>
  );
}

function CategoryModal({
  categories,
  canEdit,
  onClose,
}: {
  categories: string[];
  canEdit: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [createState, createAction, creating] = useActionState(
    createRecurrentCategory,
    null as RecurrentRunActionState | null,
  );
  const [renameState, renameAction, renaming] = useActionState(
    renameRecurrentCategory,
    null as RecurrentRunActionState | null,
  );

  useEffect(() => {
    if (createState?.ok || renameState?.ok) router.refresh();
  }, [createState, renameState, router]);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <button type="button" className="absolute inset-0 bg-black/60" onClick={onClose} aria-label="Cerrar" />
      <div className="relative z-10 w-full max-w-2xl rounded-xl border border-zinc-700 bg-zinc-900 p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="font-semibold">Gestionar categorías</h4>
          <button type="button" onClick={onClose} className="rounded border border-zinc-700 px-2 py-1 text-sm">
            Cerrar
          </button>
        </div>

        <form action={createAction} className="grid gap-2 md:grid-cols-[1fr_auto]">
          <input
            name="name"
            placeholder="Nueva categoría"
            disabled={!canEdit}
            className="rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!canEdit || creating}
            className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium hover:bg-emerald-500 disabled:opacity-50"
          >
            {creating ? "Guardando..." : "Crear"}
          </button>
          {createState?.error && <p className="md:col-span-2 text-sm text-red-300">{createState.error}</p>}
        </form>

        <div className="space-y-2 max-h-[45vh] overflow-auto pr-1">
          {categories.map((c) => (
            <form key={c} action={renameAction} className="grid gap-2 md:grid-cols-[180px_1fr_auto] rounded-lg border border-zinc-800 p-2">
              <input type="hidden" name="oldName" value={c} />
              <p className="self-center text-sm text-zinc-300">{c}</p>
              <input
                name="newName"
                defaultValue={c}
                disabled={!canEdit}
                className="rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!canEdit || renaming}
                className="rounded-lg border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800 disabled:opacity-50"
              >
                Guardar
              </button>
            </form>
          ))}
          {categories.length === 0 && <p className="text-sm text-zinc-500">No hay categorías.</p>}
        </div>
        {renameState?.error && <p className="text-sm text-red-300">{renameState.error}</p>}
      </div>
    </div>
  );
}

