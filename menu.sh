#!/usr/bin/env sh
# Abre el menú local de VTP (macOS y Linux). Acepta las mismas opciones que el menú:
#   ./menu.sh            menú interactivo
#   ./menu.sh status     una opción directa (./menu.sh list las muestra todas)
# Sin Node.js, lo instala con Homebrew (macOS) o fnm (Linux); cualquier versión sirve: el menú
# descarga Node 24 solo para el proyecto en .tools/.
set -eu
cd "$(dirname "$0")"

# Un Node de fnm instalado antes (aunque no esté en el PATH de esta terminal).
for dir in "$HOME/.local/share/fnm" "$HOME/.fnm" "$HOME/Library/Application Support/fnm"; do
  [ -x "$dir/fnm" ] && PATH="$dir:$PATH"
done
if command -v fnm >/dev/null 2>&1 && ! command -v node >/dev/null 2>&1; then
  eval "$(fnm env 2>/dev/null)" || true
fi

if ! command -v node >/dev/null 2>&1; then
  echo "No encuentro Node.js; lo instalo..."
  if command -v brew >/dev/null 2>&1; then
    brew install node
  else
    # curl o wget: lo que haya.
    if command -v curl >/dev/null 2>&1; then
      installer="curl -fsSL https://fnm.vercel.app/install"
    elif command -v wget >/dev/null 2>&1; then
      installer="wget -qO- https://fnm.vercel.app/install"
    else
      echo "Falta curl o wget para descargar Node.js. Instálalo desde https://nodejs.org y repite." >&2
      exit 1
    fi
    $installer | sh -s -- --skip-shell
    PATH="$HOME/.local/share/fnm:$HOME/.fnm:$PATH"
    eval "$(fnm env)"
    fnm install 24 && fnm use 24
  fi
fi

if ! command -v node >/dev/null 2>&1; then
  echo "No se pudo preparar Node.js. Instálalo desde https://nodejs.org y repite." >&2
  exit 1
fi
exec node infrastructure/scripts/menu.mjs "$@"
