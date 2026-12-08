'use strict';

const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, screen } = require('electron');
const {
  DEFAULT_SETTINGS,
  sanitizeSettingsFromDisk,
  validateAndMergeSettings,
  validateForSpawn,
  buildEngineArgs,
} = require('./lib/settings');

const DEFAULT_WS_URL = 'ws://127.0.0.1:8765';
// Pill itself is 320x72 in CSS; 8px outer margin leaves room for the soft drop shadow without clipping.
const WIN_WIDTH = 336;
const WIN_HEIGHT = 88;
const TOP_MARGIN = 12;
// Set true on Windows 11 to test DWM acrylic behind the dashboard; false keeps the deterministic dark gradient backdrop.
const USE_DASHBOARD_ACRYLIC = false;

const MAX_LOG_LINES = 100;

let pillWindow = null;
let dashboardWindow = null;
let tray = null;
let trayMenu = null;
let isQuitting = false;
let saveTimer = null;
let lastConnected = false;
let lastArmed = false;

let currentSettings = { ...DEFAULT_SETTINGS };
let engineChild = null;
let engineStopRequested = false;
let engineStatus = { state: 'stopped', pid: null, exitCode: null, restartNeeded: false };
let engineLogs = [];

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

function getSettingsFilePath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettingsFromDisk() {
  try {
    const raw = fs.readFileSync(getSettingsFilePath(), 'utf8');
    const parsed = JSON.parse(raw);
    currentSettings = sanitizeSettingsFromDisk(parsed);
  } catch {
    currentSettings = { ...DEFAULT_SETTINGS };
  }
}

function saveSettingsToDisk(nextSettings) {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(getSettingsFilePath(), JSON.stringify(nextSettings, null, 2), 'utf8');
  } catch {
    // Non-fatal if userData cannot be written.
  }
}

function pushEngineStatus() {
  if (dashboardWindow && !dashboardWindow.isDestroyed()) {
    dashboardWindow.webContents.send('engine:status', { ...engineStatus });
  }
}

function appendEngineLogs(rawChunk) {
  const text = String(rawChunk).replace(/\r\n/g, '\n');
  const rawLines = text.split('\n');
  const added = [];
  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i];
    if (i === rawLines.length - 1 && line === '') continue;
    added.push(line);
  }
  if (added.length === 0) return;
  engineLogs.push(...added);
  if (engineLogs.length > MAX_LOG_LINES) {
    engineLogs = engineLogs.slice(engineLogs.length - MAX_LOG_LINES);
  }
  if (dashboardWindow && !dashboardWindow.isDestroyed()) {
    dashboardWindow.webContents.send('engine:log', { lines: added });
  }
}

function killEngineSync() {
  if (!engineChild || !engineChild.pid) return;
  engineStopRequested = true;
  const pid = engineChild.pid;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true });
    } else {
      engineChild.kill('SIGTERM');
    }
  } catch {
    // Ignore if already exited.
  }
}

function stopEngine() {
  if (!engineChild || !engineChild.pid) {
    return { ok: true };
  }
  engineStopRequested = true;
  const pid = engineChild.pid;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true });
    } else {
      engineChild.kill('SIGTERM');
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Failed to stop engine.' };
  }
}

function startEngine() {
  if (engineChild) {
    return { ok: false, error: 'Engine is already running.' };
  }

  const useDevMock = process.env.GHCI_DEV_MOCK_ENGINE === '1';
  let cmd;
  let args;
  let spawnOpts;

  if (useDevMock) {
    const checked = validateAndMergeSettings(DEFAULT_SETTINGS, currentSettings);
    if (!checked.ok) return checked;
    cmd = process.execPath;
    args = [path.join(__dirname, 'mock', 'server.js'), '--port', String(checked.settings.port)];
    spawnOpts = {
      cwd: __dirname,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      windowsHide: true,
    };
  } else {
    const valid = validateForSpawn(currentSettings);
    if (!valid.ok) {
      return { ok: false, error: valid.error };
    }
    cmd = valid.settings.pythonPath;
    args = buildEngineArgs(valid.settings);
    spawnOpts = {
      cwd: valid.settings.engineDir,
      windowsHide: true,
    };
  }

  engineStopRequested = false;
  engineLogs = [];

  let child;
  try {
    child = spawn(cmd, args, spawnOpts);
  } catch (err) {
    engineStatus = { state: 'exited', pid: null, exitCode: 1, restartNeeded: false };
    appendEngineLogs(`Failed to spawn engine: ${err.message}`);
    pushEngineStatus();
    return { ok: false, error: err.message };
  }

  engineChild = child;
  engineStatus = {
    state: 'running',
    pid: child.pid || null,
    exitCode: null,
    restartNeeded: false,
  };
  pushEngineStatus();

  if (child.stdout) {
    child.stdout.on('data', appendEngineLogs);
  }
  if (child.stderr) {
    child.stderr.on('data', appendEngineLogs);
  }

  child.on('error', (err) => {
    appendEngineLogs(`Engine process error: ${err.message}`);
    if (engineChild === child) {
      engineChild = null;
      engineStatus = { state: 'exited', pid: null, exitCode: 1, restartNeeded: false };
      pushEngineStatus();
    }
  });

  child.on('close', (code) => {
    if (engineChild === child) {
      engineChild = null;
      engineStatus = {
        state: engineStopRequested ? 'stopped' : 'exited',
        pid: null,
        exitCode: engineStopRequested ? null : code,
        restartNeeded: false,
      };
      pushEngineStatus();
    }
  });

  return { ok: true, status: { ...engineStatus } };
}

function openDashboard() {
  if (dashboardWindow && !dashboardWindow.isDestroyed()) {
    if (dashboardWindow.isMinimized()) dashboardWindow.restore();
    dashboardWindow.show();
    dashboardWindow.focus();
    return;
  }

  const dashOptions = {
    width: 760,
    height: 600,
    minWidth: 660,
    minHeight: 500,
    title: 'Gesture Touchless HCI — Dashboard',
    backgroundColor: USE_DASHBOARD_ACRYLIC ? '#00000000' : '#0c1018',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'dashboard-preload.js'),
    },
  };
  if (USE_DASHBOARD_ACRYLIC && process.platform === 'win32') {
    dashOptions.backgroundMaterial = 'acrylic';
    dashOptions.roundedCorners = true;
  }

  dashboardWindow = new BrowserWindow(dashOptions);

  dashboardWindow.loadFile(path.join(__dirname, 'dashboard.html'));

  dashboardWindow.once('ready-to-show', () => {
    if (!dashboardWindow || dashboardWindow.isDestroyed()) return;
    dashboardWindow.show();
  });

  dashboardWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      dashboardWindow.hide();
    }
  });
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
    { label: 'Open dashboard', click: openDashboard },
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

  function isDashboardSender(event) {
    return Boolean(dashboardWindow && !dashboardWindow.isDestroyed() && event.sender === dashboardWindow.webContents);
  }

  ipcMain.handle('settings:get', (event) => {
    if (!isDashboardSender(event)) return { ok: false, error: 'Unauthorized sender.' };
    return {
      ok: true,
      settings: { ...currentSettings },
      status: { ...engineStatus },
      logs: engineLogs.slice(),
    };
  });

  ipcMain.handle('settings:set', (event, patch) => {
    if (!isDashboardSender(event)) return { ok: false, error: 'Unauthorized sender.' };
    const result = validateAndMergeSettings(currentSettings, patch);
    if (!result.ok) return result;
    const changed = JSON.stringify(result.settings) !== JSON.stringify(currentSettings);
    currentSettings = result.settings;
    saveSettingsToDisk(currentSettings);
    if (changed && engineChild && !engineStatus.restartNeeded) {
      engineStatus.restartNeeded = true;
      pushEngineStatus();
    }
    return {
      ok: true,
      settings: { ...currentSettings },
      status: { ...engineStatus },
    };
  });

  ipcMain.handle('engine:start', (event) => {
    if (!isDashboardSender(event)) return { ok: false, error: 'Unauthorized sender.' };
    return startEngine();
  });

  ipcMain.handle('engine:stop', (event) => {
    if (!isDashboardSender(event)) return { ok: false, error: 'Unauthorized sender.' };
    return stopEngine();
  });

  app.on('second-instance', () => {
    if (pillWindow && !pillWindow.isDestroyed()) {
      if (!pillWindow.isVisible()) {
        pillWindow.showInactive();
      }
    }
  });

  app.whenReady().then(() => {
    loadSettingsFromDisk();
    createPillWindow();
    createTray();
    if (process.argv.includes('--open-dashboard')) {
      openDashboard();
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
    killEngineSync();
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
