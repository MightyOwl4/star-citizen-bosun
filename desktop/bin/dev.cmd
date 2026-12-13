@echo off
rem Runs dev.ps1 on a machine whose PowerShell refuses scripts: the
rem policy is lifted for this one file and this one run, nothing on
rem the system is changed. Arguments are passed through.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0dev.ps1" %*
