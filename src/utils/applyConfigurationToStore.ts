import type { GameConfiguration } from '../types/launcher'
import { useLauncherStore } from '../store/useLauncherStore'

export async function applyConfigurationToStore(configuration: GameConfiguration) {
  const store = useLauncherStore.getState()
  store.setStorageDirectory(configuration.game.storageDirectory)
  store.setImportMode(configuration.game.importMode)
  store.setEmulatorPath(configuration.emulator.executablePath)
  store.setPreferences(configuration.graphics, configuration.application)
  store.setGameStatus(null)
  store.setLaunchStatus('idle')
  store.setLaunchError('')
  store.setLaunchProcessId(null)
  store.selectIso(null)

  if (!configuration.game.isoPath) {
    store.setImportError('')
    store.setImportStatus('no-iso-selected')
    return
  }

  store.setImportError('')
  store.setImportStatus('validating')
  const bridge = window.tekkenLauncher
  if (!bridge) {
    store.setImportError('The desktop ISO service is unavailable.')
    store.setImportStatus('import-failed')
    return
  }

  const result = await bridge.inspectIso(configuration.game.isoPath)
  if (!result.ok) {
    store.setImportError(`Saved ISO is unavailable: ${result.error.message}`)
    store.setImportStatus('import-failed')
    return
  }

  store.selectIso(result.value)
  store.setImportStatus('ready-to-import')
}
