param([long]$WindowHandle, [string]$PointsPath)
$ErrorActionPreference = 'Stop'
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class NativeHitTest {
 [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
 [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
 [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
 [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p);
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr h,uint m,IntPtr w,IntPtr l,uint flags,uint timeout,out UIntPtr result);
}
'@
[NativeHitTest]::SetProcessDPIAware() | Out-Null
$h = [IntPtr]$WindowHandle
$r = New-Object NativeHitTest+RECT
[NativeHitTest]::GetClientRect($h, [ref]$r) | Out-Null
$origin = New-Object NativeHitTest+POINT
[NativeHitTest]::ClientToScreen($h, [ref]$origin) | Out-Null
$spec = Get-Content -LiteralPath $PointsPath -Raw -Encoding UTF8 | ConvertFrom-Json
$scale = $r.Right / $spec.innerWidth
$result = foreach ($p in $spec.points) {
 $x = $origin.X + [int]($p.x * $scale)
 $y = $origin.Y + [int]($p.y * $scale)
 $lp = [IntPtr](($x -band 65535) -bor (($y -band 65535) -shl 16))
 $hit = [UIntPtr]::Zero
 $ok = [NativeHitTest]::SendMessageTimeout($h, 0x84, [IntPtr]::Zero, $lp, 2, 1500, [ref]$hit)
 [PSCustomObject]@{ name=$p.name; hit=$hit.ToUInt64(); expected=$p.expected; answered=($ok -ne [IntPtr]::Zero) }
}
$result | ConvertTo-Json -Depth 4 -Compress
