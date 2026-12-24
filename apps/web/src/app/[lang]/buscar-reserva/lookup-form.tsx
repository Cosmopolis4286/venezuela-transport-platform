'use client';

import { parseLookupCode, parseLookupDocument } from '@vtp/shared-types';
import { Search } from 'lucide-react';
import { useActionState, useEffect, useRef, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { initialFormState } from '@/lib/form-state';
import type { Messages } from '@/i18n/messages';
import { lookupBooking } from './actions';

/**
 * The lookup form. Fields are controlled (React clears an uncontrolled form after its action, which
 * would erase what the person typed), checked here before sending and again on the server.
 */
export function LookupForm({
  lang,
  initialCode,
  t,
}: {
  lang: string;
  initialCode: string;
  t: Messages['lookup'];
}) {
  const [state, formAction, pending] = useActionState(lookupBooking, initialFormState);
  const [code, setCode] = useState(initialCode);
  const [idNumber, setIdNumber] = useState('');
  const [errors, setErrors] = useState<{ code?: string; documentNumber?: string }>({});
  const shown = { ...state.fieldErrors, ...errors };
  const documentRef = useRef<HTMLInputElement>(null);
  // Coming from the WhatsApp or e-mail link the code is already there: go to what is missing.
  useEffect(() => {
    if (parseLookupCode(initialCode)) documentRef.current?.focus();
  }, [initialCode]);

  const check = () => {
    const next = {
      ...(parseLookupCode(code) ? {} : { code: t.codeInvalid }),
      ...(parseLookupDocument(idNumber) ? {} : { documentNumber: t.documentInvalid }),
    };
    setErrors(next);
    // Put the cursor on the first field that needs fixing.
    if (next.code) document.getElementById('code')?.focus();
    else if (next.documentNumber) documentRef.current?.focus();
    return Object.keys(next).length === 0;
  };

  return (
    <form
      action={formAction}
      noValidate
      onSubmit={(event) => {
        if (!check()) event.preventDefault();
      }}
      className="flex flex-col gap-5"
    >
      <input type="hidden" name="lang" value={lang} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="code">{t.code}</Label>
        <Input
          id="code"
          name="code"
          value={code}
          onChange={(event) => {
            setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9 -]/g, ''));
            setErrors((current) => ({ ...current, code: undefined }));
          }}
          onPaste={(event) => {
            // A pasted "Código: vtp 7k3qxa " (from a message) becomes VTP-7K3QXA.
            const pasted = parseLookupCode(event.clipboardData.getData('text'));
            if (!pasted) return;
            event.preventDefault();
            setCode(pasted);
            setErrors((current) => ({ ...current, code: undefined }));
            documentRef.current?.focus();
          }}
          onBlur={() => {
            const parsed = parseLookupCode(code);
            if (parsed) setCode(parsed);
            else if (code) setErrors({ ...errors, code: t.codeInvalid });
          }}
          maxLength={14}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="next"
          placeholder="VTP-7K3QXA"
          className="font-mono tracking-wider uppercase"
          aria-invalid={shown.code ? true : undefined}
          aria-describedby="code-help"
        />
        <p
          id="code-help"
          className={shown.code ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}
        >
          {shown.code ?? t.codeHint}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="documentNumber">{t.document}</Label>
        <Input
          id="documentNumber"
          name="documentNumber"
          value={idNumber}
          ref={documentRef}
          onChange={(event) => {
            setIdNumber(event.target.value.toUpperCase().replace(/[^A-Z0-9.\- ]/g, ''));
            setErrors((current) => ({ ...current, documentNumber: undefined }));
          }}
          maxLength={18}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          placeholder="V-12345678"
          aria-invalid={shown.documentNumber ? true : undefined}
          aria-describedby="document-help"
        />
        <p
          id="document-help"
          className={
            shown.documentNumber ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'
          }
        >
          {shown.documentNumber ?? t.documentHint}
        </p>
      </div>
      <div aria-live="polite">
        {state.error && !state.fieldErrors ? (
          <Alert variant="destructive">{state.error}</Alert>
        ) : null}
      </div>
      <Button type="submit" size="lg" disabled={pending}>
        <Search className="h-4 w-4" />
        {pending ? t.submitting : t.submit}
      </Button>
      <p className="text-xs text-muted-foreground">{t.privacy}</p>
    </form>
  );
}
