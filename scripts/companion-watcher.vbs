' Gemini Cat lightweight Windows companion watcher (pure ASCII for all Windows locales)
' Launches Gemini-Cat.exe --follow-exit whenever Antigravity.exe starts.

Option Explicit

If WScript.Arguments.Count < 1 Then
  WScript.Quit 0
End If

Dim targetExe, fso, wmi, shell
targetExe = WScript.Arguments(0)
Set fso = CreateObject("Scripting.FileSystemObject")
Set wmi = GetObject("winmgmts:\\.\root\cimv2")
Set shell = CreateObject("WScript.Shell")

' Single-instance check
Dim procs, p, selfCount
selfCount = 0
Set procs = wmi.ExecQuery("SELECT ProcessId, CommandLine FROM Win32_Process WHERE Name='wscript.exe'")
For Each p In procs
  If Not IsNull(p.CommandLine) Then
    If InStr(1, p.CommandLine, "companion-watcher.vbs", vbTextCompare) > 0 Then
      selfCount = selfCount + 1
    End If
  End If
Next
If selfCount > 1 Then
  WScript.Quit 0
End If

Function IsProcessRunning(procName)
  Dim list
  Set list = wmi.ExecQuery("SELECT ProcessId FROM Win32_Process WHERE Name='" & procName & "'")
  IsProcessRunning = (list.Count > 0)
End Function

Dim wasAgyRunning, agyRunning, firstCheck
wasAgyRunning = False
firstCheck = True

Do
  If Not fso.FileExists(targetExe) Then
    WScript.Quit 0
  End If

  agyRunning = IsProcessRunning("Antigravity.exe")

  If agyRunning And (Not wasAgyRunning Or firstCheck) Then
    If Not IsProcessRunning("Gemini-Cat.exe") Then
      On Error Resume Next
      shell.Run Chr(34) & targetExe & Chr(34) & " --follow-exit", 1, False
      On Error GoTo 0
    End If
  End If

  wasAgyRunning = agyRunning
  firstCheck = False
  WScript.Sleep 2500
Loop
