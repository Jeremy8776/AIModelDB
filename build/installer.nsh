; Removes the "start at sign-in" entry (electron/background.js) on a real uninstall.
; An update runs the old uninstaller too, and must keep it.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "AI Model DB"
  ${endIf}
!macroend

; The installer can install for one user, without administrator rights, or for everyone.
; An existing install keeps its kind: the choice page is skipped. Otherwise a machine-wide install
; from 0.11.1 or earlier would stay behind next to a new one in the user's own folder.
; A silent update does not show the page. electron-builder handles it in installer.nsi.
!macro customInstallMode
  !ifndef BUILD_UNINSTALLER
    ${if} $hasPerMachineInstallation == "1"
    ${andIf} $hasPerUserInstallation != "1"
      StrCpy $isForceMachineInstall "1"
    ${endIf}
    ${if} $hasPerUserInstallation == "1"
    ${andIf} $hasPerMachineInstallation != "1"
      StrCpy $isForceCurrentInstall "1"
    ${endIf}
  !endif
!macroend
