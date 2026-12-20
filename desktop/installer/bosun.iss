; Bosun desktop — the Windows installer (Inno Setup 6).
;
; Built by .github/workflows/release-win.yml after bin/build-win.sh:
;   ISCC /DAppVersion=1.0.0 /DSourceExe=<path to bosun.exe> /O<out dir> bosun.iss
;
; What it does, and nothing more:
;   - copies bosun.exe, the licence and the notice into the player's own
;     Programs folder (%LOCALAPPDATA%\Programs\Bosun) — no administrator
;     rights, nothing outside the player's account;
;   - adds a Start menu entry, and a desktop shortcut if asked;
;   - registers an uninstaller (Settings → Apps), which removes exactly
;     what was installed.
; What it never touches: the game, its folders, and ~/.bosun (the
; player's own ledger, settings and log — theirs to keep or delete).
; No start-with-Windows entry, no service, no driver, nothing fetched
; from the network.

#ifndef AppVersion
  #error AppVersion is not set (ISCC /DAppVersion=X.Y.Z)
#endif
#ifndef SourceExe
  #error SourceExe is not set (ISCC /DSourceExe=path\to\bosun.exe)
#endif

[Setup]
; the app's identity for upgrades and uninstall — never change it
AppId={{7B6C0A52-3F1E-4C0B-9D6B-B05C1E8BE115}
AppName=Bosun
AppVersion={#AppVersion}
AppVerName=Bosun {#AppVersion}
AppPublisher=MightyOwl4
AppPublisherURL=https://sc-bosun.space
AppSupportURL=https://discord.gg/T8fceZxsze
AppUpdatesURL=https://sc-bosun.space/capture
VersionInfoVersion={#AppVersion}.0
VersionInfoProductName=Bosun
VersionInfoDescription=Bosun desktop setup
VersionInfoCopyright=MightyOwl4 — GNU AGPL-3.0-or-later
; per user, no elevation prompt
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\Bosun
DisableDirPage=yes
DefaultGroupName=Bosun
DisableProgramGroupPage=yes
DisableReadyPage=no
UninstallDisplayIcon={app}\bosun.exe
UninstallDisplayName=Bosun
SetupIconFile=..\assets\bosun.ico
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
; an update over a running Bosun: ask it to close, do not restart it
CloseApplications=yes
RestartApplications=no
OutputBaseFilename=bosun-setup-{#AppVersion}

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"; Flags: unchecked

[Files]
Source: "{#SourceExe}"; DestDir: "{app}"; DestName: "bosun.exe"; Flags: ignoreversion
Source: "..\..\LICENSE"; DestDir: "{app}"; DestName: "LICENSE.txt"; Flags: ignoreversion
Source: "..\..\NOTICE"; DestDir: "{app}"; DestName: "NOTICE.txt"; Flags: ignoreversion

[Icons]
Name: "{group}\Bosun"; Filename: "{app}\bosun.exe"
Name: "{userdesktop}\Bosun"; Filename: "{app}\bosun.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\bosun.exe"; Description: "Start Bosun"; Flags: nowait postinstall skipifsilent

[Messages]
FinishedLabel=Bosun is installed. Your ledger, settings and log live in your own folder (%USERPROFILE%\.bosun) and are never touched by setup or by uninstalling.
