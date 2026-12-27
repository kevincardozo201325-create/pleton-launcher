; Replaces an installed Electron build of PLETON with this one, in the same folder.
; The key is the one electron-builder derives from the app id "com.pleton.launcher".
; User data lives in %APPDATA% and is not touched.
!ifndef LEGACY_KEY
  !define LEGACY_KEY "8e3a3782-673f-5b5e-a61a-eba94678be25"
  !define LEGACY_UNINSTALLER "Uninstall PLETON.exe"
!endif

!macro NSIS_HOOK_PREINSTALL
  ReadRegStr $R0 HKCU "Software\${LEGACY_KEY}" "InstallLocation"
  ${If} $R0 != ""
  ${AndIf} ${FileExists} "$R0\${LEGACY_UNINSTALLER}"
    DetailPrint "Actualizando la instalación anterior de PLETON..."
    ; Run a copy from the temp folder: it cannot remove the old files while it sits among them.
    ; --updated keeps shortcuts and user data; _?= makes ExecWait really wait.
    InitPluginsDir
    CopyFiles /SILENT "$R0\${LEGACY_UNINSTALLER}" "$PLUGINSDIR\pleton-electron-uninstall.exe"
    ExecWait '"$PLUGINSDIR\pleton-electron-uninstall.exe" /S /KEEP_APP_DATA /currentuser --updated _?=$R0' $R1
    DetailPrint "Desinstalador anterior: $R1"
    ${If} $R1 == 0
      DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${LEGACY_KEY}"
      DeleteRegKey HKCU "Software\${LEGACY_KEY}"
    ${EndIf}
    StrCpy $INSTDIR $R0
    SetOutPath $INSTDIR
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; The Electron updater installs silently and asks to be reopened with --force-run.
  ${If} ${Silent}
    ${GetParameters} $R0
    ClearErrors
    ${GetOptions} $R0 "--force-run" $R1
    ${IfNot} ${Errors}
      Exec '"$INSTDIR\${MAINBINARYNAME}.exe"'
    ${EndIf}
  ${EndIf}
!macroend
