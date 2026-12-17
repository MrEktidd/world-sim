const { app, BrowserWindow, dialog, net, protocol } = require('electron');
const { pathToFileURL } = require('node:url');
const { SCHEME, GAME_URL, bundlePath } = require('./bundle.cjs');

// A stable local origin for relative modules, workers, fetch(), and IndexedDB.
// Everything is already bundled; the desktop does not need the browser's service worker.
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: {
  standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true
} }]);

let window;
function openGame() {
  window = new BrowserWindow({
    width: 1440, height: 900, minWidth: 640, minHeight: 480,
    title: 'World Sim', backgroundColor: '#161617', autoHideMenuBar: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true }
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  window.on('closed', () => { window = null; });
  return window.loadURL(GAME_URL);
}

function startFailed(error) {
  dialog.showErrorBox('World Sim could not start', String(error.message ?? error));
  app.quit();
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.whenReady().then(() => {
    protocol.handle(SCHEME, async request => {
      if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 });
      const file = bundlePath(app.getAppPath(), request.url);
      if (!file) return new Response(null, { status: 404 });
      try {
        return await net.fetch(pathToFileURL(file).href, { method: request.method });
      } catch {
        return new Response(null, { status: 404 });
      }
    });
    return openGame();
  }).catch(startFailed);
  app.on('window-all-closed', () => app.quit());
}
