"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { PaymentStatus } from "@prisma/client";
import { can } from "@/lib/rbac";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function parseAmountField(raw: FormDataEntryValue | null): number {
  const s = String(raw ?? "")
    .trim()
    .replace(/\s/g, "")
    .replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

export type RecurrentRunActionState = { ok: boolean; error?: string };

async function assertRecurrentEditAccess() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!can(user, "recurrent.edit")) {
    throw new Error("No autorizado");
  }
  return user;
}

export async function upsertRecurrentPaymentRun(
  _prev: RecurrentRunActionState | null,
  formData: FormData,
): Promise<RecurrentRunActionState> {
  let userId = "";
  try {
    const user = await assertRecurrentEditAccess();
    userId = user.id;
  } catch {
    return { ok: false, error: "No autorizado" };
  }

  const recurrentPaymentId = String(formData.get("recurrentPaymentId") ?? "").trim();
  const period = String(formData.get("period") ?? "").trim();
  if (!/^\d{4}-\d{2}$/.test(period)) {
    return { ok: false, error: "Período inválido (usá YYYY-MM)." };
  }

  const parent = await prisma.recurrentPayment.findFirst({
    where: { id: recurrentPaymentId, deletedAt: null },
  });
  if (!parent) {
    return { ok: false, error: "Proveedor no encontrado." };
  }

  const amountCurrent = parseAmountField(formData.get("amountCurrent"));
  if (!Number.isFinite(amountCurrent) || amountCurrent < 0) {
    return { ok: false, error: "Ingresá un monto válido." };
  }

  const amountDueRaw = String(formData.get("amountDue") ?? "").trim();
  const amountDueParsed = amountDueRaw ? parseAmountField(formData.get("amountDue")) : null;
  const amountDue =
    amountDueParsed !== null && Number.isFinite(amountDueParsed) && amountDueParsed > 0
      ? amountDueParsed
      : null;

  const statusRequested = String(formData.get("status") ?? "PENDING").trim() as PaymentStatus;
  const allowed: PaymentStatus[] = ["PENDING", "PAID", "OVERDUE"];
  if (!allowed.includes(statusRequested)) {
    return { ok: false, error: "Estado inválido." };
  }

  const paymentDateRaw = String(formData.get("paymentDate") ?? "").trim();
  const paymentDate = paymentDateRaw ? new Date(paymentDateRaw) : null;
  const paymentMethod = String(formData.get("paymentMethod") ?? "").trim() || null;
  const observations = String(formData.get("observations") ?? "").trim() || null;

  const lastRunBefore = await prisma.recurrentPaymentRun.findFirst({
    where: { recurrentPaymentId, period: { lt: period } },
    orderBy: { period: "desc" },
  });
  const amountPreviousMonth = lastRunBefore ? lastRunBefore.amountCurrent : null;

  const existing = await prisma.recurrentPaymentRun.findUnique({
    where: { recurrentPaymentId_period: { recurrentPaymentId, period } },
  });
  const effectiveDue =
    amountDue ??
    (existing?.amountDue != null ? Number(existing.amountDue) : null) ??
    (amountPreviousMonth != null ? Number(amountPreviousMonth) : null);

  let status: PaymentStatus = statusRequested;
  if (effectiveDue !== null && effectiveDue > 0) {
    status = amountCurrent >= effectiveDue ? "PAID" : "PENDING";
  }

  try {
    await prisma.recurrentPaymentRun.upsert({
      where: {
        recurrentPaymentId_period: { recurrentPaymentId, period },
      },
      create: {
        recurrentPaymentId,
        period,
        provider: parent.providerName,
        productService: parent.productService,
        amountPreviousMonth,
        amountDue,
        amountCurrent,
        paymentMethod,
        paymentDate,
        status,
        observations,
        createdById: userId,
      },
      update: {
        ...(amountDue !== null ? { amountDue } : {}),
        amountCurrent,
        paymentMethod,
        paymentDate,
        status,
        observations,
      },
    });
    revalidatePath("/pagos-recurrentes");
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo guardar.";
    return { ok: false, error: msg };
  }
}

export async function updateRecurrentPaymentCategory(
  _prev: RecurrentRunActionState | null,
  formData: FormData,
): Promise<RecurrentRunActionState> {
  try {
    await assertRecurrentEditAccess();
  } catch {
    return { ok: false, error: "No autorizado" };
  }
  const recurrentPaymentId = String(formData.get("recurrentPaymentId") ?? "").trim();
  const currentCategory = String(formData.get("category") ?? "").trim();
  const newCategory = String(formData.get("newCategory") ?? "").trim();
  const category = newCategory || currentCategory;
  if (!recurrentPaymentId || !category) {
    return { ok: false, error: "Categoría inválida." };
  }
  try {
    await prisma.recurrentPayment.update({
      where: { id: recurrentPaymentId },
      data: { category },
    });
    revalidatePath("/pagos-recurrentes");
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo actualizar la categoría.";
    return { ok: false, error: msg };
  }
}

export async function createRecurrentCategory(
  _prev: RecurrentRunActionState | null,
  formData: FormData,
): Promise<RecurrentRunActionState> {
  try {
    await assertRecurrentEditAccess();
  } catch {
    return { ok: false, error: "No autorizado" };
  }
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { ok: false, error: "Nombre obligatorio." };
  try {
    await prisma.recurrentCategory.create({ data: { name } });
    revalidatePath("/pagos-recurrentes");
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo crear la categoría.";
    return { ok: false, error: msg };
  }
}

export async function renameRecurrentCategory(
  _prev: RecurrentRunActionState | null,
  formData: FormData,
): Promise<RecurrentRunActionState> {
  try {
    await assertRecurrentEditAccess();
  } catch {
    return { ok: false, error: "No autorizado" };
  }
  const oldName = String(formData.get("oldName") ?? "").trim();
  const newName = String(formData.get("newName") ?? "").trim();
  if (!oldName || !newName) return { ok: false, error: "Datos incompletos." };
  try {
    await prisma.$transaction([
      prisma.recurrentCategory.upsert({
        where: { name: oldName },
        create: { name: newName },
        update: { name: newName },
      }),
      prisma.recurrentPayment.updateMany({
        where: { category: oldName },
        data: { category: newName },
      }),
    ]);
    revalidatePath("/pagos-recurrentes");
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo editar la categoría.";
    return { ok: false, error: msg };
  }
}
