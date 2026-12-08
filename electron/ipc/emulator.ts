import { BrowserWindow, dialog, type IpcMainInvokeEvent } from 'electron'
import type { ConfigManager } from '../services/config-manager'
import type { EmulatorManager } from '../services/emulator-manager'

export function createEmulatorIpcHandlers(
  configuration: ConfigManager,
  emulatorManager: EmulatorManager,
) {
  return {
    detect: () => emulatorManager.detectConfigured(),

    pick: async (event: IpcMainInvokeEvent) => {
      const currentConfiguration = await configuration.getConfiguration()
      const owner = BrowserWindow.fromWebContents(event.sender)
      const options: Electron.OpenDialogOptions = {
        title: 'Select PPSSPP for Windows',
        properties: ['openFile'],
        filters: [{ name: 'PPSSPP Windows application', extensions: ['exe'] }],
      }
      if (currentConfiguration.emulator.executablePath) {
        options.defaultPath = currentConfiguration.emulator.executablePath
      }

      const selection = owner
        ? await dialog.showOpenDialog(owner, options)
        : await dialog.showOpenDialog(options)
      if (selection.canceled || !selection.filePaths[0]) return null

      return emulatorManager.selectExecutable(selection.filePaths[0])
    },

    launchGame: () => emulatorManager.launchTekken6(),
    openEmulator: () => emulatorManager.openEmulator(),
    openControllerSettings: () => emulatorManager.openControllerSettings(),
  }
}
