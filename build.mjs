import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
const VERSION = pkg.version || '1.0.0';

const MODULE_ORDER = [
  'src/core/utils.js',
  'src/core/storage.js',
  'src/core/http.js',
  'src/core/network-hook.js',
  'src/core/router.js',
  'src/core/fiber.js',
  'src/core/hotkey.js',
  'src/modules/downloader-launchers.js',
  'src/modules/downloader.js',
  'src/modules/batch-download.js',
  'src/modules/quality-unlock.js',
  'src/modules/playback.js',
  'src/modules/layout-clean.js',
  'src/modules/video-filter.js',
  'src/modules/chat-spark.js',
  'src/modules/live-assistant.js',
  'src/modules/fav-snapshot.js',
  'src/modules/fav-api.js',
  'src/modules/fav-manager.js',
  'src/modules/fav-classifier.js',
  'src/ui/icons.js',
  'src/ui/design-tokens.js',
  'src/ui/styles.js',
  'src/ui/components.js',
  'src/ui/floating-dock.js',
  'src/ui/player-menu.js',
  'src/ui/views/fav-classifier-panels.js',
  'src/ui/views/fav-manager-view.js',
  'src/ui/views/batch-download-view.js',
  'src/ui/views/video-filter-view.js',
  'src/ui/views/live-assistant-view.js',
  'src/ui/views/settings-view.js',
  'src/ui/shell.js',
  'src/main.js',
];

function stripModuleSyntax(code) {
  let out = code;
  // Remove single-line and multi-line import statements
  out = out.replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');
  out = out.replace(/^\s*import\s+['"][^'"]+['"];?\s*$/gm, '');
  // Convert exported declarations into normal declarations
  out = out.replace(/^\s*export\s+(async\s+function|function|class|const|let|var)\s+/gm, '$1 ');
  out = out.replace(/^\s*export\s+default\s+/gm, '');
  out = out.replace(/^\s*export\s*\{[\s\S]*?\};?\s*$/gm, '');
  return out.trim();
}

function buildUserScriptHeader({ isLocal = false, requireUrl = '' } = {}) {
  const lines = [
    '// ==UserScript==',
    `// @name         抖音工作台 Douyin Workbench${isLocal ? ' (Local Dev)' : ''}`,
    '// @namespace    https://github.com/douyin-workbench',
    `// @version      ${VERSION}`,
    '// @description  PC 桌面端抖音全能增强工作台：收藏管理器(防失效快照/AI分组/规则分类/去重)、媒体与批量下载、2K/4K/HDR解锁、视频过滤引擎、界面净化、直播与关注置顶助手、聊天自动续火花',
    '// @author       Douyin Workbench',
    '// @license      GPL-3.0-or-later',
    '// @match        https://*.douyin.com/*',
    '// @exclude      https://creator.douyin.com/*',
    '// @exclude      https://lf-zt.douyin.com/*',
    '// @grant        GM_getValue',
    '// @grant        GM_setValue',
    '// @grant        GM_deleteValue',
    '// @grant        GM_listValues',
    '// @grant        GM_addValueChangeListener',
    '// @grant        GM_removeValueChangeListener',
    '// @grant        GM_xmlhttpRequest',
    '// @grant        GM_download',
    '// @grant        GM_setClipboard',
    '// @grant        GM_registerMenuCommand',
    '// @grant        unsafeWindow',
    '// @connect      *',
    '// @run-at       document-start',
  ];
  if (isLocal && requireUrl) {
    lines.push(`// @require      ${requireUrl}`);
  }
  lines.push('// ==/UserScript==');
  return lines.join('\n');
}

function build() {
  const distDir = path.join(__dirname, 'dist');
  fs.mkdirSync(distDir, { recursive: true });

  const chunks = [];
  for (const relPath of MODULE_ORDER) {
    const absPath = path.join(__dirname, relPath);
    let raw = fs.readFileSync(absPath, 'utf8');
    if (relPath === 'src/core/utils.js') {
      raw = raw.replace(
        /export const DYW_VERSION = ['"][^'"]+['"];/,
        `export const DYW_VERSION = '${VERSION}';`,
      );
    }
    const stripped = stripModuleSyntax(raw);
    chunks.push(`  // ===== ${relPath} =====\n${stripped}`);
  }

  const bundleBody = [
    buildUserScriptHeader({ isLocal: false }),
    '',
    '(function () {',
    "  'use strict';",
    '',
    chunks.join('\n\n'),
    '})();',
    '',
  ].join('\n');

  // Verify merged bundle syntax and catch top-level identifier collisions across modules
  try {
    new vm.Script(bundleBody, { filename: 'douyin-workbench.user.js' });
  } catch (err) {
    console.error('[build] Bundle syntax verification failed:', err.message);
    process.exit(1);
  }

  const outFile = path.join(distDir, 'douyin-workbench.user.js');
  fs.writeFileSync(outFile, bundleBody, 'utf8');

  const requireUrl = pathToFileURL(outFile).href;
  const localDevStub = [
    buildUserScriptHeader({ isLocal: true, requireUrl }),
    '',
    '// Local dev loader: Tampermonkey will load the latest built bundle from @require above.',
    '// Make sure "Allow access to file URLs" is enabled for Tampermonkey in browser extensions settings.',
    '',
  ].join('\n');
  const localFile = path.join(distDir, 'douyin-workbench.local.user.js');
  fs.writeFileSync(localFile, localDevStub, 'utf8');

  const sizeKB = (Buffer.byteLength(bundleBody, 'utf8') / 1024).toFixed(1);
  const lineCount = bundleBody.split('\n').length;
  console.log(`[build] Generated ${path.relative(__dirname, outFile)} (${sizeKB} KB, ${lineCount} lines)`);
  console.log(`[build] Generated ${path.relative(__dirname, localFile)}`);
}

build();
