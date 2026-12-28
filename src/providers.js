const { exec, spawn } = require('child_process');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const os = require('os');

const MANIFEST_BASE = 'https://antigravity-cli-auto-updater-974169037036.us-central1.run.app';

/**
 * 查找 Windows 上已安装的 agy 可执行文件（优先使用用户自定义路径，其次兼容官方默认目录与 PATH）。
 */
function resolveAgyCommand(customPath = '') {
  const candidates = [
    customPath,
    path.join(process.env.LOCALAPPDATA || '', 'agy', 'bin', 'agy.exe'),
    path.join(os.homedir(), '.local', 'bin', 'agy.exe'),
    path.join(os.homedir(), '.local', 'bin', 'agy.cmd'),
    path.join(os.homedir(), '.antigravity', 'bin', 'agy.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'antigravity-cli', 'agy.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Antigravity', 'bin', 'agy.exe')
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) {
      return `"${p}"`;
    }
  }
  return 'agy';
}

/**
 * 读取 Windows 系统代理（若环境变量未显式配置 HTTP_PROXY / HTTPS_PROXY）。
 */
function getWindowsProxyEnv() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32' || process.env.HTTPS_PROXY || process.env.HTTP_PROXY) {
      return resolve({});
    }
    exec(
      'reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyEnable & reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyServer',
      { timeout: 2000, windowsHide: true },
      (_err, stdout) => {
        const text = stdout || '';
        const enabled = /ProxyEnable\s+REG_DWORD\s+0x1/i.test(text);
        const match = text.match(/ProxyServer\s+REG_SZ\s+([^\r\n]+)/i);
        if (enabled && match && match[1]) {
          let proxy = match[1].trim();
          if (!/^https?:\/\//i.test(proxy)) proxy = `http://${proxy}`;
          return resolve({ HTTP_PROXY: proxy, HTTPS_PROXY: proxy });
        }
        return resolve({});
      }
    );
  });
}

function checkAgyInstalled(customPath = '') {
  return new Promise((resolve) => {
    const agyCmd = resolveAgyCommand(customPath);
    exec(`${agyCmd} --version`, { timeout: 6000, windowsHide: true }, (error, stdout) => {
      if (error) {
        return resolve({ installed: false, version: null });
      }
      return resolve({ installed: true, version: (stdout || '').trim() });
    });
  });
}

function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
    stream.on('error', reject);
  });
}

/**
 * 一键自动下载、校验并安装官方 Antigravity CLI (agy.exe) 到指定目录（默认 %LOCALAPPDATA%\agy\bin），
 * 自动继承 Windows 系统代理、支持断点续传并实时回调下载百分比进度。
 */
async function installAgyCli(onProgress = () => {}, customDir = '') {
  if (process.platform !== 'win32') {
    return { ok: false, error: '当前一键安装仅支持 Windows，请手动参考官网命令安装 agy CLI' };
  }

  const defaultDir = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'agy', 'bin');
  const targetDir = customDir ? path.resolve(customDir) : defaultDir;
  const finalFile = path.join(targetDir, 'agy.exe');

  if (fs.existsSync(finalFile)) {
    const existing = await checkAgyInstalled(finalFile);
    if (existing.installed) {
      onProgress({ stage: 'done', percent: 100, message: `该目录已安装 agy CLI (${existing.version})` });
      return { ok: true, alreadyInstalled: true, version: existing.version, installedPath: finalFile };
    }
  }

  const proxyEnv = await getWindowsProxyEnv();
  const env = { ...process.env, ...proxyEnv };
  const arch = process.arch === 'arm64' ? 'windows_arm64' : 'windows_amd64';
  const manifestUrl = `${MANIFEST_BASE}/manifests/${arch}.json`;

  onProgress({ stage: 'manifest', percent: 2, message: '正在获取官方 agy CLI 版本清单...' });

  const manifest = await new Promise((resolve) => {
    exec(`curl.exe -fsSL "${manifestUrl}"`, { timeout: 20000, windowsHide: true, env }, (err, stdout, stderr) => {
      if (err) {
        return resolve({ error: `获取版本清单失败：${(stderr || err.message || '').trim().slice(0, 120)}` });
      }
      try {
        resolve({ data: JSON.parse((stdout || '').trim()) });
      } catch (e) {
        resolve({ error: `解析版本清单失败：${e.message}` });
      }
    });
  });

  if (manifest.error || !manifest.data || !manifest.data.url) {
    return { ok: false, error: manifest.error || '未能解析官方下载地址' };
  }

  const { version, url, sha256 } = manifest.data;
  const stageFile = path.join(os.tmpdir(), `agy_download_${version || 'latest'}.exe`);

  fs.mkdirSync(targetDir, { recursive: true });
  onProgress({ stage: 'download', percent: 5, message: `正在下载 agy CLI v${version}（支持断点续传）...` });

  const dlOk = await new Promise((resolve) => {
    const child = spawn(
      'curl.exe',
      ['-fL', '-C', '-', '--retry', '8', '--retry-delay', '2', '--http1.1', '--progress-bar', url, '-o', stageFile],
      { windowsHide: true, env }
    );

    let lastPct = 5;
    let errTail = '';

    const handleChunk = (buf) => {
      const text = buf.toString('utf8');
      errTail = (errTail + text).slice(-400);
      const matches = text.match(/(\d{1,3}(?:\.\d+)?)%/g);
      if (matches && matches.length > 0) {
        const rawPct = parseFloat(matches[matches.length - 1]);
        if (!Number.isNaN(rawPct)) {
          const mapped = Math.min(95, Math.max(5, Math.round(rawPct * 0.9 + 5)));
          if (mapped !== lastPct) {
            lastPct = mapped;
            onProgress({
              stage: 'download',
              percent: mapped,
              message: `正在下载 agy CLI v${version}... ${Math.round(rawPct)}%`
            });
          }
        }
      }
    };

    child.stderr.on('data', handleChunk);
    child.stdout.on('data', handleChunk);
    child.on('error', (err) => resolve({ ok: false, error: err.message }));
    child.on('close', (code) => {
      if (code === 0) resolve({ ok: true });
      else resolve({ ok: false, error: `下载中断 (code ${code})，可再次点击续传` });
    });
  });

  if (!dlOk.ok) {
    return { ok: false, error: dlOk.error };
  }

  onProgress({ stage: 'verify', percent: 96, message: '下载完成，正在校验文件完整性...' });
  if (sha256) {
    try {
      const actual = await computeFileSha256(stageFile);
      if (actual !== String(sha256).toLowerCase()) {
        try { fs.unlinkSync(stageFile); } catch (_) {}
        return { ok: false, error: '安装包 SHA256 校验失败，请重试下载' };
      }
    } catch (e) {
      return { ok: false, error: `校验失败：${e.message}` };
    }
  }

  try {
    fs.copyFileSync(stageFile, finalFile);
    try { fs.unlinkSync(stageFile); } catch (_) {}
  } catch (e) {
    return { ok: false, error: `写入安装目录失败：${e.message}` };
  }

  // 写入用户 PATH（不阻塞成功流程）
  onProgress({ stage: 'path', percent: 99, message: '正在配置环境变量...' });
  await new Promise((resolve) => {
    const ps = `$d='${targetDir.replace(/'/g, "''")}'; $p=[Environment]::GetEnvironmentVariable('Path','User'); if ($p -notlike "*$d*") { [Environment]::SetEnvironmentVariable('Path', "$p;$d", 'User') }`;
    exec(`powershell -NoProfile -Command "${ps}"`, { timeout: 8000, windowsHide: true }, () => resolve());
  });

  const check = await checkAgyInstalled(finalFile);
  onProgress({ stage: 'done', percent: 100, message: `agy CLI (${check.version || version}) 已安装到 ${targetDir}` });
  return { ok: true, version: check.version || version, installedPath: finalFile };
}

function execAgyUsageOnce(agyCmd, env) {
  return new Promise((resolve) => {
    const cmd = `${agyCmd} -p "/usage" --output-format json`;
    exec(cmd, { timeout: 30000, windowsHide: true, env }, (error, stdout, stderr) => {
      resolve({ error, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

/**
 * 通过官方 Antigravity CLI (`agy -p "/usage" --output-format json`) 获取真实额度和刷新时间。
 * 遇到代理/TLS 偶发 EOF 或连接重置时，会自动静默重试 1 次。
 */
async function fetchAgyCliUsage(customPath = '') {
  const proxyEnv = await getWindowsProxyEnv();
  const agyCmd = resolveAgyCommand(customPath);
  const env = { ...process.env, ...proxyEnv };

  let result = await execAgyUsageOnce(agyCmd, env);
  if (result.error) {
    const errText = `${result.stdout}\n${result.stderr}\n${result.error.message || ''}`;
    if (/EOF|connection reset|TLS|timeout|timed out|ECONNRESET/i.test(errText)) {
      await new Promise((r) => setTimeout(r, 1500));
      result = await execAgyUsageOnce(agyCmd, env);
    }
  }

  const { error, stdout, stderr } = result;
  const combined = `${stdout}\n${stderr}`.trim();
  if (error) {
    const notFound =
      error.code === 'ENOENT' ||
      /not recognized|not found|无法将“agy”项识别|不是内部或外部命令/i.test(combined);
    const needLogin = /sign in|login|authenticate|unauthorized|not logged in|登录/i.test(combined);
    const isNetworkEof = /EOF|connection reset|TLS|timeout|timed out|dial tcp|proxyconnect/i.test(combined);
    return {
      ok: false,
      cliMissing: notFound,
      needLogin,
      error: notFound
        ? '自动同步真实额度需安装 Google 官方 agy CLI（约 320 MB），点下方「一键安装 agy」查看说明，或切为「本地倒计时」免下载使用'
        : needLogin
          ? 'agy CLI 尚未登录，请点击下方「终端登录」完成 Google 账号授权'
          : isNetworkEof
            ? '网络或代理连接中途断开（EOF），已自动重试仍未连上，请检查代理节点稳定性后再点「立即同步」'
            : `调用 agy 失败：${(stderr || error.message || '').trim().slice(0, 120)}`
    };
  }

  const rawText = stdout.trim();
  try {
    const parsed = extractJsonFromText(rawText);
    const normalized = normalizeUsagePayload(parsed);
    if (!normalized) {
      return {
        ok: false,
        error: 'agy 返回了数据，但暂未识别到 Gemini 额度字段',
        raw: rawText.slice(0, 500)
      };
    }
    return {
      ok: true,
      data: normalized,
      raw: parsed
    };
  } catch (parseErr) {
    return {
      ok: false,
      error: `解析 agy 输出失败：${parseErr.message}`,
      raw: rawText.slice(0, 500)
    };
  }
}

function extractJsonFromText(text) {
  if (!text) throw new Error('输出为空');
  try {
    return JSON.parse(text);
  } catch (_) {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(text.slice(start, end + 1));
    }
    throw new Error('未找到有效的 JSON 内容');
  }
}

function clampPercent(val) {
  if (typeof val !== 'number' || Number.isNaN(val)) return null;
  if (val >= 0 && val <= 1) return Math.round(val * 100);
  return Math.max(0, Math.min(100, Math.round(val)));
}

function parseTimestamp(val) {
  if (!val) return null;
  if (typeof val === 'number') {
    return val > 1e12 ? val : val * 1000;
  }
  const ms = Date.parse(val);
  return Number.isNaN(ms) ? null : ms;
}

function normalizeUsagePayload(payload) {
  if (!payload || typeof payload !== 'object') return null;

  let dailyPercent = null;
  let dailyResetAt = null;
  let weeklyPercent = null;
  let weeklyResetAt = null;

  const groups = payload?.command?.data?.groups || payload?.data?.groups || payload?.groups;
  if (Array.isArray(groups) && groups.length > 0) {
    const geminiGroup = groups.find((g) => /gemini/i.test(String(g.name || ''))) || groups[0];
    const buckets = Array.isArray(geminiGroup?.buckets) ? geminiGroup.buckets : [];

    const b5h = buckets.find((b) => b.window === '5h' || /5h|five.?hour/i.test(String(b.id || b.name || '')));
    const bWeekly = buckets.find((b) => b.window === 'weekly' || /weekly|week|7d/i.test(String(b.id || b.name || '')));

    if (b5h) {
      dailyPercent = clampPercent(
        b5h.remaining_fraction ?? b5h.remainingFraction ?? b5h.remainingPercent ?? b5h.remaining
      );
      dailyResetAt = parseTimestamp(b5h.reset_time ?? b5h.resetTime ?? b5h.resetAt);
    }
    if (bWeekly) {
      weeklyPercent = clampPercent(
        bWeekly.remaining_fraction ?? bWeekly.remainingFraction ?? bWeekly.remainingPercent ?? bWeekly.remaining
      );
      weeklyResetAt = parseTimestamp(bWeekly.reset_time ?? bWeekly.resetTime ?? bWeekly.resetAt);
    }
  }

  if (dailyPercent === null && weeklyPercent === null) {
    const root = payload.quota || payload.usage || payload.data || payload;
    const dailyObj = root.fiveHour || root.five_hour || root.daily || root.session;
    const weeklyObj = root.weekly || root.sevenDay || root.seven_day;

    if (dailyObj && typeof dailyObj === 'object') {
      dailyPercent = clampPercent(dailyObj.remaining_fraction ?? dailyObj.remainingPercent ?? dailyObj.remaining);
      dailyResetAt = parseTimestamp(dailyObj.reset_time ?? dailyObj.resetAt ?? dailyObj.resetTime);
    }
    if (weeklyObj && typeof weeklyObj === 'object') {
      weeklyPercent = clampPercent(weeklyObj.remaining_fraction ?? weeklyObj.remainingPercent ?? weeklyObj.remaining);
      weeklyResetAt = parseTimestamp(weeklyObj.reset_time ?? weeklyObj.resetAt ?? weeklyObj.resetTime);
    }
  }

  if (dailyPercent === null && weeklyPercent === null) {
    return null;
  }

  const now = Date.now();
  return {
    dailyPercent: dailyPercent ?? 100,
    dailyResetAt: dailyResetAt ?? now + 5 * 3600 * 1000,
    weeklyPercent: weeklyPercent ?? dailyPercent ?? 100,
    weeklyResetAt: weeklyResetAt ?? now + 7 * 24 * 3600 * 1000,
    syncedAt: now
  };
}

module.exports = {
  checkAgyInstalled,
  installAgyCli,
  fetchAgyCliUsage
};
