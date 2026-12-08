const { app, BrowserWindow, shell, ipcMain, dialog } = require("electron");
const path = require("path");
const fs = require("fs");
const http = require("http");
const net = require("net");
const { autoUpdater } = require("electron-updater");

// Use overlay scrollbars (thin, modern) in Electron's Chromium
app.commandLine.appendSwitch("enable-features", "OverlayScrollbar");
app.commandLine.appendSwitch("enable-blink-features", "OverlayScrollbars");

let mainWindow = null;
let httpServer = null;

// Dedicated high port for SayWith Manager to avoid conflicts with port 3000/dev servers
const PREFERRED_PORT = Number(process.env.SAYWITH_PORT || process.env.PORT) || 47832;
let activeServerUrl = `http://localhost:${PREFERRED_PORT}`;

// Configure autoUpdater
autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;

function isServerRunning(url) {
  return new Promise((resolve) => {
    const req = http
      .get(url, (res) => {
        resolve(res.statusCode >= 200 && res.statusCode < 500);
      })
      .on("error", () => {
        resolve(false);
      });
    req.setTimeout(1200, () => {
      req.destroy();
      resolve(false);
    });
  });
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const tester = net
      .createServer()
      .once("error", () => resolve(false))
      .once("listening", () => {
        tester.close(() => resolve(true));
      })
      .listen(port, "localhost");
  });
}

async function findFreePort(startPort) {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortFree(port)) {
      return port;
    }
  }
  // Fallback to an OS-assigned ephemeral port
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "localhost", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : startPort;
      srv.close(() => resolve(port));
    });
  });
}

async function startServer() {
  // In dev mode, reuse an explicitly targeted server only if PORT/SAYWITH_PORT was provided
  if (!app.isPackaged && (process.env.SAYWITH_PORT || process.env.PORT)) {
    const running = await isServerRunning(activeServerUrl);
    if (running) {
      console.log(`Using existing dev server at ${activeServerUrl}`);
      return activeServerUrl;
    }
  }

  const targetPort = await findFreePort(PREFERRED_PORT);
  activeServerUrl = `http://localhost:${targetPort}`;

  const rootDir = app.isPackaged
    ? path.join(process.resourcesPath, "app")
    : path.join(__dirname, "..");

  console.log(`Starting embedded Next.js server from: ${rootDir} on port ${targetPort}`);

  // Load .env if present
  try {
    const dotenv = require("dotenv");
    dotenv.config({ path: path.join(rootDir, ".env") });
  } catch {}

  try {
    const next = require("next");
    const nextApp = next({ dev: false, dir: rootDir });
    const handle = nextApp.getRequestHandler();
    await nextApp.prepare();

    httpServer = http.createServer((req, res) => handle(req, res));
    await new Promise((resolve, reject) => {
      httpServer.listen(targetPort, "localhost", (err) => {
        if (err) return reject(err);
        console.log(`SayWith server ready on ${activeServerUrl}`);
        resolve();
      });
    });
    return activeServerUrl;
  } catch (err) {
    console.error("Embedded Next.js server error:", err);
    // Development fallback
    if (!app.isPackaged) {
      const { spawn } = require("child_process");
      const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
      spawn(npmCmd, ["run", "dev", "--", "-p", String(targetPort)], {
        cwd: rootDir,
        stdio: "inherit",
        shell: true,
      });
      for (let i = 0; i < 20; i++) {
        if (await isServerRunning(activeServerUrl)) break;
        await new Promise((r) => setTimeout(r, 600));
      }
    }
    return activeServerUrl;
  }
}

function setupAutoUpdater() {
  autoUpdater.on("checking-for-update", () => {
    console.log("Checking for updates...");
  });

  autoUpdater.on("update-available", (info) => {
    console.log("Update available:", info);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("update-available", info);
    }
  });

  autoUpdater.on("update-not-available", (info) => {
    console.log("Update not available:", info);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("update-not-available", info);
    }
  });

  autoUpdater.on("download-progress", (progressObj) => {
    console.log(`Download speed: ${progressObj.bytesPerSecond} - Downloaded ${progressObj.percent}%`);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("update-progress", progressObj);
    }
  });

  autoUpdater.on("update-downloaded", (info) => {
    console.log("Update downloaded:", info);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("update-downloaded", info);
    }
  });

  autoUpdater.on("error", (err) => {
    console.error("Auto updater error:", err);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("update-error", err ? err.message : "Update check failed");
    }
  });

  // Check for updates shortly after launch (in production)
  setTimeout(() => {
    if (app.isPackaged) {
      autoUpdater.checkForUpdatesAndNotify().catch((err) => {
        console.warn("Auto update check failed:", err.message);
      });
    }
  }, 4000);
}

// IPC Handlers for Auto-Update
ipcMain.handle("check-for-updates", async () => {
  if (!app.isPackaged) {
    return { status: "dev", message: "Auto-updater is active in packaged app." };
  }
  try {
    const result = await autoUpdater.checkForUpdates();
    return { status: "ok", updateInfo: result ? result.updateInfo : null };
  } catch (err) {
    return { status: "error", error: err.message };
  }
});

ipcMain.handle("restart-and-install", () => {
  autoUpdater.quitAndInstall();
});

ipcMain.handle("open-path", async (_event, targetPath) => {
  if (!targetPath || typeof targetPath !== "string") {
    return { ok: false, error: "Invalid path." };
  }
  const clean = targetPath.trim().replace(/^["']|["']$/g, "");
  try {
    if (/^https?:\/\//i.test(clean)) {
      await shell.openExternal(clean);
      return { ok: true };
    }
    const errMsg = await shell.openPath(clean);
    if (errMsg) {
      return { ok: false, error: errMsg };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || "Failed to open path." };
  }
});

ipcMain.handle("pick-directory", async (_event, defaultPath) => {
  try {
    const startPath =
      defaultPath && typeof defaultPath === "string" && fs.existsSync(defaultPath)
        ? defaultPath
        : app.getPath("desktop");
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "Select Default Root Folder",
      defaultPath: startPath,
      properties: ["openDirectory", "createDirectory"],
    });
    if (result.canceled || !result.filePaths?.length) {
      return { canceled: true };
    }
    return { canceled: false, path: result.filePaths[0] };
  } catch (err) {
    return { canceled: true, error: err?.message || "Failed to open directory picker." };
  }
});

ipcMain.handle("pick-file-in-dir", async (_event, options = {}) => {
  try {
    const { defaultPath, filters, title } = options || {};
    const validDefault =
      defaultPath && typeof defaultPath === "string" && fs.existsSync(defaultPath)
        ? defaultPath
        : app.getPath("desktop");
    const result = await dialog.showOpenDialog(mainWindow, {
      title: title || "Select Media File",
      defaultPath: validDefault,
      filters: Array.isArray(filters) && filters.length > 0 ? filters : undefined,
      properties: ["openFile"],
    });
    if (result.canceled || !result.filePaths?.length) {
      return { canceled: true };
    }
    const filePath = result.filePaths[0];
    const stat = fs.statSync(filePath);
    if (stat.size > 512 * 1024 * 1024) {
      return { canceled: true, error: "File exceeds 512MB safety limit." };
    }
    const buffer = fs.readFileSync(filePath);
    return {
      canceled: false,
      filePath,
      fileName: path.basename(filePath),
      bytes: buffer.toString("base64"),
    };
  } catch (err) {
    return { canceled: true, error: err?.message || "Failed to open file." };
  }
});

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 900,
    minWidth: 980,
    minHeight: 680,
    backgroundColor: "#121212",
    title: "SayWith Studio",
    show: false, // Smooth launch: reveal window once content is ready
    icon: path.join(__dirname, "..", "public", "icons", "icon-512x512.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Open external links in default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://localhost") || url.startsWith("http://127.0.0.1")) {
      return { action: "allow" };
    }
    shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  // Start internal server if needed
  let serverUrl = activeServerUrl;
  try {
    serverUrl = await startServer();
  } catch (err) {
    console.error("Server init error:", err);
  }

  // Clear stale HTTP cache, service workers, and CacheStorage so app updates load immediately
  // (preserves localStorage, indexedDB, cookies, and auth session)
  try {
    const ses = mainWindow.webContents.session;
    await ses.clearCache();
    await ses.clearStorageData({
      storages: ["serviceworkers", "cachestorage"],
    });
  } catch (err) {
    console.error("Failed to clear stale Electron cache:", err);
  }

  // Load the app URL
  await mainWindow.loadURL(serverUrl);
  mainWindow.show();

  setupAutoUpdater();
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (httpServer) {
    try {
      httpServer.close();
    } catch {}
  }
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
