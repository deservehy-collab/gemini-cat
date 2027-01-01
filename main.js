const { app, BrowserWindow, ipcMain, screen, Tray, Menu, dialog, nativeImage, powerMonitor } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { fetchAgyCliUsage, checkAgyInstalled, installAgyCli } = require('./src/providers');
const { AntigravityWatcher, isAntigravityRunning } = require('./src/window-watcher');

const WINDOW_WIDTH = 340;
const WINDOW_HEIGHT = 460;

let mainWindow = null;
let tray = null;
let rebuildTrayMenu = null;
let watcher = null;
let userManuallyHidden = false;
let widgetShown = true;

function setWidgetVisible(visible) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  widgetShown = Boolean(visible);
  const cfg = loadConfig();
  if (widgetShown) {
    if (!mainWindow.isVisible()) mainWindow.showInactive();
    mainWindow.setIgnoreMouseEvents(false);
    mainWindow.setOpacity(1);
    mainWindow.setBackgroundColor('#00000000');
    if (cfg.alwaysOnTop !== false) {
      mainWindow.setAlwaysOnTop(true, 'screen-saver');
    }
  } else {
    // 使用透明度 0 + 鼠标穿透隐藏，避免 Windows DWM 在 hide/show 后丢失透明层并画出黑底和经典标题栏
    mainWindow.setOpacity(0);
    mainWindow.setIgnoreMouseEvents(true);
  }
  if (rebuildTrayMenu) rebuildTrayMenu();
}

function getConfigPath() {
  return path.join(app.getPath('userData'), 'gemini-cat-config.json');
}

function getDefaultConfig() {
  const now = Date.now();
  return {
    sourceMode: 'agy-cli', // 'agy-cli' | 'manual'
    pollIntervalSec: 60,
    dailyPercent: 78,
    dailyResetAt: now + (3 * 3600 + 42 * 60 + 15) * 1000,
    weeklyPercent: 86,
    weeklyResetAt: now + (3 * 24 * 3600 + 14 * 3600 + 20 * 60) * 1000,
    alwaysOnTop: true,
    followAntigravity: true, // 默认：点开 Antigravity 自动显示，关掉自动隐藏到托盘
    openAtLogin: false,
    opacity: 1,
    scale: 1,
    side: 'right',
    theme: 'light', // 'light' | 'dark'
    avatarStyle: 'chibi', // 'chibi' | 'custom'
    bubbleVisible: true,
    customAvatarPath: '',
    customAgyPath: '',
    windowPos: null
  };
}

function loadConfig() {
  try {
    const file = getConfigPath();
    if (fs.existsSync(file)) {
      const raw = fs.readFileSync(file, 'utf-8').replace(/^\uFEFF/, '');
      const saved = JSON.parse(raw);
      return { ...getDefaultConfig(), ...saved };
    }
  } catch (err) {
    console.error('Failed to load config:', err);
  }
  return getDefaultConfig();
}

function saveConfig(patch) {
  const current = loadConfig();
  const next = { ...current, ...patch };
  try {
    fs.writeFileSync(getConfigPath(), JSON.stringify(next, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save config:', err);
  }
  return next;
}

function enrichConfig(cfg) {
  const chibiPath = path.join(__dirname, 'assets', 'gemini-cat-chibi.png');
  const exprDir = path.join(__dirname, 'assets', 'expressions');
  const exprDefs = [
    { id: 'tietie', file: 'tietie.png', line: '贴贴！额度还很充足，放心使唤喵✦' },
    { id: 'peek', file: 'peek.png', line: '暗中观察…主人在写什么好东西喵👀' },
    { id: 'proud', file: 'proud.png', line: '哼哼~ 本大小姐可是 100% 聪明喵✨' },
    { id: 'pet', file: 'pet.png', line: '要摸摸！再多点一下嘛喵💕' },
    { id: 'tsundere', file: 'tsundere.png', line: '你才是笨蛋！才、才不是在帮你盯额度呢💢' },
    { id: 'angry', file: 'angry.png', line: '哈一!! 超凶警告：小心额度见底触发 429 喵😾' }
  ];
  const expressions = exprDefs
    .map((e) => {
      const full = path.join(exprDir, e.file);
      return fs.existsSync(full) ? { id: e.id, url: pathToFileURL(full).href, line: e.line } : null;
    })
    .filter(Boolean);

  return {
    ...cfg,
    chibiAvatarUrl: fs.existsSync(chibiPath) ? pathToFileURL(chibiPath).href : '',
    expressions,
    customAvatarUrl:
      cfg.customAvatarPath && fs.existsSync(cfg.customAvatarPath) ? pathToFileURL(cfg.customAvatarPath).href : ''
  };
}

function applyAutoStartSetting(enabled) {
  // 仅在打包后的 exe 中写入系统开机启动项，开发态避免把裸 electron.exe 写进启动项
  if (!app.isPackaged) return;
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      args: ['--hidden']
    });
  } catch (err) {
    console.error('Failed to update login item settings:', err);
  }
}

function getDefaultPosition() {
  const { workArea } = screen.getPrimaryDisplay();
  return {
    x: workArea.x + workArea.width - WINDOW_WIDTH - 14,
    y: workArea.y + workArea.height - WINDOW_HEIGHT - 10
  };
}

async function createWindow() {
  const config = loadConfig();
  const pos = config.windowPos || getDefaultPosition();
  const startHiddenArg = process.argv.includes('--hidden');

  let shouldShowInitially = !startHiddenArg;
  if (config.followAntigravity !== false) {
    const agyRunning = await isAntigravityRunning();
    shouldShowInitially = agyRunning;
  }

  mainWindow = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    x: Math.round(pos.x),
    y: Math.round(pos.y),
    show: true,
    title: '',
    icon: path.join(__dirname, 'assets', 'app-icon.png'),
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    thickFrame: false,
    roundedCorners: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: config.alwaysOnTop !== false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  if (config.alwaysOnTop !== false) {
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
  }

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  setWidgetVisible(shouldShowInitially);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function startAntigravityWatcher() {
  const cfg = loadConfig();
  watcher = new AntigravityWatcher({
    intervalMs: 2000,
    onChange: (running) => {
      if (!mainWindow) return;
      if (running) {
        if (!userManuallyHidden && !widgetShown) {
          setWidgetVisible(true);
        }
      } else {
        userManuallyHidden = false;
        if (widgetShown) {
          setWidgetVisible(false);
        }
      }
    }
  });
  watcher.setEnabled(cfg.followAntigravity !== false);
}

function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'tray-icon.png');
  let trayIcon = nativeImage.createEmpty();
  if (fs.existsSync(iconPath)) {
    trayIcon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
  }
  tray = new Tray(trayIcon);
  tray.setToolTip('Gemini 猫娘额度挂件');

  rebuildTrayMenu = () => {
    const cfg = loadConfig();
    const visible = Boolean(mainWindow && widgetShown);
    const menu = Menu.buildFromTemplate([
      {
        label: visible ? '隐藏挂件' : '显示挂件',
        click: () => {
          if (!mainWindow) return;
          if (widgetShown) {
            userManuallyHidden = true;
            setWidgetVisible(false);
          } else {
            userManuallyHidden = false;
            setWidgetVisible(true);
          }
        }
      },
      {
        label: '跟随 Antigravity 自动显隐',
        type: 'checkbox',
        checked: cfg.followAntigravity !== false,
        click: (item) => {
          const updated = saveConfig({ followAntigravity: item.checked });
          userManuallyHidden = false;
          if (watcher) watcher.setEnabled(item.checked);
          if (!item.checked && mainWindow && !widgetShown) {
            setWidgetVisible(true);
          }
          if (mainWindow) {
            mainWindow.webContents.send('config-updated', enrichConfig(updated));
          }
          rebuildTrayMenu();
        }
      },
      {
        label: '开机静默自启',
        type: 'checkbox',
        checked: Boolean(cfg.openAtLogin),
        click: (item) => {
          const updated = saveConfig({ openAtLogin: item.checked });
          applyAutoStartSetting(item.checked);
          if (mainWindow) {
            mainWindow.webContents.send('config-updated', enrichConfig(updated));
          }
        }
      },
      {
        label: '始终置顶',
        type: 'checkbox',
        checked: cfg.alwaysOnTop !== false,
        click: (item) => {
          const updated = saveConfig({ alwaysOnTop: item.checked });
          if (mainWindow) {
            mainWindow.setAlwaysOnTop(item.checked, item.checked ? 'screen-saver' : 'normal');
            mainWindow.webContents.send('config-updated', enrichConfig(updated));
          }
        }
      },
      {
        label: '重置位置到右下角',
        click: () => {
          if (!mainWindow) return;
          const pos = getDefaultPosition();
          mainWindow.setPosition(Math.round(pos.x), Math.round(pos.y));
          const updated = saveConfig({ windowPos: pos, side: 'right' });
          mainWindow.webContents.send('config-updated', enrichConfig(updated));
        }
      },
      { type: 'separator' },
      {
        label: '退出',
        click: () => app.quit()
      }
    ]);
    tray.setContextMenu(menu);
  };

  rebuildTrayMenu();
  tray.on('click', () => {
    if (!mainWindow) return;
    userManuallyHidden = false;
    setWidgetVisible(true);
    mainWindow.focus();
  });
}

// IPC handlers
ipcMain.handle('get-config', () => enrichConfig(loadConfig()));

ipcMain.handle('save-config', (_event, patch) => {
  const updated = saveConfig(patch);
  if (mainWindow && typeof patch.alwaysOnTop === 'boolean') {
    mainWindow.setAlwaysOnTop(patch.alwaysOnTop, patch.alwaysOnTop ? 'screen-saver' : 'normal');
  }
  if (typeof patch.followAntigravity === 'boolean') {
    userManuallyHidden = false;
    if (watcher) watcher.setEnabled(patch.followAntigravity);
    if (!patch.followAntigravity && mainWindow && !widgetShown) {
      setWidgetVisible(true);
    }
  }
  if (typeof patch.openAtLogin === 'boolean') {
    applyAutoStartSetting(patch.openAtLogin);
  }
  if (rebuildTrayMenu) rebuildTrayMenu();
  return enrichConfig(updated);
});

ipcMain.on('window-drag', (_event, { dx, dy }) => {
  if (!mainWindow) return;
  const [x, y] = mainWindow.getPosition();
  mainWindow.setPosition(Math.round(x + dx), Math.round(y + dy));
});

ipcMain.handle('window-snap-edge', () => {
  if (!mainWindow) return { side: 'right' };
  const bounds = mainWindow.getBounds();
  const display = screen.getDisplayMatching(bounds);
  const { workArea } = display;

  const centerX = bounds.x + bounds.width / 2;
  const workCenterX = workArea.x + workArea.width / 2;
  const side = centerX < workCenterX ? 'left' : 'right';

  const snapThreshold = 90;
  let targetX = bounds.x;
  let targetY = Math.max(workArea.y - 20, Math.min(bounds.y, workArea.y + workArea.height - bounds.height + 20));

  if (bounds.x - workArea.x < snapThreshold) {
    targetX = workArea.x + 8;
  } else if (workArea.x + workArea.width - (bounds.x + bounds.width) < snapThreshold) {
    targetX = workArea.x + workArea.width - bounds.width - 8;
  }

  mainWindow.setPosition(Math.round(targetX), Math.round(targetY));
  saveConfig({ windowPos: { x: targetX, y: targetY }, side });
  return { side, x: targetX, y: targetY };
});

ipcMain.handle('reset-position', () => {
  if (!mainWindow) return null;
  const pos = getDefaultPosition();
  mainWindow.setPosition(Math.round(pos.x), Math.round(pos.y));
  return enrichConfig(saveConfig({ windowPos: pos, side: 'right' }));
});

ipcMain.handle('check-agy-installed', async () => {
  const cfg = loadConfig();
  return await checkAgyInstalled(cfg.customAgyPath || '');
});

let agyInstallInFlight = false;
ipcMain.handle('install-agy-cli', async () => {
  if (agyInstallInFlight) {
    return { ok: false, error: '正在安装中，请稍候...' };
  }

  // 下载前明确告知用户下载内容、体积、用途与安装路径，并允许自定义安装目录（如 D 盘）
  const confirmRes = await dialog.showMessageBox(mainWindow, {
    type: 'info',
    title: '安装官方 Antigravity CLI (agy) 说明',
    message: '即将下载并安装 Google 官方 Antigravity CLI (agy.exe)',
    detail:
      '• 文件来源：Google 官方发布源（自动校验 SHA256）\n' +
      '• 文件大小：约 320 MB（支持断点续传，自动使用系统代理）\n' +
      '• 默认位置：%LOCALAPPDATA%\\agy\\bin\\agy.exe（可点下方自定义安装目录）\n' +
      '• 使用用途：仅用于执行官方公开命令查询你的 Gemini 5h/周额度与刷新时间\n\n' +
      '如不想下载，可点「取消」并在面板中切换为「本地倒计时（手动）」模式。',
    buttons: ['安装到默认目录', '自定义安装目录...', '取消'],
    defaultId: 0,
    cancelId: 2
  });

  if (confirmRes.response === 2) {
    return { ok: false, canceled: true, error: '已取消安装（可随时切为「本地倒计时」模式使用）' };
  }

  let customDir = '';
  if (confirmRes.response === 1) {
    const dirPick = await dialog.showOpenDialog(mainWindow, {
      title: '选择 agy CLI 的安装目录（例如 D:\\agy\\bin）',
      properties: ['openDirectory', 'createDirectory']
    });
    if (dirPick.canceled || !dirPick.filePaths.length) {
      return { ok: false, canceled: true, error: '已取消选择目录' };
    }
    customDir = dirPick.filePaths[0];
  }

  agyInstallInFlight = true;
  try {
    const res = await installAgyCli((progress) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('agy-install-progress', progress);
      }
    }, customDir);
    if (res && res.ok && res.installedPath) {
      saveConfig({ customAgyPath: res.installedPath });
    }
    return res;
  } finally {
    agyInstallInFlight = false;
  }
});

ipcMain.handle('fetch-agy-usage', async () => {
  const cfg = loadConfig();
  return await fetchAgyCliUsage(cfg.customAgyPath || '');
});

ipcMain.handle('open-agy-login', () => {
  spawn('cmd.exe', ['/c', 'start', 'powershell', '-NoExit', '-Command', 'agy'], {
    detached: true,
    stdio: 'ignore'
  }).unref();
  return { ok: true };
});

ipcMain.handle('pick-custom-avatar', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '选择自定义透明立绘（PNG / WEBP / GIF）',
    filters: [{ name: 'Images', extensions: ['png', 'webp', 'gif', 'jpg', 'jpeg'] }],
    properties: ['openFile']
  });
  if (result.canceled || !result.filePaths.length) return null;
  const chosen = result.filePaths[0];
  return enrichConfig(saveConfig({ customAvatarPath: chosen, avatarStyle: 'custom' }));
});

ipcMain.handle('quit-app', () => {
  app.quit();
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      userManuallyHidden = false;
      setWidgetVisible(true);
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    const cfg = loadConfig();
    applyAutoStartSetting(Boolean(cfg.openAtLogin));
    await createWindow();
    createTray();
    startAntigravityWatcher();

    // 电脑休眠唤醒或显示器分辨率变化后，强制刷新透明层，防止 Windows DWM 变黑底
    const refreshTransparency = () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      mainWindow.setBackgroundColor('#00000000');
      if (widgetShown) setWidgetVisible(true);
    };
    powerMonitor.on('resume', () => setTimeout(refreshTransparency, 1500));
    screen.on('display-metrics-changed', () => setTimeout(refreshTransparency, 500));
  });

  app.on('before-quit', () => {
    if (watcher) watcher.stop();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
