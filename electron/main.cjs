const { app, BrowserWindow, dialog, ipcMain, Menu, safeStorage } = require('electron')
const { autoUpdater } = require('electron-updater')
const { spawn } = require('node:child_process')
const crypto = require('node:crypto')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const APP_URL = 'http://127.0.0.1:3001'
const APP_ICON = path.join(__dirname, '..', 'Logo2.png')
let serverProcess
let mainWindow
let updateCheckIsManual = false

function updateSettingsPath() {
  return path.join(app.getPath('userData'), 'update-settings.json')
}

function loadAutoUpdateSetting() {
  try {
    return JSON.parse(fs.readFileSync(updateSettingsPath(), 'utf8')).autoDownload !== false
  } catch {
    return true
  }
}

function saveAutoUpdateSetting(enabled) {
  fs.mkdirSync(path.dirname(updateSettingsPath()), { recursive: true })
  fs.writeFileSync(updateSettingsPath(), JSON.stringify({ autoDownload: enabled }, null, 2), { mode: 0o600 })
}

function configPath() {
  return path.join(app.getPath('userData'), 'desktop-config.json')
}

function encrypt(value) {
  return safeStorage.encryptString(value).toString('base64')
}

function decrypt(value) {
  return safeStorage.decryptString(Buffer.from(value, 'base64'))
}

function loadConfig() {
  if (!fs.existsSync(configPath())) return null
  const stored = JSON.parse(fs.readFileSync(configPath(), 'utf8'))
  return {
    supabaseUrl: decrypt(stored.supabaseUrl),
    serviceRoleKey: decrypt(stored.serviceRoleKey),
    adminPassword: decrypt(stored.adminPassword),
    jwtSecret: decrypt(stored.jwtSecret),
  }
}

function saveConfig(values) {
  const stored = {
    supabaseUrl: encrypt(values.supabaseUrl),
    serviceRoleKey: encrypt(values.serviceRoleKey),
    adminPassword: encrypt(values.adminPassword),
    jwtSecret: encrypt(values.jwtSecret || crypto.randomBytes(48).toString('hex')),
  }
  fs.mkdirSync(path.dirname(configPath()), { recursive: true })
  fs.writeFileSync(configPath(), JSON.stringify(stored, null, 2), { mode: 0o600 })
}

function serverPath() {
  const packaged = path.join(process.resourcesPath, 'app.asar', 'server', 'index.js')
  return fs.existsSync(packaged) ? packaged : path.join(__dirname, '..', 'server', 'index.js')
}

function startServer(config) {
  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    SUPABASE_URL: config.supabaseUrl,
    SUPABASE_SERVICE_ROLE_KEY: config.serviceRoleKey,
    ADMIN_PASSWORD: config.adminPassword,
    JWT_SECRET: config.jwtSecret,
    PORT: '3001',
    CORS_ORIGIN: APP_URL,
  }
  serverProcess = spawn(process.execPath, [serverPath()], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  serverProcess.stdout.on('data', data => console.log(data.toString().trim()))
  serverProcess.stderr.on('data', data => console.error(data.toString().trim()))
  serverProcess.on('exit', code => {
    if (code && mainWindow && !mainWindow.isDestroyed()) {
      dialog.showErrorBox('Vyapar ERP stopped', `The backend exited with code ${code}. Check the desktop configuration.`)
    }
  })
}

function waitForServer() {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + 20000
    const check = () => {
      const req = http.get(`${APP_URL}/api/health`, response => {
        response.resume()
        if (response.statusCode === 200) resolve()
        else retry()
      })
      req.on('error', retry)
      req.setTimeout(1000, () => req.destroy())
    }
    const retry = () => {
      if (Date.now() >= deadline) reject(new Error('The backend did not start within 20 seconds.'))
      else setTimeout(check, 400)
    }
    check()
  })
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    title: 'Vyapar ERP',
    icon: APP_ICON,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'main-preload.cjs'),
    },
  })
  mainWindow.loadURL(APP_URL)
  mainWindow.once('ready-to-show', () => mainWindow.show())
  mainWindow.on('closed', () => { mainWindow = null })
}

function showUpdateError(error) {
  if (updateCheckIsManual) {
    dialog.showErrorBox('Update check failed', error?.message || String(error))
  }
}

function checkForUpdates(manual = false) {
  updateCheckIsManual = manual
  if (!app.isPackaged) {
    if (manual) dialog.showInformationBox({ type: 'info', title: 'Updates', message: 'Update checks are available only in the installed Windows application.' })
    return
  }
  autoUpdater.checkForUpdates().catch(showUpdateError)
}

function setAutoUpdate(enabled) {
  saveAutoUpdateSetting(enabled)
  autoUpdater.autoDownload = enabled
  createUpdateMenu()
}

function createUpdateMenu() {
  const autoDownload = loadAutoUpdateSetting()
  const template = [
    { label: 'File', submenu: [{ role: 'quit', label: 'Exit' }] },
    {
      label: 'Updates',
      submenu: [
        { label: 'Check for Updates...', click: () => checkForUpdates(true) },
        { type: 'separator' },
        {
          label: 'Automatically download updates',
          type: 'checkbox',
          checked: autoDownload,
          click: item => setAutoUpdate(item.checked),
        },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function configureUpdater() {
  autoUpdater.autoDownload = loadAutoUpdateSetting()
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.allowPrerelease = false
  autoUpdater.allowDowngrade = false

  autoUpdater.on('update-available', info => {
    if (autoUpdater.autoDownload) return
    dialog.showMessageBox({
      type: 'info',
      title: 'Update available',
      message: `Vyapar ERP ${info.version} is available.`,
      detail: 'Download it now or continue using the current version.',
      buttons: ['Download update', 'Later'],
      defaultId: 0,
      cancelId: 1,
    }).then(result => {
      if (result.response === 0) autoUpdater.downloadUpdate().catch(showUpdateError)
    })
  })
  autoUpdater.on('update-not-available', () => {
    if (updateCheckIsManual) {
      dialog.showInformationBox({ type: 'info', title: 'No updates', message: 'Vyapar ERP is up to date.', detail: `Current version: ${app.getVersion()}` })
    }
  })
  autoUpdater.on('error', showUpdateError)
  autoUpdater.on('update-downloaded', info => {
    dialog.showMessageBox({
      type: 'info',
      title: 'Update ready',
      message: `Vyapar ERP ${info.version} has been downloaded.`,
      detail: 'Restart now to install the update, or it will install automatically when you exit.',
      buttons: ['Restart now', 'Later'],
      defaultId: 0,
      cancelId: 1,
    }).then(result => {
      if (result.response === 0) autoUpdater.quitAndInstall()
    })
  })
}

function createSetupWindow() {
  const setup = new BrowserWindow({
    width: 620,
    height: 760,
    resizable: false,
    title: 'Vyapar ERP - First Run Setup',
    icon: APP_ICON,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'setup-preload.cjs'),
    },
  })
  setup.loadFile(path.join(__dirname, 'setup.html'))
  ipcMain.handle('setup-save', async (_event, values) => {
    if (!values.supabaseUrl || !values.serviceRoleKey || !values.adminPassword) {
      throw new Error('Supabase URL, service-role key, and initial admin password are required.')
    }
    saveConfig(values)
    setup.close()
    await launch()
  })
}

async function launch() {
  let config
  try {
    config = loadConfig()
  } catch (error) {
    dialog.showErrorBox('Configuration error', error.message)
    app.quit()
    return
  }
  if (!config) {
    createSetupWindow()
    return
  }
  try {
    startServer(config)
    await waitForServer()
    createMainWindow()
  } catch (error) {
    dialog.showErrorBox('Vyapar ERP could not start', error.message)
    app.quit()
  }
}

app.setAppUserModelId('com.taigranexus.vyaparerp')
app.whenReady().then(() => {
  configureUpdater()
  createUpdateMenu()
  ipcMain.handle('update-check', () => checkForUpdates(true))
  launch().then(() => {
    if (app.isPackaged) setTimeout(() => checkForUpdates(false), 5000)
  })
})
app.on('window-all-closed', () => app.quit())
app.on('before-quit', () => {
  if (serverProcess && !serverProcess.killed) serverProcess.kill()
})
