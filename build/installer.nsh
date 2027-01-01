; Removes the "start at sign-in" entry (electron/background.js) on a real uninstall.
; An update runs the old uninstaller too, and must keep it.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "AI Model DB"
  ${endIf}
!macroend
