"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PayDateCalendar, PeriodMonthPicker } from "@/components/payroll-calendar";
import {
  createPayrollForEmployee,
  type PayrollActionState,
} from "@/app/sueldos/[employeeId]/actions";

type Props = {
  employeeId: string;
  defaultPeriod: string;
  /** Sugerencia: total del último período liquidado */
  defaultTotalAnterior: string;
  /** Períodos que ya existen (no se puede duplicar). */
  existingPeriods: string[];
};

function roundMoney(n: number) {
  return Math.round(n * 100) / 100;
}

function parseAmountText(raw: string): number | null {
  const s = raw.trim().replace(/\s/g, "");
  if (!s) return null;
  if (s.includes(",")) {
    const n = Number(s.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function PayrollLiquidationForm({
  employeeId,
  defaultPeriod,
  defaultTotalAnterior,
  existingPeriods,
}: Props) {
  const router = useRouter();
  const [totalAnterior, setTotalAnterior] = useState(defaultTotalAnterior);
  const [aumento, setAumento] = useState("");

  const [state, formAction, pending] = useActionState(
    createPayrollForEmployee as (
      p: PayrollActionState,
      fd: FormData,
    ) => Promise<PayrollActionState>,
    null,
  );

  useEffect(() => {
    if (state?.ok) {
      setAumento("");
      setTotalAnterior(defaultTotalAnterior);
      router.refresh();
    }
  }, [state, router, defaultTotalAnterior]);

  const sueldoCalculado = useMemo(() => {
    const base = parseAmountText(String(totalAnterior));
    const pctRaw = String(aumento).trim();
    const pct = pctRaw === "" ? 0 : parseAmountText(pctRaw);
    if (base == null || base <= 0) return null;
    if (pct == null || !Number.isFinite(pct)) return null;
    return roundMoney(base * (1 + pct / 100));
  }, [totalAnterior, aumento]);

  return (
    <form action={formAction} className="grid gap-3 md:grid-cols-2">
      <input type="hidden" name="employeeId" value={employeeId} />

      {state?.error && (
        <div className="md:col-span-2 rounded-lg border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">
          {state.error}
        </div>
      )}

      <div className="md:col-span-2 space-y-1">
        <span className="text-xs text-zinc-400">Mes del sueldo (solo mes y año)</span>
        <PeriodMonthPicker
          name="period"
          defaultValue={defaultPeriod}
          blockedPeriods={existingPeriods}
        />
      </div>

      <label className="block space-y-1">
        <span className="text-xs text-zinc-400">Total anterior</span>
        <input
          name="baseSalaryPreviousMonth"
          inputMode="decimal"
          required
          value={totalAnterior}
          onChange={(e) => setTotalAnterior(e.target.value)}
          placeholder="Ej: 500000 o 500.000,50"
          className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-xs text-zinc-400">% de aumento</span>
        <input
          name="increasePercentage"
          inputMode="decimal"
          value={aumento}
          onChange={(e) => setAumento(e.target.value)}
          placeholder="Ej: 15 o 15,5"
          className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2"
        />
      </label>

      <div className="rounded-lg border border-emerald-800/60 bg-emerald-950/25 p-3 flex flex-col justify-center md:col-span-2">
        <span className="text-xs text-zinc-400">Sueldo calculado</span>
        <span className="text-lg font-semibold text-emerald-200 tabular-nums">
          {sueldoCalculado != null && Number.isFinite(sueldoCalculado)
            ? sueldoCalculado.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
            : "—"}
        </span>
        <p className="text-[11px] text-zinc-500 mt-1">Se actualiza al cargar total anterior y % aumento.</p>
      </div>

      <input type="hidden" name="calculatedNewSalary" value={sueldoCalculado != null ? String(sueldoCalculado) : ""} />
      <input type="hidden" name="finalSalaryToPay" value={sueldoCalculado != null ? String(sueldoCalculado) : ""} />

      <div className="md:col-span-2 space-y-1">
        <span className="text-xs text-zinc-400">Fecha de pago preferida</span>
        <PayDateCalendar name="paymentDate" />
      </div>

      <label className="block space-y-1 md:col-span-2">
        <span className="text-xs text-zinc-400">Forma de pago preferida</span>
        <select name="paymentMethod" defaultValue="TRANSFER" className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2">
          <option value="TRANSFER">Transferencia</option>
          <option value="CASH">Efectivo</option>
          <option value="MIXED">Mixto</option>
          <option value="OTHER">Otro</option>
        </select>
      </label>

      <label className="block space-y-1 md:col-span-2">
        <span className="text-xs text-zinc-400">Observaciones (opcional)</span>
        <textarea
          name="observations"
          placeholder="Observaciones de la liquidación"
          className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2 min-h-[84px]"
        />
      </label>

      <button
        type="submit"
        disabled={pending || sueldoCalculado == null || !Number.isFinite(sueldoCalculado)}
        className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed p-2 md:col-span-2 font-medium"
      >
        {pending ? "Guardando…" : "Guardar liquidación"}
      </button>
    </form>
  );
}
