; Quota — Windows installer (NSIS 3, Modern UI 2)
; Built by scripts/build-installer.js after electron-builder produces dist/win-unpacked.
Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"

!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!ifndef SRC
  !define SRC "..\dist\win-unpacked"
!endif
!define APPNAME "Quota"
!define LONGNAME "Quota Mod Manager"
!define EXE "Quota.exe"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\QuotaModManager"

Name "${LONGNAME}"
OutFile "..\dist\Quota-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\Quota"
InstallDirRegKey HKCU "Software\Quota" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "Quota ${VERSION} — unofficial Lethal Company mod manager"

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${LONGNAME}"
VIAddVersionKey "FileDescription" "${LONGNAME} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "MIT License"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_BITMAP "installer-header.bmp"
!define MUI_WELCOMEFINISHPAGE_BITMAP "installer-side.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "installer-side.bmp"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Welcome aboard, employee."
!define MUI_WELCOMEPAGE_TEXT "This will install ${LONGNAME} ${VERSION}.$\r$\n$\r$\nQuota finds your Steam copy of Lethal Company, installs mods and their dependencies from Thunderstore (and optionally Nexus Mods), and keeps your modpacks organised.$\r$\n$\r$\nClick Next to continue."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Launch Quota"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "..\LICENSE.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_COMPONENTS
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ; Close a running instance (the updater has already asked it to quit)
  Sleep 800
  nsExec::Exec 'taskkill /IM "${EXE}" /F'
  ; Updates keep the existing install location
  ReadRegStr $0 HKCU "Software\Quota" "InstallDir"
  StrCmp $0 "" +2
    StrCpy $INSTDIR $0
FunctionEnd

; Silent update from inside Quota: relaunch afterwards when asked
Function .onInstSuccess
  IfSilent 0 done
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "--force-run" $R1
  IfErrors done
  Exec '"$INSTDIR\${EXE}"'
  done:
FunctionEnd

Section "Quota (required)" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"
  RMDir /r "$INSTDIR\resources"
  File /r "${SRC}\*.*"
  File "/oname=quota.ico" "icon.ico"
  WriteUninstaller "$INSTDIR\Uninstall Quota.exe"

  WriteRegStr HKCU "Software\Quota" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "${LONGNAME}"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "Publisher" "Quota contributors"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\quota.ico"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall Quota.exe"'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${REGKEY}" "EstimatedSize" "$0"

  CreateDirectory "$SMPROGRAMS\Quota"
  CreateShortcut "$SMPROGRAMS\Quota\Quota Mod Manager.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\quota.ico"
  CreateShortcut "$SMPROGRAMS\Quota\Uninstall Quota.lnk" "$INSTDIR\Uninstall Quota.exe"
SectionEnd

Section "Desktop shortcut" SecDesktop
  CreateShortcut "$DESKTOP\Quota Mod Manager.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\quota.ico"
SectionEnd

Section "Handle Nexus Mods links (nxm://)" SecNxm
  WriteRegStr HKCU "Software\Classes\nxm" "" "URL:Nexus Mods Protocol"
  WriteRegStr HKCU "Software\Classes\nxm" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\nxm\DefaultIcon" "" "$INSTDIR\quota.ico"
  WriteRegStr HKCU "Software\Classes\nxm\shell\open\command" "" '"$INSTDIR\${EXE}" "%1"'
SectionEnd

Section "Open .r2z and .quotapack modpacks with Quota" SecR2z
  WriteRegStr HKCU "Software\Classes\.quotapack" "" "Quota.Modpack"
  WriteRegStr HKCU "Software\Classes\.r2z" "" "Quota.Modpack"
  WriteRegStr HKCU "Software\Classes\Quota.Modpack" "" "Lethal Company modpack"
  WriteRegStr HKCU "Software\Classes\Quota.Modpack\DefaultIcon" "" "$INSTDIR\quota.ico"
  WriteRegStr HKCU "Software\Classes\Quota.Modpack\shell\open\command" "" '"$INSTDIR\${EXE}" "%1"'
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecMain} "The Quota application."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} "Put a shortcut on your desktop."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecNxm} "“Mod manager download” buttons on nexusmods.com will send downloads to Quota."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecR2z} "Double-click .quotapack and .r2z modpack files to import them."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

; ---------------- Uninstaller ----------------
Section "un.Quota" UnSecMain
  SectionIn RO
  nsExec::Exec 'taskkill /IM "${EXE}" /F'
  RMDir /r "$INSTDIR"
  Delete "$DESKTOP\Quota Mod Manager.lnk"
  RMDir /r "$SMPROGRAMS\Quota"
  DeleteRegKey HKCU "${REGKEY}"
  DeleteRegKey HKCU "Software\Quota"
  ReadRegStr $0 HKCU "Software\Classes\nxm\shell\open\command" ""
  StrCmp $0 '"$INSTDIR\${EXE}" "%1"' 0 +2
    DeleteRegKey HKCU "Software\Classes\nxm"
  DeleteRegKey HKCU "Software\Classes\Quota.Modpack"
  DeleteRegKey HKCU "Software\Classes\.r2z"
  DeleteRegKey HKCU "Software\Classes\.quotapack"
SectionEnd

Section /o "un.Remove profiles, mods, cache and settings" UnSecData
  RMDir /r "$APPDATA\Quota"
SectionEnd

!insertmacro MUI_UNFUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${UnSecData} "Deletes all your profiles, downloaded mods and settings. Leave unticked to keep them for a reinstall."
!insertmacro MUI_UNFUNCTION_DESCRIPTION_END
