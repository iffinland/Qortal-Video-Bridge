; QortalVideoBridge.exe: starts the helper without a console window.
;   QortalVideoBridge.exe              start if needed and open the helper page
;   QortalVideoBridge.exe /background  start if needed (used at login)
Unicode true
!include "FileFunc.nsh"

Name "Qortal Video Bridge"
OutFile "${OUT_DIR}\QortalVideoBridge.exe"
Icon "${BUILD_DIR}\qvb.ico"
RequestExecutionLevel user
SilentInstall silent
VIProductVersion "${VERSION_4}"
VIAddVersionKey "ProductName" "Qortal Video Bridge"
VIAddVersionKey "FileDescription" "Qortal Video Bridge helper launcher"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Qortal Video Bridge"

Section
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/background" $1
  IfErrors open
    ExecShell "" '"$EXEDIR\qvb-node.exe"' '"$EXEDIR\qvb-helper.mjs" --log-to-file' SW_HIDE
    Goto done
  open:
    ExecShell "" '"$EXEDIR\qvb-node.exe"' '"$EXEDIR\qvb-helper.mjs" --log-to-file --open-setup' SW_HIDE
  done:
SectionEnd
