import { PrismaClient, Priority } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  await prisma.auditLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.readReceipt.deleteMany();
  await prisma.message.deleteMany();
  await prisma.conversationParticipant.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.shippingConfirmation.deleteMany();
  await prisma.shippingRequestItem.deleteMany();
  await prisma.shippingRequest.deleteMany();
  await prisma.invoiceRequestItem.deleteMany();
  await prisma.invoiceRequest.deleteMany();
  await prisma.purchaseRequestItem.deleteMany();
  await prisma.purchaseRequest.deleteMany();
  await prisma.budgetResponse.deleteMany();
  await prisma.budgetRequest.deleteMany();
  await prisma.quickPurchase.deleteMany();
  await prisma.billingRecord.deleteMany();
  await prisma.monthlyHolding.deleteMany();
  await prisma.bankAccount.deleteMany();
  await prisma.cardSummaryPersonShare.deleteMany();
  await prisma.cardMonthlySummary.deleteMany();
  await prisma.card.deleteMany();
  await prisma.recurrentPaymentRun.deleteMany();
  await prisma.recurrentPayment.deleteMany();
  await prisma.employeeAdjustment.deleteMany();
  await prisma.employeePayroll.deleteMany();
  await prisma.employee.deleteMany();
  await prisma.noticeComment.deleteMany();
  await prisma.notice.deleteMany();
  await prisma.userPermission.deleteMany();
  await prisma.rolePermission.deleteMany();
  await prisma.permission.deleteMany();
  await prisma.userBranch.deleteMany();
  await prisma.user.deleteMany();
  await prisma.role.deleteMany();
  await prisma.branch.deleteMany();

  const [branchA, branchB] = await Promise.all([
    prisma.branch.create({ data: { code: "LOCAL_A", name: "Local A - Centro" } }),
    prisma.branch.create({ data: { code: "LOCAL_B", name: "Local B - Norte" } }),
  ]);

  const adminRole = await prisma.role.create({
    data: { key: "admin", name: "Administrador global", isSystem: true },
  });
  const operatorRole = await prisma.role.create({
    data: { key: "operador", name: "Operador", isSystem: true },
  });

  const modules = [
    "dashboard",
    "notices",
    "payroll",
    "recurrent",
    "cards",
    "holdings",
    "billing",
    "quick-purchases",
    "budgets",
    "purchase-requests",
    "invoice-requests",
    "users",
    "chat",
    "shipping",
    "notifications",
    "audit",
  ];
  const actions = ["view", "create", "edit", "delete", "approve", "respond", "export"];

  const permissions = await Promise.all(
    modules.flatMap((module) =>
      actions.map((action) =>
        prisma.permission.create({
          data: {
            module,
            action,
            key: `${module}.${action}`,
            description: `${module} ${action}`,
          },
        }),
      ),
    ),
  );

  await prisma.rolePermission.createMany({
    data: permissions.map((permission) => ({
      roleId: adminRole.id,
      permissionId: permission.id,
    })),
  });

  await prisma.rolePermission.createMany({
    data: permissions
      .filter((p) => !p.key.startsWith("payroll.") && !p.key.startsWith("users.") && !p.key.startsWith("audit."))
      .map((permission) => ({
        roleId: operatorRole.id,
        permissionId: permission.id,
      })),
  });

  const passwordHash = await bcrypt.hash("Admin1234!", 12);
  const admin = await prisma.user.create({
    data: {
      firstName: "Santiago",
      lastName: "Admin",
      email: "admin@thegamershop.local",
      username: "admin",
      passwordHash,
      roleId: adminRole.id,
      branches: { create: [{ branchId: branchA.id, isPrimary: true }, { branchId: branchB.id }] },
    },
  });

  const operatorA = await prisma.user.create({
    data: {
      firstName: "Lucia",
      lastName: "Operaciones",
      email: "lucia@thegamershop.local",
      username: "lucia",
      passwordHash: await bcrypt.hash("User1234!", 12),
      roleId: operatorRole.id,
      branches: { create: [{ branchId: branchA.id, isPrimary: true }] },
    },
  });

  await prisma.user.create({
    data: {
      firstName: "Bruno",
      lastName: "Ventas",
      email: "bruno@thegamershop.local",
      username: "bruno",
      passwordHash: await bcrypt.hash("User1234!", 12),
      roleId: operatorRole.id,
      branches: { create: [{ branchId: branchB.id, isPrimary: true }] },
    },
  });

  const employee = await prisma.employee.create({
    data: {
      firstName: "Florencia",
      lastName: "Pérez",
      roleTitle: "Vendedora",
      branchId: branchA.id,
      hireDate: new Date("2024-02-01"),
      createdById: admin.id,
    },
  });

  await prisma.employeePayroll.create({
    data: {
      employeeId: employee.id,
      period: "2026-03",
      baseSalaryPreviousMonth: 850000,
      increasePercentage: 8,
      calculatedNewSalary: 918000,
      finalSalaryToPay: 890000,
      manualAdjustments: 0,
      paymentMethod: "TRANSFER",
      paymentStatus: "PENDING",
      createdById: admin.id,
    },
  });

  await prisma.employeeAdjustment.create({
    data: {
      employeeId: employee.id,
      period: "2026-03",
      type: "DISCOUNT",
      description: "Adelanto de caja",
      amount: 28000,
      status: "APPLY_TO_SALARY",
      date: new Date("2026-03-18"),
      createdById: admin.id,
    },
  });

  const notice = await prisma.notice.create({
    data: {
      branchId: branchA.id,
      title: "Pedido PED-DEMO-01",
      orderNumber: "PED-DEMO-01",
      description: "Cliente frecuente solicita stock urgente.",
      clientPhone: "+5491198765432",
      whatsappLinkGenerated: "https://wa.me/5491198765432",
      type: "pedido",
      priority: Priority.URGENT,
      creatorId: operatorA.id,
      assigneeId: admin.id,
    },
  });

  await prisma.noticeComment.create({
    data: {
      noticeId: notice.id,
      authorId: admin.id,
      message: "Revisado, se coordina compra hoy.",
    },
  });

  const recurrent = await prisma.recurrentPayment.create({
    data: {
      providerName: "AYSA",
      category: "Servicios",
      frequency: "monthly",
      branchId: branchA.id,
    },
  });

  await prisma.recurrentPaymentRun.create({
    data: {
      recurrentPaymentId: recurrent.id,
      period: "2026-03",
      provider: "AYSA",
      amountPreviousMonth: 120000,
      amountCurrent: 130000,
      status: "PENDING",
      createdById: admin.id,
    },
  });

  const card = await prisma.card.create({
    data: {
      bank: "Banco Nación",
      name: "Visa Empresa",
      type: "PRIMARY",
      mainHolder: "Santiago Admin",
      identifier: "4456",
    },
  });

  await prisma.cardMonthlySummary.create({
    data: {
      cardId: card.id,
      period: "2026-03",
      spendingArs: 512000,
      spendingUsd: 250,
      manualIva: 107520,
      totalArs: 619520,
      totalUsd: 250,
      createdById: admin.id,
    },
  });

  const account = await prisma.bankAccount.create({
    data: {
      entity: "Banco Galicia",
      displayName: "Cuenta Corriente Operativa",
      accountType: "CHECKING",
      currency: "ARS",
      branchId: branchA.id,
    },
  });

  await prisma.monthlyHolding.create({
    data: {
      accountId: account.id,
      period: "2026-03",
      closingBalance: 2450000,
      createdById: admin.id,
    },
  });

  await prisma.billingRecord.create({
    data: {
      period: "2026-03",
      totalBilled: 14500000,
      iva105: 350000,
      iva21: 1500000,
      branchId: branchA.id,
      createdById: admin.id,
    },
  });

  await prisma.quickPurchase.create({
    data: {
      provider: "Distribuidor Gamer AR",
      amount: 340000,
      paid: false,
      loadedInManagementSystem: false,
      date: new Date("2026-03-20"),
      branchId: branchA.id,
      creatorId: operatorA.id,
      observations: "Comprar mousepads XL",
    },
  });

  const budgetRequest = await prisma.budgetRequest.create({
    data: {
      branchId: branchA.id,
      requesterId: operatorA.id,
      subject: "Presupuesto PC gamer media",
      description: "Cliente pide i5 + 4060",
      clientPhone: "+5491162233344",
      clientName: "Juan López",
      priority: "HIGH",
    },
  });

  await prisma.budgetResponse.create({
    data: {
      requestId: budgetRequest.id,
      responderId: admin.id,
      messageText: "Se cotizó equipo en ARS con 3 meses de garantía.",
      observation: "Revisar stock de gabinete.",
    },
  });

  const purchaseRequest = await prisma.purchaseRequest.create({
    data: {
      branchId: branchA.id,
      requesterId: operatorA.id,
      priority: "HIGH",
      observations: "Reposición por quiebre de stock en periféricos",
      items: {
        create: [
          { product: "Mouse Logitech G203", quantity: 20, idealPrice: 24000, lineStatus: "PENDING" },
          { product: "Teclado Redragon K552", quantity: 10, idealPrice: 65000, lineStatus: "CONFIRMED" },
        ],
      },
    },
  });

  await prisma.invoiceRequest.create({
    data: {
      branchId: branchA.id,
      requesterId: operatorA.id,
      orderNumber: "PED-1302",
      invoiceType: "A",
      clientDocument: "30-12345678-9",
      address: "Av. Corrientes 1234",
      paymentMethod: "Transferencia",
      status: "PENDING",
      items: {
        create: [{ product: "Placa RTX 4070", quantity: 1, unitPrice: 950000, subtotal: 950000 }],
      },
    },
  });

  const convo = await prisma.conversation.create({
    data: {
      type: "GROUP",
      title: "Operaciones Local A",
      createdById: admin.id,
      participants: {
        create: [{ userId: admin.id }, { userId: operatorA.id }],
      },
    },
  });

  await prisma.message.create({
    data: {
      conversationId: convo.id,
      senderId: admin.id,
      text: "Equipo, priorizar pedidos urgentes de periféricos.",
    },
  });

  const shipping = await prisma.shippingRequest.create({
    data: {
      branchId: branchA.id,
      requesterId: operatorA.id,
      orderNumber: "PED-2201",
      address: "San Martín 555",
      postalCode: "1406",
      clientPhone: "+5491123456789",
      whatsappLinkGenerated: "https://wa.me/5491123456789",
      generalObservations: "Cliente retira por ventanilla.",
      status: "COORDINATING",
      items: {
        create: [{ product: "Auriculares HyperX", quantity: 1, suggestedPrice: 12000 }],
      },
    },
  });

  await prisma.shippingConfirmation.create({
    data: {
      shippingRequestId: shipping.id,
      done: true,
      observations: "Se despacha en 2 horas.",
      confirmedById: admin.id,
    },
  });

  await prisma.notification.create({
    data: {
      userId: admin.id,
      branchId: branchA.id,
      title: "Nuevo presupuesto pendiente",
      body: "Hay una solicitud de presupuesto para responder.",
      type: "BUDGET_REQUEST_NEW",
      relatedPath: "/presupuestos",
    },
  });

  await prisma.auditLog.create({
    data: {
      userId: admin.id,
      branchId: branchA.id,
      module: "seed",
      action: "create",
      entity: "initial_data",
      entityId: purchaseRequest.id,
      metadata: { source: "prisma-seed" },
    },
  });
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
