'use client';

import {
  createContext,
  startTransition,
  useActionState,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { useFormStatus } from 'react-dom';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/use-toast';
import { connectionText } from '@/i18n/connection';
import { guardAction } from '@/lib/guard-action';
import { initialFormState, type FormState } from '@/lib/form-state';
import { cn } from '@/lib/utils';

/** The connection texts in the language of the page (the portal is Spanish). */
const text = () => connectionText(document.documentElement.lang.slice(0, 5));

/**
 * A form bound to a Server Action that shows its success or error message. Hidden inputs carry
 * ids; the action re-authorizes with the API, so tampering with them only produces an API error.
 * Children must be serializable (Server Components can't pass functions): use SubmitButton for
 * pending state.
 *
 * React resets a form after its action runs, even when the action fails, which would erase what
 * the user typed — and a reset `<select>` shows its first-render value, not the saved one. The form
 * is therefore submitted manually and only "add" forms (`resetOnSuccess`) are cleared on success.
 */
export function ActionForm({
  action,
  hidden,
  children,
  className,
  resetOnSuccess = false,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  hidden?: Record<string, string>;
  children: React.ReactNode;
  className?: string;
  /** Clear the fields after a successful submit (forms that add something new). */
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(
    guardAction(action, () => text().formFailed),
    initialFormState,
  );
  const [offline, setOffline] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const errorId = useId();
  // Field errors from the API: mark the controls they name, point them at the error message and
  // move the focus to the first one, so a keyboard or screen-reader user lands on what to fix.
  useEffect(() => {
    // A failure inside a collapsed «details» (delay, cancel…) must not stay hidden.
    if (state.error) formRef.current?.closest('details')?.setAttribute('open', '');
  }, [state]);
  useEffect(() => {
    const form = formRef.current;
    if (!form || !state.fieldErrors) return;
    let first: HTMLElement | null = null;
    for (const name of Object.keys(state.fieldErrors)) {
      const control = form.elements.namedItem(name);
      if (control instanceof HTMLElement && !(control instanceof RadioNodeList)) {
        control.setAttribute('aria-invalid', 'true');
        control.setAttribute('aria-describedby', errorId);
        first ??= control;
      }
    }
    first?.focus();
  }, [state, errorId]);
  useEffect(() => {
    if (resetOnSuccess && state.success) formRef.current?.reset();
    // A success is a passing confirmation (toast); an error stays next to the fields to fix.
    if (state.success) toast({ variant: 'success', description: state.success });
  }, [state, resetOnSuccess]);
  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={(event) => {
        event.preventDefault();
        // No network: don't even try, and keep what was typed.
        if (!navigator.onLine) {
          setOffline(true);
          return;
        }
        setOffline(false);
        // Keep the clicked button's name/value (e.g. decision=approve).
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const data = new FormData(event.currentTarget, submitter);
        startTransition(() => formAction(data));
      }}
      onInput={(event) => {
        // Typing in a field marked invalid clears the mark: the person is already fixing it.
        const target = event.target as HTMLElement;
        if (target.getAttribute?.('aria-invalid') === 'true') {
          target.removeAttribute('aria-invalid');
          target.removeAttribute('aria-describedby');
        }
      }}
      className={cn('flex flex-col gap-3', className)}
    >
      {Object.entries(hidden ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <PendingContext value={pending}>{children}</PendingContext>
      {offline ? (
        <Alert variant="destructive" role="alert">
          {text().formOffline}
        </Alert>
      ) : null}
      {state.error && !offline ? (
        <Alert variant="destructive" id={errorId} className="whitespace-pre-line">
          {state.error}
        </Alert>
      ) : null}
    </form>
  );
}

const PendingContext = createContext(false);

/** Submit button disabled while its form's action is running. */
export function SubmitButton({
  confirm,
  confirmTitle,
  confirmLabel,
  onClick,
  ...props
}: React.ComponentProps<typeof Button> & {
  /**
   * Asks for confirmation (a dialog with «Cancelar» and «Sí, continuar») before submitting: a text,
   * or a function of the form that returns the text (or null to not ask). Functions only from
   * Client Components. Use it for what is hard to undo, moves money or reaches other people.
   */
  confirm?: string | ((form: HTMLFormElement) => string | null);
  /** Heading of the confirmation; defaults to «¿Confirmas esta acción?». */
  confirmTitle?: string;
  /** Text of the button that goes ahead; defaults to «Sí, continuar». */
  confirmLabel?: string;
}) {
  const { pending: nativePending } = useFormStatus();
  const pending = useContext(PendingContext) || nativePending;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState<string | null>(null);
  return (
    <>
      <Button
        ref={buttonRef}
        type="submit"
        {...props}
        disabled={pending || props.disabled}
        onClick={(event) => {
          onClick?.(event);
          if (!confirm || event.defaultPrevented) return;
          const message =
            typeof confirm === 'string'
              ? confirm
              : event.currentTarget.form
                ? confirm(event.currentTarget.form)
                : null;
          if (!message) return;
          event.preventDefault();
          setAsking(message);
        }}
      />
      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(open) => {
          if (!open) setAsking(null);
        }}
        description={asking ?? ''}
        title={confirmTitle}
        confirmLabel={confirmLabel}
        destructive={props.variant === 'destructive'}
        onConfirm={() => {
          const button = buttonRef.current;
          setAsking(null);
          // The same submit the click would have made, with this button as the submitter.
          if (button?.form) button.form.requestSubmit(button);
        }}
      />
    </>
  );
}
