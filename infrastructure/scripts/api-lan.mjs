import { spawn, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WINDOWS = process.platform === 'win32';
const child = spawn(
  'pnpm',
  ['--filter', '@vtp/api', 'exec', 'nest', 'start', '--watch', '--preserveWatchOutput'],
  {
    cwd: ROOT,
    stdio: 'inherit',
    shell: WINDOWS,
    env: {
      ...process.env,
      // Development defaults to LAN access for physical-device testing.
      // Set API_HOST=127.0.0.1 explicitly to restrict access to this computer.
      API_HOST: process.env.API_HOST || '0.0.0.0',
      API_PORT: process.env.API_PORT || '4000',
    },
  },
);

let stopping = false;
function stop(signal = 'SIGINT') {
  if (stopping || child.exitCode !== null) return;
  stopping = true;
  if (WINDOWS && child.pid) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill(signal);
  }
}

process.once('SIGINT', () => stop('SIGINT'));
process.once('SIGTERM', () => stop('SIGTERM'));

child.once('error', (error) => {
  console.error('No se pudo iniciar la API para la red local:', error.message);
  process.exitCode = 1;
});
child.once('close', (code, signal) => {
  process.removeAllListeners('SIGINT');
  process.removeAllListeners('SIGTERM');
  if (signal && signal !== 'SIGINT' && signal !== 'SIGTERM') {
    process.exitCode = 1;
  } else if (code !== 0 && code !== null) {
    process.exitCode = code;
  }
});
