export type AppPage = 'setup' | 'dashboard' | 'import' | 'settings' | 'about'

export type GraphicsResolution = '1x' | '2x' | '3x' | '4x' | '5x' | '6x'
export type GraphicsBackend = 'automatic' | 'vulkan' | 'direct3d11' | 'opengl'
export type ThemePreference = 'light' | 'dark'
export type CloseBehavior = 'quit' | 'minimize'

export interface GraphicsPreferences {
  resolution: GraphicsResolution
  fullscreen: boolean
  vsync: boolean
  backend: GraphicsBackend
}

export interface ApplicationPreferences {
  launchAtStartup: boolean
  closeBehavior: CloseBehavior
  theme: ThemePreference
}

export interface IsoSelection {
  path: string
  name: string
  size: number
  modifiedAt: number
}

export type ImportMode = 'existing' | 'copy'

export type ImportStatus =
  | 'no-iso-selected'
  | 'iso-selected'
  | 'validating'
  | 'ready-to-import'
  | 'copying'
  | 'import-completed'
  | 'import-failed'

export interface GameConfiguration {
  game: {
    name: 'Tekken 6'
    platform: 'PSP'
    isoPath: string
    storageDirectory: string
    importMode: ImportMode
  }
  emulator: {
    executablePath: string
  }
  graphics: GraphicsPreferences
  application: ApplicationPreferences
}

export interface ConfigurationSnapshot {
  configuration: GameConfiguration
  notice: string | null
  canRestoreBackup: boolean
}

export interface ConfigurationOperationOutcome {
  configuration: GameConfiguration
  backupPath: string | null
}

export interface RestoreConfigurationOutcome extends ConfigurationOperationOutcome {
  restoredFrom: string
}

export type AvailabilityStatus = 'available' | 'missing'

export interface GameStatus {
  iso: AvailabilityStatus
  isoMessage: string
  emulator: AvailabilityStatus
  emulatorMessage: string
  storage: AvailabilityStatus
  storageMessage: string
  launcher: 'ready' | 'needs-attention'
}

export interface LauncherPreferences {
  graphics: GraphicsPreferences
  application: ApplicationPreferences
}

export type EmulatorDetectionStatus = 'not-configured' | 'found' | 'missing' | 'invalid'

export interface EmulatorDetection {
  status: EmulatorDetectionStatus
  path: string
  message: string
}

export type LaunchStatus =
  | 'idle'
  | 'checking-emulator'
  | 'checking-game-iso'
  | 'ready-to-launch'
  | 'launching'
  | 'emulator-started'
  | 'launch-failed'

export interface LaunchOutcome {
  pid: number
  message: string
}

export interface CopyProgress {
  operationId: string
  copiedBytes: number
  totalBytes: number
  percentage: number
}

export interface ImportOutcome {
  mode: ImportMode
  iso: IsoSelection
}

export interface DesktopError {
  code: string
  message: string
}

export type DesktopResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: DesktopError }

export interface DesktopBridge {
  getAppVersion: () => Promise<string>
  openOfficialPpssppWebsite: () => Promise<DesktopResult<void>>
  getConfiguration: () => Promise<DesktopResult<ConfigurationSnapshot>>
  savePreferences: (preferences: LauncherPreferences) => Promise<DesktopResult<GameConfiguration>>
  resetConfiguration: () => Promise<DesktopResult<ConfigurationOperationOutcome>>
  restoreConfiguration: () => Promise<DesktopResult<RestoreConfigurationOutcome>>
  getGameStatus: () => Promise<DesktopResult<GameStatus>>
  saveImportMode: (mode: ImportMode) => Promise<DesktopResult<GameConfiguration>>
  inspectIso: (path: string) => Promise<DesktopResult<IsoSelection>>
  pickIso: () => Promise<DesktopResult<IsoSelection | null>>
  pickStorageDirectory: () => Promise<DesktopResult<string | null>>
  detectEmulator: () => Promise<DesktopResult<EmulatorDetection>>
  pickEmulator: () => Promise<DesktopResult<EmulatorDetection | null>>
  openEmulator: () => Promise<DesktopResult<LaunchOutcome>>
  openControllerSettings: () => Promise<DesktopResult<LaunchOutcome>>
  launchTekken6: () => Promise<DesktopResult<LaunchOutcome>>
  importIso: (mode: ImportMode, sourcePath: string, operationId: string) => Promise<DesktopResult<ImportOutcome>>
  cancelCopy: (operationId: string) => Promise<DesktopResult<void>>
  onCopyProgress: (callback: (progress: CopyProgress) => void) => () => void
}
