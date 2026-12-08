import { ChevronRight } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { useLauncherStore } from '../../store/useLauncherStore'
import type { AppPage } from '../../types/launcher'

const pageNames: Record<AppPage, string> = {
  setup: 'Welcome',
  dashboard: 'Dashboard',
  import: 'Import ISO',
  settings: 'Game settings',
  about: 'About',
}

interface AppShellProps {
  children: React.ReactNode
}

export function AppShell({ children }: AppShellProps) {
  const currentPage = useLauncherStore((state) => state.currentPage)
  const configurationNotice = useLauncherStore((state) => state.configurationNotice)
  const setConfigurationNotice = useLauncherStore((state) => state.setConfigurationNotice)

  return (
    <div className="flex h-screen min-h-[640px] min-w-[920px] bg-slate-50 text-slate-900">
      <Sidebar />
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-[62px] shrink-0 items-center justify-between border-b border-slate-200/80 bg-white px-8">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium text-slate-400">Tekken 6 Launcher</span>
            <ChevronRight size={14} className="text-slate-300" />
            <span className="font-semibold text-slate-700">{pageNames[currentPage]}</span>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-slate-200 px-3 py-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
            <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
              PSP · PPSSPP
            </span>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto px-8 py-8">
          {configurationNotice && (
            <div
              role="alert"
              className="mx-auto mt-5 flex w-full max-w-[980px] items-start justify-between gap-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900"
            >
              <span>{configurationNotice}</span>
              <button
                type="button"
                aria-label="Dismiss settings recovery notice"
                onClick={() => setConfigurationNotice('')}
                className="shrink-0 font-semibold text-amber-800 hover:text-amber-950"
              >
                Dismiss
              </button>
            </div>
          )}
          <div className="mx-auto w-full max-w-[980px]">{children}</div>
        </div>
      </main>
    </div>
  )
}
