import { AlertCircle, CheckCircle2, Copy, Disc3, FolderOpen, Upload } from 'lucide-react'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { PageHeading } from '../components/ui/PageHeading'
import { useLauncherStore } from '../store/useLauncherStore'
import type { ImportStatus } from '../types/launcher'
import { formatFileSize } from '../utils/formatFileSize'
import { refreshLauncherStatus } from '../utils/refreshLauncherStatus'

const statusLabels: Record<ImportStatus, string> = {
  'no-iso-selected': 'No ISO selected',
  'iso-selected': 'ISO selected',
  validating: 'Validating game image',
  'ready-to-import': 'Ready to import',
  copying: 'Copying ISO',
  'import-completed': 'Import completed',
  'import-failed': 'Import failed',
}

export function ImportISO() {
  const iso = useLauncherStore((state) => state.iso)
  const selectIso = useLauncherStore((state) => state.selectIso)
  const storageDirectory = useLauncherStore((state) => state.storageDirectory)
  const setStorageDirectory = useLauncherStore((state) => state.setStorageDirectory)
  const importMode = useLauncherStore((state) => state.importMode)
  const setImportMode = useLauncherStore((state) => state.setImportMode)
  const importStatus = useLauncherStore((state) => state.importStatus)
  const setImportStatus = useLauncherStore((state) => state.setImportStatus)
  const importError = useLauncherStore((state) => state.importError)
  const setImportError = useLauncherStore((state) => state.setImportError)
  const copyProgress = useLauncherStore((state) => state.copyProgress)
  const setCopyProgress = useLauncherStore((state) => state.setCopyProgress)
  const activeOperationId = useLauncherStore((state) => state.activeOperationId)
  const setActiveOperationId = useLauncherStore((state) => state.setActiveOperationId)

  const isCopying = importStatus === 'copying'
  const canImport =
    Boolean(iso) &&
    !isCopying &&
    importStatus !== 'validating' &&
    (importMode === 'existing' || Boolean(storageDirectory))
  const progressPercent = copyProgress?.percentage ?? 0

  async function chooseImportMode(mode: 'existing' | 'copy') {
    setImportMode(mode)
    setImportError('')
    const bridge = window.tekkenLauncher
    if (!bridge) return

    try {
      const result = await bridge.saveImportMode(mode)
      if (!result.ok) setImportError(result.error.message)
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Could not save the import mode.')
    }
  }

  async function chooseIso() {
    const bridge = window.tekkenLauncher
    if (!bridge) {
      setImportError('The desktop file picker is unavailable.')
      setImportStatus('import-failed')
      return
    }

    setImportError('')
    setImportStatus('validating')
    try {
      const result = await bridge.pickIso()
      if (!result.ok) {
        setImportError(result.error.message)
        setImportStatus('import-failed')
        return
      }
      if (!result.value) {
        setImportStatus(iso ? 'ready-to-import' : 'no-iso-selected')
        return
      }

      setImportStatus('iso-selected')
      selectIso(result.value)
      setCopyProgress(null)
      setImportStatus('validating')
      const validationResult = await bridge.inspectIso(result.value.path)
      if (!validationResult.ok) {
        setImportError(validationResult.error.message)
        setImportStatus('import-failed')
        return
      }
      selectIso(validationResult.value)
      setImportStatus('ready-to-import')
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Could not open the ISO file picker.')
      setImportStatus('import-failed')
    }
  }

  async function chooseStorageDirectory() {
    const bridge = window.tekkenLauncher
    if (!bridge) {
      setImportError('The desktop folder picker is unavailable.')
      setImportStatus('import-failed')
      return
    }

    setImportError('')
    try {
      const result = await bridge.pickStorageDirectory()
      if (!result.ok) {
        setImportError(result.error.message)
        setImportStatus('import-failed')
        return
      }
      if (result.value) {
        setStorageDirectory(result.value)
        setImportError('')
        if (iso) setImportStatus('ready-to-import')
        const statusResult = await refreshLauncherStatus()
        if (statusResult && !statusResult.ok) setImportError(statusResult.error.message)
      }
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : 'Could not open the storage directory picker.',
      )
      setImportStatus('import-failed')
    }
  }

  async function startImport() {
    const bridge = window.tekkenLauncher
    if (!bridge) {
      setImportError('The desktop import service is unavailable.')
      setImportStatus('import-failed')
      return
    }
    if (!iso) return

    const operationId = crypto.randomUUID()
    setActiveOperationId(operationId)
    setImportError('')
    setCopyProgress(
      importMode === 'copy'
        ? { operationId, copiedBytes: 0, totalBytes: iso.size, percentage: 0 }
        : null,
    )
    setImportStatus('validating')

    try {
      const result = await bridge.importIso(importMode, iso.path, operationId)
      setActiveOperationId('')
      if (!result.ok) {
        setImportError(result.error.message)
        setImportStatus(result.error.code === 'cancelled' ? 'ready-to-import' : 'import-failed')
        return
      }

      selectIso(result.value.iso)
      setCopyProgress(
        importMode === 'copy'
          ? {
              operationId,
              copiedBytes: result.value.iso.size,
              totalBytes: result.value.iso.size,
              percentage: 100,
            }
          : null,
      )
      setImportStatus('import-completed')
      const statusResult = await refreshLauncherStatus()
      if (statusResult && !statusResult.ok) setImportError(statusResult.error.message)
    } catch (error) {
      setActiveOperationId('')
      setImportError(error instanceof Error ? error.message : 'The Tekken 6 import failed.')
      setImportStatus('import-failed')
    }
  }

  async function cancelCopy() {
    const bridge = window.tekkenLauncher
    if (!bridge || !activeOperationId) return
    try {
      const result = await bridge.cancelCopy(activeOperationId)
      if (!result.ok) setImportError(result.error.message)
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Could not cancel the ISO copy.')
    }
  }

  const statusDescription =
    importStatus === 'no-iso-selected'
      ? 'Choose your Tekken 6 PSP image to continue.'
      : importStatus === 'validating'
        ? 'Checking the file and preparing your import.'
        : importStatus === 'ready-to-import'
          ? importMode === 'copy'
            ? 'The validated ISO will be copied to your game directory.'
            : 'The existing ISO will be registered without copying.'
          : importStatus === 'copying'
            ? 'Copy in progress. You can cancel safely.'
            : importStatus === 'import-completed'
              ? 'Tekken 6 is registered in your launcher settings.'
              : importStatus === 'import-failed'
                ? 'Review the error below and try again.'
                : 'ISO selected and validated.'

  return (
    <>
      <PageHeading
        eyebrow="Game files"
        title="Import Tekken 6"
        description="Select your Tekken 6 PSP ISO, choose how to store it, and track the import."
      />

      <div className="grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
        <div className="space-y-5">
          <Card className="p-5 sm:p-6">
            <div className="mb-5 flex items-start gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Disc3 size={20} />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Tekken 6 ISO file</h2>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Select a PSP ISO or CSO image. The original image is kept intact; it is never
                  extracted.
                </p>
              </div>
            </div>
            <Button
              fullWidth
              onClick={chooseIso}
              disabled={isCopying || importStatus === 'validating'}
              className="min-h-24 flex-col border-dashed py-5"
            >
              <Upload size={19} className="text-blue-600" />
              <span>Browse for an ISO or CSO file</span>
              <span className="text-[11px] font-normal text-slate-400">PSP game image · .iso · .cso</span>
            </Button>

            {iso ? (
              <div className="mt-4 flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-slate-800">{iso.name}</p>
                  <p className="mt-1 text-[11px] text-slate-500">{formatFileSize(iso.size)}</p>
                  <p className="mt-1 break-all text-[10px] leading-4 text-slate-400">{iso.path}</p>
                </div>
                <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                  Valid
                </span>
              </div>
            ) : (
              <div className="mt-4 flex items-center gap-2 text-xs text-slate-400">
                <AlertCircle size={14} />
                No ISO selected
              </div>
            )}
          </Card>

          <Card className="p-5 sm:p-6">
            <div className="mb-4 flex items-start gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                <FolderOpen size={19} />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Game storage directory</h2>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Choose where a copied Tekken 6 image should be stored. Your selection is saved for
                  next time.
                </p>
              </div>
            </div>
            <label htmlFor="storage-directory" className="mb-2 block text-xs font-semibold text-slate-600">
              Destination path
            </label>
            <div className="flex gap-2">
              <input
                id="storage-directory"
                value={storageDirectory}
                readOnly
                placeholder="Choose a game storage directory"
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              />
              <Button onClick={chooseStorageDirectory} disabled={isCopying}>
                Browse
              </Button>
            </div>

            <fieldset className="mt-5 space-y-2">
              <legend className="mb-2 text-xs font-semibold text-slate-600">Import method</legend>
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 transition-colors has-[:checked]:border-blue-300 has-[:checked]:bg-blue-50/40">
                <input
                  type="radio"
                  name="import-mode"
                  value="existing"
                  checked={importMode === 'existing'}
                  onChange={() => void chooseImportMode('existing')}
                  disabled={isCopying}
                  className="mt-0.5 h-4 w-4 accent-blue-600"
                />
                <span>
                  <span className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <Disc3 size={14} className="text-slate-400" />
                    Use existing ISO
                  </span>
                  <span className="mt-1 block text-[11px] leading-4 text-slate-400">
                    Register the original file path without duplicating the game image.
                  </span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 transition-colors has-[:checked]:border-blue-300 has-[:checked]:bg-blue-50/40">
                <input
                  type="radio"
                  name="import-mode"
                  value="copy"
                  checked={importMode === 'copy'}
                  onChange={() => void chooseImportMode('copy')}
                  disabled={isCopying}
                  className="mt-0.5 h-4 w-4 accent-blue-600"
                />
                <span>
                  <span className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <Copy size={14} className="text-slate-400" />
                    Copy ISO to game directory
                  </span>
                  <span className="mt-1 block text-[11px] leading-4 text-slate-400">
                    Keep the original and create a verified copy. Existing files are never
                    overwritten.
                  </span>
                </span>
              </label>
            </fieldset>
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="p-5">
            <h2 className="text-sm font-bold text-slate-900">Import status</h2>
            <div className="mt-4 flex items-center gap-3 rounded-lg bg-slate-50 p-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-200/70 text-slate-500">
                <Disc3 size={16} />
              </span>
              <div>
                <p className="text-xs font-semibold text-slate-700">{statusLabels[importStatus]}</p>
                <p className="mt-0.5 text-[11px] text-slate-400">{statusDescription}</p>
              </div>
            </div>

            {importError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-700"
              >
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <span>{importError}</span>
              </div>
            )}

            <Button
              variant="primary"
              fullWidth
              disabled={!canImport}
              onClick={startImport}
              className="mt-5"
            >
              <Upload size={15} />
              {importMode === 'copy' ? 'Copy and import ISO' : 'Use existing ISO'}
            </Button>

            {isCopying && (
              <Button fullWidth onClick={cancelCopy} className="mt-2">
                Cancel copy
              </Button>
            )}

            {importMode === 'copy' && copyProgress && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <div className="mb-2 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-500">Copy progress</span>
                  <span className="font-semibold text-blue-700">{progressPercent}%</span>
                </div>
                <div
                  className="h-1.5 overflow-hidden rounded-full bg-slate-100"
                  role="progressbar"
                  aria-label="ISO copy progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progressPercent}
                >
                  <div
                    className="h-full rounded-full bg-blue-600 transition-[width]"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <p className="mt-2 text-[10px] leading-4 text-slate-500">
                  {copyProgress.copiedBytes.toLocaleString()} of{' '}
                  {copyProgress.totalBytes.toLocaleString()} bytes copied (
                  {formatFileSize(copyProgress.copiedBytes)} of {formatFileSize(copyProgress.totalBytes)})
                </p>
              </div>
            )}
          </Card>

          <Card className="border-blue-100 bg-blue-50/50 p-5">
            <h3 className="text-xs font-bold text-blue-900">Your ISO stays yours</h3>
            <p className="mt-2 text-xs leading-5 text-blue-800/70">
              This launcher does not provide game files. PSP ISO and CSO images are managed as-is
              and can be loaded directly by PPSSPP.
            </p>
          </Card>
        </div>
      </div>
    </>
  )
}
