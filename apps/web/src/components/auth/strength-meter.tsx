import {
  passwordStrength,
  passwordStrengthLevel,
  PASSWORD_MIN_LENGTH,
  type PasswordStrength,
} from '@vtp/shared-types';
import { cn } from '@/lib/utils';

const TEXT: Record<PasswordStrength, string> = {
  empty: `Mínimo ${PASSWORD_MIN_LENGTH} caracteres. Una frase es más segura que símbolos raros.`,
  tooShort: `Faltan caracteres: mínimo ${PASSWORD_MIN_LENGTH}.`,
  weak: 'Débil: evita palabras comunes y repeticiones.',
  fair: 'Aceptable. Añade más caracteres para reforzarla.',
  good: 'Buena.',
  strong: 'Muy segura.',
};
const COLOR = ['', 'bg-red-500', 'bg-amber-500', 'bg-lime-500', 'bg-emerald-600'];

/** Live hint under a new-password field: four bars and a sentence (a hint, never a rule). */
export function StrengthMeter({ password }: { password: string }) {
  const strength = passwordStrength(password);
  const level = passwordStrengthLevel(strength);
  return (
    <div className="flex flex-col gap-1.5" aria-live="polite">
      <div className="grid grid-cols-4 gap-1" aria-hidden>
        {[1, 2, 3, 4].map((bar) => (
          <span
            key={bar}
            className={cn('h-1.5 rounded-full bg-muted', bar <= level && COLOR[level])}
          />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{TEXT[strength]}</p>
    </div>
  );
}
