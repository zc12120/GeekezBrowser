param([long]$WindowHandle)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class LiveDragProbe {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out RECT r);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT point);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h,uint flags);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int hgt,uint flags);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags,uint dx,uint dy,uint data,UIntPtr extra);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr h,uint m,IntPtr w,IntPtr l,uint flags,uint timeout,out UIntPtr result);
}
'@
[LiveDragProbe]::SetProcessDPIAware() | Out-Null
$h=[IntPtr]$WindowHandle
if($h -eq [IntPtr]::Zero){throw 'Window handle required'}
if ([LiveDragProbe]::IsZoomed($h)) { throw 'Window is maximized; no drag action performed.' }
$before=New-Object LiveDragProbe+RECT
$cursor=New-Object LiveDragProbe+POINT
$previousForeground=[LiveDragProbe]::GetForegroundWindow()
[LiveDragProbe]::GetWindowRect($h,[ref]$before) | Out-Null
[LiveDragProbe]::GetCursorPos([ref]$cursor) | Out-Null
[LiveDragProbe]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 150
if ([LiveDragProbe]::GetForegroundWindow() -ne $h) { throw 'Could not focus management window; no input sent.' }
$x=[int](($before.Left+$before.Right)/2)
$y=$before.Top+22
$lp=[IntPtr](($x -band 65535) -bor (($y -band 65535) -shl 16))
$hit=[UIntPtr]::Zero
[LiveDragProbe]::SendMessageTimeout($h,0x84,[IntPtr]::Zero,$lp,2,1000,[ref]$hit) | Out-Null
if ($hit.ToUInt64() -ne 2) { throw 'Title strip is not draggable; no input sent.' }
try {
    [LiveDragProbe]::SetCursorPos($x,$y) | Out-Null
    Start-Sleep -Milliseconds 100
    $point=New-Object LiveDragProbe+POINT
    [LiveDragProbe]::GetCursorPos([ref]$point) | Out-Null
    if ([LiveDragProbe]::GetAncestor([LiveDragProbe]::WindowFromPoint($point),2) -ne $h) { throw 'Another window covers the drag point; no input sent.' }
    [LiveDragProbe]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
    Start-Sleep -Milliseconds 150
    $leftPressed=([LiveDragProbe]::GetAsyncKeyState(1) -band 0x8000) -ne 0
    for ($step=0; $step -lt 10; $step++) {
        [LiveDragProbe]::mouse_event(1,6,3,0,[UIntPtr]::Zero)
        Start-Sleep -Milliseconds 50
    }
    Start-Sleep -Milliseconds 200
    [LiveDragProbe]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
    Start-Sleep -Milliseconds 150
    $after=New-Object LiveDragProbe+RECT
    [LiveDragProbe]::GetWindowRect($h,[ref]$after) | Out-Null
    $dx=$after.Left-$before.Left
    $dy=$after.Top-$before.Top
    if ($dx -eq 0 -and $dy -eq 0) {
        $endCursor=New-Object LiveDragProbe+POINT
        [LiveDragProbe]::GetCursorPos([ref]$endCursor) | Out-Null
        [PSCustomObject]@{LeftButtonWasPressed=$leftPressed;HitTest=$hit.ToUInt64();ForegroundStillTarget=([LiveDragProbe]::GetForegroundWindow() -eq $h);CursorDeltaX=$endCursor.X-$x;CursorDeltaY=$endCursor.Y-$y} | ConvertTo-Json -Compress
        throw 'Window did not move during drag.'
    }
    [PSCustomObject]@{ActualMouseDragPassed=$true;MovedX=$dx;MovedY=$dy;WindowHandle=$WindowHandle} | ConvertTo-Json -Compress
} finally {
    [LiveDragProbe]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
    [LiveDragProbe]::SetWindowPos($h,[IntPtr]::Zero,$before.Left,$before.Top,0,0,21) | Out-Null
    [LiveDragProbe]::SetCursorPos($cursor.X,$cursor.Y) | Out-Null
    [LiveDragProbe]::SetForegroundWindow($previousForeground) | Out-Null
}
