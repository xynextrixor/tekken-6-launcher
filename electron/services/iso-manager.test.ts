import assert from 'node:assert/strict'
import { access, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  copyIsoFile,
  inspectIsoFile,
  IsoManagerError,
  prepareImport,
} from './iso-manager.ts'

async function createTestDirectories() {
  const root = await mkdtemp(join(tmpdir(), 'tekken-iso-'))
  const sourceDirectory = join(root, 'source')
  const destinationDirectory = join(root, 'destination')
  await Promise.all([mkdir(sourceDirectory), mkdir(destinationDirectory)])
  return { root, sourceDirectory, destinationDirectory }
}

function isManagerError(error: unknown, code: string) {
  return error instanceof IsoManagerError && error.code === code
}

function makeIso(size = 64 * 1024, fill = 0x6a) {
  const contents = Buffer.alloc(size, fill)
  contents[16 * 2048] = 1
  contents.write('CD001', 16 * 2048 + 1, 'ascii')
  contents[16 * 2048 + 6] = 1
  return contents
}

function makeCso() {
  const contents = Buffer.alloc(24 + 17 * 4)
  contents.write('CISO', 0, 'ascii')
  contents.writeUInt32LE(24, 4)
  contents.writeBigUInt64LE(16n * 2048n, 8)
  contents.writeUInt32LE(2048, 16)
  return contents
}

test('validates ISO and CSO files and rejects unsupported, empty, and missing files', async () => {
  const { root, sourceDirectory } = await createTestDirectories()
  const isoPath = join(sourceDirectory, 'Tekken 6.iso')
  const csoPath = join(sourceDirectory, 'Tekken 6.cso')
  const textPath = join(sourceDirectory, 'notes.txt')
  const emptyPath = join(sourceDirectory, 'empty.iso')
  const directoryPath = join(sourceDirectory, 'directory.iso')
  await Promise.all([
    writeFile(isoPath, makeIso()),
    writeFile(csoPath, makeCso()),
    writeFile(textPath, 'not a disc image'),
    writeFile(join(sourceDirectory, 'corrupt.iso'), 'not an ISO9660 image'),
    writeFile(emptyPath, ''),
    mkdir(directoryPath),
  ])

  try {
    assert.equal((await inspectIsoFile(isoPath)).name, 'Tekken 6.iso')
    assert.equal((await inspectIsoFile(csoPath)).name, 'Tekken 6.cso')
    await assert.rejects(inspectIsoFile(join(sourceDirectory, 'corrupt.iso')), (error) =>
      isManagerError(error, 'invalid_image'),
    )
    await assert.rejects(inspectIsoFile(textPath), (error) =>
      isManagerError(error, 'unsupported_format'),
    )
    await assert.rejects(inspectIsoFile(emptyPath), (error) =>
      isManagerError(error, 'empty_file'),
    )
    await assert.rejects(inspectIsoFile(join(sourceDirectory, 'missing.iso')), (error) =>
      isManagerError(error, 'file_not_found'),
    )
    await assert.rejects(inspectIsoFile(directoryPath), (error) =>
      isManagerError(error, 'not_a_file'),
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('existing ISO mode validates and registers the source without copying it', async () => {
  const { root, sourceDirectory, destinationDirectory } = await createTestDirectories()
  const sourcePath = join(sourceDirectory, 'Tekken 6.iso')
  await writeFile(sourcePath, makeIso())

  try {
    const result = await prepareImport(
      'existing',
      sourcePath,
      destinationDirectory,
      {
        operationId: 'existing-mode',
        signal: new AbortController().signal,
        onProgress: () => assert.fail('Existing mode must not copy or report copy progress'),
      },
    )
    assert.equal(result.mode, 'existing')
    assert.equal(result.iso.path, sourcePath)
    assert.deepEqual(await readdir(destinationDirectory), [])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('copies a large ISO with progress, verifies its size, and preserves the original', async () => {
  const { root, sourceDirectory, destinationDirectory } = await createTestDirectories()
  const sourcePath = join(sourceDirectory, 'Tekken 6.iso')
  const contents = makeIso(32 * 1024 * 1024)
  await writeFile(sourcePath, contents)
  const progressValues: number[] = []

  try {
    const result = await copyIsoFile(sourcePath, destinationDirectory, {
      operationId: 'large-copy',
      signal: new AbortController().signal,
      onProgress: (progress) => progressValues.push(progress.copiedBytes),
      getAvailableBytes: async () => contents.length * 2,
    })
    const copiedPath = join(destinationDirectory, 'Tekken 6.iso')
    assert.equal(await realpath(result.path), await realpath(copiedPath))
    assert.equal((await stat(copiedPath)).size, contents.length)
    assert.equal((await stat(sourcePath)).size, contents.length)
    assert.deepEqual(await readFile(copiedPath), contents)
    assert.ok(progressValues.length > 2)
    assert.equal(progressValues.at(-1), contents.length)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('rejects insufficient storage, missing destination, and overwrite attempts', async () => {
  const { root, sourceDirectory, destinationDirectory } = await createTestDirectories()
  const sourcePath = join(sourceDirectory, 'Tekken 6.iso')
  await writeFile(sourcePath, makeIso())
  const options = {
    operationId: 'storage-check',
    signal: new AbortController().signal,
    onProgress: () => undefined,
    getAvailableBytes: async () => 1,
  }

  try {
    await assert.rejects(copyIsoFile(sourcePath, destinationDirectory, options), (error) =>
      isManagerError(error, 'insufficient_storage'),
    )
    await assert.rejects(
      prepareImport('copy', sourcePath, join(root, 'missing'), options),
      (error) => isManagerError(error, 'file_not_found'),
    )

    await writeFile(join(destinationDirectory, 'Tekken 6.iso'), 'keep this file')
    await assert.rejects(
      copyIsoFile(sourcePath, destinationDirectory, {
        ...options,
        getAvailableBytes: async () => 1024,
      }),
      (error) => isManagerError(error, 'destination_exists'),
    )
    assert.equal(await readFile(join(destinationDirectory, 'Tekken 6.iso'), 'utf8'), 'keep this file')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('reports destination permission failures clearly', async () => {
  const { root, sourceDirectory, destinationDirectory } = await createTestDirectories()
  const sourcePath = join(sourceDirectory, 'Tekken 6.iso')
  await writeFile(sourcePath, makeIso())
  const permissionError = Object.assign(new Error('access denied'), { code: 'EACCES' })

  try {
    await assert.rejects(
      copyIsoFile(sourcePath, destinationDirectory, {
        operationId: 'permission-denied',
        signal: new AbortController().signal,
        onProgress: () => undefined,
        getAvailableBytes: async () => {
          throw permissionError
        },
      }),
      (error) => isManagerError(error, 'permission_denied'),
    )
    assert.deepEqual(await readdir(destinationDirectory), [])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('cancels a copy safely and removes the incomplete destination', async () => {
  const { root, sourceDirectory, destinationDirectory } = await createTestDirectories()
  const sourcePath = join(sourceDirectory, 'Tekken 6.iso')
  await writeFile(sourcePath, makeIso(48 * 1024 * 1024, 0x4b))
  const controller = new AbortController()

  try {
    await assert.rejects(
      copyIsoFile(sourcePath, destinationDirectory, {
        operationId: 'cancel-copy',
        signal: controller.signal,
        onProgress: (progress) => {
          if (progress.copiedBytes >= 1024 * 1024) controller.abort()
        },
        getAvailableBytes: async () => 128 * 1024 * 1024,
      }),
      (error) => isManagerError(error, 'cancelled'),
    )
    await assert.rejects(access(join(destinationDirectory, 'Tekken 6.iso')))
    assert.equal((await stat(sourcePath)).size, 48 * 1024 * 1024)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('copy mode requires an existing destination directory', async () => {
  const { root, sourceDirectory } = await createTestDirectories()
  const sourcePath = join(sourceDirectory, 'Tekken 6.iso')
  await writeFile(sourcePath, makeIso())

  try {
    await assert.rejects(
      prepareImport('copy', sourcePath, '', {
        operationId: 'missing-directory',
        signal: new AbortController().signal,
        onProgress: () => undefined,
      }),
      (error) => isManagerError(error, 'missing_directory'),
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
