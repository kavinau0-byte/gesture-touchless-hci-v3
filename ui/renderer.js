'use strict';

const RECONNECT_DELAY_MS = 2000;
const ACTION_FLASH_MS = 600;

const pillEl = document.getElementById('pill');
const gestureEl = document.getElementById('gesture-label');
const modeEl = document.getElementById('mode-badge');
const actionFlashEl = document.getElementById('action-flash');
const actionLabelEl = document.getElementById('action-label');

const wsUrl =
  window.ghci && typeof window.ghci.wsUrl === 'string' && window.ghci.wsUrl
    ? window.ghci.wsUrl
    : 'ws://127.0.0.1:8765';

let socket = null;
let reconnectTimer = null;
let flashTimer = null;
let lastStatusClass = 'status-red';
let lastGestureText = 'Engine offline';
let lastModeText = '';
let lastActionT; // undefined until first valid message

function prettifyLabel(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/_/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function setStatusClass(nextClass) {
  if (nextClass === lastStatusClass) return;
  pillEl.classList.remove(lastStatusClass);
  pillEl.classList.add(nextClass);
  lastStatusClass = nextClass;
}

function setGestureText(text) {
  if (text === lastGestureText) return;
  gestureEl.textContent = text;
  lastGestureText = text;
}

function setModeText(text) {
  if (text === lastModeText) return;
  lastModeText = text;
  if (!text) {
    modeEl.textContent = '';
    modeEl.classList.add('is-hidden');
  } else {
    modeEl.textContent = text;
    modeEl.classList.remove('is-hidden');
  }
}

function showOffline() {
  setStatusClass('status-red');
  setGestureText('Engine offline');
  setModeText('');
}

function triggerActionFlash(actionName) {
  const prettyAction = prettifyLabel(actionName);
  if (!prettyAction) return;

  actionLabelEl.textContent = prettyAction;
  actionFlashEl.classList.remove('is-active');
  // Force reflow so back-to-back actions restart the CSS animation cleanly.
  void actionFlashEl.offsetWidth;
  actionFlashEl.classList.add('is-active');

  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    flashTimer = null;
    actionFlashEl.classList.remove('is-active');
  }, ACTION_FLASH_MS);
}

function handleEvent(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return;

  const handSeen = msg.hand === true;
  setStatusClass(handSeen ? 'status-green' : 'status-amber');

  const modePretty =
    typeof msg.mode === 'string' && msg.mode.trim() ? prettifyLabel(msg.mode) : '';
  setModeText(modePretty);

  if (handSeen) {
    const gesturePretty =
      typeof msg.gesture === 'string' && msg.gesture.trim()
        ? prettifyLabel(msg.gesture)
        : 'Hand ready';
    setGestureText(gesturePretty);
  } else {
    setGestureText('No hand');
  }

  const incomingActionT =
    typeof msg.action_t === 'number' && Number.isFinite(msg.action_t)
      ? msg.action_t
      : null;

  if (lastActionT === undefined) {
    // Baseline on first message so connecting mid-session does not flash a stale action.
    lastActionT = incomingActionT;
    return;
  }

  if (incomingActionT !== null && incomingActionT !== lastActionT) {
    lastActionT = incomingActionT;
    if (typeof msg.action === 'string' && msg.action.trim()) {
      triggerActionFlash(msg.action);
    }
  }
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, RECONNECT_DELAY_MS);
}

function connect() {
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return;
  }

  let ws;
  try {
    ws = new WebSocket(wsUrl);
  } catch {
    showOffline();
    scheduleReconnect();
    return;
  }

  socket = ws;

  ws.addEventListener('message', (event) => {
    let parsed;
    try {
      parsed = JSON.parse(event.data);
    } catch {
      return;
    }
    handleEvent(parsed);
  });

  ws.addEventListener('close', () => {
    if (socket === ws) {
      socket = null;
    }
    showOffline();
    scheduleReconnect();
  });

  ws.addEventListener('error', () => {
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      ws.close();
    }
  });
}

showOffline();
connect();
