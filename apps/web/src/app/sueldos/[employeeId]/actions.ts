"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma, type PayrollPaymentStatus } from "@prisma/client";
import { can } from "@/lib/rbac";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

async function assertPayrollAccess(action: "create" | "edit") {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!can(user, `payroll.${action}`)) {
    throw new Error("No autorizado");
  }
  return user;
}

async function assertPayrollForEmployee(payrollId: string, employeeId: string) {
  const row = await prisma.employeePayroll.findFirst({
    where: { id: payrollId, employeeId },
  });
  if (!row) {
    throw new Error("Liquidación no encontrada");
  }
  return row;
}

/** Alinea estado con monto pagado vía cuotas (parcial / pagado). */
async function syncPayrollStatusFromInstallments(payrollId: string) {
  const p = await prisma.employeePayroll.findUnique({
    where: { id: payrollId },
    include: { installments: true },
  });
  if (!p) return;
  const total = Number(p.finalSalaryToPay);
  const paid = p.installments.reduce((s, i) => s + Number(i.amount), 0);
  const next: PayrollPaymentStatus =
    paid >= total - 0.01 ? "PAID" : paid > 0.01 ? "PARTIAL" : "PENDING";
  if (p.paymentStatus !== next) {
    await prisma.employeePayroll.update({
      where: { id: payrollId },
      data: { paymentStatus: next },
    });
  }
}

function parsePercentField(raw: FormDataEntryValue | null): number {
  const s = String(raw ?? "").trim().replace(/\s/g, "");
  if (!s) return 0;
  if (s.includes(",")) {
    return Number(s.replace(/\./g, "").replace(",", "."));
  }
  return Number(s);
}

function parseAmountField(raw: FormDataEntryValue | null): number {
  const s = String(raw ?? "").trim().replace(/\s/g, "");
  if (!s) return NaN;
  if (s.includes(",")) {
    return Number(s.replace(/\./g, "").replace(",", "."));
  }
  return Number(s);
}

export type PayrollActionState = { ok?: boolean; error?: string } | null;

/** Alta de liquidación con error devuelto (no rompe la página). */
export async function createPayrollForEmployee(
  _prev: PayrollActionState,
  formData: FormData,
): Promise<PayrollActionState> {
  const user = await assertPayrollAccess("create");
  try {
    const employeeId = String(formData.get("employeeId") ?? "").trim();
    if (!employeeId) {
      return { ok: false, error: "Empleado no indicado." };
    }
    const period = String(formData.get("period") ?? "").trim();
    if (!period) {
      return { ok: false, error: "El período es obligatorio." };
    }
    if (!/^\d{4}-\d{2}$/.test(period)) {
      return { ok: false, error: "El período debe ser YYYY-MM (elegí un mes en el calendario)." };
    }

    const baseSalary = parseAmountField(formData.get("baseSalaryPreviousMonth"));
    if (!Number.isFinite(baseSalary) || baseSalary <= 0) {
      return { ok: false, error: "Ingresá un total anterior válido mayor a cero." };
    }

    const increasePercentage = parsePercentField(formData.get("increasePercentage"));

    const calculatedNewSalary = parseAmountField(formData.get("calculatedNewSalary"));
    const finalSalaryToPay = parseAmountField(formData.get("finalSalaryToPay"));
    if (!Number.isFinite(calculatedNewSalary) || calculatedNewSalary <= 0) {
      return { ok: false, error: "Sueldo calculado inválido. Revisá total anterior y % de aumento." };
    }
    if (!Number.isFinite(finalSalaryToPay) || finalSalaryToPay <= 0) {
      return { ok: false, error: "Valor de sueldo inválido." };
    }

    const paymentDateRaw = String(formData.get("paymentDate") ?? "").trim();
    const paymentDate = paymentDateRaw ? new Date(paymentDateRaw + "T12:00:00") : null;
    if (paymentDateRaw && Number.isNaN(paymentDate?.getTime() ?? NaN)) {
      return { ok: false, error: "La fecha de pago no es válida." };
    }

    await prisma.employeePayroll.create({
      data: {
        employeeId,
        period,
        baseSalaryPreviousMonth: baseSalary,
        increasePercentage,
        calculatedNewSalary,
        manualFinalSalary: null,
        finalSalaryToPay,
        manualAdjustments: 0,
        observations: String(formData.get("observations") ?? "") || null,
        paymentMethod: String(formData.get("paymentMethod") ?? "TRANSFER") as never,
        paymentDate,
        paymentStatus: "PENDING",
        createdById: user.id,
      },
    });

    revalidatePath("/sueldos");
    revalidatePath(`/sueldos/${employeeId}`);
    return { ok: true };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { ok: false, error: "Ya existe una liquidación para ese período." };
    }
    const msg = e instanceof Error ? e.message : "No se pudo guardar la liquidación.";
    return { ok: false, error: msg };
  }
}

export async function updatePayrollStatus(formData: FormData) {
  await assertPayrollAccess("edit");
  const employeeId = String(formData.get("employeeId") ?? "").trim();
  const payrollId = String(formData.get("payrollId") ?? "").trim();
  if (!employeeId || !payrollId) {
    throw new Error("Datos incompletos");
  }
  await assertPayrollForEmployee(payrollId, employeeId);
  const status = String(formData.get("paymentStatus") ?? "").trim() as PayrollPaymentStatus;
  const allowed: PayrollPaymentStatus[] = ["PENDING", "PARTIAL", "PAID"];
  if (!allowed.includes(status)) {
    throw new Error("Estado inválido");
  }
  await prisma.employeePayroll.update({
    where: { id: payrollId },
    data: { paymentStatus: status },
  });
  revalidatePath("/sueldos");
  revalidatePath(`/sueldos/${employeeId}`);
}

/** Para useActionState en modales (devuelve error sin tirar la página). */
export async function addPayrollInstallment(
  _prev: PayrollActionState,
  formData: FormData,
): Promise<PayrollActionState> {
  try {
    const user = await assertPayrollAccess("edit");
    const employeeId = String(formData.get("employeeId") ?? "").trim();
    const payrollId = String(formData.get("payrollId") ?? "").trim();
    if (!employeeId || !payrollId) {
      return { ok: false, error: "Datos incompletos." };
    }
    await assertPayrollForEmployee(payrollId, employeeId);
    const amount = parseAmountField(formData.get("amount"));
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: "Ingresá un monto válido mayor a cero." };
    }
    const paidAtRaw = String(formData.get("paidAt") ?? "").trim();
    const paidAt = paidAtRaw ? new Date(paidAtRaw) : new Date();
    const methodRaw = String(formData.get("method") ?? "").trim();
    const note = String(formData.get("note") ?? "").trim() || null;

    if (typeof prisma.payrollInstallment?.create !== "function") {
      return {
        ok: false,
        error:
          "Falta el modelo de pagos en el cliente Prisma. Detené next dev por completo, en apps/web ejecutá npm run db:sync (o db:generate y db:push). Si aparece EPERM o acceso denegado al DLL, cerrá Cursor o usá una terminal fuera del IDE y volvé a intentar. Luego levantá de nuevo npm run dev.",
      };
    }

    await prisma.payrollInstallment.create({
      data: {
        payrollId,
        amount,
        paidAt,
        method: methodRaw ? (methodRaw as never) : null,
        note,
        createdById: user.id,
      },
    });
    await syncPayrollStatusFromInstallments(payrollId);
    revalidatePath("/sueldos");
    revalidatePath(`/sueldos/${employeeId}`);
    return { ok: true };
  } catch (e) {
    let msg = e instanceof Error ? e.message : "No se pudo registrar el pago.";
    if (
      msg.includes("Cannot read properties of undefined") &&
      (msg.includes("reading 'create'") || msg.includes('reading "create"'))
    ) {
      msg =
        "Falta el modelo de pagos en el cliente Prisma. Detené next dev, en apps/web: npm run db:sync. Si falla por permisos (EPERM), cerrá el IDE o usá terminal externa. Reiniciá npm run dev.";
    }
    return { ok: false, error: msg };
  }
}

export async function addDebtForEmployee(
  _prev: PayrollActionState,
  formData: FormData,
): Promise<PayrollActionState> {
  try {
    const user = await assertPayrollAccess("edit");
    const employeeId = String(formData.get("employeeId") ?? "").trim();
    if (!employeeId) {
      return { ok: false, error: "Empleado no indicado." };
    }
    const period = String(formData.get("period") ?? "").trim();
    if (!period) {
      return { ok: false, error: "El período es obligatorio." };
    }
    const amount = parseAmountField(formData.get("amount"));
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: "Ingresá un monto válido mayor a cero." };
    }

    const descRaw = String(formData.get("description") ?? "").trim();

    await prisma.employeeAdjustment.create({
      data: {
        employeeId,
        period,
        type: String(formData.get("type") ?? "DEBT") as never,
        description: descRaw || "Deuda",
        amount,
        associatedPayMethod: String(formData.get("associatedPayMethod") ?? "") || null,
        status: String(formData.get("status") ?? "APPLY_TO_SALARY") as never,
        date: new Date(),
        observations: String(formData.get("observations") ?? "") || null,
        createdById: user.id,
      },
    });

    revalidatePath("/sueldos");
    revalidatePath(`/sueldos/${employeeId}`);
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo guardar la deuda.";
    return { ok: false, error: msg };
  }
}
