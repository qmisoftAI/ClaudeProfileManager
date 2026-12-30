@echo off
rem Usage: open-claude name@example.com   ("" instead of an e-mail: your normal Claude Desktop)
rem Optional second argument: a working folder for a new Code session, for example  open-claude name@example.com C:\Projects\App
powershell.exe -NoLogo -NoProfile -File "%~dp0tools\open-claude.ps1" "%~1" "%~2"
