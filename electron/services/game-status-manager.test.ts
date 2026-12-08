import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { ConfigManager } from './config-manager.ts'
import { EmulatorManager } from './emulator-manager.ts'
import { GameStatusManager } from './game-status-manager.ts'

function makeIso() {
  const contents = Buffer.alloc(64 * 1024)
  contents[16 * 2048] = 1
  contents.write('CD001', 16 * 2048 + 1, 'ascii')
  contents[16 * 2048 + 6] = 1
  return contents
}

test('refreshes real ISO, emulator, storage, and launcher availability', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tekken-status-'))
  const storageDirectory = join(root, 'Game Storage')
  const emulatorPath = join(root, 'PPSSPPWindows64.exe')
  const isoPath = join(root, 'Tekken 6.iso')
  const configuration = new ConfigManager(join(root, 'settings.json'))
  await Promise.all([
    mkdir(storageDirectory),
    writeFile(emulatorPath, Buffer.from('MZfake executable image')),
  ])
  await configuration.updateEmulator({ executablePath: emulatorPath })
  await configuration.updateGame({ storageDirectory })
  const statuses = new GameStatusManager(configuration, new EmulatorManager(configuration))

  try {
    const missingStatus = await statuses.refresh()
    assert.equal(missingStatus.iso, 'missing')
    assert.equal(missingStatus.emulator, 'available')
    assert.equal(missingStatus.storage, 'available')
    assert.equal(missingStatus.launcher, 'needs-attention')

    await writeFile(isoPath, makeIso())
    await configuration.updateGame({ isoPath })

    const readyStatus = await statuses.refresh()
    assert.equal(readyStatus.iso, 'available')
    assert.equal(readyStatus.emulator, 'available')
    assert.equal(readyStatus.storage, 'available')
    assert.equal(readyStatus.launcher, 'ready')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
