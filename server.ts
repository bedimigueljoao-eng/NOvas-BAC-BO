import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = 3000;

// ============================================================================
// Pure Node PKZIP builder (for /api/edge-extension/download)
// ============================================================================
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function collectFilesRecursively(baseDir: string, prefix = ''): { relPath: string; data: Buffer }[] {
  if (!fs.existsSync(baseDir)) return [];
  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  const files: { relPath: string; data: Buffer }[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(baseDir, entry.name);
    const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...collectFilesRecursively(fullPath, relPath));
    } else if (entry.isFile()) {
      files.push({ relPath, data: fs.readFileSync(fullPath) });
    }
  }
  return files;
}

function createZipBuffer(files: { relPath: string; data: Buffer }[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const file of files) {
    const nameBuf = Buffer.from(file.relPath.replace(/\\/g, '/'), 'utf8');
    const uncompressed = file.data;
    const compressed = zlib.deflateRawSync(uncompressed);
    const useDeflate = compressed.length < uncompressed.length;
    const payload = useDeflate ? compressed : uncompressed;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(uncompressed);

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralSize = centralParts.reduce((acc, b) => acc + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

// ============================================================================
// Edge Bridge In-Memory State
// ============================================================================
const BRIDGE_TOKEN =
  process.env.EDGE_BRIDGE_TOKEN?.trim() ||
  crypto.createHash('sha256').update(`roletavision-bridge-${process.cwd()}`).digest('hex').slice(0, 24);

interface IngestEvent {
  clientEventId: string;
  type: string;
  [key: string]: unknown;
}

let latestAppSnapshot: Record<string, unknown> | null = null;
let lastAppStateAt = 0;
let lastExtensionHeartbeatAt = 0;
let pendingEvents: IngestEvent[] = [];
const seenEventIds: string[] = [];
const seenEventSet = new Set<string>();
const sseClients = new Set<Response>();

function isAppActive(): boolean {
  return lastAppStateAt > 0 && Date.now() - lastAppStateAt < 30_000;
}

function isExtensionActive(): boolean {
  return lastExtensionHeartbeatAt > 0 && Date.now() - lastExtensionHeartbeatAt < 12_000;
}

function broadcastSse(payload: unknown): void {
  const line = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(line);
    } catch {
      sseClients.delete(res);
    }
  }
}

function extractBridgeToken(req: Request): string {
  const headerToken = req.header('X-Bridge-Token');
  if (headerToken) return headerToken.trim();
  const auth = req.header('Authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
  return queryToken.trim();
}

function requireBridgeToken(req: Request, res: Response, next: NextFunction): void {
  const token = extractBridgeToken(req);
  if (!token || token !== BRIDGE_TOKEN) {
    res.status(401).json({ ok: false, error: 'Token da ponte inválido ou ausente.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // Permissive CORS for Edge Extension Bridge & Download endpoints
  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Bridge-Token');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, appActive: isAppActive(), extensionActive: isExtensionActive() });
  });

  app.get('/api/edge-bridge/token', (_req, res) => {
    res.json({ ok: true, bridgeToken: BRIDGE_TOKEN });
  });

  app.post('/api/edge-bridge/app-state', requireBridgeToken, (req, res) => {
    if (req.body && typeof req.body === 'object') {
      latestAppSnapshot = req.body as Record<string, unknown>;
      lastAppStateAt = Date.now();
    }
    res.json({ ok: true });
  });

  app.post('/api/edge-bridge/heartbeat', requireBridgeToken, (_req, res) => {
    lastExtensionHeartbeatAt = Date.now();
    res.json({
      ok: true,
      appActive: isAppActive(),
      extensionActive: true,
      snapshot: latestAppSnapshot,
    });
  });

  app.get('/api/edge-bridge/state', requireBridgeToken, (_req, res) => {
    res.json({
      ok: true,
      appActive: isAppActive(),
      extensionActive: isExtensionActive(),
      snapshot: latestAppSnapshot,
      lastAppStateAt,
      lastExtensionHeartbeatAt,
    });
  });

  app.post('/api/edge-bridge/ingest', requireBridgeToken, (req, res) => {
    lastExtensionHeartbeatAt = Date.now();
    const ev = req.body as IngestEvent | undefined;
    if (!ev || typeof ev.clientEventId !== 'string' || !ev.clientEventId.trim()) {
      res.status(400).json({ ok: false, error: 'Evento inválido (clientEventId obrigatório).' });
      return;
    }

    if (seenEventSet.has(ev.clientEventId)) {
      res.json({
        ok: true,
        duplicate: true,
        appActive: isAppActive(),
        snapshot: latestAppSnapshot,
      });
      return;
    }

    seenEventSet.add(ev.clientEventId);
    seenEventIds.push(ev.clientEventId);
    if (seenEventIds.length > 500) {
      const oldest = seenEventIds.shift();
      if (oldest) seenEventSet.delete(oldest);
    }

    pendingEvents.push(ev);
    if (pendingEvents.length > 200) {
      pendingEvents = pendingEvents.slice(-200);
    }

    broadcastSse({ type: 'ingest', event: ev });

    res.json({
      ok: true,
      duplicate: false,
      appActive: isAppActive(),
      snapshot: latestAppSnapshot,
    });
  });

  app.get('/api/edge-bridge/pending', requireBridgeToken, (_req, res) => {
    res.json({ ok: true, events: pendingEvents });
  });

  app.post('/api/edge-bridge/ack', requireBridgeToken, (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? (req.body.ids as string[]) : [];
    if (ids.length > 0) {
      const ackSet = new Set(ids);
      pendingEvents = pendingEvents.filter((ev) => !ackSet.has(ev.clientEventId));
    }
    res.json({ ok: true });
  });

  app.get('/api/edge-bridge/stream', requireBridgeToken, (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sseClients.add(res);
    res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);

    const pingId = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(pingId);
        sseClients.delete(res);
      }
    }, 15_000);

    req.on('close', () => {
      clearInterval(pingId);
      sseClients.delete(res);
    });
  });

  app.get('/api/edge-extension/download', (_req, res) => {
    const extDir = path.resolve(__dirname, 'edge-extension');
    const files = collectFilesRecursively(extDir);
    if (files.length === 0) {
      res.status(404).json({ ok: false, error: 'Pasta edge-extension não encontrada.' });
      return;
    }
    const zipBuffer = createZipBuffer(files);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="RoletaVision-Edge-Extension.zip"');
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.send(zipBuffer);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RoletaVision Studio server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
