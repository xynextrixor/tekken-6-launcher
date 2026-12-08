import { create } from 'zustand'
import type {
  AppPage,
  ApplicationPreferences,
  CopyProgress,
  EmulatorDetection,
  GameStatus,
  GraphicsPreferences,
  ImportMode,
  ImportStatus,
  IsoSelection,
  LaunchStatus,
} from '../types/launcher'

interface LauncherState {
  currentPage: AppPage
  iso: IsoSelection | null
  emulatorPath: string
  emulatorDetection: EmulatorDetection
  storageDirectory: string
  importMode: ImportMode
  graphics: GraphicsPreferences
  application: ApplicationPreferences
  gameStatus: GameStatus | null
  configurationNotice: string
  canRestoreBackup: boolean
  importStatus: ImportStatus
  importError: string
  copyProgress: CopyProgress | null
  activeOperationId: string
  launchStatus: LaunchStatus
  launchError: string
  launchProcessId: number | null
  navigate: (page: AppPage) => void
  selectIso: (iso: IsoSelection | null) => void
  setEmulatorPath: (path: string) => void
  setEmulatorDetection: (detection: EmulatorDetection) => void
  setStorageDirectory: (path: string) => void
  setImportMode: (mode: ImportMode) => void
  setImportStatus: (status: ImportStatus) => void
  setImportError: (message: string) => void
  setCopyProgress: (progress: CopyProgress | null) => void
  setActiveOperationId: (operationId: string) => void
  setLaunchStatus: (status: LaunchStatus) => void
  setLaunchError: (message: string) => void
  setLaunchProcessId: (pid: number | null) => void
  setPreferences: (graphics: GraphicsPreferences, application: ApplicationPreferences) => void
  setGameStatus: (status: GameStatus | null) => void
  setConfigurationNotice: (notice: string) => void
  setCanRestoreBackup: (canRestore: boolean) => void
}

export const useLauncherStore = create<LauncherState>((set) => ({
  currentPage: 'setup',
  iso: null,
  emulatorPath: '',
  emulatorDetection: {
    status: 'not-configured',
    path: '',
    message: 'PPSSPP is not configured.',
  },
  storageDirectory: '',
  importMode: 'existing',
  graphics: {
    resolution: '1x',
    fullscreen: false,
    vsync: true,
    backend: 'automatic',
  },
  application: {
    launchAtStartup: false,
    closeBehavior: 'quit',
    theme: 'light',
  },
  gameStatus: null,
  configurationNotice: '',
  canRestoreBackup: false,
  importStatus: 'no-iso-selected',
  importError: '',
  copyProgress: null,
  activeOperationId: '',
  launchStatus: 'idle',
  launchError: '',
  launchProcessId: null,
  navigate: (currentPage) => set({ currentPage }),
  selectIso: (iso) => set({ iso }),
  setEmulatorPath: (emulatorPath) => set({ emulatorPath }),
  setEmulatorDetection: (emulatorDetection) => set({ emulatorDetection }),
  setStorageDirectory: (storageDirectory) => set({ storageDirectory }),
  setImportMode: (importMode) => set({ importMode }),
  setImportStatus: (importStatus) => set({ importStatus }),
  setImportError: (importError) => set({ importError }),
  setCopyProgress: (copyProgress) => set({ copyProgress }),
  setActiveOperationId: (activeOperationId) => set({ activeOperationId }),
  setLaunchStatus: (launchStatus) => set({ launchStatus }),
  setLaunchError: (launchError) => set({ launchError }),
  setLaunchProcessId: (launchProcessId) => set({ launchProcessId }),
  setPreferences: (graphics, application) => set({ graphics, application }),
  setGameStatus: (gameStatus) => set({ gameStatus }),
  setConfigurationNotice: (configurationNotice) => set({ configurationNotice }),
  setCanRestoreBackup: (canRestoreBackup) => set({ canRestoreBackup }),
}))
