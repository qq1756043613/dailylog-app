Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

baseDir = fso.GetParentFolderName(WScript.ScriptFullName)
appExe = fso.BuildPath(baseDir, "app\DailyLog.exe")
desktopDir = shell.SpecialFolders("Desktop")
lnkPath = fso.BuildPath(desktopDir, "DailyLog.lnk")

Set shortcut = shell.CreateShortcut(lnkPath)
shortcut.TargetPath = appExe
shortcut.WorkingDirectory = baseDir
shortcut.IconLocation = appExe & ",0"
shortcut.Description = "DailyLog"
shortcut.Save

MsgBox ChrW(&H5DF2) & ChrW(&H5728) & ChrW(&H684C) & ChrW(&H9762) & ChrW(&H521B) & ChrW(&H5EFA) & " DailyLog " & ChrW(&H5FEB) & ChrW(&H6377) & ChrW(&H65B9) & ChrW(&H5F0F) & ChrW(&HFF01), vbInformation, "DailyLog"
