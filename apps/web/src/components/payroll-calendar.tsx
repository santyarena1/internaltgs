"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isValid,
  parseISO,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { es } from "date-fns/locale";
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { formatARS } from "@/lib/format";

const MONTHS_SHORT_ES = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
] as const;

function yyyymm(year: number, monthIndex0: number) {
  return `${year}-${String(monthIndex0 + 1).padStart(2, "0")}`;
}

type PayrollLite = {
  id: string;
  period: string;
  finalSalaryToPay: unknown;
};

function sumInstallments(p: { installments: { amount: unknown }[] }) {
  return p.installments.reduce((s, i) => s + Number(i.amount), 0);
}

function periodToMonthStart(period: string): Date | null {
  const m = /^(\d{4})-(\d{2})$/.exec(period.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  return new Date(y, mo - 1, 1);
}

function normalizePeriod(p: string) {
  return p.trim();
}

function statusFromPaid(p: { installments: { amount: unknown }[]; finalSalaryToPay: unknown }) {
  const neto = Number(p.finalSalaryToPay);
  const pagado = sumInstallments(p);
  if (pagado <= 0.01) return "PENDING" as const;
  if (pagado >= neto - 0.01) return "PAID" as const;
  return "PARTIAL" as const;
}

const statusLabel: Record<string, string> = {
  PENDING: "Pendiente",
  PARTIAL: "Parcial",
  PAID: "Pagado",
};

/** Modal pequeño para calendarios (encima del modal de pago si hace falta). */
function CalendarModalShell({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3">
      <button
        type="button"
        className="absolute inset-0 bg-black/55"
        aria-label="Cerrar"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        className="relative max-h-[min(85vh,480px)] w-full max-w-[300px] overflow-y-auto rounded-xl border border-zinc-600 bg-zinc-900 p-2.5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-start justify-between gap-2 border-b border-zinc-800 pb-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            <span className="text-[11px] font-medium leading-tight text-zinc-300">{title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-md border border-zinc-700 px-2 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800"
          >
            Cerrar
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Solo meses (año + grilla 12 meses). `blockedPeriods`: no elegibles (ej. liquidación ya cargada). */
type PeriodMonthPickerProps = {
  name: string;
  defaultValue: string;
  blockedPeriods: string[];
};

export function PeriodMonthPicker({ name, defaultValue, blockedPeriods }: PeriodMonthPickerProps) {
  const blocked = useMemo(() => new Set(blockedPeriods.map(normalizePeriod)), [blockedPeriods]);
  const fallback = useMemo(() => format(new Date(), "yyyy-MM"), []);
  const normalizedDefault =
    defaultValue.trim() && /^\d{4}-\d{2}$/.test(defaultValue.trim())
      ? defaultValue.trim()
      : fallback;

  const [period, setPeriod] = useState(normalizedDefault);
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => {
    const d = periodToMonthStart(period);
    return d ? d.getFullYear() : new Date().getFullYear();
  });

  useEffect(() => {
    const next =
      defaultValue.trim() && /^\d{4}-\d{2}$/.test(defaultValue.trim())
        ? defaultValue.trim()
        : fallback;
    setPeriod(next);
    const d = periodToMonthStart(next);
    if (d) setYear(d.getFullYear());
  }, [defaultValue, fallback]);

  useEffect(() => {
    const d = periodToMonthStart(period);
    if (d) setYear(d.getFullYear());
  }, [period]);

  return (
    <>
      <input type="hidden" name={name} value={period} />
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-zinc-700 bg-zinc-950/40 px-2 py-1.5 text-left text-xs hover:border-zinc-600"
      >
        <span className="text-[10px] text-zinc-500">Período</span>
        <span className="flex min-w-0 flex-1 items-center justify-end gap-1 font-medium text-violet-200">
          {period}
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
        </span>
      </button>

      <CalendarModalShell open={open} onClose={() => setOpen(false)} title="Mes de liquidación">
        <div className="mb-2 flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => setYear((y) => y - 1)}
            className="rounded-md border border-zinc-700 p-1 hover:bg-zinc-800"
            aria-label="Año anterior"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="text-xs font-semibold tabular-nums text-zinc-200">{year}</span>
          <button
            type="button"
            onClick={() => setYear((y) => y + 1)}
            className="rounded-md border border-zinc-700 p-1 hover:bg-zinc-800"
            aria-label="Año siguiente"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {MONTHS_SHORT_ES.map((label, idx) => {
            const p = yyyymm(year, idx);
            const isBlocked = blocked.has(p);
            const isSel = p === period;
            return (
              <button
                key={p}
                type="button"
                disabled={isBlocked}
                title={isBlocked ? "Ya liquidado" : p}
                onClick={() => {
                  if (!isBlocked) {
                    setPeriod(p);
                    setOpen(false);
                  }
                }}
                className={`rounded-md border py-2 text-[11px] font-medium ${
                  isBlocked
                    ? "cursor-not-allowed border-zinc-800 bg-zinc-950/50 text-zinc-600 line-through opacity-50"
                    : isSel
                      ? "border-violet-500 bg-violet-950/60 text-violet-100"
                      : "border-zinc-700 bg-zinc-950/80 text-zinc-200 hover:border-zinc-500 hover:bg-zinc-800"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[9px] leading-snug text-zinc-500">
          Elegí el mes del sueldo. Los meses ya liquidados no se pueden repetir.
        </p>
      </CalendarModalShell>
    </>
  );
}

type LiquidacionDropdownProps = {
  payrolls: (PayrollLite & { installments: { amount: unknown }[] })[];
  valueId: string | null;
  onChange: (id: string) => void;
};

/** Elegir liquidación existente: solo meses (año + meses con datos). Lista compacta abajo. */
export function LiquidacionDropdown({ payrolls, valueId, onChange }: LiquidacionDropdownProps) {
  const [open, setOpen] = useState(false);

  const payrollByPeriod = useMemo(() => {
    const m = new Map<string, (typeof payrolls)[0]>();
    for (const p of payrolls) {
      const key = normalizePeriod(p.period);
      if (/^\d{4}-\d{2}$/.test(key)) m.set(key, p);
    }
    return m;
  }, [payrolls]);

  const selected =
    payrolls.length === 0 ? undefined : (payrolls.find((p) => p.id === valueId) ?? payrolls[0]);

  const [year, setYear] = useState(() => {
    if (!selected) return new Date().getFullYear();
    const d = periodToMonthStart(selected.period);
    return d ? d.getFullYear() : new Date().getFullYear();
  });

  useEffect(() => {
    if (!selected) return;
    const d = periodToMonthStart(selected.period);
    if (d) setYear(d.getFullYear());
  }, [selected?.id, selected?.period]);

  if (payrolls.length === 0 || !selected) {
    return <p className="text-sm text-zinc-500">No hay liquidaciones cargadas.</p>;
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-zinc-700 bg-zinc-950/40 px-2 py-1.5 text-left text-xs hover:border-zinc-600"
      >
        <span className="text-[10px] text-zinc-500">Liquidación</span>
        <span className="flex min-w-0 flex-1 items-center justify-end gap-1 truncate text-right">
          {selected ? (
            <>
              <span className="font-medium text-zinc-100">{selected.period}</span>
              <span className="text-zinc-600">·</span>
              <span className="text-emerald-300">{formatARS(Number(selected.finalSalaryToPay))}</span>
            </>
          ) : (
            "Elegí…"
          )}
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
        </span>
      </button>

      <CalendarModalShell open={open} onClose={() => setOpen(false)} title="Liquidación (mes)">
        <div className="mb-2 flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => setYear((y) => y - 1)}
            className="rounded-md border border-zinc-700 p-1 hover:bg-zinc-800"
            aria-label="Año anterior"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="text-xs font-semibold tabular-nums text-zinc-200">{year}</span>
          <button
            type="button"
            onClick={() => setYear((y) => y + 1)}
            className="rounded-md border border-zinc-700 p-1 hover:bg-zinc-800"
            aria-label="Año siguiente"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {MONTHS_SHORT_ES.map((label, idx) => {
            const p = yyyymm(year, idx);
            const row = payrollByPeriod.get(p);
            const has = !!row;
            const isSel = row != null && row.id === valueId;
            return (
              <button
                key={p}
                type="button"
                disabled={!has}
                title={has ? row!.period : "Sin liquidación"}
                onClick={() => {
                  if (row) {
                    onChange(row.id);
                    setOpen(false);
                  }
                }}
                className={`rounded-md border py-2 text-[11px] font-medium ${
                  !has
                    ? "cursor-default border-zinc-800/80 bg-zinc-950/30 text-zinc-600 opacity-40"
                    : isSel
                      ? "border-violet-500 bg-violet-950/60 text-violet-100"
                      : "border-emerald-800/60 bg-emerald-950/25 text-emerald-200 hover:bg-emerald-950/40"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[9px] text-zinc-500">
          Solo los meses con liquidación cargada. O elegí abajo en la lista.
        </p>

        <div className="mt-2 border-t border-zinc-800 pt-2">
          <p className="mb-1 text-[10px] font-medium text-zinc-500">Lista</p>
          <ul className="max-h-[min(30vh,160px)] space-y-1 overflow-y-auto pr-0.5">
            {payrolls.map((p) => {
              const st = statusFromPaid(p);
              const neto = Number(p.finalSalaryToPay);
              const falta = Math.max(0, neto - sumInstallments(p));
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(p.id);
                      setOpen(false);
                    }}
                    className={`flex w-full flex-col rounded-md border px-1.5 py-1 text-left transition ${
                      p.id === valueId
                        ? "border-violet-500/70 bg-violet-950/40"
                        : "border-zinc-800 bg-zinc-950/50 hover:border-zinc-600"
                    }`}
                  >
                    <span className="text-[11px] font-medium text-zinc-100">{p.period}</span>
                    <span className="text-[9px] leading-tight text-zinc-500">
                      {formatARS(neto)} · falta {formatARS(falta)} · {statusLabel[st]}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </CalendarModalShell>
    </div>
  );
}

type PayDateCalendarProps = {
  name: string;
  defaultValue?: string;
  disabled?: boolean;
};

/** Fecha con día (pago, vencimientos, etc.). */
export function PayDateCalendar({ name, defaultValue, disabled }: PayDateCalendarProps) {
  const today = format(new Date(), "yyyy-MM-dd");
  const [value, setValue] = useState(defaultValue ?? today);
  const [open, setOpen] = useState(false);

  const parsed = parseISO(value + "T12:00:00");
  const selected = isValid(parsed) ? parsed : new Date();
  const [viewMonth, setViewMonth] = useState<Date>(selected);

  const monthStart = startOfMonth(viewMonth);
  const monthEnd = endOfMonth(viewMonth);
  const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 });
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd });

  return (
    <>
      <input type="hidden" name={name} value={value} />
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-zinc-700 bg-zinc-950/40 px-2 py-1.5 text-left text-xs hover:border-zinc-600 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className="flex items-center gap-1.5 text-[10px] text-zinc-500">
          <Calendar className="h-3.5 w-3.5 text-emerald-500" />
          Fecha
        </span>
        <span className="flex min-w-0 flex-1 items-center justify-end gap-1 truncate capitalize text-zinc-100">
          {format(selected, "d MMM yy", { locale: es })}
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
        </span>
      </button>

      <CalendarModalShell open={open} onClose={() => setOpen(false)} title="Fecha (día)">
        <div className="mb-2 flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => setViewMonth((d) => addMonths(d, -1))}
            className="rounded-md border border-zinc-700 p-1 hover:bg-zinc-800"
            aria-label="Mes anterior"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="text-[11px] font-medium capitalize text-zinc-200">
            {format(viewMonth, "MMM yyyy", { locale: es })}
          </span>
          <button
            type="button"
            onClick={() => setViewMonth((d) => addMonths(d, 1))}
            className="rounded-md border border-zinc-700 p-1 hover:bg-zinc-800"
            aria-label="Mes siguiente"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-px text-center text-[9px] uppercase text-zinc-500">
          {["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"].map((d) => (
            <div key={d} className="py-0.5">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-px">
          {days.map((day) => {
            const inMonth = isSameMonth(day, viewMonth);
            const key = format(day, "yyyy-MM-dd");
            const isSel = isSameDay(day, selected);
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setValue(key);
                  setViewMonth(day);
                  setOpen(false);
                }}
                className={`h-7 rounded text-[11px] leading-none ${
                  !inMonth ? "text-zinc-600" : "text-zinc-200"
                } ${
                  isSel
                    ? "bg-emerald-600 font-semibold text-white"
                    : inMonth
                      ? "hover:bg-zinc-800"
                      : ""
                }`}
              >
                {format(day, "d")}
              </button>
            );
          })}
        </div>
      </CalendarModalShell>
    </>
  );
}
