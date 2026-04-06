"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can } from "@/lib/rbac";
import { getCurrentUser } from "@/lib/auth";
import type { NoticeStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { normalizePhoneDigitsArgentina } from "@/lib/whatsapp";

const NOTICE_STATUSES: NoticeStatus[] = ["PENDING", "IN_PROGRESS", "RESOLVED", "ARCHIVED"];

function safeRedirectAfterEdit(modulo: string, raw: string | null | undefined): string {
  const fallback = `/${modulo}`;
  const s = String(raw ?? "").trim();
  if (!s.startsWith(`/${modulo}`)) return fallback;
  if (s.includes("\n") || s.includes("\r")) return fallback;
  const pathWithoutQuery = s.split("?")[0];
  if (pathWithoutQuery !== `/${modulo}`) return fallback;
  return s.split("#")[0];
}

function safeRedirectAfterCreate(modulo: string, raw: string | null | undefined): string {
  return safeRedirectAfterEdit(modulo, raw);
}

const keyMap: Record<string, string> = {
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
};

async function assertAccess(modulo: string, action: "create" | "edit") {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const permission = `${keyMap[modulo]}.${action}`;
  if (!can(user, permission)) {
    throw new Error("No autorizado");
  }
  return user;
}

export async function createRecord(modulo: string, formData: FormData) {
  const user = await assertAccess(modulo, "create");
  const title = String(formData.get("title") ?? "");
  const description = String(formData.get("description") ?? "");
  const status = String(formData.get("status") ?? "PENDING");
  const period = String(formData.get("period") ?? "");
  const amount = Number(formData.get("amount") ?? 0);
  const firstBranch = user.branches[0]?.branchId;
  const selectedBranchId = String(formData.get("branchId") ?? "") || firstBranch;

  switch (modulo) {
    case "avisos": {
      const orderNumber = String(formData.get("orderNumber") ?? "").trim();
      const clientPhoneRaw = String(formData.get("clientPhone") ?? "").trim();
      const noticeDescription = String(formData.get("noticeDescription") ?? description);
      const digits = normalizePhoneDigitsArgentina(clientPhoneRaw);
      const autoTitle = orderNumber
        ? `Pedido ${orderNumber}`
        : (String(formData.get("noticeTitle") ?? title).trim() || "Aviso operativo");
      await prisma.notice.create({
        data: {
          branchId: selectedBranchId,
          title: autoTitle,
          description: noticeDescription,
          orderNumber: orderNumber || null,
          clientPhone: clientPhoneRaw || null,
          whatsappLinkGenerated: digits ? `https://wa.me/${digits}` : null,
          type: String(formData.get("noticeType") ?? "pedido"),
          priority: String(formData.get("priority") ?? "MEDIUM") as never,
          status: status as never,
          creatorId: user.id,
          assigneeId: String(formData.get("assigneeId") ?? "") || undefined,
        },
      });
      break;
    }
    case "sueldos":
      {
        const baseSalary = Number(formData.get("baseSalaryPreviousMonth") ?? amount ?? 0);
        const increasePercentage = Number(formData.get("increasePercentage") ?? 0);
        const calculatedNewSalary = Number(
          formData.get("calculatedNewSalary") ?? baseSalary * (1 + increasePercentage / 100),
        );
        const manualFinalSalary = Number(formData.get("manualFinalSalary") ?? 0);
        const finalSalaryToPay = Number(
          formData.get("finalSalaryToPay") ?? (manualFinalSalary > 0 ? manualFinalSalary : calculatedNewSalary),
        );
        const employeeId = String(formData.get("employeeId"));
        const payroll = await prisma.employeePayroll.create({
          data: {
            employeeId,
            period,
            baseSalaryPreviousMonth: baseSalary,
            increasePercentage,
            calculatedNewSalary,
            manualFinalSalary: manualFinalSalary > 0 ? manualFinalSalary : null,
            finalSalaryToPay,
            manualAdjustments: Number(formData.get("manualAdjustments") ?? 0),
            observations: String(formData.get("payrollObservation") ?? "") || null,
            paymentMethod: String(formData.get("paymentMethod") ?? "TRANSFER") as never,
            paymentDate: String(formData.get("paymentDate") ?? "")
              ? new Date(String(formData.get("paymentDate")))
              : null,
            paymentStatus: status as never,
            createdById: user.id,
          },
        });
        const adjustmentAmount = Number(formData.get("adjustmentAmount") ?? 0);
        if (adjustmentAmount > 0) {
          await prisma.employeeAdjustment.create({
            data: {
              employeeId,
              period,
              type: String(formData.get("adjustmentType") ?? "DEBT") as never,
              description: String(formData.get("adjustmentDescription") ?? "Ajuste de empleado"),
              amount: adjustmentAmount,
              associatedPayMethod: String(formData.get("adjustmentPayMethod") ?? "") || null,
              status: String(formData.get("adjustmentStatus") ?? "APPLY_TO_SALARY") as never,
              date: new Date(),
              observations: String(formData.get("adjustmentObservation") ?? "") || null,
              createdById: user.id,
            },
          });
          await prisma.employeePayroll.update({
            where: { id: payroll.id },
            data: { finalSalaryToPay: finalSalaryToPay - adjustmentAmount },
          });
        }
      }
      break;
    case "pagos-recurrentes":
      {
        const newCategory = String(formData.get("newCategory") ?? "").trim();
        const rawFrom = Number(formData.get("dueDayFrom") ?? 1);
        const rawTo = Number(formData.get("dueDayTo") ?? rawFrom);
        const d1 = Number.isFinite(rawFrom) ? Math.min(31, Math.max(1, Math.trunc(rawFrom))) : 1;
        const d2 = Number.isFinite(rawTo) ? Math.min(31, Math.max(1, Math.trunc(rawTo))) : d1;
        const dueDayFrom = Math.min(d1, d2);
        const dueDayTo = Math.max(d1, d2);
      await prisma.recurrentPayment.create({
        data: {
          providerName: String(formData.get("providerName") ?? title),
          category: newCategory || String(formData.get("category") ?? "General"),
          description: String(formData.get("description") ?? "") || null,
          productService: String(formData.get("productService") ?? "") || null,
          frequency: String(formData.get("frequency") ?? "monthly"),
          dueDayFrom,
          dueDayTo,
          branchId: selectedBranchId,
          isActive: status !== "INACTIVE",
        },
      });
      }
      break;
    case "tarjetas":
      await prisma.card.create({
        data: {
          bank: String(formData.get("bank") ?? title),
          name: String(formData.get("cardName") ?? "Tarjeta"),
          type: String(formData.get("cardType") ?? "EXTENSION") as never,
          mainHolder: String(formData.get("mainHolder") ?? user.firstName),
          identifier: String(formData.get("identifier") ?? `AUTO-${Date.now().toString().slice(-4)}`),
          isActive: status !== "INACTIVE",
        },
      });
      break;
    case "tenencias":
      {
        const account = await prisma.bankAccount.create({
          data: {
            entity: String(formData.get("entity") ?? title),
            displayName: String(formData.get("displayName") ?? "Cuenta"),
            accountNumber: String(formData.get("accountNumber") ?? "") || null,
            cvu: String(formData.get("cvu") ?? "") || null,
            alias: String(formData.get("alias") ?? "") || null,
            accountType: String(formData.get("accountType") ?? "CHECKING") as never,
            currency: String(formData.get("currency") ?? "ARS") as never,
            branchId: selectedBranchId,
            isActive: true,
          },
        });
        await prisma.monthlyHolding.create({
          data: {
            accountId: account.id,
            period,
            closingBalance: Number(formData.get("closingBalance") ?? amount),
            observations: String(formData.get("holdingObservation") ?? "") || null,
            createdById: user.id,
          },
        });
      }
      break;
    case "facturacion":
      await prisma.billingRecord.create({
        data: {
          period,
          totalBilled: Number(formData.get("totalBilled") ?? amount),
          iva105: Number(formData.get("iva105") ?? 0),
          iva21: Number(formData.get("iva21") ?? 0),
          observations: String(formData.get("billingObservation") ?? "") || null,
          branchId: selectedBranchId,
          createdById: user.id,
        },
      });
      break;
    case "compras-rapidas":
      await prisma.quickPurchase.create({
        data: {
          provider: String(formData.get("provider") ?? title),
          amount: Number(formData.get("purchaseAmount") ?? amount),
          date: String(formData.get("purchaseDate") ?? "")
            ? new Date(String(formData.get("purchaseDate")))
            : new Date(),
          paid: formData.get("paid") === "on",
          loadedInManagementSystem: formData.get("loadedInManagementSystem") === "on",
          branchId: selectedBranchId,
          creatorId: user.id,
          observations: String(formData.get("purchaseObservation") ?? description) || null,
        },
      });
      break;
    case "presupuestos":
      await prisma.budgetRequest.create({
        data: {
          branchId: selectedBranchId,
          requesterId: user.id,
          subject: String(formData.get("subject") ?? title),
          description: String(formData.get("budgetDescription") ?? description),
          clientPhone: String(formData.get("clientPhone") ?? ""),
          clientName: String(formData.get("clientName") ?? ""),
          status: status as never,
          priority: String(formData.get("priority") ?? "MEDIUM") as never,
          whatsappLinkGenerated: `https://wa.me/${String(formData.get("clientPhone") ?? "").replace(/\D/g, "")}`,
        },
      });
      break;
    case "solicitudes-compra":
      await prisma.purchaseRequest.create({
        data: {
          branchId: selectedBranchId,
          requesterId: user.id,
          observations: String(formData.get("requestObservation") ?? description) || null,
          priority: String(formData.get("priority") ?? "MEDIUM") as never,
          generalStatus: status,
          items: {
            create: [
              {
                product: String(formData.get("product") ?? title),
                quantity: Number(formData.get("quantity") ?? 1),
                idealPrice: Number(formData.get("idealPrice") ?? amount),
                lineStatus: String(formData.get("lineStatus") ?? "PENDING") as never,
              },
            ],
          },
        },
      });
      break;
    case "solicitudes-factura":
      await prisma.invoiceRequest.create({
        data: {
          branchId: selectedBranchId,
          requesterId: user.id,
          orderNumber: String(formData.get("orderNumber") ?? title),
          invoiceType: String(formData.get("invoiceType") ?? "A"),
          clientDocument: String(formData.get("clientDocument") ?? ""),
          address: String(formData.get("invoiceAddress") ?? description),
          paymentMethod: String(formData.get("paymentMethod") ?? "Transferencia"),
          status: status as never,
          observations: String(formData.get("invoiceObservation") ?? "") || null,
          items: {
            create: [
              {
                product: String(formData.get("itemProduct") ?? "Producto"),
                quantity: Number(formData.get("itemQuantity") ?? 1),
                unitPrice: Number(formData.get("itemUnitPrice") ?? amount),
                subtotal:
                  Number(formData.get("itemQuantity") ?? 1) *
                  Number(formData.get("itemUnitPrice") ?? amount),
              },
            ],
          },
        },
      });
      break;
    case "usuarios":
      await prisma.user.create({
        data: {
          firstName: title || "Nombre",
          lastName: description || "Apellido",
          email: String(formData.get("email")),
          username: String(formData.get("username")),
          passwordHash: user.passwordHash,
          roleId: String(formData.get("roleId")),
          branches: { create: [{ branchId: selectedBranchId, isPrimary: true }] },
        },
      });
      break;
    case "chats":
      await prisma.conversation.create({
        data: {
          type: "GROUP",
          title,
          createdById: user.id,
          participants: { create: [{ userId: user.id }] },
        },
      });
      break;
    case "envios": {
      const orderNumber = String(formData.get("orderNumber") ?? title);
      await prisma.shippingRequest.create({
        data: {
          branchId: selectedBranchId,
          requesterId: user.id,
          orderNumber,
          address: String(formData.get("shippingAddress") ?? "").trim() || "—",
          postalCode: String(formData.get("postalCode") ?? "").trim() || "—",
          status: status as never,
          generalObservations: String(formData.get("shippingObservation") ?? "").trim() || null,
          items: {
            create: [
              {
                product: String(formData.get("shippingProduct") ?? "Pedido").trim() || "Pedido",
                quantity: formData.get("shippingQuantity")
                  ? Number(formData.get("shippingQuantity"))
                  : null,
                suggestedPrice: formData.get("suggestedPrice")
                  ? Number(formData.get("suggestedPrice"))
                  : null,
                lineStatus: String(formData.get("shippingLineStatus") ?? "") || null,
              },
            ],
          },
        },
      });
      break;
    }
    case "notificaciones":
      await prisma.notification.create({
        data: { userId: user.id, branchId: selectedBranchId, title, body: description, type: "SYSTEM", relatedPath: "/" },
      });
      break;
    default:
      throw new Error("Módulo no implementado");
  }

  await prisma.auditLog.create({
    data: { userId: user.id, branchId: selectedBranchId, module: modulo, action: "create", entity: modulo },
  });
  revalidatePath(`/${modulo}`);
  redirect(safeRedirectAfterCreate(modulo, String(formData.get("redirectTo") ?? "")));
}

export async function updateRecord(modulo: string, formData: FormData) {
  const user = await assertAccess(modulo, "edit");
  const id = String(formData.get("id"));
  const title = String(formData.get("title") ?? "");
  const description = String(formData.get("description") ?? "");
  const status = String(formData.get("status") ?? "");

  switch (modulo) {
    case "avisos": {
      const orderNumber = String(formData.get("orderNumber") ?? "").trim();
      const clientPhoneRaw = String(formData.get("clientPhone") ?? "").trim();
      const digits = normalizePhoneDigitsArgentina(clientPhoneRaw);
      const noticeTitleInput = String(formData.get("noticeTitle") ?? formData.get("title") ?? "").trim();
      const descriptionInput = String(
        formData.get("description") ?? formData.get("noticeDescription") ?? "",
      );
      const existing = await prisma.notice.findUnique({
        where: { id },
        select: { title: true, status: true },
      });
      if (!existing) {
        throw new Error("Aviso no encontrado");
      }
      const nextTitle = orderNumber
        ? `Pedido ${orderNumber}`
        : noticeTitleInput || title.trim() || existing.title || "Aviso operativo";
      const statusRaw = String(formData.get("status") ?? "").trim();
      const nextStatus: NoticeStatus = NOTICE_STATUSES.includes(statusRaw as NoticeStatus)
        ? (statusRaw as NoticeStatus)
        : existing.status;
      await prisma.notice.update({
        where: { id },
        data: {
          title: nextTitle,
          description: descriptionInput,
          orderNumber: orderNumber || null,
          clientPhone: clientPhoneRaw || null,
          whatsappLinkGenerated: digits ? `https://wa.me/${digits}` : null,
          status: nextStatus,
        },
      });
      break;
    }
    case "presupuestos":
      await prisma.budgetRequest.update({ where: { id }, data: { subject: title, description, status: status as never } });
      break;
    case "solicitudes-compra":
      await prisma.purchaseRequest.update({ where: { id }, data: { observations: description, generalStatus: status } });
      break;
    case "solicitudes-factura":
      await prisma.invoiceRequest.update({ where: { id }, data: { address: description, status: status as never } });
      break;
    case "envios":
      await prisma.shippingRequest.update({
        where: { id },
        data: {
          orderNumber: String(formData.get("orderNumber") ?? title),
          generalObservations: String(formData.get("generalObservations") ?? description) || null,
          status: status as never,
        },
      });
      break;
    case "compras-rapidas":
      await prisma.quickPurchase.update({ where: { id }, data: { observations: description, paid: status === "PAID" } });
      break;
    case "notificaciones":
      await prisma.notification.update({ where: { id }, data: { title, body: description, isRead: status === "READ" } });
      break;
    default:
      throw new Error("Edición para este módulo aún no configurada");
  }

  await prisma.auditLog.create({ data: { userId: user.id, module: modulo, action: "edit", entity: modulo, entityId: id } });
  revalidatePath(`/${modulo}`);
  redirect(safeRedirectAfterEdit(modulo, String(formData.get("redirectTo") ?? "")));
}
