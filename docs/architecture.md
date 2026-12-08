# How the Tekken 6 Launcher Works

This guide describes the current implementation: which parts run in the React renderer, how requests reach Electron's main process, where settings are stored, and what happens when an ISO is imported or launched.

The application is dedicated to **Tekken 6 for PSP**. It does not include PPSSPP, a game image, firmware, or a general-purpose game library.

## 1. Architecture at a glance

```mermaid
flowchart LR
  subgraph Renderer["Renderer process"]
    Pages["React pages"]
    Store["Zustand UI state"]
    BridgeApi["Typed window.tekkenLauncher API"]
    Pages <--> Store
    Pages --> BridgeApi
  end

  subgraph Electron["Electron application"]
    Preload["Preload script"]
    IPC["Main-process IPC handlers"]
    Services["Configuration, ISO, emulator, and status services"]
    Preload <--> IPC
    IPC --> Services
  end

  subgraph Windows["Windows and local resources"]
    Dialogs["Native file and folder dialogs"]
    Files["ISO, storage folder, and user settings"]
    PPSSPP["Separately installed PPSSPP process"]
  end

  BridgeApi --> Preload
  Services --> Dialogs
  Services --> Files
  Services --> PPSSPP
  Services -->|"copy progress events"| Preload
  Preload -->|"progress callback"| Store
```

### Why the preload bridge exists

The React renderer does not receive unrestricted Node.js or filesystem access. The window is created with `contextIsolation: true`, `nodeIntegration: false`, and sandboxing enabled. The preload script exposes a small, typed set of operations such as `pickIso`, `importIso`, `getConfiguration`, and `launchTekken6`.

The renderer calls those methods; it does not choose arbitrary IPC channel names or run shell commands. Main-process handlers check that requests came from the launcher window and return structured success/error results. File operations, native dialogs, and process creation stay in Electron's main process.

Key files:

- [Electron main process](../electron/main.ts) — creates the window, initializes services, and registers IPC handlers.
- [Preload bridge](../electron/preload.ts) — exposes the limited renderer API.
- [Shared types](../src/types/launcher.ts) — describes configuration, status, progress, and IPC response shapes.
- [React entry point](../src/App.tsx) — loads saved configuration and chooses which page to show.
- [Zustand store](../src/store/useLauncherStore.ts) — keeps the current page and UI state in memory.

## 2. Startup and first-launch setup

```mermaid
flowchart TD
  A["Electron becomes ready"] --> B["Create ConfigManager in Electron userData"]
  B --> C["Load and validate saved configuration"]
  C --> D["Apply supported Windows application preferences"]
  D --> E["Register trusted IPC handlers and create window"]
  E --> F["React asks for configuration"]
  F --> G["Load values into Zustand"]
  G --> H["Refresh ISO, PPSSPP, and storage status"]
  H --> I{"ISO and PPSSPP available?"}
  I -->|"No"| J["Show one-time setup page"]
  I -->|"Yes"| K["Show Tekken 6 dashboard"]
  J --> L["Choose PPSSPP and register an ISO"]
  L --> H
```

On startup, the main process chooses a settings file under Electron's per-user `userData` directory named `tekken-6-settings.json`. If no file exists, safe defaults are used. The renderer then loads the configuration, refreshes the real file/emulator checks, and updates the UI.

The setup page is shown until both a readable game image and a detectable PPSSPP executable are configured. Once ready, the app moves to the dashboard. The storage folder has its own status, but the launch-ready calculation currently requires the ISO and emulator; storage is not needed to launch an ISO that is already stored elsewhere.

### What “available” means

- **ISO available:** the configured path exists, is readable, and passes the format/container checks. This does not prove that it is Tekken 6, that every block is intact, or that PPSSPP can play it.
- **PPSSPP available:** the configured path is an accessible Windows executable with a PPSSPP-like filename and a readable `MZ` executable header. This does not prove that PPSSPP starts or works correctly.
- **Storage available:** the selected directory exists, is a directory, and is writable.
- **Launcher ready:** the ISO and PPSSPP checks pass. This is a setup status, not a guarantee of successful gameplay.

## 3. Selecting and importing an ISO

PSP images are passed directly to PPSSPP. The launcher does not extract them.

```mermaid
flowchart TD
  A["Choose ISO / CSO"] --> B["Native Windows file picker"]
  B --> C["Main process validates path, extension, readability, and container"]
  C --> D{"Use existing or copy?"}
  D -->|"Existing"| E["Keep source file where it is"]
  D -->|"Copy"| F["Validate destination and available space"]
  F --> G["Create destination without overwriting"]
  G --> H["Copy in chunks and send progress events"]
  H --> I{"Cancelled or error?"}
  I -->|"Yes"| J["Remove incomplete destination and report error"]
  I -->|"No"| K["Verify copied size and source stability"]
  E --> L["Save selected ISO path and import mode"]
  K --> L
  L --> M["Refresh dashboard status"]
```

### Existing ISO mode

The launcher validates the selected `.iso` or `.cso` and saves its existing path. It does not duplicate the file. The file remains wherever it already is.

### Copy ISO mode

Copy mode requires a writable storage directory. Before copying, the service checks for an existing destination file and available disk space. It creates the destination exclusively, so an existing file is never silently overwritten. Copy progress includes bytes copied, total bytes, and percentage.

When copying is cancelled or fails, the service closes file handles and removes the incomplete destination. On completion, it compares the copied byte count and file size with the source and checks that the source did not change during the copy. Only after successful validation is the destination path saved as the registered game image.

The ISO validator checks an ISO9660 volume descriptor or the CSO header and index metadata. These checks detect some malformed files, but are not a full integrity scan or game-identity check.

Implementation: [ISO manager](../electron/services/iso-manager.ts); native dialogs and progress IPC are registered in [main.ts](../electron/main.ts); the page is [ImportISO](../src/pages/ImportISO.tsx).

## 4. Launching Tekken 6

```mermaid
sequenceDiagram
  actor User
  participant UI as Dashboard / React
  participant Preload as Preload bridge
  participant Main as Electron main process
  participant Emulator as EmulatorManager
  participant OS as Windows process API
  participant PPSSPP as PPSSPP

  User->>UI: Click Play Tekken 6
  UI->>Preload: detectEmulator()
  Preload->>Main: emulator:detect
  Main->>Emulator: Validate configured executable
  Emulator-->>UI: Detection result
  UI->>Preload: inspectIso(saved path)
  Preload->>Main: iso:inspect
  Main-->>UI: ISO validation result
  UI->>Preload: launchTekken6()
  Preload->>Main: emulator:launch-game
  Main->>Emulator: Re-check executable and ISO
  Emulator->>OS: spawn(exe, [isoPath], shell:false, detached:true)
  OS-->>Emulator: spawn event and process ID
  Emulator-->>UI: PID and “process started” result
  UI-->>User: Show launch status
```

The dashboard performs setup checks first. The main-process `EmulatorManager` checks them again immediately before launching, so a stale renderer state is not trusted. It starts PPSSPP with the ISO path as one argument; paths containing spaces are not manually quoted, and `shell: false` is used.

### Important distinction: process started vs. game loaded

The success response means Windows emitted a process `spawn` event and returned a process ID. The launcher cannot confirm from that event that PPSSPP displayed a window, loaded Tekken 6, or that the game is playable. The dashboard text deliberately does not claim that it verified gameplay.

### Why a second Play click can say “PPSSPP is already running”

The manager keeps track of the PPSSPP child process that it started. It blocks another launch while that process is still alive; it also blocks simultaneous launch requests while the spawn is pending. This avoids starting duplicate emulator processes.

That guard does **not** send a new ISO to an already-running PPSSPP window or switch the game inside it. If you see “PPSSPP is already running,” use **Alt+Tab** to check the emulator. If it is open but Tekken 6 did not load, exit PPSSPP completely and click Play once from the launcher. The “already running” message alone does not mean the game loaded.

Implementation: [EmulatorManager](../electron/services/emulator-manager.ts), its [launch tests](../electron/services/emulator-manager.test.ts), [emulator IPC handlers](../electron/ipc/emulator.ts), and [Dashboard](../src/pages/Dashboard.tsx).

The **Open PPSSPP** and **Controller settings** shortcuts start PPSSPP without an ISO argument. Controller mapping is handled by PPSSPP; this launcher does not claim to detect connected controllers.

## 5. Settings and persistence

The configuration separates game, emulator, graphics, and application preferences:

```json
{
  "game": {
    "name": "Tekken 6",
    "platform": "PSP",
    "isoPath": "",
    "storageDirectory": "",
    "importMode": "existing"
  },
  "emulator": {
    "executablePath": ""
  },
  "graphics": {
    "resolution": "1x",
    "fullscreen": false,
    "vsync": true,
    "backend": "automatic"
  },
  "application": {
    "launchAtStartup": false,
    "closeBehavior": "quit",
    "theme": "light"
  }
}
```

Settings are stored outside the install directory in the Windows user-data folder, so reinstalling or updating the app does not require reselecting the ISO or PPSSPP path. Configuration writes are queued, written to a temporary file, and renamed into place. The manager validates values when reading and writing them.

If saved configuration is corrupt, the manager preserves a backup, activates safe defaults, and reports a recovery notice. Reset creates a backup before writing defaults; a valid recent backup can be restored.

**Graphics preferences are currently stored by the launcher but are not applied to PPSSPP.** The app avoids editing emulator configuration because the installed PPSSPP version and settings file cannot be safely assumed. Open PPSSPP to change those options there.

Implementation: [ConfigManager](../electron/services/config-manager.ts); the settings UI is [GameSettings](../src/pages/GameSettings.tsx).

## 6. Security and error handling

- The renderer has no direct Node.js filesystem or process API.
- The preload exposes named operations rather than unrestricted IPC or shell execution.
- Main-process IPC rejects requests from untrusted frames.
- ISO paths, storage paths, and executable paths are validated in the main process.
- PPSSPP is started with `spawn` and an argument array; shell command construction is not used.
- Service errors are converted into structured `{ ok: false, error: { code, message } }` responses for the UI.
- Copy cancellation is tied to the requesting launcher window, and incomplete files are cleaned up.

## 7. Build and run

From the project directory on Windows:

```powershell
npm install
npm run dev
```

`npm run dev` starts the Electron application and its Vite renderer. Opening the Vite URL in a normal browser is not the desktop app: the browser has no Electron preload bridge, so native pickers, saved configuration, import, and launching will not work there.

Useful checks and builds:

```powershell
npm test
npm run typecheck
npm run build
npm run dist:win
```

The Windows packaging command produces an NSIS installer and an unpacked application under `release/`. PPSSPP and the Tekken 6 ISO remain separate and are not bundled. The installer is per-user; application settings are stored in user data rather than under the installation directory.

## 8. Source map

| Area | Main files |
| --- | --- |
| Electron startup, window, and IPC | [main.ts](../electron/main.ts), [preload.ts](../electron/preload.ts) |
| Configuration and backup/recovery | [config-manager.ts](../electron/services/config-manager.ts) |
| ISO inspection, copy, progress, and cancellation | [iso-manager.ts](../electron/services/iso-manager.ts) |
| PPSSPP validation and launch | [emulator-manager.ts](../electron/services/emulator-manager.ts), [emulator.ts](../electron/ipc/emulator.ts) |
| Dashboard status | [game-status-manager.ts](../electron/services/game-status-manager.ts) |
| Renderer startup and navigation | [App.tsx](../src/App.tsx), [useLauncherStore.ts](../src/store/useLauncherStore.ts) |
| User-facing pages | [Dashboard.tsx](../src/pages/Dashboard.tsx), [ImportISO.tsx](../src/pages/ImportISO.tsx), [GameSettings.tsx](../src/pages/GameSettings.tsx), [FirstLaunchSetup.tsx](../src/pages/FirstLaunchSetup.tsx) |
