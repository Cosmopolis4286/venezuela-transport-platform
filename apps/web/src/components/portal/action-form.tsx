'use client';

import {
  createContext,
  startTransition,
  useActionState,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useFormStatus } from 'react-dom';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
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
        <Alert variant="destructive" className="whitespace-pre-line">
          {state.error}
        </Alert>
      ) : null}
    </form>
  );
}

const PendingContext = createContext(false);

/** Submit button disabled while its form's action is running. */
export function SubmitButton(props: React.ComponentProps<typeof Button>) {
  const { pending: nativePending } = useFormStatus();
  const pending = useContext(PendingContext) || nativePending;
  return <Button type="submit" {...props} disabled={pending || props.disabled} />;
}
