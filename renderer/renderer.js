const root = document.getElementById('widget-root');
const bubbleWrap = document.getElementById('bubble-wrap');
const quotaBubble = document.getElementById('quota-bubble');
const modePill = document.getElementById('mode-pill');
const dailyPercentEl = document.getElementById('daily-percent');
const dailyBarFill = document.getElementById('daily-bar-fill');
const dailyCountdownEl = document.getElementById('daily-countdown');
const weeklyPercentEl = document.getElementById('weekly-percent');
const weeklyBarFill = document.getElementById('weekly-bar-fill');
const weeklyCountdownEl = document.getElementById('weekly-countdown');
const mascotBox = document.getElementById('mascot-box');
const mascotImg = document.getElementById('mascot-img');
const catToast = document.getElementById('cat-toast');
const menuBtn = document.getElementById('menu-btn');
const settingsPanel = document.getElementById('settings-panel');
const closePanelBtn = document.getElementById('close-panel-btn');

// Settings controls
const selectSourceMode = document.getElementById('select-source-mode');
const inputPollSec = document.getElementById('input-poll-sec');
const cliStatusBox = document.getElementById('cli-status-box');
const installProgressWrap = document.getElementById('install-progress-wrap');
const installProgressFill = document.getElementById('install-progress-fill');
const installAgyBtn = document.getElementById('install-agy-btn');
const inputDailyPct = document.getElementById('input-daily-pct');
const inputDailyH = document.getElementById('input-daily-h');
const inputDailyM = document.getElementById('input-daily-m');
const inputWeeklyPct = document.getElementById('input-weekly-pct');
const inputWeeklyD = document.getElementById('input-weekly-d');
const inputWeeklyH = document.getElementById('input-weekly-h');
const selectAvatarStyle = document.getElementById('select-avatar-style');
const selectTheme = document.getElementById('select-theme');
const inputScale = document.getElementById('input-scale');
const inputOpacity = document.getElementById('input-opacity');
const checkTop = document.getElementById('check-top');
const checkBubble = document.getElementById('check-bubble');
const checkFollow = document.getElementById('check-follow');
const checkCompanion = document.getElementById('check-companion');

let state = null;
let displayedDaily = 78;
let pollTimer = null;
let toastTimer = null;
let cliState = 'idle'; // 'idle' | 'syncing' | 'ok' | 'missing' | 'need-login' | 'retry'
let syncInFlight = false;
let consecutiveSyncFails = 0;
let currentTier = null;
let tierExprIdx = { high: 0, mid: 0, low: 0, critical: 0 };

function getQuotaTier(pct) {
  if (pct >= 80) return 'high';
  if (pct >= 50) return 'mid';
  if (pct >= 20) return 'low';
  return 'critical';
}

function getTierExpressions(tier) {
  const tiers = state && state.expressionTiers;
  if (tiers && Array.isArray(tiers[tier]) && tiers[tier].length > 0) {
    return tiers[tier];
  }
  return (state && state.expressions) || [];
}

function getQuotaAuraFilter(pct) {
  if (pct >= 80) return 'drop-shadow(0 8px 16px rgba(139, 92, 246, 0.34))';
  if (pct >= 50) return 'drop-shadow(0 8px 15px rgba(236, 72, 153, 0.28))';
  if (pct >= 20) return 'drop-shadow(0 8px 16px rgba(245, 158, 11, 0.36))';
  return 'drop-shadow(0 8px 18px rgba(244, 63, 94, 0.44)) saturate(0.9)';
}

function swapMascotImage(url, animate = false) {
  if (!url || mascotImg.src === url) return;
  if (!animate) {
    mascotImg.src = url;
    return;
  }
  mascotImg.classList.add('switching');
  setTimeout(() => {
    mascotImg.src = url;
    mascotImg.classList.remove('switching');
  }, 110);
}

const NORMAL_LINES = [
  '贴贴！额度还很充足，放心使唤喵✦',
  '本大小姐家里有矿，这点算力小意思～',
  '正在帮主人盯着刷新倒计时呢🐾',
  '双击我可以折叠/展开气泡哦喵✧'
];

const LOW_LINES = [
  '欺负猫猫！今日额度不多啦，省着点用💦',
  '快要触发 429 赛博崩溃了喵…',
  '先歇会儿等刷新倒计时回满吧✦'
];

function pad2(n) {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function formatHMS(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

function formatWeekly(ms) {
  const totalMin = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(totalMin / (24 * 60));
  const h = Math.floor((totalMin % (24 * 60)) / 60);
  const m = totalMin % 60;
  if (d > 0) return `${d}天 ${pad2(h)}:${pad2(m)}`;
  return `${pad2(h)}时 ${pad2(m)}分`;
}

function showToast(text) {
  catToast.textContent = text;
  catToast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    catToast.classList.add('hidden');
  }, 2400);
}

function animateDailyNumber(target) {
  const start = displayedDaily;
  const diff = target - start;
  if (diff === 0) {
    dailyPercentEl.textContent = `${target}%`;
    return;
  }
  const duration = 320;
  const startTime = performance.now();
  function frame(now) {
    const progress = Math.min(1, (now - startTime) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    const val = Math.round(start + diff * eased);
    dailyPercentEl.textContent = `${val}%`;
    if (progress < 1) {
      requestAnimationFrame(frame);
    } else {
      displayedDaily = target;
    }
  }
  requestAnimationFrame(frame);
}

function applyStateToUI() {
  if (!state) return;

  root.classList.toggle('side-left', state.side === 'left');
  root.classList.toggle('side-right', state.side !== 'left');
  root.classList.toggle('theme-dark', state.theme === 'dark');
  root.classList.toggle('theme-light', state.theme !== 'dark');
  root.style.transform = `scale(${state.scale || 1})`;
  root.style.opacity = String(state.opacity ?? 1);
  bubbleWrap.classList.toggle('collapsed', state.bubbleVisible === false);

  // 立绘样式切换 & 随额度 4 档（0-20 / 20-50 / 50-80 / 80-100）渐变表情
  const style = state.avatarStyle === 'custom' ? 'custom' : 'chibi';
  mascotBox.classList.add('style-chibi');

  const pct = state.dailyPercent;
  const nextTier = getQuotaTier(pct);
  const tierChanged = currentTier !== null && currentTier !== nextTier;
  currentTier = nextTier;

  mascotImg.style.filter = getQuotaAuraFilter(pct);

  let avatarUrl = state.chibiAvatarUrl;
  if (style === 'custom' && state.customAvatarUrl) {
    avatarUrl = state.customAvatarUrl;
  } else {
    const tierList = getTierExpressions(nextTier);
    if (tierList.length > 0) {
      const idx = (tierExprIdx[nextTier] || 0) % tierList.length;
      avatarUrl = tierList[idx].url;
    }
  }
  swapMascotImage(avatarUrl, tierChanged);
  if (tierChanged) {
    mascotBox.classList.remove('bounce');
    void mascotBox.offsetWidth;
    mascotBox.classList.add('bounce');
  }

  // 模式徽标（严格区分已同步 / 未装 CLI / 未登录 / 网络重试）
  modePill.classList.remove('cli-ok', 'cli-warn');
  if (state.sourceMode === 'agy-cli') {
    if (cliState === 'ok') {
      modePill.textContent = 'CLI 已同步';
      modePill.classList.add('cli-ok');
    } else if (cliState === 'missing') {
      modePill.textContent = '未装 CLI';
      modePill.classList.add('cli-warn');
    } else if (cliState === 'need-login') {
      modePill.textContent = 'CLI 待登录';
      modePill.classList.add('cli-warn');
    } else if (cliState === 'retry') {
      modePill.textContent = '同步重试中';
      modePill.classList.add('cli-warn');
    } else if (cliState === 'syncing') {
      modePill.textContent = '同步中...';
    } else {
      modePill.textContent = 'CLI 实时';
    }
  } else {
    modePill.textContent = '本地计时';
  }

  // 颜色预警（对齐 0-20 / 20-50 阶段）
  dailyPercentEl.classList.toggle('low', pct < 50 && pct >= 20);
  dailyPercentEl.classList.toggle('critical', pct < 20);
  quotaBubble.classList.toggle('warn-low', pct < 50 && pct >= 20);
  quotaBubble.classList.toggle('warn-critical', pct < 20);

  animateDailyNumber(pct);
  dailyBarFill.style.width = `${pct}%`;
  weeklyPercentEl.textContent = `${state.weeklyPercent}%`;
  weeklyBarFill.style.width = `${state.weeklyPercent}%`;

  // 同步面板表单
  selectSourceMode.value = state.sourceMode || 'agy-cli';
  inputPollSec.value = state.pollIntervalSec || 60;
  selectAvatarStyle.value = style;
  selectTheme.value = state.theme || 'light';
  inputDailyPct.value = state.dailyPercent;
  inputWeeklyPct.value = state.weeklyPercent;
  inputScale.value = state.scale || 1;
  inputOpacity.value = state.opacity ?? 1;
  checkTop.checked = state.alwaysOnTop !== false;
  checkBubble.checked = state.bubbleVisible !== false;
  checkFollow.checked = state.followAntigravity !== false;
  checkCompanion.checked = Boolean(state.companionAutoLaunch);

  const now = Date.now();
  const dRem = Math.max(0, state.dailyResetAt - now);
  inputDailyH.value = Math.floor(dRem / 3600000);
  inputDailyM.value = Math.floor((dRem % 3600000) / 60000);

  const wRem = Math.max(0, state.weeklyResetAt - now);
  inputWeeklyD.value = Math.floor(wRem / (24 * 3600000));
  inputWeeklyH.value = Math.floor((wRem % (24 * 3600000)) / 3600000);
}

function tickCountdowns() {
  if (!state) return;
  const now = Date.now();
  let changed = false;

  if (state.dailyResetAt <= now) {
    state.dailyResetAt = now + 5 * 3600 * 1000;
    if (state.sourceMode === 'manual') {
      state.dailyPercent = 100;
      showToast('今日 5h 额度已自动刷新回满喵✦');
    }
    changed = true;
  }

  if (state.weeklyResetAt <= now) {
    state.weeklyResetAt = now + 7 * 24 * 3600 * 1000;
    if (state.sourceMode === 'manual') {
      state.weeklyPercent = 100;
      showToast('本周额度已刷新回满喵🎉');
    }
    changed = true;
  }

  dailyCountdownEl.textContent = formatHMS(state.dailyResetAt - now);
  weeklyCountdownEl.textContent = formatWeekly(state.weeklyResetAt - now);

  if (changed) {
    window.geminiCat.saveConfig({
      dailyPercent: state.dailyPercent,
      dailyResetAt: state.dailyResetAt,
      weeklyPercent: state.weeklyPercent,
      weeklyResetAt: state.weeklyResetAt
    });
    applyStateToUI();
  }
}

async function syncFromAgyCli(manualTrigger = false) {
  if (syncInFlight) {
    if (manualTrigger) showToast('正在同步中，稍等几秒喵～');
    return;
  }
  syncInFlight = true;
  if (cliState !== 'ok') {
    cliState = 'syncing';
    applyStateToUI();
  }
  cliStatusBox.className = 'status-box';
  cliStatusBox.textContent = '正在通过官方 agy CLI 拉取真实额度...';

  try {
    const res = await window.geminiCat.fetchAgyUsage();
    if (res.ok && res.data) {
      consecutiveSyncFails = 0;
      cliState = 'ok';
      installAgyBtn.classList.add('hidden');
      state = await window.geminiCat.saveConfig({
        dailyPercent: res.data.dailyPercent,
        dailyResetAt: res.data.dailyResetAt,
        weeklyPercent: res.data.weeklyPercent,
        weeklyResetAt: res.data.weeklyResetAt
      });
      cliStatusBox.className = 'status-box ok';
      cliStatusBox.textContent = `已同步真实额度！更新时间：${new Date().toLocaleTimeString()}`;
      applyStateToUI();
      if (manualTrigger) showToast('已从 agy CLI 同步最新额度喵✦');
    } else {
      consecutiveSyncFails += 1;
      cliStatusBox.className = 'status-box err';
      cliStatusBox.textContent = res.error || '同步失败';
      if (res.cliMissing) {
        cliState = 'missing';
        installAgyBtn.classList.remove('hidden');
      } else if (res.needLogin) {
        cliState = 'need-login';
      } else if (cliState !== 'ok' || consecutiveSyncFails >= 2) {
        cliState = 'retry';
      }
      applyStateToUI();
      if (manualTrigger) {
        showToast(
          res.cliMissing
            ? '点「一键安装 agy」即可自动配置喵✦'
            : res.needLogin
              ? '请先完成 agy 登录喵～'
              : '本次拉取超时，稍后会自动重试喵～'
        );
      }
    }
  } finally {
    syncInFlight = false;
  }
}

function setupPolling() {
  clearInterval(pollTimer);
  if (state && state.sourceMode === 'agy-cli') {
    const intervalMs = Math.max(15, Number(state.pollIntervalSec) || 60) * 1000;
    syncFromAgyCli(false);
    pollTimer = setInterval(() => syncFromAgyCli(false), intervalMs);
  } else {
    cliState = 'idle';
    cliStatusBox.className = 'status-box';
    cliStatusBox.textContent = '当前为本地倒计时模式，可随时切回「官方 agy CLI」实时同步。';
    applyStateToUI();
  }
}

// 拖拽逻辑
function bindDraggable(el, onClickCallback, onDblClickCallback) {
  let dragging = false;
  let moved = false;
  let lastX = 0;
  let lastY = 0;

  el.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
    moved = false;
    lastX = e.screenX;
    lastY = e.screenY;
  });

  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    const dx = e.screenX - lastX;
    const dy = e.screenY - lastY;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) moved = true;
    if (moved) {
      window.geminiCat.dragWindow(dx, dy);
      lastX = e.screenX;
      lastY = e.screenY;
    }
  });

  window.addEventListener('mouseup', async () => {
    if (!dragging) return;
    dragging = false;
    if (moved) {
      const snap = await window.geminiCat.snapEdge();
      if (snap && state) {
        state.side = snap.side;
        applyStateToUI();
      }
    } else if (onClickCallback) {
      onClickCallback();
    }
  });

  if (onDblClickCallback) {
    el.addEventListener('dblclick', onDblClickCallback);
  }
}

bindDraggable(
  mascotBox,
  () => {
    mascotBox.classList.remove('bounce');
    void mascotBox.offsetWidth;
    mascotBox.classList.add('bounce');

    const style = (state && state.avatarStyle) || 'chibi';
    const tier = getQuotaTier(state ? state.dailyPercent : 100);
    const tierList = getTierExpressions(tier);
    if (style === 'chibi' && tierList.length > 0) {
      tierExprIdx[tier] = ((tierExprIdx[tier] || 0) + 1) % tierList.length;
      const cur = tierList[tierExprIdx[tier]];
      swapMascotImage(cur.url, true);
      showToast(cur.line);
    } else {
      const pool = state && state.dailyPercent < 20 ? LOW_LINES : NORMAL_LINES;
      showToast(pool[Math.floor(Math.random() * pool.length)]);
    }
  },
  async () => {
    if (!state) return;
    state = await window.geminiCat.saveConfig({ bubbleVisible: !state.bubbleVisible });
    applyStateToUI();
  }
);

bindDraggable(quotaBubble, null, null);

// 菜单与 Tab 切换
menuBtn.addEventListener('click', () => {
  settingsPanel.classList.toggle('hidden');
});

closePanelBtn.addEventListener('click', () => {
  settingsPanel.classList.add('hidden');
});

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
  });
});

// 真实接入控制
selectSourceMode.addEventListener('change', async () => {
  state = await window.geminiCat.saveConfig({
    sourceMode: selectSourceMode.value,
    pollIntervalSec: Math.max(15, Number(inputPollSec.value) || 60)
  });
  applyStateToUI();
  setupPolling();
});

inputPollSec.addEventListener('change', async () => {
  state = await window.geminiCat.saveConfig({
    pollIntervalSec: Math.max(15, Number(inputPollSec.value) || 60)
  });
  setupPolling();
});

document.getElementById('sync-now-btn').addEventListener('click', () => {
  syncFromAgyCli(true);
});

installAgyBtn.addEventListener('click', async () => {
  installAgyBtn.disabled = true;
  installAgyBtn.textContent = '安装中...';
  installProgressWrap.classList.remove('hidden');
  installProgressFill.style.width = '5%';
  cliStatusBox.className = 'status-box';
  cliStatusBox.textContent = '正在准备一键安装官方 agy CLI...';

  const res = await window.geminiCat.installAgyCli();
  installAgyBtn.disabled = false;
  installAgyBtn.textContent = '一键安装 agy';

  if (res && res.ok) {
    installAgyBtn.classList.add('hidden');
    setTimeout(() => installProgressWrap.classList.add('hidden'), 1200);
    showToast('agy CLI 安装完成，正在同步真实额度喵✦');
    await syncFromAgyCli(true);
  } else if (res && res.canceled) {
    installProgressWrap.classList.add('hidden');
    cliStatusBox.className = 'status-box';
    cliStatusBox.textContent = res.error;
  } else {
    cliStatusBox.className = 'status-box err';
    cliStatusBox.textContent = (res && res.error) || '自动安装失败，请检查网络或代理后重试';
    showToast('安装中断，可再次点击续传喵～');
  }
});

window.geminiCat.onAgyInstallProgress((info) => {
  if (!info) return;
  installProgressWrap.classList.remove('hidden');
  if (typeof info.percent === 'number') {
    installProgressFill.style.width = `${Math.max(0, Math.min(100, info.percent))}%`;
  }
  if (info.message) {
    cliStatusBox.className = 'status-box';
    cliStatusBox.textContent = info.message;
  }
});

document.getElementById('open-login-btn').addEventListener('click', async () => {
  await window.geminiCat.openAgyLogin();
  showToast('已打开终端，完成登录后点「立即同步」喵✦');
});

// 手动校准
document.getElementById('apply-calibrate-btn').addEventListener('click', async () => {
  const now = Date.now();
  const dPct = Math.max(0, Math.min(100, Number(inputDailyPct.value) || 0));
  const wPct = Math.max(0, Math.min(100, Number(inputWeeklyPct.value) || 0));
  const dMs = ((Number(inputDailyH.value) || 0) * 3600 + (Number(inputDailyM.value) || 0) * 60) * 1000;
  const wMs = ((Number(inputWeeklyD.value) || 0) * 24 + (Number(inputWeeklyH.value) || 0)) * 3600 * 1000;

  state = await window.geminiCat.saveConfig({
    dailyPercent: dPct,
    weeklyPercent: wPct,
    dailyResetAt: now + Math.max(60000, dMs),
    weeklyResetAt: now + Math.max(60000, wMs)
  });
  applyStateToUI();
  showToast('额度已校准完成喵✦');
});

document.getElementById('sim-consume-btn').addEventListener('click', async () => {
  if (!state) return;
  const nextDaily = Math.max(0, state.dailyPercent - 5);
  const nextWeekly = Math.max(0, state.weeklyPercent - 1);
  state = await window.geminiCat.saveConfig({ dailyPercent: nextDaily, weeklyPercent: nextWeekly });
  applyStateToUI();
  if (nextDaily <= 20) showToast('欺负猫猫！额度告急啦💦');
});

document.getElementById('sim-full-btn').addEventListener('click', async () => {
  const now = Date.now();
  state = await window.geminiCat.saveConfig({
    dailyPercent: 100,
    weeklyPercent: 100,
    dailyResetAt: now + 5 * 3600 * 1000,
    weeklyResetAt: now + 7 * 24 * 3600 * 1000
  });
  applyStateToUI();
  showToast('能量回满啦喵⚡');
});

// 外观设置
selectAvatarStyle.addEventListener('change', async () => {
  if (selectAvatarStyle.value === 'custom' && !state.customAvatarUrl) {
    const updated = await window.geminiCat.pickCustomAvatar();
    if (updated) {
      state = { ...state, ...updated };
      applyStateToUI();
      showToast('新衣服换好啦喵✦');
      return;
    }
    selectAvatarStyle.value = state.avatarStyle || 'chibi';
    return;
  }
  state = await window.geminiCat.saveConfig({ avatarStyle: selectAvatarStyle.value });
  applyStateToUI();
});

selectTheme.addEventListener('change', async () => {
  state = await window.geminiCat.saveConfig({ theme: selectTheme.value });
  applyStateToUI();
});

inputScale.addEventListener('input', async () => {
  state = await window.geminiCat.saveConfig({ scale: Number(inputScale.value) });
  applyStateToUI();
});

inputOpacity.addEventListener('input', async () => {
  state = await window.geminiCat.saveConfig({ opacity: Number(inputOpacity.value) });
  applyStateToUI();
});

checkTop.addEventListener('change', async () => {
  state = await window.geminiCat.saveConfig({ alwaysOnTop: checkTop.checked });
  applyStateToUI();
});

checkBubble.addEventListener('change', async () => {
  state = await window.geminiCat.saveConfig({ bubbleVisible: checkBubble.checked });
  applyStateToUI();
});

checkFollow.addEventListener('change', async () => {
  state = await window.geminiCat.saveConfig({ followAntigravity: checkFollow.checked });
  applyStateToUI();
  showToast(checkFollow.checked ? '已开启：仅在打开反重力时显示喵✦' : '已改为始终常驻桌面喵～');
});

checkCompanion.addEventListener('change', async () => {
  const enabled = checkCompanion.checked;
  state = await window.geminiCat.saveConfig({
    companionAutoLaunch: enabled,
    followAntigravity: enabled ? true : state.followAntigravity
  });
  applyStateToUI();
  showToast(
    enabled
      ? '已开启：平时不占内存，开反重力自动启动、关闭自动退出✦'
      : '已关闭随反重力自动启停'
  );
});

document.getElementById('pick-avatar-btn').addEventListener('click', async () => {
  const updated = await window.geminiCat.pickCustomAvatar();
  if (updated) {
    state = { ...state, ...updated };
    applyStateToUI();
    showToast('新立绘换好啦喵✦');
  }
});

document.getElementById('reset-pos-btn').addEventListener('click', async () => {
  const updated = await window.geminiCat.resetPosition();
  if (updated) {
    state = { ...state, ...updated };
    applyStateToUI();
  }
});

document.getElementById('quit-btn').addEventListener('click', () => {
  window.geminiCat.quitApp();
});

window.geminiCat.onConfigUpdated((cfg) => {
  state = { ...state, ...cfg };
  applyStateToUI();
});

// 初始化
(async () => {
  state = await window.geminiCat.getConfig();
  displayedDaily = state.dailyPercent;
  applyStateToUI();
  tickCountdowns();
  setInterval(tickCountdowns, 1000);
  setupPolling();
})();
