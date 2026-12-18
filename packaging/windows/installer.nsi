; Qortal Video Bridge helper installer: for this user, no administrator needed.
Unicode true
!include "MUI2.nsh"

!define APP_NAME "Qortal Video Bridge"
!define APP_KEY "QortalVideoBridge"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_KEY}"
!define RUN_KEY "Software\Microsoft\Windows\CurrentVersion\Run"

Name "${APP_NAME}"
OutFile "${OUT_DIR}\QortalVideoBridge-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\${APP_KEY}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
VIProductVersion "${VERSION_4}"
VIAddVersionKey "ProductName" "${APP_NAME}"
VIAddVersionKey "FileDescription" "${APP_NAME} helper setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "${APP_NAME}"

!define MUI_ICON "${BUILD_DIR}\qvb.ico"
!define MUI_UNICON "${BUILD_DIR}\qvb.ico"
!define MUI_WELCOMEPAGE_TITLE "Install the ${APP_NAME} helper"
!define MUI_WELCOMEPAGE_TEXT "This small helper prepares videos on this computer for the ${APP_NAME} app in Qortal Hub.$\r$\n$\r$\nIt starts by itself when you log in and runs quietly in the background. At first start it downloads its video tools (yt-dlp and ffmpeg) and checks them.$\r$\n$\r$\nClick Install to continue."
!define MUI_FINISHPAGE_TITLE "The helper is installed"
!define MUI_FINISHPAGE_TEXT "Next, the helper page opens in your browser and shows when the video tools are ready. Then open the ${APP_NAME} app in Qortal Hub."
!define MUI_FINISHPAGE_RUN "$INSTDIR\QortalVideoBridge.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open the helper page"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

!macro StopHelper
  ; Only this helper's Node (qvb-node.exe), never other Node programs.
  nsExec::Exec 'taskkill /F /IM qvb-node.exe'
  Pop $0
  Sleep 500
!macroend

Section "Install"
  !insertmacro StopHelper
  SetOutPath "$INSTDIR"
  File "${BUILD_DIR}\app\qvb-node.exe"
  File "${BUILD_DIR}\app\qvb-helper.mjs"
  File "${BUILD_DIR}\app\qvb-helper.mjs.LEGAL.txt"
  File "${BUILD_DIR}\app\NODE-LICENSE.txt"
  File "${BUILD_DIR}\app\VERSION"
  File "${BUILD_DIR}\QortalVideoBridge.exe"
  File "${BUILD_DIR}\qvb.ico"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateShortcut "$SMPROGRAMS\${APP_NAME}.lnk" "$INSTDIR\QortalVideoBridge.exe" "" "$INSTDIR\qvb.ico"
  WriteRegStr HKCU "${RUN_KEY}" "${APP_KEY}" '"$INSTDIR\QortalVideoBridge.exe" /background'

  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "${APP_NAME} helper"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "${APP_NAME}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\qvb.ico"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegStr HKCU "${UNINSTALL_KEY}" "URLInfoAbout" "https://github.com/iffinland/Qortal-Video-Bridge"
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1

  ; A silent install (/S) has no finish page: start the helper in the background.
  IfSilent 0 +2
    Exec '"$INSTDIR\QortalVideoBridge.exe" /background'
SectionEnd

Section "Uninstall"
  !insertmacro StopHelper
  DeleteRegValue HKCU "${RUN_KEY}" "${APP_KEY}"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  Delete "$SMPROGRAMS\${APP_NAME}.lnk"
  Delete "$INSTDIR\qvb-node.exe"
  Delete "$INSTDIR\qvb-helper.mjs"
  Delete "$INSTDIR\qvb-helper.mjs.LEGAL.txt"
  Delete "$INSTDIR\NODE-LICENSE.txt"
  Delete "$INSTDIR\VERSION"
  Delete "$INSTDIR\QortalVideoBridge.exe"
  Delete "$INSTDIR\qvb.ico"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  ; The downloaded tools (yt-dlp, ffmpeg), settings and log.
  RMDir /r "$LOCALAPPDATA\QortalVideoBridge"
SectionEnd
