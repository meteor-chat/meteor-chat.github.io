Add-Type -AssemblyName System.Windows.Forms

$code = @"
using System;
using System.Runtime.InteropServices;
public class MeteorHid {
    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X; public int Y; }
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);
    [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
    public static void MoveBy(int dx, int dy) {
        POINT p;
        if (GetCursorPos(out p)) SetCursorPos(p.X + dx, p.Y + dy);
    }
    public static void Click(string btn) {
        if (btn == "right") {
            mouse_event(0x0008, 0, 0, 0, UIntPtr.Zero);
            mouse_event(0x0010, 0, 0, 0, UIntPtr.Zero);
        } else {
            mouse_event(0x0002, 0, 0, 0, UIntPtr.Zero);
            mouse_event(0x0004, 0, 0, 0, UIntPtr.Zero);
        }
    }
    public static void Scroll(int dy) {
        mouse_event(0x0800, 0, 0, dy * 3, UIntPtr.Zero);
    }
    public static void MediaKey(byte vk) {
        keybd_event(vk, 0, 0, UIntPtr.Zero);
        keybd_event(vk, 0, 2, UIntPtr.Zero);
    }
}
"@
Add-Type -TypeDefinition $code

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:47890/")
$listener.Start()
Write-Host "Meteor Control OS Bridge aktif di ws://127.0.0.1:47890"

while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    if (-not $ctx.Request.IsWebSocketRequest) {
        $ctx.Response.StatusCode = 400
        $ctx.Response.Close()
        continue
    }
    $wsCtx = $ctx.AcceptWebSocketAsync($null).GetAwaiter().GetResult()
    $ws = $wsCtx.WebSocket
    $buf = New-Object byte[] 8192
    while ($ws.State -eq [System.Net.WebSockets.WebSocketState]::Open) {
        $seg = New-Object System.ArraySegment[byte] -ArgumentList (,$buf)
        $res = $ws.ReceiveAsync($seg, [System.Threading.CancellationToken]::None).GetAwaiter().GetResult()
        if ($res.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close) { break }
        $json = [System.Text.Encoding]::UTF8.GetString($buf, 0, $res.Count)
        try {
            $msg = $json | ConvertFrom-Json
            switch ($msg.cmd) {
                "move" { [MeteorHid]::MoveBy([int]$msg.dx, [int]$msg.dy) }
                "click" { [MeteorHid]::Click([string]$msg.button) }
                "scroll" { [MeteorHid]::Scroll([int](-$msg.dy)) }
                "text" { [System.Windows.Forms.SendKeys]::SendWait([string]$msg.text) }
                "key" {
                    if ($msg.key -eq "Escape") { [System.Windows.Forms.SendKeys]::SendWait("{ESC}") }
                    elseif ($msg.key -eq "ArrowLeft") { [System.Windows.Forms.SendKeys]::SendWait("{LEFT}") }
                    elseif ($msg.key -eq "ArrowRight") { [System.Windows.Forms.SendKeys]::SendWait("{RIGHT}") }
                    elseif ($msg.key -eq " ") { [System.Windows.Forms.SendKeys]::SendWait(" ") }
                }
                "media" {
                    if ($msg.action -eq "vol_down") { [MeteorHid]::MediaKey(0xAE) }
                    elseif ($msg.action -eq "vol_up") { [MeteorHid]::MediaKey(0xAF) }
                    elseif ($msg.action -eq "vol_mute") { [MeteorHid]::MediaKey(0xAD) }
                    elseif ($msg.action -eq "play_pause") { [MeteorHid]::MediaKey(0xB3) }
                }
                "clipboard" { Set-Clipboard -Value ([string]$msg.text) }
            }
        } catch {}
    }
}
