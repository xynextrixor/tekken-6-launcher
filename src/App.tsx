import { useEffect, useState } from 'react'
import { AppShell } from './components/layout/AppShell'
import { About } from './pages/About'
import { Dashboard } from './pages/Dashboard'
import { FirstLaunchSetup } from './pages/FirstLaunchSetup'
import { GameSettings } from './pages/GameSettings'
import { ImportISO } from './pages/ImportISO'
import { useLauncherStore } from './store/useLauncherStore'
import { applyConfigurationToStore } from './utils/applyConfigurationToStore'
import { refreshLauncherStatus } from './utils/refreshLauncherStatus'

export default function App() {
  const [isInitializing, setIsInitializing] = useState(true)
  const currentPage = useLauncherStore((state) => state.currentPage)
  const setEmulatorDetection = useLauncherStore((state) => state.setEmulatorDetection)
  const setConfigurationNotice = useLauncherStore((state) => state.setConfigurationNotice)
  const setCanRestoreBackup = useLauncherStore((state) => state.setCanRestoreBackup)
  const application = useLauncherStore((state) => state.application)
  const setImportStatus = useLauncherStore((state) => state.setImportStatus)
  const setImportError = useLauncherStore((state) => state.setImportError)
  const setCopyProgress = useLauncherStore((state) => state.setCopyProgress)

  useEffect(() => {
    document.documentElement.dataset.theme = application.theme
  }, [application.theme])

  useEffect(() => {
    const unsubscribe = window.tekkenLauncher?.onCopyProgress((progress) => {
      setCopyProgress(progress)
      setImportStatus('copying')
    })
    return unsubscribe
  }, [setCopyProgress, setImportStatus])

  useEffect(() => {
    let active = true
    const bridge = window.tekkenLauncher

    if (!bridge) {
      setImportError('The desktop bridge is unavailable. Restart the launcher and try again.')
      setImportStatus('import-failed')
      setConfigurationNotice('The desktop settings service is unavailable. Restart the launcher and try again.')
      setIsInitializing(false)
      return
    }

    void bridge.getConfiguration().then(async (configurationResult) => {
      if (!active) return
      if (!configurationResult.ok) {
        setImportError(configurationResult.error.message)
        setImportStatus('import-failed')
        setConfigurationNotice(configurationResult.error.message)
        setIsInitializing(false)
        return
      }

      const { configuration, notice, canRestoreBackup } = configurationResult.value
      await applyConfigurationToStore(configuration)
      if (!active) return
      setConfigurationNotice(notice ?? '')
      setCanRestoreBackup(canRestoreBackup)
      const statusResult = await refreshLauncherStatus()
      if (!active) return
      if (!statusResult?.ok) {
        setConfigurationNotice(
          statusResult?.error.message ?? 'The desktop status service is unavailable.',
        )
      }
      const emulatorResult = await bridge.detectEmulator()
      if (!active) return
      if (emulatorResult.ok) {
        setEmulatorDetection(emulatorResult.value)
      } else {
        setEmulatorDetection({
          status: configuration.emulator.executablePath ? 'invalid' : 'not-configured',
          path: configuration.emulator.executablePath,
          message: emulatorResult.error.message,
        })
      }
      setIsInitializing(false)
    }).catch((error: unknown) => {
      if (!active) return
      setImportError(error instanceof Error ? error.message : 'Could not load saved game settings.')
      setImportStatus('import-failed')
      setConfigurationNotice(error instanceof Error ? error.message : 'Could not load saved game settings.')
      setIsInitializing(false)
    })

    return () => {
      active = false
    }
  }, [
    setEmulatorDetection,
    setConfigurationNotice,
    setCanRestoreBackup,
    setImportError,
    setImportStatus,
  ])

  return (
    <AppShell>
      {isInitializing ? (
        <p className="py-16 text-center text-sm font-medium text-slate-500">
          Loading your saved Tekken 6 setup…
        </p>
      ) : (
        <>
          {currentPage === 'setup' && <FirstLaunchSetup />}
          {currentPage === 'dashboard' && <Dashboard />}
          {currentPage === 'import' && <ImportISO />}
          {currentPage === 'settings' && <GameSettings />}
          {currentPage === 'about' && <About />}
        </>
      )}
    </AppShell>
  )
}
