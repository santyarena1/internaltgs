"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { formatARS } from "@/lib/format";
import {
  updateCardMonthlySummary,
  upsertCardPersonShare,
  deleteCardPersonShare,
  createEmployeeFromCardsModule,
  type CardShareActionState,
} from "@/lib/card-person-share-actions";

export type CardPersonShareRow = {
  id: string;
  employeeId: string;
  employeeName: string;
  shareAmount: string;
  amountPaid: string;
};

export type TarjetaModalCard = {
  id: string;
  bank: string;
  name: string;
  type: string;
  mainHolder: string;
  identifier: string;
  summary: {
    id: string;
    spendingArs: string;
    spendingUsd: string;
    manualIva: string;
    totalArs: string;
    totalUsd: string;
    dueDate: string | null;
    paymentDate: string | null;
    paymentMethod: string | null;
    observations: string | null;
    personShares: CardPersonShareRow[];
  } | null;
};

type EmployeeOpt = { id: string; firstName: string; lastName: string; branchId: string };
type BranchOpt = { id: string; name: string };

function remaining(share: string, paid: string) {
  const s = Number(share);
  const p = Number(paid);
  if (!Number.isFinite(s) || !Number.isFinite(p)) return 0;
  return Math.max(0, s - p);
}

type Props = {
  detailId: string | null;
  closeHref: string;
  period: string;
  cards: TarjetaModalCard[];
  employees: EmployeeOpt[];
  branches: BranchOpt[];
  canEdit: boolean;
};

export function CardTarjetasDetailModal({
  detailId,
  closeHref,
  period,
  cards,
  employees,
  branches,
  canEdit,
}: Props) {
  const router = useRouter();
  const card = useMemo(() => cards.find((c) => c.id === detailId) ?? null, [cards, detailId]);
  const open = Boolean(detailId && card);

  const [summaryState, summaryAction, summaryPending] = useActionState(
    updateCardMonthlySummary,
    null as CardShareActionState | null,
  );
  const [shareState, shareAction, sharePending] = useActionState(
    upsertCardPersonShare,
    null as CardShareActionState | null,
  );
  const [delState, delAction, delPending] = useActionState(
    deleteCardPersonShare,
    null as CardShareActionState | null,
  );
  const [empState, empAction, empPending] = useActionState(
    createEmployeeFromCardsModule,
    null as CardShareActionState | null,
  );

  useEffect(() => {
    if (summaryState?.ok || shareState?.ok || delState?.ok || empState?.ok) router.refresh();
  }, [summaryState, shareState, delState, empState, router]);

  const [showNewPerson, setShowNewPerson] = useState(false);
  const [editingShareId, setEditingShareId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setShowNewPerson(false);
      setEditingShareId(null);
    }
  }, [open]);

  if (!open || !card) return null;

  const s = card.summary;
  const shareBeingEdited =
    editingShareId && s ? (s.personShares.find((x) => x.id === editingShareId) ?? null) : null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <Link href={closeHref} className="absolute inset-0 bg-black/70" aria-label="Cerrar" />
      <div className="relative z-10 flex max-h-[min(92vh,900px)] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-zinc-700 bg-zinc-900 shadow-xl">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-zinc-800 p-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">
              {card.bank} — {card.name}
            </h2>
            <p className="text-sm text-zinc-400">
              {card.type === "PRIMARY" ? "Titular" : "Extensión"} · {card.identifier} · Titular: {card.mainHolder}
            </p>
            <p className="mt-1 text-xs text-zinc-500">Período {period}</p>
          </div>
          <Link
            href={closeHref}
            className="rounded-lg border border-zinc-600 px-3 py-1.5 text-sm text-zinc-200 hover:bg-zinc-800"
          >
            Cerrar
          </Link>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-6">
          <section className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-4">
            <h3 className="mb-3 text-sm font-semibold text-zinc-200">Resumen del período</h3>
            {!s ? (
              <p className="text-sm text-zinc-500">
                Todavía no hay resumen. Agregá una persona abajo: se crea el resumen automáticamente.
              </p>
            ) : (
              <form action={summaryAction} className="grid gap-2 md:grid-cols-2">
                <input type="hidden" name="summaryId" value={s.id} />
                <label className="space-y-1">
                  <span className="text-xs text-zinc-500">Consumo ARS</span>
                  <input
                    name="spendingArs"
                    type="number"
                    step="0.01"
                    defaultValue={s.spendingArs}
                    disabled={!canEdit}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm disabled:opacity-50"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-zinc-500">Consumo USD</span>
                  <input
                    name="spendingUsd"
                    type="number"
                    step="0.01"
                    defaultValue={s.spendingUsd}
                    disabled={!canEdit}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm disabled:opacity-50"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-zinc-500">IVA manual</span>
                  <input
                    name="manualIva"
                    type="number"
                    step="0.01"
                    defaultValue={s.manualIva}
                    disabled={!canEdit}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm disabled:opacity-50"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-zinc-500">Total ARS</span>
                  <input
                    name="totalArs"
                    type="number"
                    step="0.01"
                    defaultValue={s.totalArs}
                    disabled={!canEdit}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm disabled:opacity-50"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-zinc-500">Total USD</span>
                  <input
                    name="totalUsd"
                    type="number"
                    step="0.01"
                    defaultValue={s.totalUsd}
                    disabled={!canEdit}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm disabled:opacity-50"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-zinc-500">Vencimiento</span>
                  <input
                    name="dueDate"
                    type="date"
                    defaultValue={s.dueDate ? s.dueDate.slice(0, 10) : ""}
                    disabled={!canEdit}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm disabled:opacity-50"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-zinc-500">Fecha de pago</span>
                  <input
                    name="paymentDate"
                    type="date"
                    defaultValue={s.paymentDate ? s.paymentDate.slice(0, 10) : ""}
                    disabled={!canEdit}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm disabled:opacity-50"
                  />
                </label>
                <label className="space-y-1 md:col-span-2">
                  <span className="text-xs text-zinc-500">Método de pago</span>
                  <input
                    name="paymentMethod"
                    defaultValue={s.paymentMethod ?? ""}
                    disabled={!canEdit}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm disabled:opacity-50"
                  />
                </label>
                <label className="space-y-1 md:col-span-2">
                  <span className="text-xs text-zinc-500">Observaciones</span>
                  <textarea
                    name="summaryObservations"
                    rows={2}
                    defaultValue={s.observations ?? ""}
                    disabled={!canEdit}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm disabled:opacity-50"
                  />
                </label>
                {canEdit && (
                  <div className="md:col-span-2">
                    <button
                      type="submit"
                      disabled={summaryPending}
                      className="rounded-lg bg-zinc-100 px-3 py-2 text-sm font-medium text-zinc-900 hover:bg-white disabled:opacity-50"
                    >
                      {summaryPending ? "Guardando..." : "Guardar resumen"}
                    </button>
                    {summaryState?.error && <p className="mt-2 text-sm text-red-300">{summaryState.error}</p>}
                  </div>
                )}
              </form>
            )}
          </section>

          <section className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-zinc-200">Personas (como en Sueldos)</h3>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setShowNewPerson((v) => !v)}
                  className="rounded-lg border border-zinc-600 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  {showNewPerson ? "Ocultar nueva persona" : "+ Nueva persona en el sistema"}
                </button>
              )}
            </div>

            {showNewPerson && canEdit && (
              <form action={empAction} className="mb-4 grid gap-2 rounded-lg border border-zinc-800 p-3 md:grid-cols-2">
                <input name="empFirstName" placeholder="Nombre" className="rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm" />
                <input name="empLastName" placeholder="Apellido" className="rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm" />
                <input name="empRoleTitle" placeholder="Rol / cargo (opcional)" className="rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm" />
                <select name="empBranchId" className="rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm">
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <div className="md:col-span-2 flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={empPending}
                    className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {empPending ? "Creando..." : "Crear persona"}
                  </button>
                  {empState?.error && <span className="text-sm text-red-300">{empState.error}</span>}
                </div>
              </form>
            )}

            <div className="overflow-x-auto rounded-lg border border-zinc-800">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-zinc-900 text-zinc-400">
                  <tr>
                    <th className="p-2 text-left">Persona</th>
                    <th className="p-2 text-left">Le correspondió</th>
                    <th className="p-2 text-left">Pagó</th>
                    <th className="p-2 text-left">Falta pagar</th>
                    {canEdit && <th className="p-2 text-left">Acciones</th>}
                  </tr>
                </thead>
                <tbody>
                  {(s?.personShares ?? []).map((row) => (
                    <tr key={row.id} className="border-t border-zinc-800">
                      <td className="p-2 font-medium text-zinc-100">{row.employeeName}</td>
                      <td className="p-2 text-zinc-300">{formatARS(Number(row.shareAmount))}</td>
                      <td className="p-2 text-zinc-300">{formatARS(Number(row.amountPaid))}</td>
                      <td className="p-2">
                        <span
                          className={
                            remaining(row.shareAmount, row.amountPaid) > 0
                              ? "font-medium text-amber-200"
                              : "text-emerald-300"
                          }
                        >
                          {formatARS(remaining(row.shareAmount, row.amountPaid))}
                        </span>
                      </td>
                      {canEdit && (
                        <td className="p-2 space-x-2">
                          <button
                            type="button"
                            onClick={() => setEditingShareId((id) => (id === row.id ? null : row.id))}
                            className="text-xs text-red-400 hover:text-red-300"
                          >
                            {editingShareId === row.id ? "Cerrar" : "Editar"}
                          </button>
                          <form action={delAction} className="inline">
                            <input type="hidden" name="shareId" value={row.id} />
                            <button
                              type="submit"
                              disabled={delPending}
                              className="text-xs text-zinc-500 hover:text-rose-300"
                            >
                              Quitar
                            </button>
                          </form>
                        </td>
                      )}
                    </tr>
                  ))}
                  {(!s || s.personShares.length === 0) && (
                    <tr className="border-t border-zinc-800">
                      <td colSpan={canEdit ? 5 : 4} className="p-4 text-center text-zinc-500">
                        No hay personas cargadas para esta tarjeta en el período.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {shareBeingEdited && canEdit && (
              <EditShareForm
                cardId={card.id}
                period={period}
                share={shareBeingEdited}
                action={shareAction}
                pending={sharePending}
                state={shareState}
                onCancel={() => setEditingShareId(null)}
              />
            )}

            {canEdit && (
              <form action={shareAction} className="mt-4 grid gap-2 rounded-lg border border-zinc-800 p-3 md:grid-cols-2">
                <input type="hidden" name="cardId" value={card.id} />
                <input type="hidden" name="period" value={period} />
                <p className="md:col-span-2 text-xs text-zinc-500">
                  Asigná consumo por persona. En <strong>Pagó</strong> cargá el acumulado (pagos parciales sumados).
                </p>
                <label className="space-y-1 md:col-span-2">
                  <span className="text-xs text-zinc-500">Persona</span>
                  <select name="employeeId" required className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm">
                    <option value="">Elegir…</option>
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.firstName} {e.lastName}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-zinc-500">Le correspondió (ARS)</span>
                  <input
                    name="shareAmount"
                    type="number"
                    step="0.01"
                    required
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-zinc-500">Ya pagó (acumulado)</span>
                  <input
                    name="amountPaid"
                    type="number"
                    step="0.01"
                    defaultValue={0}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm"
                  />
                </label>
                <label className="space-y-1 md:col-span-2">
                  <span className="text-xs text-zinc-500">Nota</span>
                  <input name="shareObservations" className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm" />
                </label>
                <div className="md:col-span-2 flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={sharePending}
                    className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {sharePending ? "Guardando..." : "Agregar / actualizar por persona"}
                  </button>
                  {shareState?.error && <span className="text-sm text-red-300">{shareState.error}</span>}
                </div>
              </form>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function EditShareForm({
  cardId,
  period,
  share,
  action,
  pending,
  state,
  onCancel,
}: {
  cardId: string;
  period: string;
  share: CardPersonShareRow;
  action: (formData: FormData) => void;
  pending: boolean;
  state: CardShareActionState | null;
  onCancel: () => void;
}) {
  return (
    <form action={action} className="mt-4 grid gap-2 rounded-lg border border-amber-900/40 bg-amber-950/20 p-3 md:grid-cols-2">
      <input type="hidden" name="cardId" value={cardId} />
      <input type="hidden" name="period" value={period} />
      <input type="hidden" name="shareId" value={share.id} />
      <input type="hidden" name="employeeId" value={share.employeeId} />
      <p className="md:col-span-2 text-sm font-medium text-amber-100">Editar: {share.employeeName}</p>
      <label className="space-y-1">
        <span className="text-xs text-zinc-500">Le correspondió</span>
        <input
          name="shareAmount"
          type="number"
          step="0.01"
          required
          defaultValue={share.shareAmount}
          className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm"
        />
      </label>
      <label className="space-y-1">
        <span className="text-xs text-zinc-500">Pagó (acumulado)</span>
        <input
          name="amountPaid"
          type="number"
          step="0.01"
          defaultValue={share.amountPaid}
          className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm"
        />
      </label>
      <label className="space-y-1 md:col-span-2">
        <span className="text-xs text-zinc-500">Nota</span>
        <input name="shareObservations" className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-sm" />
      </label>
      <div className="md:col-span-2 flex items-center gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-amber-600 px-3 py-2 text-sm font-medium text-white hover:bg-amber-500 disabled:opacity-50"
        >
          {pending ? "Guardando..." : "Guardar cambios"}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-zinc-600 px-3 py-2 text-sm">
          Cancelar
        </button>
        {state?.error && <span className="text-sm text-red-300">{state.error}</span>}
      </div>
    </form>
  );
}
