import { spawn, type ChildProcess } from 'node:child_process'
import { constants } from 'node:fs'
import { access, open, stat } from 'node:fs/promises'
import { basename, extname, isAbsolute, resolve } from 'node:path'
import type { EmulatorDetection, LaunchOutcome } from '../../src/types/launcher'
import type { ConfigManager } from './config-manager.ts'
import { inspectIsoFile, IsoManagerError } from './iso-manager.ts'

export class EmulatorManagerError extends Error {
  readonly code: string

  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options)
    this.code = code
    this.name = 'EmulatorManagerError'
  }
}

const invalidDetection = (path: string, message: string): EmulatorDetection => ({
  status: 'invalid',
  path,
  message,
})

export class EmulatorManager {
  private launchPending = false
  private runningProcess: ChildProcess | null = null
  private readonly configuration: ConfigManager
  private readonly spawnProcess: typeof spawn

  constructor(
    configuration: ConfigManager,
    spawnProcess: typeof spawn = spawn,
  ) {
    this.configuration = configuration
    this.spawnProcess = spawnProcess
  }

  async inspectExecutable(inputPath: string): Promise<EmulatorDetection> {
    if (typeof inputPath !== 'string' || inputPath.trim().length === 0) {
      return {
        status: 'not-configured',
        path: '',
        message: 'PPSSPP is not configured.',
      }
    }

    if (!isAbsolute(inputPath)) {
      return invalidDetection(inputPath, 'Choose an absolute path to the PPSSPP Windows executable.')
    }

    const executablePath = resolve(inputPath)
    const executableName = basename(executablePath)
    if (
      extname(executablePath).toLowerCase() !== '.exe' ||
      !/^ppsspp(?:[a-z0-9._ -]*)\.exe$/i.test(executableName)
    ) {
      return invalidDetection(
        executablePath,
        'The selected file does not appear to be a compatible PPSSPP Windows executable.',
      )
    }

    try {
      const executableStats = await stat(executablePath)
      if (!executableStats.isFile()) {
        return invalidDetection(executablePath, 'The PPSSPP path is not a regular file.')
      }

      await access(executablePath, constants.R_OK)
      const file = await open(executablePath, 'r')
      let header: Buffer
      try {
        header = Buffer.alloc(2)
        const { bytesRead } = await file.read(header, 0, header.length, 0)
        if (bytesRead !== 2 || header.toString('ascii') !== 'MZ') {
          return invalidDetection(
            executablePath,
            'The selected file is not a readable Windows executable.',
          )
        }
      } finally {
        await file.close()
      }

      return {
        status: 'found',
        path: executablePath,
        message: 'PPSSPP executable found. Launch behavior has not been tested yet.',
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === 'ENOENT' || code === 'ENOTDIR') {
        return {
          status: 'missing',
          path: executablePath,
          message: 'The configured PPSSPP executable could not be found.',
        }
      }
      if (code === 'EACCES' || code === 'EPERM') {
        return invalidDetection(executablePath, 'Windows denied access to the selected executable.')
      }
      return invalidDetection(
        executablePath,
        error instanceof Error ? `Could not inspect the PPSSPP executable: ${error.message}` : 'Could not inspect the PPSSPP executable.',
      )
    }
  }

  async detectConfigured(): Promise<EmulatorDetection> {
    const configuration = await this.configuration.getConfiguration()
    return this.inspectExecutable(configuration.emulator.executablePath)
  }

  async selectExecutable(path: string): Promise<EmulatorDetection> {
    const detection = await this.inspectExecutable(path)
    if (detection.status === 'found') {
      await this.configuration.updateEmulator({ executablePath: detection.path })
    }
    return detection
  }

  async launchTekken6(): Promise<LaunchOutcome> {
    const configuration = await this.configuration.getConfiguration()
    const executablePath = await this.requireExecutable(configuration.emulator.executablePath)
    const iso = await inspectIsoFile(configuration.game.isoPath)
    return this.launchDetached(executablePath, [iso.path])
  }

  async openEmulator(): Promise<LaunchOutcome> {
    const configuration = await this.configuration.getConfiguration()
    const executablePath = await this.requireExecutable(configuration.emulator.executablePath)
    return this.launchDetached(executablePath, [])
  }

  async openControllerSettings(): Promise<LaunchOutcome> {
    return this.openEmulator()
  }

  private async requireExecutable(path: string) {
    const detection = await this.inspectExecutable(path)
    if (detection.status !== 'found') {
      throw new EmulatorManagerError(`emulator_${detection.status.replaceAll('-', '_')}`, detection.message)
    }
    return detection.path
  }

  private async launchDetached(executablePath: string, args: string[]): Promise<LaunchOutcome> {
    if (this.launchPending) {
      throw new EmulatorManagerError('launch_in_progress', 'A PPSSPP launch request is already in progress.')
    }
    if (this.runningProcess && this.runningProcess.exitCode === null && !this.runningProcess.killed) {
      throw new EmulatorManagerError('emulator_already_running', 'PPSSPP is already running.')
    }
    this.runningProcess = null
    this.launchPending = true

    let child: ChildProcess | undefined
    try {
      child = this.spawnProcess(executablePath, args, {
        detached: true,
        stdio: 'ignore',
        shell: false,
        windowsHide: true,
      })
      this.runningProcess = child
      let spawned = false
      child.on('error', (error) => {
        if (spawned) console.error('[Tekken 6 Launcher] PPSSPP process error:', error)
      })
      child.once('exit', () => {
        if (this.runningProcess === child) this.runningProcess = null
      })

      await new Promise<void>((resolveSpawn, rejectSpawn) => {
        const handleSpawn = () => {
          spawned = true
          child?.removeListener('error', handleError)
          resolveSpawn()
        }
        const handleError = (error: Error) => {
          child?.removeListener('spawn', handleSpawn)
          rejectSpawn(error)
        }
        child?.once('spawn', handleSpawn)
        child?.once('error', handleError)
      })

      if (typeof child.pid !== 'number') {
        throw new EmulatorManagerError('launch_failed', 'PPSSPP started without a process ID.')
      }
      child.unref()
      return {
        pid: child.pid,
        message: 'PPSSPP process started. Tekken 6 loading and playability have not been verified.',
      }
    } catch (error) {
      if (this.runningProcess === child) this.runningProcess = null
      if (error instanceof EmulatorManagerError || error instanceof IsoManagerError) throw error
      const details = error instanceof Error ? error.message : 'Unknown Windows process error.'
      throw new EmulatorManagerError(
        'launch_failed',
        `Could not start PPSSPP. Check that the selected executable is valid and accessible. ${details}`,
        { cause: error },
      )
    } finally {
      this.launchPending = false
    }
  }
}
