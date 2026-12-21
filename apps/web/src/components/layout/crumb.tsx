'use client';

import { useEffect } from 'react';

/**
 * The last breadcrumb of a page whose name only the page knows ("Reserva VTP-7K3QXA"). A page
 * renders `<CrumbLabel label="…" />`; the panel shell shows it after the menu entry. It lives in a
 * tiny store so the shell (a different branch of the tree) can read it.
 */
let current: string | null = null;
const listeners = new Set<() => void>();

const publish = (label: string | null) => {
  current = label;
  listeners.forEach((listener) => listener());
};

export const subscribeCrumb = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const readCrumb = () => current;

export function CrumbLabel({ label }: { label: string }) {
  useEffect(() => {
    publish(label);
    return () => publish(null);
  }, [label]);
  return null;
}
