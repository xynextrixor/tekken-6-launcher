# Tekken 6 Launcher

A dedicated Windows desktop launcher for the PSP version of Tekken 6. The app uses Electron, React, TypeScript, Vite, Tailwind CSS, Lucide React, and Zustand. It does not bundle PPSSPP, game files, firmware, or cover artwork.

For an in-depth explanation of the application architecture and its startup, ISO import, configuration, and launch flows, see [How the Launcher Works](docs/architecture.md).




## Requirements

- Node.js 22.12+
- npm

## Run in development

```powershell
npm install
npm run dev
```

## Type-check and build

```powershell
npm run typecheck
npm run build
```

## Build the Windows release

On Windows x64, run:

```powershell
npm run dist:win
```

The command type-checks and builds the app, then creates:

- `release/Tekken6Launcher-Setup.exe` — assisted NSIS installer, with an installation-directory chooser, optional desktop shortcut, Start Menu shortcut, progress, and uninstall support.
- `release/win-unpacked/Tekken6Launcher.exe` — unpacked standalone application.

The installer is per-user and does not require administrator privileges. The application is currently unsigned; Windows SmartScreen may show a publisher warning until a code-signing certificate is configured.

## Install and use

Run `Tekken6Launcher-Setup.exe`, choose an install location, and select whether to create a desktop shortcut. The Start Menu shortcut is created by default. On first launch, the setup screen helps you locate a separately installed PPSSPP executable and register your own Tekken 6 PSP ISO or CSO. Once both are available, the launcher opens the dashboard on future launches.

PPSSPP and game images are not bundled. Configuration stays in Electron's per-user application data folder; updates and uninstall do not erase it.

## Implemented

- Four-page Tekken 6 dashboard, ISO import, game settings, and about screens.
- Windows first-launch setup with saved readiness checks, PPSSPP's official website shortcut, and progress into the dashboard when the ISO and emulator are available.
- Electron Builder Windows x64 packaging with a custom original launcher icon and assisted NSIS installer.
- Secure Electron IPC and preload bridge (`contextIsolation`, sandboxing, disabled Node integration).
- Native ISO/CSO and storage-directory pickers, file validation, progress, copy cancellation, and safe no-overwrite behavior.
- Persistent Tekken 6 ISO path, selected storage directory, import mode, and PPSSPP executable location in the Electron user-data folder.
- PPSSPP executable selection/detection, launch validation, detached process start, and duplicate-launch prevention.
- PPSSPP settings and controller shortcuts open the emulator without a game argument; controller mapping remains in PPSSPP.
- Persistent 1x-6x resolution, fullscreen, VSync, and backend preferences. These are stored in launcher settings only and are not applied to PPSSPP because its installed version/configuration path cannot be safely verified.
- Persistent Windows startup, close behavior, and light-default theme preferences.
- Dashboard refresh for ISO, emulator, storage, and launcher readiness.
- Configuration validation, invalid-settings backup/recovery, confirmed reset, and restore of the most recent valid backup.
- ISO container checks for ISO9660 volume descriptors and CSO headers/index tables; this does not verify game identity or every data block.

## Test

```powershell
npm test
```

## Existing Python utility

`launchpad.py` and `test_launchpad.py` are the original standalone Tkinter utility and are retained unchanged. The Electron app is the new project entry point.
