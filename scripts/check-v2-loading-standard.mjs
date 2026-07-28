#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const routesPath = 'apps/admin/src/v2/router/routes.ts';
const modulesPath = 'apps/admin/src/v2/config/modules.ts';
const asyncRegionPath = 'apps/admin/src/v2/components/V2AsyncRegion.vue';
const routesSource = read(routesPath);
const modulesSource = read(modulesPath);
const asyncRegionSource = read(asyncRegionPath);
const moduleDefinitionsSource = modulesSource.slice(
  modulesSource.indexOf('export const v2ModuleDefinitions'),
  modulesSource.indexOf('] as const satisfies readonly V2ModuleDefinition[];')
);
const allowedTiers = new Set(['critical', 'operational', 'reference', 'live']);
const issues = [];

runSelfTests();

const routedViews = [
  ...routesSource.matchAll(/import\('@\/v2\/views\/(V2[A-Za-z0-9]+View\.vue)'\)/g)
].map((match) => match[1]);
const uniqueRoutedViews = [...new Set(routedViews)];
const moduleKeys = [...moduleDefinitionsSource.matchAll(/^\s{4}key: '([a-z0-9-]+)',\s*$/gm)].map(
  (match) => match[1]
);

if (!uniqueRoutedViews.length) issues.push(`${routesPath}: 没有发现 V2 路由业务页面`);
if (uniqueRoutedViews.length !== moduleKeys.length) {
  issues.push(
    `${routesPath}: 路由页面数 ${uniqueRoutedViews.length} 与模块数 ${moduleKeys.length} 不一致`
  );
}

for (const key of moduleKeys) {
  const start = moduleDefinitionsSource.indexOf(`    key: '${key}',`);
  const nextStarts = moduleKeys
    .map((candidate) => moduleDefinitionsSource.indexOf(`    key: '${candidate}',`, start + 1))
    .filter((index) => index > start);
  const end = nextStarts.length ? Math.min(...nextStarts) : moduleDefinitionsSource.length;
  const block = moduleDefinitionsSource.slice(start, end);
  const tier = block.match(/loadingTier: '([^']+)'/)?.[1];
  if (!tier || !allowedTiers.has(tier)) {
    issues.push(`${modulesPath}: 模块 ${key} 缺少有效 loadingTier`);
  }
}

const registeredModuleKeys = new Set();
for (const view of uniqueRoutedViews) {
  const projectPath = `apps/admin/src/v2/views/${view}`;
  const source = read(projectPath);
  const viewIssues = validateViewSource(source);
  for (const issue of viewIssues) issues.push(`${projectPath}: ${issue}`);

  const moduleKey = source.match(/moduleKey:\s*'([a-z0-9-]+)'/)?.[1];
  if (!moduleKey || !moduleKeys.includes(moduleKey)) {
    issues.push(`${projectPath}: useV2ModuleRefresh 缺少有效 moduleKey`);
  } else if (registeredModuleKeys.has(moduleKey)) {
    issues.push(`${projectPath}: moduleKey ${moduleKey} 被重复注册`);
  } else {
    registeredModuleKeys.add(moduleKey);
  }
}

for (const key of moduleKeys) {
  if (!registeredModuleKeys.has(key)) {
    issues.push(`${modulesPath}: 模块 ${key} 没有使用统一刷新入口的路由页面`);
  }
}

for (const [pattern, message] of [
  [/const REFRESH_FEEDBACK_DELAY_MS = 120;/, '刷新反馈延迟必须固定为 120ms'],
  [/:aria-busy="isBusy"/, '异步区域缺少 aria-busy'],
  [/!resolved && !error/, '异步区域缺少首次加载状态'],
  [/!resolved && error/, '异步区域缺少首次失败状态'],
  [/v-if="error".+refresh-error/s, '异步区域缺少保留内容后的刷新错误提示'],
  [/v-if="showRefreshOverlay"/, '异步区域缺少延迟刷新层'],
  [/prefers-reduced-motion/, '异步区域缺少减少动态效果支持']
]) {
  if (!pattern.test(asyncRegionSource)) issues.push(`${asyncRegionPath}: ${message}`);
}

if (issues.length) {
  console.error('V2 loading standard check failed:');
  for (const issue of issues) console.error(`- ${issue}`);
  process.exitCode = 1;
} else {
  console.log(
    JSON.stringify({
      ok: true,
      routedViews: uniqueRoutedViews.length,
      moduleKeys: moduleKeys.length,
      loadingTiers: [...allowedTiers],
      refreshFeedbackDelayMs: 120,
      exceptions: 0
    })
  );
}

function validateViewSource(source) {
  const viewIssues = [];
  const required = [
    ['V2AsyncRegion', '没有使用 V2AsyncRegion'],
    ['useV2ModuleRefresh', '没有使用 useV2ModuleRefresh']
  ];
  for (const [snippet, message] of required) {
    if (!source.includes(snippet)) viewIssues.push(message);
  }
  const forbidden = [
    [/\bv-loading\s*=/, '禁止使用 v-loading'],
    [/<el-skeleton\b/, '禁止直接使用 el-skeleton'],
    [/\bElLoading\b/, '禁止使用 ElLoading'],
    [/\buseV2ActivationRefresh\b/, '禁止绕过模块级刷新入口'],
    [/<V2PageState\b[^>]*\bstate=["']loading["']/, '禁止直接拼装 loading 页面状态'],
    [/\bonActivated\s*\(\s*(?:load|async\s*\(\)\s*=>\s*load)/, '禁止激活页面时直接无条件加载'],
    [/\bv2-[^"']*(?:loading-overlay|switch-loading|page-loading)/, '禁止页面专用加载遮罩']
  ];
  for (const [pattern, message] of forbidden) {
    if (pattern.test(source)) viewIssues.push(message);
  }
  return viewIssues;
}

function runSelfTests() {
  const valid = "<V2AsyncRegion /><script>useV2ModuleRefresh({ moduleKey: 'orders' })</script>";
  assert.deepEqual(validateViewSource(valid), []);
  for (const snippet of [
    'v-loading="loading"',
    '<el-skeleton />',
    'ElLoading.service()',
    'useV2ActivationRefresh({})',
    '<V2PageState state="loading" />',
    'onActivated(loadData)',
    'class="v2-page-loading-overlay"'
  ]) {
    assert.ok(validateViewSource(`${valid}${snippet}`).length > 0);
  }
}

function read(projectPath) {
  return readFileSync(path.join(rootDir, projectPath), 'utf8');
}
