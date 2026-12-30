$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
# Opens one Claude Code window: either only its login (mode 'login') or a session (mode 'session'). The caller sets CLAUDE_CONFIG_DIR for this process only; nothing is saved to Windows.
try {
    $info = [System.Diagnostics.ProcessStartInfo]::new()
    $info.FileName = $env:CPM_START_FILE
    $info.WorkingDirectory = $env:CPM_START_FOLDER
    if ($env:CPM_START_MODE -eq 'login') { $info.Arguments = 'auth login' } elseif ($env:CPM_START_MODE -ne 'session') { exit 2 }
    # A shell start gives Claude its own console window; it still inherits this process's environment.
    $info.UseShellExecute = $true
    if (-not $env:CLAUDE_CONFIG_DIR -or -not $info.FileName -or -not $info.WorkingDirectory) { exit 2 }
    $env:CPM_START_FILE = $null
    $env:CPM_START_FOLDER = $null
    $env:CPM_START_MODE = $null
    $process = [System.Diagnostics.Process]::Start($info)
    [Console]::Out.Write("$($process.Id) $($process.StartTime.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffffffZ'))")
} catch { exit 1 }
