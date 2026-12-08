'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, screen } = require('electron');

const DEFAULT_WS_URL = 'ws://127.0.0.1:8765';
// Pill itself is 320x72 in CSS; 8px outer margin leaves room for the soft drop shadow without clipping.
const WIN_WIDTH = 336;
const WIN_HEIGHT = 88;
const TOP_MARGIN = 12;

let pillWindow = null;
let tray = null;
let trayMenu = null;
let isQuitting = false;
let saveTimer = null;
let lastConnected = false;
let lastArmed = false;

function parseWsUrl(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--ws-url' && i + 1 < argv.length) {
      return argv[i + 1];
    }
    if (arg.startsWith('--ws-url=')) {
      return arg.slice('--ws-url='.length);
    }
  }
  if (process.env.GHCI_WS_URL && process.env.GHCI_WS_URL.trim()) {
    return process.env.GHCI_WS_URL.trim();
  }
  return DEFAULT_WS_URL;
}

function getStateFilePath() {
  return path.join(app.getPath('userData'), 'pill-position.json');
}

function isPositionVisible(x, y) {
  const displays = screen.getAllDisplays();
  for (const display of displays) {
    const wa = display.workArea;
    const overlapX = Math.min(x + WIN_WIDTH, wa.x + wa.width) - Math.max(x, wa.x);
    const overlapY = Math.min(y + WIN_HEIGHT, wa.y + wa.height) - Math.max(y, wa.y);
    if (overlapX >= 48 && overlapY >= 32) {
      return true;
    }
  }
  return false;
}

function getDefaultPosition() {
  const wa = screen.getPrimaryDisplay().workArea;
  return {
    x: Math.round(wa.x + (wa.width - WIN_WIDTH) / 2),
    y: wa.y + TOP_MARGIN,
  };
}

function loadSavedPosition() {
  try {
    const raw = fs.readFileSync(getStateFilePath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      Number.isFinite(parsed.x) &&
      Number.isFinite(parsed.y) &&
      isPositionVisible(parsed.x, parsed.y)
    ) {
      return { x: Math.round(parsed.x), y: Math.round(parsed.y) };
    }
  } catch {
    // Missing or invalid state file falls back to default top-centre.
  }
  return getDefaultPosition();
}

function savePositionNow() {
  if (!pillWindow || pillWindow.isDestroyed()) return;
  try {
    const [x, y] = pillWindow.getPosition();
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(getStateFilePath(), JSON.stringify({ x, y }), 'utf8');
  } catch {
    // Non-fatal if userData cannot be written.
  }
}

function scheduleSavePosition() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    savePositionNow();
  }, 250);
}

function togglePill() {
  if (!pillWindow || pillWindow.isDestroyed()) return;
  if (pillWindow.isVisible()) {
    pillWindow.hide();
  } else {
    pillWindow.showInactive();
  }
}

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    {
      id: 'armed',
      label: 'Armed',
      type: 'checkbox',
      checked: lastConnected ? lastArmed : false,
      enabled: lastConnected,
      click: (menuItem) => {
        const requested = menuItem.checked;
        // Revert until the engine confirms the new state over WebSocket.
        menuItem.checked = lastConnected ? lastArmed : false;
        tray.setContextMenu(trayMenu);
        if (lastConnected && pillWindow && !pillWindow.isDestroyed()) {
          pillWindow.webContents.send('ghci:set-armed', requested);
        }
      },
    },
    { type: 'separator' },
    { label: 'Show/Hide pill', click: togglePill },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
}

function updateTrayArmedState(connected, armed) {
  const nextConnected = Boolean(connected);
  const nextArmed = nextConnected && Boolean(armed);
  if (nextConnected === lastConnected && nextArmed === lastArmed) return;
  lastConnected = nextConnected;
  lastArmed = nextArmed;
  if (!tray) return;
  trayMenu = buildTrayMenu();
  tray.setContextMenu(trayMenu);
}

function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'tray.png');
  const icon = nativeImage.createFromPath(iconPath);
  tray = new Tray(icon);
  tray.setToolTip('Gesture Touchless HCI');

  trayMenu = buildTrayMenu();
  tray.setContextMenu(trayMenu);
  tray.on('click', togglePill);
}

function createPillWindow() {
  const pos = loadSavedPosition();

  pillWindow = new BrowserWindow({
    width: WIN_WIDTH,
    height: WIN_HEIGHT,
    x: pos.x,
    y: pos.y,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  pillWindow.setAlwaysOnTop(true, 'screen-saver');
  pillWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  pillWindow.loadFile(path.join(__dirname, 'renderer.html'));

  pillWindow.once('ready-to-show', () => {
    if (!pillWindow || pillWindow.isDestroyed()) return;
    pillWindow.setAlwaysOnTop(true, 'screen-saver');
    pillWindow.showInactive();
  });

  pillWindow.on('moved', scheduleSavePosition);

  pillWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      pillWindow.hide();
    }
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  const wsUrl = parseWsUrl(process.argv.slice(1));

  ipcMain.on('ghci:get-config', (event) => {
    event.returnValue = { wsUrl };
  });

  ipcMain.on('ghci:state', (_event, payload) => {
    if (!payload || typeof payload !== 'object') return;
    updateTrayArmedState(payload.connected, payload.armed);
  });

  app.on('second-instance', () => {
    if (pillWindow && !pillWindow.isDestroyed()) {
      if (!pillWindow.isVisible()) {
        pillWindow.showInactive();
      }
    }
  });

  app.whenReady().then(() => {
    createPillWindow();
    createTray();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    savePositionNow();
  });

  app.on('window-all-closed', (event) => {
    event.preventDefault();
  });
}
