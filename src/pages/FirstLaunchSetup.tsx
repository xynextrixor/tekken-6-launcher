import { useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  ExternalLink,
  Gamepad2,
  LoaderCircle,
  MonitorPlay,
  Upload,
} from 'lucide-react'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { PageHeading } from '../components/ui/PageHeading'
import { useLauncherStore } from '../store/useLauncherStore'

export function FirstLaunchSetup() {
  const gameStatus = useLauncherStore((state) => state.gameStatus)
  const navigate = useLauncherStore((state) => state.navigate)
  const [openingWebsite, setOpeningWebsite] = useState(false)
  const [error, setError] = useState('')

  const emulatorReady = gameStatus?.emulator === 'available'
  const isoReady = gameStatus?.iso === 'available'
  const completedSteps = Number(emulatorReady) + Number(isoReady)
  const setupComplete = completedSteps === 2
  const bridge = window.tekkenLauncher

  async function openPpssppWebsite() {
    if (!bridge) {
      setError('The desktop browser service is unavailable. Restart the launcher and try again.')
      return
    }

    setOpeningWebsite(true)
    setError('')
    try {
      const result = await bridge.openOfficialPpssppWebsite()
      if (!result.ok) setError(result.error.message)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not open the PPSSPP website.')
    } finally {
      setOpeningWebsite(false)
    }
  }

  return (
    <>
      <PageHeading
        eyebrow="Welcome"
        title="Let's get Tekken 6 ready"
        description="A short, one-time setup connects your own PSP game image and separately installed PPSSPP."
      />

      <Card className="mb-5 overflow-hidden p-5 sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Gamepad2 size={21} />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {setupComplete ? 'Setup complete' : 'Your setup progress'}
              </h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                {setupComplete
                  ? 'Your saved game image and PPSSPP location are ready. Opening the dashboard…'
                  : `${completedSteps} of 2 setup steps complete`}
              </p>
            </div>
          </div>
          <div className="w-full sm:w-44">
            <div
              className="h-2 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-label="Launcher setup progress"
              aria-valuemin={0}
              aria-valuemax={2}
              aria-valuenow={completedSteps}
            >
              <div
                className="h-full rounded-full bg-blue-600 transition-[width]"
                style={{ width: `${completedSteps * 50}%` }}
              />
            </div>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="flex flex-col p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <MonitorPlay size={19} />
            </span>
            {emulatorReady ? (
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                <CheckCircle2 size={15} /> Available
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                <CircleAlert size={15} /> Required
              </span>
            )}
          </div>
          <h2 className="text-sm font-bold text-slate-900">1. Locate PPSSPP</h2>
          <p className="mt-2 flex-1 text-xs leading-5 text-slate-500">
            PPSSPP is required to run the PSP game and must be installed separately. Browse to its
            Windows executable; this launcher does not download or bundle it.
          </p>
          <Button onClick={() => navigate('settings')} className="mt-5">
            {emulatorReady ? 'Review PPSSPP location' : 'Browse for PPSSPP'}
            <ArrowRight size={14} />
          </Button>
          <Button
            onClick={() => void openPpssppWebsite()}
            disabled={openingWebsite}
            className="mt-2"
          >
            {openingWebsite ? <LoaderCircle size={14} className="animate-spin" /> : <ExternalLink size={14} />}
            Official PPSSPP website
          </Button>
        </Card>

        <Card className="flex flex-col p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Upload size={19} />
            </span>
            {isoReady ? (
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                <CheckCircle2 size={15} /> Available
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                <CircleAlert size={15} /> Required
              </span>
            )}
          </div>
          <h2 className="text-sm font-bold text-slate-900">2. Add your Tekken 6 ISO</h2>
          <p className="mt-2 flex-1 text-xs leading-5 text-slate-500">
            Select your own Tekken 6 PSP ISO or CSO. You can register it in place or copy it to a
            separate game storage folder; the image is never extracted.
          </p>
          <Button onClick={() => navigate('import')} className="mt-5">
            {isoReady ? 'Review game image' : 'Import Tekken 6 ISO'}
            <ArrowRight size={14} />
          </Button>
        </Card>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </p>
      )}

      <p className="mt-5 text-center text-[11px] leading-5 text-slate-400">
        Your ISO and PPSSPP installation stay outside the launcher. Settings are saved in your
        Windows user data folder and are not removed during updates or uninstall.
      </p>
    </>
  )
}
