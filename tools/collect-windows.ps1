$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$result = @{ installations = @(); desktopPackageFamilies = @(); processes = @(); processObservation = 'unavailable'; dotnet = @(); limitations = @() }
# No command lines, environment blocks, credential APIs or config contents are requested.
try {
    $all = @(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,CreationDate)
    $claude = @($all | Where-Object { $_.Name -match '^claude([.-].*)?\.exe$' })
    $included = [System.Collections.Generic.HashSet[int]]::new()
    $children = @{}
    foreach ($process in $all) {
        $parentKey = [int]$process.ParentProcessId
        if (-not $children.ContainsKey($parentKey)) { $children[$parentKey] = [System.Collections.Generic.List[object]]::new() }
        $children[$parentKey].Add($process)
    }
    $queue = [System.Collections.Generic.Queue[int]]::new()
    foreach ($process in $claude) { if ($included.Add([int]$process.ProcessId)) { $queue.Enqueue([int]$process.ProcessId) } }
    while ($queue.Count -gt 0) {
        $parentKey = $queue.Dequeue()
        foreach ($child in $children[$parentKey]) {
            if ($null -ne $child -and $included.Add([int]$child.ProcessId)) { $queue.Enqueue([int]$child.ProcessId) }
        }
    }
    foreach ($process in $claude) { [void]$included.Add([int]$process.ParentProcessId) }
    $result.processes = @($all | Where-Object { $included.Contains([int]$_.ProcessId) } | ForEach-Object {
        $started = 'unknown'
        if ($_.CreationDate) { $started = $_.CreationDate.ToUniversalTime().ToString('o') }
        @{ pid = [int]$_.ProcessId; parentPid = [int]$_.ParentProcessId; name = $_.Name; started = $started }
    })
    $result.processObservation = 'available'
} catch { $result.limitations += 'Windows process metadata inaccessible.' }
try {
    $commands = @(Get-Command claude.exe,claude.cmd,claude.ps1 -CommandType Application,ExternalScript -All -ErrorAction SilentlyContinue)
    foreach ($command in $commands) {
        $version = 'unknown'
        $kind = 'shim candidate (not executed)'
        if ($command.Source -like '*.exe') {
            $kind = 'executable (installer origin unknown)'
            $v = (Get-Item -LiteralPath $command.Source).VersionInfo.ProductVersion
            if ($v -match '^\d+(\.\d+){1,3}([+-][A-Za-z0-9.-]+)?$') { $version = $v }
        }
        $result.installations += @{ product = 'code'; path = $command.Source; kind = $kind; version = $version }
    }
} catch { $result.limitations += 'Code command discovery incomplete.' }
try {
    $packages = @(Get-AppxPackage -ErrorAction Stop | Where-Object { $_.Name -match 'Claude|Anthropic' })
    foreach ($package in $packages) {
        $result.installations += @{ product = 'desktop'; path = $package.InstallLocation; kind = 'MSIX/Appx candidate'; version = $package.Version.ToString() }
        if ($package.PackageFamilyName) { $result.desktopPackageFamilies += $package.PackageFamilyName }
    }
} catch { $result.limitations += 'MSIX metadata unavailable.' }
foreach ($candidate in @("$env:LOCALAPPDATA\AnthropicClaude\Claude.exe", "$env:LOCALAPPDATA\Programs\Claude\Claude.exe", "$env:LOCALAPPDATA\Claude\Claude.exe")) {
    try {
        if (Test-Path -LiteralPath $candidate -PathType Leaf) {
            $version = (Get-Item -LiteralPath $candidate).VersionInfo.ProductVersion
            if ($version -notmatch '^\d+(\.\d+){1,3}([+-][A-Za-z0-9.-]+)?$') { $version = 'unknown' }
            $result.installations += @{ product = 'desktop'; path = $candidate; kind = 'unpackaged candidate'; version = $version }
        }
    } catch { $result.limitations += 'Desktop executable metadata inaccessible.' }
}
# Enumerate runtime directory names; do not execute dotnet or trigger first-run setup.
foreach ($base in @("$env:ProgramFiles\dotnet\shared", "${env:ProgramFiles(x86)}\dotnet\shared", "$env:USERPROFILE\.dotnet\shared")) {
    try {
        if (Test-Path -LiteralPath $base) {
            foreach ($framework in @(Get-ChildItem -LiteralPath $base -Directory)) {
                foreach ($runtime in @(Get-ChildItem -LiteralPath $framework.FullName -Directory)) {
                    if ($runtime.Name -match '^\d+\.\d+\.\d+([+-][A-Za-z0-9.-]+)?$' -and $framework.Name -match '^Microsoft\.[A-Za-z.]+$') {
                        $result.dotnet += "$($framework.Name) $($runtime.Name)"
                    }
                }
            }
        }
    } catch { $result.limitations += '.NET runtime metadata incomplete.' }
}
$result.limitations += 'Binary version metadata may be absent. npm/WSL/custom installations may require manual verification.'
$result.desktopPackageFamilies = @($result.desktopPackageFamilies | Sort-Object -Unique)
$result.dotnet = @($result.dotnet | Sort-Object -Unique)
$result | ConvertTo-Json -Depth 6 -Compress
