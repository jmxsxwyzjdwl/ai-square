/**
 * API Forge - Build Script
 *
 * Usage:
 *   node build.js          # 混淆代码输出到 dist/
 *   node build.js --zip    # 混淆 + 生成 api-forge-dist.zip
 *   npm run build          # 同上
 *   npm run zip            # 同上 --zip
 *   npm run clean          # 清除 dist/ 和 zip
 */

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DIST = path.join(ROOT, 'dist');
const ZIP_NAME = 'api-forge-dist.zip';

// ── 1. Clean ──────────────────────────────────────────────
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

// ── 2. Copy static assets ────────────────────────────────
const STATIC_FILES = [
  'manifest.json',
  'devtools.html',
  'panel.html',
  'panel.css',
];

STATIC_FILES.forEach(f => {
  fs.copyFileSync(path.join(ROOT, f), path.join(DIST, f));
  console.log('  copy  ' + f);
});

// Copy icons/
const iconsDir = path.join(ROOT, 'icons');
const distIcons = path.join(DIST, 'icons');
fs.mkdirSync(distIcons, { recursive: true });
fs.readdirSync(iconsDir).forEach(f => {
  fs.copyFileSync(path.join(iconsDir, f), path.join(distIcons, f));
  console.log('  copy  icons/' + f);
});

// ── 3. Obfuscate lib/*.js ────────────────────────────────
const JS_OBFUSCATOR = 'javascript-obfuscator';
let JavaScriptObfuscator;
try {
  JavaScriptObfuscator = require(JS_OBFUSCATOR);
} catch (e) {
  console.error('缺少依赖，请先执行: npm install');
  process.exit(1);
}

// CSP-safe options: 禁用所有可能生成 eval / new Function 的变换
const OBF_OPTIONS = {
  compact: true,
  controlFlowFlattening: false,      // 可能使用 Function 构造器
  deadCodeInjection: false,           // 可能使用 Function 构造器
  selfDefending: false,               // 内部使用 new Function 检测调试
  debugProtection: false,             // 依赖 setInterval + Function
  disableConsoleOutput: false,        // 不影响代码逻辑
  identifierNamesGenerator: 'hexadecimal',
  renameGlobals: false,               // 安全起见不重命名全局
  stringArray: true,
  stringArrayThreshold: 0.75,
  stringArrayEncoding: ['base64'],
  stringArrayWrappersType: 'variable',
  rotateStringArray: true,
  shuffleStringArray: true,
  splitStrings: false,                // 拆分字符串安全，但避免过度膨胀
  transformObjectKeys: true,
  unicodeEscapeSequence: false,
  numbersToExpressions: true,
  simplify: true,
};

const libDir = path.join(ROOT, 'lib');
const distLib = path.join(DIST, 'lib');
fs.mkdirSync(distLib, { recursive: true });

const jsFiles = fs.readdirSync(libDir).filter(f => f.endsWith('.js'));
jsFiles.forEach(f => {
  const src = fs.readFileSync(path.join(libDir, f), 'utf8');
  const result = JavaScriptObfuscator.obfuscate(src, OBF_OPTIONS);
  fs.writeFileSync(path.join(distLib, f), result.getObfuscatedCode());
  const origSize = (src.length / 1024).toFixed(1);
  const obfSize = (result.getObfuscatedCode().length / 1024).toFixed(1);
  console.log('  obf   lib/' + f + '  (' + origSize + 'K -> ' + obfSize + 'K)');
});

// Also obfuscate devtools.js and panel.js (top-level JS)
['devtools.js', 'panel.js'].forEach(f => {
  const srcPath = path.join(ROOT, f);
  const distPath = path.join(DIST, f);
  const src = fs.readFileSync(srcPath, 'utf8');
  const result = JavaScriptObfuscator.obfuscate(src, OBF_OPTIONS);
  fs.writeFileSync(distPath, result.getObfuscatedCode());
  const origSize = (src.length / 1024).toFixed(1);
  const obfSize = (result.getObfuscatedCode().length / 1024).toFixed(1);
  console.log('  obf   ' + f + '  (' + origSize + 'K -> ' + obfSize + 'K)');
});

// ── 4. Optional ZIP ──────────────────────────────────────
if (process.argv.includes('--zip')) {
  const { execSync } = require('child_process');
  const zipPath = path.join(ROOT, ZIP_NAME);
  fs.rmSync(zipPath, { force: true });

  // Use PowerShell Compress-Archive
  execSync(
    `powershell -Command "Compress-Archive -Path '${DIST}\\*' -DestinationPath '${zipPath}' -Force"`,
    { stdio: 'inherit' }
  );
  console.log('\n  ZIP   ' + ZIP_NAME);
  const zipSize = (fs.statSync(zipPath).size / 1024).toFixed(1);
  console.log('  size  ' + zipSize + ' KB');
}

// ── Summary ──────────────────────────────────────────────
console.log('\n  Done. Output: dist/');
console.log('  Load as unpacked extension: chrome://extensions → 开发者模式 → 加载已解压的扩展程序 → 选择 dist/ 目录');
if (process.argv.includes('--zip')) {
  console.log('  Or upload zip: ' + ZIP_NAME);
}
