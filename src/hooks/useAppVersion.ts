import { useEffect, useState } from 'react'

export function useAppVersion() {
  const [version, setVersion] = useState('0.1.0')

  useEffect(() => {
    let active = true
    const bridge = window.tekkenLauncher

    if (!bridge) return

    void bridge
      .getAppVersion()
      .then((appVersion) => {
        if (active) setVersion(appVersion)
      })
      .catch(() => {
        if (active) setVersion('Unavailable')
      })

    return () => {
      active = false
    }
  }, [])

  return version
}
