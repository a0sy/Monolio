# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) woodenCaliper
# 本物の OS のドラッグ(OLE)で、ファイルを画面上の点へ落とす(デスクトップ版の窓へのドロップの確かめ。Issue #347)。
# 使い方: powershell -File windows-os-drop.ps1 -Path <ファイル>[,<ファイル>] -X <画面のx> -Y <画面のy>
# 座標は DPI を知らない PowerShell から見たもの(= 画面の CSS の px。window.screenX + 枠 + clientX)。
# マウスを押されてからドラッグを始める(押す前に DoDragDrop を呼ぶと、離したのを拾えずに止まる)。画面がロック中は入力が届かず、何も起きない。
param([string[]]$Path, [int]$X, [int]$Y)
$full = @($Path | ForEach-Object { (Resolve-Path $_).Path })
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @"
using System; using System.Threading; using System.Runtime.InteropServices; using System.Windows.Forms;
public static class OsDrop {
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  static void MoveTo(int x, int y) { SetCursorPos(x, y); mouse_event(0x8001, (uint)(x * 65535 / GetSystemMetrics(0)), (uint)(y * 65535 / GetSystemMetrics(1)), 0, IntPtr.Zero); }
  public static string Run(string[] files, int x, int y) {
    string result = "timeout"; int moves = 0;
    var t = new Thread(() => {
      var form = new Form { StartPosition = FormStartPosition.Manual, Left = 0, Top = 0, Width = 120, Height = 120, TopMost = true };
      form.MouseMove += (s, e) => { moves++; };
      form.MouseDown += (s, e) => {
        var mover = new Thread(() => {
          Thread.Sleep(300);
          for (int i = 1; i <= 25; i++) { MoveTo(60 + (x - 60) * i / 25, 60 + (y - 60) * i / 25); Thread.Sleep(40); }
          Thread.Sleep(800);
          mouse_event(0x0004, 0, 0, 0, IntPtr.Zero);
          Thread.Sleep(100); MoveTo(x + 1, y + 1);
        });
        mover.Start();
        var data = new DataObject();
        var list = new System.Collections.Specialized.StringCollection();
        list.AddRange(files);
        data.SetFileDropList(list);
        result = form.DoDragDrop(data, DragDropEffects.Copy | DragDropEffects.Move | DragDropEffects.Link).ToString();
        mover.Join();
        form.Close();
      };
      form.Shown += (s, e) => {
        SetForegroundWindow(form.Handle);
        var timer = new System.Windows.Forms.Timer { Interval = 400 };
        timer.Tick += (s2, e2) => { timer.Stop(); MoveTo(60, 60); mouse_event(0x0002, 0, 0, 0, IntPtr.Zero); };
        timer.Start();
        var guard = new System.Windows.Forms.Timer { Interval = 15000 };
        guard.Tick += (s3, e3) => { guard.Stop(); result = "timeout moves=" + moves + " form=" + form.Bounds + " cursor=" + Cursor.Position; mouse_event(0x0004, 0, 0, 0, IntPtr.Zero); form.Close(); };
        guard.Start();
      };
      Application.Run(form);
    });
    t.SetApartmentState(ApartmentState.STA);
    t.Start(); t.Join();
    return result;
  }
}
"@
[OsDrop]::Run($full, $X, $Y)
