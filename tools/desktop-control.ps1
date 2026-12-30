$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
# Reports, closes or starts Claude Desktop only. A process belongs to Desktop when its file lies in Desktop's own package or data folder;
# names are never used for that, so Claude Code from any other folder and every other program are left alone. No command lines are read.
$mode = $env:CPM_DESKTOP_MODE
$approved = @("$env:CPM_DESKTOP_TASKS".Split(',') | Where-Object { $_ } | ForEach-Object { [int]$_ })
$force = $env:CPM_DESKTOP_FORCE -eq '1'
$denied = $false
# Closing the window only hides Desktop next to the clock. Windows' own "session is ending" message makes it quit properly and save its state.
function Request-DesktopQuit([int[]]$ids) {
    Add-Type -Namespace Cpm -Name Quit -MemberDefinition @'
[DllImport("user32.dll")] static extern bool EnumWindows(Callback callback, IntPtr value);
[DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
[DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr w, IntPtr l, uint flags, uint timeout, out IntPtr result);
delegate bool Callback(IntPtr window, IntPtr value);
public static void Ask(int[] ids) {
    EnumWindows((window, value) => {
        uint process; IntPtr result;
        GetWindowThreadProcessId(window, out process);
        if (Array.IndexOf(ids, (int)process) >= 0) {
            SendMessageTimeout(window, 0x0011, IntPtr.Zero, new IntPtr(1), 2, 2000, out result);
            SendMessageTimeout(window, 0x0016, new IntPtr(1), new IntPtr(1), 2, 2000, out result);
        }
        return true;
    }, IntPtr.Zero);
}
'@
    [Cpm.Quit]::Ask($ids)
}
# Asks Windows' Restart Manager which programs hold files in the folder. File names are passed on; no file is opened.
function Get-FolderHolder([string]$folder) {
    Add-Type -Namespace Cpm -Name Holders -UsingNamespace System.Collections.Generic -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)] struct Unique { public int Id; public System.Runtime.InteropServices.ComTypes.FILETIME Start; }
[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Info { public Unique Process; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string App; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string Service; public int Type; public uint Status; public uint Session; [MarshalAs(UnmanagedType.Bool)] public bool Restartable; }
[DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmStartSession(out uint session, int flags, System.Text.StringBuilder key);
[DllImport("rstrtmgr.dll")] static extern int RmEndSession(uint session);
[DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmRegisterResources(uint session, uint files, string[] names, uint apps, IntPtr app, uint services, string[] service);
[DllImport("rstrtmgr.dll")] static extern int RmGetList(uint session, out uint needed, ref uint count, [In, Out] Info[] list, ref uint reasons);
public static string[] Find(string[] files) {
    uint session; var result = new List<string>();
    if (RmStartSession(out session, 0, new System.Text.StringBuilder(64)) != 0) return result.ToArray();
    try {
        if (RmRegisterResources(session, (uint)files.Length, files, 0, IntPtr.Zero, 0, null) != 0) return result.ToArray();
        uint needed = 0, count = 64, reasons = 0; var list = new Info[64];
        int code = RmGetList(session, out needed, ref count, list, ref reasons);
        if (code == 234) { count = needed + 16; list = new Info[count]; code = RmGetList(session, out needed, ref count, list, ref reasons); }
        if (code == 0) for (int i = 0; i < count; i++) result.Add(list[i].Process.Id + "|" + list[i].Service + "|" + list[i].App);
    } finally { RmEndSession(session); }
    return result.ToArray();
}
'@
    $files = @(Get-ChildItem -LiteralPath $folder -File -Force -ErrorAction SilentlyContinue) + @(Get-ChildItem -LiteralPath $folder -Directory -Force -ErrorAction SilentlyContinue | Sort-Object { $_.Name -ne 'vm_bundles' } | Get-ChildItem -File -Recurse -Force -ErrorAction SilentlyContinue | Select-Object -First 4000)
    if (-not $files.Count) { return }
    foreach ($line in [Cpm.Holders]::Find([string[]]@($files | ForEach-Object { $_.FullName }))) {
        $part = $line.Split('|', 3)
        $process = Get-Process -Id ([int]$part[0]) -ErrorAction SilentlyContinue
        [pscustomobject]@{ pid = [int]$part[0]; name = $(if ($process) { "$($process.ProcessName).exe" } else { $part[2] }); service = $part[1] }
    }
}
function Get-DesktopProcess($package) {
    $install = $package.InstallLocation.TrimEnd('\') + '\'
    $data = @("$env:LOCALAPPDATA\Claude-Data\$($package.PackageFamilyName)\", "$env:LOCALAPPDATA\Packages\$($package.PackageFamilyName)\")
    $all = @(Get-CimInstance -ClassName Win32_Process -Property ProcessId, ParentProcessId, Name, CreationDate, ExecutablePath)
    $kinds = @{}
    foreach ($item in $all) {
        $file = "$($item.ExecutablePath)"
        if ($file.StartsWith($install, 'OrdinalIgnoreCase')) { $kinds[[int]$item.ProcessId] = 'app' }
        elseif (@($data | Where-Object { $file.StartsWith($_, 'OrdinalIgnoreCase') }).Count) { $kinds[[int]$item.ProcessId] = $(if ($item.Name -eq 'chrome-native-host.exe') { 'helper' } else { 'task' }) }
    }
    # Other programs that Desktop's work started are reported, never stopped.
    $byId = @{}; foreach ($item in $all) { $byId[[int]$item.ProcessId] = $item }
    do {
        $added = $false
        foreach ($item in $all) {
            $parent = $byId[[int]$item.ParentProcessId]
            if (-not $kinds.ContainsKey([int]$item.ProcessId) -and $parent -and $kinds.ContainsKey([int]$parent.ProcessId) -and $item.CreationDate -ge $parent.CreationDate) { $kinds[[int]$item.ProcessId] = 'child'; $added = $true }
        }
    } while ($added)
    foreach ($item in $all) {
        if ($kinds.ContainsKey([int]$item.ProcessId) -and $item.Name -ne 'conhost.exe') {
            [pscustomobject]@{ pid = [int]$item.ProcessId; name = $item.Name; kind = $kinds[[int]$item.ProcessId]; started = $(if ($item.CreationDate) { $item.CreationDate.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ') } else { 'unknown' }) }
        }
    }
}
try {
    $package = @(Get-AppxPackage -Name 'Claude' | Where-Object { $_.PackageFamilyName -match '^Claude_[a-z0-9]{13}$' })
    if ($package.Count -ne 1) {
        if ($mode -eq 'info' -and $package.Count -eq 0) { [Console]::Out.Write('{"installed":false}'); exit 0 }
        exit 2
    }
    $package = $package[0]
    if ($mode -eq 'info') {
        $list = @(Get-DesktopProcess $package)
        [Console]::Out.Write((ConvertTo-Json -Compress -Depth 4 ([pscustomobject]@{ installed = $true; family = $package.PackageFamilyName; version = "$($package.Version)"; processes = $list })))
    } elseif ($mode -eq 'close' -or $mode -eq 'helpers') {
        for ($round = 0; $round -lt 5; $round++) {
            $own = @(Get-DesktopProcess $package | Where-Object { $_.kind -eq 'helper' -or ($mode -eq 'close' -and $_.kind -ne 'child') })
            # Chrome may restart its helper at once; that alone does not keep Desktop open.
            if (-not $own.Count -or ($round -gt 0 -and -not @($own | Where-Object { $_.kind -ne 'helper' }).Count)) { exit 0 }
            # Work that was not on the confirmed list is never ended; it is checked against every new process list.
            if (-not $force -and @($own | Where-Object { $_.kind -eq 'task' -and $approved -notcontains $_.pid }).Count) { exit 3 }
            $app = @($own | Where-Object { $_.kind -eq 'app' })
            if ($round -eq 0 -and $app.Count) {
                try {
                    Request-DesktopQuit @($app | ForEach-Object { $_.pid })
                    for ($wait = 0; $wait -lt 12 -and @(Get-Process -Id @($app | ForEach-Object { $_.pid }) -ErrorAction SilentlyContinue).Count; $wait++) { Start-Sleep -Milliseconds 500 }
                } catch { }
                $own = @(Get-DesktopProcess $package | Where-Object { $_.kind -ne 'child' })
                if (-not $force -and @($own | Where-Object { $_.kind -eq 'task' -and $approved -notcontains $_.pid }).Count) { exit 3 }
            }
            foreach ($item in ($own | Sort-Object kind, started)) {
                $process = Get-Process -Id $item.pid -ErrorAction SilentlyContinue
                if (-not $process) { continue }
                # The start time rules out a process ID that Windows has reused in the meantime.
                try { if ([math]::Abs(($process.StartTime.ToUniversalTime() - [datetime]::Parse($item.started).ToUniversalTime()).TotalSeconds) -lt 1) { $process.Kill() } }
                catch [System.ComponentModel.Win32Exception] { if ($_.Exception.NativeErrorCode -eq 5 -and -not $process.HasExited) { $denied = $true } }
                catch { }
            }
            Start-Sleep -Milliseconds 700
        }
        # Exit 0 lets the caller look again: something may keep starting Desktop. Exit 5 means that Windows refused.
        if ($denied) { exit 5 }
        exit 0
    } elseif ($mode -eq 'holders') {
        $folder = "$env:CPM_DESKTOP_FOLDER"
        if (-not $folder.StartsWith("$env:LOCALAPPDATA\", 'OrdinalIgnoreCase')) { exit 2 }
        $holders = @(); try { $holders = @(Get-FolderHolder $folder) } catch { }
        $service = Get-Service -Name 'CoworkVMService' -ErrorAction SilentlyContinue
        [Console]::Out.Write((ConvertTo-Json -Compress -Depth 4 ([pscustomobject]@{ cowork = [bool]($service -and $service.Status -ne 'Stopped'); holders = $holders })))
    } elseif ($mode -eq 'stop-service') {
        # Windows itself asks for administrator permission here. Only this one service is stopped; its settings are not changed.
        $service = Get-Service -Name 'CoworkVMService' -ErrorAction SilentlyContinue
        if (-not $service -or $service.Status -eq 'Stopped') { exit 0 }
        try { Start-Process -FilePath "$([Environment]::SystemDirectory)\sc.exe" -ArgumentList 'stop', 'CoworkVMService' -Verb RunAs -WindowStyle Hidden -Wait } catch { exit 6 }
        try { $service.WaitForStatus('Stopped', [timespan]::FromSeconds(20)) } catch { exit 6 }
    } elseif ($mode -eq 'start') {
        $application = @((Get-AppxPackageManifest $package).Package.Applications.Application)[0].Id
        Start-Process -FilePath "$env:SystemRoot\explorer.exe" -ArgumentList "shell:AppsFolder\$($package.PackageFamilyName)!$application"
    } else { exit 2 }
} catch { exit 1 }
