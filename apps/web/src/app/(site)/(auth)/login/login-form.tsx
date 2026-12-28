'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { nextContext } from '@/lib/login-hints';
import { cn } from '@/lib/utils';
import { CodeForm } from './code-form';
import { PasskeyButton } from './passkey-button';
import { PasswordForm } from './password-form';
import { useRemembered } from './use-remembered';

const MODE_KEY = 'vtp.login.mode';
const MODES = ['code', 'password'] as const;
const MODE_LABEL = { code: 'Con código', password: 'Con contraseña' } as const;

export function LoginForm() {
  const params = useSearchParams();
  const next = params.get('next') ?? '/portal';
  const [mode, setMode] = useRemembered(MODE_KEY, MODES, 'code');
  const why = nextContext(next);

  return (
    <Card className="motion-safe:animate-slide-up">
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Bienvenido de nuevo</CardTitle>
          <CardDescription>
            {why ?? 'Usa un código por teléfono o correo, o tu contraseña.'}
          </CardDescription>
        </div>
        {params.get('expired') ? <Alert>Tu sesión expiró. Inicia sesión de nuevo.</Alert> : null}
        {params.get('deleted') ? (
          <Alert variant="success">
            Borramos tu cuenta y tus datos personales. Gracias por usar VTP.
          </Alert>
        ) : null}
        <div
          role="tablist"
          className="relative grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-sm"
        >
          {/* The white pill slides under the chosen tab. */}
          <span
            aria-hidden
            className={cn(
              'absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-md bg-background shadow-sm',
              'motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out',
              mode === 'password' && 'translate-x-[calc(100%+0.25rem)]',
            )}
          />
          {MODES.map((value) => (
            <button
              key={value}
              role="tab"
              type="button"
              aria-selected={mode === value}
              onClick={() => setMode(value)}
              className={cn(
                'relative z-10 rounded-md px-3 py-1.5 transition-colors',
                mode === value ? 'font-medium' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {MODE_LABEL[value]}
            </button>
          ))}
        </div>
        {/* Changing tab fades the other form in instead of swapping it with a jump. */}
        <div key={mode} className="motion-safe:animate-fade-in">
          {mode === 'code' ? (
            <CodeForm next={next} />
          ) : (
            <PasswordForm next={next} onUseCode={() => setMode('code')} />
          )}
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground empty:hidden">
          <PasskeyButton next={next} />
        </div>
        <p className="text-center text-sm text-muted-foreground">
          ¿No tienes cuenta?{' '}
          <Link
            href="/register"
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            Regístrate
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
