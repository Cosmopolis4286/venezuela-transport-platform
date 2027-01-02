/* eslint-disable @next/next/no-html-link-for-pages -- this page skips the layouts and the router: plain links (full page loads) are what it needs. */
import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: '404 · VTP', robots: { index: false } };

/**
 * The 404 for an address that matches no page at all (`/nope`, `/es/nope`). It skips the layouts,
 * so it brings its own `<html>`, the styles and the three languages in one screen.
 */
export default function GlobalNotFound() {
  return (
    <html lang="es" className="h-full">
      <body className="flex min-h-full flex-col items-center justify-center gap-4 px-6 text-center font-sans">
        <p className="text-sm font-semibold tracking-widest text-muted-foreground">404</p>
        <h1 className="text-2xl font-semibold">Esta página no existe</h1>
        <p className="max-w-md text-muted-foreground">
          Puede que el enlace esté mal escrito o que ya no esté disponible.
        </p>
        <p className="max-w-md text-sm text-muted-foreground">
          This page does not exist · Esta página não existe
        </p>
        <div className="flex flex-wrap justify-center gap-4 pt-2 text-sm font-medium">
          <a className="underline underline-offset-4" href="/es">
            Inicio
          </a>
          <a className="underline underline-offset-4" href="/en">
            Home
          </a>
          <a className="underline underline-offset-4" href="/pt-br">
            Início
          </a>
        </div>
      </body>
    </html>
  );
}
