import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { ConfigManager } from './config-manager.ts'

test('configuration defaults to Tekken 6 and persists across manager instances', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tekken-config-'))
  const configPath = join(directory, 'settings.json')

  try {
    const firstManager = new ConfigManager(configPath)
    assert.deepEqual(await firstManager.getConfiguration(), {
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
    })

    await firstManager.updateGame({
      isoPath: 'C:\\Games\\Tekken 6.iso',
      storageDirectory: 'C:\\Games',
      importMode: 'copy',
    })
    await firstManager.updateEmulator({
      executablePath: 'C:\\Program Files\\PPSSPP\\PPSSPPWindows64.exe',
    })
    await firstManager.updatePreferences({
      graphics: {
        resolution: '6x',
        fullscreen: true,
        vsync: false,
        backend: 'vulkan',
      },
      application: {
        launchAtStartup: true,
        closeBehavior: 'minimize',
        theme: 'dark',
      },
    })

    const restartedManager = new ConfigManager(configPath)
    assert.deepEqual((await restartedManager.getConfiguration()).game, {
      name: 'Tekken 6',
      platform: 'PSP',
      isoPath: 'C:\\Games\\Tekken 6.iso',
      storageDirectory: 'C:\\Games',
      importMode: 'copy',
    })
    assert.deepEqual((await restartedManager.getConfiguration()).emulator, {
      executablePath: 'C:\\Program Files\\PPSSPP\\PPSSPPWindows64.exe',
    })
    assert.deepEqual((await restartedManager.getConfiguration()).graphics, {
      resolution: '6x',
      fullscreen: true,
      vsync: false,
      backend: 'vulkan',
    })
    assert.deepEqual((await restartedManager.getConfiguration()).application, {
      launchAtStartup: true,
      closeBehavior: 'minimize',
      theme: 'dark',
    })

    const savedContents = JSON.parse(await readFile(configPath, 'utf8'))
    assert.deepEqual(Object.keys(savedContents), ['game', 'emulator', 'graphics', 'application'])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('migrates existing Phase 2 settings without an emulator path', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tekken-config-'))
  const configPath = join(directory, 'settings.json')

  try {
    const { writeFile } = await import('node:fs/promises')
    await writeFile(
      configPath,
      JSON.stringify({
        futureLauncherSetting: { retained: true },
        game: {
          name: 'Tekken 6',
          platform: 'PSP',
          isoPath: 'C:\\Games\\Tekken 6.iso',
          storageDirectory: 'C:\\Games',
          importMode: 'existing',
          futureGameOption: 'preserve',
        },
      }),
    )

    const migratedManager = new ConfigManager(configPath)
    assert.deepEqual((await migratedManager.getConfiguration()).emulator, {
      executablePath: '',
    })
    assert.deepEqual((await migratedManager.getConfiguration()).graphics, {
      resolution: '1x',
      fullscreen: false,
      vsync: true,
      backend: 'automatic',
    })
    assert.deepEqual((await migratedManager.getConfiguration()).application, {
      launchAtStartup: false,
      closeBehavior: 'quit',
      theme: 'light',
    })
    await migratedManager.updateGame({ importMode: 'copy' })
    const migratedContents = JSON.parse(await readFile(configPath, 'utf8'))
    assert.deepEqual(migratedContents.futureLauncherSetting, { retained: true })
    assert.equal(migratedContents.game.futureGameOption, 'preserve')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('configuration updates are serialized and preserve unrelated Tekken 6 settings', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tekken-config-'))
  const manager = new ConfigManager(join(directory, 'settings.json'))

  try {
    await Promise.all([
      manager.updateGame({ storageDirectory: 'C:\\TekkenStorage' }),
      manager.updateGame({ importMode: 'copy' }),
    ])

    assert.deepEqual((await manager.getConfiguration()).game, {
      name: 'Tekken 6',
      platform: 'PSP',
      isoPath: '',
      storageDirectory: 'C:\\TekkenStorage',
      importMode: 'copy',
    })
    assert.deepEqual((await manager.getConfiguration()).graphics, {
      resolution: '1x',
      fullscreen: false,
      vsync: true,
      backend: 'automatic',
    })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('rejects invalid graphics and application preferences before saving', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tekken-config-'))
  const manager = new ConfigManager(join(directory, 'settings.json'))

  try {
    await assert.rejects(
      manager.updatePreferences({
        graphics: {
          resolution: '12x',
          fullscreen: false,
          vsync: true,
          backend: 'automatic',
        },
        application: {
          launchAtStartup: false,
          closeBehavior: 'quit',
          theme: 'light',
        },
      }),
      (error) => error instanceof Error && error.message === 'graphics preferences are invalid.',
    )
    await assert.rejects(
      manager.updatePreferences({
        graphics: {
          resolution: '2x',
          fullscreen: false,
          vsync: true,
          backend: 'automatic',
        },
        application: {
          launchAtStartup: false,
          closeBehavior: 'pretend',
          theme: 'light',
        },
      }),
      (error) => error instanceof Error && error.message === 'application preferences are invalid.',
    )
    assert.equal((await manager.getConfiguration()).graphics.resolution, '1x')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('backs up settings before reset and restores the most recent valid backup', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tekken-config-'))
  const configPath = join(directory, 'settings.json')
  const manager = new ConfigManager(configPath)

  try {
    await manager.updateGame({ isoPath: 'C:\\Games\\Tekken 6.iso', importMode: 'copy' })
    await manager.updateEmulator({ executablePath: 'C:\\PPSSPP\\PPSSPPWindows64.exe' })
    await manager.updatePreferences({
      graphics: {
        resolution: '4x',
        fullscreen: true,
        vsync: false,
        backend: 'direct3d11',
      },
      application: {
        launchAtStartup: true,
        closeBehavior: 'minimize',
        theme: 'dark',
      },
    })
    const reset = await manager.resetConfiguration()
    assert.ok(reset.backupPath)
    assert.equal((await manager.getConfiguration()).game.isoPath, '')
    assert.equal((await manager.getConfiguration()).application.theme, 'light')
    assert.equal((await manager.loadSnapshot()).canRestoreBackup, true)

    const restored = await manager.restoreLastBackup()
    assert.equal(restored.restoredFrom, reset.backupPath)
    assert.equal(restored.configuration.game.isoPath, 'C:\\Games\\Tekken 6.iso')
    assert.equal(restored.configuration.emulator.executablePath, 'C:\\PPSSPP\\PPSSPPWindows64.exe')
    assert.equal(restored.configuration.graphics.resolution, '4x')
    assert.equal(restored.configuration.application.theme, 'dark')
    assert.equal((await manager.getConfiguration()).game.importMode, 'copy')
    assert.equal((await readdir(directory)).filter((name) => name.includes('-backup-')).length, 2)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('backs up corrupted configuration and recovers safe defaults with a notice', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tekken-config-'))
  const configPath = join(directory, 'settings.json')
  await writeFile(configPath, '{"game":')
  const manager = new ConfigManager(configPath)

  try {
    const snapshot = await manager.loadSnapshot()
    assert.equal(snapshot.configuration.game.isoPath, '')
    assert.match(snapshot.notice ?? '', /Invalid settings were backed up/)
    assert.equal(snapshot.canRestoreBackup, false)
    const backupName = (await readdir(directory)).find((name) => name.includes('-corrupt-'))
    assert.ok(backupName)
    assert.equal(await readFile(join(directory, backupName), 'utf8'), '{"game":')
    assert.deepEqual(JSON.parse(await readFile(configPath, 'utf8')).game, {
      name: 'Tekken 6',
      platform: 'PSP',
      isoPath: '',
      storageDirectory: '',
      importMode: 'existing',
    })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
