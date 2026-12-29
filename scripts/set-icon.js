const path = require('path');
const fs = require('fs');
const { rcedit } = require('rcedit');

/**
 * electron-builder afterPack hook:
 * 直接使用 rcedit 把猫娘 .ico 写入主程序 Gemini-Cat.exe，
 * 无需 winCodeSign，也不会在 Windows 普通权限下触发符号链接报错。
 */
module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exeName = `${context.packager.appInfo.productFilename}.exe`;
  const exePath = path.join(context.appOutDir, exeName);
  const icoPath = path.join(context.packager.projectDir, 'assets', 'app-icon.ico');

  if (!fs.existsSync(exePath) || !fs.existsSync(icoPath)) {
    console.warn('[afterPack] Skipped icon patch: missing exe or ico');
    return;
  }

  console.log(`[afterPack] Embedding catgirl icon into ${exePath}`);
  await rcedit(exePath, {
    icon: icoPath,
    'version-string': {
      FileDescription: 'Gemini Cat 桌面悬浮额度挂件',
      ProductName: 'Gemini Cat'
    }
  });
};
