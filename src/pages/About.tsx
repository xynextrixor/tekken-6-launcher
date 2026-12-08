import { Gamepad2, Info, ShieldCheck, Swords } from 'lucide-react'
import { Card } from '../components/ui/Card'
import { PageHeading } from '../components/ui/PageHeading'
import { useAppVersion } from '../hooks/useAppVersion'

export function About() {
  const version = useAppVersion()

  return (
    <>
      <PageHeading
        eyebrow="Application information"
        title="About"
        description="The details behind your dedicated Tekken 6 PSP launcher."
      />

      <Card className="mb-5 overflow-hidden">
        <div className="flex items-center gap-4 border-b border-slate-100 p-6 sm:p-8">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm shadow-blue-600/20">
            <Swords size={27} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Tekken 6 Launcher</h2>
            <p className="mt-1 text-xs text-slate-500">Version {version} · Windows desktop</p>
          </div>
        </div>
        <div className="grid gap-px bg-slate-100 sm:grid-cols-2">
          <div className="bg-white p-5">
            <div className="mb-2 flex items-center gap-2 text-slate-700">
              <Gamepad2 size={16} className="text-blue-600" />
              <h3 className="text-xs font-bold">Emulator</h3>
            </div>
            <p className="text-xs leading-5 text-slate-500">
              Designed for PPSSPP, which is installed and managed separately.
            </p>
          </div>
          <div className="bg-white p-5">
            <div className="mb-2 flex items-center gap-2 text-slate-700">
              <ShieldCheck size={16} className="text-blue-600" />
              <h3 className="text-xs font-bold">Privacy & security</h3>
            </div>
            <p className="text-xs leading-5 text-slate-500">
              The renderer runs with context isolation and no direct Node.js access.
            </p>
          </div>
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <Info size={16} className="text-blue-600" />
          <h2 className="text-sm font-bold text-slate-900">Credits & project scope</h2>
        </div>
        <div className="space-y-3 text-xs leading-5 text-slate-500">
          <p>
            Tekken 6 is a game for PSP. This community launcher is an independent utility and is not
            affiliated with or endorsed by the game&apos;s publisher.
          </p>
          <p>
            PPSSPP is a separate open-source PSP emulator. This application does not bundle the
            emulator, game files, firmware, or cover artwork.
          </p>
          <p>
            ISO validation, existing-file registration, and verified copying are implemented.
            PPSSPP detection and launching are available. Graphics preferences are saved by the
            launcher but must be applied inside PPSSPP. Controller detection is not implemented.
          </p>
        </div>
      </Card>
    </>
  )
}
