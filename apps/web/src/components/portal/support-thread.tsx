import { type SupportMessage } from '@vtp/shared-types';
import { formatDateTime } from '@/lib/labels';
import { cn } from '@/lib/utils';

/**
 * The conversation of a support request. `viewer` says whose side is «mine»: the person sees their
 * own messages on the right and «Soporte VTP» on the left; support sees it the other way round.
 */
export function SupportThread({
  messages,
  viewer,
}: {
  messages: SupportMessage[];
  viewer: 'person' | 'staff';
}) {
  return (
    <ol className="flex flex-col gap-3" aria-label="Conversación">
      {messages.map((message) => {
        const mine = viewer === 'staff' ? message.fromStaff : !message.fromStaff;
        const author = message.fromStaff ? 'Soporte VTP' : viewer === 'staff' ? 'La persona' : 'Tú';
        return (
          <li
            key={message.id}
            className={cn('flex flex-col gap-1', mine ? 'items-end' : 'items-start')}
          >
            <div
              className={cn(
                'max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-line',
                mine ? 'bg-primary text-primary-foreground' : 'bg-muted',
              )}
            >
              {message.body}
            </div>
            <span className="px-1 text-xs text-muted-foreground">
              {author} · {formatDateTime(message.createdAt)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
