# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) woodenCaliper
# windows-save-e2e.mjs が使う(v281)。Windows の OS の画面を、題名とクラス(#32770)と持ち主のプロセスで探して操作する。
#   windows-dialog.ps1 -Title 開く -Path C:\...\a.html -ProcessId 123   … ファイル名の欄に場所を入れて「開く」「保存」を押す
#   windows-dialog.ps1 -Title Monolio -Keys "{ESC}" -ProcessId 123      … 確認の画面で Esc・Enter と同じことをする(Enter・Esc の決まりを見る)
# どれも窓のメッセージで直に操作し、画面を前に出さない・キーを送らない。以前は前に出してキーを打っていたが、ほかの窓を使っている間は
# Windows が前に出すのを止め、キーがほかの窓に入った(v320 の確かめで起きた)。
# -ProcessId は確かめのために立てた exe のもの。同じ題名の画面がほかの Monolio(使っている人の窓)にあっても触らない。
param([string]$Title, [string]$Path = "", [string]$Keys = "", [int]$TimeoutMs = 10000, [int]$ProcessId = 0)
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class Dlg {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static IntPtr Find(string title, uint processId) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var t = new StringBuilder(256); GetWindowText(h, t, 256);
      var c = new StringBuilder(64); GetClassName(h, c, 64);
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (t.ToString() == title && c.ToString() == "#32770" && (processId == 0 || pid == processId)) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int index);
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr w, string l);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  // ファイル名の欄(Edit)。開くは ComboBoxEx32(id 1148)の中の Edit、名前を付けて保存は id 1001 の Edit(深い所にある)。
  public static IntPtr FileNameEdit(IntPtr dialog) {
    IntPtr found = IntPtr.Zero;
    EnumChildWindows(dialog, (h, l) => {
      var c = new StringBuilder(64); GetClassName(h, c, 64);
      int id = GetDlgCtrlID(h);
      if (c.ToString() == "Edit" && (id == 1001 || id == 1148)) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  // 欄に文字を入れて(WM_SETTEXT)、「開く」「保存」(id 1)を押す(BM_CLICK)。窓を前に出さない。
  public static bool FillAndAccept(IntPtr dialog, string path) {
    IntPtr edit = FileNameEdit(dialog);
    if (edit == IntPtr.Zero) return false;
    SendMessage(edit, 0x000C, IntPtr.Zero, path);
    IntPtr ok = GetDlgItem(dialog, 1);
    if (ok == IntPtr.Zero) return false;
    SendMessage(ok, 0x00F5, IntPtr.Zero, IntPtr.Zero);
    return true;
  }
  // 確認の画面のキー。窓の決まり(ダイアログの既定の動き)と同じことをメッセージで行う: Esc は「やめる」(WM_COMMAND の IDCANCEL)、
  // Enter は既定のボタン(DM_GETDEFID で聞いた id)を押す。だから「Enter で OK になるか」は、既定のボタンが OK かを見ることになる。
  public static bool Key(IntPtr dialog, string key) {
    if (key == "{ESC}") { SendMessage(dialog, 0x0111, (IntPtr)2, IntPtr.Zero); return true; }
    if (key == "{ENTER}") {
      // 既定のボタン: ふつうのダイアログは DM_GETDEFID で聞ける。聞けない画面(TaskDialog など)は、BS_DEFPUSHBUTTON の形のボタンを探す。
      long def = SendMessage(dialog, 0x0400, IntPtr.Zero, IntPtr.Zero).ToInt64();
      IntPtr button = (def >> 16) == 0x534B ? GetDlgItem(dialog, (int)(def & 0xFFFF)) : IntPtr.Zero;
      if (button == IntPtr.Zero) {
        EnumChildWindows(dialog, (h, l) => {
          var c = new StringBuilder(64); GetClassName(h, c, 64);
          if (c.ToString() == "Button" && IsWindowVisible(h) && (GetWindowLong(h, -16) & 0x0F) == 1) { button = h; return false; }
          return true;
        }, IntPtr.Zero);
      }
      if (button == IntPtr.Zero) return false;
      SendMessage(button, 0x00F5, IntPtr.Zero, IntPtr.Zero);
      return true;
    }
    return false;
  }
}
"@
$deadline = (Get-Date).AddMilliseconds($TimeoutMs)
$h = [IntPtr]::Zero
while ((Get-Date) -lt $deadline -and $h -eq [IntPtr]::Zero) { $h = [Dlg]::Find($Title, [uint32]$ProcessId); if ($h -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 200 } }
if ($h -eq [IntPtr]::Zero) { "notfound"; exit 1 }
Start-Sleep -Milliseconds 400
if ($Path) {
  $done = $false
  while ((Get-Date) -lt $deadline -and -not $done) { $done = [Dlg]::FillAndAccept($h, $Path); if (-not $done) { Start-Sleep -Milliseconds 200 } }
  if (-not $done) { "noedit"; exit 1 }
  Start-Sleep -Milliseconds 500
}
if ($Keys) {
  if (-not [Dlg]::Key($h, $Keys)) { "nokey"; exit 1 }
}
"ok"
