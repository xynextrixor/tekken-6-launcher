import type { DesktopResult, GameStatus } from '../types/launcher'
import { useLauncherStore } from '../store/useLauncherStore'

export async function refreshLauncherStatus(): Promise<DesktopResult<GameStatus> | null> {
  const bridge = window.tekkenLauncher
  if (!bridge) return null

  try {
    const result = await bridge.getGameStatus()
    if (result.ok) {
      const store = useLauncherStore.getState()
      store.setGameStatus(result.value)
      if (result.value.launcher === 'ready' && store.currentPage === 'setup') {
        store.navigate('dashboard')
      }
    }
    return result
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'status_refresh_failed',
        message: error instanceof Error ? error.message : 'Could not refresh game status.',
      },
    }
  }
}
