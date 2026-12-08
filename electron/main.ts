import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { constants } from 'node:fs'
import { access, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type {
  ApplicationPreferences,
  CopyProgress,
  DesktopError,
  DesktopResult,
  ImportMode,
} from '../src/types/launcher'
import { ConfigManager, ConfigManagerError } from './services/config-manager'
import { createEmulatorIpcHandlers } from './ipc/emulator'
import { EmulatorManager, EmulatorManagerError } from './services/emulator-manager'
import { GameStatusManager } from './services/game-status-manager'
import { inspectIsoFile, IsoManagerError, prepareImport, validateStorageDirectory } from './services/iso-manager'

const currentDirectory = fileURLToPath(new URL('.', import.meta.url))
const applicationId = 'com.tekken6launcher.desktop'
const packagedRendererUrl = pathToFileURL(resolve(currentDirectory, '../renderer/index.html')).href
const activeCopies = new Map<
  string,
  {
    ownerId: number
    controller: AbortController
    finished: Promise<void>
    finish: () => void
    copyVerified: boolean
  }
>()
const closingWindows = new Set<number>()
let configManager: ConfigManager
let emulatorManager: EmulatorManager
let gameStatusManager: GameStatusManager
let closeBehavior: 'quit' | 'minimize' = 'quit'
let isQuitting = false
let applicationWarning: string | null = null

function applyApplicationPreferences(preferences: ApplicationPreferences) {
  closeBehavior = preferences.closeBehavior
  if (process.platform === 'win32') {
    try {
      app.setLoginItemSettings(
        app.isPackaged
          ? { openAtLogin: preferences.launchAtStartup, path: app.getPath('exe') }
          : {
              openAtLogin: preferences.launchAtStartup,
              path: process.execPath,
              args: [app.getAppPath()],
            },
      )
    } catch (error) {
      throw new ConfigManagerError(
        'startup_preference_failed',
        'Windows could not update the startup preference.',
        { cause: error },
      )
    }
  }
}

function isTrustedSender(event: IpcMainInvokeEvent) {
  const frame = event.senderFrame
  if (!frame || frame !== event.sender.mainFrame) return false

  if (app.isPackaged) {
    return frame.url === packagedRendererUrl
  }

  try {
    const url = new URL(frame.url)
    return url.protocol === 'http:' && url.hostname === 'localhost' && url.port === '5173'
  } catch {
    return false
  }
}

function isTrustedNavigation(url: string) {
  if (app.isPackaged) return url === packagedRendererUrl
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' && parsed.hostname === 'localhost' && parsed.port === '5173'
  } catch {
    return false
  }
}

function getError(error: unknown): DesktopError {
  if (
    error instanceof IsoManagerError ||
    error instanceof ConfigManagerError ||
    error instanceof EmulatorManagerError
  ) {
    return { code: error.code, message: error.message }
  }
  if (error instanceof Error) {
    console.error('[Tekken 6 Launcher]', error)
    return { code: 'operation_failed', message: error.message }
  }
  console.error('[Tekken 6 Launcher] Unknown IPC error:', error)
  return { code: 'operation_failed', message: 'The requested operation could not be completed.' }
}

async function respond<T>(operation: () => Promise<T>): Promise<DesktopResult<T>> {
  try {
    return { ok: true, value: await operation() }
  } catch (error) {
    return { ok: false, error: getError(error) }
  }
}

function registerHandler<T>(
  channel: string,
  operation: (event: IpcMainInvokeEvent, ...args: never[]) => Promise<T>,
) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!isTrustedSender(event)) {
      return {
        ok: false,
        error: { code: 'untrusted_sender', message: 'This request did not come from the launcher window.' },
      }
    }

    return respond(() => operation(event, ...(args as never[])))
  })
}

function isImportMode(value: unknown): value is ImportMode {
  return value === 'existing' || value === 'copy'
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 920,
    minHeight: 640,
    backgroundColor: '#f5f7fb',
    title: 'Tekken 6 Launcher',
    webPreferences: {
      preload: join(currentDirectory, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedNavigation(url)) event.preventDefault()
  })
  let closeRequested = false
  window.on('close', (event) => {
    if (closeBehavior === 'minimize' && !isQuitting) {
      event.preventDefault()
      window.minimize()
      return
    }

    const ownedCopies = [...activeCopies.values()].filter(
      (operation) => operation.ownerId === window.webContents.id,
    )
    if (ownedCopies.length === 0) return

    event.preventDefault()
    closingWindows.add(window.webContents.id)
    if (closeRequested) return
    closeRequested = true
    for (const operation of ownedCopies) operation.controller.abort()
    void Promise.all(ownedCopies.map((operation) => operation.finished)).then(() => window.close())
  })
  window.on('closed', () => {
    closingWindows.delete(window.webContents.id)
    for (const operation of activeCopies.values()) {
      if (operation.ownerId === window.webContents.id) operation.controller.abort()
    }
  })

  if (app.isPackaged) {
    void window.loadFile(join(currentDirectory, '../renderer/index.html'))
  } else {
    void window.loadURL('http://localhost:5173')
  }
}

function registerIpcHandlers() {
  if (process.platform === 'win32') app.setAppUserModelId(applicationId)
  ipcMain.handle('app:get-version', (event) => {
    if (!isTrustedSender(event)) {
      throw new Error('This request did not come from the launcher window.')
    }
    return app.getVersion()
  })
  registerHandler('app:open-ppsspp-website', async () => {
    await shell.openExternal('https://www.ppsspp.org/')
  })
  registerHandler('config:get', async () => {
    const snapshot = await configManager.loadSnapshot()
    const notice = [snapshot.notice, applicationWarning].filter(Boolean).join(' ')
    applicationWarning = null
    return { ...snapshot, notice: notice || null }
  })

  registerHandler('config:save-preferences', async (_event, preferences) => {
    const currentConfiguration = await configManager.getConfiguration()
    const validatedPreferences = configManager.validatePreferences(preferences)
    try {
      applyApplicationPreferences(validatedPreferences.application)
      const configuration = await configManager.updatePreferences(validatedPreferences)
      applicationWarning = null
      return configuration
    } catch (error) {
      try {
        applyApplicationPreferences(currentConfiguration.application)
      } catch (rollbackError) {
        throw new ConfigManagerError(
          'preference_rollback_failed',
          'Settings could not be saved and Windows could not restore the previous startup preference.',
          { cause: rollbackError },
        )
      }
      throw error
    }
  })

  registerHandler('config:reset', async () => {
    const currentConfiguration = await configManager.getConfiguration()
    try {
      applyApplicationPreferences({
        launchAtStartup: false,
        closeBehavior: 'quit',
        theme: 'light',
      })
      const outcome = await configManager.resetConfiguration()
      applicationWarning = null
      return outcome
    } catch (error) {
      try {
        applyApplicationPreferences(currentConfiguration.application)
      } catch (rollbackError) {
        throw new ConfigManagerError(
          'preference_rollback_failed',
          'Settings could not be reset and Windows could not restore the previous startup preference.',
          { cause: rollbackError },
        )
      }
      throw error
    }
  })

  registerHandler('config:restore', async () => {
    const outcome = await configManager.restoreLastBackup()
    applyApplicationPreferences(outcome.configuration.application)
    applicationWarning = null
    return outcome
  })

  registerHandler('game-status:refresh', async () => gameStatusManager.refresh())

  registerHandler('config:set-import-mode', async (_event, mode) => {
    if (!isImportMode(mode)) {
      throw new IsoManagerError('invalid_import_mode', 'Choose a valid ISO import mode.')
    }
    return configManager.updateGame({ importMode: mode })
  })

  const emulatorHandlers = createEmulatorIpcHandlers(configManager, emulatorManager)
  registerHandler('emulator:detect', async () => emulatorHandlers.detect())
  registerHandler('emulator:pick', async (event) => emulatorHandlers.pick(event))
  registerHandler('emulator:launch-game', async () => emulatorHandlers.launchGame())
  registerHandler('emulator:open', async () => emulatorHandlers.openEmulator())
  registerHandler('emulator:controller-settings', async () =>
    emulatorHandlers.openControllerSettings(),
  )

  registerHandler('iso:inspect', async (_event, inputPath) => {
    if (typeof inputPath !== 'string') {
      throw new IsoManagerError('invalid_path', 'Select a valid ISO file path.')
    }
    return inspectIsoFile(inputPath)
  })

  registerHandler('iso:pick', async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      title: 'Select Tekken 6 PSP ISO',
      properties: ['openFile'],
      filters: [{ name: 'PSP disc images', extensions: ['iso', 'cso'] }],
    }
    const selection = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options)
    if (selection.canceled || !selection.filePaths[0]) return null
    return inspectIsoFile(selection.filePaths[0])
  })

  registerHandler('storage:pick', async (event) => {
    const configuration = await configManager.getConfiguration()
    const owner = BrowserWindow.fromWebContents(event.sender)
    const dialogOptions: Electron.OpenDialogOptions = {
      title: 'Choose Tekken 6 storage directory',
      properties: ['openDirectory', 'createDirectory'],
    }
    if (configuration.game.storageDirectory) {
      try {
        await access(configuration.game.storageDirectory)
        const directoryStats = await stat(configuration.game.storageDirectory)
        if (directoryStats.isDirectory()) dialogOptions.defaultPath = configuration.game.storageDirectory
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code
        if (!['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes(code ?? '')) throw error
      }
    }
    const selection = owner
      ? await dialog.showOpenDialog(owner, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions)
    if (selection.canceled || !selection.filePaths[0]) return null
    const storageDirectory = await validateStorageDirectory(selection.filePaths[0])
    await configManager.updateGame({ storageDirectory })
    return storageDirectory
  })

  registerHandler('iso:import', async (event, mode, sourcePath, operationId) => {
    if (!isImportMode(mode)) {
      throw new IsoManagerError('invalid_import_mode', 'Choose a valid ISO import mode.')
    }
    if (
      typeof sourcePath !== 'string' ||
      typeof operationId !== 'string' ||
      !/^[a-zA-Z0-9-]{1,100}$/.test(operationId)
    ) {
      throw new IsoManagerError('invalid_request', 'The ISO import request is invalid.')
    }
    if (mode === 'copy' && closingWindows.has(event.sender.id)) {
      throw new IsoManagerError('window_closing', 'Wait for the current copy to finish cancelling.')
    }
    if (mode === 'copy' && activeCopies.has(operationId)) {
      throw new IsoManagerError('operation_exists', 'An import with this operation ID is already running.')
    }
    if (
      mode === 'copy' &&
      [...activeCopies.values()].some((operation) => operation.ownerId === event.sender.id)
    ) {
      throw new IsoManagerError('copy_in_progress', 'Wait for the current ISO copy to finish.')
    }

    const controller = new AbortController()
    let finish: () => void = () => {}
    let finished = Promise.resolve()
    if (mode === 'copy') {
      finished = new Promise<void>((resolveFinished) => {
        finish = resolveFinished
      })
      activeCopies.set(operationId, {
        ownerId: event.sender.id,
        controller,
        finished,
        finish,
        copyVerified: false,
      })
    }
    try {
      const currentConfiguration = await configManager.getConfiguration()
      const outcome = await prepareImport(
        mode,
        sourcePath,
        currentConfiguration.game.storageDirectory,
        {
          operationId,
          signal: controller.signal,
          onProgress: (progress: CopyProgress) => {
            if (progress.percentage === 100) {
              const operation = activeCopies.get(operationId)
              if (operation) operation.copyVerified = true
            }
            if (!event.sender.isDestroyed()) event.sender.send('iso:copy-progress', progress)
          },
        },
      )

      try {
        await configManager.updateGame({
          isoPath: outcome.iso.path,
          importMode: mode,
        })
      } catch (error) {
        if (mode === 'copy') {
          throw new ConfigManagerError(
            'configuration_write_failed',
            `The ISO was copied to ${outcome.iso.path}, but its location could not be saved.`,
            { cause: error },
          )
        }
        throw error
      }

      return outcome
    } finally {
      if (mode === 'copy') {
        activeCopies.delete(operationId)
        finish()
      }
    }
  })

  registerHandler('iso:cancel-copy', async (event, operationId) => {
    if (typeof operationId !== 'string') {
      throw new IsoManagerError('invalid_request', 'The copy cancellation request is invalid.')
    }
    const operation = activeCopies.get(operationId)
    if (!operation || operation.ownerId !== event.sender.id) {
      throw new IsoManagerError('no_active_copy', 'There is no active copy to cancel.')
    }
    if (operation.copyVerified) {
      throw new IsoManagerError('copy_already_completed', 'The ISO copy is complete and is being registered.')
    }
    operation.controller.abort()
  })
}

app.whenReady().then(async () => {
  configManager = new ConfigManager(join(app.getPath('userData'), 'tekken-6-settings.json'))
  emulatorManager = new EmulatorManager(configManager)
  gameStatusManager = new GameStatusManager(configManager, emulatorManager)
  try {
    const configuration = await configManager.getConfiguration()
    applyApplicationPreferences(configuration.application)
  } catch (error) {
    console.error('[Tekken 6 Launcher] Could not apply saved application preferences:', error)
    applicationWarning =
      error instanceof Error ? error.message : 'Windows could not apply the saved startup preference.'
  }
  registerIpcHandlers()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  isQuitting = true
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
