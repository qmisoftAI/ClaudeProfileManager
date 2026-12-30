$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
# Describes or ends exactly one process that the user selected in the app's Claude list. No command lines are read and nothing else is ended.
$mode = $env:CPM_END_MODE
$self = @("$env:CPM_END_SELF".Split(',') | Where-Object { $_ } | ForEach-Object { [int]$_ })
function Test-Claude($item) { $item.Name -match '^claude([.-].*)?\.exe$' }
function Get-Stamp($item) { if ($item.CreationDate) { $item.CreationDate.ToUniversalTime().ToString('o') } else { 'unknown' } }
# Windows reuses process IDs, so a parent that started after its child is not its parent.
function Get-Parent($item) {
    $parent = $byId[[int]$item.ParentProcessId]
    if ($parent -and $parent.CreationDate -and $item.CreationDate -and [int]$parent.ProcessId -ne [int]$item.ProcessId -and $parent.CreationDate -le $item.CreationDate) { $parent }
}
function Get-Kind($item) {
    $file = "$($item.ExecutablePath)"
    if (-not (Test-Claude $item)) { return 'other' }
    if (-not $file) { return 'unknown' }
    if ($file -match '\\Claude_[0-9.]+_[^\\]*_[a-z0-9]{13}\\|\\AnthropicClaude\\|\\Programs\\Claude\\') { return 'desktop' }
    'code'
}
try {
    $id = [int]$env:CPM_END_PID
    if ($id -le 4 -or $self -contains $id -or $id -eq $PID) { exit 7 }
    $process = $null
    if ($mode -eq 'end') {
        # An open handle keeps Windows from giving this ID to another process until the checks and the end are done.
        try { $process = [System.Diagnostics.Process]::GetProcessById($id) } catch { exit 3 }
        # PowerShell turns a refused property into an empty value instead of an error.
        if (-not $process.Handle) { if ($process.HasExited) { exit 3 }; exit 5 }
    } elseif ($mode -ne 'inspect') { exit 2 }
    $all = @(Get-CimInstance -ClassName Win32_Process -Property ProcessId, ParentProcessId, Name, CreationDate, ExecutablePath, SessionId)
    $byId = @{}; foreach ($entry in $all) { $byId[[int]$entry.ProcessId] = $entry }
    $item = $byId[$id]
    if (-not $item) { exit 3 }
    if (-not $item.CreationDate -or (Get-Stamp $item) -cne $env:CPM_END_STARTED) { exit 4 }
    # Never a service or a program of another Windows user.
    if ([int]$item.SessionId -ne [System.Diagnostics.Process]::GetCurrentProcess().SessionId) { exit 7 }
    $current = $item; $steps = 0
    while ($current -and -not (Test-Claude $current) -and $steps++ -lt 64) { $current = Get-Parent $current }
    if (-not $current -or -not (Test-Claude $current)) { exit 4 }
    if ($mode -eq 'inspect') {
        $kind = Get-Kind $item
        if ($kind -eq 'desktop') { $parent = Get-Parent $item; if ($parent -and (Get-Kind $parent) -eq 'desktop') { $kind = 'desktop-part' } }
        $found = @{ $id = $true }; $children = @()
        do {
            $added = $false
            foreach ($entry in $all) {
                if ($found.ContainsKey([int]$entry.ProcessId)) { continue }
                $parent = Get-Parent $entry
                if ($parent -and $found.ContainsKey([int]$parent.ProcessId)) { $found[[int]$entry.ProcessId] = $true; $added = $true; if ($entry.Name -ne 'conhost.exe') { $children += $entry.Name } }
            }
        } while ($added)
        [Console]::Out.Write((ConvertTo-Json -Compress -Depth 3 ([pscustomobject]@{ name = $item.Name; path = "$($item.ExecutablePath)"; kind = $kind; children = @($children) })))
        exit 0
    }
    if ($item.Name -ine $env:CPM_END_NAME -or "$($item.ExecutablePath)" -ine "$env:CPM_END_PATH") { exit 4 }
    if (-not $process.StartTime -or [math]::Abs(($process.StartTime.ToUniversalTime() - $item.CreationDate.ToUniversalTime()).TotalSeconds) -ge 1) { exit 4 }
    try { $process.Kill() }
    catch { if ($process.HasExited) { exit 0 }; if ($_.Exception.GetBaseException() -is [System.ComponentModel.Win32Exception] -and $_.Exception.GetBaseException().NativeErrorCode -eq 5) { exit 5 }; exit 6 }
    if (-not $process.WaitForExit(5000)) { exit 6 }
    exit 0
} catch { exit 1 }
