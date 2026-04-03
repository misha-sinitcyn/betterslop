const { app, BrowserWindow, ipcMain, session, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const pty = require('node-pty');

// Store pty processes keyed by tab id
const ptys = {};

const SESSION_FILE = path.join(__dirname, '.session.json');
const CONFIG_FILE = path.join(process.env.HOME, '.betterslop.json');

// Load user config from ~/.betterslop.json
function loadConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    return {};
  }
}

const config = loadConfig();
const defaultCwd = config.cwd || process.env.HOME;

function loadSession() {
  try {
    return JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 1100,
    title: 'betterslop',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      webviewTag: true,
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  win.loadFile('index.html');

  // Allow webviews to persist auth
  for (const part of ['persist:linear', 'persist:github']) {
    session.fromPartition(part).webRequest.onHeadersReceived((details, cb) => {
      const headers = { ...details.responseHeaders };
      delete headers['x-frame-options'];
      delete headers['X-Frame-Options'];
      delete headers['content-security-policy'];
      delete headers['Content-Security-Policy'];
      cb({ responseHeaders: headers });
    });
  }

  // Handle webview new-window requests
  win.webContents.on('did-attach-webview', (event, webviewContents) => {
    webviewContents.setWindowOpenHandler(({ url }) => {
      win.webContents.send('webview-new-tab', {
        sourceId: webviewContents.id,
        url,
      });
      return { action: 'deny' };
    });
  });

  // Send saved session to renderer once it's ready
  win.webContents.on('did-finish-load', () => {
    win.webContents.send('config', { defaultCwd });
    const saved = loadSession();
    if (saved) {
      win.webContents.send('restore-session', saved);
    }
  });
}

app.whenReady().then(() => {
  // Override default menu so Cmd+W doesn't close the window
  const template = [
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'Tab',
      submenu: [
        {
          label: 'New Tab',
          accelerator: 'CmdOrCtrl+T',
          click: (_, win) => { if (win) win.webContents.send('menu-new-tab'); },
        },
        {
          label: 'Close Tab',
          accelerator: 'CmdOrCtrl+W',
          click: (_, win) => { if (win) win.webContents.send('menu-close-tab'); },
        },
        {
          label: 'Reopen Closed Tab',
          accelerator: 'CmdOrCtrl+Shift+T',
          click: (_, win) => { if (win) win.webContents.send('menu-reopen-tab'); },
        },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { role: 'togglefullscreen' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  createWindow();
});

app.isQuitting = false;

app.on('before-quit', () => {
  app.isQuitting = true;
});

app.on('window-all-closed', () => {
  Object.values(ptys).forEach(p => p.kill());
  app.quit();
});

// --- IPC for session persistence ---

ipcMain.handle('save-session', (event, sessionData) => {
  try {
    fs.writeFileSync(SESSION_FILE, JSON.stringify(sessionData, null, 2));
  } catch (e) {
    console.error('Failed to save session:', e);
  }
});

ipcMain.handle('get-pty-cwd', async (event, tabId) => {
  const p = ptys[tabId];
  if (!p) return null;
  try {
    const { execSync } = require('child_process');
    const pid = p.pid;
    const output = execSync(`lsof -p ${pid} -Fn 2>/dev/null | grep '^n/' | grep cwd | head -1`, { encoding: 'utf8' });
    const cwd = output.trim().replace(/^n/, '');
    return cwd || null;
  } catch {
    return null;
  }
});

// --- IPC for terminal ---

ipcMain.handle('pty-create', (event, tabId, cwd) => {
  if (ptys[tabId]) return;

  const sessionName = `cockpit-${tabId}`;

  // Check if tmux session already exists (survives app restart)
  const { execSync } = require('child_process');
  let sessionExists = false;
  try {
    execSync(`tmux has-session -t ${sessionName} 2>/dev/null`);
    sessionExists = true;
  } catch {}

  let args;
  if (sessionExists) {
    args = ['tmux', 'attach-session', '-t', sessionName];
  } else {
    args = ['tmux', 'new-session', '-s', sessionName];
    if (cwd) {
      args.push('-c', cwd);
    } else {
      args.push('-c', defaultCwd);
    }
  }

  const p = pty.spawn(args[0], args.slice(1), {
    name: 'xterm-256color',
    cols: 120,
    rows: 30,
    cwd: cwd || defaultCwd,
    env: {
      ...process.env,
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
      LANG: process.env.LANG || 'en_US.UTF-8',
      LC_ALL: process.env.LC_ALL || 'en_US.UTF-8',
    },
  });

  ptys[tabId] = p;

  p.onData((data) => {
    try {
      if (!event.sender.isDestroyed()) {
        event.sender.send(`pty-data-${tabId}`, data);
      }
    } catch {}
  });

  p.onExit(() => {
    delete ptys[tabId];
  });
});

ipcMain.handle('pty-write', (event, tabId, data) => {
  if (ptys[tabId]) {
    ptys[tabId].write(data);
  }
});

ipcMain.handle('pty-resize', (event, tabId, cols, rows) => {
  if (ptys[tabId]) {
    ptys[tabId].resize(cols, rows);
  }
});

ipcMain.handle('pty-kill', (event, tabId, destroySession) => {
  if (ptys[tabId]) {
    ptys[tabId].kill();
    delete ptys[tabId];
  }
  if (destroySession) {
    const sessionName = `cockpit-${tabId}`;
    try {
      require('child_process').execSync(`tmux kill-session -t ${sessionName} 2>/dev/null`);
    } catch {}
  }
});

ipcMain.handle('tmux-session-alive', (event, tabId) => {
  const sessionName = `cockpit-${tabId}`;
  try {
    require('child_process').execSync(`tmux has-session -t ${sessionName} 2>/dev/null`);
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('tmux-purge-dead', (event, tabIds) => {
  const alive = [];
  for (const tabId of tabIds) {
    const sessionName = `cockpit-${tabId}`;
    try {
      require('child_process').execSync(`tmux has-session -t ${sessionName} 2>/dev/null`);
      alive.push(tabId);
    } catch {}
  }
  return alive;
});
