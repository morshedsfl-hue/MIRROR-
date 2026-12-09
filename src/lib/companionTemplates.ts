export const ADB_BRIDGE_SCRIPT = `#!/usr/bin/env node
/**
 * MirrorDesk ADB Bridge (Zero External Dependencies)
 * Supports:
 *   1. Local / Wi-Fi Direct Mode:
 *      node pc-adb-bridge.mjs
 *   2. Remote Internet Relay Mode (Control Android from ANYWHERE over the Internet):
 *      node pc-adb-bridge.mjs --relay wss://<YOUR_APP_HOST>/ws --code <6_CHAR_CODE>
 *
 * Features:
 *   - Live Android screen mirroring (adb exec-out screencap -p)
 *   - Mouse tap, swipe, scroll & PC keyboard typing (adb shell input)
 *   - List, Open & Force-Close Android apps (pm list / monkey / am force-stop)
 *   - Push files from PC directly to /sdcard/Download/ on Android (adb push)
 */

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const HOST = '127.0.0.1';
const PORT = 8765;
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const PACKAGE_REGEX = /^[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z0-9_]+)+$/;
const ROOM_CODE_REGEX = /^[A-Z0-9]{6}$/;

const KEYEVENT_MAP = {
  back: 'KEYCODE_BACK',
  home: 'KEYCODE_HOME',
  recents: 'KEYCODE_APP_SWITCH',
  power: 'KEYCODE_POWER',
  volume_up: 'KEYCODE_VOLUME_UP',
  volume_down: 'KEYCODE_VOLUME_DOWN',
  enter: 'KEYCODE_ENTER',
  backspace: 'KEYCODE_DEL',
  dpad_up: 'KEYCODE_DPAD_UP',
  dpad_down: 'KEYCODE_DPAD_DOWN',
  dpad_left: 'KEYCODE_DPAD_LEFT',
  dpad_right: 'KEYCODE_DPAD_RIGHT',
};

let screenWidth = 1080;
let screenHeight = 2400;
let deviceModel = 'Android Device';

function parseArgs(argv) {
  const opts = { relay: null, code: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--relay' && argv[i + 1]) opts.relay = argv[++i];
    if (argv[i] === '--code' && argv[i + 1]) opts.code = argv[++i].toUpperCase();
  }
  return opts;
}

async function runAdb(args, binary = false) {
  const { stdout } = await execFileAsync('adb', args, {
    encoding: binary ? 'buffer' : 'utf8',
    maxBuffer: 25 * 1024 * 1024,
  });
  return stdout;
}

async function detectDevice() {
  const output = await runAdb(['devices']);
  const lines = String(output)
    .split(/\\r?\\n/)
    .slice(1)
    .map((l) => l.trim())
    .filter((l) => l.endsWith('\\tdevice') || l.includes(' device'));

  if (lines.length === 0) {
    throw new Error('No authorized ADB device found. Connect USB or Wi-Fi ADB and allow USB Debugging.');
  }

  try {
    const model = String(await runAdb(['shell', 'getprop', 'ro.product.model'])).trim();
    if (model) deviceModel = model;
  } catch {
    deviceModel = 'Android Device';
  }

  try {
    const wm = String(await runAdb(['shell', 'wm', 'size']));
    const match = wm.match(/(\\d+)x(\\d+)/);
    if (match) {
      screenWidth = parseInt(match[1], 10);
      screenHeight = parseInt(match[2], 10);
    }
  } catch {
    // Keep defaults
  }

  return { model: deviceModel, width: screenWidth, height: screenHeight };
}

async function listInstalledApps() {
  const out = String(await runAdb(['shell', 'pm', 'list', 'packages', '-3']));
  const pkgs = out
    .split(/\\r?\\n/)
    .map((line) => line.replace(/^package:/, '').trim())
    .filter((pkg) => PACKAGE_REGEX.test(pkg))
    .slice(0, 60);

  return pkgs.map((pkg) => {
    const segments = pkg.split('.');
    const rawName = segments[segments.length - 1] || pkg;
    const niceName = rawName.charAt(0).toUpperCase() + rawName.slice(1);
    return { packageName: pkg, name: niceName, running: false };
  });
}

async function handleAppAction(payload, sendFn, roomCode) {
  if (!payload || typeof payload !== 'object') return;
  if (payload.action === 'list') {
    const apps = await listInstalledApps();
    sendFn({ type: 'app-list', roomCode, apps });
    return;
  }
  const pkg = String(payload.packageName || '');
  if (!PACKAGE_REGEX.test(pkg)) return;

  if (payload.action === 'open') {
    await runAdb(['shell', 'monkey', '-p', pkg, '-c', 'android.intent.category.LAUNCHER', '1']);
  } else if (payload.action === 'close') {
    await runAdb(['shell', 'am', 'force-stop', pkg]);
  }
}

async function handleIncomingFile(file) {
  if (!file || typeof file.name !== 'string' || typeof file.dataBase64 !== 'string') return;
  if (file.size > 10 * 1024 * 1024) return;
  const safeName = path.basename(file.name).replace(/[^A-Za-z0-9._ -]/g, '_').slice(0, 120) || 'file.bin';
  if (safeName.includes('..')) return;

  const tmpPath = path.join(os.tmpdir(), \`mirrordesk-\${crypto.randomBytes(8).toString('hex')}-\${safeName}\`);
  try {
    const buf = Buffer.from(file.dataBase64, 'base64');
    await fs.writeFile(tmpPath, buf);
    await runAdb(['push', tmpPath, \`/sdcard/Download/\${safeName}\`]);
    console.log(\`[File Transfer] Saved to Android /sdcard/Download/\${safeName}\`);
  } finally {
    await fs.unlink(tmpPath).catch(() => {});
  }
}

function clampCoord(norm, max) {
  const n = Number(norm);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(max, Math.round(n * max)));
}

async function handleControlEvent(event) {
  if (!event || typeof event !== 'object') return;

  if (event.kind === 'tap') {
    const x = clampCoord(event.x, screenWidth);
    const y = clampCoord(event.y, screenHeight);
    await runAdb(['shell', 'input', 'tap', String(x), String(y)]);
  } else if (event.kind === 'swipe') {
    const x1 = clampCoord(event.x, screenWidth);
    const y1 = clampCoord(event.y, screenHeight);
    const x2 = clampCoord(event.x2, screenWidth);
    const y2 = clampCoord(event.y2, screenHeight);
    const duration = Math.max(80, Math.min(1500, Math.round(Number(event.durationMs) || 260)));
    await runAdb(['shell', 'input', 'swipe', String(x1), String(y1), String(x2), String(y2), String(duration)]);
  } else if (event.kind === 'scroll') {
    const cx = Math.round(screenWidth * 0.5);
    const cy = Math.round(screenHeight * 0.5);
    const dir = Number(event.deltaY) > 0 ? -1 : 1;
    const targetY = Math.max(100, Math.min(screenHeight - 100, cy + dir * 420));
    await runAdb(['shell', 'input', 'swipe', String(cx), String(cy), String(cx), String(targetY), '180']);
  } else if (event.kind === 'text' && typeof event.text === 'string') {
    const safeAscii = event.text.replace(/[^A-Za-z0-9 .,_@+\\-?!:]/g, '');
    if (safeAscii.length > 0) {
      const escaped = safeAscii.replace(/ /g, '%s');
      await runAdb(['shell', 'input', 'text', escaped]);
    }
  } else if (event.kind === 'hardware' && event.action && KEYEVENT_MAP[event.action]) {
    await runAdb(['shell', 'input', 'keyevent', KEYEVENT_MAP[event.action]]);
  }
}

// ============================================================================
// Mode A: Remote Internet Relay Mode (Uses built-in WebSocket in Node.js 22+)
// ============================================================================
async function startRelayMode(relayUrl, roomCode) {
  if (!ROOM_CODE_REGEX.test(roomCode)) {
    console.error('Error: --code must be a valid 6-character pairing code from MirrorDesk.');
    process.exit(1);
  }
  if (typeof globalThis.WebSocket !== 'function') {
    console.error('Error: Internet Relay Mode requires Node.js 22+ (built-in WebSocket).');
    process.exit(1);
  }

  const info = await detectDevice();
  console.log(\`[MirrorDesk Internet Relay] Device: \${info.model} (\${info.width}x\${info.height})\`);
  console.log(\`[MirrorDesk Internet Relay] Connecting to \${relayUrl} (Room: \${roomCode})...\`);

  const ws = new globalThis.WebSocket(relayUrl);
  let closed = false;

  const sendObj = (obj) => {
    if (ws.readyState === globalThis.WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  };

  ws.addEventListener('open', async () => {
    console.log('[MirrorDesk Internet Relay] Connected! Your phone is now controllable over the Internet.');
    sendObj({
      type: 'join',
      roomCode,
      role: 'mobile',
      deviceInfo: {
        model: info.model,
        platform: 'Android (Internet ADB Relay)',
        width: info.width,
        height: info.height,
        source: 'adb',
        networkMode: 'internet-relay',
      },
    });

    try {
      const apps = await listInstalledApps();
      sendObj({ type: 'app-list', roomCode, apps });
    } catch {
      // Ignore if pm list fails
    }

    const loop = async () => {
      while (!closed && ws.readyState === globalThis.WebSocket.OPEN) {
        try {
          const pngBuffer = await runAdb(['exec-out', 'screencap', '-p'], true);
          if (pngBuffer && pngBuffer.length > 100 && !closed) {
            sendObj({
              type: 'frame',
              roomCode,
              imageDataUrl: 'data:image/png;base64,' + pngBuffer.toString('base64'),
              width: screenWidth,
              height: screenHeight,
            });
          }
        } catch {
          await new Promise((r) => setTimeout(r, 1200));
        }
        await new Promise((r) => setTimeout(r, 150));
      }
    };
    loop();
  });

  ws.addEventListener('message', (ev) => {
    try {
      const parsed = JSON.parse(String(ev.data));
      if (parsed.type === 'control') {
        handleControlEvent(parsed.event).catch((e) => console.error('Control error:', e.message));
      } else if (parsed.type === 'app-action') {
        handleAppAction(parsed.payload, sendObj, roomCode).catch((e) => console.error('App error:', e.message));
      } else if (parsed.type === 'file-transfer') {
        handleIncomingFile(parsed.file).catch((e) => console.error('File error:', e.message));
      }
    } catch {
      // Ignore malformed JSON
    }
  });

  ws.addEventListener('close', () => {
    closed = true;
    console.log('[MirrorDesk Internet Relay] Disconnected.');
    process.exit(0);
  });

  ws.addEventListener('error', () => {
    console.error('[MirrorDesk Internet Relay] Connection error.');
  });
}

// ============================================================================
// Mode B: Local / Wi-Fi Direct WebSocket Server (127.0.0.1:8765)
// ============================================================================
function encodeWsFrame(payloadBuffer, opcode = 0x1) {
  const len = payloadBuffer.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuffer]);
}

function sendJson(socket, obj) {
  if (socket.destroyed) return;
  const buf = Buffer.from(JSON.stringify(obj), 'utf8');
  socket.write(encodeWsFrame(buf, 0x1));
}

function decodeWsFrames(buffer) {
  const messages = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const opcode = buffer[offset] & 0x0f;
    const masked = (buffer[offset + 1] & 0x80) !== 0;
    let payloadLen = buffer[offset + 1] & 0x7f;
    let cursor = offset + 2;

    if (payloadLen === 126) {
      if (cursor + 2 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(cursor);
      cursor += 2;
    } else if (payloadLen === 127) {
      if (cursor + 8 > buffer.length) break;
      payloadLen = Number(buffer.readBigUInt64BE(cursor));
      cursor += 8;
    }

    const maskLen = masked ? 4 : 0;
    if (cursor + maskLen + payloadLen > buffer.length) break;

    let maskKey = null;
    if (masked) {
      maskKey = buffer.subarray(cursor, cursor + 4);
      cursor += 4;
    }

    const payload = Buffer.from(buffer.subarray(cursor, cursor + payloadLen));
    if (masked && maskKey) {
      for (let i = 0; i < payload.length; i++) {
        payload[i] ^= maskKey[i % 4];
      }
    }

    messages.push({ opcode, payload });
    offset = cursor + payloadLen;
  }

  return { messages, remaining: buffer.subarray(offset) };
}

function startLocalServer() {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'MirrorDesk ADB Bridge running', host: HOST, port: PORT }));
  });

  server.on('upgrade', async (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }

    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\\r\\n' +
        'Upgrade: websocket\\r\\n' +
        'Connection: Upgrade\\r\\n' +
        \`Sec-WebSocket-Accept: \${accept}\\r\\n\\r\\n\`
    );

    let closed = false;
    let rxBuffer = Buffer.alloc(0);

    try {
      const info = await detectDevice();
      sendJson(socket, {
        type: 'device-info',
        deviceInfo: {
          model: info.model,
          platform: 'Android (Local/Wi-Fi ADB)',
          width: info.width,
          height: info.height,
          source: 'adb',
          networkMode: 'wifi-local',
        },
      });

      const apps = await listInstalledApps();
      sendJson(socket, { type: 'app-list', roomCode: 'LOCAL0', apps });
    } catch (err) {
      sendJson(socket, { type: 'error', message: err instanceof Error ? err.message : String(err) });
    }

    const streamLoop = async () => {
      while (!closed && !socket.destroyed) {
        try {
          const pngBuffer = await runAdb(['exec-out', 'screencap', '-p'], true);
          if (pngBuffer && pngBuffer.length > 100 && !closed) {
            sendJson(socket, {
              type: 'frame',
              imageDataUrl: 'data:image/png;base64,' + pngBuffer.toString('base64'),
              width: screenWidth,
              height: screenHeight,
            });
          }
        } catch {
          sendJson(socket, { type: 'error', message: 'ADB frame capture failed. Check USB/Wi-Fi ADB.' });
          await new Promise((r) => setTimeout(r, 1500));
        }
        await new Promise((r) => setTimeout(r, 120));
      }
    };
    streamLoop();

    socket.on('data', (chunk) => {
      rxBuffer = Buffer.concat([rxBuffer, chunk]);
      const { messages, remaining } = decodeWsFrames(rxBuffer);
      rxBuffer = remaining;

      for (const msg of messages) {
        if (msg.opcode === 0x8) {
          closed = true;
          socket.end();
          return;
        }
        if (msg.opcode === 0x1) {
          try {
            const parsed = JSON.parse(msg.payload.toString('utf8'));
            if (parsed.type === 'control') {
              handleControlEvent(parsed.event).catch((err) => console.error('Control error:', err.message));
            } else if (parsed.type === 'app-action') {
              handleAppAction(parsed.payload, (o) => sendJson(socket, o), 'LOCAL0').catch((err) =>
                console.error('App error:', err.message)
              );
            } else if (parsed.type === 'file-transfer') {
              handleIncomingFile(parsed.file).catch((err) => console.error('File error:', err.message));
            }
          } catch {
            // Ignore malformed JSON
          }
        }
      }
    });

    socket.on('close', () => {
      closed = true;
    });
    socket.on('error', () => {
      closed = true;
    });
  });

  server.listen(PORT, HOST, () => {
    console.log(\`[MirrorDesk ADB Bridge] Local/Wi-Fi Server listening on ws://\${HOST}:\${PORT}\`);
    console.log('Tip: Add "--relay wss://<YOUR_HOST>/ws --code <CODE>" to control your phone over the Internet.');
  });
}

const args = parseArgs(process.argv.slice(2));
if (args.relay && args.code) {
  startRelayMode(args.relay, args.code).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
} else {
  startLocalServer();
}
`;

export const ANDROID_KOTLIN_STARTER = `// ============================================================================
// MirrorDesk Android Companion Starter (Kotlin)
// 1. ScreenCaptureService.kt   -> Captures full phone screen via MediaProjection
// 2. RemoteInputService.kt     -> Injects real mouse taps/swipes via AccessibilityService
// ============================================================================

package com.mirrordesk.companion

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.os.Build
import android.view.accessibility.AccessibilityEvent
import org.json.JSONObject

class RemoteInputService : AccessibilityService() {

    companion object {
        @Volatile
        var instance: RemoteInputService? = null
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onDestroy() {
        instance = null
        super.onDestroy()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) = Unit
    override fun onInterrupt() = Unit

    fun handleControlJson(rawJson: String) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return

        val metrics = resources.displayMetrics
        val width = metrics.widthPixels.toFloat()
        val height = metrics.heightPixels.toFloat()
        val json = JSONObject(rawJson)

        when (json.optString("kind")) {
            "tap" -> {
                val x = (json.optDouble("x", 0.5).toFloat().coerceIn(0f, 1f)) * width
                val y = (json.optDouble("y", 0.5).toFloat().coerceIn(0f, 1f)) * height
                val path = Path().apply { moveTo(x, y) }
                val stroke = GestureDescription.StrokeDescription(path, 0L, 45L)
                dispatchGesture(GestureDescription.Builder().addStroke(stroke).build(), null, null)
            }

            "swipe" -> {
                val x1 = (json.optDouble("x", 0.5).toFloat().coerceIn(0f, 1f)) * width
                val y1 = (json.optDouble("y", 0.5).toFloat().coerceIn(0f, 1f)) * height
                val x2 = (json.optDouble("x2", 0.5).toFloat().coerceIn(0f, 1f)) * width
                val y2 = (json.optDouble("y2", 0.5).toFloat().coerceIn(0f, 1f)) * height
                val duration = json.optLong("durationMs", 250L).coerceIn(80L, 1200L)
                val path = Path().apply {
                    moveTo(x1, y1)
                    lineTo(x2, y2)
                }
                val stroke = GestureDescription.StrokeDescription(path, 0L, duration)
                dispatchGesture(GestureDescription.Builder().addStroke(stroke).build(), null, null)
            }

            "hardware" -> {
                when (json.optString("action")) {
                    "back" -> performGlobalAction(GLOBAL_ACTION_BACK)
                    "home" -> performGlobalAction(GLOBAL_ACTION_HOME)
                    "recents" -> performGlobalAction(GLOBAL_ACTION_RECENTS)
                    "power" -> performGlobalAction(GLOBAL_ACTION_POWER_DIALOG)
                }
            }
        }
    }
}
`;
