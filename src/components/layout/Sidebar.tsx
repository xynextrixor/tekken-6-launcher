import {
  CircleHelp,
  Disc3,
  Gamepad2,
  LayoutDashboard,
  Settings2,
  Swords,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useLauncherStore } from '../../store/useLauncherStore'
import type { AppPage } from '../../types/launcher'

const navItems: { id: AppPage; label: string; icon: LucideIcon }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'import', label: 'Import ISO', icon: Disc3 },
  { id: 'settings', label: 'Game settings', icon: Settings2 },
  { id: 'about', label: 'About', icon: CircleHelp },
]

export function Sidebar() {
  const currentPage = useLauncherStore((state) => state.currentPage)
  const navigate = useLauncherStore((state) => state.navigate)
  const iso = useLauncherStore((state) => state.iso)
  const gameStatus = useLauncherStore((state) => state.gameStatus)
  const emulatorDetection = useLauncherStore((state) => state.emulatorDetection)

  return (
    <aside className="flex w-[248px] shrink-0 flex-col border-r border-slate-200 bg-white px-4 py-5">
      <div className="flex items-center gap-3 px-2 pb-8">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm shadow-blue-600/20">
          <Swords size={20} strokeWidth={2.2} />
        </div>
        <div>
          <p className="text-sm font-bold tracking-tight text-slate-900">TEKKEN 6</p>
          <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.17em] text-slate-400">
            Game launcher
          </p>
        </div>
      </div>

      <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
        Workspace
      </p>
      <nav className="space-y-1" aria-label="Main navigation">
        {navItems.map(({ id, label, icon: Icon }) => {
          const active = currentPage === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => navigate(id)}
              aria-current={active ? 'page' : undefined}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                active
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
              }`}
            >
              <Icon size={17} strokeWidth={1.9} />
              {label}
            </button>
          )
        })}
      </nav>

      <div className="mt-auto rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
        <div className="mb-3 flex items-center gap-2">
          <Gamepad2 size={16} className="text-slate-500" />
          <span className="text-xs font-semibold text-slate-700">Setup status</span>
        </div>
        <div className="space-y-2.5 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">Game ISO</span>
            <span
              className={
                gameStatus?.iso === 'available' || (!gameStatus && iso)
                  ? 'font-semibold text-emerald-700'
                  : 'font-medium text-slate-400'
              }
            >
              {gameStatus
                ? gameStatus.iso === 'available'
                  ? 'Available'
                  : 'Missing'
                : iso
                  ? 'Checking'
                  : 'Missing'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">PPSSPP</span>
            <span
              className={
                emulatorDetection.status === 'found'
                  ? 'font-semibold text-emerald-700'
                  : 'font-medium text-slate-400'
              }
            >
              {emulatorDetection.status === 'found'
                ? 'Found'
                : emulatorDetection.status === 'missing'
                  ? 'Missing'
                  : emulatorDetection.status === 'invalid'
                    ? 'Invalid path'
                    : 'Not configured'}
            </span>
          </div>
        </div>
        <p className="mt-3 border-t border-slate-200 pt-2.5 text-[10px] leading-4 text-slate-400">
          Import, validation, and PPSSPP launching are available.
        </p>
      </div>
    </aside>
  )
}
