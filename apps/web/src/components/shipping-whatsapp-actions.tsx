"use client";

import { buildWhatsAppUrl, OPERATIONAL_WHATSAPP_PRESETS } from "@/lib/whatsapp";

type Props = {
  orderNumber: string;
  clientPhone: string | null;
};

/** Avisos operativos / pedido listo — WhatsApp al cliente. */
export function OperationalWhatsAppActions({ orderNumber, clientPhone }: Props) {
  if (!clientPhone?.trim()) {
    return (
      <p className="text-sm text-amber-200/90 rounded-lg border border-amber-900/60 bg-amber-950/30 px-3 py-2">
        Cargá el teléfono del cliente en el registro para habilitar WhatsApp.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-zinc-400">Acciones rápidas — se abre WhatsApp Web o la app con el mensaje listo:</p>
      <div className="flex flex-wrap gap-2">
        {OPERATIONAL_WHATSAPP_PRESETS.map((preset) => {
          const href = buildWhatsAppUrl(clientPhone, preset.getText(orderNumber));
          return (
            <a
              key={preset.id}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 px-3 py-2 text-sm font-medium text-white transition"
            >
              <span aria-hidden>💬</span>
              {preset.label}
            </a>
          );
        })}
      </div>
    </div>
  );
}

/** @deprecated usar OperationalWhatsAppActions */
export const ShippingWhatsAppActions = OperationalWhatsAppActions;
