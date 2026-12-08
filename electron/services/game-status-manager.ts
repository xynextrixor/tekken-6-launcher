import type { GameStatus } from '../../src/types/launcher'
import type { ConfigManager } from './config-manager.ts'
import type { EmulatorManager } from './emulator-manager.ts'
import { inspectIsoFile, validateStorageDirectory } from './iso-manager.ts'

export class GameStatusManager {
  private readonly configuration: ConfigManager
  private readonly emulator: EmulatorManager

  constructor(configuration: ConfigManager, emulator: EmulatorManager) {
    this.configuration = configuration
    this.emulator = emulator
  }

  async refresh(): Promise<GameStatus> {
    const configuration = await this.configuration.getConfiguration()
    const [isoStatus, emulatorStatus, storageStatus] = await Promise.all([
      this.inspectIso(configuration.game.isoPath),
      this.inspectEmulator(),
      this.inspectStorage(configuration.game.storageDirectory),
    ])

    return {
      iso: isoStatus.available ? 'available' : 'missing',
      isoMessage: isoStatus.message,
      emulator: emulatorStatus.available ? 'available' : 'missing',
      emulatorMessage: emulatorStatus.message,
      storage: storageStatus.available ? 'available' : 'missing',
      storageMessage: storageStatus.message,
      launcher: isoStatus.available && emulatorStatus.available ? 'ready' : 'needs-attention',
    }
  }

  private async inspectIso(path: string) {
    if (!path) return { available: false, message: 'No Tekken 6 ISO is registered.' }
    try {
      await inspectIsoFile(path)
      return { available: true, message: 'Tekken 6 disc image is readable.' }
    } catch (error) {
      return {
        available: false,
        message: error instanceof Error ? error.message : 'The Tekken 6 disc image is unavailable.',
      }
    }
  }

  private async inspectEmulator() {
    try {
      const detection = await this.emulator.detectConfigured()
      return {
        available: detection.status === 'found',
        message: detection.message,
      }
    } catch (error) {
      return {
        available: false,
        message: error instanceof Error ? error.message : 'Could not check the PPSSPP installation.',
      }
    }
  }

  private async inspectStorage(path: string) {
    if (!path) return { available: false, message: 'No game storage directory is selected.' }
    try {
      await validateStorageDirectory(path)
      return { available: true, message: 'Game storage directory is accessible.' }
    } catch (error) {
      return {
        available: false,
        message: error instanceof Error ? error.message : 'The game storage directory is unavailable.',
      }
    }
  }
}
