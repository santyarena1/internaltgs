"use client";

import { useActionState, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { formatARS } from "@/lib/format";
import { LiquidacionDropdown, PayDateCalendar, PeriodMonthPicker } from "@/components/payroll-calendar";
import {
  addDebtForEmployee,
  addPayrollInstallment,
  type PayrollActionState,
} from "./actions";

const paymentMethodLabel: Record<string, string> = {
  CASH: "Efectivo",
  TRANSFER: "Transferencia",
  MIXED: "Mixto",
  OTHER: "Otro",
};

const paymentStatusLabel: Record<string, string> = {
  PENDING: "Pendiente",
  PARTIAL: "Parcial",
  PAID: "Pagado",
};

function payrollBadge(status: string) {
  if (status === "PAID") return "text-emerald-200 bg-emerald-950/50 border-emerald-700/50";
  if (status === "PARTIAL") return "text-blue-200 bg-blue-950/50 border-blue-700/50";
  return "text-amber-200 bg-amber-950/50 border-amber-700/50";
}

function sumInstallments(p: { installments: { amount: unknown }[] }) {
  return p.installments.reduce((s, i) => s + Number(i.amount), 0);
}

export type InstallmentPayload = {
  id: string;
  amount: unknown;
  paidAt: string;
  method: string | null;
  note: string | null;
};

export type PayrollRowPayload = {
  id: string;
  period: string;
  baseSalaryPreviousMonth: unknown;
  increasePercentage: unknown;
  calculatedNewSalary: unknown;
  manualAdjustments: unknown;
  finalSalaryToPay: unknown;
  paymentMethod: string;
  paymentDate: string | null;
  observations: string | null;
  paymentStatus: string;
  installments: InstallmentPayload[];
};

function PayReferenceBanner({ payroll }: { payroll: PayrollRowPayload }) {
  const neto = Number(payroll.finalSalaryToPay);
  const pagado = sumInstallments(payroll);
  const falta = Math.max(0, neto - pagado);
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 space-y-1.5 text-sm">
      <p className="text-xs text-zinc-500 uppercase tracking-wide">Referencia</p>
      <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
        <span className="text-zinc-400">Neto a liquidar</span>
        <span className="font-medium text-emerald-200">{formatARS(neto)}</span>
      </div>
      <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
        <span className="text-zinc-400">Ya pagado</span>
        <span className="font-medium text-blue-200">{formatARS(pagado)}</span>
      </div>
      <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-zinc-800 pt-2 mt-1">
        <span className="text-zinc-300">Falta pagar</span>
        <span className="font-semibold text-rose-200">{formatARS(falta)}</span>
      </div>
    </div>
  );
}

type ModalShellProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
};

function ModalShell({ open, onClose, title, children, wide }: ModalShellProps) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/60"
        aria-label="Cerrar"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        className={`relative z-10 w-full ${wide ? "max-w-3xl" : "max-w-lg"} max-h-[90vh] overflow-y-auto rounded-xl border border-zinc-700 bg-zinc-900 shadow-xl p-4 md:p-6`}
      >
        <div className="flex justify-between items-start gap-3 mb-4">
          <h3 className="font-semibold text-lg pr-2">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg border border-zinc-600 px-2.5 py-1 text-sm hover:bg-zinc-800"
          >
            Cerrar
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

type Props = {
  employeeId: string;
  payrolls: PayrollRowPayload[];
  debtsByPeriod: Record<string, number>;
  canEdit: boolean;
  defaultDebtPeriod: string;
};

export function PayrollFichaClient({
  employeeId,
  payrolls,
  debtsByPeriod,
  canEdit,
  defaultDebtPeriod,
}: Props) {
  const router = useRouter();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payPayrollId, setPayPayrollId] = useState<string | null>(null);
  const [debtOpen, setDebtOpen] = useState(false);
  const [debtPeriodPreset, setDebtPeriodPreset] = useState(defaultDebtPeriod);
  const [debtFormKey, setDebtFormKey] = useState(0);

  const openDebtModal = (period: string) => {
    setDebtPeriodPreset(period);
    setDebtFormKey((k) => k + 1);
    setDebtOpen(true);
  };

  const [payState, payAction, payPending] = useActionState(
    addPayrollInstallment as (
      p: PayrollActionState,
      fd: FormData,
    ) => Promise<PayrollActionState>,
    null,
  );
  const [debtState, debtAction, debtPending] = useActionState(
    addDebtForEmployee as (
      p: PayrollActionState,
      fd: FormData,
    ) => Promise<PayrollActionState>,
    null,
  );

  useEffect(() => {
    if (payState?.ok) {
      setPayModalOpen(false);
      setPayPayrollId(null);
      router.refresh();
    }
  }, [payState, router]);

  useEffect(() => {
    if (debtState?.ok) {
      setDebtOpen(false);
      router.refresh();
    }
  }, [debtState, router]);

  const detailPayroll = detailId ? payrolls.find((p) => p.id === detailId) : undefined;
  const statusFromPaid = (p: PayrollRowPayload) => {
    const neto = Number(p.finalSalaryToPay);
    const pagado = sumInstallments(p);
    if (pagado <= 0.01) return "PENDING";
    if (pagado >= neto - 0.01) return "PAID";
    return "PARTIAL";
  };

  /** Solo liquidaciones con saldo pendiente (para registrar pagos). */
  const payrollsUnpaid = useMemo(
    () =>
      payrolls.filter((p) => {
        const neto = Number(p.finalSalaryToPay);
        const pagado = sumInstallments(p);
        return pagado < neto - 0.01;
      }),
    [payrolls],
  );

  /** Id coherente con liquidaciones impagas (evita enviar un payroll ya pagado al submit). */
  const payPayrollIdForModal =
    payModalOpen && payrollsUnpaid.length > 0
      ? payPayrollId && payrollsUnpaid.some((p) => p.id === payPayrollId)
        ? payPayrollId
        : payrollsUnpaid[0]!.id
      : null;
  const payPayrollForModal = payPayrollIdForModal
    ? payrolls.find((p) => p.id === payPayrollIdForModal)
    : undefined;

  return (
    <>
      <section className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 className="font-semibold">Historial de sueldos</h2>
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setPayPayrollId(payrollsUnpaid[0]?.id ?? null);
                  setPayModalOpen(true);
                }}
                disabled={payrollsUnpaid.length === 0}
                title={
                  payrolls.length > 0 && payrollsUnpaid.length === 0
                    ? "No hay liquidaciones con saldo pendiente"
                    : undefined
                }
                className="rounded-lg border border-emerald-700/60 bg-emerald-950/30 px-3 py-2 text-sm font-medium text-emerald-200 hover:bg-emerald-950/50 disabled:opacity-50"
              >
                Registrar pago
              </button>
              <button
                type="button"
                onClick={() => openDebtModal(defaultDebtPeriod)}
                className="rounded-lg border border-amber-700/60 bg-amber-950/30 px-3 py-2 text-sm font-medium text-amber-200 hover:bg-amber-950/50"
              >
                + Agregar deuda / descuento
              </button>
            </div>
          )}
        </div>
        <div className="overflow-x-auto rounded-lg border border-zinc-800">
          <table className="w-full text-sm">
            <thead className="bg-zinc-900 text-zinc-300">
              <tr>
                <th className="text-left p-2">Período</th>
                <th className="text-left p-2">Total anterior</th>
                <th className="text-left p-2">% aumento</th>
                <th className="text-left p-2">Calculado</th>
                <th className="text-left p-2">Ajustes</th>
                <th className="text-left p-2">Deudas del período</th>
                <th className="text-left p-2">Neto</th>
                <th className="text-left p-2">Pagado</th>
                <th className="text-left p-2">Falta pagar</th>
                <th className="text-left p-2">Estado</th>
                <th className="text-left p-2">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {payrolls.map((p) => {
                const pagado = sumInstallments(p);
                const neto = Number(p.finalSalaryToPay);
                const falta = Math.max(0, neto - pagado);
                return (
                  <tr key={p.id} className="border-t border-zinc-800">
                    <td className="p-2 font-medium">{p.period}</td>
                    <td className="p-2">{formatARS(Number(p.baseSalaryPreviousMonth))}</td>
                    <td className="p-2">{Number(p.increasePercentage ?? 0)}%</td>
                    <td className="p-2">{formatARS(Number(p.calculatedNewSalary))}</td>
                    <td className="p-2">{formatARS(Number(p.manualAdjustments))}</td>
                    <td className="p-2 text-amber-300">{formatARS(debtsByPeriod[p.period] ?? 0)}</td>
                    <td className="p-2 font-semibold text-emerald-300">{formatARS(neto)}</td>
                    <td className="p-2 text-blue-200">{formatARS(pagado)}</td>
                    <td className="p-2 text-rose-200">{formatARS(falta)}</td>
                    <td className="p-2">
                      {(() => {
                        const status = statusFromPaid(p);
                        return (
                          <span
                            className={`inline-flex rounded-full border px-2 py-1 text-xs ${payrollBadge(status)}`}
                          >
                            {paymentStatusLabel[status] ?? status}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="p-2">
                      <div className="flex flex-col gap-1.5 items-start">
                        <button
                          type="button"
                          onClick={() => setDetailId(p.id)}
                          className="text-violet-400 hover:text-violet-300 text-sm font-medium text-left"
                        >
                          Ver detalle
                        </button>
                        {canEdit && statusFromPaid(p) !== "PAID" && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayPayrollId(p.id);
                              setPayModalOpen(true);
                            }}
                            className="text-emerald-400 hover:text-emerald-300 text-sm font-medium text-left"
                          >
                            Elegir para pagar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {payrolls.length === 0 && (
                <tr>
                  <td colSpan={11} className="p-4 text-zinc-400">
                    No hay liquidaciones cargadas para esta persona.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ModalShell
        open={!!detailPayroll}
        onClose={() => setDetailId(null)}
        title={detailPayroll ? `Liquidación · ${detailPayroll.period}` : ""}
        wide
      >
        {detailPayroll && (
          <div className="space-y-4 text-sm">
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3">
                <p className="text-xs text-zinc-500">Total anterior</p>
                <p className="font-medium">{formatARS(Number(detailPayroll.baseSalaryPreviousMonth))}</p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3">
                <p className="text-xs text-zinc-500">% de aumento</p>
                <p className="font-medium">{Number(detailPayroll.increasePercentage ?? 0)}%</p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3">
                <p className="text-xs text-zinc-500">Sueldo calculado</p>
                <p className="font-medium text-emerald-300">
                  {formatARS(Number(detailPayroll.calculatedNewSalary))}
                </p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3">
                <p className="text-xs text-zinc-500">Ajustes manuales (registro)</p>
                <p className="font-medium">{formatARS(Number(detailPayroll.manualAdjustments))}</p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3">
                <p className="text-xs text-zinc-500">Neto a liquidar</p>
                <p className="font-semibold text-emerald-200">
                  {formatARS(Number(detailPayroll.finalSalaryToPay))}
                </p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3">
                <p className="text-xs text-zinc-500">Preferencia de pago (al crear)</p>
                <p className="font-medium">
                  {paymentMethodLabel[detailPayroll.paymentMethod] ?? detailPayroll.paymentMethod}
                </p>
                <p className="text-xs text-zinc-500 mt-1">
                  {detailPayroll.paymentDate
                    ? new Date(detailPayroll.paymentDate).toLocaleDateString("es-AR")
                    : "Sin fecha indicada"}
                </p>
              </div>
            </div>

            {detailPayroll.observations && (
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/30 p-3">
                <p className="text-xs text-zinc-500 mb-1">Observaciones de la liquidación</p>
                <p className="whitespace-pre-wrap">{detailPayroll.observations}</p>
              </div>
            )}

            <div className="rounded-lg border border-amber-900/30 bg-amber-950/10 p-3">
              <p className="text-xs text-zinc-500">Deudas del período (impacto)</p>
              <p className="font-medium text-amber-200">
                {formatARS(debtsByPeriod[detailPayroll.period] ?? 0)}
              </p>
            </div>

            <div>
              <h4 className="font-medium mb-2">Pagos parciales registrados</h4>
              {detailPayroll.installments.length === 0 ? (
                <p className="text-zinc-500">
                  Todavía no cargaste pagos. Usá &quot;Registrar pago&quot; en la tabla o el botón de abajo.
                </p>
              ) : (
                <ul className="space-y-2">
                  {detailPayroll.installments.map((ins) => (
                    <li
                      key={ins.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/40 px-3 py-2"
                    >
                      <span className="font-medium text-emerald-300">{formatARS(Number(ins.amount))}</span>
                      <span className="text-zinc-400">
                        {ins.method ? paymentMethodLabel[ins.method] ?? ins.method : "Sin método"}
                        {" · "}
                        {new Date(ins.paidAt).toLocaleString("es-AR")}
                      </span>
                      {ins.note && <span className="text-xs text-zinc-500 w-full">{ins.note}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {canEdit && statusFromPaid(detailPayroll) !== "PAID" && (
              <button
                type="button"
                onClick={() => {
                  setDetailId(null);
                  setPayPayrollId(detailPayroll.id);
                  setPayModalOpen(true);
                }}
                className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 py-2.5 text-sm font-medium"
              >
                Registrar pago en esta liquidación
              </button>
            )}
          </div>
        )}
      </ModalShell>

      <ModalShell
        open={payModalOpen}
        onClose={() => {
          setPayModalOpen(false);
          setPayPayrollId(null);
        }}
        title={
          payPayrollForModal ? `Registrar pago · ${payPayrollForModal.period}` : "Registrar pago"
        }
        wide
      >
        {payrolls.length === 0 ? (
          <p className="text-sm text-zinc-400">No hay liquidaciones para registrar pagos.</p>
        ) : payrollsUnpaid.length === 0 ? (
          <p className="text-sm text-zinc-400">
            Todas las liquidaciones están pagadas. No hay sueldos con saldo pendiente para registrar pagos.
          </p>
        ) : payPayrollForModal ? (
          <form action={payAction} className="grid gap-3">
            <input type="hidden" name="employeeId" value={employeeId} />
            <input type="hidden" name="payrollId" value={payPayrollIdForModal ?? ""} />
            <LiquidacionDropdown
              payrolls={payrollsUnpaid}
              valueId={payPayrollIdForModal}
              onChange={(id) => setPayPayrollId(id)}
            />
            <PayReferenceBanner payroll={payPayrollForModal} />
            {payState?.error && (
              <p className="rounded-lg border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">
                {payState.error}
              </p>
            )}
            <label className="space-y-1">
              <span className="text-xs text-zinc-400">Monto</span>
              <input
                name="amount"
                inputMode="decimal"
                required
                placeholder="Ej: 150000 o 150.000,50"
                className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2"
              />
            </label>
            <PayDateCalendar name="paidAt" />
            <label className="space-y-1">
              <span className="text-xs text-zinc-400">Método</span>
              <select name="method" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2">
                <option value="">—</option>
                <option value="TRANSFER">Transferencia</option>
                <option value="CASH">Efectivo</option>
                <option value="MIXED">Mixto</option>
                <option value="OTHER">Otro</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs text-zinc-400">Nota (opcional)</span>
              <input
                name="note"
                placeholder="Ej: 1ra quincena"
                className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2"
              />
            </label>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <button
                type="submit"
                disabled={payPending}
                className="flex-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 py-2.5 text-sm font-medium"
              >
                {payPending ? "Guardando…" : "Registrar pago"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const period = payPayrollForModal.period;
                  setPayModalOpen(false);
                  setPayPayrollId(null);
                  openDebtModal(period);
                }}
                className="rounded-lg border border-amber-700/60 bg-amber-950/30 px-3 py-2.5 text-sm font-medium text-amber-200 hover:bg-amber-950/50"
              >
                Agregar otra deuda
              </button>
            </div>
          </form>
        ) : null}
      </ModalShell>

      <ModalShell
        open={debtOpen}
        onClose={() => setDebtOpen(false)}
        title="Agregar deuda / descuento"
        wide
      >
        <form key={debtFormKey} action={debtAction} className="grid gap-2 md:grid-cols-2">
          <input type="hidden" name="employeeId" value={employeeId} />
          {debtState?.error && (
            <p className="md:col-span-2 rounded-lg border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">
              {debtState.error}
            </p>
          )}
          <div className="md:col-span-2 space-y-1">
            <span className="text-xs text-zinc-400">Período al que aplica (mes)</span>
            <PeriodMonthPicker name="period" defaultValue={debtPeriodPreset} blockedPeriods={[]} />
          </div>
          <input
            name="amount"
            inputMode="decimal"
            required
            placeholder="Monto"
            className="rounded-lg bg-zinc-950 border border-zinc-700 p-2"
          />
          <select name="type" defaultValue="DEBT" className="rounded-lg bg-zinc-950 border border-zinc-700 p-2">
            <option value="DEBT">Deuda</option>
            <option value="CONSUMPTION">Consumo</option>
            <option value="DISCOUNT">Descuento</option>
            <option value="ADVANCE">Anticipo</option>
            <option value="CORPORATE_CARD">Tarjeta corporativa</option>
            <option value="OTHER">Otro</option>
          </select>
          <fieldset className="md:col-span-2 rounded-lg border border-zinc-800 bg-zinc-950/40 p-3">
            <legend className="text-xs text-zinc-400 px-1">Estado</legend>
            <div className="flex flex-wrap gap-2 mt-1">
              {[
                { value: "APPLY_TO_SALARY", label: "Aplicar al sueldo" },
                { value: "PENDING", label: "Pendiente" },
                { value: "ALREADY_PAID", label: "Ya pagada" },
                { value: "FORGIVEN", label: "Perdonada" },
              ].map(({ value, label }) => (
                <label
                  key={value}
                  className="flex cursor-pointer items-center gap-2 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm has-[:checked]:border-amber-600/70 has-[:checked]:bg-amber-950/40"
                >
                  <input
                    type="radio"
                    name="status"
                    value={value}
                    defaultChecked={value === "APPLY_TO_SALARY"}
                    className="accent-amber-500"
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <input
            name="associatedPayMethod"
            placeholder="Cómo se pagó / descuenta (opcional)"
            className="rounded-lg bg-zinc-950 border border-zinc-700 p-2 md:col-span-2"
          />
          <input
            name="description"
            placeholder="Descripción de la deuda"
            className="rounded-lg bg-zinc-950 border border-zinc-700 p-2 md:col-span-2"
          />
          <textarea
            name="observations"
            placeholder="Notas internas"
            className="rounded-lg bg-zinc-950 border border-zinc-700 p-2 md:col-span-2 min-h-[84px]"
          />
          <button
            type="submit"
            disabled={debtPending}
            className="rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 p-2 md:col-span-2 font-medium"
          >
            {debtPending ? "Guardando…" : "Agregar deuda"}
          </button>
        </form>
      </ModalShell>
    </>
  );
}
