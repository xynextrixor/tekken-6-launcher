!include "nsDialogs.nsh"
!include "LogicLib.nsh"

!ifndef BUILD_UNINSTALLER
  Var desktopShortcutCheckbox
  Var createDesktopShortcut

  !macro customInit
    StrCpy $createDesktopShortcut ${BST_CHECKED}
  !macroend

  !macro customPageAfterChangeDir
    Page custom DesktopShortcutPage DesktopShortcutPageLeave
  !macroend

  Function DesktopShortcutPage
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}

    ${NSD_CreateLabel} 0 0 100% 18u "Choose whether to add a launcher shortcut to your desktop."
    Pop $0
    ${NSD_CreateCheckbox} 0 26u 100% 14u "Create a desktop shortcut"
    Pop $desktopShortcutCheckbox
    ${NSD_Check} $desktopShortcutCheckbox
    nsDialogs::Show
  FunctionEnd

  Function DesktopShortcutPageLeave
    ${NSD_GetState} $desktopShortcutCheckbox $createDesktopShortcut
  FunctionEnd

  !macro customInstall
    ${If} $createDesktopShortcut == ${BST_CHECKED}
      CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      WriteRegStr HKCU "${INSTALL_REGISTRY_KEY}" "DesktopShortcutCreated" "true"
    ${Else}
      Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
      WriteRegStr HKCU "${INSTALL_REGISTRY_KEY}" "DesktopShortcutCreated" "false"
    ${EndIf}
  !macroend
!endif

!macro customUnInstall
  ReadRegStr $0 HKCU "${INSTALL_REGISTRY_KEY}" "DesktopShortcutCreated"
  ${If} $0 == "true"
    Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
  ${EndIf}
!macroend
