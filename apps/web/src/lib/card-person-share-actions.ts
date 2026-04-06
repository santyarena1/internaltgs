"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can } from "@/lib/rbac";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export type CardShareActionState = { ok: boolean; error?: string };

function parseAmount(raw: FormDataEntryValue | null): number {
  const s = String(raw ?? "")
    .trim()
    .replace(/\s/g, "")
    .replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

async function assertCardsEdit() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!can(user, "cards.edit")) throw new Error("No autorizado");
  return user;
}

export async function updateCardMonthlySummary(
  _prev: CardShareActionState | null,
  formData: FormData,
): Promise<CardShareActionState> {
  try {
    await assertCardsEdit();
  } catch {
    return { ok: false, error: "No autorizado" };
  }

  const summaryId = String(formData.get("summaryId") ?? "").trim();
  if (!summaryId) return { ok: false, error: "Resumen inválido." };

  const spendingArs = parseAmount(formData.get("spendingArs"));
  const spendingUsd = parseAmount(formData.get("spendingUsd"));
  const manualIva = parseAmount(formData.get("manualIva"));
  const totalArs = parseAmount(formData.get("totalArs"));
  const totalUsd = parseAmount(formData.get("totalUsd"));
  const dueRaw = String(formData.get("dueDate") ?? "").trim();
  const payRaw = String(formData.get("paymentDate") ?? "").trim();
  const paymentMethod = String(formData.get("paymentMethod") ?? "").trim() || null;
  const observations = String(formData.get("summaryObservations") ?? "").trim() || null;

  try {
    await prisma.cardMonthlySummary.update({
      where: { id: summaryId },
      data: {
        spendingArs,
        spendingUsd,
        manualIva,
        totalArs,
        totalUsd,
        dueDate: dueRaw ? new Date(dueRaw) : null,
        paymentDate: payRaw ? new Date(payRaw) : null,
        paymentMethod,
        observations,
      },
    });
    revalidatePath("/tarjetas");
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo guardar.";
    return { ok: false, error: msg };
  }
}

export async function upsertCardPersonShare(
  _prev: CardShareActionState | null,
  formData: FormData,
): Promise<CardShareActionState> {
  let userId = "";
  try {
    const user = await assertCardsEdit();
    userId = user.id;
  } catch {
    return { ok: false, error: "No autorizado" };
  }

  const cardId = String(formData.get("cardId") ?? "").trim();
  const period = String(formData.get("period") ?? "").trim();
  const employeeId = String(formData.get("employeeId") ?? "").trim();
  const shareId = String(formData.get("shareId") ?? "").trim();

  if (!cardId || !/^\d{4}-\d{2}$/.test(period)) {
    return { ok: false, error: "Tarjeta o período inválido." };
  }
  if (!employeeId) return { ok: false, error: "Elegí una persona." };

  const shareAmount = parseAmount(formData.get("shareAmount"));
  const amountPaid = parseAmount(formData.get("amountPaid"));
  if (shareAmount < 0 || amountPaid < 0) return { ok: false, error: "Montos inválidos." };
  const observations = String(formData.get("shareObservations") ?? "").trim() || null;

  const summary =
    (await prisma.cardMonthlySummary.findUnique({
      where: { cardId_period: { cardId, period } },
      select: { id: true },
    })) ??
    (await prisma.cardMonthlySummary.create({
      data: {
        cardId,
        period,
        spendingArs: 0,
        spendingUsd: 0,
        manualIva: 0,
        totalArs: 0,
        totalUsd: 0,
        createdById: userId,
      },
      select: { id: true },
    }));

  try {
    if (shareId) {
      await prisma.cardSummaryPersonShare.update({
        where: { id: shareId },
        data: { shareAmount, amountPaid, observations },
      });
    } else {
      await prisma.cardSummaryPersonShare.upsert({
        where: {
          cardMonthlySummaryId_employeeId: {
            cardMonthlySummaryId: summary.id,
            employeeId,
          },
        },
        create: {
          cardMonthlySummaryId: summary.id,
          employeeId,
          shareAmount,
          amountPaid,
          observations,
        },
        update: { shareAmount, amountPaid, observations },
      });
    }
    revalidatePath("/tarjetas");
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo guardar la persona.";
    return { ok: false, error: msg };
  }
}

export async function deleteCardPersonShare(
  _prev: CardShareActionState | null,
  formData: FormData,
): Promise<CardShareActionState> {
  try {
    await assertCardsEdit();
  } catch {
    return { ok: false, error: "No autorizado" };
  }
  const shareId = String(formData.get("shareId") ?? "").trim();
  if (!shareId) return { ok: false, error: "ID inválido." };
  try {
    await prisma.cardSummaryPersonShare.delete({ where: { id: shareId } });
    revalidatePath("/tarjetas");
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo eliminar.";
    return { ok: false, error: msg };
  }
}

export async function createEmployeeFromCardsModule(
  _prev: CardShareActionState | null,
  formData: FormData,
): Promise<CardShareActionState> {
  let userId = "";
  try {
    const user = await assertCardsEdit();
    userId = user.id;
  } catch {
    return { ok: false, error: "No autorizado" };
  }

  const firstName = String(formData.get("empFirstName") ?? "").trim();
  const lastName = String(formData.get("empLastName") ?? "").trim();
  const roleTitle = String(formData.get("empRoleTitle") ?? "").trim() || "Personal";
  const branchId = String(formData.get("empBranchId") ?? "").trim();

  if (!firstName || !lastName) return { ok: false, error: "Nombre y apellido obligatorios." };
  if (!branchId) return { ok: false, error: "Elegí un local." };

  try {
    await prisma.employee.create({
      data: {
        firstName,
        lastName,
        roleTitle,
        branchId,
        hireDate: new Date(),
        createdById: userId,
      },
    });
    revalidatePath("/tarjetas");
    revalidatePath("/sueldos");
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo crear la persona.";
    return { ok: false, error: msg };
  }
}
