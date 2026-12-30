param([string]$Email, [string]$Work)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
# Opens Claude Desktop for one account in a folder of its own, next to the normal Claude Desktop. Without an e-mail it opens the normal one.
# The normal Desktop, its login and its folder are not touched. The e-mail selects the folder and is checked against the addresses registered in the app. This script stores and sends nothing.
if ($env:CPM_OPEN_EMAIL) { $Email = $env:CPM_OPEN_EMAIL; $env:CPM_OPEN_EMAIL = $null }
if ($env:CPM_OPEN_FOLDER) { $Work = $env:CPM_OPEN_FOLDER; $env:CPM_OPEN_FOLDER = $null }
$Email = "$Email".Trim().ToLowerInvariant()
if ($Email -and ($Email.Length -gt 200 -or $Email -notmatch '^[^\s@"<>|&^%]+@[^\s@"<>|&^%]+\.[a-z0-9-]+$')) { Write-Output 'Please give a complete e-mail address, for example name@example.com.'; exit 2 }
# An optional working folder uses Anthropic's documented link for a new Code session: https://claude.com/docs/desktop/deep-links
$link = ''
if ("$Work".Trim()) {
    # A closing backslash swallows the quote on a command line, so C:\ arrives as C:" here.
    $Work = "$Work".Trim().Trim('"')
    if ($Work -match '^[A-Za-z]:$') { $Work += '\' }
    # Refused before anything looks at it: contacting a network path can send Windows credentials to another computer.
    if ($Work -match '^[\\/]{2}|::') { Write-Output 'Network paths are not supported as a working folder. Nothing was opened.'; exit 10 }
    try { $target = Get-Item -LiteralPath $Work -Force -ErrorAction Stop } catch { $target = $null }
    if (-not $target -or -not $target.PSIsContainer -or $target.FullName -notmatch '^[A-Za-z]:\\') { Write-Output 'The working folder was not found or is not a folder on this computer. Nothing was opened.'; exit 10 }
    $link = 'claude://code/new?folder=' + [Uri]::EscapeDataString($target.FullName)
}
try {
    $package = @(Get-AppxPackage -Name 'Claude' | Where-Object { $_.PackageFamilyName -match '^Claude_[a-z0-9]{13}$' })
    if ($package.Count -ne 1) { Write-Output 'Claude Desktop was not found.'; exit 4 }
    $package = $package[0]
    # E-mail addresses registered in ClaudeProfileManager. The one of the existing login means the normal Desktop.
    $registered = @{}
    $store = "$env:LOCALAPPDATA\ClaudeProfileManager\account-emails.json"
    if ($Email -and (Test-Path -LiteralPath $store)) { foreach ($entry in ([System.IO.File]::ReadAllText($store) | ConvertFrom-Json).emails.PSObject.Properties) { $registered["$($entry.Value)"] = $entry.Name } }
    if ($Email -and $registered[$Email] -eq 'account:existing') { $Email = '' }
    if (-not $Email -and $link) { Start-Process -FilePath $link; Write-Output 'Opening your normal Claude Desktop with the working folder.'; exit 0 }
    if (-not $Email) {
        $application = @((Get-AppxPackageManifest $package).Package.Applications.Application)[0].Id
        Start-Process -FilePath "$env:SystemRoot\explorer.exe" -ArgumentList "shell:AppsFolder\$($package.PackageFamilyName)!$application"
        Write-Output 'Opening your normal Claude Desktop.'; exit 0
    }
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $id = [BitConverter]::ToString($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($Email))).Replace('-', '').Substring(0, 16).ToLowerInvariant()
    $name = "ClaudeAccount-$id"
    $folder = "$env:APPDATA\$name"
    # The app saves here if the user chose another folder for this account.
    $choices = "$env:LOCALAPPDATA\ClaudeProfileManager\desktop-folders.json"
    $custom = $null
    if (Test-Path -LiteralPath $choices) { $custom = ([System.IO.File]::ReadAllText($choices) | ConvertFrom-Json).$id }
    if ($custom) {
        if ("$custom" -notmatch '^[A-Za-z]:\\[^"]+$' -or -not (Test-Path -LiteralPath $custom -PathType Container)) { Write-Output 'The folder chosen for this account is not there. Connect its drive, or choose another folder in ClaudeProfileManager.'; exit 7 }
        $folder = $custom
        $marker = "$folder\.claude-profile-manager"
        if (-not (Test-Path -LiteralPath $marker -PathType Leaf) -or [System.IO.File]::ReadAllText($marker).Trim() -ne $id) { Write-Output 'The chosen folder does not belong to this account. Choose it again in ClaudeProfileManager. Nothing was opened.'; exit 8 }
        if ([System.IO.DriveInfo]::new($folder.Substring(0, 3)).DriveType -eq 'Network') { Write-Output 'The chosen folder is on a network drive. Choose another folder in ClaudeProfileManager. Nothing was opened.'; exit 8 }
    }
    # The folder may have changed since it was chosen: a login must never end up in a git repository or behind a link.
    for ($current = $folder; $current; $current = [System.IO.Path]::GetDirectoryName($current)) {
        if (Test-Path -LiteralPath (Join-Path $current '.git')) { Write-Output 'The account folder is inside a git repository. Logins must never be stored there. Choose another folder in ClaudeProfileManager. Nothing was opened.'; exit 8 }
        if ($custom -and ((Get-Item -LiteralPath $current -Force).Attributes -band [System.IO.FileAttributes]::ReparsePoint)) { Write-Output 'The chosen folder is behind a link. Choose another folder in ClaudeProfileManager. Nothing was opened.'; exit 8 }
    }
    # Windows may redirect a Store app's files; the account's folder is then found in the second place.
    $places = @($folder); if (-not $custom) { $places += "$env:LOCALAPPDATA\Packages\$($package.PackageFamilyName)\LocalCache\Roaming\$name" }
    $first = -not @($places | Where-Object { Test-Path -LiteralPath "$_\Local State" }).Count
    # A mistyped address would silently create another empty Desktop.
    if ($first -and $registered.Count -and -not $registered.ContainsKey($Email)) { Write-Output 'This e-mail address is not registered. Add the account in ClaudeProfileManager first, or check the spelling. Nothing was opened.'; exit 9 }
    foreach ($item in @(Get-ChildItem Env:)) { if ($item.Name -match '^(ANTHROPIC_|CLAUDE|AWS_BEARER_TOKEN_BEDROCK$)' -and $item.Name -ne 'CLAUDE_CODE_GIT_BASH_PATH') { Remove-Item -LiteralPath "Env:$($item.Name)" } }
    # Newer versions ignore --user-data-dir unless LOCALAPPDATA has this form. It is set for the started program only.
    if (-not $env:LOCALAPPDATA.StartsWith('\\')) { $env:LOCALAPPDATA = '\\?\' + $env:LOCALAPPDATA }
    Start-Process -FilePath "$($package.InstallLocation)\app\Claude.exe" -ArgumentList ("`"--user-data-dir=$folder`"" + $(if ($link -and -not $first) { " `"$link`"" }))
    # Desktop keeps a lockfile in the folder it really uses.
    for ($i = 0; $i -lt 40; $i++) {
        if (@($places | Where-Object { Test-Path -LiteralPath "$_\lockfile" }).Count) {
            Write-Output $(if ($first) { 'FIRST: Claude Desktop opened a separate window for this account. Sign in there with the e-mail and the code, not with Google and not with "Open Claude".' } else { 'Claude Desktop is open for this account.' }); exit 0
        }
        Start-Sleep -Milliseconds 500
    }
    Write-Output 'This Claude Desktop version did not use the separate folder. If a window opened, it is your normal Claude Desktop. Do not sign in with another account there.'; exit 5
} catch { Write-Output 'Claude Desktop could not be opened for this account. Nothing was changed.'; exit 1 }
