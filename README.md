# Gemini Cat（Gemini 娘桌面悬浮额度挂件）

一个适用于 Windows 的透明无边框桌面置顶悬浮挂件，常驻在 Antigravity 界面角落，实时显示 **5 小时额度**、**本周额度** 与 **精确刷新倒计时**。

## ✨ 特色功能

- **4 档额度 × 4 表情 = 16 套动态猫娘表情**：按 5 小时剩余额度自动分 4 个阶段（`80~100%` 满血元气、`50~79%` 轻松日常、`20~49%` 偏低提醒、`0~19%` 告急危机）切换对应情绪表情与渐变氛围光晕；单击猫娘可在当前阶段的 4 套表情间丝滑轮换并弹出专属台词，双击折叠/展开气泡，拖拽支持左右贴边自动吸附与镜像翻转。
- **自定义皮肤 & 双主题**：默认内置 16 套 Q 版猫娘表情，也支持一键导入自定义透明 PNG，并提供「柔光云朵（浅色）」与「深空星夜（深色）」两套主题。
- **随 Antigravity 自动启停（零 Electron 常驻）**：内置 Windows 原生轻量守护脚本（仅占约 3～5 MB 内存、无黑框）；开启后平时不运行 Electron，只要从任何入口打开 Antigravity 就自动拉起猫娘，关掉 Antigravity 后猫娘立刻彻底退出释放内存。
- **内置一键安装 & 实时同步**：通过官方 Antigravity CLI (`agy`) 合规同步真实额度，内置自动代理识别、断点续传、SHA256 校验与一键安装按钮。

---

## 🚀 使用方式

### 方式一：下载 Windows 安装包（推荐普通用户）

1. 点击前往 [最新安装包下载页（Releases）](https://github.com/deservehy-collab/gemini-cat/releases/latest)，下载 `Gemini-Cat-Setup-*.exe`。
2. 双击运行安装向导，**可自由选择安装路径**（例如 D 盘），安装完成后会自动创建桌面与开始菜单快捷方式（首次运行若弹出 Windows SmartScreen 提示，点击「更多信息 → 仍要运行」）。
3. **接入真实 Gemini 额度**：
   - 若本机已安装官方 `agy` CLI 且登录过 Antigravity，启动约 10 秒后会自动变成绿色 **`CLI 已同步`**，无需任何操作。
   - 若尚未安装 `agy` CLI：点猫娘旁边的 `≡ → 真实接入 → 一键安装 agy`。**开始下载前会弹窗明确告知来源、约 320 MB 的安装包体积与用途，并支持自定义 `agy` 安装目录（可装到 D 盘不占 C 盘）**，确认后自动走系统代理断点续传下载、校验 SHA256 并同步真实额度。
   - 若不想安装 CLI：也可在 `≡ → 真实接入` 中切换为 **「本地倒计时（手动）」** 离线使用。
4. 建议在设置面板（`≡ → 外观装扮`）或右键托盘图标勾选 **「随 Antigravity 自动启停（零常驻）」**——以后不开反重力时不占内存，点开反重力自动拉起猫娘，关掉反重力自动彻底退出。

### 方式二：拉取源码运行（适合开发者）

需要本机已安装 **Node.js 18+**：

```powershell
git clone https://github.com/deservehy-collab/gemini-cat.git
cd gemini-cat

# 国内网络建议配置 Electron 镜像加速
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
npm install

# 启动挂件
npm start
```

打包 Windows 安装向导 `.exe`（支持自定义安装路径与桌面快捷方式）：

```powershell
npm run build
# 产物位于 dist/Gemini-Cat-Setup-<版本号>.exe
```

---

## 🙏 致谢与声明

- 挂件仅调用 Google Antigravity 官方公开 CLI 命令（`agy -p "/usage" --output-format json`）获取额度数据，不修改或侵入任何客户端进程。
- 如公开分发仓库，请确保 `assets/` 目录下的立绘图片已获得原作者授权或替换为你自己的原创素材。
