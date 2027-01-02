'use client';

import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import type { NavGroup } from '@/components/layout/dashboard-shell';
import { foldText } from '@/lib/nav-filter';
import { paletteEntries, type PaletteEntry } from '@/lib/palette-entries';

/** The search box of the panel: the pages of the menu, reachable with Ctrl/⌘+K. */
export function CommandPalette({ groups }: { groups: readonly NavGroup[] }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const entries = React.useMemo(() => paletteEntries(groups), [groups]);
  const sections = React.useMemo(() => {
    const byGroup = new Map<string, PaletteEntry[]>();
    for (const entry of entries)
      byGroup.set(entry.group, [...(byGroup.get(entry.group) ?? []), entry]);
    return [...byGroup.entries()];
  }, [entries]);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((now) => !now);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (entries.length === 0) return null;
  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 rounded-md border bg-background px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        aria-label="Ir a una pantalla"
        aria-keyshortcuts="Control+K Meta+K"
      >
        <Search className="h-4 w-4" aria-hidden />
        <span className="hidden sm:inline">Buscar…</span>
        <kbd className="hidden rounded border bg-muted px-1.5 text-xs font-medium lg:inline">
          Ctrl K
        </kbd>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="overflow-hidden p-0">
          <DialogTitle className="sr-only">Ir a una pantalla</DialogTitle>
          <DialogDescription className="sr-only">
            Escribe el nombre de una pantalla y pulsa Enter para abrirla.
          </DialogDescription>
          <Command filter={(value, search) => (foldText(value).includes(foldText(search)) ? 1 : 0)}>
            <CommandInput placeholder="¿A dónde quieres ir? (pagos, flota, equipo…)" />
            <CommandList className="max-h-[60vh]">
              <CommandEmpty>No hay pantallas con ese nombre.</CommandEmpty>
              {sections.map(([group, list]) => (
                <CommandGroup key={group} heading={group}>
                  {list.map((entry) => (
                    <CommandItem
                      key={entry.href}
                      value={`${entry.label} ${entry.where}`}
                      onSelect={() => go(entry.href)}
                      className="flex items-center justify-between gap-3"
                    >
                      <span>{entry.label}</span>
                      {entry.where ? (
                        <span className="truncate text-xs text-muted-foreground">
                          {entry.where}
                        </span>
                      ) : null}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
