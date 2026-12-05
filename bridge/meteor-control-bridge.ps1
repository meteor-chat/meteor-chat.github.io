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

function Read-Exact($stream, [int]$count) {
    $buf = New-Object byte[] $count
    $offset = 0
    while ($offset -lt $count) {
        $n = $stream.Read($buf, $offset, $count - $offset)
        if ($n -le 0) { return $null }
        $offset += $n
    }
    return $buf
}

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 47890)
$listener.Start()
Write-Host "Meteor Control OS Bridge aktif di ws://127.0.0.1:47890"

while ($true) {
    $client = $listener.AcceptTcpClient()
    $stream = $client.GetStream()
    try {
        $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 4096, $true)
        $wsKey = $null
        while ($true) {
            $line = $reader.ReadLine()
            if ([string]::IsNullOrEmpty($line)) { break }
            if ($line -match "^Sec-WebSocket-Key:\s*(.+)$") {
                $wsKey = $matches[1].Trim()
            }
        }
        if (-not $wsKey) {
            $client.Close()
            continue
        }
        $sha1 = [System.Security.Cryptography.SHA1]::Create()
        $acceptBytes = $sha1.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($wsKey + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
        $accept = [Convert]::ToBase64String($acceptBytes)
        $resp = "HTTP/1.1 101 Switching Protocols`r`nUpgrade: websocket`r`nConnection: Upgrade`r`nSec-WebSocket-Accept: $accept`r`n`r`n"
        $respBytes = [System.Text.Encoding]::ASCII.GetBytes($resp)
        $stream.Write($respBytes, 0, $respBytes.Length)
        $stream.Flush()

        while ($client.Connected) {
            $hdr = Read-Exact $stream 2
            if ($null -eq $hdr) { break }
            $opcode = $hdr[0] -band 0x0F
            if ($opcode -eq 8) { break }
            $masked = ($hdr[1] -band 0x80) -ne 0
            $len = [int]($hdr[1] -band 0x7F)
            if ($len -eq 126) {
                $ext = Read-Exact $stream 2
                if ($null -eq $ext) { break }
                $len = ([int]$ext[0] -shl 8) -bor [int]$ext[1]
            } elseif ($len -eq 127) {
                $ext = Read-Exact $stream 8
                if ($null -eq $ext) { break }
                $len = 0
                for ($i = 4; $i -lt 8; $i++) { $len = ($len -shl 8) -bor [int]$ext[$i] }
            }
            $mask = if ($masked) { Read-Exact $stream 4 } else { $null }
            $payload = if ($len -gt 0) { Read-Exact $stream $len } else { [byte[]]@() }
            if ($null -eq $payload) { break }
            if ($masked -and $len -gt 0) {
                for ($i = 0; $i -lt $len; $i++) {
                    $payload[$i] = $payload[$i] -bxor $mask[$i % 4]
                }
            }
            if ($opcode -eq 9) {
                $pong = [byte[]]@(0x8A, 0x00)
                $stream.Write($pong, 0, 2)
                continue
            }
            if ($opcode -ne 1) { continue }
            $json = [System.Text.Encoding]::UTF8.GetString($payload)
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
    } catch {} finally {
        try { $client.Close() } catch {}
    }
}
