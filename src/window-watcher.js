const { exec } = require('child_process');

/**
 * 检查 Windows 上 Antigravity.exe 是否正在运行。
 * 仅使用系统自带的 tasklist 做进程存在性检查，不访问任何内部接口。
 */
function isAntigravityRunning() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      return resolve(true);
    }
    exec('tasklist /FI "IMAGENAME eq Antigravity.exe" /NH', { timeout: 3000, windowsHide: true }, (err, stdout) => {
      if (err) return resolve(true);
      resolve(/Antigravity\.exe/i.test(stdout || ''));
    });
  });
}

class AntigravityWatcher {
  constructor({ intervalMs = 2000, onChange }) {
    this.intervalMs = intervalMs;
    this.onChange = onChange;
    this.timer = null;
    this.lastRunning = null;
    this.enabled = true;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.enabled) {
      this.start();
      this.checkNow();
    } else {
      this.stop();
    }
  }

  async checkNow() {
    if (!this.enabled) return;
    const running = await isAntigravityRunning();
    if (running !== this.lastRunning) {
      this.lastRunning = running;
      if (typeof this.onChange === 'function') {
        this.onChange(running);
      }
    }
  }

  start() {
    if (this.timer) return;
    this.lastRunning = null;
    this.checkNow();
    this.timer = setInterval(() => this.checkNow(), this.intervalMs);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.lastRunning = null;
  }
}

module.exports = {
  isAntigravityRunning,
  AntigravityWatcher
};
