'use client';

import { Eye, EyeOff } from 'lucide-react';
import * as React from 'react';
import { Input, type InputProps } from '@/components/ui/input';

/**
 * Password field with a show/hide button and a caps-lock warning. The value is only revealed by
 * the person pressing the button, and hides again when the field loses focus for good (tab away).
 */
export function PasswordInput({ onKeyUp, onBlur, ...props }: Omit<InputProps, 'type'>) {
  const [visible, setVisible] = React.useState(false);
  const [capsLock, setCapsLock] = React.useState(false);
  const warningId = `${props.id ?? 'password'}-caps`;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative">
        <Input
          {...props}
          type={visible ? 'text' : 'password'}
          className="pr-11"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-describedby={capsLock ? warningId : props['aria-describedby']}
          onKeyUp={(event) => {
            setCapsLock(event.getModifierState('CapsLock'));
            onKeyUp?.(event);
          }}
          onBlur={(event) => {
            setCapsLock(false);
            onBlur?.(event);
          }}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          // Not "contraseña" in the name: the field's own label must stay the only match for it.
          aria-label={visible ? 'Ocultar' : 'Mostrar'}
          aria-controls={props.id}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {capsLock ? (
        <p id={warningId} role="status" className="text-xs text-amber-700 dark:text-amber-400">
          Tienes las mayúsculas activadas.
        </p>
      ) : null}
    </div>
  );
}
