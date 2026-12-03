import 'dotenv/config';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = __dirname;
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
const PORT = Number(process.env.PORT || 3000);
const FLASK_HOST = '127.0.0.1';
const FLASK_PORT = Number(process.env.FLASK_PORT || 5000);
const MONGO_HOST = '127.0.0.1';
const MONGO_PORT = Number(process.env.MONGO_PORT || 27017);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

let mongodProc: ChildProcess | null = null;
let flaskProc: ChildProcess | null = null;
let shuttingDown = false;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isPortOpen(host: string, port: number, timeoutMs = 800): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (open: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function waitForPort(host: string, port: number, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isPortOpen(host, port, 600)) {
      return true;
    }
    await sleep(250);
  }
  return false;
}

async function isFlaskHealthy(): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(
      {
        host: FLASK_HOST,
        port: FLASK_PORT,
        path: '/api/v1/health',
        timeout: 1000,
      },
      (res) => {
        res.resume();
        resolve((res.statusCode ?? 500) < 500);
      },
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
  });
}

async function waitForFlaskHealth(timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isFlaskHealthy()) {
      return true;
    }
    await sleep(300);
  }
  return false;
}

function runAsyncCommand(command: string, args: string[], cwd = ROOT_DIR): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Command "${command} ${args.join(' ')}" exited with code ${code}`));
      }
    });
  });
}

function resolvePythonExecutable(): string {
  const venvCandidates = [
    path.join(BACKEND_DIR, '.venv', 'bin', 'python'),
    path.join(BACKEND_DIR, '.venv', 'bin', 'python3'),
    path.join(BACKEND_DIR, '.venv', 'Scripts', 'python.exe'),
    path.join(BACKEND_DIR, 'venv', 'bin', 'python'),
    path.join(BACKEND_DIR, 'venv', 'Scripts', 'python.exe'),
  ];
  for (const candidate of venvCandidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return process.platform === 'win32' ? 'python' : 'python3';
}

function canImportBackendDeps(pythonBin: string): boolean {
  try {
    execFileSync(
      pythonBin,
      ['-c', 'import flask, pymongo, sklearn, cv2, google.genai'],
      { stdio: 'ignore' },
    );
    return true;
  } catch {
    return false;
  }
}

async function ensurePythonReady(): Promise<string> {
  let pythonBin = resolvePythonExecutable();
  if (canImportBackendDeps(pythonBin)) {
    return pythonBin;
  }

  if (process.platform === 'win32') {
    throw new Error(
      'Python dependencies missing. Create backend\\.venv and run: pip install -r backend\\requirements.txt',
    );
  }

  const venvDir = path.join(BACKEND_DIR, '.venv');
  const venvPython = path.join(venvDir, 'bin', 'python');
  if (!fs.existsSync(venvPython)) {
    console.log('[server] Creating Python virtualenv at backend/.venv...');
    try {
      await runAsyncCommand('python3', ['-m', 'venv', venvDir], ROOT_DIR);
    } catch {
      await runAsyncCommand('python3', ['-m', 'venv', '--without-pip', venvDir], ROOT_DIR);
    }
  }

  let hasPip = false;
  try {
    execFileSync(venvPython, ['-m', 'pip', '--version'], { stdio: 'ignore' });
    hasPip = true;
  } catch {
    hasPip = false;
  }

  if (!hasPip) {
    console.log('[server] Bootstrapping pip inside backend/.venv...');
    const getPipPath = '/tmp/get-pip.py';
    await runAsyncCommand('curl', ['-fsSL', 'https://bootstrap.pypa.io/get-pip.py', '-o', getPipPath], ROOT_DIR);
    try {
      await runAsyncCommand(venvPython, [getPipPath], ROOT_DIR);
    } finally {
      if (fs.existsSync(getPipPath)) fs.unlinkSync(getPipPath);
    }
  }

  console.log('[server] Installing Python backend dependencies from backend/requirements.txt...');
  await runAsyncCommand(
    venvPython,
    ['-m', 'pip', 'install', '--no-cache-dir', '-r', path.join(BACKEND_DIR, 'requirements.txt')],
    ROOT_DIR,
  );

  pythonBin = resolvePythonExecutable();
  if (!canImportBackendDeps(pythonBin)) {
    throw new Error('Failed to verify Python dependencies in backend/.venv after installation.');
  }
  return pythonBin;
}

function resolveMongodExecutable(): string | null {
  const localCandidates = [
    path.join(BACKEND_DIR, '.mongodb', 'bin', 'mongod'),
    path.join(BACKEND_DIR, '.mongodb', 'bin', 'mongod.exe'),
  ];
  for (const candidate of localCandidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  try {
    const lookupCmd = process.platform === 'win32' ? 'where' : 'which';
    const systemMongod = execFileSync(lookupCmd, ['mongod'], { encoding: 'utf8' })
      .split(/\r?\n/)[0]
      ?.trim();
    if (systemMongod && fs.existsSync(systemMongod)) {
      return systemMongod;
    }
  } catch {
    // System mongod not found on PATH
  }
  return null;
}

async function provisionLocalMongod(): Promise<string> {
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    throw new Error(
      'MongoDB binary not found at backend/.mongodb/bin/mongod or PATH. Please install MongoDB or set MONGO_URI.',
    );
  }

  const binDir = path.join(BACKEND_DIR, '.mongodb', 'bin');
  const targetBin = path.join(binDir, 'mongod');
  const tmpTgz = '/tmp/mongodb-debian12.tgz';
  const tmpExtract = '/tmp/mongodb-extract';
  fs.mkdirSync(binDir, { recursive: true });
  fs.rmSync(tmpExtract, { recursive: true, force: true });
  fs.mkdirSync(tmpExtract, { recursive: true });

  const url = 'https://fastdl.mongodb.org/linux/mongodb-linux-x86_64-debian12-8.0.4.tgz';
  console.log(`[server] Provisioning MongoDB binary to backend/.mongodb/bin/mongod...`);
  try {
    await runAsyncCommand('curl', ['-fsSL', url, '-o', tmpTgz], ROOT_DIR);
    await runAsyncCommand('tar', ['-xzf', tmpTgz, '-C', tmpExtract], ROOT_DIR);
    const extractedRoot = fs
      .readdirSync(tmpExtract)
      .map((entry) => path.join(tmpExtract, entry))
      .find((fullPath) => fs.existsSync(path.join(fullPath, 'bin', 'mongod')));
    if (!extractedRoot) {
      throw new Error('Downloaded MongoDB archive did not contain bin/mongod');
    }
    fs.copyFileSync(path.join(extractedRoot, 'bin', 'mongod'), targetBin);
    fs.chmodSync(targetBin, 0o755);
    console.log('[server] MongoDB binary provisioned cleanly.');
    return targetBin;
  } finally {
    fs.rmSync(tmpTgz, { force: true });
    fs.rmSync(tmpExtract, { recursive: true, force: true });
  }
}

function isExternalMongoUri(): boolean {
  const uri = (process.env.MONGO_URI || '').trim();
  if (!uri) return false;
  return !uri.includes('127.0.0.1') && !uri.includes('localhost');
}

async function ensureMongoRunning(): Promise<void> {
  if (isExternalMongoUri()) {
    console.log('[server] External MONGO_URI configured; skipping local mongod startup.');
    return;
  }

  if (await isPortOpen(MONGO_HOST, MONGO_PORT)) {
    console.log(`[server] MongoDB already listening on ${MONGO_HOST}:${MONGO_PORT}`);
    return;
  }

  let mongodBin = resolveMongodExecutable();
  if (!mongodBin) {
    mongodBin = await provisionLocalMongod();
  }

  const dataDir = path.join(BACKEND_DIR, '.mongodb', 'data');
  const logPath = path.join(BACKEND_DIR, '.mongodb', 'mongod.log');
  fs.mkdirSync(dataDir, { recursive: true });

  const lockFile = path.join(dataDir, 'mongod.lock');
  if (fs.existsSync(lockFile)) {
    // Only safe because we verified port 27017 is not bound by another mongod
    try {
      const stat = fs.statSync(lockFile);
      if (stat.size === 0) {
        fs.unlinkSync(lockFile);
      }
    } catch {
      // Ignore lock cleanup errors; mongod will handle or log
    }
  }

  console.log(`[server] Starting MongoDB (${mongodBin}) on ${MONGO_HOST}:${MONGO_PORT}...`);
  const proc = spawn(
    mongodBin,
    [
      '--dbpath',
      dataDir,
      '--port',
      String(MONGO_PORT),
      '--bind_ip',
      MONGO_HOST,
      '--logpath',
      logPath,
    ],
    {
      cwd: ROOT_DIR,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  mongodProc = proc;

  proc.stderr?.on('data', (chunk: Buffer) => {
    const msg = chunk.toString().trim();
    if (msg) console.error(`[mongod] ${msg}`);
  });

  proc.on('exit', (code, signal) => {
    if (mongodProc === proc) {
      mongodProc = null;
    }
    if (!shuttingDown) {
      console.error(`[mongod] exited unexpectedly (code=${code}, signal=${signal})`);
    }
  });

  const ready = await waitForPort(MONGO_HOST, MONGO_PORT, 20000);
  if (!ready) {
    throw new Error(`MongoDB failed to listen on ${MONGO_HOST}:${MONGO_PORT} within 20s`);
  }
  console.log(`[server] MongoDB ready on ${MONGO_HOST}:${MONGO_PORT}`);
}

async function ensureSeededIfEmpty(pythonBin: string): Promise<void> {
  try {
    const countOutput = execFileSync(
      pythonBin,
      [
        '-c',
        [
          'import os',
          'from pymongo import MongoClient',
          'uri = os.getenv("MONGO_URI", "mongodb://127.0.0.1:27017")',
          'db_name = os.getenv("MONGO_DB_NAME", "ai_based_learning_path_system")',
          'client = MongoClient(uri, serverSelectionTimeoutMS=3000)',
          'print(client[db_name].users.count_documents({}))',
        ].join('; '),
      ],
      {
        cwd: BACKEND_DIR,
        env: { ...process.env, PYTHONPATH: BACKEND_DIR },
        encoding: 'utf8',
      },
    ).trim();

    const userCount = Number(countOutput);
    if (Number.isFinite(userCount) && userCount > 0) {
      return;
    }

    console.log('[server] Database is empty — running backend/seed.py...');
    execFileSync(pythonBin, ['seed.py'], {
      cwd: BACKEND_DIR,
      env: { ...process.env, PYTHONPATH: BACKEND_DIR },
      stdio: 'inherit',
    });
    console.log('[server] Database seeded cleanly.');
  } catch (err) {
    console.error('[server] Auto-seed check failed:', err);
  }
}

async function ensureFlaskRunning(): Promise<void> {
  if (await isFlaskHealthy()) {
    console.log(`[server] Flask API already healthy on ${FLASK_HOST}:${FLASK_PORT}`);
    return;
  }

  const pythonBin = await ensurePythonReady();
  await ensureSeededIfEmpty(pythonBin);

  console.log(`[server] Starting Flask API (${pythonBin} run.py) on ${FLASK_HOST}:${FLASK_PORT}...`);
  const proc = spawn(pythonBin, ['run.py'], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      PYTHONPATH: BACKEND_DIR,
      PYTHONUNBUFFERED: '1',
      FLASK_PORT: String(FLASK_PORT),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  flaskProc = proc;

  proc.stdout?.on('data', (chunk: Buffer) => {
    const lines = chunk.toString().trimEnd();
    if (lines) console.log(`[flask] ${lines}`);
  });
  proc.stderr?.on('data', (chunk: Buffer) => {
    const lines = chunk.toString().trimEnd();
    if (lines) console.error(`[flask] ${lines}`);
  });

  proc.on('exit', (code, signal) => {
    if (flaskProc === proc) {
      flaskProc = null;
    }
    if (!shuttingDown) {
      console.error(`[flask] exited unexpectedly (code=${code}, signal=${signal})`);
    }
  });

  const ready = await waitForFlaskHealth(25000);
  if (!ready) {
    throw new Error(`Flask API failed to respond on ${FLASK_HOST}:${FLASK_PORT} within 25s`);
  }
  console.log(`[server] Flask API ready on ${FLASK_HOST}:${FLASK_PORT}`);
}

let backendBootPromise: Promise<void> | null = null;
let backendBootSettled = false;

function ensureBackendStack(): Promise<void> {
  if (!backendBootPromise || (backendBootSettled && flaskProc === null)) {
    backendBootSettled = false;
    backendBootPromise = (async () => {
      await ensureMongoRunning();
      await ensureFlaskRunning();
    })()
      .then(() => {
        backendBootSettled = true;
      })
      .catch((err) => {
        backendBootSettled = true;
        backendBootPromise = null;
        throw err;
      });
  }
  return backendBootPromise;
}

async function ensureBackendReadyForRequest(): Promise<void> {
  if (await isFlaskHealthy()) {
    return;
  }
  await ensureBackendStack();
}

function proxyApiHttp(req: Request, res: Response): void {
  const proxyReq = http.request(
    {
      hostname: FLASK_HOST,
      port: FLASK_PORT,
      path: req.originalUrl,
      method: req.method,
      headers: {
        ...req.headers,
        host: `${FLASK_HOST}:${FLASK_PORT}`,
      },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );

  proxyReq.on('error', (err) => {
    console.error(`[proxy] ${req.method} ${req.originalUrl} -> ${err.message}`);
    if (!res.headersSent) {
      res.status(503).json({
        success: false,
        message: 'Backend API service is temporarily unavailable. Retrying startup...',
      });
    } else {
      res.end();
    }
  });

  req.pipe(proxyReq);
}

function proxyApiWebSocket(
  req: http.IncomingMessage,
  socket: net.Socket,
  head: Buffer,
): void {
  const upstream = net.connect(FLASK_PORT, FLASK_HOST, () => {
    const headerLines: string[] = [
      `${req.method || 'GET'} ${req.url || '/'} HTTP/${req.httpVersion || '1.1'}`,
    ];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const name = req.rawHeaders[i];
      const value = req.rawHeaders[i + 1];
      if (name.toLowerCase() === 'host') {
        headerLines.push(`Host: ${FLASK_HOST}:${FLASK_PORT}`);
      } else {
        headerLines.push(`${name}: ${value}`);
      }
    }
    headerLines.push('', '');
    upstream.write(headerLines.join('\r\n'));
    if (head.length > 0) {
      upstream.write(head);
    }
    socket.pipe(upstream);
    upstream.pipe(socket);
  });

  upstream.on('error', () => {
    socket.destroy();
  });
  socket.on('error', () => {
    upstream.destroy();
  });
}

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] Received ${signal}, shutting down services...`);

  if (flaskProc) {
    flaskProc.kill('SIGTERM');
  }
  if (mongodProc) {
    mongodProc.kill('SIGTERM');
  }
  await sleep(600);
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

async function startServer(): Promise<void> {
  const app = express();
  const httpServer = http.createServer(app);

  // Start backend stack immediately in background so port 3000 binds fast,
  // while API requests await readiness before proxying.
  void ensureBackendStack().catch((err) => {
    console.error('[server] Initial backend boot error:', err);
  });

  app.use('/api', async (req, res) => {
    try {
      await ensureBackendReadyForRequest();
      proxyApiHttp(req, res);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Backend startup failed';
      res.status(503).json({ success: false, message });
    }
  });

  httpServer.on('upgrade', (req, socket, head) => {
    if (req.url && req.url.startsWith('/api')) {
      void ensureBackendReadyForRequest()
        .then(() => {
          proxyApiWebSocket(req, socket as net.Socket, head);
        })
        .catch(() => {
          socket.destroy();
        });
    }
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer, path: '/__vite_hmr' },
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[server] CognifyPath full-stack server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
