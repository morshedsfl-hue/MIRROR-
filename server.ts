import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { ADB_BRIDGE_SCRIPT, ANDROID_KOTLIN_STARTER } from './src/lib/companionTemplates.ts';
import { generateAndroidProjectFiles } from './src/lib/androidProjectFiles.ts';
import { createZipBuffer } from './src/lib/zipBuilder.ts';
import type { DeviceInfo, PeerRole, SignalingPayload } from './src/types/mirror.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Unambiguous uppercase alphanumeric characters for 6-character pairing codes
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_REGEX = /^[A-Z0-9]{6}$/;

interface SessionRoom {
  code: string;
  pc: WebSocket | null;
  mobile: WebSocket | null;
  deviceInfo?: DeviceInfo;
  lastActivity: number;
}

const rooms = new Map<string, SessionRoom>();

interface TrackedSocket extends WebSocket {
  roomCode?: string;
  role?: PeerRole;
  isAlive?: boolean;
}

function generateRoomCode(): string {
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

function sendSafe(ws: WebSocket | null | undefined, payload: SignalingPayload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoomStatus(room: SessionRoom) {
  const statusMsg: SignalingPayload = {
    type: 'room-status',
    roomCode: room.code,
    pcConnected: Boolean(room.pc && room.pc.readyState === WebSocket.OPEN),
    mobileConnected: Boolean(room.mobile && room.mobile.readyState === WebSocket.OPEN),
    deviceInfo: room.deviceInfo,
  };
  sendSafe(room.pc, statusMsg);
  sendSafe(room.mobile, statusMsg);
}

function removeSocketFromRoom(ws: TrackedSocket) {
  if (!ws.roomCode || !ws.role) return;
  const room = rooms.get(ws.roomCode);
  if (!room) return;

  if (ws.role === 'pc' && room.pc === ws) {
    room.pc = null;
    sendSafe(room.mobile, { type: 'peer-left', roomCode: room.code, role: 'pc' });
  } else if (ws.role === 'mobile' && room.mobile === ws) {
    room.mobile = null;
    room.deviceInfo = undefined;
    sendSafe(room.pc, { type: 'peer-left', roomCode: room.code, role: 'mobile' });
  }

  room.lastActivity = Date.now();
  if (!room.pc && !room.mobile) {
    rooms.delete(room.code);
  } else {
    broadcastRoomStatus(room);
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  app.get('/api/session/new', (_req, res) => {
    let code = generateRoomCode();
    let attempts = 0;
    while (rooms.has(code) && attempts < 10) {
      code = generateRoomCode();
      attempts++;
    }
    res.json({ roomCode: code });
  });

  app.get('/api/download/adb-bridge', (_req, res) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="pc-adb-bridge.mjs"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(ADB_BRIDGE_SCRIPT);
  });

  app.get('/api/download/android-kit', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="MirrorDeskAndroidStarter.kt"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(ANDROID_KOTLIN_STARTER);
  });

  app.get('/api/download/android-app-zip', (req, res) => {
    const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000');
    const forwardedProto = String(req.headers['x-forwarded-proto'] || (IS_PROD ? 'https' : 'http'));
    const defaultWsProto = forwardedProto.includes('https') ? 'wss:' : 'ws:';
    const defaultWsUrl = `${defaultWsProto}//${forwardedHost}/ws`;
    const requestedServer = typeof req.query.server === 'string' && req.query.server.trim()
      ? req.query.server.trim()
      : defaultWsUrl;

    const files = generateAndroidProjectFiles(requestedServer);
    const zipBuffer = createZipBuffer(
      files.map((f) => ({ path: f.path, content: f.content }))
    );

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="MirrorDesk-Android-Project.zip"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(zipBuffer);
  });

  const httpServer = http.createServer(app);

  // Real-time WebSocket signaling, remote control, app control & file transfer relay on /ws
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 16 * 1024 * 1024, // Supports high-res frames and up to 10MB base64 file transfers
  });

  httpServer.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (rawWs: WebSocket) => {
    const ws = rawWs as TrackedSocket;
    ws.isAlive = true;

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (rawData) => {
      let msg: SignalingPayload;
      try {
        msg = JSON.parse(rawData.toString('utf8')) as SignalingPayload;
      } catch {
        sendSafe(ws, { type: 'error', message: 'Invalid JSON payload' });
        return;
      }

      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'ping') {
        sendSafe(ws, { type: 'pong' });
        return;
      }

      if (msg.type === 'join') {
        const normalizedCode = String(msg.roomCode || '').trim().toUpperCase();
        if (!ROOM_CODE_REGEX.test(normalizedCode)) {
          sendSafe(ws, { type: 'error', message: 'Invalid 6-character pairing code.' });
          return;
        }
        if (msg.role !== 'pc' && msg.role !== 'mobile') {
          sendSafe(ws, { type: 'error', message: 'Invalid peer role.' });
          return;
        }

        // Clean up any previous room membership
        removeSocketFromRoom(ws);

        let room = rooms.get(normalizedCode);
        if (!room) {
          room = {
            code: normalizedCode,
            pc: null,
            mobile: null,
            lastActivity: Date.now(),
          };
          rooms.set(normalizedCode, room);
        }

        // Enforce 1 PC + 1 Mobile per room (replace stale closed socket, reject duplicate active peer)
        const existingSlot = msg.role === 'pc' ? room.pc : room.mobile;
        if (existingSlot && existingSlot !== ws && existingSlot.readyState === WebSocket.OPEN) {
          sendSafe(ws, {
            type: 'error',
            message:
              msg.role === 'mobile'
                ? 'A phone is already paired to this room code.'
                : 'A PC viewer is already active on this room code.',
          });
          return;
        }

        ws.roomCode = normalizedCode;
        ws.role = msg.role;

        if (msg.role === 'pc') {
          room.pc = ws;
        } else {
          room.mobile = ws;
          if (msg.deviceInfo) {
            room.deviceInfo = msg.deviceInfo;
          }
        }
        room.lastActivity = Date.now();
        broadcastRoomStatus(room);
        return;
      }

      // All other messages require an active room membership
      if (!ws.roomCode || !ws.role) {
        sendSafe(ws, { type: 'error', message: 'Join a pairing room first.' });
        return;
      }

      const room = rooms.get(ws.roomCode);
      if (!room) return;
      room.lastActivity = Date.now();

      const targetPeer = ws.role === 'pc' ? room.mobile : room.pc;

      if (msg.type === 'device-info' && ws.role === 'mobile') {
        room.deviceInfo = msg.deviceInfo;
        sendSafe(room.pc, msg);
        return;
      }

      if (msg.type === 'file-transfer') {
        if (
          !msg.file ||
          typeof msg.file.name !== 'string' ||
          typeof msg.file.dataBase64 !== 'string' ||
          msg.file.size > 10 * 1024 * 1024 ||
          msg.file.dataBase64.length > 14 * 1024 * 1024
        ) {
          sendSafe(ws, { type: 'error', message: 'File exceeds 10MB limit or is invalid.' });
          return;
        }
        // Sanitize filename to prevent path traversal
        const safeName = path.basename(msg.file.name).replace(/[^\w.\- ()]/g, '_').slice(0, 120) || 'file';
        sendSafe(targetPeer, {
          ...msg,
          file: {
            ...msg.file,
            name: safeName,
            from: ws.role,
          },
        });
        return;
      }

      if (
        msg.type === 'signal' ||
        msg.type === 'control' ||
        msg.type === 'clipboard' ||
        msg.type === 'frame' ||
        msg.type === 'app-list' ||
        msg.type === 'app-action'
      ) {
        sendSafe(targetPeer, msg);
      }
    });

    ws.on('close', () => {
      removeSocketFromRoom(ws);
    });

    ws.on('error', () => {
      removeSocketFromRoom(ws);
    });
  });

  // Periodic heartbeat & stale room cleanup
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const client of wss.clients) {
      const tracked = client as TrackedSocket;
      if (tracked.isAlive === false) {
        tracked.terminate();
        continue;
      }
      tracked.isAlive = false;
      tracked.ping();
    }
    for (const [code, room] of rooms.entries()) {
      if (now - room.lastActivity > 30 * 60 * 1000 && !room.pc && !room.mobile) {
        rooms.delete(code);
      }
    }
  }, 30000);

  httpServer.on('close', () => clearInterval(cleanupTimer));

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`MirrorDesk server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MirrorDesk server:', err);
  process.exit(1);
});
