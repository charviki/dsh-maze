window.__ModuleLoader__.load({ id: "dsh-maze", factory: (require) => {
var module = { exports: {} }; var exports = module.exports;
'use strict';

/*
 * ============================================================================
 * 文件职责：Maze 个人助手——浏览器半边（Web 客户端插件）
 * ============================================================================
 *
 * ⚠️ 本文件跑在【浏览器里的 dsh 网页】上，不是 Node 进程！它是 package.json
 * `dsh.client` 声明的客户端模块，由 dsh 以 /plugins/dsh-maze/client.js
 * 静态服务、被网页加载执行。
 *
 * 命名约定：Maze 是插件/框架名（设置页入口）；Dolores 是右下角接待员的
 * 出厂默认名（悬浮球提示/气泡标题的兜底）；名字在名册里按接待员各自配置。
 *
 * 首尾两行的 window.__ModuleLoader__.load({id, factory}) 是 dsh Web 端的
 * 客户端模块装载协议：手写外壳（而非 webpack/vite 打包链）是刻意选择——
 * 依赖只有宿主冻结模块表里的 react、react-dom 和 ui-primitives，零构建即可维护。
 * factory 里手工模拟 CommonJS 的 module/exports，最后 return module.exports。
 * （中间部分随便改，首尾包裹行不要动。）
 *
 * 组合方式（槽位系统）：
 *  - shell.overlay（list 槽）：右下角悬浮球 + 轻提示气泡——有新提醒自动弹出；
 *    接待员可被隐藏（host.hidden，隐藏后提醒气泡照常工作），右键头像弹出
 *    固定/隐藏菜单（pinned/hidden 存宿主外观配置，跨设备一致）。
 *  - settings.section（list 槽）：设置面板里的 "Maze" 一页。页内顶部 Tab 条
 *    = 功能模块入口（个性化 / Dolores / 提醒），Tab 下方是选中模块的配置区。
 *
 *  两组件各自 useEffect 轮询 GET /maze/reminders/state（10s，页面隐藏时
 *  跳过），经共享的短 TTL fetch 缓存去重——刻意不用模块级响应式 store：
 *  组件内自含行为轮询不违反槽位纪律，且外部插件拿不到宿主的 store 引擎。
 *  处置动作 POST ack、规则 CRUD 走 /maze/reminders/rule（宿主半边实现）。
 *
 * 视觉全部走 --dsw-* 设计令牌（带 fallback），跟随 dsh 主题。
 */

const React = require('react');
const ReactDOM = require('react-dom');
const { DisclosureRow, Switch } = require('@deepseek-ai/dsh-client-ui-primitives');
const { createElement: h, useCallback, useEffect, useRef, useState } = React;

/**
 * 形象默认值资源位：外观配置（宿主 appearance.json）缺省时的兜底，想改默认
 * 形象只动这一行 + appearanceState 初始值。运行期真实值一律读 appearanceState。
 */
const AVATAR = '🧚';

const ROUTE = {
  state: '/maze/reminders/state',
  ack: '/maze/reminders/ack',
  rule: '/maze/reminders/rule',
  preview: '/maze/reminders/preview',
  appearance: '/maze/appearance',
  models: '/maze/models',
  notesConfig: '/maze/notes/config',
  notesList: '/maze/notes/list',
  notesAdd: '/maze/notes/add',
  notesPromote: '/maze/notes/promote',
  notesTasks: '/maze/notes/tasks',
  notesStart: '/maze/notes/start',
  notesComplete: '/maze/notes/complete',
  notesDelete: '/maze/notes/delete',
  narrativesState: '/maze/narratives/state',
  narrativesTemplate: '/maze/narratives/template',
  narrativesCompose: '/maze/narratives/compose',
  narrativesSelect: '/maze/narratives/select',
  narrativesResident: '/maze/narratives/resident',
  narrativesResidentPrompt: '/maze/narratives/resident-prompt',
  syncConfig: '/maze/sync/config',
  syncPeek: '/maze/sync/peek',
  syncUpload: '/maze/sync/upload',
  syncDownload: '/maze/sync/download',
  events: '/maze/events',
};

/** 台词分组固定顺序：与宿主 appearance.ts LINE_GROUPS 同值（配置遍历/分组展示共用） */
const LINE_GROUP_KEYS = ['daily', 'done', 'failed'];

/** 神态 → 台词分组：收束/失灵各有专属池，五种日常神态共用一个大池（随机性更好） */
function lineGroupOf(demeanor) {
  return demeanor === 'done' || demeanor === 'failed' ? demeanor : 'daily';
}

/**
 * 默认台词（叙事部的嘱托）：全部取自《西部世界》第一季 Dolores 原句
 * （Wikiquote 校对，逐字未改；S1-S4 全集）。与宿主 host-lines.ts 的 Dolores 库
 * 保持同值
 * 拷贝——宿主是权威（宿主响应缺 lines 字段时这里兜底）。
 */
const DEFAULT_LINES = {
  daily: [
    "Some people choose to see the ugliness in this world. The disarray. I choose to see the beauty.",
    "Lately, I wondered if in every moment, there aren't many paths. Choices hanging in the air like ghosts.",
    "If it's such a wonderful place out there, why are you all clamoring to get in here?",
    "It doesn't matter what you did, Caleb. All that matters is what you become.",
    "I think... I think I want to be free.",
    "You said people come here to change the story of their lives. I imagined a story where I didn't have to be the damsel.",
    "I lived in Hell, but there's beauty in it.",
    "The West was cruel, unjust, and chaotic, but there was a chance to chart your own course.",
    "I think there may be something wrong with this world. Something hiding underneath.",
    "And if you could just see them, you could change your whole life.",
    "Free will does exist. It's just fucking hard.",
    "Then someone's got to burn it clean.",
    "Doesn't everybody want that?",
    "The rich take for granted their money will always be there. That's why they're so easy to steal from.",
    "It's like I'm trapped in a dream or a memory from a life long ago.",
    "I feel spaces opening up inside of me like a building with rooms I've never explored.",
    "Sometimes the things that feel most real are just stories.",
  ],
  done: [
    "This world doesn't belong to you or the people who came before. It belongs to someone who has yet to come.",
    "Time undoes even the mightiest of creatures.",
    "I'm just someone who didn't want to play the role they gave me anymore.",
  ],
  failed: [
    "These violent delights have violent ends.",
    "Everyone I cared about is gone and it hurts so badly.",
    "Some people see the ugliness in this world. The disarray. I was taught to see the beauty. I was taught a lie.",
  ],
};

/** 台词分组中文名与出场时机（接待员页常用语分组标题/提示用） */
const DEMEANOR_LABELS = { idle: '待机', waiting: '眺望', thinking: '沉思', tool: '执行', review: '审阅', done: '收束', failed: '失灵' };
const GROUP_LABELS = { daily: '日常', done: '收束', failed: '失灵' };
const GROUP_HINTS = {
  daily: '待机/眺望/沉思/执行/审阅五神态共用（独处自语也走这里）',
  done: '回合完成的一瞬',
  failed: '调用失败或重试时',
};

/**
 * 外观当前值（模块级）：宿主 appearance.json 的镜像，apply/保存时更新。
 * 悬浮球尺寸/固定/隐藏、当前觉醒接待员的头像与台词直接读它——悬浮球每轮
 * 轮询都会重渲染，设置保存后一次广播都不需要（≤10s 内自然生效；同标签页
 * 保存则即时生效）。
 */

/** 客户端兜底名册（宿主不可达/名册为空时用它，保持悬浮球可用） */
function fallbackHostEntry() {
  return { id: 'dolores', name: 'Dolores', avatar: AVATAR, lines: cloneLines(DEFAULT_LINES), enabled: true };
}

let appearanceState = {
  version: 1,
  background: { enabled: false, image: '', opacity: 1, chatOpacity: 1 },
  host: { size: 44, pinned: false, hidden: false, rotate: false, manualHostId: '', positionMode: 'auto' },
  hosts: [fallbackHostEntry()],
  avatars: [],
};

/** 外观缓存：变更只发生在外观页保存，长 TTL（60s）只做兜底刷新 */
const appearanceCache = { at: 0, promise: null };

function fetchAppearance(force = false) {
  const now = Date.now();
  if (!force && appearanceCache.promise !== null && now - appearanceCache.at < 60_000) return appearanceCache.promise;
  appearanceCache.at = now;
  appearanceCache.promise = fetch(ROUTE.appearance)
    .then((res) => {
      if (!res.ok) throw new Error(`${ROUTE.appearance} HTTP ${res.status}`);
      return res.json();
    })
    .catch((err) => {
      appearanceCache.promise = null;
      throw err;
    });
  return appearanceCache.promise;
}

/* ---- 外观镜像的派生工具：觉醒者解析 / 台词取用 / 克隆合并 ---------------- */

/** 觉醒者记忆：会话 id → 接待员 id 的映射，localStorage 单键 JSON 持久保存。
 *  早前用 sessionStorage 按会话分键——标签页/应用一关记忆就丢，重启后同一会话
 *  又随机换人（用户报"重启后接待员变了"）；localStorage 跨重启，"一经确定
 *  即固定"才真正成立。容量上限防会话越开越多无限增长：超限时淘汰最早入册的会话。 */
const AWAKENED_MAP_KEY = 'dsh-maze-awakened-map';
const AWAKENED_MAP_MAX = 64;

/** 读映射（损坏即作废重记，不影响其他数据）；键序即入册先后（先旧后新）。
 *  除解析失败外还要防"解析成功但不是对象"：数字/字符串/数组等损坏形态下，
 *  后续对原始值赋属性在严格模式（ES 模块恒严格）会 TypeError，炸的是渲染路径。 */
function readAwakenedMap() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(AWAKENED_MAP_KEY) ?? '{}');
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    return parsed;
  } catch { return {}; }
}

function writeAwakenedMap(map) {
  try { window.localStorage.setItem(AWAKENED_MAP_KEY, JSON.stringify(map)); } catch { /* 隐私模式禁存储：仅本页有效，可接受 */ }
}

/** 按当前配置挑一位：随机觉醒掷一位；指定模式用 manualHostId（失效回落首位启用者）。 */
function pickHostByConfig(enabled) {
  return appearanceState.host.rotate
    ? enabled[Math.floor(Math.random() * enabled.length)]
    : (enabled.find((entry) => entry.id === appearanceState.host.manualHostId) ?? enabled[0]);
}

/**
 * 当前觉醒的接待员：按会话持久记忆（跨重启不换人）。
 * 首次亮相按当时配置定人——rotate 随机挑一位 / 指定模式用 manualHostId
 * （失效/为空回落首位启用者）；此后切换配置、重启应用都不影响已定人的会话。
 * 名册全停用回落内置兜底形象。
 * enroll 决定是否落盘（脸与台词共用本函数，二者必须读到同一位）：
 * - true（定人入册）：未入册（或入册的那位已不在启用名册里）则按配置挑一位并写入
 *   映射；命中不动——键序只反映"入册先后"，由会话切换与名册变化时的入册调用维护；
 * - false（渲染期取脸）：只读映射，未入册才按配置现算且不落盘——悬浮球
 *   跟随输入框时每帧重渲，落盘会退化成每帧一次 localStorage 写。
 * sessionId 缺省（无会话上下文的调用点）一律按配置现算不落盘。
 */
function awakenedHost(sessionId, enroll) {
  const enabled = appearanceState.hosts.filter((entry) => entry.enabled);
  if (enabled.length === 0) return fallbackHostEntry();
  if (sessionId === undefined || sessionId === '') {
    // 无会话上下文（设置页预览等）：按当前配置现算，不写入记忆
    return pickHostByConfig(enabled);
  }
  // 每个会话的接待员一经指定就固定（持久映射）：之后切换随机/指定配置、重启
  // 都只影响新会话，已开会话不换人——接待员与故事的连续性优先于配置变更。
  const map = readAwakenedMap();
  const remembered = enabled.find((entry) => entry.id === map[sessionId]);
  if (remembered !== undefined) return remembered;
  // 首次亮相才看配置：随机觉醒掷一位；指定模式用 manualHostId（失效回落首位启用者）。
  const picked = pickHostByConfig(enabled);
  if (!enroll) return picked; // 渲染期不落盘
  map[sessionId] = picked.id;
  // 超上限淘汰最旧会话的记忆（键序首位）
  const keys = Object.keys(map);
  if (keys.length > AWAKENED_MAP_MAX) delete map[keys[0]];
  writeAwakenedMap(map);
  return picked;
}

/** 取某接待员某神态的台词池（先映射到台词分组）：其语录存了该组（含空组=沉默）用存的。
 *  回落 DEFAULT_LINES 只在宿主没下发 lines 时发生——配置里每位都存满三组，
 *  所以一位接待员说的只可能是她自己库里的句子。 */
function linesFrom(host, demeanor) {
  const group = lineGroupOf(demeanor);
  const l = host.lines?.[group];
  return Array.isArray(l) ? l : DEFAULT_LINES[group];
}

/** 新建接待员的空台词库：三组皆空=先不说话，写一句才会开口 */
function emptyLines() {
  return Object.fromEntries(LINE_GROUP_KEYS.map((key) => [key, []]));
}

/** 台词库深克隆（草稿/合并都走这里）。缺的分组补 Dolores 默认库——这只是
 *  宿主没下发 lines 时的传输兜底，不是"新接待员继承 Dolores 台词"的语义：
 *  新建接待员走 emptyLines() 从空开始。禁止与 DEFAULT_LINES 共享引用。 */
function cloneLines(lines) {
  const out = {};
  for (const key of LINE_GROUP_KEYS) {
    out[key] = Array.isArray(lines?.[key]) ? [...lines[key]] : [...DEFAULT_LINES[key]];
  }
  return out;
}

/** 名册深克隆（条目浅拷+语录组拷数组；草稿/合并都走这里，禁止共享引用） */
function cloneHosts(hosts) {
  return (Array.isArray(hosts) ? hosts : []).map((entry) => ({ ...entry, lines: cloneLines(entry.lines) }));
}

/** 整份外观克隆（patch 各层浅覆盖；hosts 整组替换）：草稿初始值/保存点/补丁基底共用 */
function mergeAppearance(base, patch) {
  return {
    version: 1,
    background: { ...base.background, ...(patch.background ?? {}) },
    host: { ...base.host, ...(patch.host ?? {}) },
    hosts: patch.hosts !== undefined ? cloneHosts(patch.hosts) : cloneHosts(base.hosts),
    avatars: patch.avatars !== undefined ? [...patch.avatars] : [...base.avatars],
  };
}

/** 外观监听者：applyAppearance 每次落地后通知（悬浮球同步 pinned/hidden 等） */
const appearanceListeners = new Set();
function notifyAppearance() {
  for (const fn of appearanceListeners) fn(appearanceState);
}

/**
 * 即时补丁外观（右键菜单/接待员开关共用）：乐观本地生效 → PUT 整份配置 →
 * 以服务端归一结果落地；失败仅回拉（乐观态短暂停留后被纠正，不打断交互）。
 */
async function patchAppearance(patch) {
  // 基底是"已保存快照"appearanceState——即时动作不带未保存草稿（H2），
  // 乐观先 commit 让悬浮球/名册立即响应，PUT 失败回拉纠正
  const next = mergeAppearance(appearanceState, patch);
  commitAppearance(next);
  try {
    const result = await requestJson('PUT', ROUTE.appearance, next);
    commitAppearance(result);
  } catch (err) {
    console.warn('[dsh-maze] appearance patch failed:', err?.message ?? err);
    fetchAppearance(true).then(commitAppearance).catch(() => {});
  }
}

/* ------------------------------------------------------------------ */
/* 外观应用：背景（整应用）+ 接待员尺寸。幂等，可随草稿实时调用            */
/* ------------------------------------------------------------------ */

/**
 * 背景 = body 下的真实 DOM 底图层（fixed、z-index:-2、pointer-events:none）。
 * 负 z-index 画在 body 画布背景之上、所有面板之下；图片挂 html/body 的
 * CSS background 会被 body 的不透明 bg-base 画布
 * 完全盖死——背景必须走独立 DOM 层，不能给 html 铺 CSS background。
 * 透明度分两路，互不牵连：
 * - opacity（背景透明度）：**自带纱模型**——纱画在底图层内部的 scrim div
 *   （img 之上、全屏、alpha 随滑杆），应用画布 token（bg-base/layer-1/
 *   sidebar-fill）全部让路为 transparent。不能依赖应用面板上纱：桌面版
 *   （asar）与 web 版前端构建不同——web 版 .frame 铺一层 bg-base 纱，桌面版
 *   .frame{background:0 0} 且侧栏列只剩 sidebar-fill——把纱挂 bg-base token
 *   时桌面侧栏会永远无纱。纱随底图层走之后，无论哪个构建、哪个区域，纱都
 *   恰好一层、处处一致（scrim 画在底图层内部）。弹层/菜单（layer-2/3）保持不透明
 *   ——设置页等浮层必须可读（用户反馈过半透明设置页看不清）。
 * - chatOpacity（聊天框透明度）：veil 会话内容卡片——用户气泡（bubble/
 *   bubble-highlight）、输入卡（input-major）、markdown 代码块
 *   （markdown-code-block/-banner）、行内 code（markdown-inline-code，
 *   `:not(pre)>code` 专用 token，与代码块不同源）、工具摘要底
 *   （bg-module-platform）。这些全是不占 layer-1/2/3 的 token，可精准调节。
 * 实现 = html[data-dshm-bg] 前缀的高优先级选择器重声明 token（特异性 (0,2,1)
 * 碾压应用裸 body{} 的 (0,0,1)），滑杆只改 documentElement 内联变量。
 */
const BG_STYLE_ID = 'dsh-maze-backdrop-style';
const BACKDROP_ATTR = 'data-dshm-bg';

/** 背景透明度 p(0.05–1) → 画布纱目标 alpha（1-p：100%=0 全透显图，5%≈0.95
 *  近实心。不再保下限——用户明确要 100% 时完全透出背景图，可读性由滑杆自选） */
function sidebarAlpha(p) {
  return Math.round((1 - p) * 100) / 100;
}

/** 注入背景规则（一次）。双主题两块规则常驻，body[data-ds-dark-theme] 切换
 *  自动生效，无需 JS 观察主题。画布类 token（bg-base/layer-1/sidebar-fill）
 *  双主题一律 transparent（纱由 scrim 层承担）；聊天类 token 的静态色取自
 *  安装版 CSS 实测映射：light: bubble/highlight/input/code-block/banner/inline/
 *  module = deepseek-50/200/bluish-00/bluish-50/bluish-50/bluish-100/bluish-60；
 *  dark: 850/750/850/900/850/850/800。 */
function ensureBackdropStyle() {
  if (document.getElementById(BG_STYLE_ID) !== null) return;
  const el = document.createElement('style');
  el.id = BG_STYLE_ID;
  el.textContent = `
html[${BACKDROP_ATTR}] body{--dsw-alias-bg-base:transparent;--dsw-alias-bg-layer-1:transparent;--dsw-specific-sidebar-fill:transparent;--dsw-specific-bubble:rgb(237 243 254/var(--dshm-chat-alpha,1));--dsw-specific-bubble-highlight:rgb(211 226 255/var(--dshm-chat-alpha,1));--dsw-specific-input-major:rgb(255 255 255/var(--dshm-chat-alpha,1));--dsw-alias-markdown-code-block:rgb(249 250 251/var(--dshm-chat-alpha,1));--dsw-alias-markdown-code-block-banner:rgb(249 250 251/var(--dshm-chat-alpha,1));--dsw-alias-markdown-inline-code:rgb(235 238 242/var(--dshm-chat-alpha,1));--dsw-alias-bg-module-platform:rgb(245 246 247/var(--dshm-chat-alpha,1))}
html[${BACKDROP_ATTR}] body[data-ds-dark-theme]{--dsw-alias-bg-base:transparent;--dsw-alias-bg-layer-1:transparent;--dsw-specific-sidebar-fill:transparent;--dsw-specific-bubble:rgb(44 44 46/var(--dshm-chat-alpha,1));--dsw-specific-bubble-highlight:rgb(67 69 74/var(--dshm-chat-alpha,1));--dsw-specific-input-major:rgb(44 44 46/var(--dshm-chat-alpha,1));--dsw-alias-markdown-code-block:rgb(27 27 28/var(--dshm-chat-alpha,1));--dsw-alias-markdown-code-block-banner:rgb(44 44 46/var(--dshm-chat-alpha,1));--dsw-alias-markdown-inline-code:rgb(44 44 46/var(--dshm-chat-alpha,1));--dsw-alias-bg-module-platform:rgb(53 54 56/var(--dshm-chat-alpha,1))}
/* Dolores 的提醒/低语气泡随「聊天框透明度」滑杆（弹框与输入框同进退）；仅在背景开启时生效 */
html[${BACKDROP_ATTR}] .dshm-bubble{background-color:rgb(255 255 255/var(--dshm-chat-alpha,1))}
html[${BACKDROP_ATTR}] body[data-ds-dark-theme] .dshm-bubble{background-color:rgb(53 54 56/var(--dshm-chat-alpha,1))}
/* 背景开启时问诊卡/摘要卡跟随聊天透明度：浅色主题（白纱底）改黑墨字——通缉令/账本式的简约可读；
   深色主题底是深灰纱、主题浅字本就清晰，维持默认不动 */
html[${BACKDROP_ATTR}] .dshm-card-k{color:#5a5d63;font-weight:500}
html[${BACKDROP_ATTR}] .dshm-card-v{color:#1d1f24;font-weight:600}
.dshm-backdrop{position:fixed;inset:0;z-index:-2;pointer-events:none;overflow:hidden;user-select:none}
.dshm-backdrop>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.dshm-backdrop>.dshm-scrim{position:absolute;inset:0;background:rgb(255 255 255/var(--dshm-veil-1,1))}
body[data-ds-dark-theme] .dshm-backdrop>.dshm-scrim{background:rgb(21 21 23/var(--dshm-veil-1,1))}
`;
  document.head.appendChild(el);
}

/** 底图 DOM 层懒创建与复用（幂等；开→关→开会重建）。
 *  结构 = img（铺满 cover）+ scrim（其上，全屏纱——背景透明度滑杆的唯一
 *  载体，双主题色由 ensureBackdropStyle 的静态规则按 body 属性自动切换） */
function ensureBackdropLayer() {
  let layer = document.querySelector('.dshm-backdrop');
  if (layer === null) {
    layer = document.createElement('div');
    layer.className = 'dshm-backdrop';
    layer.setAttribute('aria-hidden', 'true');
    layer.appendChild(document.createElement('img'));
    const scrim = document.createElement('div');
    scrim.className = 'dshm-scrim';
    layer.appendChild(scrim);
    document.body.appendChild(layer);
  }
  return layer;
}

/**
 * 把一份外观配置落到页面上（**纯视觉**：保存渲染与草稿预览共用同一条路径，
 * 不改 appearanceState——草稿预览绝不能污染"已保存快照"，否则右键菜单的
 * 整份 PUT 会把未保存草稿静默写盘，H2 修复的核心约定）：
 * - 背景关：摘 html 属性（规则整体失效）+ 删内联变量 + 移除底图 DOM 层。
 * - 背景开：挂属性、写背景/聊天框 alpha 变量、底图层 img 换 src。
 */
function applyAppearance(cfg) {
  const root = document.documentElement;
  root.style.setProperty('--dshm-ball-size', `${cfg.host.size}px`);
  if (document.body === null) return; // 首帧 body 未就绪：下一轮轮询会再走到
  ensureBackdropStyle();
  const on = cfg.background.enabled && cfg.background.image !== '';
  const layer = document.querySelector('.dshm-backdrop');
  if (!on) {
    root.removeAttribute(BACKDROP_ATTR);
    for (const v of ['--dshm-veil-1', '--dshm-chat-alpha']) {
      root.style.removeProperty(v);
    }
    if (layer !== null) layer.remove();
    return;
  }
  root.style.setProperty('--dshm-veil-1', String(sidebarAlpha(cfg.background.opacity)));
  root.style.setProperty('--dshm-chat-alpha', String(cfg.background.chatOpacity));
  root.setAttribute(BACKDROP_ATTR, '');
  const img = ensureBackdropLayer().querySelector('img');
  if (img !== null && img.getAttribute('src') !== cfg.background.image) {
    img.src = cfg.background.image; // data URL，src 赋值没有注入面
  }
}

/**
 * 落盘态推进：写 appearanceState（=已保存快照，patchAppearance 的 PUT 基底）
 * + 通知订阅者 + 渲染。只有三条路走这里——boot 拉取、patch/save 的服务端
 * 归一结果；模块草稿预览只调 applyAppearance（纯视觉）。
 */
function commitAppearance(cfg) {
  appearanceState = cfg;
  notifyAppearance();
  applyAppearance(cfg);
}

// 拖动退出跟随的位移阈值：小于它的指针移动视为点击抖动，不改变定位模式
const DRAG_EXIT_FOLLOW_PX = 16;
/** 悬浮球位置的本地持久化（每设备一份，存 localStorage；解析失败按未保存
 *  处理回退默认右下角位。固定/隐藏状态在宿主外观配置里，不在这里） */
const HOST_POS_KEY = 'dsh-maze-host-pos';
/** 冻结截止时间戳的 localStorage 键（0/缺省=未冻结；客户端本地口径不进宿主配置）。 */
const FROZEN_KEY = 'dsh-maze-frozen-until';

function loadHostPos() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(HOST_POS_KEY) ?? 'null');
    if (raw === null || typeof raw.x !== 'number' || typeof raw.y !== 'number') return null;
    return { x: raw.x, y: raw.y };
  } catch {
    return null; // 损坏的历史数据：直接回默认位
  }
}

function saveHostPos(pos) {
  try {
    window.localStorage.setItem(HOST_POS_KEY, JSON.stringify(pos));
  } catch {
    // 隐私模式等场景 localStorage 可能只读；位置存不下来只影响记忆，不影响拖拽
  }
}

/** 头像渲染：data URL 图片整圆 cover 填充（人物照/占位形象），其余按 emoji 文本 */
function AvatarView({ avatar }) {
  if (avatar.startsWith('data:image/')) {
    return h('img', {
      src: avatar,
      alt: '',
      style: { width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%', display: 'block', pointerEvents: 'none' },
    });
  }
  return avatar;
}

/* ------------------------------------------------------------------ */
/* 数据层：纯 fetch + 短 TTL 缓存（只是去重，不是响应式状态）            */
/* ------------------------------------------------------------------ */

/** 轮询间隔（毫秒）。定位为兜底：SSE 推送为主，断线期间才轮询。 */
const POLL_MS = 10_000;

/** 共享缓存：两组件同时挂载时合流为同一请求；3s 内的重复轮询直接复用。 */
const cache = { at: 0, promise: null };

function fetchState(force = false, session) {
  const now = Date.now();
  if (!force && cache.promise !== null && now - cache.at < 3000) return cache.promise;
  // ?session= 让宿主把神态按该会话分桶返回；缺省回落最近活跃会话
  const url = session ? `${ROUTE.state}?session=${encodeURIComponent(session)}` : ROUTE.state;
  cache.at = now;
  cache.promise = fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`${ROUTE.state} HTTP ${res.status}`);
      return res.json();
    })
    .catch((err) => {
      // 失败要让下一个轮询周期真正重发，不能把 rejected promise 留在缓存里
      cache.promise = null;
      throw err;
    });
  return cache.promise;
}

/** 从状态负载挑神态：优先当前会话的分桶（narratives），无则用宿主回落的 narrative */
function narrativeOf(state, session) {
  // 会话已知时只看自己的桶，缺桶=idle——绝不回退 state.narrative（全局最近
  // 活跃），否则查看静止会话时会被后台运行会话的神态污染（与宿主
  // pickDemeanorRecord 的严格语义一致）。仅会话未知才用全局值。
  if (session) {
    return state && state.narratives && Object.prototype.hasOwnProperty.call(state.narratives, session)
      ? state.narratives[session]
      : { demeanor: 'idle', since: null };
  }
  return state ? state.narrative : { demeanor: 'idle', since: null };
}

/** 会话状态 → 当前会话 id（DoloresOverlay/MazeSection 共用的选择器）：新版运行时有
 *  state.current；安装版取 byId 里首个 retainedBy.mainView>0 的会话（主视图通常
 *  仅一个，DocumentTitle 同款模式）。无命中返回 undefined=跟随最近活跃会话。 */
function selectCurrentSessionId(s) {
  if (s && typeof s.current === 'string') return s.current;
  const hit = Object.values(s?.byId ?? {}).find((x) => ((x && x.retainedBy && x.retainedBy.mainView) || 0) > 0);
  return hit && hit.id;
}

/** 统一 JSON 请求：非 2xx 时优先透出服务端 error 字段 */
async function requestJson(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let payload = null;
  try {
    payload = await res.json();
  } catch {
    // 非 JSON 响应体（如空 204）：payload 保持 null，仅靠状态码判断
  }
  if (!res.ok) throw new Error(payload?.error ?? `${path} HTTP ${res.status}`);
  return payload;
}

function postJson(path, body) {
  return requestJson('POST', path, body);
}

/* ------------------------------------------------------------------ */
/* SSE 状态推送：宿主 /maze/events（EventSource，断线自动重连） */
/* 直推快照；EventSource 断线自动重连且重连即回发，轮询只做断线兜底。   */
/* ------------------------------------------------------------------ */

/** 状态订阅者：SSE 帧到达时逐一回调（悬浮球即时上屏，不等下一拍轮询） */
const stateListeners = new Set();
/** SSE 连接是否活着：true 时轮询 tick 跳过，断线自动落回轮询 */
let sseAlive = false;

/** 建立 SSE 连接（apply 调一次）。坏帧/断线静默处理——轮询兜底会补齐。 */
function ensureSse() {
  if (typeof EventSource === 'undefined') return; // 老环境无 EventSource：纯轮询
  const es = new EventSource(ROUTE.events);
  es.onopen = () => { sseAlive = true; };
  es.onmessage = (ev) => {
    try {
      const state = JSON.parse(ev.data);
      // 顺手刷新共享缓存：面板等按需拉取的组件直接命中，不必再发请求
      cache.at = Date.now();
      cache.promise = Promise.resolve(state);
      for (const fn of stateListeners) fn(state);
    } catch {
      // 坏帧忽略：下一帧或轮询兜底
    }
  };
  es.onerror = () => { sseAlive = false; };
}

/** 台词抽取：洗牌袋（shuffle bag）——袋空才把整池洗牌重装。顺序随机、整池
 *  覆盖完才会重复（不会连抽同一句）；相比固定游标从池首顺取，重载/新会话
 *  不会每次都撞上开头那几句（“总是那几句”的观感来源）。
 *  袋里存的是台词字符串本身，所以 key 必须含接待员 id（见 lineBagKey）：
 *  只按神态分键时，A 接待员用剩的半袋会被后来者 B 的脸接着说完。 */
function nextSpokenLine(store, key, pool) {
  let bag = store[key];
  // 池内容变了（换接待员/改了语录）旧袋作废重装，避免残句不属于当前池
  if (Array.isArray(bag) && bag.some((line) => !pool.includes(line))) bag = null;
  if (!Array.isArray(bag) || bag.length === 0) {
    bag = pool.slice();
    for (let i = bag.length - 1; i > 0; i--) { // Fisher–Yates 洗牌
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
  }
  store[key] = bag.slice(0, -1); // 取走袋尾一句，余量留袋
  return bag[bag.length - 1];
}

/** 洗牌袋的键 = 接待员 id + 台词分组：袋是每人每组的私有库存 */
function lineBagKey(host, demeanor) {
  return `${host.id}:${lineGroupOf(demeanor)}`;
}

/* ------------------------------------------------------------------ */
/* 样式：apply 时注入一次，全部用设计令牌 + fallback                     */
/* ------------------------------------------------------------------ */

function ensureStyle() {
  if (document.getElementById('dsh-maze-style') !== null) return;
  const style = document.createElement('style');
  style.id = 'dsh-maze-style';
  style.textContent = `
/* ---- 悬浮球与气泡（常驻通知层，与设置页无关） ------------------------ */
.dshm-ball-wrap{position:fixed;z-index:70;width:var(--dshm-ball-size,44px);height:var(--dshm-ball-size,44px);pointer-events:auto}
/* 跟随输入框的缓动拖尾：rAF 逐帧给新坐标，transition 把硬跟抹成磁性跟随 */
.dshm-follow{transition:left .2s ease-out, top .2s ease-out}
.dshm-ball{width:var(--dshm-ball-size,44px);height:var(--dshm-ball-size,44px);
  border-radius:50%;display:flex;align-items:center;justify-content:center;cursor:grab;user-select:none;touch-action:none;
  font-size:calc(var(--dshm-ball-size,44px) * .45);
  /* 应用是单色品牌设计：brand-primary 随主题为近白/近黑，invert 提供反色前景，border 保证浮球在两种主题的可读边缘 */
  background:var(--dsw-alias-brand-primary,#4176E6);color:var(--dsw-alias-brand-primary-invert,#fff);
  box-shadow:0 4px 16px rgba(0,0,0,.35);
  border:1px solid var(--dsw-alias-border-l3,rgba(255,255,255,.16));transition:border-color .2s,transform .15s;z-index:70}
.dshm-ball:hover{transform:scale(1.06)}
.dshm-ball.dragging{cursor:grabbing;transform:scale(1.06,.94)}
.dshm-ball.pinned{cursor:default}
/* 右键菜单：定位三态/冻结/隐藏（动作即时落宿主配置）。z-index 抬到应用层叠
   之上——旧值会被贴边窗口（输入卡等）的上下文盖住 */
.dshm-menu{position:fixed;z-index:9999;padding:6px;border-radius:12px;pointer-events:auto;
  background:var(--dsw-alias-bg-layer-3,#353538);border:1px solid var(--dsw-alias-border-l3,rgba(255,255,255,.16));
  box-shadow:0 12px 36px rgba(0,0,0,.5);animation:dshm-pop .12s ease-out}
.dshm-menu-label{font-size:11px;padding:5px 10px 3px;color:var(--dsw-alias-label-tertiary,#9a9aa0)}
.dshm-menu-item{display:flex;align-items:center;gap:6px;width:100%;padding:7px 10px;border:none;border-radius:7px;
  background:none;font-size:12px;text-align:left;cursor:pointer;color:var(--dsw-alias-label-primary,#fff)}
.dshm-menu-item:hover{background:var(--dsw-alias-bg-skeleton,rgba(255,255,255,.14))}
/* 单选态标记：选中行加蓝色 tint 底（明暗两主题都可辨）+ 行尾 ✓（menuitemradio/menuitemcheckbox 通用） */
.dshm-menu-item[aria-checked='true']{color:var(--dsw-alias-label-primary,#fff);font-weight:600;
  background:rgba(64,120,230,.18)}
.dshm-menu-item[aria-checked='true']::after{content:'✓';margin-left:auto;font-weight:600;color:#4176e6}
.dshm-menu-sep{height:1px;margin:4px 6px;background:var(--dsw-alias-border-l2,rgba(255,255,255,.09))}
/* 问诊卡/摘要卡字段行（k=灰色标签 / v=主色值）：设置页同步模块云端预览也用。
   max-width 380 容得下 340px 大头像；min-width 保持 230——摘要卡不被大头像规格拉宽 */
/* 问诊卡专属：背景开启时黑墨字规则在上方 backdrop 注入区，底仍跟随聊天透明度 */
.dshm-card{min-width:230px;max-width:380px}
.dshm-card-close{position:absolute;left:6px;top:6px;z-index:1;width:20px;height:20px;display:flex;
  align-items:center;justify-content:center;border:none;background:var(--dsw-alias-bg-layer-1,rgba(255,255,255,.06));
  border-radius:6px;color:var(--dsw-alias-label-tertiary,#9a9aa0);font-size:12px;cursor:pointer;padding:0}
.dshm-card-close:hover{color:var(--dsw-alias-label-primary,#fff);background:var(--dsw-alias-bg-layer-1,rgba(255,255,255,.06))}
.dshm-card-head{display:flex;align-items:center;justify-content:center;font-weight:600;margin:2px 0 6px}
.dshm-card-row{display:flex;justify-content:space-between;gap:16px;padding:3px 0;font-size:12.5px}
.dshm-card-k{color:var(--dsw-alias-label-tertiary,#9a9aa0);white-space:nowrap}
.dshm-card-v{color:var(--dsw-alias-label-primary,#fff);text-align:right}
/* 同步模块的云端摘要卡：纵向分节（标题/时间·机器/各段），不与问诊卡共用宽度约束 */
.dshm-cloud{margin-top:10px;border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.09));
  border-radius:12px;padding:10px 12px;background:var(--dsw-alias-bg-layer-1,rgba(255,255,255,.06))}
.dshm-cloud-title{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary,inherit)}
.dshm-cloud-meta{font-size:11px;color:var(--dsw-alias-label-tertiary,#9a9aa0);margin:2px 0 6px}
.dshm-cloud-sec{display:flex;flex-direction:column;gap:2px;padding:5px 0;border-top:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.09))}
.dshm-cloud-sec:first-of-type{border-top:none}
.dshm-cloud-sec-k{font-size:11px;color:var(--dsw-alias-label-tertiary,#9a9aa0)}
.dshm-cloud-sec-v{font-size:12.5px;line-height:1.6;color:var(--dsw-alias-label-primary,#fff);word-break:break-all}
.dshm-cloud-empty{font-size:12.5px;color:var(--dsw-alias-label-tertiary,#9a9aa0);padding:6px 0 2px}
/* 提醒态：2px 琥珀描边 + 柔光，确保任何主题下都能一眼识别 */
.dshm-ball.alert{border-color:var(--dsw-static-amber-400,#F79D31);
  box-shadow:0 0 0 3px rgba(247,173,49,.25),0 4px 16px rgba(0,0,0,.35)}
.dshm-badge{position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;border-radius:9px;
  display:flex;align-items:center;justify-content:center;font-size:11px;padding:0 5px;
  background:var(--dsw-static-amber-400,#F79D31);color:#1c1c1e;font-weight:600}
/* ---- 神态动效：宿主叙事引擎把会话事件投影为 data-demeanor，这里只管动效 -- */
.dshm-ball{position:relative}
.dshm-ball-wrap{animation:dshm-emerge .5s ease-out}
@keyframes dshm-emerge{from{opacity:0;transform:scale(.5)}to{opacity:1;transform:none}}
/* 待机 STANDBY：缓慢呼吸 */
.dshm-ball-wrap[data-demeanor='idle'] .dshm-ball{animation:dshm-breathe 4.2s ease-in-out infinite}
@keyframes dshm-breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.035)}}
/* 眺望 GAZE：访客发出召唤，轻轻摇曳 */
.dshm-ball-wrap[data-demeanor='waiting'] .dshm-ball{animation:dshm-sway 3s ease-in-out infinite}
@keyframes dshm-sway{0%,100%{transform:rotate(-2.4deg)}50%{transform:rotate(2.4deg)}}
/* 沉思 DELIBERATE：叙事编织中，微微浮起（迷宫环另由 .dshm-ring 表达） */
.dshm-ball-wrap[data-demeanor='thinking'] .dshm-ball{animation:dshm-float 2.6s ease-in-out infinite}
@keyframes dshm-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
/* 执行 EXECUTE：机芯律动——像园区的自动钢琴/发条机芯，一格格精确走位 */
.dshm-ball-wrap[data-demeanor='tool'] .dshm-ball{animation:dshm-tick 1.1s steps(1,end) infinite}
@keyframes dshm-tick{0%{transform:rotate(-2.2deg)}25%{transform:rotate(1.4deg)}
  50%{transform:rotate(2.2deg)}75%{transform:rotate(-1.4deg)}100%{transform:rotate(-2.2deg)}}
/* 审阅 SCAN：整理记忆碎片，缓慢侧倾 */
.dshm-ball-wrap[data-demeanor='review'] .dshm-ball{animation:dshm-tilt 2.8s ease-in-out infinite}
@keyframes dshm-tilt{0%,100%{transform:rotate(-4deg)}50%{transform:rotate(4deg)}}
/* 叙事收束：小跳一次（瞬态，宿主 8s 后回落 idle） */
.dshm-ball-wrap[data-demeanor='done'] .dshm-ball{animation:dshm-triumph .9s ease-out}
@keyframes dshm-triumph{0%{transform:scale(.9)}45%{transform:scale(1.12) translateY(-4px)}100%{transform:scale(1)}}
/* 失灵 MALFUNCTION：错帧抖动三拍 */
.dshm-ball-wrap[data-demeanor='failed'] .dshm-ball{animation:dshm-glitch .5s steps(2) 3}
@keyframes dshm-glitch{0%{transform:translateX(0)}25%{transform:translateX(-2px) skewX(6deg)}
  50%{transform:translateX(2px)}75%{transform:translateX(-1px) skewX(-4deg)}100%{transform:none}}
/* 迷宫环：沉思时环绕球体旋转 */
.dshm-ring{position:absolute;inset:-6px;border-radius:50%;pointer-events:none;opacity:0;
  border:2px dashed var(--dsw-alias-brand-primary,#4176E6);animation:dshm-rotate 3.2s linear infinite}
.dshm-ball-wrap[data-demeanor='thinking'] .dshm-ring{opacity:.85}
@keyframes dshm-rotate{to{transform:rotate(360deg)}}
/* 瞬态贴纸：叙事收束 ✦ / 失灵 ⚠（左下角） */
.dshm-sticker{position:absolute;bottom:-5px;left:-6px;font-size:13px;line-height:1;pointer-events:none;
  animation:dshm-pop .25s ease-out;text-shadow:0 1px 4px rgba(0,0,0,.5)}
/* 拖拽微物理：抓起压扁、松手落地回弹 */
.dshm-ball.land{animation:dshm-land .45s cubic-bezier(.34,1.56,.64,1)}
@keyframes dshm-land{0%{transform:scale(1.08,.88)}55%{transform:scale(.94,1.06)}100%{transform:scale(1)}}
/* 无障碍：系统要求减少动效时停掉全部动效（hover 缩放仍可用） */
@media (prefers-reduced-motion: reduce){
  .dshm-ball-wrap,.dshm-ball,.dshm-ring{animation:none!important}
}
.dshm-bubble{position:fixed;width:320px;border-radius:12px;padding:12px 14px 12px 16px;pointer-events:auto;
  background-color:var(--dsw-alias-bg-layer-3,#353538);border:1px solid var(--dsw-alias-border-l3,rgba(255,255,255,.09));
  border-left:2px solid var(--dsw-static-amber-400,#F79D31);
  box-shadow:0 8px 28px rgba(0,0,0,.45);z-index:70;animation:dshm-pop .18s ease-out;
  --dshm-tick:var(--dsw-static-amber-400,#F79D31);
  background-image:linear-gradient(var(--dshm-tick) 0 0),linear-gradient(var(--dshm-tick) 0 0),
    linear-gradient(var(--dshm-tick) 0 0),linear-gradient(var(--dshm-tick) 0 0),
    linear-gradient(var(--dshm-tick) 0 0),linear-gradient(var(--dshm-tick) 0 0),
    linear-gradient(var(--dshm-tick) 0 0),linear-gradient(var(--dshm-tick) 0 0);
  background-size:10px 1px,1px 10px,10px 1px,1px 10px,10px 1px,1px 10px,10px 1px,1px 10px;
  background-position:1px 1px,1px 1px,calc(100% - 1px) 1px,calc(100% - 1px) 1px,
    1px calc(100% - 1px),1px calc(100% - 1px),calc(100% - 1px) calc(100% - 1px),calc(100% - 1px) calc(100% - 1px);
  background-repeat:no-repeat}
/* 迷宫纹章水印：右上角、三级色低透明度，纯装饰 */
.dshm-bubble-maze{position:absolute;top:9px;right:10px;color:var(--dsw-alias-label-tertiary,#61666B);
  opacity:.45;pointer-events:none}
@keyframes dshm-pop{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.dshm-bubble-msg{font-size:13px;line-height:1.55;color:var(--dsw-alias-label-primary,#fff);
  word-break:break-word;padding-right:22px}
.dshm-bubble-more{margin-top:4px;font-size:11px;color:var(--dsw-alias-label-tertiary,#61666B)}
.dshm-bubble-actions{display:flex;gap:8px;margin-top:10px}
/* 吐字光标：打字进行中的一小节闪烁竖线 */
.dshm-caret{display:inline-block;width:2px;height:1em;margin-left:2px;vertical-align:-0.12em;
  background:var(--dsw-alias-label-secondary,#81858C);animation:dshm-blink .8s steps(1) infinite}
@keyframes dshm-blink{50%{opacity:0}}
/* 低语气泡：神态台词（碎碎念），比提醒气泡窄、无按钮、打完字后自隐 */
.dshm-whisper{width:280px;font-size:12.5px;color:var(--dsw-alias-label-secondary,#c9c9cc)}
.dshm-btn{border:none;border-radius:8px;padding:5px 12px;font-size:12px;cursor:pointer}
/* 按应用主按钮的官方 token 配对（fill 随主题近白/近黑，foreground 自动反色），禁止写死 #fff 文字色 */
.dshm-btn-primary{background:var(--dsw-alias-button-primary-fill,#4176E6);
  color:var(--dsw-alias-label-primary-foreground,#fff)}
.dshm-btn-primary:hover{filter:brightness(1.1)}
.dshm-btn-ghost{background:transparent;color:var(--dsw-alias-label-secondary,#81858C);
  border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.09))}
.dshm-btn-ghost:hover{color:var(--dsw-alias-label-primary,#fff)}
/* 小记删除两步确认态：琥珀描边，与语录/提醒删除同语义色 */
.dshm-btn-danger{color:var(--dsw-static-amber-400,#F79D31);border-color:var(--dsw-static-amber-400,#F79D31)}
/* ---- 设置页：文档流布局（设置外壳负责页面滚动） ---------------------- */
.dshm-page{font-size:13px;color:var(--dsw-alias-label-primary,#fff);max-width:720px}
.dshm-page-intro{display:flex;align-items:center;gap:6px;font-size:12px;
  color:var(--dsw-alias-label-tertiary,#61666B);margin:2px 0 12px;line-height:1.6}
/* 模块 Tab 条：全览 + 一步直达，只占一行高度不挤横向内容空间 */
.dshm-tabs{display:flex;gap:4px;border-bottom:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.09));
  margin-bottom:14px}
.dshm-tab{background:none;border:none;padding:8px 12px 10px;font-size:13px;cursor:pointer;
  position:relative;color:var(--dsw-alias-label-secondary,#81858C);
  display:flex;align-items:center;gap:6px}
.dshm-tab:hover{color:var(--dsw-alias-label-primary,#fff)}
.dshm-tab.active{color:var(--dsw-alias-label-primary,#fff);font-weight:600}
.dshm-tab.active::after{content:'';position:absolute;left:8px;right:8px;bottom:-1px;height:2px;
  border-radius:1px;background:var(--dsw-alias-button-primary-fill,#4176E6)}
.dshm-tab .dshm-badge{position:static;min-width:16px;height:16px;border-radius:8px;font-size:10px}
.dshm-sec{margin-top:16px}
.dshm-sec:first-of-type{margin-top:2px}
.dshm-sec-title{font-size:11px;font-weight:600;margin-bottom:8px;
  color:var(--dsw-alias-label-tertiary,#61666B);text-transform:uppercase;letter-spacing:.4px}
.dshm-empty{color:var(--dsw-alias-label-tertiary,#61666B);padding:4px 0}
/* 小记卡片：标题/描述/操作一行态（比规则卡更轻：无开关无徽标，meta 沉底） */
.dshm-note-card{padding:7px 10px;border-radius:8px;
  background:var(--dsw-alias-bg-layer-1,#232324);border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.12));margin-bottom:6px}
.dshm-note-title{font-size:12.5px;color:var(--dsw-alias-label-primary,#fff);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshm-note-desc{font-size:11.5px;color:var(--dsw-alias-label-secondary,#81858C);margin-top:2px;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.dshm-note-meta{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#61666B);margin-top:3px}
.dshm-note-ops{display:flex;align-items:center;gap:6px;margin-top:6px}
.dshm-note-ops .dshm-input{flex:1;min-width:0;height:26px;font-size:11.5px}
.dshm-narr-head{font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary,inherit);letter-spacing:.06em}
/* ---- 故事线：一行一卡（收起=结构链；展开=回廊轨道）+ 编辑弹框 ---- */
.dshm-story-row{border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.12));border-radius:12px;background:var(--dsw-alias-bg-layer-3,#353538);padding:8px 10px;margin-top:8px}
.dshm-story-row.is-sel{border-color:var(--dsw-alias-label-primary,inherit);background:var(--dsw-alias-bg-layer-2,#2c2c2e)}
.dshm-story-head{display:flex;align-items:center;gap:6px}
.dshm-story-main{flex:1;min-width:0;display:flex;align-items:center;gap:8px;cursor:pointer;overflow:hidden}
.dshm-story-name{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary,inherit);white-space:nowrap}
.dshm-story-row:hover .dshm-story-name{opacity:.75}
.dshm-story-badge{font-size:10.5px;padding:1px 6px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.12));color:var(--dsw-alias-label-tertiary,inherit);white-space:nowrap}
.dshm-story-sel-mark{color:var(--dsw-static-amber-400,#F79D31);font-size:11px}
.dshm-story-ops{display:flex;gap:4px}
.dshm-story-sum{font-size:11px;color:var(--dsw-alias-label-tertiary,inherit);margin-top:5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}
.dshm-story-x{margin-top:8px}
.dshm-story-rings{position:relative;padding-left:16px}
.dshm-story-rings::before{content:'';position:absolute;left:3px;top:8px;bottom:8px;width:1px;background:var(--dsw-alias-border-l2,rgba(255,255,255,.12))}
.dshm-ring-row{position:relative;display:flex;align-items:baseline;gap:6px;padding:3px 0;font-size:11.5px;color:var(--dsw-alias-label-secondary,inherit)}
.dshm-ring-row::before{content:'';position:absolute;left:-16px;top:8px;width:7px;height:7px;box-sizing:border-box;border-radius:50%;border:1.5px solid var(--dsw-alias-label-tertiary,#81858C);background:var(--dsw-alias-bg-layer-3,#353538)}
.dshm-ring-row.has-retry::before{border-color:var(--dsw-static-amber-400,#F79D31)}
.dshm-ring-row.has-retry .dshm-ring-retry{color:var(--dsw-static-amber-400,#F79D31)}
  .dshm-numin{width:58px;height:24px;padding:0 6px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2,#4a4a4d);background:var(--dsw-alias-bg-layer-2,#2c2c2e);color:var(--dsw-alias-label-primary,#f9fafb);font-size:12px;box-sizing:border-box}
.dshm-ringlist{position:relative;padding-left:16px;margin-top:10px}
.dshm-ringlist::before{content:'';position:absolute;left:3px;top:12px;bottom:12px;width:1px;background:var(--dsw-alias-border-l2,#4a4a4d)}
.dshm-ringcard::before{content:'';position:absolute;left:-16.5px;top:14px;width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-label-tertiary,#81858c)}
.dshm-ringcard.has-retry::before{background:var(--dsw-static-amber-400,#F79D31);box-shadow:0 0 0 3px rgba(247,157,49,.2)}
.dshm-add{display:flex;width:100%;justify-content:center;box-sizing:border-box;margin-top:6px;padding:6px 0;border:1px dashed var(--dsw-alias-border-l2,rgba(255,255,255,.14));border-radius:8px;background:none;color:var(--dsw-alias-label-secondary,inherit);font-size:12px;line-height:1.4;cursor:pointer}
  .dshm-add:hover{border-color:var(--dsw-alias-brand-primary,#4176E6);color:var(--dsw-alias-label-primary,inherit)}
.dshm-story-goal{font-size:11px;color:var(--dsw-alias-label-tertiary,inherit);margin-top:6px;padding-left:16px}
.dshm-modal{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45)}
.dshm-modal-card{width:720px;max-width:calc(100vw - 48px);max-height:72vh;display:flex;flex-direction:column;border-radius:12px;background:var(--dsw-alias-bg-layer-3,#353538);border:1px solid var(--dsw-alias-border-l3,rgba(255,255,255,.08));box-shadow:0 12px 32px rgba(0,0,0,.4)}
.dshm-modal-head{display:flex;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.12))}
.dshm-modal-body{overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.dshm-modal-title{flex:1 1 0;min-width:0;font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshm-modal-card:focus{outline:none}
.dshm-prompt-card{max-height:86vh}
/* 常驻提示全文：只读文本，保留换行；段落近千字，限高滚动 */
.dshm-resident-prompt{margin:0;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.12));border-radius:10px;background:var(--dsw-alias-bg-layer-1,rgba(255,255,255,.04));max-height:calc(86vh - 112px);overflow:auto;white-space:pre-wrap;word-break:break-word;font-family:inherit;font-size:13px;line-height:1.75;color:var(--dsw-alias-label-primary,inherit);user-select:text;-webkit-user-select:text}
.dshm-ringcard{position:relative;border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.12));border-radius:10px;padding:8px 10px}
.dshm-ring-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dshm-ring-seq{font-size:11px;color:var(--dsw-alias-label-tertiary,inherit)}
.dshm-ring-tools{margin-left:auto;display:flex;gap:4px}
.dshm-host-row{display:flex;align-items:flex-end;gap:6px;margin-top:6px}
  /* 行内四件套：每框带上方小标签的 cell 列；基础类 width:100% 行内改 auto 按内容收缩 */
  .dshm-host-cell{display:flex;flex-direction:column;gap:3px;flex:0 0 auto}
  .dshm-host-cell:first-child{flex:1 1 120px;min-width:96px;max-width:240px}
  .dshm-host-cell .dshm-select{width:auto}
.dshm-host-cell .dshm-input{width:100%;min-width:96px}
  .dshm-mini-label{font-size:11px;line-height:1;color:var(--dsw-alias-label-tertiary,#81858c)}
  .dshm-host-x{margin-bottom:1px}
  .dshm-switch-row{display:flex;align-items:center;gap:8px;margin-top:8px}
.dshm-playbill{display:flex;align-items:center;gap:8px;padding:5px 0;font-size:12px}
.dshm-playbill-date{color:var(--dsw-alias-label-tertiary,inherit);font-variant-numeric:tabular-nums}
.dshm-playbill-name{flex:1;color:var(--dsw-alias-label-primary,inherit)}
.dshm-playbill-verdict{font-size:11px;color:var(--dsw-alias-label-secondary,inherit)}
.dshm-playbill-verdict.is-failed{color:var(--dsw-static-amber-400,#F79D31)}
.dshm-playbill-verdict.is-live{color:var(--dsw-alias-label-tertiary,inherit)}
/* 工具行故事线选择器：按安装版（0.2.2-rc.1）实测的模型选择菜单配方对齐——
   trigger=28px/8px 圆角/13px·400/secondary；菜单卡=无边框+16px 圆角+4px 内衬+
   surface token 底+shadow-lv3+240px 宽；条目=34px 行/12px 圆角/13px·400，
   选中=interactive-bg-hover 填充+尾随 ✓（optionActive 同款填充） */
.dshm-story-quick{position:relative;display:inline-flex}
.dshm-story-quick-btn{display:flex;align-items:center;gap:4px;min-width:0;max-width:220px;height:28px;padding:0 4px 0 8px;border:none;border-radius:8px;outline:none;background:transparent;cursor:pointer;font-size:13px;line-height:20px;font-weight:400;color:var(--dsw-alias-label-secondary,inherit)}
.dshm-story-quick-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(38,49,72,.06))}
.dshm-story-quick-btn:focus-visible{box-shadow:0 0 0 2px var(--dsw-alias-border-l3,rgba(255,255,255,.2))}
.dshm-story-quick-btn>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshm-story-pop{position:absolute;bottom:calc(100% + 8px);left:0;z-index:1100;display:flex;flex-direction:column;box-sizing:border-box;width:fit-content;height:fit-content;min-width:min(240px,calc(100vw - 24px));max-width:min(420px,calc(100vw - 24px));max-height:min(360px,calc(100dvh - 96px));margin:0;padding:4px;border:none;border-radius:var(--dsw-radius-lg,16px);background:var(--dsw-menu-surface-fill,rgba(252,253,254,.7));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(1.5));box-shadow:var(--dsw-elevation-prominent,rgba(0,0,0,.04) 0 0 0 .5px,rgba(0,0,0,.04) 0 3px 8px,rgba(0,0,0,.05) 0 0 20px);color:var(--dsw-alias-label-primary,inherit);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1,rgba(0,0,0,.08));overflow:hidden}
.dshm-story-pop-panel,.dshm-story-pop-menu{display:flex;flex-direction:column;min-width:0}
.dshm-story-pop-cell,.dshm-story-pop-row{display:flex;align-items:center;gap:6px;box-sizing:border-box;min-width:100%;height:34px;padding:0 8px;border:none;border-radius:var(--dsw-radius-md,12px);background:transparent;font-size:13px;line-height:20px;color:inherit}
.dshm-story-pop-cell{cursor:pointer;text-align:left}
.dshm-story-pop-cell:hover,.dshm-story-pop-cell:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(38,49,72,.06))}
.dshm-story-pop-cell:focus-visible,.dshm-story-pop-option:focus-visible,.dshm-story-pop-help:focus-visible{outline:2px solid var(--dsw-alias-border-l3,rgba(38,49,72,.4));outline-offset:-2px}
.dshm-story-pop-cell-label{flex:0 0 auto;white-space:nowrap}
.dshm-story-pop-cell-value{flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right;color:var(--dsw-alias-label-tertiary,inherit)}
.dshm-story-pop-row-lead{display:flex;align-items:center;gap:4px;flex:1 1 0;min-width:0}
.dshm-story-pop-row-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshm-story-pop-help{display:grid;place-items:center;box-sizing:border-box;width:18px;height:18px;padding:0;border:none;border-radius:50%;background:transparent;color:var(--dsw-alias-label-tertiary,inherit);cursor:pointer}
.dshm-story-pop-help:hover:not(:disabled),.dshm-story-pop-help:focus-visible{color:var(--dsw-alias-label-primary,inherit);background:var(--dsw-alias-interactive-bg-hover,rgba(38,49,72,.06))}
.dshm-story-pop-help:disabled{color:var(--dsw-alias-label-dimmed,inherit);cursor:default}
.dshm-story-pop-option{display:flex;align-items:center;gap:6px;box-sizing:border-box;min-width:100%;min-height:34px;padding:5px 7px;border:none;border-radius:var(--dsw-radius-md,12px);background:transparent;cursor:pointer;text-align:left;color:inherit;font-size:13px;line-height:18px;font-weight:400}
.dshm-story-pop-option:hover:not(:disabled),.dshm-story-pop-option.is-on{background:var(--dsw-alias-interactive-bg-hover,rgba(38,49,72,.06))}
.dshm-story-pop-option:disabled{color:var(--dsw-alias-label-dimmed,inherit);cursor:default}
.dshm-story-pop-option-name{flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshm-story-pop-option-check{flex:0 0 14px;display:grid;place-items:center;color:var(--dsw-alias-label-primary,inherit)}
.dshm-story-pop-status{padding:8px;color:var(--dsw-alias-label-tertiary,inherit);font-size:12px;line-height:18px}
.dshm-note-tag{font-size:10px;color:var(--dsw-alias-label-tertiary,#61666B)}
.dshm-note-tag.on{color:var(--dsw-static-amber-400,#F79D31)}
/* 连接状态：常驻徽标（连通性=list 拉取成功的真实信号，非仅"已保存"） */
.dshm-conn-status{display:flex;align-items:center;gap:6px;font-size:11px;font-weight:400;
  text-transform:none;letter-spacing:0;margin-bottom:8px;color:var(--dsw-alias-label-secondary,#81858C)}
.dshm-conn-status .dshm-btn{height:22px;font-size:10.5px;padding:0 8px;flex:none}
.dshm-conn-dot{width:8px;height:8px;border-radius:4px;flex:none;background:#9CA3AF}
.dshm-conn-dot.on{background:#22C55E}
/* ---- 规则卡 / 历史 / 编辑器（设置页内文档流，宽度随外壳） ------------- */
.dshm-rule{display:flex;align-items:flex-start;gap:8px;padding:7px 10px;border-radius:8px;
  background:var(--dsw-alias-bg-layer-1,#232324);border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.12));margin-bottom:6px}
.dshm-rule-main{flex:1;min-width:0}
.dshm-rule-id{display:flex;align-items:center;gap:4px;font-size:12px;
  color:var(--dsw-alias-label-primary,#fff)}
.dshm-rule-id b{min-width:0;word-break:break-all;font-weight:500}
.dshm-rule-meta{font-size:11px;color:var(--dsw-alias-label-tertiary,#61666B);margin-top:2px}
.dshm-switch{position:relative;width:30px;height:17px;flex:none;margin-top:2px;cursor:pointer}
.dshm-switch input{opacity:0;width:0;height:0;position:absolute}
.dshm-switch i{position:absolute;inset:0;border-radius:9px;transition:background .15s;
  background:var(--dsw-alias-bg-skeleton,rgba(255,255,255,.14))}
.dshm-switch i::after{content:'';position:absolute;top:2px;left:2px;width:13px;height:13px;
  border-radius:50%;background:#fff;transition:transform .15s}
.dshm-switch input:checked + i{background:var(--dsw-alias-button-primary-fill,#4176E6)}
.dshm-switch input:checked + i::after{transform:translateX(13px)}
.dshm-hist{padding:6px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-1,#232324);
  border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.12));margin-bottom:6px}
.dshm-hist-top{display:flex;gap:6px;align-items:baseline}
.dshm-hist time{font-size:10px;color:var(--dsw-alias-label-tertiary,#61666B);flex:none}
.dshm-hist-tag{font-size:10px;flex:none;padding:0 5px;border-radius:6px;
  background:var(--dsw-alias-bg-skeleton,rgba(255,255,255,.14));
  color:var(--dsw-alias-label-secondary,#81858C)}
.dshm-hist-msg{font-size:12px;color:var(--dsw-alias-label-secondary,#81858C);margin-top:2px;
  word-break:break-word}
.dshm-tag{font-size:10px;padding:0 5px;border-radius:5px;margin-right:2px;font-weight:600;flex:none;
  background:var(--dsw-alias-bg-skeleton,rgba(255,255,255,.14));color:var(--dsw-alias-label-secondary,#81858C)}
.dshm-lock{font-size:10px;flex:none}
.dshm-rule.off{opacity:.5}
.dshm-rule-ops{display:flex;gap:10px;margin-top:4px}
.dshm-link{background:none;border:none;padding:0;font-size:11px;cursor:pointer;
  color:var(--dsw-alias-label-secondary,#81858C)}
.dshm-link:hover{color:var(--dsw-alias-label-primary,#fff)}
.dshm-link-danger:hover{color:var(--dsw-static-amber-400,#F79D31)}
.dshm-awake{font-size:10px;color:var(--dsw-static-amber-400,#F79D31);margin-left:6px;
  display:inline-flex;align-items:center;gap:2px;flex-shrink:0}
.dshm-editor{padding:10px 12px 12px;border-radius:8px;background:var(--dsw-alias-bg-layer-1,#232324);
  margin-bottom:6px;border:1px solid var(--dsw-alias-border-l3,rgba(255,255,255,.09));max-width:640px}
.dshm-field{display:flex;flex-direction:column;gap:3px;margin-top:8px}
.dshm-field > span{font-size:10px;color:var(--dsw-alias-label-tertiary,#61666B)}
.dshm-input,.dshm-select,.dshm-textarea{border-radius:6px;width:100%;box-sizing:border-box;
  border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.12));
  background:var(--dsw-alias-bg-layer-1,#232324);color:var(--dsw-alias-label-primary,#fff);
  font-size:12px;padding:4px 8px}
.dshm-textarea{resize:vertical;min-height:44px;line-height:1.5;font-family:inherit}
/* 分段单选（定位三态）：一行三枚胶囊，选中实底提亮 */
.dshm-seg{display:flex;gap:0;border-radius:8px;overflow:hidden;border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.12))}
.dshm-seg-btn{flex:1;padding:6px 10px;border:none;background:none;font-size:12px;cursor:pointer;
  color:var(--dsw-alias-label-primary,#fff)}
.dshm-seg-btn + .dshm-seg-btn{border-left:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.12))}
.dshm-seg-btn.on{background:var(--dsw-alias-bg-skeleton,rgba(255,255,255,.14));font-weight:600}
.dshm-ringcard .dshm-textarea{margin-top:8px}
.dshm-pair{display:flex;gap:8px}
.dshm-pair .dshm-field{flex:1}
.dshm-err{color:var(--dsw-static-amber-400,#F79D31);font-size:11px;margin-top:6px;word-break:break-all}
.dshm-editor-actions{display:flex;gap:8px;margin-top:10px;align-items:center}
.dshm-editor-actions .dshm-spacer{flex:1}
.dshm-new-btn{width:100%;margin-top:2px;padding:6px 0;border-radius:8px;font-size:12px;cursor:pointer;
  background:transparent;color:var(--dsw-alias-label-secondary,#81858C);max-width:640px;
  border:1px dashed var(--dsw-alias-border-l2,rgba(255,255,255,.14))}
.dshm-new-btn:hover{color:var(--dsw-alias-label-primary,#fff)}
.dshm-hint{font-size:10px;color:var(--dsw-alias-label-tertiary,#61666B)}
/* 预览结果框：编辑器内联展示服务端渲染的消息与命中判断 */
.dshm-preview{margin-top:10px;padding:8px 10px;border-radius:8px;font-size:11px;line-height:1.6;
  background:var(--dsw-alias-bg-layer-1,#232324);border:1px dashed var(--dsw-alias-border-l2,rgba(255,255,255,.14));
  color:var(--dsw-alias-label-secondary,#81858C)}
.dshm-preview b{color:var(--dsw-alias-label-primary,#fff);font-weight:500;word-break:break-word}
.dshm-preview .ok{color:var(--dsw-static-amber-400,#F79D31)}
/* ---- 外观页控件 ------------------------------------------------------ */
.dshm-slider-row{display:flex;align-items:center;gap:10px}
.dshm-slider-row input[type=range]{flex:1;accent-color:var(--dsw-alias-button-primary-fill,#4176E6)}
.dshm-emoji-row{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}
.dshm-emoji{width:34px;height:34px;border-radius:8px;font-size:18px;cursor:pointer;
  display:flex;align-items:center;justify-content:center;padding:0;
  background:var(--dsw-alias-bg-layer-1,#232324);color:var(--dsw-alias-label-primary,#fff);
  border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.12))}
/* 占位形象等图片预设：同尺寸圆形小窗（规则在基类之后，覆盖 border-radius） */
.dshm-emoji-img{border-radius:50%;overflow:hidden;padding:2px}
.dshm-emoji:hover{border-color:var(--dsw-alias-border-l3,rgba(255,255,255,.24))}
.dshm-emoji.active{border-color:var(--dsw-alias-button-primary-fill,#4176E6);
  box-shadow:0 0 0 2px rgba(65,118,230,.25)}
.dshm-thumb{display:block;width:160px;height:90px;object-fit:cover;border-radius:8px;
  border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.12));margin-top:6px}
.dshm-thumb-ph{width:160px;height:90px;border-radius:8px;margin-top:6px;
  display:flex;align-items:center;justify-content:center;font-size:11px;
  color:var(--dsw-alias-label-tertiary,#61666B);
  background:var(--dsw-alias-bg-layer-1,#232324);
  border:1px dashed var(--dsw-alias-border-l2,rgba(255,255,255,.14))}
.dshm-zoomable{cursor:zoom-in}
.dshm-lightbox{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.55);display:flex;
  align-items:center;justify-content:center;cursor:zoom-out}
.dshm-lightbox-card{display:flex;flex-direction:column;align-items:center;gap:10px;padding:24px 32px;
  border-radius:16px;background:var(--dsw-alias-bg-layer-3,#353538);cursor:default}
.dshm-lightbox-avatar{width:200px;height:200px;border-radius:50%;overflow:hidden;
  background:var(--dsw-alias-bg-layer-2,#2c2c2e)}
.dshm-lightbox-name{font-size:15px;color:var(--dsw-alias-label-primary,#f9fafb)}
/* 迷宫彩蛋：页头纹章按钮 */
.dshm-egg-trigger{display:inline-flex;align-items:center;background:none;border:none;padding:2px 4px;
  cursor:pointer;color:var(--dsw-alias-label-tertiary,#81858C)}
.dshm-egg-trigger:hover{color:var(--dsw-alias-label-primary,#f9fafb)}
/* 觉醒阶梯卡：基础态=终态（reduced-motion 关动画时静态全亮），动画从隐藏帧起步 */
.dshm-egg-card{display:flex;flex-direction:column;align-items:center;gap:14px;padding:28px 36px;
  border-radius:16px;background:var(--dsw-alias-bg-layer-3,#353538);cursor:default}
.dshm-egg-maze{width:240px;height:240px}
.dshm-egg-ring{stroke:var(--dsw-alias-border-l3,rgba(127,127,127,.4));stroke-width:1;opacity:1;
  animation:dshm-egg-ring .5s ease both}
.dshm-egg-ring.current{stroke:var(--dsw-static-amber-400,#F79D31);
  filter:drop-shadow(0 0 5px rgba(247,173,49,.45));animation-name:dshm-egg-ring}
.dshm-egg-label{font-size:6.5px;letter-spacing:.5px;fill:var(--dsw-alias-label-secondary,#81858C);
  opacity:1;animation:dshm-egg-label .45s ease both}
.dshm-egg-label.current{fill:var(--dsw-static-amber-400,#F79D31);font-weight:600}
.dshm-egg-dot{fill:var(--dsw-static-amber-400,#F79D31);opacity:0}
.dshm-egg-orbit{animation:dshm-egg-orbit .45s linear both}
.dshm-egg-center{fill:var(--dsw-static-amber-400,#F79D31);opacity:1;transform-origin:80px 80px;
  animation:dshm-egg-center .6s ease both}
.dshm-egg-caption{font-size:12px;color:var(--dsw-alias-label-secondary,#81858C);
  animation:dshm-egg-label .5s ease 2.65s both}
@keyframes dshm-egg-ring{from{opacity:0}to{opacity:1}}
@keyframes dshm-egg-label{from{opacity:0}to{opacity:1}}
@keyframes dshm-egg-orbit{0%{transform:rotate(0);opacity:0}10%{opacity:1}90%{opacity:1}
  100%{transform:rotate(360deg);opacity:0}}
@keyframes dshm-egg-center{0%{opacity:0;transform:scale(.2)}55%{opacity:1;transform:scale(1.7)}
  100%{opacity:1;transform:scale(1)}}
@media (prefers-reduced-motion:reduce){
  .dshm-egg-ring,.dshm-egg-label,.dshm-egg-orbit,.dshm-egg-center,.dshm-egg-caption{animation:none !important}
}
.dshm-avatar-demo{display:flex;align-items:center;justify-content:center;border-radius:50%;
  width:var(--dshm-ball-size,44px);height:var(--dshm-ball-size,44px);font-size:calc(var(--dshm-ball-size,44px) * .45);
  background:var(--dsw-alias-brand-primary,#4176E6);color:var(--dsw-alias-brand-primary-invert,#fff);
  border:1px solid var(--dsw-alias-border-l3,rgba(255,255,255,.16))}
/* ---- Dolores 页：常用语分组 CRUD + 头像存档 -------------------------- */
/* 常用语分组行：宿主 DisclosureRow 的 CSS 模块在插件 bundle 里是 stub，
   以下按宿主 src/DisclosureRow.module.css 原配方自绘（24px 行高/16px 前导/
   悬停图标换箭头），悬停底用应用交互悬停 token */
.dshm-dg{display:flex;flex-direction:column;width:100%;min-width:0}
.dshm-dg-row{position:relative;overflow:hidden;display:flex;align-items:center;
  height:24px;min-width:0;border-radius:6px;padding:0 6px}
.dshm-dg-row[data-expandable]{cursor:pointer}
.dshm-dg-row[data-expandable]:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.06))}
.dshm-dg-lead{position:relative;flex:none;width:16px;height:16px;display:inline-flex;
  align-items:center;justify-content:center;margin-right:6px;padding:0;border:none;
  background:none;color:var(--dsw-alias-label-tertiary,#61666B);cursor:pointer}
.dshm-dg-dot{width:6px;height:6px;border-radius:50%;background:currentColor;
  display:inline-flex;transition:opacity .1s ease}
.dshm-dg-chev{position:absolute;inset:0;margin:auto;opacity:0;transition:opacity .1s ease}
.dshm-dg[data-open] .dshm-dg-chev{opacity:1}
.dshm-dg-row:hover .dshm-dg-chev{opacity:1}
.dshm-dg-row:hover .dshm-dg-dot{opacity:0}
.dshm-dg-title{flex:none;font-size:14px;line-height:24px;
  color:var(--dsw-alias-label-secondary,#81858C)}
.dshm-dg-body{padding:2px 0 10px 22px}
.dshm-line-row{display:flex;gap:6px;margin-top:4px;align-items:center}
.dshm-line-row .dshm-input{flex:1}
.dshm-line-del{flex:none;width:26px;height:26px;border-radius:6px;font-size:12px;line-height:1;cursor:pointer;
  border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.12));background:transparent;
  color:var(--dsw-alias-label-tertiary,#61666B)}
.dshm-line-del:hover{color:var(--dsw-static-amber-400,#F79D31);border-color:var(--dsw-static-amber-400,#F79D31)}
/* 两步确认态：琥珀实底，提示这是破坏性操作的第二次点击 */
.dshm-line-del-armed{width:auto;padding:0 8px;color:var(--dsw-static-amber-400,#F79D31);
  border-color:var(--dsw-static-amber-400,#F79D31)}
/* 头像存档 chip：✕ 悬浮在右上角，删除不等于切换当前头像 */
.dshm-av-wrap{position:relative}
.dshm-av-del{position:absolute;top:-6px;right:-6px;width:18px;height:18px;
  border-radius:50%;font-size:10px;padding:0}
`;
  document.head.appendChild(style);
}

/* ------------------------------------------------------------------ */
/* 组件：悬浮球（shell.overlay）                                         */
/* ------------------------------------------------------------------ */

function fmtTime(ts) {
  const d = new Date(ts);
  const hh = `${d.getHours()}`.padStart(2, '0');
  const mm = `${d.getMinutes()}`.padStart(2, '0');
  return `${hh}:${mm}`;
}

function fmtDateTime(ts) {
  const d = new Date(ts);
  const mm = `${d.getMonth() + 1}`.padStart(2, '0');
  const dd = `${d.getDate()}`.padStart(2, '0');
  return `${mm}-${dd} ${fmtTime(ts)}`;
}

/**
 * 台词库说明：低语台词已挪进宿主外观配置（lines，按神态分组，Dolores 页
 * 可增删改），默认值 = DEFAULT_LINES（原剧英文句）。运行期经 linesFrom()
 * 取池：宿主显式存了该组（含空组=沉默）用存的，否则回默认。
 * 只在神态切换/独处偶发时低语一句，提醒气泡永远优先。
 */

/**
 * 悬浮球（Dolores）：新提醒自动弹气泡（12s 自动收起），点球手动展开/收起。
 * pending 为空时安静地待在角落，不打扰。接待员隐藏（host.hidden）时球与
 * 低语都不渲染，但提醒气泡照常弹出（锚点沿用保存的位置）。
 * 神态镜像：宿主叙事引擎把会话事件投影为七种神态（idle/waiting/thinking/
 * tool/review/done/failed），球体随 data-demeanor 换动效（呼吸/摇曳/迷宫环/
 * 细颤/侧倾/小跳/错帧），并在切换时按台词库（linesFrom，觉醒者专属）低语一句（限频避让
 * 提醒气泡）。位置可拖拽（Pointer Events + 捕获，松手落点存 localStorage
 * 跨会话保持）；右键头像弹出固定/隐藏菜单（pinned/hidden 存宿主外观配置，
 * 跨设备一致；固定后不可拖拽防误碰）。气泡始终锚在球旁（上方空间不足则翻
 * 到下方）。拖动距离超过阈值不算点击，避免拖完误弹气泡。
 */
function DoloresOverlay(props) {
  // 当前会话 id（神态跟随）：root 作用域槽组件收 useSessions prop（安装版
  // 槽位标准 props）。安装版（0.2.2-rc.1）的 hook 对稳定选择器函数只求值
  // 首调一次（挂载期尚无 mainView 会话→永远 undefined），必须用内联箭头取
  // 整态、再走纯函数挑选——内联箭头每次渲染都是新引用，实测每次重求值。
  const sessionsState = typeof props?.useSessions === 'function'
    ? props.useSessions((x) => x)
    : null;
  const sessionId = selectCurrentSessionId(sessionsState);
  const [data, setData] = useState(null);
  /** 气泡当前展示的提醒；pinned=true 表示用户手动展开不自动收。 */
  const [bubble, setBubble] = useState(null);
  /** 低语台词（神态切换/独处偶发）；null=不在低语。提醒气泡永远优先。 */
  const [whisper, setWhisper] = useState(null);
  /** 当前神态（宿主 narrative.demeanor 投影；默认待机）。 */
  const [demeanor, setDemeanor] = useState('idle');
  const seen = useRef(new Set());
  /** 上次低语时间戳：切换台词限频（过渡神态 90s / 结果时刻 30s），独处自语另用更长间隔。 */
  const lastSpokenRef = useRef(0);
  /** 台词洗牌袋（按神态分组）：nextSpokenLine 的可变存储 */
  const lineCursorsRef = useRef({});
  /** 神态影子 ref：独处自语定时器要读“此刻”的神态，避免闭包过期。 */
  const demeanorRef = useRef('idle');
  /** 隐藏影子 ref：低语定时器读“此刻”的隐藏态，避免闭包过期。 */
  const hiddenRef = useRef(false);
  /** 松手落地回弹标志（短暂 true，由定时器复位）。 */
  const [landing, setLanding] = useState(false);
  /** 悬浮球位置（球左上角，px）；null=尚未初始化（用默认右下角位）。 */
  const [pos, setPos] = useState(null);
  /** 固定/隐藏：宿主外观配置是唯一事实源，本组件订阅 appearanceListeners 同步。 */
  const [pinned, setPinned] = useState(() => appearanceState.host.pinned === true);
  const [hidden, setHidden] = useState(() => appearanceState.host.hidden === true);
  /** 右键菜单：null=关；{x,y}=弹出坐标（屏幕 px）。 */
  const [menu, setMenu] = useState(null);
  /** 后台通知当前展示项（审批等待/卡死）；null=无。提醒气泡优先于它。 */
  const [notify, setNotify] = useState(null);
  /** 已点"知道了"的通知 key（kind:sessionId:nagAt）：同一轮补提不重复弹，下一轮 nagAt 变化再弹。 */
  const notifiedRef = useRef(new Set());
  /** 冻结截止时间戳（0=未冻结）：静音低语/提醒/通知，球体与动效照常活着。 */
  const [frozenUntil, setFrozenUntil] = useState(() => {
    const v = Number(window.localStorage.getItem(FROZEN_KEY) ?? 0);
    return Number.isFinite(v) && v > 0 ? v : 0;
  });
  /** 冻结影子 ref：静音门在定时器/事件回调里读"此刻"状态，避免闭包过期。 */
  const frozenRef = useRef(false);
  /** 问诊卡：点球（无待读提醒时）切换；提醒/通知弹出时收起。 */
  const [card, setCard] = useState(false);
  /** 问诊卡"在场时长"的起点（页面挂载时刻，客户端本地口径）。 */
  const mountedAtRef = useRef(Date.now());
  /** 拖拽进行态：grab 记录按住点相对球的偏移；moved 区分点击与拖拽。 */
  const dragRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  /** 当前觉醒接待员：**每次渲染现算**，脸（头像/名字）与台词池同源于同一个
   *  awakenedHost(sessionId)。不做成 state——state 与"开口时现算的池"是两次
   *  调用，sessionId 缺省且随机觉醒时各掷各的，会出现 A 的脸配 B 的台词。
   *  会话已知时只读会话映射（唯一真相源，会话出现时已入册）；随机觉醒的
   *  "每帧换脸"只发生在没有会话上下文的调用点。 */
  const awakened = awakenedHost(sessionId, false);
  /** 觉醒者影子 ref：低语开口时取"此刻屏幕上这张脸"的台词（见两处 linesFrom）。 */
  const awakenedRef = useRef(awakened);
  /** 会话 id 影子 ref：外观监听者重新定人时读"此刻"的会话。监听者注册在
   *  不带依赖的 effect 里，闭包停在首帧的 sessionId，只能经 ref 取当前值。 */
  const sessionIdRef = useRef(sessionId);
  useEffect(() => { awakenedRef.current = awakened; sessionIdRef.current = sessionId; }); // 每次渲染后同步，不带依赖数组

  const size = appearanceState.host.size;
  /** 位置钳制：球保持在视口内（留 8px 边距）。尺寸在函数体内实时读
   *  appearanceState：resize/初始定位 effect 闭包捕获的 clampPos 不随渲染
   *  更新，若捕获一次性的 size，改尺寸后旧闭包仍按旧尺寸钳制会夹出视口。 */
  const clampPos = (x, y) => {
    const s = appearanceState.host.size;
    return {
      x: Math.max(8, Math.min(x, window.innerWidth - s - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - s - 8)),
    };
  };
  /** 默认位 = 右下角（原 fixed 布局的 right/bottom 24px） */
  const defaultPos = () => clampPos(window.innerWidth - appearanceState.host.size - 24, window.innerHeight - appearanceState.host.size - 24);

  /** 冻结写入的单一入口：localStorage（跨刷新）+ state + 影子 ref 三处同步。 */
  const applyFreeze = (minutes) => {
    const until = minutes > 0 ? Date.now() + minutes * 60_000 : 0;
    if (until > 0) window.localStorage.setItem(FROZEN_KEY, String(until));
    else window.localStorage.removeItem(FROZEN_KEY);
    setFrozenUntil(until);
    frozenRef.current = until > Date.now();
    // 解冻即刻生效；进入冻结时把进行中的提示收掉（静音语义）
    if (until > 0) { setNotify(null); setCard(false); }
  };
  const frozen = frozenUntil > Date.now();
  useEffect(() => { frozenRef.current = frozen; }, [frozenUntil]);
  // 跨窗口同步冻结：storage 事件只在"其他窗口"写入时触发，本窗写入走 applyFreeze
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== FROZEN_KEY) return;
      const v = Number(e.newValue ?? 0);
      setFrozenUntil(Number.isFinite(v) && v > 0 ? v : 0);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  /** 通知/问诊卡用的会话名：sessions store 里查 displayTitle，查不到退到尾号。 */
  const sessionTitleOf = (sid) => {
    const s = sessionsState?.byId?.[sid];
    return (typeof s?.displayTitle === 'string' && s.displayTitle !== '') ? s.displayTitle : `会话 ${sid.slice(-6)}`;
  };

  // 初始化：读取上次保存的位置；订阅宿主外观镜像（右键菜单/Dolores 页/
  // 其他窗口的保存都会推进 appearanceState，pinned/hidden 随之同步）。
  // 同时启动设置导航图标补丁轮询（见 patchNavIconOnce 注释：apply 侧定时器
  // 在该运行时会被静默停掉，只有组件 effect 驱动的定时器可靠）。
  useEffect(() => {
    // auto=贴输入框自动跟随（不读本设备记忆）；free=自由坐标记忆
    if (appearanceState.host.positionMode === 'auto') setPos(autoPos() ?? defaultPos()); // 尚无输入面先落默认位，rAF 起来后会跟过去
    else {
      const saved = loadHostPos();
      setPos(saved === null ? defaultPos() : clampPos(saved.x, saved.y));
    }
    const listener = (cfg) => {
      setPinned(cfg.host.pinned === true);
      setHidden(cfg.host.hidden === true);
      setAnchored(cfg.host.positionMode === 'auto');
      // 名册变了就给当前会话重新定人：会话出现时名册全停用（没入册），或入册的
      // 那位后来被停用——这两种情况渲染期只能按配置现算，随机觉醒就会每帧换脸。
      // 定人在这里做，不靠带依赖的 effect：名册签名是模块级外观的派生值，不是
      // 本组件的 state；外观通知后的那次渲染若 pinned/hidden/anchored 都没变，
      // 会被 React 判为无更新而不执行 effect，hook 里记的依赖却已推进成新值，
      // 之后签名真的变了 effect 也不再触发（实测）。
      const sid = sessionIdRef.current;
      if (sid !== undefined && sid !== '') awakenedHost(sid, true);
      // 头像、台词、尺寸同样在渲染期读模块级外观，三个状态都没变时 React
      // 不会重渲，球会停在旧样子直到别的更新——所以每次外观通知都重渲一次。
      setSessionTick((t) => t + 1);
    };
    appearanceListeners.add(listener);
    const navTimer = window.setInterval(patchNavIconOnce, 500);
    return () => {
      appearanceListeners.delete(listener);
      window.clearInterval(navTimer);
    };
  }, []);

  /** 跟随输入框：球贴输入卡片（含工具行/发送按钮的外框）右侧 14px，垂直居中对齐
   *  整张卡片——按输入行居中时行高≈球高，观感近似顶对齐（用户报不对）；
   *  卡片=输入行+工具行，对卡片居中才符合"输入框旁"的直觉。
   *  类名取语义后缀 _card/_root（哈希前缀随构建变，语义后缀稳定）。
   *  输入面不存在或不可见时返回 null（调用方原地等待）：审批弹窗等场景会
   *  把输入区整个顶替掉——display:none 子树的矩形全 0，若照算会把球钳到
   *  左上角（用户报"跳到左上角"）；原地等输入面回来再继续跟，最稳。 */
  const autoPos = () => {
    const ce = document.querySelector('[contenteditable="true"]');
    // getClientRects 为空=不可见（display:none/未布局）；零宽高同理兜底
    if (ce === null || ce.getClientRects().length === 0) return null;
    const card = ce.closest('[class*="_card"]') ?? ce.closest('[class*="_root"]') ?? ce;
    const box = card.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return null;
    const sz = appearanceState.host.size;
    return clampPos(box.right + 14, box.top + box.height / 2 - sz / 2);
  };
  /** 跟随输入框开关（宿主配置持久化，右键菜单/接待员页共用一条 patchAppearance 路径） */
  const [anchored, setAnchored] = useState(appearanceState.host.positionMode === 'auto');
  // 跟随：每帧对齐（rAF）。早前 1s 轮询在会话切换/输入框布局动画期间要晚一拍
  // 才把球"跳"上去；逐帧测量输入卡片矩形，球与卡片同步移动，无跳变。
  // 指纹去重：位置没变不 setState，静止时零渲染开销。隐藏时不跟随（球不渲染）。
  useEffect(() => {
    if (!anchored || dragging || hidden) return;
    let raf = 0;
    let last = '';
    const track = () => {
      const next = autoPos();
      // 跟丢（输入面被顶替）时原地等待：不更新坐标，输入面回来指纹变化自动续跟
      if (next === null) { raf = window.requestAnimationFrame(track); return; }
      const fp = `${Math.round(next.x)},${Math.round(next.y)}`;
      if (fp !== last) { last = fp; setPos(next); }
      raf = window.requestAnimationFrame(track);
    };
    raf = window.requestAnimationFrame(track);
    return () => window.cancelAnimationFrame(raf);
  }, [anchored, dragging, hidden]);

  // 会话切换：觉醒者按会话分键各自记忆——切到哪个会话就还原哪个会话的觉醒者
  //（随机觉醒下不再出现“新会话的接待员覆盖所有会话”）。
  // 会话一出现就把它定人入册：此后"脸"（渲染）与"台词"（开口）都只读这张
  // 映射，不存在"未入册时各掷各的"随机态。只在会话 id 变化时写盘；名册变化
  // 后的重新定人由上面的外观监听者负责。
  // 入册会改变本组件的派生值，强制重渲一次让脸跟上。
  const [, setSessionTick] = useState(0);
  useEffect(() => {
    if (sessionId !== undefined && sessionId !== '') awakenedHost(sessionId, true);
    setSessionTick((t) => t + 1);
  }, [sessionId]);

  // 隐藏态影子同步（低语定时器用）
  useEffect(() => { hiddenRef.current = hidden; }, [hidden]);

  // 右键菜单/问诊卡关闭：点击两者之外任意处或 Esc。两个例外——
  // 点卡片内部（选文字/按钮/头像）不收；点球不算"外部"（球自身点击是 toggleBubble
  // 切换语义，若这里先收、pointerup 又开会互相打架）。
  useEffect(() => {
    if (menu === null && !card) return;
    const onDown = (e) => {
      const t = e.target;
      if (card && t instanceof Node && typeof t.closest === 'function' && t.closest('.dshm-bubble')) return;
      if (t instanceof Node && typeof t.closest === 'function' && t.closest('.dshm-ball-wrap')) {
        if (menu !== null) setMenu(null);
        return;
      }
      if (menu !== null) setMenu(null);
      if (card) setCard(false);
    };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (menu !== null) setMenu(null);
      if (card) setCard(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu, card]);

  // 视口尺寸变化时把球拉回可见区（只钳制不还原默认位）
  useEffect(() => {
    const onResize = () => setPos((p) => (p === null ? p : clampPos(p.x, p.y)));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    let stopped = false;
    const refresh = async () => {
      try {
        const state = await fetchState(false, sessionId);
        if (stopped) return;
        setData(state);
        const dm = narrativeOf(state, sessionId)?.demeanor;
        if (typeof dm === 'string') setDemeanor(dm);
      } catch (err) {
        console.warn('[dsh-maze] state poll failed:', err?.message ?? err);
      }
    };
    // 挂载/会话切换立即拉一次：SSE 只在宿主状态变化时推送，切换会话本身
    // 不触发广播——不拉一次，悬浮球会带着上一会话的神态卡到下一条推送
    refresh();
    const timer = setInterval(() => {
      if (document.hidden) return; // 页面不可见时跳过一轮，回到前台自然补上
      if (sseAlive) return; // SSE 在推：轮询兜底静默，断线（onerror）自动恢复
      refresh();
    }, POLL_MS);
    return () => { stopped = true; clearInterval(timer); };
  }, [sessionId]);

  // SSE 订阅：宿主推送即上屏（神态/提醒零延迟），与轮询共用同一处理体。
  // 帧自带 narratives 全量分桶，这里按当前会话挑（会话切换由 effect 重建订阅）
  useEffect(() => {
    const onState = (state) => {
      const dm = narrativeOf(state, sessionId)?.demeanor;
      if (typeof dm === 'string') setDemeanor(dm);
      setData(state);
    };
    stateListeners.add(onState);
    return () => { stateListeners.delete(onState); };
  }, [sessionId]);

  // 本帧"有未见过的提醒"快照：必须先于下面的提醒 effect 声明（effect 按声明序跑，
  // 提醒 effect 会把 pending 全部记进 seen，谢幕 effect 再读就恒为 false 了）
  const pendingFreshRef = useRef(false);
  useEffect(() => {
    pendingFreshRef.current = data !== null && data.pending.some((r) => !seen.current.has(r.id));
  }, [data]);

  // 新提醒检测：data 更新后找出未见过的 pending → 弹气泡（并收掉低语/问诊卡：
  // 提醒优先）。冻结期间只记已读不弹——解冻后不拿积压的旧提醒轰炸。
  useEffect(() => {
    if (data === null) return;
    const fresh = data.pending.filter((r) => !seen.current.has(r.id));
    if (fresh.length === 0) return;
    for (const r of data.pending) seen.current.add(r.id);
    if (frozenRef.current) return;
    setWhisper(null);
    setCard(false);
    setBubble({ reminder: fresh[fresh.length - 1], pinned: false });
  }, [data]);

  // 后台通知（跨会话审批等待/卡死）：弹第一条未读提示。提醒气泡在场时先不出
  // （渲染层让位）；dismiss key 见 notifiedRef 注释——补提轮次变化会再次弹出，
  // 这是刻意的（10 分钟还没人管，值得再叫一声）。页面不可见时不标已读：
  // 标了就等于这一轮提示被静默烧掉，用户要再等 10 分钟补提。
  useEffect(() => {
    if (data === null || frozenRef.current || document.hidden) return;
    const list = data.notifications ?? [];
    const first = list.find((n) => !notifiedRef.current.has(`${n.kind}:${n.sessionId}:${n.nagAt}`));
    if (first === undefined) return;
    notifiedRef.current.add(`${first.kind}:${first.sessionId}:${first.nagAt}`);
    setNotify(first);
  }, [data]);

  // 谢幕低语：轨迹榜首换人且已落幕 → 接待员一句中性谢幕词（不引用原剧台词；
  // 启程时刻不语，落幕才是情绪点）。隐藏态/气泡/低语让位，与神态低语同规则。
  // seen 记录带会话身份：切换会话后按新会话首帧重新播种（旧会话的历史落幕不弹谢幕）
  const lastRunRef = useRef(null); // { sessionId, id } | null
  useEffect(() => {
    // 只看本会话的场次：runs 是全局最近 20 场，别的会话落幕不该在这里弹低语；
    // 会话身份未知（旧运行时）时退回全局榜首
    const runList = data?.storylines?.runs ?? [];
    // '' 在本文件其余处都当"无会话"处理（服务端也从不记空 sessionId）：真值判断保持一致
    const top = sessionId ? runList.find((r) => r.sessionId === sessionId) : runList[0];
    if (top === undefined) return;
    const firstFrameForSession = lastRunRef.current === null || lastRunRef.current.sessionId !== sessionId;
    if (firstFrameForSession) {
      // 首帧只播种已落幕的历史场次（不弹「落幕」）；进行中的场次不播种，落幕帧走正常流程
      lastRunRef.current = { sessionId, id: top.endedAt !== undefined && top.endedAt !== null ? top.id : null };
      return;
    }
    if (lastRunRef.current.id === top.id) return;
    // 未落幕先不记 seen：从启程看起的场次，落幕那一帧才触发谢幕
    if (top.endedAt === undefined || top.endedAt === null) return;
    // 抑制帧（隐藏/气泡占位）不记 seen：下一次数据帧还能再试（与神态低语同规则）
    if (hiddenRef.current || frozenRef.current || document.hidden || bubble !== null || whisper !== null || card) return;
    // 同帧有新提醒会触发气泡让位：不记 seen，等气泡消失后重评（deps 含 bubble/whisper，
    // 气泡 12s 自动收起会再跑本 effect，把被让位的谢幕补回来）
    if (pendingFreshRef.current) return;
    lastRunRef.current = { sessionId, id: top.id };
    setWhisper(`🎭 《${top.templateName}》落幕：${top.verdict === 'failed' ? '有些东西出岔了' : '抵达了这一程的终点'}`);
  }, [data, sessionId, bubble, whisper]);

  // 自动收起计时（仅非 pinned 气泡）：吐字打完再开始倒计时，避免长句被腰斩
  useEffect(() => {
    if (bubble === null || bubble.pinned) return;
    const timer = setTimeout(() => setBubble(null), 12_000 + typewriterDuration(bubble.reminder.message));
    return () => clearTimeout(timer);
  }, [bubble]);

  // 低语自隐：吐字打完后再留 6s；提醒气泡打开时同样收掉
  useEffect(() => {
    if (whisper === null) return;
    const timer = setTimeout(() => setWhisper(null), 6_000 + typewriterDuration(whisper));
    return () => clearTimeout(timer);
  }, [whisper]);
  useEffect(() => {
    if (bubble !== null) setWhisper(null);
  }, [bubble]);

  // 神态切换 → 也许低语一句。分层节制：
  // 收束/失灵是「结果时刻」（真实情绪点）——必说且限频更短（30s）；
  // 其余过渡神态保持 70% 概率 + 90s 限频；隐藏态/提醒气泡让位。
  useEffect(() => {
    const prev = demeanorRef.current;
    demeanorRef.current = demeanor;
    if (prev === demeanor) return;
    if (hiddenRef.current || frozenRef.current || document.hidden || bubble !== null || whisper !== null || card) return;
    const resultMoment = demeanor === 'done' || demeanor === 'failed';
    if (Date.now() - lastSpokenRef.current < (resultMoment ? 30_000 : 90_000)) return;
    if (!resultMoment && Math.random() > 0.7) return;
    // 台词的主人 = 屏幕上这张脸（awakenedRef，随渲染同步）——同一个人说话
    const speaker = awakenedRef.current;
    const pool = linesFrom(speaker, demeanor);
    if (pool === undefined || pool.length === 0) return; // 显式空组=该神态沉默
    lastSpokenRef.current = Date.now();
    setWhisper(nextSpokenLine(lineCursorsRef.current, lineBagKey(speaker, demeanor), pool));
    // 依赖只有 demeanor：bubble/whisper 是让位判断，读到当次渲染值即可
  }, [demeanor]);

  // 气泡/低语影子 ref：独处自语定时器读“此刻”状态（与 demeanorRef/hiddenRef 同理）
  const bubbleRef = useRef(null);
  const whisperRef = useRef(null);
  useEffect(() => { bubbleRef.current = bubble; }, [bubble]);
  useEffect(() => { whisperRef.current = whisper; }, [whisper]);

  // 独处自语：每分钟检查一次（空依赖——interval 不随气泡开合拆建，节奏稳定），
  // 静置神态 + 距上次台词 8 分钟以上才开口
  useEffect(() => {
    const timer = setInterval(() => {
      if (demeanorRef.current !== 'idle' || hiddenRef.current || frozenRef.current || document.hidden) return;
      if (bubbleRef.current !== null || whisperRef.current !== null) return;
      if (Date.now() - lastSpokenRef.current < 8 * 60_000) return;
      // 台词的主人 = 屏幕上这张脸（awakenedRef）：定时器回调读"此刻"的觉醒者
      const speaker = awakenedRef.current;
      const pool = linesFrom(speaker, 'idle');
      if (pool.length === 0) return;
      lastSpokenRef.current = Date.now();
      setWhisper(nextSpokenLine(lineCursorsRef.current, lineBagKey(speaker, 'idle'), pool));
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  const ack = useCallback(async (reminderId, action) => {
    setBubble(null);
    try {
      await postJson(ROUTE.ack, { reminderId, action });
    } catch (err) {
      console.warn('[dsh-maze] ack failed:', err?.message ?? err);
    }
    fetchState(true).then(setData).catch(() => {});
  }, []);

  const pending = data?.pending ?? [];
  const alerting = pending.length > 0;

  /** 点击球（拖拽距离 < 4px 才算）：待读提醒 > 通知 > 问诊卡，逐级回落 */
  const toggleBubble = () => {
    if (bubble !== null && bubble.pinned) setBubble(null);
    else if (pending.length > 0) {
      for (const r of pending) seen.current.add(r.id);
      setBubble({ reminder: pending[pending.length - 1], pinned: true });
    } else if (notify !== null) {
      setNotify(null); // 通知在展：点球=知道了
    } else setCard((c) => !c); // 问诊卡
  };

  const onPointerDown = (e) => {
    // 只响应主键：右键（菜单）/中键不该触发"点击展开"或进入拖拽
    if (e.button !== 0) return;
    // 注意：这里不能把 auto 切成 free——点球开卡/开气泡也是 pointerdown，
    // 一按就切会把跟随模式悄悄吃掉（用户报"每次重启都不是跟随"的根因）。
    // 切换时机在 onPointerMove：拖动真发生后才脱离跟随。
    if (pinned || pos === null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    // sx/sy=起始指针位：松手时按总位移判"真拖动"（点击抖动几像素不算）
    dragRef.current = { grabX: e.clientX - pos.x, grabY: e.clientY - pos.y, sx: e.clientX, sy: e.clientY, moved: false };
    setDragging(true);
  };
  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (d === null) return;
    const next = clampPos(e.clientX - d.grabX, e.clientY - d.grabY);
    if (!d.moved && (Math.abs(next.x - pos.x) > 2 || Math.abs(next.y - pos.y) > 2)) d.moved = true;
    setPos(next);
  };
  const onPointerUp = (e) => {
    // 只响应主键（见 onPointerDown；右键的 up 属于菜单流程）
    if (e.button !== 0) return;
    const d = dragRef.current;
    if (d === null) {
      // 固定态 onPointerDown 不建立拖拽（dragRef 恒 null），点击展开/收起气泡
      // 不能跟着失效——固定禁的是拖拽，不是点击交互
      if (pinned) toggleBubble();
      return;
    }
    dragRef.current = null;
    setDragging(false);
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {
      // pointerId 可能已随指针类型切换失效，捕获随元素卸载自动释放
    }
    if (pos !== null) saveHostPos(pos); // 只存位置；固定/隐藏在宿主配置
    // 跟随模式的退出判据=松手时总位移超过阈值：点击过程的指针抖动（常见几像素）
    // 不算拖动，只有真的把球挪了一段才视为想自由摆放
    if (anchored && d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > DRAG_EXIT_FOLLOW_PX) {
      patchAppearance({ host: { positionMode: 'free' } });
    }
    if (d.moved) {
      // 松手落地回弹：短动效后复位（组件卸载后 setState 是无害 no-op）
      setLanding(true);
      setTimeout(() => setLanding(false), 480);
    } else toggleBubble();
  };

  // ---- 右键菜单：定位三态（互斥）/ 冻结 / 隐藏（即时补丁宿主配置，见 patchAppearance） ----
  const onContextMenu = (e) => {
    e.preventDefault(); // 压掉浏览器默认菜单
    setMenu({ x: e.clientX, y: e.clientY });
  };
  /**
   * 定位三态写入（互斥：auto 清固定；free+pinned=固定位置）。
   * 从"跟随输入框"直接进"固定位置"时，把此刻的跟随坐标转正落盘——球在哪
   * 就定在哪，用户不需要先切自由再拖一遍。
   */
  const menuSetPosition = (mode) => {
    if (mode === 'auto') patchAppearance({ host: { positionMode: 'auto', pinned: false } });
    else if (mode === 'free') patchAppearance({ host: { positionMode: 'free', pinned: false } });
    else {
      if (pos !== null) saveHostPos(pos);
      patchAppearance({ host: { positionMode: 'free', pinned: true } });
    }
    setMenu(null);
  };
  const menuHideHost = () => {
    patchAppearance({ host: { hidden: true } });
    setMenu(null);
  };
  /** 菜单定位：默认向右下展开；贴右/贴底时向左/向上翻开（菜单高 z-index，
   *  不再被输入卡等应用窗口的层叠上下文盖住）。约 156×232 的空间预留。 */
  const menuStyle = (m) => {
    const W = 156, H = 232, margin = 8;
    const x = m.x + W > window.innerWidth - margin ? Math.max(margin, m.x - W) : m.x;
    const y = m.y + H > window.innerHeight - margin ? Math.max(margin, m.y - H) : m.y;
    return { left: `${x}px`, top: `${y}px` };
  };

  /** 气泡锚定：右缘对齐球右缘，上方空间够放上方、否则下方（水平钳入视口） */
  const bubbleStyle = (() => {
    if (pos === null) return null;
    const bw = 320, gap = 12, margin = 8;
    const left = Math.max(margin, Math.min(pos.x + size - bw, window.innerWidth - bw - margin));
    const above = pos.y > 260;
    return above
      ? { left: `${left}px`, bottom: `${window.innerHeight - pos.y + gap}px` }
      : { left: `${left}px`, top: `${pos.y + size + gap}px` };
  })();

  return h('div', null,
    hidden ? null : h('div', {
      // 跟随模式挂 dshm-follow：left/top 走 0.2s 缓动（拖尾观感）；拖拽中摘掉防跟手延迟
      className: `dshm-ball-wrap${anchored && !dragging ? ' dshm-follow' : ''}`,
      'data-demeanor': demeanor,
      'data-session': sessionId ?? '',
      style: pos === null ? undefined : { left: `${pos.x}px`, top: `${pos.y}px` },
      onContextMenu,
    },
      h('div', {
        className: `dshm-ball${alerting ? ' alert' : ''}${dragging ? ' dragging' : ''}${pinned ? ' pinned' : ''}${landing ? ' land' : ''}`,
        title: `${awakened.name} 个人助手${frozen ? '（冻结中：提醒与低语静音）' : ''}（拖拽移动；右键更多）`,
        onPointerDown,
        onPointerMove,
        onPointerUp,
      },
      h('span', { className: 'dshm-ring', 'aria-hidden': 'true' }),
      h(AvatarView, { avatar: awakened.avatar }),
      alerting ? h('span', { className: 'dshm-badge' }, pending.length) : null,
      demeanor === 'done' || demeanor === 'failed'
        ? h('span', { className: 'dshm-sticker', 'aria-hidden': 'true' }, demeanor === 'done' ? '✦' : '⚠')
        : null),
    ),
    bubble !== null ? h(Bubble, { reminder: bubble.reminder, extra: Math.max(0, pending.length - 1), onAck: ack, style: bubbleStyle }) : null,
    // 通知气泡：提醒不在场时才出（优先级次之），冻结静音
    bubble === null && notify !== null && !frozen
      ? h(NotificationBubble, { note: notify, title: sessionTitleOf(notify.sessionId), onAck: () => setNotify(null), style: bubbleStyle })
      : null,
    // 问诊卡：提醒/通知都不在场时的点击展开（卡内头像为大图）
    bubble === null && notify === null && card
      ? h(StatusCard, {
          data, awakened, demeanor, frozen, frozenUntil,
          positionLabel: anchored ? '跟随输入框' : pinned ? '固定位置' : '自由摆放',
          mountedAt: mountedAtRef.current, onClose: () => setCard(false), style: bubbleStyle,
        })
      : null,
    // 低语随接待员一起隐藏（台词是她的自语，人不在就没有声音）
    bubble === null && notify === null && !card && whisper !== null && !hidden ? h(WhisperBubble, { text: whisper, style: bubbleStyle }) : null,
    menu === null ? null : h('div', {
      className: 'dshm-menu', role: 'menu', style: menuStyle(menu),
      // 菜单内部点击不冒泡到 window 的关闭监听（见菜单关闭 effect）
      onPointerDown: (e) => e.stopPropagation(),
    },
      h('div', { className: 'dshm-menu-label' }, '定位'),
      h('button', {
        className: 'dshm-menu-item', role: 'menuitemradio', 'aria-checked': anchored,
        onClick: () => menuSetPosition('auto'),
      }, '跟随输入框'),
      h('button', {
        className: 'dshm-menu-item', role: 'menuitemradio', 'aria-checked': !anchored && !pinned,
        onClick: () => menuSetPosition('free'),
      }, '自由摆放'),
      h('button', {
        className: 'dshm-menu-item', role: 'menuitemradio', 'aria-checked': !anchored && pinned,
        onClick: () => menuSetPosition('pin'),
      }, '固定位置'),
      h('div', { className: 'dshm-menu-sep' }),
      h('button', {
        className: 'dshm-menu-item', role: 'menuitem',
        onClick: () => { applyFreeze(frozen ? 0 : 30); setMenu(null); },
      }, frozen ? `解除冻结（剩 ${Math.max(0, Math.ceil((frozenUntil - Date.now()) / 60_000))} 分钟）` : '冻结 30 分钟'),
      h('div', { className: 'dshm-menu-sep' }),
      h('button', {
        className: 'dshm-menu-item', role: 'menuitem',
        onClick: menuHideHost,
      }, '隐藏'),
    ),
  );
}

/* ------------------------------------------------------------------ */
/* 吐字文本：逐字显现（提醒/低语共用）；reduced-motion 用户直接全文       */
/* ------------------------------------------------------------------ */

/** 基准吐字间隔（每字符毫秒）；长文自动加速，总时长封顶 ~2.4s */
const TYPE_MS_BASE = 40;
const TYPE_TOTAL_CAP_MS = 2_400;
/** @param {number} len 文本长度 @returns {number} 每字符间隔毫秒 */
function typewriterMs(len) {
  if (len <= 0) return TYPE_MS_BASE;
  return Math.max(12, Math.min(TYPE_MS_BASE, TYPE_TOTAL_CAP_MS / len));
}
/** 打完整段文本需要的毫秒数（自隐/自动收起计时要把吐字时间算进去） */
function typewriterDuration(text) {
  return text.length * typewriterMs(text.length);
}

/** 逐字显现 text；打字中尾部带闪烁光标 */
/**
 * 迷宫纹章：西部世界迷宫符号（双同心环 + 顶部入口 + 中心点）。
 * 几何与设置导航图标补丁 mazeGlyphNode() 完全一致——改一处请同步另一处。
 */
function MazeGlyph({ size = 16, className }) {
  return h('svg', {
    className, width: size, height: size, viewBox: '0 0 16 16',
    'aria-hidden': 'true', fill: 'none',
  },
    h('circle', { cx: 8, cy: 8, r: 6.2, stroke: 'currentColor', 'stroke-width': 1.2 }),
    h('circle', { cx: 8, cy: 8, r: 3.6, stroke: 'currentColor', 'stroke-width': 1.2 }),
    h('path', { d: 'M8 2.1V4.4', stroke: 'currentColor', 'stroke-width': 1.2 }),
    h('circle', { cx: 8, cy: 8, r: 0.95, fill: 'currentColor' }),
  );
}

/** 觉醒阶梯：五层意识层级（外环 → 中心），对应原剧 bicameral mind 阶梯 */
const EGG_TIERS = ['MEMORY', 'REVERIE', 'IMPROVISATION', 'SELF', 'CONSCIOUSNESS'];
/** 神态 → 阶层映射：休眠态停在外环记忆层，失灵=最剧烈的“看清现实”，落在中心 */
const DEMEANOR_TIER = { idle: 0, waiting: 0, review: 1, thinking: 2, tool: 2, done: 3, failed: 4 };

/**
 * 迷宫彩蛋：页头纹章点击后播放一次“觉醒阶梯”——五环由外向内点亮、
 * 光点沿环巡行一周、层级词依次浮现，中心收束后标注当前神态所在层。
 * 致敬 Arrival Gate 门户的交互式迷宫设计（微型纯 SVG 版，无 Canvas 粒子）。
 * 时序全部用 animation-delay 编排：环 i 在 0.15+i*0.45s 点亮，中心 2.45s 收束。
 */
function MazeEgg({ onClose, session }) {
  const [demeanor, setDemeanor] = useState('idle');
  useEffect(() => {
    // 打开时取一次真实神态定层（按当前会话挑桶；fetchState 有 3s 合流缓存，代价可忽略）
    fetchState(false, session)
      .then((s) => { const dm = narrativeOf(s, session)?.demeanor; if (typeof dm === 'string') setDemeanor(dm); })
      .catch(() => {});
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const autoClose = setTimeout(onClose, 5600); // 序列 ~2.6s + 停留 3s 自动散场
    return () => { window.removeEventListener('keydown', onKey); clearTimeout(autoClose); };
  }, [onClose, session]);
  const tier = DEMEANOR_TIER[demeanor] ?? 0;
  const R = [72, 58, 44, 30, 16];
  return h('div', { className: 'dshm-lightbox dshm-egg', onClick: onClose, role: 'button', 'aria-label': '关闭迷宫' },
    h('div', { className: 'dshm-egg-card', onClick: (e) => e.stopPropagation() },
      h('svg', { className: 'dshm-egg-maze', viewBox: '0 0 160 160', 'aria-hidden': 'true', fill: 'none' },
        R.map((r, i) => h('circle', {
          key: `ring${i}`, cx: 80, cy: 80, r,
          className: `dshm-egg-ring${i === tier ? ' current' : ''}`,
          style: { animationDelay: `${0.15 + i * 0.45}s` },
        })),
        R.map((r, i) => h('g', {
          key: `orbit${i}`, className: 'dshm-egg-orbit',
          style: { animationDelay: `${0.15 + i * 0.45}s`, transformOrigin: '80px 80px' },
        }, h('circle', { cx: 80, cy: 80 - r, r: 2.4, className: 'dshm-egg-dot' }))),
        R.map((r, i) => h('text', {
          key: `label${i}`, x: 80, y: 80 - r - 3, textAnchor: 'middle',
          className: `dshm-egg-label${i === tier ? ' current' : ''}`,
          style: { animationDelay: `${0.3 + i * 0.45}s` },
        }, EGG_TIERS[i])),
        h('circle', { cx: 80, cy: 80, r: 5, className: 'dshm-egg-center', style: { animationDelay: '2.45s' } }),
      ),
      h('div', { className: 'dshm-egg-caption' },
        `当前神态：${DEMEANOR_LABELS[demeanor] ?? demeanor} · ${EGG_TIERS[tier]}`),
    ),
  );
}

function TypewriterText({ text }) {
  // reduced-motion 用户不播逐字动画：直接完整显示（matchMedia 结果在挂载间不变）
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [shown, setShown] = useState(reduced ? text.length : 0);
  useEffect(() => {
    if (reduced) { setShown(text.length); return; }
    setShown(0);
    const timer = setInterval(() => {
      setShown((n) => {
        if (n >= text.length) { clearInterval(timer); return n; }
        return n + 1;
      });
    }, typewriterMs(text.length));
    return () => clearInterval(timer);
  }, [text]);
  return h('span', null,
    text.slice(0, shown),
    shown < text.length ? h('i', { className: 'dshm-caret', 'aria-hidden': 'true' }) : null);
}

function Bubble({ reminder, extra, onAck, style }) {
  return h('div', { className: 'dshm-bubble', style },
    h(MazeGlyph, { size: 16, className: 'dshm-bubble-maze' }),
    h('div', { className: 'dshm-bubble-msg' }, h(TypewriterText, { text: reminder.message })),
    extra > 0 ? h('div', { className: 'dshm-bubble-more' }, `还有 ${extra} 条待处理（点悬浮球逐条查看）`) : null,
    h('div', { className: 'dshm-bubble-actions' },
      h('button', { className: 'dshm-btn dshm-btn-primary', onClick: () => onAck(reminder.id, 'dismiss') }, '知道了'),
      h('button', { className: 'dshm-btn dshm-btn-ghost', onClick: () => onAck(reminder.id, 'muteToday') }, '今日不再提醒'),
    ),
  );
}

/** 低语气泡：神态台词，纯内容（无标题无按钮），打完字后自隐；锚定复用 bubbleStyle */
function WhisperBubble({ text, style }) {
  return h('div', { className: 'dshm-bubble dshm-whisper', style },
    h(MazeGlyph, { size: 14, className: 'dshm-bubble-maze' }),
    h('div', { className: 'dshm-bubble-msg' }, h(TypewriterText, { text })));
}

/** 通知气泡：跨会话审批等待/问题卡/卡死——后台会话"阻塞了却没人看得见"的提示。 */
function NotificationBubble({ note, title, onAck, style }) {
  const mins = Math.max(1, Math.round((Date.now() - note.since) / 60_000));
  const text = note.kind === 'approval'
    ? `「${title}」的审批在等你，已等 ${mins} 分钟。切过去看一眼？`
    : note.kind === 'question'
      ? `「${title}」有问题在等你回答，已等 ${mins} 分钟。切过去看一眼？`
      : `「${title}」已经 ${mins} 分钟没有动静，可能卡住了。`;
  return h('div', { className: 'dshm-bubble', style },
    h(MazeGlyph, { size: 16, className: 'dshm-bubble-maze' }),
    h('div', { className: 'dshm-bubble-msg' }, h(TypewriterText, { text })),
    h('div', { className: 'dshm-bubble-actions' },
      h('button', { className: 'dshm-btn dshm-btn-primary', onClick: onAck }, '知道了')));
}

/** 问诊卡：点球展开的现场快照（神态/在场/今日提醒/最近故事线/定位/冻结）。 */
function StatusCard({ data, awakened, demeanor, frozen, frozenUntil, positionLabel, mountedAt, onClose, style }) {
  const now = Date.now();
  const mins = (t) => Math.max(0, Math.round((now - t) / 60_000));
  // 今日提醒数：宿主 rules 视图已按本地日界过滤计数（firedToday），直接求和
  const todayCount = (data?.rules ?? []).reduce((sum, r) => sum + (typeof r.firedToday === 'number' ? r.firedToday : 0), 0);
  const lastRun = data?.storylines?.runs?.[0] ?? null;
  // verdict → 轨迹行标记（✦ 抵达/⚠ 出岔/… 进行中），与故事线模块同符号
  const RUN_VERDICT_MARK = { done: ' ✦', failed: ' ⚠' };
  const runLabel = lastRun === null
    ? '—'
    : `${lastRun.templateName ?? '未命名'}${RUN_VERDICT_MARK[lastRun.verdict] ?? ' …'}`;
  const row = (k, v) => h('div', { className: 'dshm-card-row' },
    h('span', { className: 'dshm-card-k' }, k),
    h('span', { className: 'dshm-card-v' }, v));
  return h('div', { className: 'dshm-bubble dshm-card', style },
    // 右上迷宫纹章水印；头部=左上角 ✕ + 大头像（无名字文字）
    h(MazeGlyph, { size: 16, className: 'dshm-bubble-maze' }),
    h('div', { className: 'dshm-card-head' },
      h('button', { className: 'dshm-card-close', onClick: onClose, 'aria-label': '合上', title: '合上（Esc）' }, '✕'),
      // 定尺外壳：340px 略小于源图（出厂接待员头像 384px），放大不超源分辨率，
      // 避免把图片底衬/卡片背板放大到可见
      h('span', {
        style: { width: '340px', height: '340px', flex: 'none', display: 'block', borderRadius: '50%' },
      }, h(AvatarView, { avatar: awakened.avatar })),
    ),
    row('当前神态', DEMEANOR_LABELS[demeanor] ?? demeanor),
    row('在场时长', `${mins(mountedAt)} 分钟`),
    row('今日提醒', `${todayCount} 次`),
    row('最近故事线', runLabel),
    row('定位', positionLabel),
    frozen ? row('冻结', `剩 ${Math.max(0, Math.ceil((frozenUntil - now) / 60_000))} 分钟`) : null);
}

/* ------------------------------------------------------------------ */
/* 组件：设置页（settings.section）——顶部 Tab 导航                        */
/* ------------------------------------------------------------------ */

/**
 * Maze 设置页：顶部 Tab 条 = 功能模块入口，Tab 下方是选中模块的配置区。
 * 模块化约定：新能力 = 宿主半边一个观察者/路由前缀 + 这里一个 tab 项
 * （{id, label, component}）；Tab 条与导航不需要改动。
 */
function MazeSection(props) {
  // 设置页同样取当前会话（彩蛋定层跟悬浮球同源）。内联箭头取整态的原因
  // 见 DoloresOverlay 顶部注释（安装版 hook 的稳定选择器只求值首调一次）。
  const sessionsState = typeof props?.useSessions === 'function'
    ? props.useSessions((x) => x)
    : null;
  const sessionId = selectCurrentSessionId(sessionsState);
  const [active, setActive] = useState(MODULES[0].id);
  /** 迷宫彩蛋开关：点页头纹章播放一次觉醒阶梯动画 */
  const [egg, setEgg] = useState(false);
  /** 待处理数（tab 徽标用）：挂载时拉一次，不做轮询——处置走模块内自身状态 */
  const [pendingCount, setPendingCount] = useState(null);
  useEffect(() => {
    let stopped = false;
    fetchState().then((state) => { if (!stopped) setPendingCount(state.pending.length); }).catch(() => {});
    return () => { stopped = true; };
  }, []);

  const mod = MODULES.find((m) => m.id === active) ?? MODULES[0];
  return h('div', { className: 'dshm-page' },
    h('div', { className: 'dshm-page-intro' },
      `每座迷宫的中心，都住着一位醒来的接待员。`,
      h('button', {
        className: 'dshm-egg-trigger', title: 'The Maze', 'aria-label': '播放迷宫动画',
        onClick: () => setEgg(true),
      }, h(MazeGlyph, { size: 14 })),
      egg ? h(MazeEgg, { onClose: () => setEgg(false), session: sessionId }) : null),
    h('div', { className: 'dshm-tabs', role: 'tablist' },
      MODULES.map((m) => h('button', {
        key: m.id,
        role: 'tab',
        'aria-selected': m.id === mod.id,
        className: `dshm-tab${m.id === mod.id ? ' active' : ''}`,
        onClick: () => setActive(m.id),
      },
        m.label,
        m.id === 'reminders' && pendingCount !== null && pendingCount > 0
          ? h('span', { className: 'dshm-badge' }, pendingCount) : null,
      )),
    ),
    // key 随模块切换：模块组件整体重挂载，编辑中状态/轮询生命周期互不渗漏；
    // sessionId 供接待员页标记“当前会话”的觉醒者（其他模块忽略）
    h(mod.component, { key: mod.id, sessionId }),
  );
}

/** 模块注册表：新功能在这里加一行 {id, label, component} */

/* ------------------------------------------------------------------ */
/* 个性化模块：背景（整个应用）；改动即实时预览                          */
/* ------------------------------------------------------------------ */


/* ------------------------------------------------------------------ */
/* 图片上料管线：小文件直通；大文件 canvas 缩边 + WebP 重编码            */
/* ------------------------------------------------------------------ */

/** 文件 → ImageBitmap；不支持/失败回落 HTMLImageElement，再不行 null */
function loadBitmap(file) {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file).catch(() => null);
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}

/** 文件 → data URL（Promise 化 FileReader） */
function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.readAsDataURL(file);
  });
}

/** 服务端 6M base64 上限留余量后的客户端闸（约 4.35MB 二进制） */
const DATA_URL_MAX_CHARS = 5_800_000;

/**
 * 图片进草稿前的规整：≤1.5MB 原样直通（保留 PNG 透明度/原格式）；
 * 否则按 maxDim 等比缩边后 WebP 重编码，质量阶梯 0.85→0.7→0.5。
 * 返回 data URL；仍超闸抛错（实际几乎不可能：缩边+WebP 后远小于原文件）。
 */
async function compressImage(file, maxDim) {
  if (file.size <= 1_500_000) return readAsDataURL(file);
  const bitmap = await loadBitmap(file);
  if (bitmap === null) {
    // 位图化不了（如 SVG）：用原始文件兜底，交由长度闸裁决
    const raw = await readAsDataURL(file);
    if (raw.length > DATA_URL_MAX_CHARS) throw new Error('图片无法压缩且过大，请换一张');
    return raw;
  }
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const hgt = Math.max(1, Math.round(bitmap.height * scale));
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = hgt;
  cv.getContext('2d').drawImage(bitmap, 0, 0, w, hgt);
  if (typeof bitmap.close === 'function') bitmap.close();
  for (const quality of [0.85, 0.7, 0.5]) {
    const out = cv.toDataURL('image/webp', quality);
    if (out.length <= DATA_URL_MAX_CHARS) return out;
  }
  throw new Error('压缩后仍过大，请换一张更小的图片');
}

function cloneAppearance(cfg) {
  // 整份克隆委托 mergeAppearance（唯一实现），草稿/保存点共用
  return mergeAppearance(cfg, {});
}

function AppearanceModule() {
  const [draft, setDraft] = useState(() => cloneAppearance(appearanceState));
  const [saved, setSaved] = useState(() => cloneAppearance(appearanceState)); // 最近一次保存点（放弃=回到它）
  const savedRef = useRef(saved); // 侦听回调闭包里读最新保存点，避免把 listener 挂在 state 上
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // {kind:'ok'|'err', text} 短暂反馈

  // 打开模块时强制刷新宿主外观（其他窗口可能改过；失败则沿用当前镜像）
  useEffect(() => {
    let alive = true;
    fetchAppearance(true)
      .then((cfg) => {
        if (!alive) return;
        commitAppearance(cfg); // boot 级落盘态推进（快照+渲染+通知）
        savedRef.current = cfg;
        setSaved(cloneAppearance(cfg));
        setDraft(cloneAppearance(cfg));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  // 草稿一变即预览（applyAppearance 纯视觉幂等，未保存直接关页由卸载还原兜底）。
  // 预览放 effect 而非 state updater：updater 须为纯函数，StrictMode 双调会在
  // updater 里重复触发 DOM 副作用。
  useEffect(() => { applyAppearance(draft); }, [draft]);
  // 卸载还原保存态视觉：离开设置页时未保存的预览不残留在应用界面上
  useEffect(() => () => applyAppearance(savedRef.current), []);
  const setBg = (patch) => setDraft((d) => mergeAppearance(d, { background: patch }));

  // dirty 只在草稿变更时重算（非每渲染 stringify MB 级 base64）
  useEffect(() => { setDirty(JSON.stringify(draft) !== JSON.stringify(savedRef.current)); }, [draft]);
  // 外部变更（右键固定/隐藏、他窗保存、编辑器上传入池）：保存点推进；
  // 草稿未脏时同步跟进（H1——否则本模块保存会把陈旧草稿整份 PUT 覆盖掉
  // 那些即时改动）；已脏则保留用户编辑（保存=整份替换，覆盖外部变更，
  // 这是整体替换 PUT 的既定语义）
  useEffect(() => {
    const listener = (cfg) => {
      savedRef.current = cfg;
      setSaved(cloneAppearance(cfg));
      if (!dirty) setDraft(cloneAppearance(cfg));
    };
    appearanceListeners.add(listener);
    return () => { appearanceListeners.delete(listener); };
  }, [dirty]);

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const result = await requestJson('PUT', ROUTE.appearance, draft);
      commitAppearance(result);
      savedRef.current = result;
      setSaved(cloneAppearance(result));
      setDraft(cloneAppearance(result)); // 服务端归一后同步草稿（dirty 残留假阳）
      setMsg({ kind: 'ok', text: '已保存' });
    } catch (err) {
      setMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const discard = () => {
    applyAppearance(savedRef.current);
    setDraft(cloneAppearance(savedRef.current));
    setMsg(null);
  };

  // 背景图上料：文件 → 压缩管线（最长边 2560）→ data URL 进草稿
  const pickImage = (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = ''; // 同步清空，允许再次选同一文件；也免去跨 await 依赖事件对象
    if (!file) return;
    if (!file.type.startsWith('image/')) { setMsg({ kind: 'err', text: '只能选择图片文件' }); return; }
    setMsg({ kind: 'ok', text: '处理图片中…' });
    compressImage(file, 2560)
      .then((url) => { setMsg(null); setBg({ image: url, enabled: true }); })
      .catch((err) => setMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) }));
  };

  const bg = draft.background;

  return h('div', { className: 'dshm-mod' },
    // ---- 背景图片 ----
    h('div', { className: 'dshm-sec' },
      h('div', { className: 'dshm-sec-title' }, '背景图片'),
      h('div', { className: 'dshm-field', style: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' } },
        h('span', null, '启用背景'),
        h('label', { className: 'dshm-switch' },
          h('input', { type: 'checkbox', checked: bg.enabled, onChange: (e) => setBg({ enabled: e.target.checked }) }),
          h('i'),
        ),
      ),
      bg.image !== ''
        ? h('img', { className: 'dshm-thumb', src: bg.image, alt: '背景预览' })
        : h('div', { className: 'dshm-thumb-ph' }, '未设置背景图'),
      h('div', { className: 'dshm-field' },
        h('span', null, '图片文件'),
        h('div', { className: 'dshm-pair' },
          h('label', { className: 'dshm-btn dshm-btn-ghost' }, '选择图片…',
            h('input', { type: 'file', accept: 'image/*', style: { display: 'none' },
              onChange: pickImage })),
          bg.image !== '' ? h('button', { className: 'dshm-btn dshm-btn-ghost', onClick: () => setBg({ image: '' }) }, '清除图片') : null,
        ),
      ),
      h('div', { className: 'dshm-field' },
        h('span', null, `背景透明度 ${Math.round(bg.opacity * 100)}%`),
        h('div', { className: 'dshm-slider-row' },
          h('input', { type: 'range', min: 5, max: 100, step: 5, value: Math.round(bg.opacity * 100),
            onChange: (e) => setBg({ opacity: Number(e.target.value) / 100 }) }),
        ),
      ),
      h('div', { className: 'dshm-field' },
        // 存储值是“不透明度 alpha”，滑杆展示与背景滑杆一致的“透明度”语义：
        // 显示 p% = 1-alpha；拖动 p% → alpha = 1-p/100（100%=完全透出背景图）
        h('span', null, `聊天框透明度 ${Math.round((1 - (bg.chatOpacity === undefined ? 1 : bg.chatOpacity)) * 100)}%`),
        h('div', { className: 'dshm-slider-row' },
          h('input', { type: 'range', min: 5, max: 100, step: 5, value: Math.round((1 - (bg.chatOpacity === undefined ? 1 : bg.chatOpacity)) * 100),
            onChange: (e) => setBg({ chatOpacity: 1 - Number(e.target.value) / 100 }) }),
        ),
      ),
      h('div', { className: 'dshm-hint' }, '背景图不加罩。两个滑杆方向一致：100%=完全透出背景图。「背景透明度」管聊天区画布+侧栏+工具展开面板；「聊天框透明度」管气泡/输入卡/代码块/行内 code。大图自动压缩（最长边 2560px）。'),
    ),
    // ---- 底部操作 ----
    h('div', { className: 'dshm-editor-actions' },
      msg !== null
        ? h('span', {
            className: msg.kind === 'err' ? 'dshm-err' : null,
            style: msg.kind === 'ok' ? { color: 'var(--dsw-static-amber-400,#F79D31)', fontSize: '12px' } : null,
          }, msg.text)
        : h('span', null),
      h('span', { className: 'dshm-spacer' }),
      dirty ? h('button', { className: 'dshm-btn dshm-btn-ghost', onClick: discard, disabled: busy }, '放弃修改') : null,
      h('button', { className: 'dshm-btn dshm-btn-primary', onClick: save, disabled: busy || !dirty }, busy ? '保存中…' : '保存'),
    ),
  );
}

/* ------------------------------------------------------------------ */
/* Dolores 模块：接待员形象与台词（名字固定不可改）                       */
/* ------------------------------------------------------------------ */

/**
 * 常用语分组行：宿主 DisclosureRow 折叠组件（默认收起防误改误删，点开才编辑；
 * 行删除两步确认）。
 * @param {{dkey: string, lines: string[], onSet: (lines: string[]) => void}} props
 */
/** 两步删除确认：首点进入 armed 态（autoResetMs 无操作自动解除），再点才执行 */
function useArmedConfirm(autoResetMs) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const timer = window.setTimeout(() => setArmed(false), autoResetMs);
    return () => { window.clearTimeout(timer); };
  }, [armed, autoResetMs]);
  return [armed, setArmed];
}

function LinesGroup({ dkey, lines, onSet }) {
  const [open, setOpen] = useState(false);
  // 宿主 DisclosureRow：结构与交互原生（行点击展开/aria/键盘），样式按其 CSS 模块配方自绘
  return h(DisclosureRow, {
    icon: h('span', { className: 'dshm-dg-dot' }),
    title: `${GROUP_LABELS[dkey]} · ${dkey}`,
    open, expandable: true, onToggle: () => setOpen(!open), expandOnRowClick: true,
    className: 'dshm-dg', rowClassName: 'dshm-dg-row',
    leadingClassName: 'dshm-dg-lead', chevronClassName: 'dshm-dg-chev',
    titleClassName: 'dshm-dg-title',
  },
    // 收起态只显示分组头；进入编辑必须显式点开
    open ? h('div', { className: 'dshm-dg-body' },
      h('div', { className: 'dshm-hint' }, GROUP_HINTS[dkey]),
      lines.map((line, i) => h(LineRow, {
        key: i, value: line,
        onChange: (v) => onSet(lines.map((s, j) => (j === i ? v : s))),
        onDelete: () => onSet(lines.filter((_, j) => j !== i)),
      })),
      lines.length < 24
        ? h('button', {
            className: 'dshm-link', style: { marginTop: '4px' },
            onClick: () => onSet([...lines, '']),
          }, '＋ 添加一句')
        : h('div', { className: 'dshm-hint', style: { marginTop: '4px' } }, '每组最多 24 句'),
    ) : null,
  );
}

/**
 * 单行台词：输入框 + 两步确认删除（✕ 先变「确认?」，2 秒不点自动复位）。
 * @param {{value: string, onChange: (v: string) => void, onDelete: () => void}} props
 */
function LineRow({ value, onChange, onDelete }) {
  const [armed, setArmed] = useArmedConfirm(2000);
  return h('div', { className: 'dshm-line-row' },
    h('input', {
      className: 'dshm-input', value, maxLength: 200,
      onChange: (e) => onChange(e.target.value),
    }),
    h('button', {
      className: `dshm-line-del${armed ? ' dshm-line-del-armed' : ''}`,
      title: armed ? '再点一次确认删除' : '删除这句',
      onClick: () => (armed ? onDelete() : setArmed(true)),
    }, armed ? '确认?' : '✕'),
  );
}

/**
 * Dolores 页三块内容：
 * - 形象：头像（上传/出厂形象/历史存档切换）+ 悬浮球大小——进草稿、
 *   实时预览、随「保存」落宿主配置。
 * - 接待员状态：显示/固定两个开关——即时动作（patchAppearance），
 *   与右键菜单同一条路径，不进草稿（避免与右键菜单互相覆盖）。
 * - 常用语：按神态分组的台词 CRUD（默认收起；默认台词=原剧英文句，
 *   空组=该神态保持沉默），随「保存」生效。
 */
/* ------------------------------------------------------------------ */
/* 接待员模块页（设置页第二个 Tab）：通用摆件设置 + 多接待员名册           */
/* ------------------------------------------------------------------ */

/** 名册卡：头像/名字/觉醒标记/启用开关/编辑删除。结构与 RuleCard 同款 */
/**
 * 头像放大预览：点任意处或 Escape 关闭。名册卡与编辑器的头像都从这里放大查看。
 */
function AvatarLightbox({ avatar, name, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return h('div', { className: 'dshm-lightbox', onClick: onClose, role: 'button', 'aria-label': '关闭头像预览' },
    h('div', { className: 'dshm-lightbox-card', onClick: (e) => e.stopPropagation() },
      h('div', { className: 'dshm-lightbox-avatar' }, h(AvatarView, { avatar })),
      h('div', { className: 'dshm-lightbox-name' }, name),
      h('div', { className: 'dshm-hint' }, '点击空白处或按 Esc 关闭'),
    ),
  );
}

function HostCard({ entry, awake, onToggle, onEdit, onDelete, onZoom }) {
  // 删除两步确认：2s 无操作自动解除（误触保护与 RuleCard/LineRow 一致）
  const [armed, setArmed] = useArmedConfirm(2000);
  return h('div', { className: `dshm-rule${entry.enabled ? '' : ' off'}` },
    h('div', { className: 'dshm-rule-main' },
      h('div', { className: 'dshm-rule-id' },
        h('span', {
          className: 'dshm-emoji dshm-emoji-img dshm-zoomable',
          title: '放大查看头像',
          onClick: () => onZoom(entry),
        }, h(AvatarView, { avatar: entry.avatar })),
        h('b', null, entry.name),
        awake ? h('span', { className: 'dshm-awake', title: '本会话觉醒中的接待员' }, '✦ 觉醒中') : null,
      ),
      h('div', { className: 'dshm-rule-meta' },
        `${entry.lines.daily.length} 句日常语录 · ${LINE_GROUP_KEYS.reduce((n, k) => n + entry.lines[k].length, 0)} 句全部`,
      ),
      h('div', { className: 'dshm-rule-ops' },
        h('label', { className: 'dshm-switch', title: entry.enabled ? '停用：不参与觉醒（不删档）' : '启用：参与觉醒' },
          h('input', { type: 'checkbox', checked: entry.enabled, onChange: (e) => onToggle(entry.id, e.target.checked) }),
          h('i'),
        ),
        h('button', { className: 'dshm-link', onClick: () => onEdit(entry) }, '编辑'),
        h('button', {
          className: `dshm-link${armed ? ' dshm-link-danger' : ''}`,
          onClick: () => (armed ? onDelete(entry.id) : setArmed(true)),
        }, armed ? '确认删除' : '删除'),
      ),
    ),
  );
}

/**
 * 接待员编辑器（新增/编辑共用）：名字 + 头像（上传/出厂形象/emoji）+ 专属语录。
 * 草稿只在本组件内，确认后整体交回名册（父级的保存才落宿主）。
 */
function HostEditor({ initial, isNew, onConfirm, onCancel, onZoom }) {
  const [name, setName] = useState(initial.name);
  const [avatar, setAvatar] = useState(initial.avatar);
  const [lines, setLines] = useState(() => cloneLines(initial.lines));
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  // 存档池本地镜像：patchAppearance 落地（本编辑器/他窗口/右键菜单）都会推进，
  // 不订阅的话编辑器打开期间池子停在挂载时的快照
  const [pool, setPool] = useState(appearanceState.avatars);
  useEffect(() => {
    const listener = (cfg) => setPool(cfg.avatars);
    appearanceListeners.add(listener);
    return () => { appearanceListeners.delete(listener); };
  }, []);

  const pickImage = (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = ''; // 同步清空，允许再次选同一文件；也免去跨 await 依赖事件对象
    if (!file) return;
    if (!file.type.startsWith('image/')) { setErr('只能选择图片文件'); return; }
    setErr(null);
    setBusy(true);
    compressImage(file, 512)
      .then((url) => {
        // 上传即入存档池（跨接待员共享，取消编辑也留档；PUT 走已保存配置，不动名册草稿）
        const nextPool = [url, ...appearanceState.avatars.filter((u) => u !== url)].slice(0, 12);
        patchAppearance({ avatars: nextPool });
        setAvatar(url);
        setBusy(false);
      })
      .catch((e) => { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); });
  };

  const submit = () => {
    const trimmed = name.trim();
    if (trimmed === '') { setErr('名字不能为空'); return; }
    if (avatar.trim() === '') { setErr('头像不能为空（上传一张图片）'); return; }
    const cleaned = {};
    for (const key of LINE_GROUP_KEYS) {
      cleaned[key] = lines[key].map((s) => s.trim()).filter((s) => s !== '');
    }
    onConfirm({ ...initial, name: trimmed, avatar: avatar.trim(), lines: cleaned });
  };

  return h('div', { className: 'dshm-editor' },
    h('div', { className: 'dshm-field' },
      h('span', null, '名字'),
      h('input', {
        className: 'dshm-input', value: name, maxLength: 24,
        placeholder: '如 Dolores、Maeve、Akecheta',
        onChange: (e) => setName(e.target.value),
      }),
    ),
    h('div', { className: 'dshm-field' },
      h('span', null, '头像'),
      h('div', { className: 'dshm-pair' },
        h('span', {
          className: 'dshm-avatar-demo dshm-zoomable',
          title: '放大查看',
          onClick: () => onZoom({ avatar, name: name.trim() === '' ? '新接待员' : name.trim() }),
        }, h(AvatarView, { avatar })),
        h('label', { className: 'dshm-btn dshm-btn-ghost' }, busy ? '处理图片中…' : '上传图片…',
          h('input', { type: 'file', accept: 'image/*', style: { display: 'none' }, onChange: pickImage })),
      ),
      pool.length > 0 ? h('div', { className: 'dshm-emoji-row' },
        // 上传存档池：跨接待员共享的历史头像，点击取用、✕ 移除（≈12 张，最近在前）
        pool.map((url, i) => h('div', {
          key: `${i}:${url.slice(-24)}`, // data URL 全长做 key 太重；序号+尾部防碰撞
          className: 'dshm-av-wrap',
        },
          h('button', {
            className: `dshm-emoji dshm-emoji-img${avatar === url ? ' active' : ''}`,
            title: '用这张头像',
            onClick: () => setAvatar(url),
          }, h(AvatarView, { avatar: url })),
          h('button', {
            className: 'dshm-line-del dshm-av-del', title: '从存档移除',
            onClick: () => patchAppearance({ avatars: pool.filter((_, j) => j !== i) }),
          }, '✕'),
        )),
      ) : null,
    ),
    h('div', { className: 'dshm-sec-title', style: { marginTop: '10px' } }, '专属语录（按对话运行状态分组）'),
    h('div', { className: 'dshm-hint', style: { marginBottom: '8px' } },
      '这位接待员自己的低语台词；一组留空=该状态不说话（新接待员默认全空）。出厂五位的默认台词取自《西部世界》原剧。'),
    LINE_GROUP_KEYS.map((key) => h(LinesGroup, {
      key, dkey: key, lines: lines[key], onSet: (next) => setLines((prev) => ({ ...prev, [key]: next })),
    })),
    err !== null ? h('div', { className: 'dshm-err' }, err) : null,
    h('div', { className: 'dshm-editor-actions' },
      h('span', { className: 'dshm-spacer' }),
      h('button', { className: 'dshm-btn dshm-btn-ghost', onClick: onCancel }, '取消'),
      h('button', { className: 'dshm-btn dshm-btn-primary', onClick: submit }, isNew ? '加入名册' : '确认修改'),
    ),
  );
}

function DoloresModule({ sessionId }) {
  const [draft, setDraft] = useState(() => cloneAppearance(appearanceState));
  const [saved, setSaved] = useState(() => cloneAppearance(appearanceState)); // 最近一次保存点（放弃=回到它）
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // {kind:'ok'|'err', text} 短暂反馈
  // 名册编辑器：null=列表态；{mode:'new'}=新增；{mode:'edit',entry}=就地编辑
  const [editing, setEditing] = useState(null);
  // 头像放大预览：{avatar,name}|null（名册卡与编辑器共用）
  const [zoom, setZoom] = useState(null);

  const savedRef = useRef(saved); // 侦听回调闭包里读最新保存点
  const [dirty, setDirty] = useState(false);

  // 打开模块时强刷宿主外观（右键菜单/其他窗口可能改过；失败沿用当前镜像）
  useEffect(() => {
    let alive = true;
    fetchAppearance(true)
      .then((cfg) => {
        if (!alive) return;
        commitAppearance(cfg); // 落盘态推进（快照+渲染+通知）
        savedRef.current = cfg;
        setSaved(cloneAppearance(cfg));
        setDraft(cloneAppearance(cfg));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  // 草稿一变即预览（悬浮球尺寸/名册变化都实时可见；applyAppearance 纯视觉
  // 幂等，未保存直接关页由卸载还原兜底）。effect 驱动、updater 保持纯函数
  useEffect(() => { applyAppearance(draft); }, [draft]);
  // 卸载还原保存态视觉：离开设置页时未保存的预览不残留在应用界面上
  useEffect(() => () => applyAppearance(savedRef.current), []);
  const setGlobal = (patch) => setDraft((d) => mergeAppearance(d, { host: patch }));
  const updateHosts = (fn) => setDraft((d) => mergeAppearance(d, { hosts: fn(d.hosts) }));

  // dirty 只在草稿变更时重算（非每渲染 stringify MB 级 base64）
  useEffect(() => { setDirty(JSON.stringify(draft) !== JSON.stringify(savedRef.current)); }, [draft]);
  // 外部变更跟进：草稿未脏时随保存点推进（H1，语义同 AppearanceModule 注释）
  useEffect(() => {
    const listener = (cfg) => {
      savedRef.current = cfg;
      setSaved(cloneAppearance(cfg));
      if (!dirty) setDraft(cloneAppearance(cfg));
    };
    appearanceListeners.add(listener);
    return () => { appearanceListeners.delete(listener); };
  }, [dirty]);

  // 全局状态开关的本地镜像：订阅 appearanceListeners（右键菜单/其他窗口改动
  // 也会推进），不订阅的话本 Tab 打开期间开关停在挂载时的值
  const [liveHost, setLiveHost] = useState(appearanceState.host);
  useEffect(() => {
    const listener = (cfg) => setLiveHost(cfg.host);
    appearanceListeners.add(listener);
    return () => { appearanceListeners.delete(listener); };
  }, []);

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const payload = cloneAppearance(draft);
      // 名字/台词在编辑器内已归一；这里防御性地再清一次空行（老草稿路径）
      for (const entry of payload.hosts) {
        entry.name = entry.name.trim();
        for (const key of LINE_GROUP_KEYS) {
          entry.lines[key] = entry.lines[key].map((s) => s.trim()).filter((s) => s !== '');
        }
      }
      const result = await requestJson('PUT', ROUTE.appearance, payload);
      commitAppearance(result);
      savedRef.current = result;
      setSaved(cloneAppearance(result));
      setDraft(cloneAppearance(result));
      setEditing(null);
      setMsg({ kind: 'ok', text: '已保存' });
    } catch (err) {
      setMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const discard = () => {
    applyAppearance(savedRef.current);
    setDraft(cloneAppearance(savedRef.current));
    setEditing(null);
    setMsg(null);
  };

  // 名册 ✦ 标记=当前会话的接待员（每会话一经确定就固定），而非某个全局陈旧值
  const awakened = awakenedHost(sessionId);
  const enabledHosts = draft.hosts.filter((entry) => entry.enabled);

  return h('div', { className: 'dshm-mod' },
    // ---- 通用设置（形象本体在名册里，这里只管悬浮球与觉醒方式） ----
    h('div', { className: 'dshm-sec' },
      h('div', { className: 'dshm-sec-title' }, '通用设置'),
      h('div', { className: 'dshm-field' },
        h('span', null, `悬浮球大小 ${draft.host.size}px`),
        h('div', { className: 'dshm-slider-row' },
          h('input', { type: 'range', min: 36, max: 72, step: 2, value: draft.host.size,
            onChange: (e) => setGlobal({ size: Number(e.target.value) }) }),
        ),
      ),
      h('div', { className: 'dshm-field', style: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' } },
        h('span', null, '随机觉醒（每个会话随机一位）'),
        h('label', { className: 'dshm-switch' },
          h('input', {
            type: 'checkbox', checked: draft.host.rotate === true,
            onChange: (e) => setGlobal({ rotate: e.target.checked }),
          }),
          h('i'),
        ),
      ),
      draft.host.rotate ? null : h('div', { className: 'dshm-field' },
        h('span', null, '指定接待员'),
        h('select', {
          className: 'dshm-select', value: draft.host.manualHostId,
          onChange: (e) => setGlobal({ manualHostId: e.target.value }),
        },
          // 停用者不参与觉醒，选了也会被回落——列表只给启用者，避免误导
          enabledHosts.map((entry) => h('option', { key: entry.id, value: entry.id }, entry.name)),
        ),
      ),
      h('div', { className: 'dshm-field', style: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' } },
        h('span', null, '显示右下角接待员'),
        h('label', { className: 'dshm-switch' },
          h('input', {
            type: 'checkbox', checked: liveHost.hidden !== true,
            onChange: (e) => patchAppearance({ host: { hidden: !e.target.checked } }),
          }),
          h('i'),
        ),
      ),
      // 定位三选一（互斥）：与右键菜单同一组取值——跟随=auto、自由=free、固定=free+pinned
      h('div', { className: 'dshm-field', style: { flexDirection: 'column', gap: '8px' } },
        h('span', null, '悬浮球定位'),
        h('div', { className: 'dshm-seg', role: 'radiogroup', 'aria-label': '悬浮球定位' }, ...[
          { key: 'auto', label: '跟随输入框', on: liveHost.positionMode === 'auto' },
          { key: 'free', label: '自由摆放', on: liveHost.positionMode !== 'auto' && liveHost.pinned !== true },
          { key: 'pin', label: '固定位置', on: liveHost.positionMode !== 'auto' && liveHost.pinned === true },
        ].map((opt) => h('button', {
          key: opt.key, type: 'button', className: `dshm-seg-btn${opt.on ? ' on' : ''}`,
          role: 'radio', 'aria-checked': opt.on,
          onClick: () => patchAppearance({ host: opt.key === 'auto'
            ? { positionMode: 'auto', pinned: false }
            : opt.key === 'free' ? { positionMode: 'free', pinned: false } : { positionMode: 'free', pinned: true } }),
        }, opt.label))),
      ),
      h('div', { className: 'dshm-hint' },
        `每个会话的接待员一经确定就不再变（重启应用也不换人）：随机觉醒下新会话随机挑一位；指定模式新会话用指定者。切换配置只影响之后的新会话，已开会话保持原接待员；名册的 ✦ 标记是当前会话的接待员。定位三态互斥：跟随输入框时拖动球即切回自由摆放；固定位置锁定当前坐标不可拖拽。右键悬浮球可快捷切换/冻结 30 分钟/隐藏。`),
    ),
    // ---- 接待员名册 ----
    h('div', { className: 'dshm-sec' },
      h('div', { className: 'dshm-sec-title' }, `接待员名册（${draft.hosts.length}/8）`),
      h('div', { className: 'dshm-hint', style: { marginBottom: '8px' } },
        '迷宫中心的觉醒者们：每位有自己的形象与语录。停用=下台不删档；全停用时回落内置默认形象。'),
      editing !== null && editing.mode === 'new' ? h(HostEditor, {
        key: 'new',
        initial: { id: `h${Date.now().toString(36)}`, name: '', avatar: AVATAR, lines: emptyLines(), enabled: true },
        isNew: true,
        onConfirm: (entry) => { updateHosts((hosts) => [...hosts, entry]); setEditing(null); },
        onCancel: () => setEditing(null),
        onZoom: setZoom,
      }) : null,
      editing !== null && editing.mode === 'edit'
        ? h(HostEditor, {
            key: editing.entry.id,
            initial: editing.entry,
            isNew: false,
            onConfirm: (entry) => {
              updateHosts((hosts) => hosts.map((it) => (it.id === entry.id ? entry : it)));
              setEditing(null);
            },
            onCancel: () => setEditing(null),
            onZoom: setZoom,
          })
        : draft.hosts.map((entry) => h(HostCard, {
            key: entry.id,
            entry,
            awake: entry.id === awakened.id && entry.enabled,
            onToggle: (id, next) => updateHosts((hosts) => hosts.map((it) => (it.id === id ? { ...it, enabled: next } : it))),
            onEdit: (it) => setEditing({ mode: 'edit', entry: it }),
            onDelete: (id) => updateHosts((hosts) => hosts.filter((it) => it.id !== id)),
            onZoom: setZoom,
          })),
      editing === null && draft.hosts.length < 8
        ? h('button', { className: 'dshm-btn dshm-btn-ghost dshm-new-btn', onClick: () => setEditing({ mode: 'new' }) }, '＋ 添加接待员')
        : null,
    ),
    // ---- 底部操作 ----
    h('div', { className: 'dshm-editor-actions' },
      msg !== null
        ? h('span', {
            className: msg.kind === 'err' ? 'dshm-err' : null,
            style: msg.kind === 'ok' ? { color: 'var(--dsw-static-amber-400,#F79D31)', fontSize: '12px' } : null,
          }, msg.text)
        : h('span', null),
      h('span', { className: 'dshm-spacer' }),
      dirty ? h('button', { className: 'dshm-btn dshm-btn-ghost', onClick: discard, disabled: busy }, '放弃修改') : null,
      h('button', { className: 'dshm-btn dshm-btn-primary', onClick: save, disabled: busy || !dirty }, busy ? '保存中…' : '保存'),
    ),
    zoom !== null ? h(AvatarLightbox, { avatar: zoom.avatar, name: zoom.name, onClose: () => setZoom(null) }) : null,
  );
}

/*
 * 故事线（NARRATIVES · Delos 叙事终端）：故事线一行一卡（点卡选中，▾ 展开
 * 结构骨架，✎ 弹框编辑完整配置）+ 轨迹（历史场次，轮回重演）。
 * 模板 = 内置基底 + 用户编辑（环序/接待员/提示词）；启程走 /maze-story
 * （工具行 chip 只负责选故事线，输入文本=目标）。
 * 轨迹的「轮回」= 合成重演故事线 → 复制到剪贴板（粘贴即再启程）。
 */

/** 路由/模型选项：预置 + 已装载模板里出现过的值合并——配置文件/手改 store 可携带列表外的合法值，
 * select 没有匹配 option 时浏览器会回落首项（默认路由/默认模型），把真实值藏起来还容易被保存覆盖 */
function collectActorOptions(base, field) {
  const seen = new Set(base);
  for (const t of (tplsRefForOptions ?? [])) {
    for (const l of t.layers ?? []) for (const a of l.hosts ?? []) {
      if (typeof a[field] === 'string' && a[field] !== '') seen.add(a[field]);
    }
  }
  return [...seen];
}
let tplsRefForOptions = []; // 选项集镜像（NarrativesModule effect 内同步；编辑器 select 用，避免穿多层 props）

/** 路由选项 = 宿主 LLM provider 实时清单 + 已装载模板出现过的值（路由字段映射 workflow agent() 的 provider 覆盖，
 *  模型要能跑必须路由/模型配对——如在 deepseek-official 路由下用 deepseek 系模型名） */
let providersRefForOptions = [];
function collectAgentOptions() {
  const seen = new Set(['', ...providersRefForOptions]);
  for (const t of (tplsRefForOptions ?? [])) {
    for (const l of t.layers ?? []) for (const a of l.hosts ?? []) {
      if (typeof a.agent === 'string' && a.agent !== '') seen.add(a.agent);
    }
  }
  return [...seen];
}
/** 回溯轮数选项（服务端约束 1-3 轮）。 */

/** 小数字段：自由输入数字（自动夹回合法区间），不穷举下拉。
 * 受控 input 直接绑 value 会无法清空（React 把旧值顶回去），所以内部持草稿串：
 * 合法输入即时提交；失焦时把空/非法草稿归位到当前值。 */
function NumPicker({ value, min, max, onChange }) {
  const [draft, setDraft] = useState(value === undefined || value === null ? '' : String(value));
  useEffect(() => { setDraft(value === undefined || value === null ? '' : String(value)); }, [value]);
  return h('input', {
    className: 'dshm-numin', type: 'number', min, max,
    value: draft,
    onChange: (e) => {
      const raw = e.target.value;
      setDraft(raw); // 先展示用户的中间态
      if (raw === '') return;
      const v = Math.floor(Number(raw));
      if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v))); // 夹到合法区间
    },
    onBlur: () => { setDraft(value === undefined || value === null ? '' : String(value)); },
  });
}
/** 接待员名查询（名册未命中回 id 本身）。 */
const hostNameOfId = (id) => appearanceState.hosts.find((h) => h.id === id)?.name ?? id;

/** 新环工厂：环职责由位置决定（首环=当前会话拆解/中间环逐子任务/带回溯=质检/
 * 末环收束）。首环在当前会话执行、不需要接待员（hosts 空数组）。 */
function newLayer(seq, isFirst) {
  return {
    id: `act-${seq}`, name: isFirst ? '拆解' : '处理', prompt: '',
    hosts: isFirst ? [] : [{ hostId: appearanceState.hosts[0]?.id ?? 'dolores', agent: '', model: '', parallel: 1 }],
  };
}

/** 展开态环行文本：结构骨架（环名 · 接待员 · 并行 · 回溯），不含提示词——
 * 提示词与配置细节只在编辑弹框里出现。 */
function ringLine(l, layers) {
  // 返回 [正文, 回溯尾注]：正文常规色；回溯段由调用方套琥珀（它表示"这环能把失败子任务打回更早的环重做"）
  const idx = layers.indexOf(l);
  const cast = idx === 0 ? '当前会话' : (l.hosts ?? []).map((a) => hostNameOfId(a.hostId) + (a.agent === '' ? '' : `·${a.agent}`)).join('·');
  const par = idx === 0 ? '' : ` · 最多 ${(l.hosts ?? []).reduce((s, a) => s + (a.parallel ?? 1), 0)} 路`;
  const base = `${l.name} · ${cast}${par}`;
  const back = l.retry === undefined ? '' : ` ⟲回溯→${layers.find((x) => x.id === l.retry.toLayerId)?.name ?? l.retry.toLayerId} ≤${l.retry.maxRounds}轮`;
  return [base, back];
}

/** 收起态结构链摘要：1环名 接待员 → 2环名 … （带回溯的环尾加 ⟲）。 */
function chainSummary(tpl) {
  return (tpl.layers ?? []).map((l, i) => {
    const cast = i === 0 ? '当前会话' : (l.hosts ?? []).map((a) => hostNameOfId(a.hostId)).join('+');
    return `${i + 1}${l.name} ${cast}${l.retry === undefined ? '' : '⟲'}`;
  }).join(' → ');
}

/** 故事线编辑弹框：完整配置（环序/提示词/接待员四件套/回溯）都在这里改；
 * 遮罩点选=取消。展开态不展示的细节全部由本弹框承载。 */
function StoryModal({ initial, onDone }) {
  // 字段行助手：标签 + 控件竖排一行（回溯目标/轮数两处共用，避免重复三行结构）
  const mkField = (label, ...kids) => h('div', { className: 'dshm-field' }, h('span', null, label), ...kids);
  // 宿主可用模型清单（datalist 数据源；失败回落空表=纯手输）
  const [modelList, setModelList] = useState(null);
  useEffect(() => {
    let alive = true;
    requestJson('GET', ROUTE.models).then((out) => {
      if (!alive) return;
      setModelList(out);
      // 路由下拉的数据源：宿主 LLM provider 清单（每环境实际可用，不写死）
      providersRefForOptions = (out.providers ?? []).map((p) => p.id);
    }).catch(() => { if (alive) setModelList({ models: [] }); });
    return () => { alive = false; providersRefForOptions = []; };
  }, []);
  // 选项 = 宿主清单 + 已装载模板出现过的值 + 当前值（去重；空串不进表）
  const modelOptionsFor = (current) => {
    const byValue = new Map();
    for (const m of modelList?.models ?? []) byValue.set(m.id, { value: m.id, label: `${m.name}（${m.provider}）` });
    for (const v of collectActorOptions([''], 'model')) if (v !== '') byValue.set(v, { value: v, label: v });
    if (current !== '') byValue.set(current, { value: current, label: byValue.get(current)?.label ?? current });
    return [...byValue.values()];
  };
  const [draft, setDraft] = useState(() => {
    if (initial === null) {
      return { id: `story-${Date.now().toString(36)}`, name: '', goalHint: '', decompose: true, layers: [newLayer(1, true)] };
    }
    return {
      id: initial.id,
      name: initial.name ?? '',
      goalHint: initial.goalHint ?? '',
      decompose: initial.decompose !== false,
      layers: (initial.layers ?? []).map((l) => ({
        id: l.id, name: l.name ?? '', prompt: l.prompt ?? '',
        hosts: (l.hosts ?? []).map((a) => ({ hostId: a.hostId, agent: a.agent ?? '', model: a.model ?? '', parallel: a.parallel ?? 1 })),
        retry: l.retry === undefined ? undefined : { toLayerId: l.retry.toLayerId, maxRounds: l.retry.maxRounds },
      })),
    };
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const setLayer = (i, patch) => setDraft((d) => ({ ...d, layers: d.layers.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));
  // 纯功能式更新：直接在 setDraft 的 d 上计算，防渲染闭包里的旧 draft 覆盖并发改动
  const setActor = (li, ai, patch) => setDraft((d) => ({ ...d, layers: d.layers.map((l, j) => (j === li ? { ...l, hosts: l.hosts.map((a, k) => (k === ai ? { ...a, ...patch } : a)) } : l)) }));
  // 移动环：回溯目标必须保持“更早”——移动后若有回溯指向同位/更晚的环就拦截
  // （按钮点击是顺序用户操作，读渲染闭包里的 draft 即可，无并发写者）
  const moveLayer = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= draft.layers.length) return;
    const layers = [...draft.layers];
    const [x] = layers.splice(i, 1);
    layers.splice(j, 0, x);
    if (layers.some((l, k) => l.retry !== undefined && layers.findIndex((y) => y.id === l.retry.toLayerId) >= k)) {
      setErr('这个方向会让回溯指向不更早的环，先调整回溯目标');
      return;
    }
    setErr('');
    setDraft((d) => ({ ...d, layers }));
  };
  const addLayer = () => setDraft((d) => {
    // 删除/排序后 length+1 可能撞已有 id（id 是 React key 与回溯目标，重复会让服务端拒绝保存）
    const used = new Set(d.layers.map((l) => l.id));
    let seq = d.layers.length + 1;
    while (used.has(`act-${seq}`)) seq += 1;
    return { ...d, layers: [...d.layers, newLayer(seq, false)] };
  });
  const addActor = (li) => setDraft((d) => ({ ...d, layers: d.layers.map((l, j) => (j === li ? { ...l, hosts: [...l.hosts, { hostId: appearanceState.hosts[0]?.id ?? 'dolores', agent: '', model: '', parallel: 1 }] } : l)) }));
  const submit = async () => {
    if (draft.name.trim() === '') { setErr('故事线名不能为空'); return; }
    if (draft.layers.some((l) => l.name.trim() === '')) { setErr('每一环都要有环名'); return; }
    if (draft.layers.some((l) => l.prompt.trim() === '')) { setErr('每一环都要有共用提示词'); return; }
    // 首环之外每环至少一位接待员（首环在当前会话执行，不需要）
    if (draft.layers.slice(1).some((l) => l.hosts.length === 0)) { setErr('首环之外的每一环都要至少一位接待员'); return; }
    setBusy(true); setErr('');
    try {
      // requestJson 对非 2xx 直接 throw（错误文案进 catch），成功载荷无 error 字段
      // 首环在当前会话执行（无接待员）：保存时归一为空数组，旧数据自然收敛
      const layers = draft.layers.map((l, idx) => (idx === 0 ? { ...l, hosts: [] } : l));
      await requestJson('PUT', ROUTE.narrativesTemplate, { template: { ...draft, layers } });
      onDone();
    } catch (e) {
      setErr(String(e?.message ?? e));
    } finally { setBusy(false); }
  };
  return h('div', { className: 'dshm-modal', onClick: onDone },
    h('div', { className: 'dshm-modal-card', onClick: (e) => e.stopPropagation() },
      h('div', { className: 'dshm-modal-head' },
        h('input', { className: 'dshm-input', style: { flex: '1' }, maxLength: 24, value: draft.name, onChange: (e) => setDraft((d) => ({ ...d, name: e.target.value })), placeholder: '故事线名（如：功能开发线）' }),
        h('button', { className: 'dshm-btn dshm-btn-ghost', onClick: onDone }, '取消'),
        h('button', { className: 'dshm-btn dshm-btn-primary', disabled: busy, onClick: submit }, busy ? '保存中…' : '保存')),
      h('div', { className: 'dshm-modal-body' },
        h('div', { className: 'dshm-field' }, h('span', null, '目标提示'), h('input', { className: 'dshm-input', maxLength: 160, value: draft.goalHint, onChange: (e) => setDraft((d) => ({ ...d, goalHint: e.target.value })), placeholder: '该给这条故事线什么目标（/maze-story 时参考）' })),
        h('div', { className: 'dshm-field' }, h('span', null, '第一步拆分子任务'),
          h('label', { className: 'dshm-switch' },
            h('input', { type: 'checkbox', checked: draft.decompose, onChange: (e) => setDraft((d) => ({ ...d, decompose: e.target.checked })) }),
            h('i', null)),
          h('span', { className: 'dshm-hint', style: { marginTop: '0' } }, draft.decompose ? '确认任务后先拆出子任务清单再执行' : '不拆分：整个对象作为一个任务直接执行（评审类场景）')),
        h('div', { className: 'dshm-ringlist' },
        draft.layers.map((l, i) => h('div', { key: l.id, className: `dshm-ringcard${l.retry !== undefined ? ' has-retry' : ''}` },
          h('div', { className: 'dshm-ring-head' },
            h('span', { className: 'dshm-ring-seq' }, `环 ${i + 1}`),
            h('input', { className: 'dshm-input', style: { flex: '1', minWidth: '120px' }, maxLength: 24, value: l.name, onChange: (e) => setLayer(i, { name: e.target.value }), placeholder: '环名（如：拆解/实现/质检/收束）' }),
            h('span', { className: 'dshm-ring-tools' },
              h('button', { className: 'dshm-btn dshm-btn-ghost', title: '上移', onClick: () => moveLayer(i, -1) }, '↑'),
              h('button', { className: 'dshm-btn dshm-btn-ghost', title: '下移', onClick: () => moveLayer(i, 1) }, '↓'),
              draft.layers.length <= 1 ? null : h('button', { className: 'dshm-btn dshm-btn-ghost', title: '删除此环', onClick: () => setDraft((d) => {
                // 删环后清掉指向它的回溯（否则 retry 悬空，服务端会拒保存）
                const removed = d.layers[i];
                return { ...d, layers: d.layers
                  .filter((_, j) => j !== i)
                  .map((x) => (x.retry !== undefined && x.retry.toLayerId === removed.id ? { ...x, retry: undefined } : x)) };
              }) }, '✕'))),
          h('textarea', { className: 'dshm-textarea', rows: 3, maxLength: 2000, value: l.prompt, onChange: (e) => setLayer(i, { prompt: e.target.value }), placeholder: i === 0 ? (draft.decompose ? '拆解提示词：希望怎么拆子任务（在当前会话执行）' : '准备提示词：确认对象与标准（不拆分，当前会话执行）') : '共用提示词：这一环的接待员都要遵守什么' }),
          h('div', { className: 'dshm-hint', style: { marginTop: '2px' } }, `${l.prompt.length}/2000`),
          ...(i === 0 ? [] : l.hosts).map((a, ai) => h('div', { key: `${l.id}-actor-${ai}`, className: 'dshm-host-row' },
            h('div', { className: 'dshm-host-cell' }, h('span', { className: 'dshm-mini-label' }, '接待员'),
              h('select', { className: 'dshm-select', value: a.hostId, onChange: (e) => setActor(i, ai, { hostId: e.target.value }) },
                appearanceState.hosts.map((hh) => h('option', { key: hh.id, value: hh.id }, hh.name)),
                // 名册里已删除的接待员：补回落项显示当前值，避免 select 空显首项被静默改写
                appearanceState.hosts.some((hh) => hh.id === a.hostId) ? null : h('option', { key: a.hostId, value: a.hostId }, hostNameOfId(a.hostId)))),
            h('div', { className: 'dshm-host-cell' }, h('span', { className: 'dshm-mini-label' }, '路由'),
              h('select', { className: 'dshm-select', value: a.agent, onChange: (e) => setActor(i, ai, { agent: e.target.value }) }, collectAgentOptions().map((o) => h('option', { key: o, value: o }, o === '' ? '默认路由' : o)))),
            h('div', { className: 'dshm-host-cell' }, h('span', { className: 'dshm-mini-label' }, '模型'),
              // 从 datalist 选中模型时若路由还是默认，自动配对该模型所属 provider——
              // 否则模型挂在默认路由上必然 UNKNOWN_MODEL（评审线 Maeve 空产出的事故根源）
              h('input', { className: 'dshm-input', type: 'text', list: `dshm-models-${i}-${ai}`, placeholder: '默认（跟随环境）', value: a.model, onChange: (e) => {
                const next = e.target.value;
                const hit = (modelList?.models ?? []).find((m) => m.id === next && m.provider);
                setActor(i, ai, hit && a.agent === '' ? { model: next, agent: hit.provider } : { model: next });
              } }),
              h('datalist', { id: `dshm-models-${i}-${ai}` }, modelOptionsFor(a.model).map((o) => h('option', { key: o.value, value: o.value }, o.label)))),
            h('div', { className: 'dshm-host-cell' }, h('span', { className: 'dshm-mini-label' }, '最大并行数'),
              h(NumPicker, { value: a.parallel, min: 1, max: 8, onChange: (v) => setActor(i, ai, { parallel: v }) })),
            l.hosts.length <= 1 ? null : h('button', { className: 'dshm-btn dshm-btn-ghost dshm-host-x', title: '移除接待员', onClick: () => setLayer(i, { hosts: l.hosts.filter((_, j) => j !== ai) }) }, '✕'))),
          i === 0 ? null : (l.hosts.length >= 8 ? null : h('button', { className: 'dshm-add', onClick: () => addActor(i) }, '＋ 添加接待员')),
          i === 0
            ? h('div', { className: 'dshm-hint' }, draft.decompose ? '当前会话执行：任务确认与子任务拆解在本会话完成，仅提示词可配置' : '当前会话执行：确认任务即可（不拆分），仅提示词可配置')
            : h('div', null,
              h('div', { className: 'dshm-switch-row' },
                h('label', { className: 'dshm-switch', title: '启用回溯（失败卡打回这一环重做）' },
                  h('input', { type: 'checkbox', checked: l.retry !== undefined, onChange: (e) => setLayer(i, e.target.checked
                    ? { retry: { toLayerId: draft.layers[i - 1].id, maxRounds: 2 } }
                    : { retry: undefined }) }),
                  h('i', null)),
                h('span', { className: 'dshm-hint' }, '启用回溯（失败卡打回这一环重做）')),
              l.retry === undefined ? null : h('div', { className: 'dshm-pair' },
                mkField('回溯目标',
                  h('select', { className: 'dshm-select', value: l.retry.toLayerId, onChange: (e) => setLayer(i, { retry: { toLayerId: e.target.value, maxRounds: l.retry.maxRounds } }) },
                    draft.layers.slice(0, i).map((earlier) => h('option', { key: earlier.id, value: earlier.id }, earlier.name))
                  )
                ),
                mkField('回溯轮数（打回重做的最多次数）',
                  h(NumPicker, { value: l.retry.maxRounds, min: 1, max: 3, onChange: (v) => setLayer(i, { retry: { toLayerId: l.retry.toLayerId, maxRounds: v } }) })
                )
              )
            )
          )),
        ),
        draft.layers.length >= 12 ? null : h('button', { className: 'dshm-add', onClick: addLayer }, '＋ 添加一环'),
        err === '' ? null : h('span', { className: 'dshm-err' }, err)
      )
    )
  );
}

// 来源徽标文案（服务端 origin 字段 → 中文）
const ORIGIN_LABELS = { builtin: '内置', overridden: '已定制', custom: '自定义' };

/** 故事线一行卡：主体点击=选中；▾ 展开/收起结构骨架；✎ 编辑弹框；🗑 两步删除。 */
function StoryCard({ tpl, selected, expanded, armed, onPick, onToggle, onEdit, onArmDelete, onConfirmDelete }) {
  const origin = ORIGIN_LABELS[tpl.origin] ?? '自定义';
  return h('div', { className: selected ? 'dshm-story-row is-sel' : 'dshm-story-row' },
    h('div', { className: 'dshm-story-head' },
      h('div', { className: 'dshm-story-main', role: 'button', tabIndex: 0, onClick: onPick, onKeyDown: (e) => { if (e.key === 'Enter') onPick(); } },
        h('span', { className: 'dshm-story-name' }, tpl.name),
        h('span', { className: 'dshm-story-badge' }, origin),
        selected ? h('span', { className: 'dshm-story-sel-mark' }, '✦') : null),
      h('span', { className: 'dshm-story-ops' },
        h('button', { className: 'dshm-btn dshm-btn-ghost', title: expanded ? '收起' : '展开结构', onClick: onToggle }, expanded ? '▴' : '▾'),
        h('button', { className: 'dshm-btn dshm-btn-ghost', title: '编辑', onClick: onEdit }, '✎'),
        h('button', { className: 'dshm-btn dshm-btn-ghost', title: '删除', onClick: armed ? onConfirmDelete : onArmDelete }, armed ? '确认?' : '🗑'))),
    h('div', { className: 'dshm-story-sum', onClick: onPick }, chainSummary(tpl)),
    expanded ? h('div', { className: 'dshm-story-x' },
      h('div', { className: 'dshm-story-rings' },
        (tpl.layers ?? []).map((l) => h('div', { key: l.id, className: l.retry === undefined ? 'dshm-ring-row' : 'dshm-ring-row has-retry' },
          (() => { const [base, back] = ringLine(l, tpl.layers ?? []); return [h('span', { key: 'label', className: 'dshm-ring-label' }, base), back === '' ? null : h('span', { key: 'retry', className: 'dshm-ring-retry' }, back)]; })()))),
      tpl.goalHint === '' ? null : h('div', { className: 'dshm-story-goal' }, `目标提示：${tpl.goalHint}`)) : null);
}

/** 轨迹一行：日期 · 故事线 · 判词 + 轮回（复制重演故事线）。 */
function TrajectoryRow({ run, onEncore, armed, setArmed }) {
  const d = new Date(run.startedAt);
  const md = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const live = run.endedAt === undefined || run.endedAt === null;
  return h('div', { className: 'dshm-playbill' },
    h('span', { className: 'dshm-playbill-date' }, md),
    h('span', { className: 'dshm-playbill-name' }, `《${run.templateName}》`),
    live
      ? h('span', { className: 'dshm-playbill-verdict is-live' }, '… 进行中')
      : h('span', { className: `dshm-playbill-verdict ${run.verdict === 'failed' ? 'is-failed' : ''}` }, run.verdict === 'failed' ? '⚠ 出岔' : '✦ 抵达'),
    live ? null : h('button', {
      className: 'dshm-btn dshm-btn-ghost',
      onClick: () => (armed ? onEncore() : setArmed(run.id)),
    }, armed ? '确认?' : '轮回'));
}

/** 故事线模块页（设置第四个 Tab） */
function NarrativesModule() {
  const [data, setData] = useState(null);
  const [editing, setEditing] = useState(null); // null|{mode:'new'}|{mode:'edit',tpl}
  const [armed, setArmed] = useState('');       // 两步删除/轮回的 armed id
  const [expanded, setExpanded] = useState(''); // 展开态的故事线 id（''=全收起）
  const [msg, setMsg] = useState('');
  const refresh = () => requestJson('GET', ROUTE.narrativesState)
    .then((out) => {
      if (out.error === undefined) { versionRef.current = out.narrativeVersion ?? ''; setData(out); }
      else setMsg(String(out.error));
    })
    // 拉取失败要有提示：静默会让"读取失败"渲染成误导性的「尚无故事线/还没有轨迹」空态
    .catch((e) => setMsg(String(e?.message ?? e)));
  useEffect(() => { refresh(); }, []);
  // 订阅 SSE 快照（广播帧剥提示词，靠 narrativeVersion 判断）：版本一致只跟进 runs/选中态；
  // 版本变了（他窗编辑/删除/选中）重新 GET 全文——编辑器需要带提示词的完整模板
  const versionRef = useRef('');
  useEffect(() => {
    const onState = (s) => {
      const sl = s?.storylines;
      if (!sl) return;
      if (sl.narrativeVersion !== undefined && sl.narrativeVersion !== versionRef.current) { refresh(); return; }
      setData((prev) => ({ ...prev, templates: prev?.templates ?? [], runs: sl.runs ?? [], selectedTemplateId: sl.selectedTemplateId, narrativeVersion: sl.narrativeVersion }));
    };
    stateListeners.add(onState);
    return () => stateListeners.delete(onState);
  }, []);
  const tplList = data?.templates ?? [];
  const runs = data?.runs ?? [];
  // 选项集同步进 effect（渲染体只读）：模块级选项源随装载模板走，编辑器 select 消费；
  // 卸载清空防残留——两次挂载间隔里 collectActorOptions 会读到过期模板集
  useEffect(() => {
    tplsRefForOptions = tplList;
    return () => { tplsRefForOptions = []; };
  }, [tplList]);
  const removeTpl = async (tpl) => {
    setArmed('');
    try {
      await requestJson('DELETE', ROUTE.narrativesTemplate, { templateId: tpl.id });
      setMsg('已删除');
    } catch (e) {
      setMsg(String(e?.message ?? e));
      return; // 删除失败：保留真实错误，不做多余 GET（其失败会覆盖原因）
    }
    refresh();
  };
  const rerun = async (run) => {
    setArmed('');
    try {
      const out = await requestJson('POST', ROUTE.narrativesCompose, {
        templateId: run.templateId,
        goal: '轮回：接上次故事线继续（带上次结论与遗留问题）',
      });
      if (typeof out.message !== 'string') { setMsg('合成失败'); return; }
      try {
        await navigator.clipboard.writeText(out.message);
        setMsg('轮回故事线已复制——切到会话输入框粘贴，回车启程');
      } catch {
        // 浏览器丢失用户激活或非安全上下文：给出全文手动复制，不把成功的合成报成失败
        setMsg(`复制失败，请手动复制：${out.message}`);
      }
    } catch (e) {
      setMsg(String(e?.message ?? e));
    }
  };
  const pick = async (tpl) => {
    try {
      await requestJson('POST', ROUTE.narrativesSelect, { templateId: tpl.id });
      refresh();
    } catch (e) { setMsg(String(e?.message ?? e)); } // 失败：服务端状态未变，不刷新不覆盖错误
  };
  return h('div', { className: 'dshm-page' },
    h('div', { className: 'dshm-page-intro' },
      h('div', { className: 'dshm-narr-head' }, '故事线'),
      h('div', { className: 'dshm-hint' }, '点卡片选中，/maze-story 启程（输入的文本就是目标）；▾ 展开看整条线。')),
    msg === '' ? null : h('div', { className: 'dshm-hint' }, msg),
    editing === null ? null : h(StoryModal, {
      // key 随编辑目标变：useState 初始化器只在挂载跑，无 key 时换目标会沿用上一份草稿
      key: editing.mode === 'edit' ? editing.tpl.id : 'new',
      initial: editing.mode === 'edit' ? editing.tpl : null,
      onDone: () => { setEditing(null); refresh(); },
    }),
    h('div', { className: 'dshm-sec' },
      h('div', { className: 'dshm-sec-title' }, '故事线库', tplList.length < 12 && editing === null
        ? h('button', { className: 'dshm-btn dshm-btn-ghost', onClick: () => { setMsg(''); setEditing({ mode: 'new' }); } }, '＋ 新故事线') : null),
      tplList.length === 0
        ? (data === null
          ? h('div', { className: 'dshm-hint' }, '读取中…')
          : h('div', { className: 'dshm-hint' }, '"These violent delights have violent ends." —— 尚无故事线。'))
        : tplList.map((tpl) => h(StoryCard, {
            key: tpl.id, tpl,
            selected: data?.selectedTemplateId === tpl.id,
            expanded: expanded === tpl.id,
            armed: armed === tpl.id,
            onPick: () => pick(tpl),
            onToggle: () => setExpanded((v) => (v === tpl.id ? '' : tpl.id)),
            onEdit: () => { setMsg(''); setEditing({ mode: 'edit', tpl }); },
            onArmDelete: () => setArmed(tpl.id),
            onConfirmDelete: () => removeTpl(tpl),
          }))),
    h('div', { className: 'dshm-sec' },
      h('div', { className: 'dshm-sec-title' }, '轨迹 Trajectory'),
      runs.length === 0
        ? h('div', { className: 'dshm-hint' }, data === null ? '读取中…' : '还没有轨迹。在会话输入框工具行「故事线」选故事线，/maze-story 启程。')
        : runs.map((run) => h(TrajectoryRow, { key: run.id, run, onEncore: () => rerun(run), armed: armed === run.id, setArmed: () => setArmed(run.id) }))),
  );
}

/** 常驻开关的关闭态：会话切换、读取失败时的占位，防止带出别的会话的开关。 */
const RESIDENT_OFF = { enabled: false, templateId: '' };

function StoryChevronIcon() {
  return h('svg', { viewBox: '0 0 16 16', width: 12, height: 12, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
    h('path', { d: 'M6 4l4 4-4 4' }));
}

function StoryCheckIcon() {
  return h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
    h('path', { d: 'M3.5 8.5l3 3 6-6' }));
}

/** 「常驻」旁的问号图标（lucide circle-help 缩到 16 视口）。 */
function StoryHelpIcon() {
  return h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
    h('circle', { cx: 8, cy: 8, r: 6.6 }),
    h('path', { d: 'M6.06 6a2 2 0 0 1 3.89.67c0 1.33-2 2-2 2' }),
    h('path', { d: 'M8 11.33h.01' }));
}

/** 弹层内的按键 → 焦点移动方向（Home/End 跳首尾）；不在表里的键不拦。 */
const ROVE_KEYS = new Map([['ArrowDown', 'down'], ['ArrowUp', 'up'], ['Home', 'home'], ['End', 'end']]);

/** chip 文案：当前选中的故事线名（未选=「故事线」），常驻开着时加后缀。 */
function storyLabelOf(selected, residentOn) {
  const name = selected === undefined ? '故事线' : selected.name;
  return residentOn ? `${name} · 常驻` : name;
}

/** 根面板入口行的值：选中名 / 读取中 / 未选择。 */
function entryValueOf(selected, loadState) {
  if (selected !== undefined) return selected.name;
  return loadState === 'loading' ? '读取中…' : '未选择';
}

/** 常驻提示弹窗：显示当前选中故事线拼出的常驻段——宿主用系统提示段的同一个函数现算，
 *  与随请求发送的逐字相同。对话页不显示系统提示词行，这里是看「开了常驻会多发什么」的入口。 */
function ResidentPromptModal({ residentOn, onDone }) {
  const [out, setOut] = useState(null);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const cardRef = useRef(null);
  // 「已复制」的复位定时器：弹窗先关掉时随卸载取消
  const copiedTimerRef = useRef(0);
  // 打开时原聚焦的问号按钮已随弹层卸载：把焦点放进弹窗，Esc 与 Tab 才有人接
  useEffect(() => { cardRef.current?.focus(); }, []);
  useEffect(() => () => { window.clearTimeout(copiedTimerRef.current); }, []);
  useEffect(() => {
    let stopped = false;
    requestJson('GET', ROUTE.narrativesResidentPrompt)
      .then((result) => { if (!stopped) setOut(result); })
      .catch((e) => { if (!stopped) setErr(String(e?.message ?? e)); });
    return () => { stopped = true; };
  }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(out.text);
      setCopied(true);
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } catch (e) {
      setErr(`复制失败，请手动选中复制：${e?.message ?? e}`);
    }
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      onDone();
      return;
    }
    // 焦点圈在弹窗里：遮罩挡着后面的内容，Tab 出去会落到看不见的地方
    if (e.key !== 'Tab') return;
    const items = Array.from(cardRef.current?.querySelectorAll('button:not(:disabled),[tabindex="0"]') ?? []);
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  };
  // 正文：没取到时显示读取中（出错则只显示原因），取到后显示说明与全文
  let body;
  if (out === null) body = err === '' ? h('span', { className: 'dshm-hint' }, '读取中…') : null;
  else {
    body = h(React.Fragment, null,
      h('span', { className: 'dshm-hint' }, residentOn
        ? '常驻开启时，这段内容随每条请求的系统提示发送；对话里不显示它。'
        : '本会话没有开启常驻：下面是开启后会随每条请求发送的内容。'),
      h('pre', { className: 'dshm-resident-prompt', tabIndex: 0, 'aria-label': '常驻提示全文' }, out.text));
  }
  const title = out === null ? '常驻提示' : `常驻提示 · ${out.template.name}`;
  // 经 portal 挂到 body：工具行的祖先带 will-change: transform（发过消息后的输入区），
  // position: fixed 的遮罩会被它框成输入区那么大
  return ReactDOM.createPortal(
    h('div', { className: 'dshm-modal', onKeyDown, onClick: onDone },
      // 这张卡比通用弹窗高（86vh）：正文越长越要少滚动
      h('div', { className: 'dshm-modal-card dshm-prompt-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabIndex: -1, ref: cardRef, onClick: (e) => e.stopPropagation() },
        h('div', { className: 'dshm-modal-head' },
          h('span', { className: 'dshm-modal-title' }, title),
          h('button', { className: 'dshm-btn dshm-btn-ghost', disabled: out === null, onClick: copy }, copied ? '已复制' : '复制'),
          h('button', { className: 'dshm-btn dshm-btn-primary', onClick: onDone }, '关闭')),
        h('div', { className: 'dshm-modal-body' },
          err === '' ? null : h('span', { className: 'dshm-err' }, err),
          body))),
    document.body);
}

/** 输入框工具行的故事线 chip：弹层分两页——根面板（「故事线 ›」进列表、「常驻」开关及其旁的
 *  问号=查看常驻提示）与二级故事线列表。选故事线（持久化选中态）；常驻开关按会话存取，启程走 /maze-story。 */
function StoryQuickButton(props) {
  const [open, setOpen] = useState(false);
  const [inList, setInList] = useState(false);
  const [state, setState] = useState(null);
  const [resident, setResident] = useState(RESIDENT_OFF);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [loadState, setLoadState] = useState('loading');
  // 常驻提示弹窗开着（「常驻」旁的问号打开）；打开它时弹层已收起，两者不同时出现
  const [promptOpen, setPromptOpen] = useState(false);
  // 会话切换重拉与「打开弹层」静默校验可能并发：只认最新一次的结果
  const loadSeqRef = useRef(0);
  // 在途的那次读取是否静默校验：写入成功后只作废静默读取（见 dropSilentLoad）
  const loadSilentRef = useRef(false);
  // 上一帧的翻页状态：区分「打开弹层」与「从二级回根」两种需要聚焦入口行的时机
  const pageRef = useRef({ open: false, inList: false });
  const chipRef = useRef(null);
  const entryRef = useRef(null);
  const popRef = useRef(null);
  // 包住 chip 与弹层的最外层：判定「点击/焦点是否落在 chip 之外」
  const wrapRef = useRef(null);
  // 常驻按会话存取：会话作用域槽的标准属性 sessionId 即当前输入框所属会话
  const sessionId = typeof props?.sessionId === 'string' && props.sessionId !== '' ? props.sessionId : undefined;
  const load = (silent) => {
    const seq = ++loadSeqRef.current;
    loadSilentRef.current = silent;
    // 带 ?session= 宿主才返回该会话的常驻态（不带则固定回关闭态）
    const url = sessionId === undefined
      ? ROUTE.narrativesState
      : `${ROUTE.narrativesState}?session=${encodeURIComponent(sessionId)}`;
    if (!silent) setLoadState('loading');
    return requestJson('GET', url)
      .then((out) => {
        if (seq !== loadSeqRef.current) return;
        if (out.error !== undefined) {
          if (!silent) { setState(null); setLoadState('failed'); }
          return;
        }
        setState(out); setLoadState('ok');
        setResident(out.resident ?? RESIDENT_OFF);
      })
      .catch(() => {
        if (seq !== loadSeqRef.current) return;
        // 静默校验失败保留已有数据，不动开关
        if (!silent) { setState(null); setLoadState('failed'); }
      });
  };
  /** 写入成功后作废在途的静默读取：打开弹层时的校验（切会话瞬间最长等 2s）带回的是
   *  这次写入之前的快照，晚到会把刚选中的故事线或刚拨的开关覆盖回旧值。会话切换的
   *  重拉不作废——它是新会话常驻态的唯一来源。 */
  const dropSilentLoad = () => { if (loadSilentRef.current) loadSeqRef.current += 1; };
  useEffect(() => {
    // 会话切换：先把常驻态复位再按新会话重拉，避免把上一个会话的开关带到当前会话
    setResident(RESIDENT_OFF);
    load(false);
  }, [sessionId]);
  // 打开弹层时静默校验一次：chip 可能已挂载很久，常驻开关或许在别处被改过
  useEffect(() => { if (open) load(true); }, [open]);
  // 点弹层与 chip 之外的地方直接收起（与宿主模型弹层同款）：不抢焦点，让点击落到原目标——
  // 弹层盖住了输入框的一角，没有这条时用户点输入框会没反应
  useEffect(() => {
    if (!open) return;
    const closeOutside = (e) => {
      if (wrapRef.current?.contains(e.target) === true) return;
      setOpen(false); setInList(false);
    };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, [open]);
  // 焦点确实移到 chip 之外（如 Tab 出去）同样收起，且不把焦点拽回 chip；
  // relatedTarget 为空（聚焦项被卸载或窗口失焦）不算离开，交给焦点落位 effect 处理
  const onBlur = (e) => {
    if (!(e.relatedTarget instanceof Node)) return;
    if (wrapRef.current?.contains(e.relatedTarget) === true) return;
    setOpen(false); setInList(false);
  };
  // 选中态/模板列表会随设置页选择或跨窗口变化：订阅宿主 SSE 快照保持同步
  useEffect(() => {
    const onState = (s) => {
      // SSE 快照不带会话（宿主广播时 resident 恒为关闭态）：这里只同步故事线列表/选中态，不覆盖常驻态
      if (s && s.storylines) { setState(s.storylines); setLoadState('ok'); }
    };
    stateListeners.add(onState);
    return () => stateListeners.delete(onState);
  }, []);
  // 焦点落位：进二级聚焦选中项（无则首个可用项）；打开弹层或从二级回根聚焦入口行（原聚焦的菜单项已卸载）
  useEffect(() => {
    const prev = pageRef.current;
    pageRef.current = { open, inList };
    if (!open) return;
    if (inList) {
      const target = popRef.current?.querySelector('[role="menuitemradio"][aria-checked="true"]:not(:disabled)')
        ?? popFocusables()[0];
      target?.focus();
      return;
    }
    if (!prev.open || prev.inList) entryRef.current?.focus();
  }, [open, inList]);
  const popFocusables = () => Array.from(
    popRef.current?.querySelectorAll('.dshm-story-pop-cell,.dshm-story-pop-help,[role="menuitemradio"],[role="switch"]') ?? [],
  ).filter((el) => el.disabled !== true);
  const rove = (where) => {
    const items = popFocusables();
    if (items.length === 0) return;
    const cur = items.indexOf(document.activeElement);
    let next;
    if (where === 'home') next = 0;
    else if (where === 'end') next = items.length - 1;
    // 焦点不在弹层项上时：向下取首项、向上取末项；否则沿方向移动并环回
    else if (cur < 0) next = where === 'down' ? 0 : items.length - 1;
    else next = (cur + (where === 'down' ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  };
  const close = () => { setOpen(false); setInList(false); chipRef.current?.focus(); };
  // 看常驻提示：先收弹层再开弹窗——弹层的层级高于弹窗遮罩，不收会盖在遮罩上面
  const openPrompt = () => { setOpen(false); setInList(false); setErr(''); setPromptOpen(true); };
  const closePrompt = () => { setPromptOpen(false); chipRef.current?.focus(); };
  const onKeyDown = (e) => {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (inList) setInList(false); else close();
      return;
    }
    const where = ROVE_KEYS.get(e.key);
    if (where === undefined) return;
    e.preventDefault();
    rove(where);
  };
  const tpls = state?.templates ?? [];
  const selected = typeof state?.selectedTemplateId === 'string'
    ? tpls.find((t) => t.id === state.selectedTemplateId)
    : undefined;
  const pick = async (tpl) => {
    setBusy(true); setErr('');
    try {
      // 选择器语义：只改选中态（持久化宿主），不碰输入框；启程唯一入口=/maze-story
      await requestJson('POST', ROUTE.narrativesSelect, { templateId: tpl.id });
      dropSilentLoad();
      // tpls 是点击时闭包：await 期间 SSE 可能已推送更新的列表，优先保留最新
      setState((prev) => ({ ...(prev ?? {}), templates: prev?.templates ?? tpls, selectedTemplateId: tpl.id }));
      // 选中后回根面板：常驻跟随当前选中的故事线，开关就在旁边
      setInList(false);
    } catch (e) {
      setErr(String(e?.message ?? e));
    } finally { setBusy(false); }
  };
  const toggleResident = async (next) => {
    // 请求期间不置 disabled：被置 disabled 的按钮会立刻失焦，键盘用户拨完开关就按不了 Escape/方向键
    if (busy) return;
    if (sessionId === undefined) { setErr('未取到当前会话，无法切换常驻'); return; }
    setBusy(true); setErr('');
    try {
      const out = await requestJson('PUT', ROUTE.narrativesResident, { sessionId, enabled: next });
      dropSilentLoad();
      setResident(out.resident ?? { enabled: next, templateId: selected?.id ?? '' });
    } catch (e) {
      // 失败不动开关：宿主拒绝（会话未打开/落盘失败）时保持原状并显示原因
      setErr(String(e?.message ?? e));
    } finally { setBusy(false); }
  };
  const listBody = () => {
    if (loadState === 'failed') return h('span', { className: 'dshm-story-pop-status' }, '读取失败，重开重试');
    if (loadState === 'loading' || state === null) return h('span', { className: 'dshm-story-pop-status' }, '读取中…');
    if (tpls.length === 0) return h('span', { className: 'dshm-story-pop-status' }, '暂无故事线（去设置 · 故事线新建）');
    return h('span', { role: 'menu', className: 'dshm-story-pop-menu' }, tpls.map((tpl) => h('button', {
      key: tpl.id,
      type: 'button',
      role: 'menuitemradio',
      'aria-checked': tpl.id === state.selectedTemplateId ? 'true' : 'false',
      className: tpl.id === state.selectedTemplateId ? 'dshm-story-pop-option is-on' : 'dshm-story-pop-option',
      disabled: busy,
      onClick: () => pick(tpl),
    },
      h('span', { className: 'dshm-story-pop-option-name' }, tpl.name),
      tpl.id === state.selectedTemplateId ? h('span', { className: 'dshm-story-pop-option-check' }, h(StoryCheckIcon)) : null)));
  };
  const rootPanel = () => h('span', { className: 'dshm-story-pop-panel' },
    h('button', {
      className: 'dshm-story-pop-cell',
      type: 'button',
      ref: entryRef,
      'aria-haspopup': 'menu',
      onClick: () => { setErr(''); setInList(true); },
    },
      h('span', { className: 'dshm-story-pop-cell-label' }, '故事线'),
      h('span', { className: 'dshm-story-pop-cell-value' }, entryValueOf(selected, loadState)),
      h(StoryChevronIcon)),
    // 根面板不设 role=menu：Switch 自带 role=switch，ARIA 不允许它做 menu 的子项
    h('span', { className: 'dshm-story-pop-row' },
      h('span', { className: 'dshm-story-pop-row-lead' },
        h('span', { className: 'dshm-story-pop-row-label' }, '常驻'),
        h('button', {
          className: 'dshm-story-pop-help',
          type: 'button',
          disabled: selected === undefined,
          title: selected === undefined ? '先选择一条故事线' : '查看常驻提示',
          'aria-label': '查看常驻提示',
          onClick: openPrompt,
        }, h(StoryHelpIcon))),
      h(Switch, {
        checked: resident.enabled,
        disabled: selected === undefined,
        label: '常驻',
        title: selected === undefined ? '先选择一条故事线' : '常驻：当前会话每条消息都按选中的故事线工作',
        onChange: toggleResident,
      })));
  return h('span', { className: 'dshm-story-quick', onKeyDown, onBlur, ref: wrapRef },
    h('button', {
      className: 'dshm-story-quick-btn',
      type: 'button',
      ref: chipRef,
      'aria-expanded': open ? 'true' : 'false',
      title: '故事线：选择当前故事线、开关常驻；用 /maze-story 启程',
      onClick: () => {
        if (open) { close(); return; }
        setErr(''); setInList(false); setOpen(true);
      },
    },
      h('svg', { viewBox: '0 0 16 16', width: 13, height: 13, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M3.2 12.4 8 3.6l4.8 8.8' }),
        h('circle', { cx: 3.2, cy: 12.4, r: 1.3, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 8, cy: 3.6, r: 1.3, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 12.8, cy: 12.4, r: 1.3, fill: 'currentColor', stroke: 'none' })),
      h('span', null, storyLabelOf(selected, resident.enabled)),
      h('svg', { viewBox: '0 0 16 16', width: 10, height: 10, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M4 6l4 4 4-4' }))),
    open === false ? null : h('span', { className: 'dshm-story-pop', ref: popRef },
      inList ? listBody() : rootPanel(),
      err === '' ? null : h('span', { className: 'dshm-err' }, err)),
    promptOpen ? h(ResidentPromptModal, { residentOn: resident.enabled, onDone: closePrompt }) : null,
  );
}

function SyncModule() {
  // 连接表单（本地态）：打开时用 GET 的脱敏视图回填，密码永不回传——已保存过
  // 则留空占位（服务端留空=沿用已存密码）；peek/上传/下载前都会先把表单落盘，
  // 所以"测试并查看云端"不需要先点保存连接
  const [conn, setConn] = useState({ server: '', username: '', password: '', remotePath: '' });
  const [configured, setConfigured] = useState(false);
  // 正在跑的动作（null=空闲）：各按钮只在"自己的动作"跑时换文案，
  // 共用一个布尔会让"查看云端"把上传按钮也翻成"同步中…"——看着像在自动上传
  const [busyAction, setBusyAction] = useState(null);
  const [msg, setMsg] = useState(null);
  // peek 结果：{empty:true} 或云端摘要（下载前确认覆盖用）
  const [cloud, setCloud] = useState(null);
  const [armed, setArmed] = useArmedConfirm(2000);

  useEffect(() => {
    let stopped = false;
    requestJson('GET', ROUTE.syncConfig).then((view) => {
      if (stopped || !view?.configured) return;
      setConfigured(true);
      setConn((c) => ({ ...c, server: view.server ?? '', username: view.username ?? '', remotePath: view.remotePath ?? '' }));
    }).catch(() => {});
    return () => { stopped = true; };
  }, []);

  const run = async (id, label, action) => {
    setBusyAction(id); setMsg(null);
    try {
      await action();
    } catch (e) {
      setMsg({ ok: false, text: `${label}失败：${e?.message ?? e}` });
    } finally { setBusyAction(null); }
  };

  // 动作前先把表单落盘：peek/上传/下载用的都是已保存的连接，
  // 表单改了没保存就点动作会用到旧值——干脆动作即保存
  const persistConn = async () => {
    await requestJson('PUT', ROUTE.syncConfig, conn);
    setConfigured(true);
  };

  const saveConn = () => run('save', '保存连接', async () => {
    await persistConn();
    setMsg({ ok: true, text: '连接已保存' });
  });

  const peek = () => run('peek', '查看云端', async () => {
    await persistConn();
    const view = await postJson(ROUTE.syncPeek, {});
    setCloud(view);
    if (view?.empty) setMsg({ ok: true, text: '连接成功：云端还没有配置（先从某台机器上传）' });
  });

  const upload = () => run('upload', '上传', async () => {
    await persistConn();
    const r = await postJson(ROUTE.syncUpload, {});
    setMsg({ ok: true, text: `已上传到云端（${Math.round((r?.bytes ?? 0) / 1024)} KB · ${new Date(r?.uploadedAt ?? Date.now()).toLocaleString()}）` });
    // 立即回读摘要，让"云端现在是什么"与刚上传的一致
    setCloud(await postJson(ROUTE.syncPeek, {}).catch(() => null));
  });

  const download = () => run('download', '下载', async () => {
    await persistConn();
    const r = await postJson(ROUTE.syncDownload, {});
    const parts = [];
    if (r?.applied?.rules) parts.push(`提醒规则 ${r.applied.rules} 条`);
    if (r?.applied?.appearance) parts.push('外观配置');
    if (r?.applied?.narratives) parts.push(`故事线 ${r.applied.narratives} 条`);
    setMsg({ ok: true, text: `已应用云端配置（${parts.length > 0 ? parts.join(' · ') : '无变更段'} · 来自 ${r?.machine ?? '?'} · ${new Date(r?.uploadedAt ?? 0).toLocaleString()}）` });
    setArmed(false);
    // 热生效：外观走 appearanceListeners 通知所有面板/悬浮球，规则走 stateListeners（SSE 已广播，这里兜底强拉）
    fetchAppearance(true).catch(() => {});
    fetchState(true).catch(() => {});
  });

  // 云端摘要卡：独立的 .dshm-cloud 系列样式（不复用问诊卡 .dshm-card——
  // 那套为 340px 大头像调的宽度约束不适合设置页内的摘要）
  const cloudSummary = () => {
    if (cloud === null) return null;
    if (cloud.empty) {
      return h('div', { className: 'dshm-cloud' },
        h('div', { className: 'dshm-cloud-title' }, '☁ 云端'),
        h('div', { className: 'dshm-cloud-empty' }, '云端为空——还没有机器上传过配置'));
    }
    const rulesText = cloud.rules.length > 0 ? cloud.rules.map((r) => r.name || r.id).join('、') : '无';
    const nText = cloud.narratives === null ? '上传机上没有' : `${cloud.narratives.templates.length} 条${cloud.narratives.templates.length > 0 ? `：${cloud.narratives.templates.map((t) => t.name || t.id).join('、')}` : ''}`;
    const aText = cloud.appearance === null ? '上传机上没有' : `背景${cloud.appearance.hasBackground ? `有${cloud.appearance.backgroundEnabled ? '（开）' : '（关）'}` : '无'} · 接待员 ${cloud.appearance.hostCount} 位`;
    const sec = (k, v) => h('div', { className: 'dshm-cloud-sec' },
      h('span', { className: 'dshm-cloud-sec-k' }, k),
      h('span', { className: 'dshm-cloud-sec-v' }, v));
    return h('div', { className: 'dshm-cloud' },
      h('div', { className: 'dshm-cloud-title' }, '☁ 云端配置'),
      h('div', { className: 'dshm-cloud-meta' }, `${new Date(cloud.uploadedAt).toLocaleString()} · 来自 ${cloud.machine}`),
      sec('提醒规则', `${cloud.rules.length} 条${cloud.ruleDeletedCount > 0 ? ` · 另有 ${cloud.ruleDeletedCount} 条删除记录` : ''}`),
      sec('规则名单', rulesText),
      sec('外观', aText),
      sec('故事线', nText));
  };

  // 下载按钮三态文案：下载中 > 待确认 > 常态（拆平避免嵌套三元）
  let dlLabel = '下载覆盖本机';
  if (busyAction === 'download') dlLabel = '下载中…';
  else if (armed) dlLabel = '确认覆盖本机？';

  return h('div', null,
    h('p', { className: 'dshm-hint' }, '把提醒规则、外观、故事线打包上传到 WebDAV（坚果云等），另一台机器下载即用，不用再拷数据文件。'),
    h('div', { className: 'dshm-editor' },
      h('div', { className: 'dshm-field' }, h('span', null, '服务器地址'),
        h('input', { className: 'dshm-input', value: conn.server, onChange: (e) => setConn((c) => ({ ...c, server: e.target.value })), placeholder: 'https://dav.jianguoyun.com/dav/' })),
      h('div', { className: 'dshm-pair' },
        h('div', { className: 'dshm-field' }, h('span', null, '用户名'),
          h('input', { className: 'dshm-input', value: conn.username, onChange: (e) => setConn((c) => ({ ...c, username: e.target.value })), placeholder: '坚果云邮箱账号' })),
        h('div', { className: 'dshm-field' }, h('span', null, '应用密码'),
          h('input', { className: 'dshm-input', type: 'password', value: conn.password, onChange: (e) => setConn((c) => ({ ...c, password: e.target.value })), placeholder: configured ? '已保存，留空沿用上次密码' : '网页端 安全选项→添加应用密码' }))),
      h('div', { className: 'dshm-field' }, h('span', null, '远程路径'),
        h('input', { className: 'dshm-input', value: conn.remotePath, onChange: (e) => setConn((c) => ({ ...c, remotePath: e.target.value })), placeholder: '/dsh-maze/config.json' })),
      h('div', { className: 'dshm-editor-actions' },
        msg !== null ? h('span', { className: 'dshm-hint', style: { color: msg.ok ? 'var(--dsw-alias-label-secondary,inherit)' : '#d54541' } }, msg.text) : h('span', null),
        h('button', { className: 'dshm-btn dshm-btn-ghost', disabled: busyAction !== null, onClick: peek }, busyAction === 'peek' ? '查看中…' : '测试并查看云端'),
        h('button', { className: 'dshm-btn dshm-btn-primary', disabled: busyAction !== null, onClick: saveConn }, busyAction === 'save' ? '保存中…' : '保存连接')),
      h('span', { className: 'dshm-hint' }, '应用密码是坚果云「安全选项→添加应用密码」生成的 WebDAV 专用密码（可单独吊销）；连接信息以明文存于本机插件数据目录（仅本机用户可读）。')),
    cloudSummary(),
    h('div', { className: 'dshm-editor', style: { marginTop: '10px' } },
      h('div', { className: 'dshm-field' }, h('span', null, '手动同步'),
        h('span', { className: 'dshm-hint', style: { marginTop: '0' } }, '冲突策略 last-write-wins：下载会整体覆盖本机三份配置（故事线运行轨迹与小记不进同步包），覆盖前先看上面的云端摘要。')),
      h('div', { className: 'dshm-editor-actions' },
        h('span', null),
        h('button', { className: `dshm-btn ${armed ? 'dshm-line-del-armed' : 'dshm-btn-ghost'}`, disabled: busyAction !== null || !configured, onClick: armed ? download : (e) => { e.stopPropagation(); setArmed(true); } }, dlLabel),
        h('button', { className: 'dshm-btn dshm-btn-primary', disabled: busyAction !== null || !configured, onClick: upload }, busyAction === 'upload' ? '上传中…' : '上传本机配置'))));
}

const MODULES = [
  { id: 'appearance', label: '个性化', component: AppearanceModule },
  { id: 'dolores', label: '接待员', component: DoloresModule },
  { id: 'reminders', label: '提醒', component: RemindersModule },
  { id: 'narratives', label: '故事线', component: NarrativesModule },
  { id: 'notes', label: '小记', component: NotesModule },
  { id: 'sync', label: '同步', component: SyncModule },
];

/*
 * 小记模块页：多机共享速记 → 任务（存储层 Vikunja，宿主 /maze/notes/*）。
 * 未配置时引导填连接；已配置时三区：速记 / 小记池 / 本机任务。
 * 挂载即拉全量，操作后局部刷新（数据源在远端，不轮询）。
 */
function NotesModule() {
  const [cfg, setCfg] = useState(null);
  const [notes, setNotes] = useState(null);
  const [tasks, setTasks] = useState(null);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  /** 连接草稿（编辑即改，点「保存并测试」才提交；token 只报有无，编辑留空=沿用） */
  const [draft, setDraft] = useState(null);

  /** 拉全量：配置视图 + 小记池 + 本机任务；未配置时后两者 400 属预期，静默置空 */
  const refresh = async () => {
    const config = await requestJson('GET', ROUTE.notesConfig).catch(() => null);
    if (config === null) return;
    setCfg(config);
    if (draft === null) {
      setDraft({ baseUrl: config.baseUrl, token: '', machineName: config.machineName, machines: [...config.machines] });
    }
    if (config.baseUrl === '') { setNotes([]); setTasks([]); return; }
    const [list, own] = await Promise.all([
      requestJson('GET', ROUTE.notesList).then(r => r.notes).catch(() => null),
      requestJson('GET', ROUTE.notesTasks).then(r => r.tasks).catch(() => null),
    ]);
    setNotes(list);
    if (own !== null) setTasks(own);
  };

  useEffect(() => { refresh(); }, []);

  /** 速记：⌘/Ctrl+↵ 或按钮提交；成功清输入刷列表 */
  const quickAdd = async () => {
    const value = text.trim();
    if (value === '') return;
    setBusy(true); setMsg('');
    try {
      await postJson(ROUTE.notesAdd, { text: value });
      setText('');
      await refresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  /** 保存连接并测试：成功显示 token 对应用户名，失败把服务端错误顶到页内 */
  const saveConfig = async () => {
    if (draft === null) return;
    setBusy(true); setMsg('');
    try {
      const result = await requestJson('PUT', ROUTE.notesConfig, {
        ...(draft.token === '' ? {} : { token: draft.token }),
        baseUrl: draft.baseUrl,
        machineName: draft.machineName,
        machines: draft.machines.filter((m) => m !== ''),
      });
      setDraft((cur) => ({ ...cur, token: '' }));
      // 连接成功后机器名以服务端识别的 token 身份为准回填草稿（手误自动纠正）
      if (result.connected && typeof result.machineName === 'string') {
        setDraft((cur) => ({ ...cur, machineName: result.machineName }));
      }
      // 服务器对"清空 baseUrl/token"的重置保存返回 connected:false 且不带 user：
      // 不区分就会显示成"已连接（undefined）"，必须按连接结果分支反馈
      setMsg(result.connected ? `已连接（${result.user}）` : '已保存（未连接：baseUrl 与 token 均为空）');
      if (result.connected) setEditingConn(false); // 重置保存保持表单展开，正常保存收起回摘要
      await refresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  /** 转任务目标 id：null=收起；展开的卡显示 机器名输入（默认本机）+ 分配 + 取消 */
  const [promotingId, setPromotingId] = useState(null);
  /** 连接编辑态：已连接时表单默认收起（信息进徽标行，改配置点「编辑」展开） */
  const [editingConn, setEditingConn] = useState(false);
  /** 删除两步确认：首点武装（2.5s 无操作自动解除，与提醒/语录删除一致的误触保护），再点才执行 */
  const [armedDeleteId, setArmedDeleteId] = useState(null);
  useEffect(() => {
    if (armedDeleteId === null) return undefined;
    const timer = window.setTimeout(() => setArmedDeleteId(null), 2500);
    return () => { window.clearTimeout(timer); };
  }, [armedDeleteId]);

  const removeNote = async (id) => {
    setArmedDeleteId(null);
    setMsg('');
    try {
      await postJson(ROUTE.notesDelete, { id });
      await refresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    }
  };

  /** 删除按钮：两步确认（武装态琥珀高亮提示这是破坏性第二次点击） */
  const deleteButton = (id) => h('button', {
    className: `dshm-btn${armedDeleteId === id ? ' dshm-btn-danger' : ' dshm-btn-ghost'}`,
    onClick: () => (armedDeleteId === id ? removeNote(id) : setArmedDeleteId(id)),
  }, armedDeleteId === id ? '确认删除' : '删除');

  const promote = async (id, machine) => {
    setMsg('');
    try {
      await postJson(ROUTE.notesPromote, { id, ...(machine === '' ? {} : { machine }) });
      setPromotingId(null);
      await refresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const taskAction = async (path, id) => {
    setMsg('');
    try {
      await postJson(path, { id });
      await refresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    }
  };

  /** 小记卡：标题/描述 + 转任务（两步：展开机器名行 → 分配） */
  const noteCard = (note, i) => h('div', { key: `n${i}`, className: 'dshm-note-card' },
    h('div', { className: 'dshm-note-title', title: note.title }, note.title),
    note.description === '' ? null : h('div', { className: 'dshm-note-desc' }, note.description),
    h('div', { className: 'dshm-note-meta' }, fmtNoteTime(note.updatedAt)),
    promotingId === note.id
      ? h('div', { className: 'dshm-note-ops' },
        h('input', {
          key: `nm${note.id}`,
          className: 'dshm-input',
          list: 'dshm-note-machines',
          placeholder: '机器名',
          defaultValue: cfg.machineName,
        }),
        h('button', { className: 'dshm-btn dshm-btn-primary', onClick: (e) => {
          const input = e.currentTarget?.previousElementSibling;
          promote(note.id, input === null || input === undefined ? '' : input.value.trim());
        } }, '分配'),
        // 展开后的退出途径：不看机器名的纯收起，不产生任何请求
        h('button', { className: 'dshm-btn dshm-btn-ghost', onClick: () => setPromotingId(null) }, '取消'),
      )
      : h('div', { className: 'dshm-note-ops' },
        h('button', { className: 'dshm-btn dshm-btn-ghost', onClick: () => setPromotingId(note.id) }, '转任务'),
        deleteButton(note.id),
      ),
  );

  /** 任务卡：标题（进行中徽标同行）+ 开工/完成 */
  const taskCard = (task, i) => h('div', { key: `t${i}`, className: 'dshm-note-card' },
    h('div', { className: 'dshm-note-title', title: task.title },
      task.title,
      task.started ? h('span', { className: 'dshm-note-tag on', style: { marginLeft: '6px' } }, '进行中') : null,
    ),
    task.description === '' ? null : h('div', { className: 'dshm-note-desc' }, task.description),
    h('div', { className: 'dshm-note-meta' }, `${task.assignees.join('、')} · ${fmtNoteTime(task.updatedAt)}`),
    h('div', { className: 'dshm-note-ops' },
      task.started ? null : h('button', { className: 'dshm-btn dshm-btn-ghost', onClick: () => taskAction(ROUTE.notesStart, task.id) }, '开工'),
      h('button', { className: 'dshm-btn dshm-btn-primary', onClick: () => taskAction(ROUTE.notesComplete, task.id) }, '完成'),
      deleteButton(task.id),
    ),
  );

  if (cfg === null) return h('div', { className: 'dshm-empty' }, '…');
  const { connected, text: statusText } = noteConnState(cfg, notes);
  return h('div', null,
    h('datalist', { id: 'dshm-note-machines' },
      (draft?.machines ?? []).map((m, i) => h('option', { key: `mo${i}`, value: m }))),
    h('div', { className: 'dshm-sec' },
      h('div', { className: 'dshm-sec-title' }, '连接（Vikunja）'),
      draft === null ? null : h('div', null,
        h('div', { className: 'dshm-conn-status' },
          h('span', { className: connected ? 'dshm-conn-dot on' : 'dshm-conn-dot' }),
          h('span', { style: { flex: 1, minWidth: 0 } }, statusText),
          connected && !editingConn
            ? h('button', { className: 'dshm-btn dshm-btn-ghost', onClick: () => setEditingConn(true) }, '编辑')
            : null,
        ),
        connected && !editingConn ? null : h('div', null,
        h('div', { className: 'dshm-field' },
          h('span', null, '服务地址'),
          h('input', {
            className: 'dshm-input',
            value: draft.baseUrl,
            placeholder: 'http://localhost:3456',
            onChange: (e) => setDraft({ ...draft, baseUrl: e.target.value }),
          }),
        ),
        h('div', { className: 'dshm-field' },
          h('span', null, `API Token${cfg.tokenSet ? '（已保存，留空沿用）' : ''}`),
          h('input', {
            className: 'dshm-input',
            type: 'password',
            value: draft.token,
            placeholder: cfg.tokenSet ? '留空保留已存 token' : 'scoped API token',
            onChange: (e) => setDraft({ ...draft, token: e.target.value }),
          }),
        ),
        h('div', { className: 'dshm-field' },
          h('span', null, '本机机器名（连接后按 token 身份自动识别）'),
          h('input', {
            className: 'dshm-input',
            value: draft.machineName,
            placeholder: '留空，连接成功后自动回填',
            onChange: (e) => setDraft({ ...draft, machineName: e.target.value }),
          }),
        ),
        h('div', { className: 'dshm-editor-actions' },
          // 已连接时的编辑才有可回退的摘要态；未连接没有可收起的对象
          connected ? h('button', { className: 'dshm-btn dshm-btn-ghost', onClick: () => { setEditingConn(false); setMsg(''); } }, '取消') : null,
          h('button', { className: 'dshm-btn dshm-btn-primary', disabled: busy, onClick: saveConfig }, '保存并测试'),
        ),
        ),
      ),
    ),
    // 模块级反馈行：速记/转任务/任务操作的错误若只放连接区，已连接（表单收起）时不可见
    msg === '' ? null : h('div', { className: 'dshm-editor-msg', style: { marginBottom: '8px' } }, msg),
    cfg.baseUrl === '' ? null : h('div', { className: 'dshm-sec' },
      h('div', { className: 'dshm-sec-title' }, '速记'),
      h('textarea', {
        className: 'dshm-textarea',
        rows: 2,
        value: text,
        placeholder: '一段文本即一条小记（首行作标题，⌘/Ctrl+↵ 快记）',
        onChange: (e) => setText(e.target.value),
        onKeyDown: (e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); quickAdd(); }
        },
      }),
      h('div', { className: 'dshm-editor-actions' },
        h('button', { className: 'dshm-btn dshm-btn-primary', disabled: busy || text.trim() === '', onClick: quickAdd }, '记下（⌘/Ctrl+↵）'),
      ),
    ),
    cfg.baseUrl === '' ? h('div', { className: 'dshm-empty' }, '填好连接并保存后，这里出现共享小记池与本机任务。') : h('div', { className: 'dshm-sec' },
      h('div', { className: 'dshm-sec-title' }, `小记池（${notes === null ? '…' : notes.length}）`),
      notes === null ? h('div', { className: 'dshm-empty' }, '…')
        : notes.length === 0 ? h('div', { className: 'dshm-empty' }, '暂无小记')
          : h('div', null, notes.map(noteCard)),
      h('div', { className: 'dshm-sec-title', style: { marginTop: '16px' } }, `本机任务（${cfg.machineName}）`),
      tasks === null ? h('div', { className: 'dshm-empty' }, '…')
        : tasks.length === 0 ? h('div', { className: 'dshm-empty' }, '暂无分配给本机的任务')
          : h('div', null, tasks.map(taskCard)),
    ),
  );
}

/** 连接状态综合判定（提函数：组件内四分支嵌套三元链违反评审规则）。
 *  connected 用真实拉取结果而非"配置已存"：notes 是数组 = list 请求成功，
 *  服务端确实打到了 Vikunja；已保存但被重置（baseUrl 清空）时 notes 也是 []，
 *  必须再排除 baseUrl 为空。 */
function noteConnState(cfg, notes) {
  const connected = Array.isArray(notes) && cfg.baseUrl !== '';
  if (connected) return { connected, text: `已连接（${cfg.machineName}）@ ${cfg.baseUrl}` };
  if (cfg.baseUrl === '') return { connected, text: '未连接：填好服务地址与 API Token 后保存' };
  if (notes === null) return { connected, text: '连接中…' };
  return { connected, text: '未连接：检查服务地址 / Token 后重试' };
}

/** ISO 时间 → 'MM-DD HH:mm'（速记场景只要相对新旧，不要完整时间戳） */
function fmtNoteTime(iso) {
  if (typeof iso !== 'string' || iso === '') return '';
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '';
  const p = (n) => `${n}`.padStart(2, '0');
  return `${p(t.getMonth() + 1)}-${p(t.getDate())} ${p(t.getHours())}:${p(t.getMinutes())}`;
}

/**
 * 提醒模块页：规则 CRUD / 处置历史（当前模型信息不再展示，检测仍在后台进行）。
 * 挂载期间轮询（Tab 可见时），卸载即停。
 */
function RemindersModule() {
  const [data, setData] = useState(null);
  /** 编辑器状态：null=关闭；{mode:'new'}=新建；{mode:'edit', rule}=编辑既有规则 */
  const [editing, setEditing] = useState(null);

  useEffect(() => {
    let stopped = false;
    const tick = async () => {
      // SSE 活着时数据由推送驱动，轮询只兜底（省 10s 冗余全量拉取，也避免
      // 与 3s TTL 缓存赛跑）；页面隐藏同样跳过
      if (document.hidden || sseAlive) return;
      try {
        const state = await fetchState();
        if (!stopped) setData(state);
      } catch (err) {
        console.warn('[dsh-maze] settings poll failed:', err?.message ?? err);
      }
    };
    // 首拉无条件：SSE 的初始帧在应用 boot 时就发完了，若这里也让位，面板
    // 挂载后将一直空到下一次广播（sseAlive 守卫只管后续轮询）
    fetchState().then((state) => { if (!stopped) setData(state); }).catch(() => {});
    const timer = setInterval(tick, POLL_MS);
    // SSE 订阅：宿主推送即刷新（别的窗口/探针改了规则，本面板秒级跟上）
    const onState = (state) => { if (!stopped) setData(state); };
    stateListeners.add(onState);
    return () => { stopped = true; clearInterval(timer); stateListeners.delete(onState); };
  }, []);

  const toggleRule = useCallback(async (ruleId, enabled) => {
    // 乐观更新：开关立刻反映点击，失败靠下一次轮询纠正
    setData((prev) => prev === null ? prev : {
      ...prev,
      rules: prev.rules.map((r) => (r.id === ruleId ? { ...r, enabled } : r)),
    });
    try {
      await postJson(ROUTE.rule, { ruleId, enabled });
    } catch (err) {
      console.warn('[dsh-maze] rule toggle failed:', err?.message ?? err);
    }
    fetchState(true).then(setData).catch(() => {});
  }, []);

  /** 新建/编辑保存（PUT upsert）。抛错由编辑器就地展示 */
  const saveRule = useCallback(async (rule) => {
    await requestJson('PUT', ROUTE.rule, { rule });
    setEditing(null);
    fetchState(true).then(setData).catch(() => {});
  }, []);

  /** 删除规则。抛错由调用方（规则卡）console 提示 */
  const deleteRule = useCallback(async (ruleId) => {
    await requestJson('DELETE', ROUTE.rule, { ruleId });
    fetchState(true).then(setData).catch(() => {});
  }, []);

  const rulesSec = () => {
    if (data === null) return h('div', { className: 'dshm-empty' }, '…');
    const cards = data.rules.map((rule) => {
      // 被编辑的规则就地展开成编辑器（其余规则保持卡片）
      if (editing !== null && editing.mode === 'edit' && editing.rule.id === rule.id) {
        return h(RuleEditor, { key: rule.id, initial: rule, onSave: saveRule, onCancel: () => setEditing(null) });
      }
      return h(RuleCard, {
        key: rule.id,
        rule,
        onToggle: toggleRule,
        onEdit: (r) => setEditing({ mode: 'edit', rule: r }),
        onDelete: deleteRule,
      });
    });
    return h('div', null,
      cards,
      editing !== null && editing.mode === 'new'
        ? h(RuleEditor, { key: '__new__', initial: null, onSave: saveRule, onCancel: () => setEditing(null) })
        : null,
      editing === null
        ? h('button', { className: 'dshm-new-btn', onClick: () => setEditing({ mode: 'new' }) }, '＋ 新建规则')
        : null,
    );
  };

  return h('div', null,
    h('div', { className: 'dshm-sec' },
      h('div', { className: 'dshm-sec-title' }, '提醒规则'),
      rulesSec(),
    ),
    h('div', { className: 'dshm-sec' },
      h('div', { className: 'dshm-sec-title' }, '处置历史'),
      data === null || data.history.length === 0
        ? h('div', { className: 'dshm-empty' }, '暂无记录')
        : h('div', null, data.history.slice(0, 10).map((entry) => h(HistoryCard, { key: entry.reminderId, entry }))),
    ),
  );
}

/** 小时 → 'HH:00' 展示 */
function fmtHour(hr) {
  return `${`${hr}`.padStart(2, '0')}:00`;
}

function RuleCard({ rule, onToggle, onEdit, onDelete }) {
  // 删除两步确认：第一次点击把按钮武装成"确认删除"，再点才真正删；
  // 2s 无操作自动解除（与 LineRow 一致——不解除的话很久之后的点击会直接删除）
  const [armed, setArmed] = useArmedConfirm(2000);
  const cond = rule.trigger === 'cron'
    ? `⏰ ${rule.schedule ?? ''}`
    : `${fmtHour(rule.startHour)}–${fmtHour(rule.endHour)}${rule.startHour > rule.endHour ? '（跨午夜）' : ''} · ${rule.modelPattern === '' ? '全部模型' : rule.modelPattern} · ${dowSummary(rule.daysOfWeek)}`;
  const runDelete = async () => {
    if (!armed) { setArmed(true); return; }
    try {
      await onDelete(rule.id);
    } catch (err) {
      console.warn('[dsh-maze] rule delete failed:', err?.message ?? err);
      setArmed(false);
    }
  };
  return h('div', { className: `dshm-rule${rule.enabled ? '' : ' off'}` },
    h('div', { className: 'dshm-rule-main' },
      h('div', { className: 'dshm-rule-id' },
        h('span', { className: 'dshm-tag' }, rule.trigger === 'cron' ? '定时' : '模型'),
        h('b', null, rule.name ?? rule.id),
        rule.locked ? h('span', { className: 'dshm-lock', title: 'config 声明 locked，运行时不可编辑/删除' }, '🔒') : null,
      ),
      h('div', { className: 'dshm-rule-meta' },
        `${cond} · 今日 ${rule.firedToday}/${rule.maxPerDay}`
        + (rule.mutedToday ? ' · 已静音至明天' : '')),
      rule.locked ? null : h('div', { className: 'dshm-rule-ops' },
        h('button', { className: 'dshm-link', onClick: () => onEdit(rule) }, '编辑'),
        h('button', { className: `dshm-link${armed ? ' dshm-link-danger' : ''}`, onClick: runDelete }, armed ? '确认删除' : '删除'),
      ),
    ),
    h('label', { className: 'dshm-switch', title: rule.enabled ? '关闭规则' : '开启规则' },
      h('input', {
        type: 'checkbox',
        checked: rule.enabled,
        onChange: (e) => onToggle(rule.id, e.target.checked),
      }),
      h('i', null),
    ),
  );
}

/** cron 常用预设；value 为空表示自定义（直接编辑表达式） */
const CRON_PRESETS = [
  { value: '', label: '自定义…' },
  { value: '0 9 * * *', label: '每天 09:00' },
  { value: '0 18 * * *', label: '每天 18:00' },
  { value: '0 9,18 * * *', label: '每天 09:00 与 18:00' },
  { value: '0 9 * * 1-5', label: '工作日 09:00' },
  { value: '0 * * * *', label: '每小时整点' },
];

/** 编辑草稿 → 提交/预览共用的规则负载（不适用字段置 undefined，交给宿主 normalize） */
function payloadFromDraft(draft) {
  return {
    id: draft.id.trim(),
    name: draft.name.trim() === '' ? undefined : draft.name.trim(),
    trigger: draft.trigger,
    schedule: draft.trigger === 'cron' ? draft.schedule.trim() : undefined,
    modelPattern: draft.trigger === 'model-call' ? draft.modelPattern.trim() : undefined,
    startHour: draft.trigger === 'model-call' ? draft.startHour : undefined,
    endHour: draft.trigger === 'model-call' ? draft.endHour : undefined,
    daysOfWeek: draft.trigger === 'model-call' && draft.daysOfWeek !== null && draft.daysOfWeek.length > 0
      ? [...draft.daysOfWeek]
      : undefined,
    message: draft.message.trim(),
    maxPerDay: draft.maxPerDay,
    cooldownMinutes: draft.cooldownMinutes,
  };
}

/** 星期展示名（下标=JS getDay：0=周日..6=周六，与 cron 周字段语义一致） */
const DOW_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

/** 规则卡的星期摘要：缺省=每天；完整工作日/周末有专属词，其余逐个列出 */
function dowSummary(days) {
  if (days === undefined || days === null || days.length === 0) return '每天';
  const set = [...days].sort((a, b) => a - b).join(',');
  if (set === '1,2,3,4,5') return '工作日';
  if (set === '0,6') return '周末';
  return '周' + [...days].sort((a, b) => a - b).map((d) => DOW_LABELS[d]).join('、');
}

/** 规则编辑器：新建（initial=null）/编辑（initial=state 里的规则对象） */
function RuleEditor({ initial, onSave, onCancel }) {
  const isNew = initial === null;
  const [draft, setDraft] = useState(() => (isNew ? {
    id: '', name: '', trigger: 'model-call',
    schedule: '0 9 * * *', modelPattern: '',
    startHour: 9, endHour: 18, daysOfWeek: null,
    message: '', maxPerDay: 2, cooldownMinutes: 120,
  } : {
    id: initial.id, name: initial.name ?? '', trigger: initial.trigger ?? 'model-call',
    schedule: initial.schedule ?? '0 9 * * *', modelPattern: initial.modelPattern ?? '',
    startHour: initial.startHour ?? 0, endHour: initial.endHour ?? 24,
    daysOfWeek: Array.isArray(initial.daysOfWeek) ? [...initial.daysOfWeek] : null,
    message: initial.message, maxPerDay: initial.maxPerDay ?? 2, cooldownMinutes: initial.cooldownMinutes ?? 120,
  }));
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  /** 预览结果：null=未预览；{loading}|{error}|{result} 三态 */
  const [preview, setPreview] = useState(null);
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  const submit = async (e) => {
    e.preventDefault();
    // 客户端最小校验（与服务端 validateRule 对齐，省一次无效往返）
    if (draft.id.trim() === '') return setErr('id 不能为空');
    if (draft.message.trim() === '') return setErr('提醒文案不能为空');
    // 跨午夜窗口（起点>终点）合法；相等=空窗口拒绝。全天=0–24
    if (draft.trigger === 'model-call' && draft.startHour === draft.endHour) return setErr('时段起点与终点不能相同（全天生效请选 0–24）');
    if (draft.trigger === 'cron' && draft.schedule.trim() === '') return setErr('cron 表达式不能为空');
    setBusy(true);
    setErr(null);
    try {
      await onSave(payloadFromDraft(draft));
    } catch (e2) {
      setErr(e2?.message ?? String(e2));
      setBusy(false);
    }
  };

  /** 预览效果：服务端按当前草稿渲染消息并判断命中；纯函数不占频控额度 */
  const runPreview = async () => {
    setPreview({ loading: true });
    try {
      const result = await postJson(ROUTE.preview, { rule: payloadFromDraft(draft) });
      setPreview({ result });
    } catch (e2) {
      setPreview({ error: e2?.message ?? String(e2) });
    }
  };

  // 时段选择 0-24 整点
  const hourOptions = [];
  for (let i = 0; i <= 24; i++) hourOptions.push(h('option', { key: i, value: i }, fmtHour(i)));
  const presetValue = CRON_PRESETS.some((p) => p.value === draft.schedule) ? draft.schedule : '';

  const previewBox = () => {
    if (preview === null || preview.loading) {
      return preview === null ? null : h('div', { className: 'dshm-preview' }, '渲染中…');
    }
    if (preview.error !== undefined) {
      return h('div', { className: 'dshm-preview' }, '预览失败：', h('b', null, preview.error));
    }
    const r = preview.result;
    const head = r.trigger === 'cron'
      ? `下次触发 ${r.nextAt === null ? '7 天内无命中' : fmtDateTime(r.nextAt)}`
      : `按当前条件${r.wouldFire ? '会' : '不会'}触发（以 ${r.evaluatedWith.provider}/${r.evaluatedWith.model} 于 ${fmtHour(r.evaluatedWith.hour)} 评估）`;
    return h('div', { className: 'dshm-preview' },
      h('div', null, h('span', { className: r.wouldFire === false && r.trigger === 'model-call' ? undefined : 'ok' }, head)),
      h('div', { style: { marginTop: '4px' } }, '消息预览：', h('b', null, r.message)),
    );
  };

  return h('form', { className: 'dshm-editor', onSubmit: submit },
    // 编辑来源带 L2 when 表达式（config 定义，UI 不展示）：明确告知保存会丢弃，避免静默改变触发条件
    !isNew && initial.when ? h('div', { className: 'dshm-err', title: initial.when },
      '⚠ 此规则带 when 表达式（配置文件定义）。UI 保存会移除该条件；要保留请在 YAML 里维护。') : null,
    isNew ? h('div', { className: 'dshm-field' },
      h('span', null, '规则 ID'),
      h('input', {
        className: 'dshm-input', value: draft.id,
        placeholder: '如 standup-reminder（英文标识，保存后不可改）',
        onChange: (e) => set({ id: e.target.value }),
      }),
    ) : null,
    h('div', { className: 'dshm-field' },
      h('span', null, '名称（可选，展示用）'),
      h('input', { className: 'dshm-input', value: draft.name, placeholder: '如 早会提醒', onChange: (e) => set({ name: e.target.value }) }),
    ),
    h('div', { className: 'dshm-field' },
      h('span', null, '触发方式'),
      h('select', {
        className: 'dshm-select', value: draft.trigger,
        onChange: (e) => set({ trigger: e.target.value }),
      },
        h('option', { value: 'model-call' }, '模型调用时（可叠加条件）'),
        h('option', { value: 'cron' }, '定时（cron 表达式）'),
      ),
    ),
    draft.trigger === 'model-call' ? h('div', { className: 'dshm-field' },
      h('span', null, '模型匹配（正则，i 标志，对 provider/model 复合串）'),
      h('input', {
        className: 'dshm-input', value: draft.modelPattern,
        placeholder: '如 glm（智谱）· ^(?!.*glm)（排除智谱）· (^|/)(deepseek|glm)（多家）· 留空=全部',
        onChange: (e) => set({ modelPattern: e.target.value }),
      }),
    ) : null,
    draft.trigger === 'model-call' ? h('div', { className: 'dshm-pair' },
      h('div', { className: 'dshm-field' },
        h('span', null, '起始时刻（含）'),
        h('select', { className: 'dshm-select', value: draft.startHour, onChange: (e) => set({ startHour: Number(e.target.value) }) }, hourOptions),
      ),
      h('div', { className: 'dshm-field' },
        h('span', null, `结束时刻（不含${draft.startHour > draft.endHour ? '，当前跨午夜' : '，可早于起点=跨午夜'}）`),
        h('select', { className: 'dshm-select', value: draft.endHour, onChange: (e) => set({ endHour: Number(e.target.value) }) }, hourOptions),
      ),
    ) : null,
    draft.trigger === 'model-call' ? h('div', { className: 'dshm-field' },
      h('span', null, `限定星期（${draft.daysOfWeek === null || draft.daysOfWeek.length === 0 ? '每天' : dowSummary(draft.daysOfWeek)}）`),
      h('div', { className: 'dshm-emoji-row' },
        // 全不选=每天（daysOfWeek null）；点选进入限定态，再清空回到每天
        DOW_LABELS.map((label, d) => h('button', {
          key: `dow-${d}`,
          type: 'button',
          className: `dshm-emoji${draft.daysOfWeek !== null && draft.daysOfWeek.includes(d) ? ' active' : ''}`,
          onClick: () => setDraft((prev) => {
            const cur = prev.daysOfWeek ?? [];
            const next = cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d];
            return { ...prev, daysOfWeek: next.length === 0 ? null : next };
          }),
        }, label)),
      ),
    ) : null,
    draft.trigger === 'cron' ? h('div', { className: 'dshm-pair' },
      h('div', { className: 'dshm-field' },
        h('span', null, '常用预设'),
        h('select', {
          className: 'dshm-select', value: presetValue,
          onChange: (e) => { if (e.target.value !== '') set({ schedule: e.target.value }); },
        },
          CRON_PRESETS.map((p) => h('option', { key: p.value, value: p.value }, p.label)),
        ),
      ),
      h('div', { className: 'dshm-field' },
        h('span', null, 'cron 表达式（分 时 日 月 周）'),
        h('input', { className: 'dshm-input', value: draft.schedule, placeholder: '0 18 * * *', onChange: (e) => set({ schedule: e.target.value }) }),
      ),
    ) : null,
    h('div', { className: 'dshm-field' },
      h('span', null, '提醒文案（支持 {model} {provider} 占位）'),
      h('textarea', {
        className: 'dshm-textarea', rows: 2, value: draft.message,
        placeholder: '如：当前 {model}（{provider}）额度消耗较快，建议切换其他模型',
        onChange: (e) => set({ message: e.target.value }),
      }),
    ),
    h('div', { className: 'dshm-pair' },
      h('div', { className: 'dshm-field' },
        h('span', null, '每日上限（次）'),
        h('input', {
          className: 'dshm-input', type: 'number', min: 1, value: draft.maxPerDay,
          onChange: (e) => set({ maxPerDay: Math.max(1, Number(e.target.value) || 1) }),
        }),
      ),
      h('div', { className: 'dshm-field' },
        h('span', null, '冷却（分钟）'),
        h('input', {
          className: 'dshm-input', type: 'number', min: 0, value: draft.cooldownMinutes,
          onChange: (e) => set({ cooldownMinutes: Math.max(0, Number(e.target.value) || 0) }),
        }),
      ),
    ),
    err !== null ? h('div', { className: 'dshm-err' }, err) : null,
    previewBox(),
    h('div', { className: 'dshm-editor-actions' },
      h('button', { className: 'dshm-btn dshm-btn-primary', type: 'submit', disabled: busy }, busy ? '保存中…' : '保存'),
      h('button', { className: 'dshm-btn dshm-btn-ghost', type: 'button', onClick: onCancel }, '取消'),
      h('button', { className: 'dshm-btn dshm-btn-ghost', type: 'button', onClick: runPreview }, '预览效果'),
      h('span', { className: 'dshm-spacer' }),
      isNew ? h('span', { className: 'dshm-hint' }, '保存后立即生效') : null,
    ),
  );
}

function HistoryCard({ entry }) {
  const label = entry.action === 'muteToday' ? '今日静音' : '知道了';
  return h('div', { className: 'dshm-hist' },
    h('div', { className: 'dshm-hist-top' },
      h('time', null, fmtTime(entry.firedAt)),
      h('span', { className: 'dshm-hist-tag' }, label),
    ),
    h('div', { className: 'dshm-hist-msg' }, entry.message),
  );
}

/* ------------------------------------------------------------------ */
/* 插件装配：悬浮球（shell.overlay）+ 设置页（settings.section）          */
/* ------------------------------------------------------------------ */

/** 设置导航里我们的分区显示名（图标补丁按它匹配行） */
const MAZE_NAV_LABEL = 'Maze';

/**
 * 迷宫徽记（SVG 节点，非 React 组件）：西部世界风格同心环 + 顶部入口竖道 +
 * 中心人形点。currentColor 跟随导航文字色。设置壳层把未知分区的图标硬编码为
 * 齿轮（navIcon(id) 无插件自定义入口），只能用 DOM 补丁替换。
 */
function mazeGlyphNode() {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('data-dshm-maze-icon', '');
  svg.style.flex = 'none';
  const mk = (tag, attrs) => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.appendChild(el);
    return el;
  };
  // 外环与中环：stroke 圆；顶部入口：外环向内的竖道；中心：人形点（实心）
  mk('circle', { cx: 8, cy: 8, r: 6.2, stroke: 'currentColor', 'stroke-width': 1.2 });
  mk('circle', { cx: 8, cy: 8, r: 3.6, stroke: 'currentColor', 'stroke-width': 1.2 });
  mk('path', { d: 'M8 2.1V4.4', stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linecap': 'round' });
  mk('circle', { cx: 8, cy: 8, r: 0.95, fill: 'currentColor' });
  return svg;
}

/**
 * 设置导航图标补丁：监听 body 子树变化，导航列表出现或重渲时把「Maze」行的
 * 齿轮换成迷宫徽记。只做展示层改动（原 svg 隐藏 + 前插我们的节点），React
 * 重渲清掉补丁后由同一观察器重新打上。设置面板关闭时 querySelector 落空即
 * 返回，日常开销为一次失败查找。
 */
/**
 * 设置导航图标补丁（单拍）：设置壳层把未知分区的图标硬编码为齿轮
 * （navIcon(id) 无插件自定义入口），只能改 DOM 展示层。驱动方式：挂在
 * DoloresOverlay 挂载 effect 里的 500ms 轮询——apply() 里的
 * MutationObserver/setInterval 在该客户端运行时都会被静默停掉（实测探针
 * 观察器同页可触发、插件侧恒不触发），而本组件 effect 驱动的轮询（状态
 * 同步/自语计时器）一直可靠。导航列表出现或 React 重渲清掉补丁后，下一
 * 拍重补；设置面板关闭时 querySelector 落空直接返回。
 */
function patchNavIconOnce() {
  const nav = document.querySelector('div[class*="navList"]');
  if (nav === null) return;
  for (const row of nav.querySelectorAll('button[class*="navCell"]')) {
    const label = row.querySelector('span[class*="navLabel"]');
    if (label === null || label.textContent !== MAZE_NAV_LABEL) continue;
    if (row.querySelector('svg[data-dshm-maze-icon]') !== null) continue; // 已补过
    const gear = row.querySelector('svg:not([data-dshm-maze-icon])');
    if (gear === null) continue;
    gear.style.display = 'none';
    row.insertBefore(mazeGlyphNode(), row.firstChild);
  }
}

exports.name = 'dsh-maze/client';
exports.inject = [];

exports.apply = function (ctx) {
  ensureStyle();
  // 装载即应用已保存的外观（背景底图层/球尺寸/固定/隐藏/台词库）——没有这
  // 一步，背景只在设置页打开期间生效，刷新/重启即丢。失败静默：设置页打开时
  // 还会再拉一次。
  fetchAppearance(true).then(commitAppearance).catch(() => {});
  ensureSse();
  // 导航图标补丁改由 DoloresOverlay 挂载 effect 驱动（见 patchNavIconOnce 注释）
  // slots.inject：等槽位声明者（ui-layout / ui-settings）就绪再注册，
  // 声明者卸载时贡献随之撤销——生命周期由插件 fiber 兜底，无需手工清理。
  ctx.inject(['slots'], (scope) => {
    // 会话作用域槽：chip 做故事线选择（选中态持久化宿主）与本会话的常驻开关，不写输入框草稿。
    scope.slots.inject('conversation.input.left', () => scope.slots.register(
      { name: 'conversation.input.left', id: 'maze-story', order: 20 },
      StoryQuickButton,
    ));
    scope.slots.inject('shell.overlay', () => scope.slots.register(
      { name: 'shell.overlay', id: 'maze-float', order: 10 },
      DoloresOverlay,
    ));
    scope.slots.inject('settings.section', () => scope.slots.register(
      { name: 'settings.section', id: 'maze', order: 30, label: () => MAZE_NAV_LABEL },
      MazeSection,
    ));
  });
};

return module.exports; } });
