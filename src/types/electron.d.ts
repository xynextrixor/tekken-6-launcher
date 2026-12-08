import type { DesktopBridge } from './launcher'

declare global {
  interface Window {
    tekkenLauncher?: DesktopBridge
  }
}

export {}
