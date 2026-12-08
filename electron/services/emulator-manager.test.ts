import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { ChildProcess, SpawnOptions } from 'node:child_process'
import { ConfigManager } from './config-manager.ts'
import { EmulatorManager, EmulatorManagerError } from './emulator-manager.ts'
import { IsoManagerError } from './iso-manager.ts'

class FakeChildProcess extends EventEmitter {
  pid = 7351
  exitCode: number | null = null
  killed = false
  unrefCalled = false

  unref() {
    this.unrefCalled = true
  }
}

async function createFixture() {
  const root = await mkdtemp(join(tmpdir(), 'tekken-emulator-'))
  const installDirectory = join(root, 'Program Files', 'PPSSPP')
  const gameDirectory = join(root, 'Tekken 6 Games')
  await Promise.all([mkdir(installDirectory, { recursive: true }), mkdir(gameDirectory)])
  const executablePath = join(installDirectory, 'PPSSPPWindows64.exe')
  const isoPath = join(gameDirectory, 'Tekken 6 PSP.iso')
  const iso = Buffer.alloc(64 * 1024)
  iso[16 * 2048] = 1
  iso.write('CD001', 16 * 2048 + 1, 'ascii')
  iso[16 * 2048 + 6] = 1
  await Promise.all([
    writeFile(executablePath, Buffer.from('MZfake executable image')),
    writeFile(isoPath, iso),
  ])
  const configuration = new ConfigManager(join(root, 'settings.json'))
  await configuration.updateGame({ isoPath })
  await configuration.updateEmulator({ executablePath })
  return { root, executablePath, isoPath, configuration }
}

function isEmulatorError(error: unknown, code: string) {
  return error instanceof EmulatorManagerError && error.code === code
}

test('detects unconfigured, missing, invalid, and readable PPSSPP executables', async () => {
  const { root, executablePath, configuration } = await createFixture()
  const manager = new EmulatorManager(configuration)
  const wrongName = join(root, 'other.exe')
  const badHeader = join(root, 'PPSSPPWindows.exe')
  await Promise.all([
    writeFile(wrongName, Buffer.from('MZfake')),
    writeFile(badHeader, Buffer.from('not a PE file')),
  ])

  try {
    assert.equal((await manager.inspectExecutable('')).status, 'not-configured')
    assert.equal((await manager.inspectExecutable(join(root, 'PPSSPPMissing.exe'))).status, 'missing')
    assert.equal((await manager.inspectExecutable(wrongName)).status, 'invalid')
    assert.equal((await manager.inspectExecutable(badHeader)).status, 'invalid')

    const detected = await manager.inspectExecutable(executablePath)
    assert.equal(detected.status, 'found')
    assert.match(detected.message, /not been tested/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('selects and persists only a valid PPSSPP executable', async () => {
  const { root, executablePath, configuration } = await createFixture()
  const manager = new EmulatorManager(configuration)
  const invalidPath = join(root, 'not-ppsspp.exe')
  await writeFile(invalidPath, Buffer.from('MZinvalid'))

  try {
    const invalid = await manager.selectExecutable(invalidPath)
    assert.equal(invalid.status, 'invalid')
    assert.equal((await configuration.getConfiguration()).emulator.executablePath, executablePath)

    await configuration.updateEmulator({ executablePath: '' })
    const selected = await manager.selectExecutable(executablePath)
    assert.equal(selected.status, 'found')
    assert.equal(
      (await new ConfigManager(join(root, 'settings.json')).getConfiguration()).emulator.executablePath,
      executablePath,
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('launches Tekken 6 with one unquoted ISO argument and safe detached spawn options', async () => {
  const { root, executablePath, isoPath, configuration } = await createFixture()
  const child = new FakeChildProcess()
  const calls: { command: string; args: string[]; options: SpawnOptions }[] = []
  const spawnProcess = ((
    command: string,
    args: string[],
    options: SpawnOptions,
  ) => {
    calls.push({ command, args, options })
    queueMicrotask(() => child.emit('spawn'))
    return child
  }) as unknown as typeof import('node:child_process').spawn
  const manager = new EmulatorManager(configuration, spawnProcess)

  try {
    const outcome = await manager.launchTekken6()
    assert.equal(outcome.pid, child.pid)
    assert.match(outcome.message, /playability have not been verified/)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].command, executablePath)
    assert.deepEqual(calls[0].args, [isoPath])
    assert.equal(calls[0].options.shell, false)
    assert.equal(calls[0].options.detached, true)
    assert.equal(calls[0].options.stdio, 'ignore')
    assert.equal(child.unrefCalled, true)

    await assert.rejects(manager.launchTekken6(), (error) =>
      isEmulatorError(error, 'emulator_already_running'),
    )
    assert.equal(calls.length, 1)
  } finally {
    child.exitCode = 0
    child.emit('exit', 0, null)
    await rm(root, { recursive: true, force: true })
  }
})

test('reports missing ISO and rejects a process that fails to spawn', async () => {
  const { root, executablePath, configuration } = await createFixture()
  const missingEmulatorConfiguration = new ConfigManager(join(root, 'missing-emulator-settings.json'))
  await missingEmulatorConfiguration.updateEmulator({
    executablePath: join(root, 'PPSSPPWindows64-missing.exe'),
  })
  await assert.rejects(
    new EmulatorManager(missingEmulatorConfiguration).launchTekken6(),
    (error) => isEmulatorError(error, 'emulator_missing'),
  )

  const missingIsoConfiguration = new ConfigManager(join(root, 'missing-iso-settings.json'))
  await missingIsoConfiguration.updateEmulator({ executablePath })
  await missingIsoConfiguration.updateGame({ isoPath: join(root, 'Missing Tekken 6.iso') })
  const noIsoManager = new EmulatorManager(missingIsoConfiguration)

  try {
    await assert.rejects(noIsoManager.launchTekken6(), (error) =>
      error instanceof IsoManagerError && error.code === 'file_not_found',
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }

  const secondFixture = await createFixture()
  const failedSpawn = ((
    _command: string,
    _args: string[],
    _options: SpawnOptions,
  ) => {
    const child = new FakeChildProcess()
    queueMicrotask(() => child.emit('error', Object.assign(new Error('spawn denied'), { code: 'EACCES' })))
    return child
  }) as unknown as typeof import('node:child_process').spawn

  try {
    await assert.rejects(
      new EmulatorManager(secondFixture.configuration, failedSpawn).launchTekken6(),
      (error) => isEmulatorError(error, 'launch_failed'),
    )
  } finally {
    await rm(secondFixture.root, { recursive: true, force: true })
  }
})

test('opens PPSSPP without game arguments for controller configuration', async () => {
  const { root, executablePath, configuration } = await createFixture()
  const child = new FakeChildProcess()
  let launchArgs: string[] = []
  const spawnProcess = ((
    command: string,
    args: string[],
    _options: SpawnOptions,
  ) => {
    assert.equal(command, executablePath)
    launchArgs = args
    queueMicrotask(() => child.emit('spawn'))
    return child
  }) as unknown as typeof import('node:child_process').spawn

  try {
    const manager = new EmulatorManager(configuration, spawnProcess)
    await manager.openControllerSettings()
    assert.deepEqual(launchArgs, [])
  } finally {
    child.exitCode = 0
    child.emit('exit', 0, null)
    await rm(root, { recursive: true, force: true })
  }
})
