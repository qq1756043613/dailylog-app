Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

baseDir = fso.GetParentFolderName(WScript.ScriptFullName)
appExe = fso.BuildPath(baseDir, "app\DailyLog.exe")

shell.Run """" & appExe & """ --stop", 0, False
