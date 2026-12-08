import { contextBridge, ipcRenderer } from 'electron'
import type {
  ConfigurationOperationOutcome,
  ConfigurationSnapshot,
  CopyProgress,
  DesktopBridge,
  DesktopResult,
  EmulatorDetection,
  GameConfiguration,
  GameStatus,
  LauncherPreferences,
  LaunchOutcome,
  ImportMode,
  ImportOutcome,
  IsoSelection,
  RestoreConfigurationOutcome,
} from '../src/types/launcher'

const bridge: DesktopBridge = {
  getAppVersion: () => ipcRenderer.invoke('app:get-version') as Promise<string>,
  openOfficialPpssppWebsite: () =>
    ipcRenderer.invoke('app:open-ppsspp-website') as Promise<DesktopResult<void>>,
  getConfiguration: () =>
    ipcRenderer.invoke('config:get') as Promise<DesktopResult<ConfigurationSnapshot>>,
  savePreferences: (preferences: LauncherPreferences) =>
    ipcRenderer.invoke('config:save-preferences', preferences) as Promise<
      DesktopResult<GameConfiguration>
    >,
  resetConfiguration: () =>
    ipcRenderer.invoke('config:reset') as Promise<DesktopResult<ConfigurationOperationOutcome>>,
  restoreConfiguration: () =>
    ipcRenderer.invoke('config:restore') as Promise<DesktopResult<RestoreConfigurationOutcome>>,
  getGameStatus: () =>
    ipcRenderer.invoke('game-status:refresh') as Promise<DesktopResult<GameStatus>>,
  saveImportMode: (mode) =>
    ipcRenderer.invoke('config:set-import-mode', mode) as Promise<DesktopResult<GameConfiguration>>,
  inspectIso: (path) =>
    ipcRenderer.invoke('iso:inspect', path) as Promise<DesktopResult<IsoSelection>>,
  pickIso: () =>
    ipcRenderer.invoke('iso:pick') as Promise<DesktopResult<IsoSelection | null>>,
  pickStorageDirectory: () =>
    ipcRenderer.invoke('storage:pick') as Promise<DesktopResult<string | null>>,
  detectEmulator: () =>
    ipcRenderer.invoke('emulator:detect') as Promise<DesktopResult<EmulatorDetection>>,
  pickEmulator: () =>
    ipcRenderer.invoke('emulator:pick') as Promise<DesktopResult<EmulatorDetection | null>>,
  openEmulator: () =>
    ipcRenderer.invoke('emulator:open') as Promise<DesktopResult<LaunchOutcome>>,
  openControllerSettings: () =>
    ipcRenderer.invoke('emulator:controller-settings') as Promise<DesktopResult<LaunchOutcome>>,
  launchTekken6: () =>
    ipcRenderer.invoke('emulator:launch-game') as Promise<DesktopResult<LaunchOutcome>>,
  importIso: (mode: ImportMode, sourcePath: string, operationId: string) =>
    ipcRenderer.invoke('iso:import', mode, sourcePath, operationId) as Promise<
      DesktopResult<ImportOutcome>
    >,
  cancelCopy: (operationId: string) =>
    ipcRenderer.invoke('iso:cancel-copy', operationId) as Promise<DesktopResult<void>>,
  onCopyProgress: (callback: (progress: CopyProgress) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: CopyProgress) => {
      callback(progress)
    }
    ipcRenderer.on('iso:copy-progress', listener)
    return () => ipcRenderer.removeListener('iso:copy-progress', listener)
  },
}

contextBridge.exposeInMainWorld('tekkenLauncher', bridge)
