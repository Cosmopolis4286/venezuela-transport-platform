import createQr from 'qrcode-generator';

/**
 * A QR code as an SVG path (one `M x y h n v1 h-n z` per run of dark modules), drawn at server
 * render time so the printable page needs no script. `quiet` modules of white margin go around
 * it, as scanners expect.
 */
export function qrSvg(value: string, quiet = 4): { path: string; size: number } {
  const qr = createQr(0, 'M');
  qr.addData(value);
  qr.make();
  const count = qr.getModuleCount();
  let path = '';
  for (let row = 0; row < count; row++) {
    let col = 0;
    while (col < count) {
      if (!qr.isDark(row, col)) {
        col++;
        continue;
      }
      const start = col;
      while (col < count && qr.isDark(row, col)) col++;
      path += `M${start + quiet} ${row + quiet}h${col - start}v1h-${col - start}z`;
    }
  }
  return { path, size: count + quiet * 2 };
}
