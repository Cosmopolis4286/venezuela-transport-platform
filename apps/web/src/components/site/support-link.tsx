import { whatsappLink } from '@vtp/shared-types';
import { MessageCircle } from 'lucide-react';
import type { Messages } from '@/i18n/messages';
import { getSupport } from '@/lib/server/network';

/** "Message us on WhatsApp", when the server has a support number (`SUPPORT_WHATSAPP`). */
export async function SupportLink({ t }: { t: Messages['support'] }) {
  const number = (await getSupport()).whatsapp;
  if (!number) return null;
  return (
    <a
      href={whatsappLink(number, t.message)}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 rounded-full border border-white/25 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-white/10"
    >
      <MessageCircle className="h-4 w-4" aria-hidden="true" />
      {t.whatsapp}
    </a>
  );
}
