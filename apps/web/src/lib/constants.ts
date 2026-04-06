export const APP_NAME = "The Gamer Shop ERP";

export const MODULES = [
  { key: "dashboard", label: "Dashboard", path: "/" },
  { key: "notices", label: "Avisos operativos", path: "/avisos" },
  { key: "payroll", label: "Sueldos y gastos", path: "/sueldos" },
  { key: "recurrent", label: "Pagos recurrentes", path: "/pagos-recurrentes" },
  { key: "cards", label: "Tarjetas y extensiones", path: "/tarjetas" },
  { key: "holdings", label: "Tenencias bancarias", path: "/tenencias" },
  { key: "billing", label: "Facturación mensual", path: "/facturacion" },
  { key: "quick-purchases", label: "Compras rápidas", path: "/compras-rapidas" },
  { key: "budgets", label: "Solicitudes de presupuesto", path: "/presupuestos" },
  { key: "purchase-requests", label: "Solicitudes de compra", path: "/solicitudes-compra" },
  { key: "invoice-requests", label: "Solicitudes de factura", path: "/solicitudes-factura" },
  { key: "users", label: "Usuarios y permisos", path: "/usuarios" },
  { key: "chat", label: "Chats internos", path: "/chats" },
  { key: "shipping", label: "Solicitudes de envío", path: "/envios" },
  { key: "notifications", label: "Notificaciones", path: "/notificaciones" },
  { key: "audit", label: "Auditoría", path: "/auditoria" },
] as const;
