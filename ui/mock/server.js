'use strict';

const { WebSocketServer } = require('ws');

const HOST = '127.0.0.1';
const DEFAULT_PORT = 8765;
const TICK_HZ = 30;
const TICK_MS = Math.round(1000 / TICK_HZ);

const MODES = ['media', 'slides', 'kiosk'];
const GESTURES = ['open_palm', 'fist', 'thumb_up', 'peace', 'point'];
const ACTIONS = ['play_pause', 'next_track', 'volume_up', 'next_slide', 'scroll_down'];

function parsePort(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--port' && i + 1 < argv.length) {
      const parsed = Number.parseInt(argv[i + 1], 10);
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
        return parsed;
      }
      throw new Error(`Invalid --port value: ${argv[i + 1]}`);
    }
    if (arg.startsWith('--port=')) {
      const raw = arg.slice('--port='.length);
      const parsed = Number.parseInt(raw, 10);
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
        return parsed;
      }
      throw new Error(`Invalid --port value: ${raw}`);
    }
  }
  return DEFAULT_PORT;
}

const port = parsePort(process.argv.slice(2));
const wss = new WebSocketServer({ host: HOST, port });

const startMs = Date.now();
let lastActionIndex = -1;
let lastAction = null;
let lastActionT = null;

function buildEvent(nowMs) {
  const elapsed = (nowMs - startMs) / 1000;
  const t = Number(elapsed.toFixed(3));

  const mode = MODES[Math.floor(elapsed / 20) % MODES.length];

  // Drop hand for 2 s every 10 s so the UI's "no hand" state is exercised regularly.
  const hand = (elapsed % 10) < 8;
  const gesture = hand ? GESTURES[Math.floor(elapsed / 2) % GESTURES.length] : null;

  // Fire an action every 6 s starting at t >= 6 s.
  const actionBucket = Math.floor(elapsed / 6);
  if (actionBucket > 0 && actionBucket - 1 > lastActionIndex) {
    lastActionIndex = actionBucket - 1;
    lastAction = ACTIONS[lastActionIndex % ACTIONS.length];
    lastActionT = t;
  }

  const fps = Number((29.5 + Math.random() * 1.0).toFixed(1));
  const cursor = hand
    ? [
        Number((0.5 + 0.25 * Math.sin(elapsed * 1.4)).toFixed(3)),
        Number((0.5 + 0.2 * Math.cos(elapsed * 1.1)).toFixed(3)),
      ]
    : null;

  return {
    v: 1,
    t,
    mode,
    armed: true,
    hand,
    gesture,
    hold: null,
    pinch: hand && gesture === 'point' ? 0.85 : null,
    cursor,
    fps,
    action: lastAction,
    action_t: lastActionT,
  };
}

wss.on('listening', () => {
  console.log(`Mock GHCI WebSocket server listening on ws://${HOST}:${port} (${TICK_HZ} Hz)`);
});

wss.on('connection', (ws) => {
  console.log('Client connected');
  ws.on('close', () => {
    console.log('Client disconnected');
  });
});

const timer = setInterval(() => {
  if (wss.clients.size === 0) return;
  const payload = JSON.stringify(buildEvent(Date.now()));
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(payload);
    }
  }
}, TICK_MS);

function shutdown() {
  clearInterval(timer);
  wss.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
