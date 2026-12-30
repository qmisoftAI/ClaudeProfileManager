$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
# Tells which process keeps each of the given Claude Desktop lock files open, using Windows' Restart Manager.
# That shows the folder a window really uses. No file is opened here, no command line is read and no program is changed.
try {
    Add-Type -Namespace Cpm -Name Owners -UsingNamespace System.Collections.Generic -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)] struct Unique { public int Id; public System.Runtime.InteropServices.ComTypes.FILETIME Start; }
[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Info { public Unique Process; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string App; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string Service; public int Type; public uint Status; public uint Session; [MarshalAs(UnmanagedType.Bool)] public bool Restartable; }
[DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmStartSession(out uint session, int flags, System.Text.StringBuilder key);
[DllImport("rstrtmgr.dll")] static extern int RmEndSession(uint session);
[DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmRegisterResources(uint session, uint files, string[] names, uint apps, IntPtr app, uint services, string[] service);
[DllImport("rstrtmgr.dll")] static extern int RmGetList(uint session, out uint needed, ref uint count, [In, Out] Info[] list, ref uint reasons);
public static string[] Find(string file) {
    uint session; var result = new List<string>();
    if (RmStartSession(out session, 0, new System.Text.StringBuilder(64)) != 0) return result.ToArray();
    try {
        if (RmRegisterResources(session, 1, new[] { file }, 0, IntPtr.Zero, 0, null) != 0) return result.ToArray();
        uint needed = 0, count = 16, reasons = 0; var list = new Info[16];
        if (RmGetList(session, out needed, ref count, list, ref reasons) == 0)
            for (int i = 0; i < count; i++) {
                long start = ((long)list[i].Process.Start.dwHighDateTime << 32) | (uint)list[i].Process.Start.dwLowDateTime;
                result.Add(list[i].Process.Id + "|" + DateTime.FromFileTimeUtc(start).ToString("o"));
            }
    } finally { RmEndSession(session); }
    return result.ToArray();
}
'@
    $files = @($env:CPM_OWNER_FILES | ConvertFrom-Json | ForEach-Object { $_ })
    $owners = @(for ($i = 0; $i -lt $files.Count; $i++) {
        foreach ($line in [Cpm.Owners]::Find($files[$i])) { $part = $line.Split('|'); [pscustomobject]@{ file = $i; pid = [int]$part[0]; started = $part[1] } }
    })
    [Console]::Out.Write((ConvertTo-Json -Compress -Depth 3 ([pscustomobject]@{ owners = $owners })))
} catch { exit 1 }
