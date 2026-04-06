import { notFound, redirect } from "next/navigation";
import { addMonths, format, parseISO } from "date-fns";
import { Sidebar } from "@/components/shell";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { formatARS } from "@/lib/format";
import { PayrollLiquidationForm } from "@/components/payroll-liquidation-form";
import { PayrollFichaClient } from "./payroll-ficha-client";

const paymentMethodLabel: Record<string, string> = {
  CASH: "Efectivo",
  TRANSFER: "Transferencia",
  MIXED: "Mixto",
  OTHER: "Otro",
};

const adjustmentStatusLabel: Record<string, string> = {
  APPLY_TO_SALARY: "Aplicar al sueldo",
  ALREADY_PAID: "Ya pagada",
  PENDING: "Pendiente",
  FORGIVEN: "Perdonada",
};

/** Primer mes YYYY-MM libre a partir del último período cargado (para nueva liquidación). */
function suggestedNextPeriod(periods: string[]): string {
  const valid = periods.map((p) => p.trim()).filter((p) => /^\d{4}-\d{2}$/.test(p));
  if (valid.length === 0) return format(new Date(), "yyyy-MM");
  const sorted = [...new Set(valid)].sort();
  const last = sorted[sorted.length - 1]!;
  return format(addMonths(parseISO(`${last}-01`), 1), "yyyy-MM");
}

function debtBadge(status: string) {
  if (status === "APPLY_TO_SALARY" || status === "PENDING") return "text-amber-200 bg-amber-950/50 border-amber-700/50";
  if (status === "ALREADY_PAID") return "text-emerald-200 bg-emerald-950/50 border-emerald-700/50";
  return "text-zinc-200 bg-zinc-900 border-zinc-700";
}

async function resolveRouteParams(
  p: Promise<{ employeeId: string }> | { employeeId: string } | undefined,
): Promise<{ employeeId: string }> {
  if (p == null) {
    notFound();
  }
  if (typeof (p as Promise<unknown>).then === "function") {
    return await (p as Promise<{ employeeId: string }>);
  }
  return p as { employeeId: string };
}

type InstallmentRow = {
  id: string;
  payrollId: string;
  amount: unknown;
  paidAt: Date;
  method: string | null;
  note: string | null;
};

async function installmentsByPayrollMap(payrollIds: string[]): Promise<Map<string, InstallmentRow[]>> {
  const map = new Map<string, InstallmentRow[]>();
  if (payrollIds.length === 0) return map;
  try {
    const rows = await prisma.payrollInstallment.findMany({
      where: { payrollId: { in: payrollIds } },
      orderBy: { paidAt: "desc" },
    });
    for (const row of rows) {
      const list = map.get(row.payrollId) ?? [];
      list.push(row);
      map.set(row.payrollId, list);
    }
  } catch {
    /* DB sin tabla PayrollInstallment o cliente desactualizado: seguimos sin cuotas */
  }
  return map;
}

export default async function EmployeePayrollPage({
  params,
}: {
  params: Promise<{ employeeId: string }> | { employeeId: string };
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!can(user as never, "payroll.view")) {
    return (
      <main className="min-h-screen flex">
        <Sidebar />
        <section className="flex-1 min-w-0 overflow-y-auto p-6">
          <div className="card p-6">No tenés permisos para ver sueldos.</div>
        </section>
      </main>
    );
  }

  const { employeeId } = await resolveRouteParams(params);

  const employeeRow = await prisma.employee.findUnique({
    where: { id: employeeId, deletedAt: null },
    include: {
      payrolls: { orderBy: { period: "desc" } },
      adjustments: { orderBy: { date: "desc" } },
      branch: true,
    },
  });

  if (!employeeRow) notFound();

  const instMap = await installmentsByPayrollMap(employeeRow.payrolls.map((p) => p.id));
  const employee = {
    ...employeeRow,
    payrolls: employeeRow.payrolls.map((p) => ({
      ...p,
      installments: instMap.get(p.id) ?? [],
    })),
  };

  const debtsByPeriod = employee.adjustments.reduce<Record<string, number>>((acc, d) => {
    const impactsSalary = d.status === "APPLY_TO_SALARY" || d.status === "PENDING";
    if (!impactsSalary) return acc;
    acc[d.period] = (acc[d.period] ?? 0) + Number(d.amount);
    return acc;
  }, {});

  const latest = employee.payrolls[0];
  const pendingDebtTotal = employee.adjustments
    .filter((a) => a.status === "APPLY_TO_SALARY" || a.status === "PENDING")
    .reduce((acc, a) => acc + Number(a.amount), 0);

  const payrollPayloads = employee.payrolls.map((p) => ({
    id: p.id,
    period: p.period,
    baseSalaryPreviousMonth: p.baseSalaryPreviousMonth,
    increasePercentage: p.increasePercentage,
    calculatedNewSalary: p.calculatedNewSalary,
    manualAdjustments: p.manualAdjustments,
    finalSalaryToPay: p.finalSalaryToPay,
    paymentMethod: p.paymentMethod,
    paymentDate: p.paymentDate ? p.paymentDate.toISOString() : null,
    observations: p.observations,
    paymentStatus: p.paymentStatus,
    installments: (p.installments ?? []).map((i) => ({
      id: i.id,
      amount: i.amount,
      paidAt: i.paidAt instanceof Date ? i.paidAt.toISOString() : String(i.paidAt),
      method: i.method,
      note: i.note,
    })),
  }));

  return (
    <main className="min-h-screen flex">
      <Sidebar />
      <section className="flex-1 min-w-0 overflow-y-auto p-6">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-zinc-400 uppercase tracking-wide">Ficha de sueldo</p>
              <h1 className="text-2xl font-semibold">
                {employee.firstName} {employee.lastName}
              </h1>
              <p className="text-sm text-zinc-400">
                {employee.roleTitle} · {employee.branch?.name ?? "Sin local"}
              </p>
            </div>
            <a href="/sueldos" className="rounded-lg border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800">
              Volver a sueldos
            </a>
          </div>

          <section className="grid gap-3 md:grid-cols-4">
            <article className="card p-4 border border-emerald-900/40 bg-emerald-950/20">
              <p className="text-xs text-zinc-400">Último neto a pagar</p>
              <p className="text-2xl font-semibold text-emerald-200">
                {latest ? formatARS(Number(latest.finalSalaryToPay)) : "—"}
              </p>
            </article>
            <article className="card p-4 border border-blue-900/40 bg-blue-950/20">
              <p className="text-xs text-zinc-400">Forma de pago</p>
              <p className="text-xl font-semibold text-blue-200">
                {latest ? paymentMethodLabel[latest.paymentMethod] ?? latest.paymentMethod : "—"}
              </p>
            </article>
            <article className="card p-4 border border-amber-900/40 bg-amber-950/20">
              <p className="text-xs text-zinc-400">Deuda pendiente</p>
              <p className="text-2xl font-semibold text-amber-200">{formatARS(pendingDebtTotal)}</p>
            </article>
            <article className="card p-4 border border-zinc-800 bg-zinc-950/20">
              <p className="text-xs text-zinc-400">Liquidaciones cargadas</p>
              <p className="text-2xl font-semibold">{employee.payrolls.length}</p>
            </article>
          </section>

          {can(user as never, "payroll.create") && (
            <article className="card p-4 space-y-3">
              <h2 className="font-semibold">Nueva liquidación</h2>
              <p className="text-sm text-zinc-400">
                Elegí el <strong className="text-zinc-300">mes</strong>, el neto que le corresponde (total anterior y %), y si querés la fecha preferida de pago. Las{" "}
                <strong className="text-zinc-300">deudas</strong> las cargás aparte y las asociás a un mes desde &quot;Agregar deuda&quot;.
              </p>
              <PayrollLiquidationForm
                employeeId={employee.id}
                defaultPeriod={suggestedNextPeriod(employee.payrolls.map((p) => p.period))}
                defaultTotalAnterior={
                  latest != null ? String(Number(latest.baseSalaryPreviousMonth)) : ""
                }
                existingPeriods={employee.payrolls.map((p) => p.period)}
              />
            </article>
          )}

          <PayrollFichaClient
            employeeId={employeeId}
            payrolls={payrollPayloads}
            debtsByPeriod={debtsByPeriod}
            canEdit={can(user as never, "payroll.edit")}
            defaultDebtPeriod={latest?.period ?? ""}
          />

          <section className="card p-4">
            <h2 className="font-semibold mb-3">Historial de deudas y ajustes</h2>
            <div className="space-y-2">
              {employee.adjustments.map((d) => (
                <article key={d.id} className="rounded-lg border border-zinc-800 bg-zinc-950/30 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-medium">{d.description}</p>
                      <p className="text-xs text-zinc-400">
                        {d.period} · {d.type} · {new Date(d.date).toLocaleDateString("es-AR")}
                      </p>
                      {d.associatedPayMethod && (
                        <p className="text-xs text-zinc-500 mt-1">Pago asociado: {d.associatedPayMethod}</p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-amber-300">{formatARS(Number(d.amount))}</p>
                      <span className={`inline-flex rounded-full border px-2 py-1 text-xs mt-1 ${debtBadge(d.status)}`}>
                        {adjustmentStatusLabel[d.status] ?? d.status}
                      </span>
                    </div>
                  </div>
                </article>
              ))}
              {employee.adjustments.length === 0 && (
                <p className="text-zinc-400 text-sm">No hay deudas o ajustes cargados para esta persona.</p>
              )}
            </div>
          </section>
        </div>
      </section>
    </main>
  );
}
