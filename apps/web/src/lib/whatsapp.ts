/**
 * Normaliza teléfonos argentinos a dígitos para wa.me (sin +).
 * Acepta +54 9 11 1234-5678, 11 1234-5678, 5491112345678, etc.
 */
export function normalizePhoneDigitsArgentina(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("54")) return d;
  if (d.startsWith("15") && d.length >= 10) {
    d = d.slice(2);
  }
  if (d.length === 10) {
    return `549${d}`;
  }
  if (d.length === 11 && d.startsWith("9")) {
    return `54${d}`;
  }
  return `54${d}`;
}

export function buildWhatsAppUrl(phoneRaw: string, message: string): string {
  const digits = normalizePhoneDigitsArgentina(phoneRaw);
  if (!digits) return "#";
  const text = encodeURIComponent(message.trim());
  return `https://wa.me/${digits}?text=${text}`;
}

/** Mensajes rápidos para avisos operativos / pedidos (cliente final). */
export const OPERATIONAL_WHATSAPP_PRESETS = [
  {
    id: "listo",
    label: "Pedido listo",
    getText: (order: string) =>
      `Hola! Te avisamos desde The Gamer Shop que tu pedido ${order} ya está listo. Cualquier consulta, escribinos. ¡Gracias!`,
  },
  {
    id: "camino",
    label: "En camino",
    getText: (order: string) =>
      `Hola! Tu pedido ${order} está en camino. Te avisamos cuando llegue. The Gamer Shop.`,
  },
  {
    id: "retiro",
    label: "Listo para retirar",
    getText: (order: string) =>
      `Hola! Tu pedido ${order} está listo para retirar en el local. Te esperamos. The Gamer Shop.`,
  },
] as const;

/** @deprecated usar OPERATIONAL_WHATSAPP_PRESETS */
export const SHIPPING_WHATSAPP_PRESETS = OPERATIONAL_WHATSAPP_PRESETS;
