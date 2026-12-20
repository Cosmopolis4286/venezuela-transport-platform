import { whatsappLink } from '@vtp/shared-types';
import type { Messages } from '@/i18n/messages';
import { getSupport } from '@/lib/server/network';

/** "Message us on WhatsApp", when the server has a support number (`SUPPORT_WHATSAPP`). */
export async function SupportLink({
  t,
  className = 'font-medium text-white hover:underline',
}: {
  t: Messages['support'];
  /** The default suits the dark footer. */
  className?: string;
}) {
  const number = (await getSupport()).whatsapp;
  if (!number) return null;
  return (
    <a
      href={whatsappLink(number, t.message)}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
    >
      {t.whatsapp}
    </a>
  );
}
