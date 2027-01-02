const { exec, spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const RUN_VALUE_NAME = 'GeminiCatCompanion';

function getWatcherScriptPath(isPackaged, baseDir) {
  if (isPackaged) {
    return path.join(process.resourcesPath, 'companion-watcher.vbs');
  }
  return path.join(baseDir, 'scripts', 'companion-watcher.vbs');
}

function stopCompanionDaemon() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve();
    const ps =
      "Get-CimInstance Win32_Process -Filter \"Name='wscript.exe'\" | Where-Object { $_.CommandLine -like '*companion-watcher.vbs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }";
    exec(`powershell -NoProfile -NonInteractive -WindowStyle Hidden -Command "${ps}"`, { windowsHide: true }, () =>
      resolve()
    );
  });
}

function startCompanionDaemon(exePath, vbsPath) {
  if (process.platform !== 'win32') return false;
  if (!fs.existsSync(vbsPath) || !fs.existsSync(exePath)) return false;
  // 通过 WMI Win32_Process.Create 拉起 wscript.exe，使其彻底脱离当前进程树与 Job Object，
  // 防止主程序或 Antigravity 退出时把守护进程一并杀死。
  const cmdLine = `wscript.exe //B //Nologo "${vbsPath}" "${exePath}"`;
  const escaped = cmdLine.replace(/'/g, "''");
  exec(
    `powershell -NoProfile -NonInteractive -WindowStyle Hidden -Command "Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${escaped}' } | Out-Null"`,
    { windowsHide: true },
    () => {}
  );
  return true;
}

function enableCompanionAutoLaunch({ exePath, vbsPath }) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve({ ok: false });
    if (!fs.existsSync(vbsPath) || !fs.existsSync(exePath)) {
      return resolve({ ok: false, error: '未找到守护脚本或主程序路径' });
    }
    const cmdValue = `wscript.exe //B //Nologo "${vbsPath}" "${exePath}"`;
    exec(
      `reg add "${RUN_KEY}" /v "${RUN_VALUE_NAME}" /t REG_SZ /d "${cmdValue.replace(/"/g, '\\"')}" /f`,
      { windowsHide: true },
      (err) => {
        if (err) return resolve({ ok: false, error: err.message });
        startCompanionDaemon(exePath, vbsPath);
        resolve({ ok: true });
      }
    );
  });
}

async function disableCompanionAutoLaunch() {
  if (process.platform !== 'win32') return { ok: true };
  await stopCompanionDaemon();
  return new Promise((resolve) => {
    exec(`reg delete "${RUN_KEY}" /v "${RUN_VALUE_NAME}" /f`, { windowsHide: true }, () => {
      resolve({ ok: true });
    });
  });
}

module.exports = {
  getWatcherScriptPath,
  enableCompanionAutoLaunch,
  disableCompanionAutoLaunch,
  stopCompanionDaemon
};
