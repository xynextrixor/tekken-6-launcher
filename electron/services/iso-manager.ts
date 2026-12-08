import { constants } from 'node:fs'
import { access, lstat, open, realpath, rm, stat, statfs, type FileHandle } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, resolve, sep } from 'node:path'
import type {
  CopyProgress,
  ImportMode,
  ImportOutcome,
  IsoSelection,
} from '../../src/types/launcher'

const supportedExtensions = new Set(['.iso', '.cso'])

export class IsoManagerError extends Error {
  readonly code: string

  constructor(
    code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.code = code
    this.name = 'IsoManagerError'
  }
}

function toIsoSelection(path: string, fileStats: Awaited<ReturnType<typeof stat>>): IsoSelection {
  return {
    path,
    name: basename(path),
    size: Number(fileStats.size),
    modifiedAt: Number(fileStats.mtimeMs),
  }
}

async function validateIsoContainer(path: string, fileSize: number) {
  const file = await open(path, 'r')
  try {
    const sectorSize = 2048
    const firstVolumeDescriptorSector = 16
    const descriptor = Buffer.alloc(7)
    const maximumSector = Math.min(256, Math.floor(fileSize / sectorSize))

    for (let sector = firstVolumeDescriptorSector; sector < maximumSector; sector += 1) {
      const { bytesRead } = await file.read(descriptor, 0, descriptor.length, sector * sectorSize)
      if (bytesRead !== descriptor.length) break
      if (descriptor.toString('ascii', 1, 6) !== 'CD001' || descriptor[6] !== 1) continue
      if (descriptor[0] === 1) return
      if (descriptor[0] === 255) break
    }

    throw new IsoManagerError(
      'invalid_image',
      'The selected .iso file has no valid ISO 9660 volume descriptor and may be damaged or unsupported.',
    )
  } finally {
    await file.close()
  }
}

async function validateCsoContainer(path: string, fileSize: number) {
  const file = await open(path, 'r')
  try {
    const header = Buffer.alloc(24)
    const { bytesRead } = await file.read(header, 0, header.length, 0)
    if (bytesRead !== header.length || header.toString('ascii', 0, 4) !== 'CISO') {
      throw new IsoManagerError('invalid_image', 'The selected .cso file has an invalid CSO header.')
    }

    const headerSize = header.readUInt32LE(4)
    const uncompressedSize = header.readBigUInt64LE(8)
    const blockSize = header.readUInt32LE(16)
    if (
      headerSize < header.length ||
      headerSize > fileSize ||
      uncompressedSize === 0n ||
      uncompressedSize > BigInt(Number.MAX_SAFE_INTEGER) ||
      blockSize === 0
    ) {
      throw new IsoManagerError('invalid_image', 'The selected .cso file has invalid image metadata.')
    }

    const blockCount = Math.ceil(Number(uncompressedSize) / blockSize)
    const indexTableEnd = headerSize + (blockCount + 1) * 4
    if (!Number.isSafeInteger(indexTableEnd) || indexTableEnd > fileSize) {
      throw new IsoManagerError('invalid_image', 'The selected .cso file has an incomplete index table.')
    }
  } finally {
    await file.close()
  }
}

function mapFileError(error: unknown, path: string, action: string): IsoManagerError {
  const code = (error as NodeJS.ErrnoException).code
  if (code === 'ENOENT') {
    return new IsoManagerError('file_not_found', `The selected ${action} does not exist: ${path}`, {
      cause: error,
    })
  }
  if (code === 'EACCES' || code === 'EPERM') {
    return new IsoManagerError('permission_denied', `Permission was denied while ${action}: ${path}`, {
      cause: error,
    })
  }
  if (code === 'ENOSPC') {
    return new IsoManagerError('insufficient_storage', 'There is not enough free storage to copy the ISO.', {
      cause: error,
    })
  }
  if (code === 'EEXIST') {
    return new IsoManagerError(
      'destination_exists',
      'A file with this name already exists in the destination. Choose another directory.',
      { cause: error },
    )
  }
  return new IsoManagerError('filesystem_error', `Could not ${action}.`, { cause: error })
}

export async function inspectIsoFile(inputPath: string): Promise<IsoSelection> {
  if (typeof inputPath !== 'string' || inputPath.trim().length === 0 || !isAbsolute(inputPath)) {
    throw new IsoManagerError('invalid_path', 'Select a valid ISO file path.')
  }

  const normalizedPath = resolve(inputPath)
  const extension = extname(normalizedPath).toLowerCase()
  if (!supportedExtensions.has(extension)) {
    throw new IsoManagerError(
      'unsupported_format',
      'Unsupported game image format. Select a .iso or .cso file.',
    )
  }

  let fileStats: Awaited<ReturnType<typeof stat>>
  try {
    fileStats = await stat(normalizedPath)
    if (!fileStats.isFile()) {
      throw new IsoManagerError('not_a_file', 'The selected path is not a regular file.')
    }
    if (fileStats.size === 0) {
      throw new IsoManagerError('empty_file', 'The selected game image is empty.')
    }
    await access(normalizedPath)
    if (extension === '.iso') {
      await validateIsoContainer(normalizedPath, fileStats.size)
    } else {
      await validateCsoContainer(normalizedPath, fileStats.size)
    }
  } catch (error) {
    if (error instanceof IsoManagerError) throw error
    throw mapFileError(error, normalizedPath, 'reading the selected game image')
  }

  return toIsoSelection(normalizedPath, fileStats)
}

export async function validateStorageDirectory(inputPath: string): Promise<string> {
  if (typeof inputPath !== 'string' || inputPath.trim().length === 0 || !isAbsolute(inputPath)) {
    throw new IsoManagerError('invalid_directory', 'Choose a valid game storage directory.')
  }

  try {
    const canonicalPath = await realpath(resolve(inputPath))
    const directoryStats = await lstat(canonicalPath)
    if (!directoryStats.isDirectory()) {
      throw new IsoManagerError('not_a_directory', 'The selected storage path is not a directory.')
    }
    await access(canonicalPath, constants.W_OK)
    return canonicalPath
  } catch (error) {
    if (error instanceof IsoManagerError) throw error
    throw mapFileError(error, inputPath, 'accessing the storage directory')
  }
}

async function getAvailableBytes(directory: string): Promise<number> {
  try {
    const filesystem = await statfs(directory)
    return Number(filesystem.bavail) * Number(filesystem.bsize)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOSYS' || code === 'ENOTSUP' || code === 'EINVAL') {
      throw new IsoManagerError(
        'space_check_unavailable',
        'Could not verify available storage space on this drive.',
        { cause: error },
      )
    }
    throw mapFileError(error, directory, 'checking available storage space')
  }
}

export interface CopyIsoOptions {
  operationId: string
  signal: AbortSignal
  onProgress: (progress: CopyProgress) => void
  getAvailableBytes?: (directory: string) => Promise<number>
}

function isAbortError(error: unknown) {
  return (
    (error as NodeJS.ErrnoException).name === 'AbortError' ||
    (error as NodeJS.ErrnoException).code === 'ABORT_ERR'
  )
}

export async function copyIsoFile(
  inputPath: string,
  inputDirectory: string,
  options: CopyIsoOptions,
): Promise<IsoSelection> {
  if (options.signal.aborted) {
    throw new IsoManagerError('cancelled', 'ISO copy was cancelled.')
  }

  const source = await inspectIsoFile(inputPath)
  const directory = await validateStorageDirectory(inputDirectory)
  const destinationPath = join(directory, basename(source.path))
  const resolvedSource = resolve(source.path)
  const resolvedDestination = resolve(destinationPath)
  const equivalentSource = process.platform === 'win32' ? resolvedSource.toLowerCase() : resolvedSource
  const equivalentDestination =
    process.platform === 'win32' ? resolvedDestination.toLowerCase() : resolvedDestination

  if (equivalentSource === equivalentDestination) {
    throw new IsoManagerError('same_file', 'The ISO is already in the selected storage directory.')
  }
  if (resolvedDestination === directory || !resolvedDestination.startsWith(`${directory}${sep}`)) {
    throw new IsoManagerError('invalid_destination', 'The destination path is outside the selected directory.')
  }

  try {
    await lstat(destinationPath)
    throw new IsoManagerError(
      'destination_exists',
      'A file with this name already exists in the destination. Choose another directory.',
    )
  } catch (error) {
    if (error instanceof IsoManagerError) throw error
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw mapFileError(error, destinationPath, 'checking the destination file')
    }
  }

  let availableBytes: number
  try {
    availableBytes = await (options.getAvailableBytes ?? getAvailableBytes)(directory)
  } catch (error) {
    if (error instanceof IsoManagerError) throw error
    throw mapFileError(error, directory, 'checking available storage space')
  }
  if (availableBytes < source.size) {
    throw new IsoManagerError('insufficient_storage', 'There is not enough free storage to copy the ISO.')
  }

  let copiedBytes = 0
  let destinationCreated = false
  const reportProgress = (complete = false) => {
    options.onProgress({
      operationId: options.operationId,
      copiedBytes,
      totalBytes: source.size,
      percentage: complete ? 100 : Math.min(99, Math.floor((copiedBytes / source.size) * 100)),
    })
  }

  reportProgress()
  let sourceHandle: FileHandle | undefined
  let destinationHandle: FileHandle | undefined
  let copyError: unknown
  try {
    if (options.signal.aborted) {
      throw new IsoManagerError('cancelled', 'ISO copy was cancelled.')
    }
    sourceHandle = await open(source.path, 'r')
    destinationHandle = await open(destinationPath, 'wx')
    destinationCreated = true
    let position = 0
    const buffer = Buffer.allocUnsafe(1024 * 1024)
    while (true) {
      if (options.signal.aborted) {
        throw new IsoManagerError('cancelled', 'ISO copy was cancelled.')
      }
      const { bytesRead } = await sourceHandle.read(buffer, 0, buffer.length, position)
      if (bytesRead === 0) break

      let written = 0
      while (written < bytesRead) {
        if (options.signal.aborted) {
          throw new IsoManagerError('cancelled', 'ISO copy was cancelled.')
        }
        const result = await destinationHandle.write(
          buffer,
          written,
          bytesRead - written,
          position + written,
        )
        if (result.bytesWritten === 0) {
          throw new IsoManagerError('write_failed', 'The ISO copy stopped before all bytes were written.')
        }
        written += result.bytesWritten
      }
      position += bytesRead
      copiedBytes += bytesRead
      reportProgress()
    }
  } catch (error) {
    copyError = error
  }

  const closeErrors: unknown[] = []
  for (const handle of [destinationHandle, sourceHandle]) {
    if (!handle) continue
    try {
      await handle.close()
    } catch (error) {
      closeErrors.push(error)
    }
  }

  if (!copyError && closeErrors.length > 0) copyError = closeErrors[0]
  if (copyError) {
    if (destinationCreated) {
      try {
        await rm(destinationPath, { force: true })
      } catch (cleanupError) {
        throw new IsoManagerError(
          'cleanup_failed',
          `Could not remove the incomplete copy at ${destinationPath}: ${String(cleanupError)}`,
          { cause: copyError },
        )
      }
    }
    if (isAbortError(copyError) || (copyError instanceof IsoManagerError && copyError.code === 'cancelled')) {
      throw new IsoManagerError('cancelled', 'ISO copy was cancelled and the incomplete copy was removed.', {
        cause: copyError,
      })
    }
    if (copyError instanceof IsoManagerError) throw copyError
    throw mapFileError(copyError, destinationPath, 'copying the game image')
  }

  try {
    const [sourceAfterCopy, destinationStats] = await Promise.all([
      stat(source.path),
      stat(destinationPath),
    ])
    if (
      copiedBytes !== source.size ||
      destinationStats.size !== source.size ||
      sourceAfterCopy.size !== source.size ||
      sourceAfterCopy.mtimeMs !== source.modifiedAt
    ) {
      throw new IsoManagerError(
        'verification_failed',
        'The copied file did not match the selected source. The incomplete copy was removed.',
      )
    }

    reportProgress(true)
    return toIsoSelection(destinationPath, destinationStats)
  } catch (error) {
    try {
      await rm(destinationPath, { force: true })
    } catch (cleanupError) {
      throw new IsoManagerError(
        'cleanup_failed',
        `Could not remove the unverified copy at ${destinationPath}: ${String(cleanupError)}`,
        { cause: error },
      )
    }
    if (error instanceof IsoManagerError) throw error
    throw mapFileError(error, destinationPath, 'verifying the copied game image')
  }
}

export async function prepareImport(
  mode: ImportMode,
  sourcePath: string,
  storageDirectory: string,
  options: CopyIsoOptions,
): Promise<ImportOutcome> {
  if (mode === 'existing') {
    return { mode, iso: await inspectIsoFile(sourcePath) }
  }
  if (mode === 'copy') {
    if (!storageDirectory) {
      throw new IsoManagerError('missing_directory', 'Choose a game storage directory before copying.')
    }
    return {
      mode,
      iso: await copyIsoFile(sourcePath, storageDirectory, options),
    }
  }
  throw new IsoManagerError('invalid_import_mode', 'Choose a valid ISO import mode.')
}
