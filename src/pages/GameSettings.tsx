import { useEffect, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Gamepad2,
  Monitor,
  RotateCcw,
  Save,
  Settings2,
} from 'lucide-react'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { PageHeading } from '../components/ui/PageHeading'
import { useLauncherStore } from '../store/useLauncherStore'
import type {
  ApplicationPreferences,
  GraphicsPreferences,
  LauncherPreferences,
} from '../types/launcher'
import { applyConfigurationToStore } from '../utils/applyConfigurationToStore'
import { refreshLauncherStatus } from '../utils/refreshLauncherStatus'

const resolutions: GraphicsPreferences['resolution'][] = ['1x', '2x', '3x', '4x', '5x', '6x']

type SettingsOperation =
  | 'storage'
  | 'emulator'
  | 'open'
  | 'controller'
  | 'save'
  | 'reset'
  | 'restore'
  | null
type Feedback = { kind: 'success' | 'error'; message: string } | null

function savedFeedback(message: string, statusError: string | null): Feedback {
  return statusError
    ? { kind: 'error', message: `${message} Status could not be refreshed: ${statusError}` }
    : { kind: 'success', message }
}

export function GameSettings() {
  const emulatorPath = useLauncherStore((state) => state.emulatorPath)
  const setEmulatorPath = useLauncherStore((state) => state.setEmulatorPath)
  const emulatorDetection = useLauncherStore((state) => state.emulatorDetection)
  const setEmulatorDetection = useLauncherStore((state) => state.setEmulatorDetection)
  const storageDirectory = useLauncherStore((state) => state.storageDirectory)
  const setStorageDirectory = useLauncherStore((state) => state.setStorageDirectory)
  const graphics = useLauncherStore((state) => state.graphics)
  const application = useLauncherStore((state) => state.application)
  const setPreferences = useLauncherStore((state) => state.setPreferences)
  const setCanRestoreBackup = useLauncherStore((state) => state.setCanRestoreBackup)
  const setConfigurationNotice = useLauncherStore((state) => state.setConfigurationNotice)
  const canRestoreBackup = useLauncherStore((state) => state.canRestoreBackup)
  const [graphicsDraft, setGraphicsDraft] = useState<GraphicsPreferences>(graphics)
  const [applicationDraft, setApplicationDraft] = useState<ApplicationPreferences>(application)
  const [operation, setOperation] = useState<SettingsOperation>(null)
  const [feedback, setFeedback] = useState<Feedback>(null)

  useEffect(() => {
    setGraphicsDraft(graphics)
    setApplicationDraft(application)
  }, [graphics, application])

  const bridge = window.tekkenLauncher
  const emulatorStatusLabel = {
    'not-configured': 'PPSSPP not configured',
    found: 'PPSSPP found · launch not verified',
    missing: 'PPSSPP missing',
    invalid: 'Invalid emulator path',
  }[emulatorDetection.status]

  async function refreshStatus(): Promise<string | null> {
    const result = await refreshLauncherStatus()
    if (!result) return 'The desktop status service is unavailable.'
    if (!result.ok) return result.error.message
    return null
  }

  async function chooseStorageDirectory() {
    if (!bridge) {
      setFeedback({ kind: 'error', message: 'The desktop folder picker is unavailable.' })
      return
    }

    setOperation('storage')
    setFeedback(null)
    try {
      const result = await bridge.pickStorageDirectory()
      if (!result.ok) {
        setFeedback({ kind: 'error', message: result.error.message })
        return
      }
      if (result.value) {
        setStorageDirectory(result.value)
        const statusError = await refreshStatus()
        setFeedback(savedFeedback('Game storage directory saved.', statusError))
      }
    } catch (error) {
      setFeedback({
        kind: 'error',
        message: error instanceof Error ? error.message : 'Could not open the storage directory picker.',
      })
    } finally {
      setOperation(null)
    }
  }

  async function chooseEmulator() {
    if (!bridge) {
      setFeedback({ kind: 'error', message: 'The desktop PPSSPP service is unavailable.' })
      return
    }

    setOperation('emulator')
    setFeedback(null)
    try {
      const result = await bridge.pickEmulator()
      if (!result.ok) {
        setFeedback({ kind: 'error', message: result.error.message })
        return
      }
      if (!result.value) return

      if (result.value.status === 'found') {
        setEmulatorDetection(result.value)
        setEmulatorPath(result.value.path)
        const statusError = await refreshStatus()
        setFeedback(savedFeedback('PPSSPP executable location saved.', statusError))
      } else {
        setFeedback({ kind: 'error', message: result.value.message })
      }
    } catch (error) {
      setFeedback({
        kind: 'error',
        message: error instanceof Error ? error.message : 'Could not select PPSSPP.',
      })
    } finally {
      setOperation(null)
    }
  }

  async function detectEmulator() {
    if (!bridge) {
      setFeedback({ kind: 'error', message: 'The desktop PPSSPP service is unavailable.' })
      return
    }

    setOperation('emulator')
    setFeedback(null)
    try {
      const result = await bridge.detectEmulator()
      if (!result.ok) {
        setFeedback({ kind: 'error', message: result.error.message })
        return
      }
      setEmulatorDetection(result.value)
      setEmulatorPath(result.value.path)
      const statusError = await refreshStatus()
      setFeedback(
        result.value.status === 'found'
          ? savedFeedback(result.value.message, statusError)
          : { kind: 'error', message: statusError ?? result.value.message },
      )
    } catch (error) {
      setFeedback({
        kind: 'error',
        message: error instanceof Error ? error.message : 'Could not check PPSSPP.',
      })
    } finally {
      setOperation(null)
    }
  }

  async function openEmulator(target: 'settings' | 'controller' = 'settings') {
    if (!bridge) {
      setFeedback({ kind: 'error', message: 'The desktop PPSSPP service is unavailable.' })
      return
    }

    setOperation(target === 'controller' ? 'controller' : 'open')
    setFeedback(null)
    try {
      const result =
        target === 'controller'
          ? await bridge.openControllerSettings()
          : await bridge.openEmulator()
      if (!result.ok) {
        setFeedback({ kind: 'error', message: result.error.message })
        return
      }
      setFeedback({
        kind: 'success',
        message:
          target === 'controller'
            ? `PPSSPP started without a game (PID ${result.value.pid}). Open Settings > Controls > Control mapping to configure your controller.`
            : `PPSSPP started without a game (PID ${result.value.pid}). Make graphics and controller changes inside PPSSPP.`,
      })
    } catch (error) {
      setFeedback({
        kind: 'error',
        message: error instanceof Error ? error.message : 'Could not start PPSSPP.',
      })
    } finally {
      setOperation(null)
    }
  }

  async function saveSettings() {
    if (!bridge) {
      setFeedback({ kind: 'error', message: 'The desktop settings service is unavailable.' })
      return
    }

    const preferences: LauncherPreferences = {
      graphics: graphicsDraft,
      application: applicationDraft,
    }
    setOperation('save')
    setFeedback(null)
    try {
      const result = await bridge.savePreferences(preferences)
      if (!result.ok) {
        setFeedback({ kind: 'error', message: result.error.message })
        return
      }
      setPreferences(result.value.graphics, result.value.application)
      const statusError = await refreshStatus()
      setFeedback(savedFeedback('Launcher settings saved.', statusError))
    } catch (error) {
      setFeedback({
        kind: 'error',
        message: error instanceof Error ? error.message : 'Could not save settings.',
      })
    } finally {
      setOperation(null)
    }
  }

  async function resetSettings() {
    if (!bridge) {
      setFeedback({ kind: 'error', message: 'The desktop settings service is unavailable.' })
      return
    }
    const confirmed = window.confirm(
      'Reset all launcher settings? This clears the registered ISO, PPSSPP path, storage location, and preferences. Current settings will be backed up when possible.',
    )
    if (!confirmed) return

    setOperation('reset')
    setFeedback(null)
    try {
      const result = await bridge.resetConfiguration()
      if (!result.ok) {
        setFeedback({ kind: 'error', message: result.error.message })
        return
      }
      await applyConfigurationToStore(result.value.configuration)
      setEmulatorDetection({
        status: 'not-configured',
        path: '',
        message: 'PPSSPP is not configured.',
      })
      setCanRestoreBackup(Boolean(result.value.backupPath) || canRestoreBackup)
      setConfigurationNotice('')
      setGraphicsDraft(result.value.configuration.graphics)
      setApplicationDraft(result.value.configuration.application)
      const statusError = await refreshStatus()
      setFeedback(
        savedFeedback(
          result.value.backupPath
            ? 'Launcher settings reset. A backup of the previous settings was saved.'
            : 'Launcher settings reset to defaults.',
          statusError,
        ),
      )
    } catch (error) {
      setFeedback({
        kind: 'error',
        message: error instanceof Error ? error.message : 'Could not reset settings.',
      })
    } finally {
      setOperation(null)
    }
  }

  async function restoreSettings() {
    if (!bridge) {
      setFeedback({ kind: 'error', message: 'The desktop settings service is unavailable.' })
      return
    }
    if (!window.confirm('Restore the most recent valid launcher settings backup?')) return

    setOperation('restore')
    setFeedback(null)
    try {
      const result = await bridge.restoreConfiguration()
      if (!result.ok) {
        setFeedback({ kind: 'error', message: result.error.message })
        return
      }
      await applyConfigurationToStore(result.value.configuration)
      const [snapshot, detection] = await Promise.all([
        bridge.getConfiguration(),
        bridge.detectEmulator(),
      ])
      if (snapshot.ok) setCanRestoreBackup(snapshot.value.canRestoreBackup)
      setConfigurationNotice('')
      if (detection.ok) {
        setEmulatorDetection(detection.value)
      } else {
        setEmulatorDetection({
          status: result.value.configuration.emulator.executablePath ? 'invalid' : 'not-configured',
          path: result.value.configuration.emulator.executablePath,
          message: detection.error.message,
        })
      }
      setGraphicsDraft(result.value.configuration.graphics)
      setApplicationDraft(result.value.configuration.application)
      const statusError = await refreshStatus()
      setFeedback(savedFeedback('The most recent valid settings backup was restored.', statusError))
    } catch (error) {
      setFeedback({
        kind: 'error',
        message: error instanceof Error ? error.message : 'Could not restore settings.',
      })
    } finally {
      setOperation(null)
    }
  }

  const busy = operation !== null

  return (
    <>
      <PageHeading
        eyebrow="Preferences"
        title="Game settings"
        description="Manage Tekken 6 storage, PPSSPP shortcuts, graphics preferences, and launcher behavior."
      />

      <div className="space-y-5">
        <Card className="p-5 sm:p-6">
          <div className="mb-5 flex items-start gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Settings2 size={19} />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Emulator & storage</h2>
              <p className="mt-1 text-xs text-slate-500">
                PPSSPP is installed separately. The launcher checks its executable but does not install or bundle it.
              </p>
            </div>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label htmlFor="emulator-path" className="mb-2 block text-xs font-semibold text-slate-600">
                PPSSPP executable location
              </label>
              <div className="flex gap-2">
                <input
                  id="emulator-path"
                  value={emulatorPath}
                  readOnly
                  placeholder="Select PPSSPPWindows64.exe"
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                />
                <Button onClick={chooseEmulator} disabled={busy} className="shrink-0">
                  {operation === 'emulator' ? 'Checking…' : 'Browse'}
                </Button>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                  {emulatorDetection.status === 'found' ? (
                    <CheckCircle2 size={14} className="text-emerald-600" />
                  ) : (
                    <AlertCircle size={14} className="text-amber-500" />
                  )}
                  {emulatorStatusLabel}
                </p>
                <Button onClick={detectEmulator} disabled={busy} className="px-3 py-1.5 text-xs">
                  Detect emulator
                </Button>
              </div>
            </div>
            <div>
              <label htmlFor="game-storage" className="mb-2 block text-xs font-semibold text-slate-600">
                Game storage location
              </label>
              <div className="flex gap-2">
                <input
                  id="game-storage"
                  value={storageDirectory}
                  readOnly
                  placeholder="Choose a destination folder"
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                />
                <Button onClick={chooseStorageDirectory} disabled={busy} className="shrink-0">
                  Browse
                </Button>
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                Used when copying the ISO; the folder is checked again before each copy.
              </p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <Button onClick={() => void openEmulator()} disabled={busy || emulatorDetection.status !== 'found'}>
              {operation === 'open' ? 'Starting…' : 'Open PPSSPP'}
            </Button>
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="mb-5 flex items-start gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Monitor size={19} />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Tekken 6 graphics preferences</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                These preferences are saved by the launcher but are not written into PPSSPP. The installed PPSSPP version and its configuration location cannot be verified safely, so apply and confirm these options inside PPSSPP.
              </p>
            </div>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label htmlFor="resolution" className="mb-2 block text-xs font-semibold text-slate-600">
                Rendering resolution preference
              </label>
              <select
                id="resolution"
                value={graphicsDraft.resolution}
                onChange={(event) =>
                  setGraphicsDraft({
                    ...graphicsDraft,
                    resolution: event.currentTarget.value as GraphicsPreferences['resolution'],
                  })
                }
                disabled={busy}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              >
                {resolutions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="graphics-backend" className="mb-2 block text-xs font-semibold text-slate-600">
                Graphics backend preference
              </label>
              <select
                id="graphics-backend"
                value={graphicsDraft.backend}
                onChange={(event) =>
                  setGraphicsDraft({
                    ...graphicsDraft,
                    backend: event.currentTarget.value as GraphicsPreferences['backend'],
                  })
                }
                disabled={busy}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              >
                <option value="automatic">Automatic</option>
                <option value="vulkan">Vulkan</option>
                <option value="direct3d11">Direct3D 11</option>
                <option value="opengl">OpenGL</option>
              </select>
              <p className="mt-1 text-[10px] text-slate-400">
                Availability depends on PPSSPP version, Windows, and graphics hardware.
              </p>
            </div>
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-4 py-3">
              <span>
                <span className="block text-xs font-semibold text-slate-700">Fullscreen</span>
                <span className="mt-1 block text-[11px] text-slate-400">Saved preference only</span>
              </span>
              <input
                type="checkbox"
                checked={graphicsDraft.fullscreen}
                onChange={(event) =>
                  setGraphicsDraft({ ...graphicsDraft, fullscreen: event.currentTarget.checked })
                }
                disabled={busy}
                className="h-4 w-4 rounded border-slate-300 accent-blue-600"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-4 py-3">
              <span>
                <span className="block text-xs font-semibold text-slate-700">VSync</span>
                <span className="mt-1 block text-[11px] text-slate-400">Saved preference only</span>
              </span>
              <input
                type="checkbox"
                checked={graphicsDraft.vsync}
                onChange={(event) =>
                  setGraphicsDraft({ ...graphicsDraft, vsync: event.currentTarget.checked })
                }
                disabled={busy}
                className="h-4 w-4 rounded border-slate-300 accent-blue-600"
              />
            </label>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <p className="max-w-md text-[11px] leading-4 text-slate-400">
              Open PPSSPP without a game to inspect its version and adjust graphics settings there. The launcher does not back up or change PPSSPP files.
            </p>
            <Button onClick={() => void openEmulator()} disabled={busy || emulatorDetection.status !== 'found'}>
              Open PPSSPP to configure
            </Button>
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="mb-4 flex items-start gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
              <Gamepad2 size={19} />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Controller settings</h2>
              <p className="mt-1 text-xs text-slate-500">
                Button mapping is handled by PPSSPP. Controller availability is not detected by this launcher.
              </p>
            </div>
          </div>
          <ol className="mb-4 list-decimal space-y-1 pl-5 text-xs leading-5 text-slate-500">
            <li>Connect your controller before opening PPSSPP.</li>
            <li>In PPSSPP, open Settings, then Controls and Control mapping.</li>
            <li>Map the PSP buttons and test them in PPSSPP.</li>
          </ol>
          <Button
            onClick={() => void openEmulator('controller')}
            disabled={busy || emulatorDetection.status !== 'found'}
          >
            {operation === 'controller' ? 'Starting…' : 'Open PPSSPP for controller setup'}
          </Button>
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="mb-5 flex items-start gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
              <Settings2 size={19} />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">General preferences</h2>
              <p className="mt-1 text-xs text-slate-500">Choose how the Windows launcher behaves.</p>
            </div>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <label className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3">
              <span>
                <span className="block text-xs font-semibold text-slate-700">Launch when I sign in</span>
                <span className="mt-1 block text-[11px] text-slate-400">Windows sign-in preference</span>
              </span>
              <input
                type="checkbox"
                checked={applicationDraft.launchAtStartup}
                onChange={(event) =>
                  setApplicationDraft({
                    ...applicationDraft,
                    launchAtStartup: event.currentTarget.checked,
                  })
                }
                disabled={busy}
                className="h-4 w-4 rounded border-slate-300 accent-blue-600"
              />
            </label>
            <div>
              <label htmlFor="close-behavior" className="mb-2 block text-xs font-semibold text-slate-600">
                When closing the launcher
              </label>
              <select
                id="close-behavior"
                value={applicationDraft.closeBehavior}
                onChange={(event) =>
                  setApplicationDraft({
                    ...applicationDraft,
                    closeBehavior: event.currentTarget.value as ApplicationPreferences['closeBehavior'],
                  })
                }
                disabled={busy}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              >
                <option value="quit">Close the application</option>
                <option value="minimize">Minimize to the taskbar</option>
              </select>
            </div>
            <div>
              <label htmlFor="theme" className="mb-2 block text-xs font-semibold text-slate-600">
                Theme
              </label>
              <select
                id="theme"
                value={applicationDraft.theme}
                onChange={(event) =>
                  setApplicationDraft({
                    ...applicationDraft,
                    theme: event.currentTarget.value as ApplicationPreferences['theme'],
                  })
                }
                disabled={busy}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              >
                <option value="light">Light (default)</option>
                <option value="dark">Dark</option>
              </select>
            </div>
          </div>
        </Card>

        {feedback && (
          <div
            role={feedback.kind === 'error' ? 'alert' : 'status'}
            className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-xs leading-5 ${
              feedback.kind === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            {feedback.kind === 'error' ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
            <span>{feedback.message}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <Button onClick={resetSettings} disabled={busy} className="text-slate-600">
              <RotateCcw size={15} />
              {operation === 'reset' ? 'Resetting…' : 'Reset all settings'}
            </Button>
            <Button onClick={restoreSettings} disabled={busy || !canRestoreBackup} className="text-slate-600">
              {operation === 'restore' ? 'Restoring…' : 'Restore backup'}
            </Button>
          </div>
          <Button variant="primary" onClick={saveSettings} disabled={busy}>
            <Save size={15} />
            {operation === 'save' ? 'Saving…' : 'Save settings'}
          </Button>
        </div>
      </div>
    </>
  )
}
