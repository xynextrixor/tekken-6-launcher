import { useState } from 'react'
import {
  ArrowUpRight,
  Check,
  CircleAlert,
  Disc3,
  FolderOpen,
  Gamepad2,
  MonitorPlay,
  RefreshCw,
  Settings2,
  Swords,
} from 'lucide-react'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { PageHeading } from '../components/ui/PageHeading'
import { useLauncherStore } from '../store/useLauncherStore'
import { formatFileSize } from '../utils/formatFileSize'
import type { LaunchStatus } from '../types/launcher'
import { refreshLauncherStatus } from '../utils/refreshLauncherStatus'

const launchStatusLabels: Record<LaunchStatus, string> = {
  idle: 'Checking setup',
  'checking-emulator': 'Checking PPSSPP',
  'checking-game-iso': 'Checking Tekken 6 ISO',
  'ready-to-launch': 'Ready to launch',
  launching: 'Starting PPSSPP',
  'emulator-started': 'PPSSPP started',
  'launch-failed': 'Launch failed',
}

export function Dashboard() {
  const iso = useLauncherStore((state) => state.iso)
  const emulatorPath = useLauncherStore((state) => state.emulatorPath)
  const emulatorDetection = useLauncherStore((state) => state.emulatorDetection)
  const storageDirectory = useLauncherStore((state) => state.storageDirectory)
  const gameStatus = useLauncherStore((state) => state.gameStatus)
  const navigate = useLauncherStore((state) => state.navigate)
  const launchStatus = useLauncherStore((state) => state.launchStatus)
  const launchError = useLauncherStore((state) => state.launchError)
  const launchProcessId = useLauncherStore((state) => state.launchProcessId)
  const setEmulatorDetection = useLauncherStore((state) => state.setEmulatorDetection)
  const setLaunchStatus = useLauncherStore((state) => state.setLaunchStatus)
  const setLaunchError = useLauncherStore((state) => state.setLaunchError)
  const setLaunchProcessId = useLauncherStore((state) => state.setLaunchProcessId)
  const [refreshingStatus, setRefreshingStatus] = useState(false)
  const [statusError, setStatusError] = useState('')
  const launchPending =
    launchStatus === 'checking-emulator' ||
    launchStatus === 'checking-game-iso' ||
    launchStatus === 'ready-to-launch' ||
    launchStatus === 'launching'
  const ready = gameStatus
    ? gameStatus.launcher === 'ready'
    : Boolean(iso && emulatorDetection.status === 'found')
  const displayedLaunchStatus =
    launchStatus === 'idle' ? (ready ? 'Ready to launch' : 'Needs setup') : launchStatusLabels[launchStatus]

  async function refreshStatus() {
    setRefreshingStatus(true)
    setStatusError('')
    try {
      const result = await refreshLauncherStatus()
      if (!result) setStatusError('The desktop status service is unavailable.')
      else if (!result.ok) setStatusError(result.error.message)
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : 'Could not refresh game status.')
    } finally {
      setRefreshingStatus(false)
    }
  }

  async function launchGame() {
    const bridge = window.tekkenLauncher
    setLaunchError('')
    setLaunchProcessId(null)
    if (!bridge) {
      setLaunchError('The desktop emulator service is unavailable. Restart the launcher and try again.')
      setLaunchStatus('launch-failed')
      return
    }

    try {
      setLaunchStatus('checking-emulator')
      const detectionResult = await bridge.detectEmulator()
      if (!detectionResult.ok) throw new Error(detectionResult.error.message)
      setEmulatorDetection(detectionResult.value)
      if (detectionResult.value.status !== 'found') {
        throw new Error(detectionResult.value.message)
      }

      setLaunchStatus('checking-game-iso')
      const configurationResult = await bridge.getConfiguration()
      if (!configurationResult.ok) throw new Error(configurationResult.error.message)
      const isoPath = configurationResult.value.configuration.game.isoPath
      if (!isoPath) throw new Error('Import or select your Tekken 6 ISO before launching.')

      const isoResult = await bridge.inspectIso(isoPath)
      if (!isoResult.ok) throw new Error(`Tekken 6 ISO check failed: ${isoResult.error.message}`)

      setLaunchStatus('ready-to-launch')
      await new Promise<void>((resolveReady) => window.requestAnimationFrame(() => resolveReady()))
      setLaunchStatus('launching')
      const launchResult = await bridge.launchTekken6()
      if (!launchResult.ok) throw new Error(launchResult.error.message)

      setLaunchProcessId(launchResult.value.pid)
      setLaunchError(launchResult.value.message)
      setLaunchStatus('emulator-started')
    } catch (error) {
      setLaunchError(error instanceof Error ? error.message : 'Could not launch Tekken 6.')
      setLaunchStatus('launch-failed')
    }
  }

  return (
    <>
      <PageHeading
        eyebrow="Your fight starts here"
        title="Tekken 6"
        description="A dedicated home for your Tekken 6 PSP game image and PPSSPP setup."
      />

      <Card className="relative mb-6 overflow-hidden p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-8 -top-12 select-none text-[250px] font-black leading-none tracking-tighter text-blue-50/80">
          6
        </div>
        <div className="relative grid gap-8 md:grid-cols-[1fr_260px] md:items-center">
          <div>
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-blue-100 bg-blue-50 px-3 py-1.5 text-[11px] font-bold text-blue-700">
              <Gamepad2 size={13} />
              PSP EDITION
            </div>
            <h2 className="max-w-lg text-4xl font-black tracking-[-0.045em] text-slate-900 sm:text-5xl">
              The King of
              <br />
              Iron Fist returns.
            </h2>
            <p className="mt-4 max-w-md text-sm leading-6 text-slate-500">
              Launch your Tekken 6 PSP image with PPSSPP. This launcher does not include game files
              or an emulator.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Button
                variant="primary"
                disabled={launchPending || !ready}
                onClick={launchGame}
                className="px-5 py-3"
              >
                <Swords size={16} />
                {launchPending ? 'Launching…' : 'Play Tekken 6'}
              </Button>
              <Button onClick={() => navigate('settings')} className="py-3">
                <Settings2 size={16} />
                Configure game
              </Button>
            </div>
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2.5">
              <p className="text-xs font-semibold text-slate-700">
                {displayedLaunchStatus}
                {launchProcessId ? ` · PID ${launchProcessId}` : ''}
              </p>
              {(launchError || launchStatus === 'emulator-started') && (
                <p
                  role={launchStatus === 'launch-failed' ? 'alert' : undefined}
                  className={`mt-1 text-[11px] leading-4 ${
                    launchStatus === 'launch-failed' ? 'text-red-600' : 'text-slate-500'
                  }`}
                >
                  {launchError}
                </p>
              )}
            </div>
          </div>

          <div className="relative mx-auto flex aspect-[4/3] w-full max-w-[260px] items-center justify-center overflow-hidden rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 via-white to-slate-100">
            <div className="absolute left-5 top-5 flex items-center gap-1.5 rounded-md bg-white/90 px-2 py-1 text-[9px] font-bold tracking-[0.14em] text-slate-500">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
              PSP
            </div>
            <div className="absolute -bottom-6 -right-3 text-[154px] font-black leading-none tracking-tighter text-blue-100">
              6
            </div>
            <div className="relative text-center">
              <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-600/20">
                <Swords size={24} />
              </div>
              <p className="text-xl font-black tracking-[-0.04em] text-slate-900">TEKKEN</p>
              <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.25em] text-blue-600">
                Custom artwork area
              </p>
            </div>
          </div>
        </div>
      </Card>

      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-800">Game setup</h3>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => void refreshStatus()}
            disabled={refreshingStatus}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-700 disabled:opacity-50"
          >
            <RefreshCw size={13} className={refreshingStatus ? 'animate-spin' : ''} />
            {refreshingStatus ? 'Refreshing…' : 'Refresh status'}
          </button>
          <button
            type="button"
            onClick={() => navigate('settings')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
          >
            View settings <ArrowUpRight size={13} />
          </button>
        </div>
      </div>

      {statusError && (
        <p role="alert" className="mb-3 text-xs text-red-600">
          {statusError}
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <div className="mb-4 flex items-center justify-between">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Disc3 size={18} />
            </span>
            {gameStatus?.iso === 'available' || (!gameStatus && iso) ? (
              <Check size={16} className="text-emerald-600" />
            ) : (
              <CircleAlert size={16} className="text-amber-500" />
            )}
          </div>
          <p className="text-xs font-semibold text-slate-500">
            Game ISO · {gameStatus ? (gameStatus.iso === 'available' ? 'Available' : 'Missing') : 'Checking'}
          </p>
          <p className="mt-1 truncate text-sm font-bold text-slate-800">
            {iso ? iso.name : gameStatus?.isoMessage ?? 'Not selected'}
          </p>
          <p className="mt-1 truncate text-[11px] text-slate-400">
            {iso ? formatFileSize(iso.size) : 'Add your own game image'}
          </p>
        </Card>

        <Card className="p-4">
          <div className="mb-4 flex items-center justify-between">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <MonitorPlay size={18} />
            </span>
            {gameStatus?.emulator === 'available' ||
            (!gameStatus && emulatorDetection.status === 'found') ? (
              <Check size={16} className="text-emerald-600" />
            ) : (
              <CircleAlert size={16} className="text-amber-500" />
            )}
          </div>
          <p className="text-xs font-semibold text-slate-500">
            PPSSPP · {gameStatus ? (gameStatus.emulator === 'available' ? 'Available' : 'Missing') : 'Checking'}
          </p>
          <p className="mt-1 truncate text-sm font-bold text-slate-800">
            {emulatorDetection.status === 'found'
              ? 'PPSSPP found'
              : emulatorDetection.status === 'missing'
                ? 'PPSSPP missing'
                : emulatorDetection.status === 'invalid'
                  ? 'Invalid path'
                  : 'Not configured'}
          </p>
          <p className="mt-1 truncate text-[11px] text-slate-400">
            {emulatorPath || gameStatus?.emulatorMessage || 'Install PPSSPP separately'}
          </p>
          {emulatorDetection.status === 'found' && (
            <p className="mt-1 text-[10px] text-slate-400">Executable found; launch not yet verified</p>
          )}
        </Card>

        <Card className="p-4">
          <div className="mb-4 flex items-center justify-between">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
              <FolderOpen size={18} />
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-1 text-[9px] font-bold uppercase tracking-wide text-slate-500">
              {gameStatus ? (gameStatus.storage === 'available' ? 'Available' : 'Missing') : 'Checking'}
            </span>
          </div>
          <p className="text-xs font-semibold text-slate-500">Game location</p>
          <p className="mt-1 truncate text-sm font-bold text-slate-800">
            {storageDirectory || 'Not set'}
          </p>
          <p className="mt-1 truncate text-[11px] text-slate-400">
            {iso ? iso.path : gameStatus?.storageMessage ?? 'Choose an ISO in Import ISO'}
          </p>
        </Card>

        <Card className="p-4">
          <div className="mb-4 flex items-center justify-between">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Check size={18} />
            </span>
            <span
              className={`rounded-full px-2 py-1 text-[9px] font-bold uppercase tracking-wide ${
                gameStatus?.launcher === 'ready'
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-700'
              }`}
            >
              {gameStatus?.launcher === 'ready' ? 'Ready' : gameStatus ? 'Needs attention' : 'Checking'}
            </span>
          </div>
          <p className="text-xs font-semibold text-slate-500">Launcher status</p>
          <p className="mt-1 text-sm font-bold text-slate-800">
            {gameStatus?.launcher === 'ready' ? 'Ready to launch' : 'Review setup'}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Storage is required for copying, not for launching an already registered ISO.
          </p>
        </Card>
      </div>

      <Card className="mt-4 flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
            <FolderOpen size={16} />
          </div>
          <div>
            <p className="text-xs font-bold text-slate-800">
              {ready ? 'Setup details are in place' : 'Finish setting up your game'}
            </p>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              {ready
                ? 'Your ISO and emulator path are saved in the current session.'
                : 'Select your Tekken 6 ISO and enter the location of PPSSPP.'}
            </p>
          </div>
        </div>
        <Button onClick={() => navigate('import')} className="shrink-0">
          Import ISO <ArrowUpRight size={15} />
        </Button>
      </Card>
    </>
  )
}
