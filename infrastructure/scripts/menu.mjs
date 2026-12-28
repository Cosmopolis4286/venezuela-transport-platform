// Interactive menu to install, run and check the platform locally. No dependencies: it runs with
// plain Node before `pnpm install`. Each step checks what it needs first, retries what can fail
// for a moment (Docker starting, the database waking up, the network) and says how to fix the
// rest. Every option can also run without the menu:
//
//   node infrastructure/scripts/menu.mjs            # menu
//   node infrastructure/scripts/menu.mjs setup      # or: pnpm menu setup
//   node infrastructure/scripts/menu.mjs list       # every option and its key
// Options that ask something (phone, data, build, expo, verify, status) take the answers as
// arguments too: `menu phone passenger wifi`, `menu data fresh`, `menu build transport cloud`,
// `menu expo fix`, `menu verify e2e`, `menu status live`. The older narrow keys (seed, demo,
// passenger-tunnel, build-passenger, expo-check, check, e2e, monitor…) still work, unlisted.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { delimiter, dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { freemem, networkInterfaces, totalmem, userInfo } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  PORTS,
  SAFE_ARGS,
  backupsToDelete,
  closeKeys,
  isPrivateIPv4,
  isYes,
  newestNodeFirst,
  nodeFits,
  shQuote,
  tail,
  phoneReachable,
  tunnelFailedToStart,
} from './menu-lib.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WINDOWS = process.platform === 'win32';
const API_HEALTH = `http://127.0.0.1:${PORTS.api}/api/v1/health`;
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (text) => (color ? `\x1b[${code}m${text}\x1b[0m` : text);
const bold = paint(1);
const green = paint(32);
const red = paint(31);
const yellow = paint(33);
const dim = paint(2);

const ok = (msg) => console.log(`${green('✔')} ${msg}`);
const warn = (msg) => console.log(`${yellow('!')} ${msg}`);
const fail = (msg) => console.log(`${red('✖')} ${msg}`);
const step = (msg) => console.log(`\n${bold('▶ ' + msg)}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Stops a step with a message the user can act on (the menu keeps running). */
class StepError extends Error {
  constructor(message, hint) {
    super(message);
    this.hint = hint;
  }
}

/** Runs a command in the repo, showing its output. Returns true when it exits with 0. */
function run(command, args, { cwd = ROOT, quiet = false, env, shell = WINDOWS } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: quiet ? 'pipe' : 'inherit',
    shell,
    env: { ...process.env, ...env },
    encoding: 'utf8',
  });
  if (result.error) {
    if (!quiet)
      fail(`No se pudo ejecutar «${command}»: ${result.error.code ?? result.error.message}`);
    return false;
  }
  return result.status === 0;
}

/** Output of a command, or null when it fails, does not exist or takes longer than `timeout`. */
function output(command, args, { timeout = 30_000, shell = WINDOWS } = {}) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    shell,
    encoding: 'utf8',
    timeout,
  });
  return result.status === 0 ? result.stdout.trim() : null;
}

/** "s"/"si"/"sí" answers yes; anything else (and a closed input) is no. */
async function confirm(question) {
  return isYes(await ask(`${question} [s/N] `));
}

/** A value of the root .env (the menu does not load it), or `fallback`. */
function envValue(name, fallback) {
  const file = join(ROOT, '.env');
  if (existsSync(file)) {
    const line = readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .find((l) => l.startsWith(`${name}=`));
    const value = line
      ?.slice(name.length + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    if (value) return value;
  }
  return process.env[name] || fallback;
}

/** Retries `attempt` with a growing wait; throws the last error with `hint`. */
async function retry(label, attempt, { tries = 4, waitMs = 2000, hint } = {}) {
  for (let i = 1; i <= tries; i++) {
    if (await attempt()) return;
    if (i < tries) {
      warn(`${label} falló (intento ${i} de ${tries}); reintento en ${(waitMs * i) / 1000} s…`);
      await sleep(waitMs * i);
    }
  }
  throw new StepError(`${label} no funcionó después de ${tries} intentos.`, hint);
}

// --- Checks ---------------------------------------------------------------------------------

// --- Node 24, pnpm and Docker: installed or started when missing --------------------------------

const TOOLS = join(ROOT, '.tools');
const nodeArch = process.arch === 'arm64' ? 'arm64' : 'x64';
const nodeOs = WINDOWS ? 'win' : process.platform === 'darwin' ? 'darwin' : 'linux';
/** Where `node` (and corepack) live inside an extracted Node folder. */
const nodeBin = (dir) => (WINDOWS ? dir : join(dir, 'bin'));

function usePath(dir) {
  process.env.PATH = `${dir}${delimiter}${process.env.PATH ?? ''}`;
}

/** Where the Node 24 the menu switched to lives (null: the computer's own Node fits). */
let projectNodeDir = null;

/**
 * With fnm installed, the folder of its Node 24 (installing it first if needed), or null. Nothing
 * global changes: the menu only puts that folder first in its own PATH.
 */
function fnmNode24() {
  if (!output('fnm', ['--version'])) return null;
  warn('Uso fnm para conseguir Node 24…');
  const has24 = (output('fnm', ['list']) ?? '')
    .split('\n')
    .some((line) => nodeFits(line.match(/v24\.\d+\.\d+/)?.[0] ?? ''));
  if (!has24 && !run('fnm', ['install', '24'])) return null;
  const exec = output('fnm', ['exec', '--using=24', 'node', '-p', 'process.execPath']);
  return exec && existsSync(exec) ? dirname(exec) : null;
}

/** Uses a Node 24 that is already there (.tools/ or fnm) without installing anything. */
function useExistingProjectNode() {
  if (nodeFits(output('node', ['-v']) ?? '')) return;
  const local = localNode();
  if (local) return usePath(nodeBin(local));
  if (!output('fnm', ['--version'])) return;
  const exec = output('fnm', ['exec', '--using=24', 'node', '-p', 'process.execPath']);
  if (exec && nodeFits(output(exec, ['-v']) ?? '')) usePath(dirname(exec));
}

/** A Node 24 already downloaded into .tools/, newest first. */
function localNode() {
  if (!existsSync(TOOLS)) return null;
  const found = readdirSync(TOOLS)
    .filter((name) => name.startsWith(`node-v24.`) && name.endsWith(`-${nodeOs}-${nodeArch}`))
    .filter((name) => nodeFits(name.split('-')[1]))
    // A cut-short extraction leaves the folder without the program: it does not count.
    .filter((name) => existsSync(join(nodeBin(join(TOOLS, name)), WINDOWS ? 'node.exe' : 'node')));
  const [newest] = newestNodeFirst(found);
  return newest ? join(TOOLS, newest) : null;
}

async function download(url, file) {
  await retry(
    `Descargar ${url.split('/').pop()}`,
    async () => {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(300_000) });
        if (!res.ok) return false;
        writeFileSync(file, Buffer.from(await res.arrayBuffer()));
        return true;
      } catch {
        return false;
      }
    },
    { hint: 'Revisa tu conexión a internet (o el proxy) y repite.' },
  );
}

/**
 * Makes Node 24 the `node` of every command the menu runs. With another version installed, it
 * downloads the official Node 24 into .tools/ (checked against nodejs.org's SHA-256 list), only
 * for this project: the computer's Node is not touched and no administrator rights are needed.
 */
async function ensureNode() {
  if (nodeFits(process.versions.node) && nodeFits(output('node', ['-v']) ?? '')) {
    ok(`Node ${process.versions.node}`);
    return true;
  }
  // Already using fnm? Ask it for Node 24 (installed per user, no global switch).
  if (!localNode()) {
    const fnmNode = fnmNode24();
    if (fnmNode) {
      usePath(fnmNode);
      projectNodeDir = fnmNode;
      const version = output('node', ['-v']);
      if (version && nodeFits(version)) {
        ok(`Node ${version} (de fnm, solo para el menú; tu Node por defecto no cambia)`);
        return true;
      }
    }
  }
  let dir = localNode();
  if (!dir) {
    warn(
      `Tienes Node ${output('node', ['-v']) ?? process.versions.node}; el proyecto usa Node 24. ` +
        'Lo descargo solo para este proyecto (carpeta .tools/, no cambia tu instalación)…',
    );
    let version;
    try {
      const index = await (
        await fetch('https://nodejs.org/dist/index.json', { signal: AbortSignal.timeout(30_000) })
      ).json();
      version = index.find((r) => r.version.startsWith('v24.'))?.version;
    } catch {
      version = undefined;
    }
    version ??= 'v24.15.0';
    const name = `node-${version}-${nodeOs}-${nodeArch}`;
    const archive = `${name}.${WINDOWS ? 'zip' : 'tar.gz'}`;
    const base = `https://nodejs.org/dist/${version}`;
    mkdirSync(TOOLS, { recursive: true });
    const file = join(TOOLS, archive);
    await download(`${base}/${archive}`, file);
    // Integrity: the archive must match the checksum nodejs.org publishes.
    const sums = await (
      await fetch(`${base}/SHASUMS256.txt`, { signal: AbortSignal.timeout(30_000) })
    )
      .text()
      .catch(() => '');
    const expected = sums
      .split('\n')
      .find((line) => line.endsWith(`  ${archive}`))
      ?.split(' ')[0];
    const actual = createHash('sha256').update(readFileSync(file)).digest('hex');
    if (!expected || expected !== actual) {
      rmSync(file, { force: true });
      throw new StepError('La descarga de Node no coincide con la suma de nodejs.org.', 'Repite.');
    }
    // Extracted into a scratch folder and renamed when complete: an interrupted extraction can
    // never leave a half-empty `node-v24…` folder that later passes for a real Node.
    const scratch = join(TOOLS, `.extract-${process.pid}`);
    rmSync(scratch, { recursive: true, force: true });
    mkdirSync(scratch, { recursive: true });
    // tar comes with Windows 10+, macOS and Linux, and also opens .zip on Windows.
    const extracted =
      run('tar', [WINDOWS ? '-xf' : '-xzf', file, '-C', scratch], { quiet: true }) ||
      (WINDOWS &&
        run(
          'powershell',
          ['-NoProfile', '-Command', `Expand-Archive -Force '${file}' '${scratch}'`],
          { quiet: true },
        ));
    rmSync(file, { force: true });
    const inner = join(scratch, name);
    if (!extracted || !existsSync(join(nodeBin(inner), WINDOWS ? 'node.exe' : 'node'))) {
      rmSync(scratch, { recursive: true, force: true });
      throw new StepError('No se pudo descomprimir Node.', 'Repite; si sigue, usa "Reparar".');
    }
    dir = join(TOOLS, name);
    rmSync(dir, { recursive: true, force: true });
    renameSync(inner, dir);
    rmSync(scratch, { recursive: true, force: true });
  }
  usePath(nodeBin(dir));
  projectNodeDir = nodeBin(dir);
  const version = output('node', ['-v']);
  if (!version || !nodeFits(version)) {
    throw new StepError(`No se pudo usar el Node 24 de ${dir}.`, 'Prueba la opción "Reparar".');
  }
  ok(`Node ${version} (del proyecto, en .tools/)`);
  return true;
}

/** pnpm in the version of package.json "packageManager", through corepack (comes with Node). */
function ensurePnpm() {
  process.env.COREPACK_ENABLE_DOWNLOAD_PROMPT = '0';
  // A pnpm installed with another Node may start with that Node (its shim points to it): with the
  // project's own Node, put a pnpm shim right next to it, first in PATH.
  const nodeDir = projectNodeDir;
  if (nodeDir && !existsSync(join(nodeDir, WINDOWS ? 'pnpm.cmd' : 'pnpm'))) {
    run('corepack', ['enable', 'pnpm', '--install-directory', nodeDir], { quiet: true });
  }
  let version = output('pnpm', ['--version']);
  if (!version) {
    warn('Activo pnpm con corepack…');
    run('corepack', ['enable', 'pnpm'], { quiet: true });
    version = output('pnpm', ['--version']);
  }
  if (version) return (ok(`pnpm ${version}`), true);
  fail('pnpm no está disponible ni con corepack.');
  console.log(dim('  Prueba "npm install -g pnpm@10" y vuelve a abrir el menú.'));
  return false;
}

/** Docker Desktop's program on Windows, if installed. */
function dockerDesktopExe() {
  for (const base of [process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean)) {
    const exe = join(base, 'Docker', 'Docker', 'Docker Desktop.exe');
    if (existsSync(exe)) return exe;
  }
  return null;
}

/** Offers to install Docker when it is missing (it needs the user's consent and a restart). */
async function installDocker() {
  if (WINDOWS && output('winget', ['--version'])) {
    if (!(await confirm('Docker Desktop no está instalado. ¿Lo instalo ahora con winget?'))) return;
    const done = run('winget', [
      'install',
      '-e',
      '--id',
      'Docker.DockerDesktop',
      '--accept-package-agreements',
      '--accept-source-agreements',
    ]);
    if (done) {
      warn(
        'Docker Desktop quedó instalado. Windows puede pedir reiniciar; después ábrelo una vez ' +
          '(acepta sus términos y WSL 2) y vuelve a abrir este menú.',
      );
    }
    return;
  }
  if (process.platform === 'darwin' && output('brew', ['--version'])) {
    if (await confirm('Docker Desktop no está instalado. ¿Lo instalo con Homebrew?')) {
      run('brew', ['install', '--cask', 'docker']);
      run('open', ['-a', 'Docker']);
    }
    return;
  }
  if (process.platform === 'linux') {
    if (await confirm('Docker no está instalado. ¿Lo instalo con el script oficial (pide sudo)?')) {
      run('sh', ['-c', 'curl -fsSL https://get.docker.com | sudo sh']);
      run('sudo', ['usermod', '-aG', 'docker', userInfo().username]);
      warn('Cierra sesión y vuelve a entrar para usar Docker sin sudo.');
    }
    return;
  }
  console.log(dim('  Instálalo desde https://docs.docker.com/get-docker/'));
}

/** Starts Docker when it is installed but not running. */
function startDocker() {
  const exe = WINDOWS ? dockerDesktopExe() : null;
  if (exe) {
    spawn(exe, [], { detached: true, stdio: 'ignore' }).unref();
    return warn('Abrí Docker Desktop; espero a que arranque (puede tardar un par de minutos)…');
  }
  if (process.platform === 'darwin') {
    run('open', ['-a', 'Docker'], { quiet: true });
    return warn('Abrí Docker Desktop; espero a que arranque…');
  }
  if (process.platform === 'linux') {
    run('sudo', ['-n', 'systemctl', 'start', 'docker'], { quiet: true });
    return warn('Intento arrancar Docker (systemctl); espero…');
  }
}

async function dockerOk({ wait = true } = {}) {
  if (!output('docker', ['--version'])) {
    fail('Docker no está instalado.');
    if (wait) await installDocker();
    if (!output('docker', ['--version'])) return false;
  }
  if (!output('docker', ['compose', 'version'])) {
    fail('Falta Docker Compose v2 (el plugin "docker compose").');
    return false;
  }
  for (let i = 0; i < (wait ? 90 : 1); i++) {
    if (output('docker', ['info', '--format', '{{.ServerVersion}}'], { timeout: 20_000 })) {
      ok('Docker está corriendo');
      return true;
    }
    // Not running: start it once, then wait up to 3 minutes (Docker Desktop is slow to start).
    if (i === 0 && wait) startDocker();
    if (i < (wait ? 89 : 0)) await sleep(2000);
  }
  fail('Docker no está corriendo. Abre Docker Desktop (o "sudo systemctl start docker") y repite.');
  return false;
}

/** True when nothing listens on `port` (so a new server can use it). */
function portFree(port) {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => server.close(() => resolve(true)));
    server.listen(port, '127.0.0.1');
  });
}

/** Returns whether the local API health endpoint is responding. */
async function apiUp() {
  try {
    const response = await fetch(API_HEALTH, { signal: AbortSignal.timeout(2000) });
    return response.ok;
  } catch {
    return false;
  }
}

/** Stops a spawned command and its descendants (pnpm.cmd -> node) on Windows. */
function stopChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  if (WINDOWS && child.pid) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGINT');
    // A server that ignores Ctrl+C must not keep its port forever.
    setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    }, 5000).unref();
  }
}

async function monitor() {
  releaseInput();
  let active = true;
  const stop = () => {
    active = false;
  };
  process.once('SIGINT', stop);
  const tty = Boolean(process.stdout.isTTY);
  // Each screen is built whole and written once, over the previous one (cursor home, clear to the
  // end of every line): no blank flash between updates and the terminal history stays intact.
  if (tty) process.stdout.write('\x1b[?25l\x1b[2J');
  try {
    while (active) {
      const started = Date.now();
      let apiLabel = 'sin respuesta';
      try {
        const response = await fetch(API_HEALTH, { signal: AbortSignal.timeout(2500) });
        apiLabel = 'HTTP ' + response.status + ' · ' + (Date.now() - started) + ' ms';
      } catch (error) {
        apiLabel = error.name === 'TimeoutError' ? 'timeout (>2.5 s)' : 'apagada / no accesible';
      }
      const [webBusy, passengerBusy, transportBusy] = await Promise.all(
        [PORTS.web, PORTS.passenger, PORTS.transport].map(async (port) => !(await portFree(port))),
      );
      const memoryTotal = totalmem();
      const memoryUsed = memoryTotal - freemem();
      const gb = (bytes) => (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB';
      const docker = output(
        'docker',
        [
          'stats',
          '--no-stream',
          '--format',
          '{{.Name}} | CPU {{.CPUPerc}} | RAM {{.MemUsage}} ({{.MemPerc}})',
        ],
        { timeout: 15_000 },
      );
      const line = (name, busy, port) =>
        `${name.padEnd(10)}${busy ? 'activo' : 'apagado'} :${port}`;
      const memoryPercent = ((memoryUsed / memoryTotal) * 100).toFixed(1);
      const frame = [
        bold('▶ Métricas locales en tiempo real · actualización cada 2 s'),
        '',
        'API       ' + apiLabel,
        line('Web', webBusy, PORTS.web),
        line('Pasajeros', passengerBusy, PORTS.passenger),
        line('Transp.', transportBusy, PORTS.transport),
        'RAM host  ' + gb(memoryUsed) + ' / ' + gb(memoryTotal) + ' (' + memoryPercent + ' %)',
        'Docker',
        docker || '  Sin contenedores activos o Docker no disponible',
        dim('Ctrl+C para volver al menú.'),
      ];
      process.stdout.write(
        tty
          ? '\x1b[H' + frame.map((text) => text + '\x1b[K').join('\n') + '\n\x1b[J'
          : frame.join('\n') + '\n',
      );
      await sleep(2000);
    }
  } finally {
    process.removeListener('SIGINT', stop);
    if (tty) process.stdout.write('\x1b[?25h');
    console.log('Monitor detenido.');
  }
}

/**
 * Rebuilds the native development client so newly added Expo modules exist in the installed app.
 */
async function nativeBuild(key) {
  const app = MOBILE_APPS[key];
  await preflight({ docker: false });
  await ensureDeps();
  step('Reconstruyendo el cliente nativo de la ' + app.title + ' (Android)');
  console.log(dim('  Requiere Android SDK/Android Studio y un dispositivo o emulador conectado.'));
  releaseInput();
  if (!run('pnpm', ['--filter', '@vtp/' + key + '-mobile', 'exec', 'expo', 'run:android'])) {
    throw new StepError(
      'No se pudo compilar/instalar el cliente nativo.',
      'Revisa Android SDK, adb y la salida de Gradle. Después vuelve a iniciar la app desde el menú.',
    );
  }
  ok('Cliente nativo actualizado. ExpoCrypto y los demás módulos nativos ya pueden cargarse.');
}

/** Aligns Expo SDK dependencies using the versions declared by the installed Expo SDK. */
async function expoFix() {
  await preflight({ docker: false });
  await ensureDeps();
  for (const app of Object.values(MOBILE_APPS)) {
    step('Alineando dependencias Expo: ' + app.title);
    if (!run('pnpm', ['exec', 'expo', 'install', '--fix'], { cwd: join(ROOT, app.dir) })) {
      throw new StepError(
        'No se pudieron alinear las dependencias de ' + app.title + '.',
        'Revisa la conexión y los cambios de package.json/pnpm-lock.yaml antes de continuar.',
      );
    }
  }
  ok(
    'Versiones alineadas. Revisa package.json y pnpm-lock.yaml y reinicia Metro con caché limpia.',
  );
}

async function preflight({ docker = true } = {}) {
  step('Revisando lo necesario');
  const okNode = await ensureNode();
  const okPnpm = okNode && ensurePnpm();
  const okDocker = docker ? await dockerOk() : true;
  if (!okNode || !okPnpm || !okDocker) {
    throw new StepError('Falta algo para continuar (mira los ✖ de arriba).');
  }
}

// --- Steps ----------------------------------------------------------------------------------

/**
 * Next.js installs that were cut short (antivirus, a full disk, an interrupted download) leave
 * `next/dist` without some files, and the web then fails with "Module not found: Can't resolve
 * '../../client/components/…'". These two files are enough to tell.
 */
const NEXT_PROBES = [
  'dist/client/components/hooks-server-context.js',
  'dist/client/components/static-generation-bailout.js',
  'dist/server/app-render/dynamic-rendering.js',
];

function brokenNextDirs() {
  const store = join(ROOT, 'node_modules', '.pnpm');
  if (!existsSync(store)) return [];
  return readdirSync(store)
    .filter((name) => name.startsWith('next@'))
    .map((name) => join(store, name, 'node_modules', 'next'))
    .filter((dir) => NEXT_PROBES.some((file) => !existsSync(join(dir, file))));
}

const LOCK_HASH_FILE = join(ROOT, 'node_modules', '.vtp-lock-hash');
const lockHash = () =>
  createHash('sha256')
    .update(readFileSync(join(ROOT, 'pnpm-lock.yaml')))
    .digest('hex');

/**
 * True when node_modules is missing, was installed from another lockfile (after a pull) or has a
 * broken Next. The lockfile's content is compared, not its date: a `touch` or a checkout that
 * changes nothing does not reinstall. Without the menu's own mark, the dates decide.
 */
function needsInstall() {
  const marker = join(ROOT, 'node_modules', '.modules.yaml');
  if (!existsSync(marker)) return true;
  if (brokenNextDirs().length) return true;
  if (existsSync(LOCK_HASH_FILE)) return readFileSync(LOCK_HASH_FILE, 'utf8').trim() !== lockHash();
  return statSync(join(ROOT, 'pnpm-lock.yaml')).mtimeMs > statSync(marker).mtimeMs;
}

async function install() {
  step('Instalando dependencias');
  const lock = ['install', '--frozen-lockfile'];
  const broken = brokenNextDirs();
  if (broken.length) {
    warn('La instalación de Next.js está incompleta (faltan archivos): se reinstala.');
    for (const dir of broken) rmSync(join(dir, '..', '..'), { recursive: true, force: true });
    rmSync(join(ROOT, 'apps/web/.next'), { recursive: true, force: true });
    lock.push('--force');
  }
  await retry('pnpm install', () => run('pnpm', lock), {
    hint: 'Revisa tu conexión a internet. Si sigue fallando, prueba la opción "Reparar".',
  });
  writeFileSync(LOCK_HASH_FILE, lockHash());
  if (brokenNextDirs().length) {
    throw new StepError(
      'Next.js sigue incompleto tras reinstalar. Cierra el antivirus un momento, libera espacio en disco y usa "Reparar".',
    );
  }
}

function envFiles() {
  step('Archivos de configuración (.env)');
  if (!run('node', ['infrastructure/scripts/init-env.mjs'])) {
    throw new StepError('No se pudieron crear los archivos .env.');
  }
}

async function database() {
  step('Base de datos (PostgreSQL + PostGIS en Docker)');
  if (!(await dockerOk())) throw new StepError('Docker no está disponible.');
  // The root .env is not a reliable proxy for the app-specific files: users may have
  // created only some of them. init-env is safe to run repeatedly and never overwrites.
  envFiles();
  await retry('Arrancar la base de datos', () => run('pnpm', ['infra:up']), {
    hint: 'Si el puerto 5432 está ocupado por otro PostgreSQL, deténlo o cambia POSTGRES_PORT en .env.',
  });
  await retry('Aplicar las migraciones', () => run('pnpm', ['db:migrate']), {
    tries: 5,
    hint: 'Si cambiaste la contraseña, debe coincidir en .env y apps/api/.env. "pnpm db:check" da detalles.',
  });
  ok('Base de datos lista y al día');
}

/** Installs the dependencies when they are missing or the lockfile changed. */
async function ensureDeps() {
  if (needsInstall()) await install();
}

/** What most options need first: tools checked, dependencies in place, database up to date. */
async function ensureStack() {
  await preflight();
  await ensureDeps();
  await database();
}

async function setup() {
  await preflight();
  await install();
  await database();
  step('Listo');
  console.log(
    'Siguiente: "Arrancar API y web" y, si quieres datos de prueba, "Cargar datos de ejemplo".',
  );
}

/**
 * Ask how this development session will be accessed. The choice is temporary: it never edits
 * .env files and never changes production settings. (A phone running the apps is "phone".)
 */
async function chooseDevelopmentMode() {
  step('¿Cómo quieres ejecutar VTP?');
  console.log('  1. Local (solo este PC)');
  console.log(
    dim('     API en 127.0.0.1:4000; web en localhost:3000. Recomendada para desarrollo normal.'),
  );
  console.log('  2. Red local (PC + teléfono por la misma Wi-Fi)');
  console.log(
    dim('     API en 0.0.0.0:4000; permite que dispositivos de tu red privada accedan a la API.'),
  );
  console.log('  0. Cancelar');
  for (;;) {
    const answer = (await ask('Elige modalidad: ')).trim();
    if (answer === '0') return null;
    if (answer === '1') return { host: '127.0.0.1', label: 'Desarrollo local' };
    if (answer === '2') {
      if (!(await confirmLanExposure(lanAddress() ?? 'esta PC'))) {
        warn('Sigo en modo local (solo este PC).');
        return { host: '127.0.0.1', label: 'Desarrollo local' };
      }
      return { host: '0.0.0.0', label: 'Desarrollo en red local' };
    }
    warn('Opción no válida. Escribe 1, 2 o 0.');
  }
}

/** Launches the selected mode without persisting host or URL settings. */
async function launchDevelopmentMode(mode) {
  if (!mode) return;
  step(mode.label);
  console.log('  API: http://' + mode.host + ':4000/api/v1');
  if (mode.host === '0.0.0.0') {
    console.log(
      dim(
        '  Usa la IP privada del PC desde el teléfono. Permite Node.js solo en redes privadas si Windows Firewall pregunta.',
      ),
    );
    console.log(dim('  No expongas esta API en redes Wi-Fi públicas ni directamente a Internet.'));
  }
  await serve('API y web', 'dev', WEB_PORTS, 'http://localhost:3000/es', {
    API_HOST: mode.host,
    API_PORT: '4000',
  });
}

/** First time, all in one: prepare, load samples and launch the selected development mode. */
async function start() {
  const mode = await chooseDevelopmentMode();
  if (!mode) {
    warn('Inicio cancelado.');
    return;
  }
  await setup();
  await seed();
  await launchDevelopmentMode(mode);
}

/** Starts API + web after asking whether this session is local or reachable from a phone. */
async function startDevelopment() {
  const mode = await chooseDevelopmentMode();
  if (mode) await launchDevelopmentMode(mode);
  else warn('Inicio cancelado.');
}

/** Brings the latest code: git pull, install if the lockfile changed, migrations. */
async function update() {
  await preflight();
  step('Trayendo los cambios (git pull)');
  if (!run('git', ['pull', '--ff-only'])) {
    throw new StepError(
      'No se pudieron traer los cambios.',
      'Si tienes cambios propios sin guardar, guárdalos (git stash) o descártalos y repite.',
    );
  }
  if (needsInstall()) await install();
  else ok('Dependencias al día');
  await database();
}

async function stop() {
  step('Deteniendo la base de datos (los datos se conservan)');
  // Straight to Docker (the same as `pnpm infra:down`): no Node version involved.
  const down = ['compose', '--profile', 'app', '--profile', 'redis', '--profile', 'mail', 'down'];
  if (!run('docker', down))
    throw new StepError('No se pudo detener Docker.', '¿Está Docker abierto?');
  ok('Detenida. "Arrancar…" la vuelve a encender.');
}

async function warnBusyPorts(ports) {
  for (const [port, what] of ports) {
    if (!(await portFree(port)))
      warn(`El puerto ${port} (${what}) ya está en uso: ¿ya lo tienes abierto?`);
  }
}

/** Opens `url` in the default browser (best effort; VTP_NO_BROWSER=1 turns it off). */
function openBrowser(url) {
  if (process.env.VTP_NO_BROWSER === '1' || !process.stdout.isTTY) return;
  const [command, args] = WINDOWS
    ? ['cmd', ['/c', 'start', '""', url]]
    : process.platform === 'darwin'
      ? ['open', [url]]
      : ['xdg-open', [url]];
  try {
    spawn(command, args, { detached: true, stdio: 'ignore' }).unref();
  } catch {
    // No browser available: the URL is printed anyway.
  }
}

/** Waits (in the background) until `url` answers, then announces it and opens the browser. */
function watchAndOpen(url) {
  let cancelled = false;
  void (async () => {
    for (let i = 0; i < 180 && !cancelled; i++) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
        if (res.status < 500 && !cancelled) {
          ok(`Listo: ${url}`);
          openBrowser(url);
          return;
        }
      } catch {
        // Not up yet.
      }
      await sleep(2000);
    }
  })();
  // The server stopped: do not open the browser later on a stranger's answer.
  return () => {
    cancelled = true;
  };
}

/** Long-running servers: they take over the terminal until Ctrl+C. */
async function serve(label, script, ports, openWhenReady = null, env = {}) {
  await ensureStack();
  await warnBusyPorts(ports);
  const cancelWatch = openWhenReady ? watchAndOpen(openWhenReady) : () => {};
  step(`${label} (Ctrl+C para detener y volver al menú)`);
  // The server owns the terminal meanwhile (and Ctrl+C reaches it): release the menu's input.
  releaseInput();
  try {
    await runServer(script, env);
  } finally {
    cancelWatch();
  }
}

/** Runs `pnpm <script>` with the terminal until it ends (Ctrl+C stops it, with its children). */
function runServer(script, env) {
  return new Promise((resolve, reject) => {
    const child = spawn('pnpm', [script], {
      cwd: ROOT,
      stdio: 'inherit',
      shell: WINDOWS,
      env: { ...process.env, ...env },
    });
    const stop = () => stopChild(child);
    process.once('SIGINT', stop);
    let spawnError;
    child.once('error', (error) => {
      spawnError = error;
    });
    child.once('close', (code, signal) => {
      process.removeListener('SIGINT', stop);
      if (spawnError) {
        reject(new StepError(`No se pudo iniciar ${script}: ${spawnError.message}`));
        return;
      }
      if (signal && signal !== 'SIGINT') {
        reject(new StepError(`${script} terminó por la señal ${signal}.`));
        return;
      }
      if (code !== 0) {
        reject(new StepError(`${script} terminó con código ${code ?? 'desconocido'}.`));
        return;
      }
      resolve();
    });
  });
}

/**
 * Waits until a just-spawned API answers its health check. Fails with the reason when the process
 * could not start, stopped on its own or took longer than `seconds`.
 */
async function waitForApi(api, { seconds = 60, stderr = () => '' } = {}) {
  let spawnError;
  api.once('error', (error) => {
    spawnError = error;
  });
  for (let i = 0; i < seconds; i++) {
    if (await apiUp()) return;
    if (spawnError) throw new StepError(`No se pudo iniciar la API: ${spawnError.message}`);
    if (api.exitCode !== null) {
      const detail = stderr().trim();
      throw new StepError(
        `La API se detuvo al arrancar${detail ? `:\n${tail(detail, 800)}` : '.'}`,
      );
    }
    await sleep(1000);
  }
  throw new StepError(`La API no respondió en ${seconds} s.`);
}

/** Runs `work` with the API up: uses a running one or starts one just for it. */
async function withApi(work) {
  if (await apiUp()) return work();
  step('La API no está corriendo: la arranco solo para esto');
  // Through turbo: it builds @vtp/shared-types first (the API reads it from dist/) and reuses the
  // cache when nothing changed.
  await retry(
    'Compilar la API',
    () => run('pnpm', ['turbo', 'run', 'build', '--filter=@vtp/api...']),
    { tries: 2 },
  );
  const api = spawn('node', ['--env-file-if-exists=.env', 'dist/main.js'], {
    cwd: join(ROOT, 'apps', 'api'),
    stdio: ['ignore', 'ignore', 'pipe'],
    shell: false,
  });
  let errors = '';
  api.stderr.on('data', (chunk) => (errors = tail(errors + chunk, 4000)));
  try {
    await waitForApi(api, { stderr: () => errors });
    await work();
  } finally {
    if (api.exitCode === null) api.kill();
  }
}

async function seed() {
  await preflight();
  await database();
  await withApi(async () => {
    step('Cargando datos de ejemplo (empresas, rutas, boletos, ventas, taxis, paquetes…)');
    console.log(dim('  Tarda uno o dos minutos: la API limita las cuentas nuevas por minuto.'));
    if (!run('node', ['infrastructure/scripts/seed-demo.mjs'])) {
      throw new StepError('La carga de datos de ejemplo falló (mira el mensaje de arriba).');
    }
  });
}

/**
 * The sample tickets are for tomorrow and the day after: after a few days they are old. This
 * erases the local data and loads the samples again, with fresh dates.
 */
async function freshDemo() {
  if (!(await reset())) return;
  await seed();
}

function accounts() {
  run('node', ['infrastructure/scripts/seed-demo.mjs', '--accounts']);
}

async function admin(email) {
  await preflight();
  await database();
  const address =
    email ?? (await ask('Correo de la cuenta (ya registrada) que será administradora: '));
  const normalizedEmail = address.trim();
  // `run()` uses the Windows shell for pnpm.cmd; accept a conservative email shape so
  // shell metacharacters cannot become additional commands.
  if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(normalizedEmail)) {
    throw new StepError('Ese no parece un correo válido.');
  }
  step(`Dando el rol de administrador a ${normalizedEmail}`);
  if (!run('pnpm', ['platform:grant', '--email', normalizedEmail, '--role', 'admin'])) {
    throw new StepError(
      'No se pudo dar el rol.',
      'La cuenta debe existir: regístrate primero en la web o la app.',
    );
  }
}

/** EAS CLI, pinned: `@latest` would run whatever was published today (bump it on purpose). */
const EAS_CLI = 'eas-cli@28.5.0';

/** The two Expo apps: where they live, their Metro port and what the menu calls them. */
const MOBILE_APPS = {
  passenger: { dir: 'apps/passenger-mobile', port: PORTS.passenger, title: 'app de pasajeros' },
  transport: {
    dir: 'apps/transport-mobile',
    port: PORTS.transport,
    title: 'app de transportistas',
  },
};

/**
 * Opening the API to the network is a decision, not a default: a "private" network can be an
 * office, a hotel or a café, and the sample data has accounts with a known password (an
 * administrator among them). `VTP_LAN_OK=1` answers yes for scripts.
 */
async function confirmLanExposure(address) {
  if (process.env.VTP_LAN_OK === '1') return true;
  warn(
    `Esto abre la API a tu red local (${address}:4000). Si cargaste los datos de ejemplo, cualquiera ` +
      'en esa red puede entrar con las cuentas de prueba (contraseña conocida, incluida la de administrador).',
  );
  return confirm('¿Abrirla solo en una red de tu confianza (tu casa, tu oficina)?');
}

/** Every private IPv4 address of this PC (Wi-Fi, but also VPN, WSL, Hyper-V…). */
function localNetworkAddresses() {
  return Object.values(networkInterfaces())
    .flatMap((items) => items ?? [])
    .filter((item) => !item.internal && item.family === 'IPv4')
    .map((item) => item.address)
    .filter(isPrivateIPv4);
}

/** Returns a reachable private IPv4 address for a physical device on the same LAN. */
function localNetworkAddress() {
  return localNetworkAddresses()[0] ?? null;
}

/** With several candidates the first one may be a VPN or virtual adapter: say which one was taken. */
function noteOtherAddresses(chosen) {
  const others = localNetworkAddresses().filter((address) => address !== chosen);
  if (others.length && !process.env.VTP_LAN_IP) {
    console.log(
      dim(
        `  Esta PC tiene más redes (${others.join(', ')}). Si el teléfono no llega, usa VTP_LAN_IP.`,
      ),
    );
  }
}

/** The PC's private IPv4 the phone reaches: `VTP_LAN_IP` when set, else the first one found. */
function lanAddress() {
  const override = process.env.VTP_LAN_IP?.trim();
  if (override && !isPrivateIPv4(override)) {
    throw new StepError(
      'VTP_LAN_IP no contiene una dirección IPv4 privada válida.',
      'Usa una dirección RFC 1918, por ejemplo 192.168.1.25, o elimina la variable para autodetectarla.',
    );
  }
  return override || localNetworkAddress();
}

// --- Windows Firewall: what a phone needs to reach Metro and the API --------------------------------

/** What a phone must reach on this PC: the API and each app's Metro (QR code and bundle). */
const PHONE_PORTS = [
  [PORTS.api, 'la API'],
  [PORTS.passenger, 'Metro de la app de pasajeros'],
  [PORTS.transport, 'Metro de la app de transportistas'],
];
const firewallRuleName = (port) => `VTP phone ${port}`;

/** PowerShell output, or null (not Windows, or PowerShell failed). */
function powershell(command) {
  if (!WINDOWS) return null;
  // Without cmd.exe in between: it would read the `|` of a PowerShell pipeline as its own and the
  // query would fail (the menu then believed PowerShell was unusable and skipped the firewall).
  return output('powershell', ['-NoProfile', '-NonInteractive', '-Command', command], {
    shell: false,
  });
}

/**
 * The most common reason Expo Go "stays loading" on Windows: the firewall drops the phone's
 * connection to Metro (8081/8082) or the API (4000). Returns the ports with no allow rule and the
 * connected networks marked Public (where a rule for private networks does not apply).
 */
function phoneNetworkState() {
  if (!WINDOWS) return null;
  const existing = powershell(
    "Get-NetFirewallRule -DisplayName 'VTP phone *' -ErrorAction SilentlyContinue | Where-Object { $_.Enabled -eq 'True' } | ForEach-Object { $_.DisplayName }",
  );
  if (existing === null) return null; // PowerShell not usable: do not guess
  const have = new Set(existing.split(/\r?\n/).map((line) => line.trim()));
  const profiles =
    powershell(
      "Get-NetConnectionProfile | Where-Object { $_.IPv4Connectivity -ne 'Disconnected' } | ForEach-Object { $_.NetworkCategory }",
    ) ?? '';
  // Windows creates a Block rule for node.exe when its first firewall prompt is closed or refused,
  // and a Block rule beats every Allow rule: the phone never reaches Metro whatever else is open.
  const blocking = (
    powershell(
      "Get-NetFirewallRule -Direction Inbound -Action Block -Enabled True -ErrorAction SilentlyContinue | ForEach-Object { $program = (($_ | Get-NetFirewallApplicationFilter).Program) -join ','; if ($program -match '\\\\node\\.exe$') { $_.Name + '|' + $program } }",
    ) ?? ''
  )
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, ...program] = line.split('|');
      return { name, program: program.join('|') };
    });
  return {
    missing: PHONE_PORTS.filter(([port]) => !have.has(firewallRuleName(port))),
    publicNetwork: /public/i.test(profiles),
    blocking,
  };
}

/**
 * Runs a PowerShell script as administrator (Windows asks once). The script travels inside the
 * command (`-EncodedCommand`), not in a file: a file in the temp folder could be swapped by
 * another program between writing it and the administrator prompt being accepted.
 */
function runElevated(script) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return run(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Start-Process powershell -Verb RunAs -Wait -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','${encoded}'`,
    ],
    { shell: false },
  );
}

/** Turns the given firewall rules off (reversible: they stay listed, disabled) through one admin prompt. */
function disableFirewallRules(names) {
  return runElevated(
    names.map((name) => `Disable-NetFirewallRule -Name '${name.replace(/'/g, "''")}'`).join('\r\n'),
  );
}

/** Creates the allow rules (private networks, local subnet only) through one administrator prompt. */
function createFirewallRules(ports) {
  const script = ports
    .map(
      (port) =>
        `if (-not (Get-NetFirewallRule -DisplayName '${firewallRuleName(port)}' -ErrorAction SilentlyContinue)) { New-NetFirewallRule -DisplayName '${firewallRuleName(port)}' -Direction Inbound -Protocol TCP -LocalPort ${port} -Action Allow -Profile Private -RemoteAddress LocalSubnet | Out-Null }`,
    )
    .join('\r\n');
  return runElevated(script);
}

/**
 * Before a phone connects: on Windows, checks the firewall for Metro and the API and offers to
 * allow them on private networks only. Never blocks: a phone that still cannot load gets the
 * checks to do by hand. `address` is the PC's LAN IP, for the test the phone can do in its browser.
 */
async function phoneNetworkCheck(address) {
  const state = phoneNetworkState();
  if (WINDOWS && state === null) {
    warn(
      'No pude consultar el firewall de Windows (PowerShell no respondió): no sé si el teléfono llegará. Revisa a mano o con `pnpm menu network check`.',
    );
  }
  if (state?.missing.length) {
    warn(
      'Windows Firewall puede impedir que el teléfono llegue a: ' +
        state.missing.map(([port, what]) => `${what} (${port})`).join(', ') +
        '. Es la causa más común de que Expo Go se quede «cargando».',
    );
    if (
      await confirm(
        '¿Crear las reglas ahora, solo para redes privadas? Windows pedirá permiso de administrador.',
      )
    ) {
      const created = createFirewallRules(state.missing.map(([port]) => port));
      const after = phoneNetworkState();
      if (created && after && !after.missing.length) ok('Reglas del firewall creadas.');
      else warn('No pude confirmar las reglas. Hazlo a mano con `pnpm menu network check`.');
    }
  } else if (state && !state.blocking.length) {
    ok('Firewall: Metro y la API permitidos para el teléfono.');
  }
  if (state?.blocking.length) {
    warn(
      `Windows tiene ${state.blocking.length} regla(s) que BLOQUEAN a node.exe (se crean solas cuando se cierra o rechaza el aviso del firewall la primera vez). Un bloqueo gana a cualquier permiso: el teléfono no llega a Metro ni a la API.`,
    );
    for (const rule of state.blocking) console.log(dim(`    · ${rule.program}  (${rule.name})`));
    if (await confirm('¿Desactivarlas ahora? (se pueden reactivar; Windows pedirá permiso)')) {
      if (
        disableFirewallRules(state.blocking.map((rule) => rule.name)) &&
        !phoneNetworkState()?.blocking.length
      ) {
        ok('Reglas de bloqueo desactivadas.');
      } else {
        warn(
          'No pude desactivarlas. Abre «Firewall de Windows Defender con seguridad avanzada» → Reglas de entrada, busca «node.exe» con acción Bloquear y desactívalas.',
        );
      }
    }
  }
  if (state?.publicNetwork) {
    warn(
      'Tu conexión está marcada como red «Pública»: Windows bloquea al teléfono aunque haya reglas. En Configuración → Red e Internet → tu Wi-Fi, cámbiala a «Privada».',
    );
  }
  if (address) {
    console.log(
      dim(
        `  Prueba desde el navegador del teléfono: http://${address}:8081 (pasajeros) o :8082 (transportistas) debe decir «packager-status:running»; http://${address}:4000/api/v1/health debe responder.`,
      ),
    );
    console.log(
      dim(
        '  Si no abre: el teléfono y la PC están en redes distintas (¿datos móviles activos, Wi-Fi de invitados?) o una VPN cambió la IP; usa VTP_LAN_IP.',
      ),
    );
  }
  return phoneReachable(phoneNetworkState());
}

/** The `VTP phone *` allow rules the menu created (enabled or not); null when PowerShell fails. */
function phoneRuleNames() {
  const found = powershell(
    "Get-NetFirewallRule -DisplayName 'VTP phone *' -ErrorAction SilentlyContinue | ForEach-Object { $_.DisplayName }",
  );
  if (found === null) return null;
  return found
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((name) => /^VTP phone \d+$/.test(name));
}

/** Removes the rules this menu created for the phone (never any other rule), after asking. */
async function removePhoneRules() {
  step('Quitar las reglas del firewall para el teléfono');
  if (!WINDOWS) {
    console.log(
      dim('  Solo en Windows el menú crea reglas; en Linux/macOS no hay nada que quitar.'),
    );
    return;
  }
  const names = phoneRuleNames();
  if (names === null) throw new StepError('No pude consultar el firewall (¿PowerShell?).');
  if (!names.length) return ok('No hay reglas «VTP phone» creadas por el menú.');
  for (const name of names) console.log(dim(`    · ${name}`));
  console.log(
    dim('  Sin ellas, Expo Go dejará de llegar a Metro y a la API hasta crearlas de nuevo.'),
  );
  if (!(await confirm('¿Quitarlas? (Windows pedirá permiso de administrador)'))) {
    return warn('Cancelado: no se quitó nada.');
  }
  // Names are checked against /^VTP phone \d+$/ above, so they are safe inside the script.
  const done = runElevated(
    names.map((name) => `Remove-NetFirewallRule -DisplayName '${name}'`).join('\r\n'),
  );
  if (done && !phoneRuleNames()?.length) ok('Reglas quitadas.');
  else
    warn(
      'No pude confirmar que se quitaran. Revisa «Reglas de entrada» en el firewall de Windows.',
    );
}

/** Menu option: check and fix the network for the phone, or remove the rules the menu created. */
async function phoneNetwork(arg) {
  const what = await pick(
    'Red del teléfono',
    [
      ['check', 'Revisar y arreglar (IP, firewall de Windows) si Expo Go se queda cargando'],
      ['remove', 'Quitar las reglas del firewall que creó el menú (VTP phone …)'],
    ],
    arg,
  );
  if (what === 'remove') return removePhoneRules();
  if (what === 'check') return checkPhoneNetwork();
}

async function checkPhoneNetwork() {
  step('Red para el teléfono');
  const address = lanAddress();
  if (address) console.log(`  IP de esta PC en la red: ${address}`);
  else warn('No encontré una IPv4 privada: conecta la PC a la Wi-Fi.');
  if (!WINDOWS) {
    console.log(
      dim(
        '  En Linux/macOS revisa que ufw/pf permita los puertos 4000, 8081 y 8082 de tu red local.',
      ),
    );
  }
  await phoneNetworkCheck(address);
}

/**
 * An Expo app for a physical phone. The phone cannot use `localhost`, so the API is started on the
 * LAN interface (unless it already listens there) and its LAN URL is injected into Metro. Expo's
 * tunnel exposes Metro only, never the VTP API; without it Metro itself is reached over the same
 * Wi-Fi, and the QR code carries the same address the API uses (`VTP_LAN_IP` picks another one).
 */
async function serveMobileTunnel(key, { viaTunnel = true } = {}) {
  const app = MOBILE_APPS[key];
  const address = lanAddress();
  if (!address) {
    throw new StepError(
      'No encontré una dirección IPv4 privada para el teléfono.',
      'Conecta la PC a una red Wi-Fi/LAN o define VTP_LAN_IP con la IPv4 privada correcta.',
    );
  }

  await ensureStack();

  if (!(await confirmLanExposure(address))) {
    warn('Cancelado: sin abrir la API a la red no hay forma de que el teléfono llegue.');
    return;
  }
  noteOtherAddresses(address);
  await phoneNetworkCheck(address);

  const apiUrl = `http://${address}:4000/api/v1`;
  let api;
  if (await apiUp()) {
    try {
      const response = await fetch(`http://${address}:4000/api/v1/health`, {
        signal: AbortSignal.timeout(2000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch {
      throw new StepError(
        'La API ya está activa, pero solo acepta conexiones locales.',
        'Detén la API y vuelve a ejecutar esta opción; la iniciaré escuchando en 0.0.0.0.',
      );
    }
  } else {
    step('Iniciando API para el teléfono');
    api = spawn('pnpm', ['--filter', '@vtp/api', 'dev'], {
      cwd: ROOT,
      stdio: 'inherit',
      shell: WINDOWS,
      env: { ...process.env, API_HOST: '0.0.0.0', API_PORT: '4000' },
    });
    try {
      await waitForApi(api);
    } catch (error) {
      stopChild(api);
      throw error;
    }
  }

  step(`${app.title} en el teléfono${viaTunnel ? ' (túnel de Expo)' : ' (Expo Go)'}`);
  console.log(`  API para el teléfono: ${apiUrl}`);
  console.log(
    dim(
      viaTunnel
        ? '  Expo túnel conecta Metro; la API usa la red local. El teléfono y la PC deben compartir Wi-Fi.'
        : '  El teléfono y la PC deben compartir la misma red Wi-Fi.',
    ),
  );
  console.log(dim('  Si Windows Firewall pregunta, permite Node.js en redes privadas.'));
  console.log(dim('  Para Expo Go: algunas funciones nativas requieren un development build.'));
  console.log(
    dim(
      '  Si Expo Go dice que el proyecto necesita otro SDK, actualiza Expo Go (las apps usan el SDK 58).',
    ),
  );
  console.log(
    dim('  El código QR aparece aquí abajo; Metro corre directo, sin el panel de Turbo.'),
  );
  // Expo reads the keyboard (QR, `a`, `r`, login): the menu lets go of it.
  releaseInput();
  const startedAt = Date.now();
  const mobile = spawn('pnpm', [viaTunnel ? `tunnel:${key}` : `dev:${key}`], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: WINDOWS,
    env: {
      ...process.env,
      EXPO_PUBLIC_API_BASE_URL: apiUrl,
      ...(viaTunnel ? {} : { REACT_NATIVE_PACKAGER_HOSTNAME: address }),
    },
  });

  await new Promise((resolve, reject) => {
    const stop = () => {
      stopChild(mobile);
      stopChild(api);
    };
    const cleanup = () => {
      process.removeListener('SIGINT', stop);
      stopChild(api); // with its children: on Windows `kill` leaves the node process on the port
    };
    process.once('SIGINT', stop);
    mobile.once('error', (error) => {
      cleanup();
      reject(new StepError(`No se pudo iniciar Expo: ${error.message}`));
    });
    mobile.once('close', (code, signal) => {
      cleanup();
      if (signal && signal !== 'SIGINT') {
        reject(new StepError(`Expo terminó por la señal ${signal}.`));
      } else if (code !== 0) {
        const error = new StepError(`Expo terminó con código ${code ?? 'desconocido'}.`);
        // The tunnel (login, ngrok, no Internet) died on start: the caller falls back to Wi-Fi.
        error.tunnelFailed =
          viaTunnel && tunnelFailedToStart({ code, signal, elapsedMs: Date.now() - startedAt });
        reject(error);
      } else {
        resolve();
      }
    });
  });
}

/** Starts Expo's Metro tunnel and the API reachable by the physical device. */
function tunnel(key) {
  const app = MOBILE_APPS[key];
  return async () => {
    if (!(await expoLogin(app))) {
      warn(
        'Sin cuenta de Expo no hay túnel: sigo por Wi-Fi (el teléfono y la PC en la misma red).',
      );
      await serveMobileTunnel(key, { viaTunnel: false });
      return;
    }
    try {
      await serveMobileTunnel(key);
    } catch (error) {
      if (!error?.tunnelFailed) throw error;
      warn('El túnel de Expo no arrancó. Sigo por Wi-Fi (el teléfono y la PC en la misma red).');
      await serveMobileTunnel(key, { viaTunnel: false });
    }
  };
}

/**
 * Everything at once. Phones scan the QR of either app, so Metro advertises the PC's LAN address
 * (not whatever adapter Expo picks first: VPN, WSL, Hyper-V) and the apps get the API's LAN URL;
 * the API listens on the LAN, as in "red local". Without a private network it runs local only.
 */
async function serveAll() {
  let address = lanAddress();
  let declined = false;
  if (address && !(await confirmLanExposure(address))) {
    warn('Sigo solo en este PC: las apps móviles funcionarán solo en un emulador.');
    address = null;
    declined = true;
  }
  const env = address
    ? {
        API_HOST: '0.0.0.0',
        API_PORT: '4000',
        EXPO_PUBLIC_API_BASE_URL: `http://${address}:4000/api/v1`,
        REACT_NATIVE_PACKAGER_HOSTNAME: address,
      }
    : {};
  let reachable = Boolean(address);
  if (address) {
    step('Teléfonos en la misma Wi-Fi: ' + address);
    noteOtherAddresses(address);
    console.log(dim('  No expongas esta API en redes Wi-Fi públicas ni directamente a Internet.'));
    reachable = await phoneNetworkCheck(address);
  } else if (!declined) {
    warn('Sin red privada: las apps móviles solo funcionarán en un emulador de esta PC.');
  }
  // Probar y caer solo: Wi-Fi si el teléfono puede llegar; si no, el túnel de Expo para Metro (la
  // API sigue por la red local); y si el túnel no arranca, de vuelta a Wi-Fi.
  const ports = [...WEB_PORTS, [PORTS.passenger, 'Metro'], [PORTS.transport, 'Metro']];
  const open = 'http://localhost:3000/es';
  if (!reachable && (await canTunnel())) {
    warn('El teléfono no llegaría a Metro por Wi-Fi: abro las apps móviles por el túnel de Expo.');
    console.log(
      dim(
        '  Con túnel, Metro llega desde cualquier red; la API sigue en tu red local (o en el emulador).',
      ),
    );
    const tunnelEnv = { ...env };
    delete tunnelEnv.REACT_NATIVE_PACKAGER_HOSTNAME;
    const started = Date.now();
    try {
      await serve('Todo (apps móviles por túnel)', 'dev:all:tunnel', ports, open, tunnelEnv);
      return;
    } catch (error) {
      if (
        !(error instanceof StepError) ||
        !tunnelFailedToStart({ code: 1, elapsedMs: Date.now() - started })
      ) {
        throw error;
      }
      warn('El túnel de Expo no arrancó. Sigo por Wi-Fi.');
    }
  } else if (!reachable && address) {
    warn('Sigo por Wi-Fi: sin cuenta de Expo no hay túnel. Revisa los avisos de arriba.');
  }
  if (address) {
    console.log('');
    console.log(
      '  Cada app móvil tiene su propio QR (el panel de la izquierda cambia de tarea con ↑↓):',
    );
    console.log(`    Pasajeros:      exp://${address}:8081   (tarea passenger-mobile#dev)`);
    console.log(`    Transportistas: exp://${address}:8082   (tarea transport-mobile#dev)`);
    console.log(
      dim('  Escanea solo UNO, con Expo Go. Los demás enlaces que ves son de la misma app.'),
    );
    console.log('');
  }
  await serve('Todo', 'dev:all', ports, open, env);
}

/** The Expo tunnel needs a signed-in Expo account: true when there is one (offers to sign in). */
async function canTunnel() {
  return expoLogin(MOBILE_APPS.passenger);
}

/** Expo Go on the same Wi-Fi: Metro and the API both by the computer's LAN address, no account. */
function phone(key) {
  return () => serveMobileTunnel(key, { viaTunnel: false });
}

/** Who is signed in to Expo (null when nobody, or when Expo cannot be reached). */
function expoUser(app) {
  const result = spawnSync('pnpm', ['exec', 'expo', 'whoami'], {
    cwd: join(ROOT, app.dir),
    shell: WINDOWS,
    encoding: 'utf8',
  });
  const user = (result.stdout ?? '').trim().split(/\r?\n/).pop() ?? '';
  return result.status === 0 && user && !/not logged in/i.test(user) ? user : null;
}

/** Makes sure Expo has a signed-in account, offering to sign in now. False when it has none. */
async function expoLogin(app) {
  const user = expoUser(app);
  if (user) {
    console.log(dim(`  Cuenta de Expo: ${user}`));
    return true;
  }
  warn('El túnel de Expo necesita una cuenta gratis de Expo (expo.dev) y no hay sesión iniciada.');
  const answer = (await ask('¿Iniciar sesión ahora? (s/n): ')).trim().toLowerCase();
  if (
    answer.startsWith('s') &&
    run('pnpm', ['exec', 'expo', 'login'], { cwd: join(ROOT, app.dir) })
  ) {
    if (expoUser(app)) return true;
  }
  console.log(
    dim(
      '  Sin cuenta puedes usar la opción de la app sin túnel (el teléfono y el computador en la misma red WiFi).',
    ),
  );
  return false;
}

/**
 * Builds an Android APK of an app in Expo's cloud (EAS Build, `preview` profile of its eas.json)
 * to install on any phone. Needs a free Expo account and the app linked to an Expo project once.
 */
async function easBuild(key) {
  const app = MOBILE_APPS[key];
  await preflight({ docker: false });
  await ensureDeps();
  step(`Compilar la ${app.title} para Android (EAS Build, en la nube de Expo)`);
  const config = JSON.parse(readFileSync(join(ROOT, app.dir, 'app.json'), 'utf8'));
  if (!config.expo?.extra?.eas?.projectId) {
    throw new StepError(
      'Esta app todavía no está vinculada a un proyecto de Expo.',
      `Una sola vez: cd ${app.dir} && npx eas-cli init (necesitas una cuenta gratis en expo.dev).`,
    );
  }
  const eas = ['--yes', EAS_CLI];
  if (!output('npx', [...eas, 'whoami'])) {
    throw new StepError('No has iniciado sesión en Expo.', 'Ejecuta: npx eas-cli login');
  }
  console.log(
    dim('  Las variables EXPO_PUBLIC_* del APK salen del entorno "preview" de EAS, no de tu .env.'),
  );
  // A release APK refuses an http API (parse-env.ts) and a phone cannot reach localhost: without
  // a public https API in the preview environment the app builds but cannot sign in.
  const previewEnv = output('npx', [...eas, 'env:list', 'preview']);
  if (previewEnv !== null) {
    const line = previewEnv.split(/\r?\n/).find((l) => l.includes('EXPO_PUBLIC_API_BASE_URL'));
    if (!line) {
      warn(
        'El entorno "preview" de EAS no define EXPO_PUBLIC_API_BASE_URL: el APK no sabría a qué API hablar.',
      );
      console.log(dim('  Créala con: npx eas-cli env:create --environment preview'));
    } else if (
      /https?:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|http:\/\//.test(line)
    ) {
      warn(
        'EXPO_PUBLIC_API_BASE_URL de "preview" apunta a una dirección local o sin https: un APK de release la rechaza.',
      );
      console.log(
        dim('  Usa la URL https de una API publicada (con tu autorización: puede costar).'),
      );
    }
  }
  // EAS asks questions (the signing key, for one): the menu lets go of the keyboard.
  releaseInput();
  if (
    !run('npx', [...eas, 'build', '--platform', 'android', '--profile', 'preview'], {
      cwd: join(ROOT, app.dir),
    })
  ) {
    throw new StepError(
      'La compilación no terminó (mira arriba).',
      'Guía de compilaciones: docs/development/android-testing.md',
    );
  }
  ok('Compilación lista: abre el enlace de arriba en el teléfono para instalarla.');
}

/** Which Expo packages of each app are out of step with its Expo version (asks before fixing). */
async function expoCheck() {
  await preflight({ docker: false });
  await ensureDeps();
  releaseInput();
  for (const app of Object.values(MOBILE_APPS)) {
    step(`Versiones de Expo en la ${app.title}`);
    if (!run('pnpm', ['exec', 'expo', 'install', '--check'], { cwd: join(ROOT, app.dir) })) {
      warn('No se pudo revisar (¿sin conexión?) o quedaron paquetes sin arreglar.');
    }
  }
  console.log(
    dim('  Si arreglaste alguno, revisa y sube el cambio de package.json y pnpm-lock.yaml.'),
  );
}

async function status() {
  step('Estado');
  const local = localNode();
  const system = output('node', ['-v']) ?? process.versions.node;
  if (nodeFits(system)) ok(`Node ${system}`);
  else if (local) ok(`Node del proyecto en ${local} (tu Node ${system} no se usa)`);
  else if (output('fnm', ['--version'])) ok(`Node ${system}; el menú usa el Node 24 de fnm`);
  else warn(`Node ${system}: "Preparar todo" descarga Node 24 para el proyecto`);
  const pnpm = output('pnpm', ['--version']);
  pnpm ? ok(`pnpm ${pnpm}`) : warn('pnpm no activo: "Preparar todo" lo activa');
  if (await dockerOk({ wait: false })) {
    const ps = output('docker', ['compose', 'ps', '--format', '{{.Service}}: {{.State}}']);
    console.log(ps ? dim(ps) : dim('  (no hay contenedores del proyecto)'));
    useExistingProjectNode();
    if (nodeFits(output('node', ['-v']) ?? '') && existsSync(join(ROOT, 'node_modules'))) {
      run('pnpm', ['db:check']);
    }
  }
  (await apiUp()) ? ok(`API en http://localhost:${PORTS.api}`) : warn('API apagada');
  for (const [port, what] of [
    [PORTS.web, 'web'],
    [PORTS.passenger, 'app de pasajeros'],
    [PORTS.transport, 'app de transportistas'],
  ]) {
    (await portFree(port))
      ? warn(`${what} apagada (:${port})`)
      : ok(`${what} en http://localhost:${port}`);
  }
}

async function check() {
  await preflight({ docker: false });
  step('Verificando el código (lint, tipos y pruebas)');
  if (!run('pnpm', ['check'])) throw new StepError('Hay errores (mira arriba).');
}

async function e2e() {
  await preflight();
  await database();
  step('Pruebas e2e de la API contra la base local');
  if (!run('pnpm', ['test:e2e'], { env: { E2E_EXPECT_DATABASE: 'true' } })) {
    throw new StepError('Alguna prueba e2e falló (mira arriba).');
  }
}

async function repair() {
  step('Reparando: borro cachés de compilación y reinstalo');
  for (const dir of [
    '.turbo',
    'apps/web/.next',
    'apps/passenger-mobile/.expo',
    'apps/transport-mobile/.expo',
    'packages/shared-types/dist',
    'apps/api/dist',
  ]) {
    rmSync(join(ROOT, dir), { recursive: true, force: true });
  }
  ok('Cachés borradas');
  await preflight({ docker: false });
  await install();
  if (!run('pnpm', ['--filter', '@vtp/shared-types', 'build'])) {
    throw new StepError('No se pudo compilar @vtp/shared-types.');
  }
  ok('Reinstalado. Si una app móvil sigue rara, arráncala con --clear.');
}

async function reset() {
  const answer = await ask(
    red(
      'Esto BORRA todos los datos locales (base de datos y Redis). Escribe "vtp" para confirmar: ',
    ),
  );
  if (answer.trim() !== 'vtp') {
    warn('Cancelado: no se borró nada.');
    return false;
  }
  await safetyBackup('antes-de-borrar');
  if (!run('node', ['infrastructure/scripts/reset-local-data.mjs', '--yes'])) {
    throw new StepError('No se pudieron borrar los datos.');
  }
  await database();
  return true;
}

// --- Backups of the local database ------------------------------------------------------------

const BACKUPS = join(ROOT, 'backups');
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

/**
 * Runs `sh -c script` inside the postgres container. `from` is a file sent to its stdin and `to` a
 * file that receives its stdout: both go straight through file descriptors, so a large dump is
 * never held in memory. Resolves `{ status, stderr }` (stderr: the last 4 KB).
 */
function inPostgres(script, { from, to } = {}) {
  return new Promise((resolve) => {
    const fds = [from ? openSync(from, 'r') : 'ignore', to ? openSync(to, 'w', 0o600) : 'ignore'];
    const closeAll = () => fds.forEach((fd) => typeof fd === 'number' && closeSync(fd));
    const child = spawn('docker', ['compose', 'exec', '-T', 'postgres', 'sh', '-c', script], {
      cwd: ROOT,
      stdio: [fds[0], fds[1], 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => (stderr = tail(stderr + chunk, 4000)));
    child.once('error', (error) => {
      closeAll();
      resolve({ status: null, stderr: error.message });
    });
    child.once('close', (status) => {
      closeAll();
      resolve({ status, stderr });
    });
  });
}

/** Can `pg_restore` read this file? (A cut-short or foreign file cannot.) */
async function readableDump(path) {
  return (await inPostgres('pg_restore --list > /dev/null', { from: path })).status === 0;
}

/** How many backups of each kind stay in backups/ (the newest); `VTP_BACKUPS_KEEP` changes it. */
const backupsKept = () => Number(process.env.VTP_BACKUPS_KEEP) || 10;

/** Deletes the oldest backups beyond the limit; a failure to delete one is not an error. */
function rotateBackups() {
  const names = existsSync(BACKUPS) ? readdirSync(BACKUPS) : [];
  const old = backupsToDelete(names, backupsKept());
  for (const name of old) rmSync(join(BACKUPS, name), { force: true });
  if (old.length)
    console.log(
      dim(
        `  Copias antiguas borradas: ${old.length} (quedan las últimas ${backupsKept()} de cada tipo).`,
      ),
    );
}

/**
 * Saves the local database to backups/<name>-<date>.dump (PostgreSQL's custom format), checks the
 * file can be read back and keeps only the newest ones. The folder is ignored by git: it holds
 * real data, so the files are readable by their owner only.
 */
async function backup(prefix = 'vtp') {
  step('Copia de seguridad de la base de datos local');
  if (!(await dockerOk({ wait: false }))) throw new StepError('Docker no está disponible.');
  mkdirSync(BACKUPS, { recursive: true, mode: 0o700 });
  const file = join(BACKUPS, `${prefix}-${stamp()}.dump`);
  // Written to a ".partial" first: a copy that stops halfway is never taken for a real one.
  const partial = `${file}.partial`;
  try {
    const dump = await inPostgres('pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc', {
      to: partial,
    });
    if (dump.status !== 0 || !statSync(partial).size) {
      throw new StepError(
        `pg_dump falló: ${dump.stderr.trim().split('\n').pop() || 'sin detalle'}`,
        '¿Está la base arrancada? Usa "Preparar todo" o "Empezar".',
      );
    }
    // A copy that cannot be listed is worthless: check it before calling it a backup.
    if (!(await readableDump(partial))) {
      throw new StepError('La copia se hizo pero no se puede leer.');
    }
    renameSync(partial, file);
  } finally {
    rmSync(partial, { force: true });
  }
  try {
    chmodSync(file, 0o600);
  } catch {
    // Windows has no Unix permissions: its folder permissions apply.
  }
  ok(`Copia guardada y verificada: ${file} (${(statSync(file).size / 1_048_576).toFixed(1)} MB)`);
  rotateBackups();
  console.log(dim('  Restaurar: "restore". La carpeta backups/ no se sube a git.'));
}

/**
 * Before erasing or replacing the local data: a copy of what is there, named `<why>-<date>`. It is
 * best effort (an empty or stopped database has nothing to save) and never stops the operation.
 */
async function safetyBackup(why) {
  if (!(await dockerOk({ wait: false }))) return;
  try {
    await backup(why);
  } catch (error) {
    warn(`No pude guardar una copia previa (${error.message}); sigo con lo que pediste.`);
  }
}

/** Restores a backup over the local database (it replaces what is there). */
async function restore(file) {
  step('Restaurar una copia de seguridad');
  const found = existsSync(BACKUPS)
    ? readdirSync(BACKUPS)
        .filter((name) => name.endsWith('.dump'))
        .sort()
        .reverse()
    : [];
  let chosen = file;
  if (!chosen) {
    if (!found.length) throw new StepError('No hay copias en backups/.', 'Crea una con "backup".');
    found.slice(0, 8).forEach((name, i) => console.log(`  ${i + 1}. ${name}`));
    const answer = (await ask('Número de la copia (Enter = la más reciente): ')).trim();
    chosen = found[answer ? Number(answer) - 1 : 0];
    if (!chosen) throw new StepError('Copia no válida.');
  }
  const path = existsSync(chosen) ? chosen : join(BACKUPS, chosen);
  if (!existsSync(path)) throw new StepError(`No encuentro la copia ${chosen}.`);
  if (!(await dockerOk({ wait: false }))) throw new StepError('Docker no está disponible.');
  // Read it back before destroying anything: a cut-short file would leave the database half empty.
  if (!(await readableDump(path))) {
    throw new StepError(
      `${chosen} no se puede leer como copia de PostgreSQL (¿está incompleta?). No se tocó nada.`,
    );
  }
  const answer = await ask(
    red(`Esto REEMPLAZA los datos locales con ${chosen}. Escribe "vtp" para confirmar: `),
  );
  if (answer.trim() !== 'vtp') return warn('Cancelado: no se cambió nada.');
  await safetyBackup('antes-de-restaurar');
  const result = await inPostgres(
    'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner',
    { from: path },
  );
  // pg_restore exits 1 on harmless warnings (an extension that already exists): show them.
  const messages = result.stderr.trim();
  if (messages) console.log(dim(messages.split('\n').slice(-5).join('\n')));
  if (result.status !== 0 && result.status !== 1) throw new StepError('La restauración falló.');
  ok('Copia restaurada. Revisa con "status" y reinicia la API si estaba abierta.');
}

/** Opens the web, the admin panel or the API docs in the browser. */
async function open(target) {
  const urls = {
    web: 'http://localhost:3000/es',
    admin: 'http://localhost:3000/admin',
    api: 'http://localhost:4000/api/docs',
  };
  const key = target && urls[target] ? target : 'web';
  if (target && !urls[target])
    warn(`"${target}" no es válido; abro la web. Usa: web, admin o api.`);
  if (process.env.VTP_NO_BROWSER === '1' || !process.stdout.isTTY) console.log(urls[key]);
  else openBrowser(urls[key]);
  ok(`${key}: ${urls[key]}`);
}

// --- Combined options: one entry that asks what is left to choose ----------------------------------

/**
 * Asks the user to pick one of `choices` ([key, label]); `arg` (from the command line) answers it
 * without asking. Returns the key, or null when cancelled (0 or a closed input).
 */
async function pick(question, choices, arg) {
  if (arg && choices.some(([key]) => key === arg)) return arg;
  if (arg) warn(`"${arg}" no es válido aquí; elige: ${choices.map(([key]) => key).join(', ')}.`);
  console.log(`\n${bold(question)}`);
  choices.forEach(([, label], i) => console.log(`  ${i + 1}. ${label}`));
  console.log('  0. Cancelar');
  for (;;) {
    const answer = (await ask('Elige: ')).trim();
    if (answer === '0') return null;
    const choice = choices[Number(answer) - 1] ?? choices.find(([key]) => key === answer);
    if (choice) return choice[0];
    warn('Opción no válida.');
  }
}

const APP_CHOICES = [
  ['passenger', 'App de pasajeros'],
  ['transport', 'App de transportistas'],
];

/** An app on a phone: Expo Go on the same Wi-Fi, or Metro through a tunnel (another network). */
async function phoneApp(args = '') {
  const [appArg, how] = args.split(/\s+/);
  const app = await pick('¿Qué app?', APP_CHOICES, appArg);
  if (!app) return;
  const mode = await pick(
    '¿Cómo llega el teléfono a tu PC?',
    [
      ['wifi', 'Misma Wi-Fi (Expo Go; abre la API a tu red)'],
      ['tunnel', 'Otra red, por túnel de Expo (pide cuenta de Expo)'],
    ],
    how,
  );
  if (mode) await (mode === 'wifi' ? phone(app)() : tunnel(app)());
}

/** Sample data: load on top, start fresh, or just see the accounts. */
async function sampleData(arg) {
  const what = await pick(
    'Datos de ejemplo',
    [
      ['load', 'Cargarlos (empresas, personal, rutas, boletos, ventas, taxis, paquetes)'],
      ['fresh', 'Empezar de cero: borra lo local y los vuelve a cargar con fechas nuevas'],
      ['accounts', 'Ver las cuentas de ejemplo y su contraseña'],
    ],
    arg,
  );
  if (what === 'load') await seed();
  else if (what === 'fresh') await freshDemo();
  else if (what === 'accounts') accounts();
}

/** An Android build of an app: a test APK in Expo's cloud, or a native client on this computer. */
async function buildApp(args = '') {
  const [appArg, where] = args.split(/\s+/);
  const app = await pick('¿Qué app?', APP_CHOICES, appArg);
  if (!app) return;
  const how = await pick(
    '¿Dónde se compila?',
    [
      ['cloud', 'En la nube de Expo (APK de prueba, EAS)'],
      ['local', 'En este PC (cliente nativo, pide Android SDK y un dispositivo)'],
    ],
    where,
  );
  if (how) await (how === 'cloud' ? easBuild(app) : nativeBuild(app));
}

/** Expo versions of both apps: look, or also fix. */
async function expoVersions(arg) {
  const what = await pick(
    'Versiones de Expo de las apps',
    [
      ['check', 'Solo revisar cuáles están desfasadas'],
      ['fix', 'Alinearlas (expo install --fix; cambia package.json y el lockfile)'],
    ],
    arg,
  );
  if (what === 'check') await expoCheck();
  else if (what === 'fix') await expoFix();
}

/** Code checks: lint, types and unit tests; the API's e2e tests against the local database; both. */
async function verify(arg) {
  const what = await pick(
    'Verificar el código',
    [
      ['quick', 'Lint, tipos y pruebas (pnpm check)'],
      ['e2e', 'Pruebas e2e de la API (usa la base local)'],
      ['all', 'Las dos'],
    ],
    arg,
  );
  if (what === 'quick' || what === 'all') await check();
  if (what === 'e2e' || what === 'all') await e2e();
}

/** The state of everything once, and optionally live (the old "monitor"). */
async function statusAndWatch(arg) {
  await status();
  if (arg === 'live') return monitor();
  if (arg) return;
  if (await confirm(dim('\n¿Seguir en vivo (RAM, Docker, API)?'))) await monitor();
}

// --- Menu -----------------------------------------------------------------------------------

// Lines are queued as they arrive, so answers typed (or piped) ahead of time are not lost. When
// the input closes, every pending and later question gets "0" (exit).
let rl;
const lines = [];
const waiting = [];
let inputClosed = false;
let releasing = false;
function releaseInput() {
  if (!rl) return;
  // Keep the flag set until the close event fires; readline may emit it asynchronously.
  releasing = true;
  rl.close();
}
function ask(question) {
  if (!rl) {
    rl = createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: Boolean(process.stdin.isTTY),
      crlfDelay: Infinity,
    });
    rl.on('line', (line) => (waiting.length ? waiting.shift()(line) : lines.push(line)));
    rl.on('close', () => {
      rl = undefined;
      if (releasing) {
        releasing = false;
        return;
      }
      inputClosed = true;
      while (waiting.length) waiting.shift()('0');
    });
  }
  process.stdout.write(question);
  if (lines.length) return Promise.resolve(lines.shift());
  if (inputClosed) return Promise.resolve('0');
  return new Promise((resolve) => waiting.push(resolve));
}

const WEB_PORTS = [
  [PORTS.web, 'web'],
  [PORTS.api, 'API'],
];

// [key, label, action, hidden?] or a section title (string). Hidden entries are the old, narrower
// options: they are not listed, but `pnpm menu <key>` and scripts that used them keep working.
const OPTIONS = [
  'Empezar',
  ['start', 'Empezar (todo en uno): preparar, cargar ejemplos y abrir la web', start],
  ['setup', 'Preparar todo (dependencias, .env, base de datos)', setup],
  ['update', 'Actualizar (traer cambios, instalar y migrar)', update],
  'Arrancar',
  ['dev', 'API y web (solo este PC o también tu red local)', startDevelopment],
  [
    'phone',
    'Una app en el teléfono (pasajeros o transportistas; por Wi-Fi o por túnel)',
    () => phoneApp(),
  ],
  ['all', 'Todo junto (API, web y las dos apps)', () => serveAll()],
  'Datos',
  ['data', 'Datos de ejemplo (cargar, empezar de cero o ver las cuentas)', () => sampleData()],
  ['admin', 'Hacer administradora una cuenta', () => admin()],
  ['backup', 'Copia de seguridad de la base de datos (backups/, verificada)', backup],
  ['restore', 'Restaurar una copia de seguridad (reemplaza los datos locales)', () => restore()],
  ['stop', 'Detener la base de datos (se conservan los datos)', stop],
  ['reset', 'Borrar los datos locales y empezar de cero', reset],
  'Apps y revisión',
  ['build', 'Compilar una app para Android (nube de Expo o este PC)', () => buildApp()],
  ['expo', 'Versiones de Expo de las apps (revisar o alinear)', () => expoVersions()],
  [
    'network',
    'Red del teléfono (firewall de Windows, IP; revisar o quitar las reglas)',
    () => phoneNetwork(),
  ],
  ['verify', 'Verificar el código (pnpm check y/o pruebas e2e)', () => verify()],
  [
    'status',
    'Ver el estado (Node, Docker, base de datos, servidores; opcional en vivo)',
    () => statusAndWatch(),
  ],
  ['open', 'Abrir en el navegador (web, admin o documentación de la API)', () => open()],
  ['repair', 'Reparar (borrar cachés y reinstalar)', repair],
  // --- Old keys, same work, not listed ---
  ['passenger', '', phone('passenger'), true],
  ['transport', '', phone('transport'), true],
  ['passenger-tunnel', '', tunnel('passenger'), true],
  ['transport-tunnel', '', tunnel('transport'), true],
  ['seed', '', seed, true],
  ['demo', '', freshDemo, true],
  ['accounts', '', accounts, true],
  ['build-passenger', '', () => easBuild('passenger'), true],
  ['build-transport', '', () => easBuild('transport'), true],
  ['native-passenger', '', () => nativeBuild('passenger'), true],
  ['native-transport', '', () => nativeBuild('transport'), true],
  ['expo-check', '', expoCheck, true],
  ['expo-fix', '', expoFix, true],
  ['check', '', check, true],
  ['e2e', '', e2e, true],
  ['monitor', '', monitor, true],
];
const ACTIONS = OPTIONS.filter((o) => typeof o !== 'string');
/** What the menu lists (numbered); the rest answer to their key only. */
const LISTED = ACTIONS.filter((o) => !o[3]);

/** Options that take arguments when run without the menu (`menu admin correo@…`, `menu phone passenger wifi`). */
const WITH_ARGUMENT = {
  admin,
  restore,
  open,
  phone: phoneApp,
  network: phoneNetwork,
  data: sampleData,
  build: buildApp,
  expo: expoVersions,
  verify,
  status: statusAndWatch,
};

/** The option keys closest to a mistyped one (shared prefix or a one-letter slip). */
function suggest(name) {
  return closeKeys(
    ACTIONS.map(([key]) => key),
    name,
  );
}

/**
 * Options that keep a server running until Ctrl+C. From the menu each one opens in its own
 * window, so the menu stays free for the next choice (`VTP_MENU_INLINE=1` runs them in place).
 */
const OWN_WINDOW = new Set([
  'start',
  'dev',
  'phone',
  'all',
  'passenger',
  'transport',
  'passenger-tunnel',
  'transport-tunnel',
  'monitor',
]);
const SCRIPT = fileURLToPath(import.meta.url);

/** Opens `node menu.mjs <key> [extra]` in a new terminal window. False when none could be opened. */
function openWindow(option, extra) {
  const [key, label] = option;
  // Typed text never reaches a shell: with anything unusual the option simply runs in this window.
  if (extra && !SAFE_ARGS.test(extra)) return false;
  const title = `VTP - ${label.replace(/\s*\(.*$/, '')}`
    .normalize('NFD')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/["&|<>^%]/g, '');
  const args = [key, ...(extra ? extra.split(/\s+/) : [])];
  const env = { ...process.env, VTP_MENU_INLINE: '1' };
  try {
    if (WINDOWS) {
      // `start` gives the child its own console; `cmd /k` keeps it readable if the option fails.
      const line = `start "${title}" cmd /k ""${process.execPath}" "${SCRIPT}" ${args.join(' ')}"`;
      spawn('cmd.exe', ['/d', '/c', line], {
        cwd: ROOT,
        env,
        detached: true,
        stdio: 'ignore',
        windowsVerbatimArguments: true,
      }).unref();
      return true;
    }
    const command = `cd ${shQuote(ROOT)} && ${shQuote(process.execPath)} ${shQuote(SCRIPT)} ${args
      .map(shQuote)
      .join(' ')}; echo; read -r -p 'Presiona Enter para cerrar...' _`;
    if (process.platform === 'darwin') {
      const script = `tell application "Terminal" to do script "${command.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
      spawn('osascript', ['-e', script, '-e', 'tell application "Terminal" to activate'], {
        stdio: 'ignore',
        detached: true,
      }).unref();
      return true;
    }
    const terminals = [
      ['x-terminal-emulator', ['-T', title, '-e']],
      ['gnome-terminal', ['--title', title, '--']],
      ['konsole', ['--new-tab', '-e']],
      ['xfce4-terminal', ['-T', title, '-x']],
      ['xterm', ['-T', title, '-e']],
    ];
    for (const [exe, prefix] of terminals) {
      if (spawnSync('sh', ['-c', `command -v ${exe}`], { stdio: 'ignore' }).status !== 0) continue;
      spawn(exe, [...prefix, 'bash', '-c', command], {
        env,
        detached: true,
        stdio: 'ignore',
      }).unref();
      return true;
    }
  } catch {
    // Falls through to running in this window.
  }
  return false;
}

async function runOption(name, extra) {
  const option = ACTIONS.find(([key]) => key === name);
  if (!option) {
    const near = suggest(name);
    fail(
      `Opción desconocida: ${name}.${near.length ? ` ¿Quisiste decir: ${near.join(', ')}?` : ''}`,
    );
    console.log(dim('  "list" muestra todas las opciones.'));
    return false;
  }
  const started = Date.now();
  try {
    const withArgument = WITH_ARGUMENT[name];
    await (withArgument && extra ? withArgument(extra) : option[2]());
    const seconds = Math.round((Date.now() - started) / 1000);
    if (seconds >= 5) console.log(dim(`  (${seconds} s)`));
    return true;
  } catch (error) {
    fail(error.message);
    if (error.hint) console.log(dim(`  ${error.hint}`));
    return false;
  }
}

/** The options as a numbered list; `only` keeps the ones whose key or text contain a word. */
function printOptions(only) {
  let n = 0;
  let pendingTitle = null;
  for (const option of OPTIONS) {
    if (typeof option === 'string') {
      pendingTitle = option;
      continue;
    }
    if (option[3]) continue;
    n++;
    if (only && !`${option[0]} ${option[1]}`.toLowerCase().includes(only)) continue;
    if (pendingTitle) console.log(bold(`  ${pendingTitle}`));
    pendingTitle = null;
    console.log(`  ${String(n).padStart(2)}. ${option[1]} ${dim(`[${option[0]}]`)}`);
  }
}

/** One line with what is running right now (a few local checks, under two seconds). */
async function statusLine() {
  const [api, web, db, passenger, transport] = await Promise.all([
    apiUp(),
    portFree(PORTS.web).then((free) => !free),
    portFree(Number(envValue('POSTGRES_PORT', '5432')) || 5432).then((free) => !free),
    portFree(PORTS.passenger).then((free) => !free),
    portFree(PORTS.transport).then((free) => !free),
  ]);
  const dot = (on, name) => `${on ? green('●') : dim('○')} ${name}`;
  return [
    dot(db, 'base'),
    dot(api, 'API'),
    dot(web, 'web'),
    dot(passenger, 'pasajeros'),
    dot(transport, 'transporte'),
  ].join('  ');
}

async function menu() {
  for (;;) {
    console.log(`\n${bold('VTP · menú local')} ${dim(`(${ROOT})`)}`);
    console.log(`  ${await statusLine()}`);
    printOptions();
    console.log('   0. Salir');
    console.log(dim('  Escribe un número, el nombre entre [corchetes] o una palabra para buscar.'));
    const answer = (await ask('\nElige una opción: ')).trim();
    if (answer === '0' || answer.toLowerCase() === 'q') break;
    if (!answer) continue;
    const [word, ...rest] = answer.split(/\s+/);
    let option = LISTED[Number(word) - 1] ?? ACTIONS.find(([key]) => key === word.toLowerCase());
    if (!option) {
      // Not a number or a key: search the texts, and run the option when only one matches.
      const found = LISTED.filter(([key, label]) =>
        `${key} ${label}`.toLowerCase().includes(answer.toLowerCase()),
      );
      if (found.length === 1) option = found[0];
      else if (found.length > 1) {
        console.log(dim(`\n  Opciones con «${answer}»:`));
        printOptions(answer.toLowerCase());
        continue;
      } else {
        warn('Opción no válida.');
        continue;
      }
    }
    const optionExtra = rest.join(' ') || undefined;
    if (OWN_WINDOW.has(option[0]) && !process.env.VTP_MENU_INLINE) {
      if (openWindow(option, optionExtra)) {
        ok(`«${option[1]}» se abre en una ventana nueva. Ciérrala (o Ctrl+C) para detenerla.`);
        await sleep(800);
        continue;
      }
      warn('No pude abrir otra ventana; lo ejecuto aquí.');
    }
    await runOption(option[0], optionExtra);
  }
  releaseInput();
}

const [command, ...extraArgs] = process.argv.slice(2);
const extra = extraArgs.join(' ') || undefined;
if (command === 'list' || command === '--help' || command === '-h' || command === 'help') {
  console.log(`${bold('VTP · opciones')} (uso: node infrastructure/scripts/menu.mjs <opción>)`);
  printOptions();
  process.exit(0);
} else if (command) {
  const done = await runOption(command, extra);
  releaseInput();
  process.exit(done ? 0 : 1);
} else {
  if (
    !existsSync(join(ROOT, 'package.json')) ||
    !readFileSync(join(ROOT, 'package.json'), 'utf8').includes('"name"')
  ) {
    fail('No encuentro el repositorio.');
    process.exit(1);
  }
  await menu();
}
