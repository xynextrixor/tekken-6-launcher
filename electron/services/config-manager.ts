import { randomUUID } from 'node:crypto'
import { constants as fsConstants } from 'node:fs'
import { copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type {
  ApplicationPreferences,
  GameConfiguration,
  GraphicsBackend,
  GraphicsPreferences,
  GraphicsResolution,
  ImportMode,
  LauncherPreferences,
} from '../../src/types/launcher'

export class ConfigManagerError extends Error {
  readonly code: string

  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options)
    this.code = code
    this.name = 'ConfigManagerError'
  }
}

const defaultConfiguration: GameConfiguration = {
  game: {
    name: 'Tekken 6',
    platform: 'PSP',
    isoPath: '',
    storageDirectory: '',
    importMode: 'existing',
  },
  emulator: {
    executablePath: '',
  },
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
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isImportMode(value: unknown): value is ImportMode {
  return value === 'existing' || value === 'copy'
}

const graphicsResolutions: readonly GraphicsResolution[] = ['1x', '2x', '3x', '4x', '5x', '6x']
const graphicsBackends: readonly GraphicsBackend[] = [
  'automatic',
  'vulkan',
  'direct3d11',
  'opengl',
]

function isGraphicsResolution(value: unknown): value is GraphicsResolution {
  return typeof value === 'string' && (graphicsResolutions as readonly string[]).includes(value)
}

function isGraphicsBackend(value: unknown): value is GraphicsBackend {
  return typeof value === 'string' && (graphicsBackends as readonly string[]).includes(value)
}

function parseGraphics(value: unknown): GraphicsPreferences {
  if (!isRecord(value)) {
    throw new ConfigManagerError('invalid_configuration', 'Saved graphics preferences are invalid.')
  }

  if (
    !isGraphicsResolution(value.resolution) ||
    typeof value.fullscreen !== 'boolean' ||
    typeof value.vsync !== 'boolean' ||
    !isGraphicsBackend(value.backend)
  ) {
    throw new ConfigManagerError('invalid_configuration', 'Saved graphics preferences are invalid.')
  }

  return {
    resolution: value.resolution,
    fullscreen: value.fullscreen,
    vsync: value.vsync,
    backend: value.backend,
  }
}

function parseApplication(value: unknown): ApplicationPreferences {
  if (!isRecord(value)) {
    throw new ConfigManagerError('invalid_configuration', 'Saved application preferences are invalid.')
  }

  const closeBehavior = value.closeBehavior
  const theme = value.theme
  if (
    typeof value.launchAtStartup !== 'boolean' ||
    (closeBehavior !== 'quit' && closeBehavior !== 'minimize') ||
    (theme !== 'light' && theme !== 'dark')
  ) {
    throw new ConfigManagerError('invalid_configuration', 'Saved application preferences are invalid.')
  }

  return {
    launchAtStartup: value.launchAtStartup,
    closeBehavior,
    theme,
  }
}

function parseConfiguration(value: unknown): GameConfiguration {
  if (!isRecord(value) || !isRecord(value.game)) {
    throw new ConfigManagerError('invalid_configuration', 'Saved Tekken 6 settings are invalid.')
  }

  const game = value.game
  if (
    typeof game.isoPath !== 'string' ||
    typeof game.storageDirectory !== 'string' ||
    !isImportMode(game.importMode)
  ) {
    throw new ConfigManagerError('invalid_configuration', 'Saved Tekken 6 settings are invalid.')
  }

  const emulator = value.emulator === undefined ? { executablePath: '' } : value.emulator
  if (!isRecord(emulator) || typeof emulator.executablePath !== 'string') {
    throw new ConfigManagerError('invalid_configuration', 'Saved PPSSPP settings are invalid.')
  }

  const graphics = value.graphics === undefined ? defaultConfiguration.graphics : parseGraphics(value.graphics)
  const application =
    value.application === undefined
      ? defaultConfiguration.application
      : parseApplication(value.application)

  return {
    ...value,
    game: {
      ...game,
      name: 'Tekken 6',
      platform: 'PSP',
      isoPath: game.isoPath,
      storageDirectory: game.storageDirectory,
      importMode: game.importMode,
    },
    emulator: {
      ...emulator,
      executablePath: emulator.executablePath,
    },
    graphics: {
      ...(isRecord(value.graphics) ? value.graphics : defaultConfiguration.graphics),
      ...graphics,
    },
    application: {
      ...(isRecord(value.application) ? value.application : defaultConfiguration.application),
      ...application,
    },
  }
}

function isMissingFile(error: unknown) {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}

export class ConfigManager {
  private writeQueue: Promise<void> = Promise.resolve()
  private readonly filePath: string
  private recoveryNotice: string | null = null

  constructor(filePath: string) {
    this.filePath = filePath
  }

  async getConfiguration(): Promise<GameConfiguration> {
    let contents: string
    try {
      contents = await readFile(this.filePath, 'utf8')
    } catch (error) {
      if (isMissingFile(error)) return structuredClone(defaultConfiguration)
      throw new ConfigManagerError('configuration_read_failed', 'Could not read Tekken 6 settings.', {
        cause: error,
      })
    }

    try {
      return parseConfiguration(JSON.parse(contents))
    } catch (error) {
      const backupPath = await this.createBackup('corrupt')
      if (!backupPath) {
        throw new ConfigManagerError(
          'configuration_recovery_failed',
          'Saved settings are invalid and could not be backed up. No changes were made.',
          { cause: error },
        )
      }

      try {
        await this.writeConfiguration(defaultConfiguration)
      } catch (writeError) {
        throw new ConfigManagerError(
          'configuration_recovery_failed',
          'Saved settings are invalid. A backup was preserved, but defaults could not be saved.',
          { cause: writeError },
        )
      }

      this.recoveryNotice = `Invalid settings were backed up to ${backupPath}; safe defaults are now active.`
      console.warn('[Tekken 6 Launcher] Recovered invalid settings:', backupPath)
      return structuredClone(defaultConfiguration)
    }
  }

  async loadSnapshot() {
    const configuration = await this.getConfiguration()
    const notice = this.recoveryNotice
    this.recoveryNotice = null
    return {
      configuration,
      notice,
      canRestoreBackup: await this.hasValidBackup(),
    }
  }

  async updateGame(update: Partial<GameConfiguration['game']>): Promise<GameConfiguration> {
    return this.enqueueUpdate((current) => ({
      ...current,
      game: { ...current.game, ...update },
    }))
  }

  async updateEmulator(update: Partial<GameConfiguration['emulator']>): Promise<GameConfiguration> {
    return this.enqueueUpdate((current) => ({
      ...current,
      emulator: { ...current.emulator, ...update },
    }))
  }

  async updatePreferences(input: unknown): Promise<GameConfiguration> {
    const preferences = this.validatePreferences(input)

    return this.enqueueUpdate((current) => ({
      ...current,
      graphics: { ...current.graphics, ...preferences.graphics },
      application: { ...current.application, ...preferences.application },
    }))
  }

  validatePreferences(input: unknown): LauncherPreferences {
    if (!isRecord(input)) {
      throw new ConfigManagerError('invalid_settings', 'The submitted preferences are invalid.')
    }

    try {
      return {
        graphics: parseGraphics(input.graphics),
        application: parseApplication(input.application),
      }
    } catch (error) {
      if (error instanceof ConfigManagerError) {
        const message = error.message.replace(/^Saved /, '')
        throw new ConfigManagerError('invalid_settings', message, { cause: error })
      }
      throw error
    }
  }

  async resetConfiguration() {
    return this.enqueueOperation(async () => {
      const backupPath = await this.createBackup('backup')
      await this.writeConfiguration(defaultConfiguration)
      this.recoveryNotice = null
      return {
        configuration: structuredClone(defaultConfiguration),
        backupPath,
      }
    })
  }

  async restoreLastBackup() {
    return this.enqueueOperation(async () => {
      const backup = await this.findLatestValidBackup()
      if (!backup) {
        throw new ConfigManagerError('backup_not_found', 'No valid settings backup is available to restore.')
      }

      const backupPath = await this.createBackup('backup')
      await this.writeConfiguration(backup.configuration)
      this.recoveryNotice = null
      return {
        configuration: backup.configuration,
        backupPath,
        restoredFrom: backup.path,
      }
    })
  }

  private async hasValidBackup() {
    return (await this.findLatestValidBackup()) !== null
  }

  private async findLatestValidBackup(): Promise<{ path: string; configuration: GameConfiguration } | null> {
    let fileNames: string[]
    try {
      fileNames = await readdir(dirname(this.filePath))
    } catch (error) {
      if (isMissingFile(error)) return null
      throw new ConfigManagerError('backup_read_failed', 'Could not inspect settings backups.', {
        cause: error,
      })
    }

    const backupNames = fileNames.filter((name) =>
      /^tekken-6-settings-backup-\d+-[0-9a-f-]+\.json$/i.test(name),
    )
    const backups: { path: string; modifiedAt: number }[] = []
    for (const name of backupNames) {
      const path = join(dirname(this.filePath), name)
      try {
        backups.push({ path, modifiedAt: (await stat(path)).mtimeMs })
      } catch (error) {
        if (isMissingFile(error)) continue
        throw new ConfigManagerError('backup_read_failed', 'Could not inspect a settings backup.', {
          cause: error,
        })
      }
    }

    for (const backup of backups.sort((left, right) => right.modifiedAt - left.modifiedAt)) {
      let contents: string
      try {
        contents = await readFile(backup.path, 'utf8')
      } catch (error) {
        if (isMissingFile(error)) continue
        throw new ConfigManagerError('backup_read_failed', 'Could not read a settings backup.', {
          cause: error,
        })
      }

      let parsed: unknown
      try {
        parsed = JSON.parse(contents)
      } catch {
        continue
      }

      try {
        return { path: backup.path, configuration: parseConfiguration(parsed) }
      } catch (error) {
        if (error instanceof ConfigManagerError && error.code === 'invalid_configuration') continue
        throw error
      }
    }
    return null
  }

  private async createBackup(kind: 'backup' | 'corrupt') {
    let fileStats: Awaited<ReturnType<typeof stat>>
    try {
      fileStats = await stat(this.filePath)
    } catch (error) {
      if (isMissingFile(error)) return null
      throw new ConfigManagerError('configuration_backup_failed', 'Could not access settings to back them up.', {
        cause: error,
      })
    }
    if (!fileStats.isFile()) {
      throw new ConfigManagerError('configuration_backup_failed', 'The settings path is not a regular file.')
    }

    const backupPath = join(
      dirname(this.filePath),
      `tekken-6-settings-${kind}-${Date.now()}-${randomUUID()}.json`,
    )
    try {
      await copyFile(this.filePath, backupPath, fsConstants.COPYFILE_EXCL)
      return backupPath
    } catch (error) {
      throw new ConfigManagerError('configuration_backup_failed', 'Could not create a settings backup.', {
        cause: error,
      })
    }
  }

  private enqueueUpdate(
    update: (configuration: GameConfiguration) => GameConfiguration,
  ): Promise<GameConfiguration> {
    return this.enqueueOperation(async () => {
      const current = await this.getConfiguration()
      const next = parseConfiguration(update(current))
      await this.writeConfiguration(next)
      return next
    })
  }

  private enqueueOperation<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.writeQueue.then(operation)
    this.writeQueue = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }

  private async writeConfiguration(configuration: GameConfiguration) {
    const temporaryPath = join(dirname(this.filePath), `.tekken-6-settings-${randomUUID()}.tmp`)

    try {
      await mkdir(dirname(this.filePath), { recursive: true })
      await writeFile(temporaryPath, `${JSON.stringify(configuration, null, 2)}\n`, {
        encoding: 'utf8',
        flag: 'wx',
      })
      await rename(temporaryPath, this.filePath)
    } catch (error) {
      try {
        await rm(temporaryPath, { force: true })
      } catch (cleanupError) {
        throw new ConfigManagerError(
          'configuration_write_failed',
          'Could not save settings or clean up the temporary settings file.',
          { cause: cleanupError },
        )
      }
      throw new ConfigManagerError('configuration_write_failed', 'Could not save Tekken 6 settings.', {
        cause: error,
      })
    }
  }
}
