'use client';

/**
 * Suggested answers under a textarea: one tap copies the text into it so the operator can edit
 * and send it. The texts come from the server page; nothing is sent from here.
 */
export function QuickReplies({ targetId, options }: { targetId: string; options: string[] }) {
  const fill = (value: string) => {
    const field = document.getElementById(targetId) as HTMLTextAreaElement | null;
    if (!field) return;
    // Through the native setter so React sees the change in a controlled or uncontrolled field.
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    setter?.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.focus();
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">Respuestas sugeridas:</span>
      {options.map((option, index) => (
        <button
          key={option}
          type="button"
          onClick={() => fill(option)}
          title={option}
          className="rounded-full border px-3 py-1 text-xs hover:bg-muted"
        >
          Opción {index + 1}
        </button>
      ))}
    </div>
  );
}
