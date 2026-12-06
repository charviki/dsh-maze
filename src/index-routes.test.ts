/**
 * index 层路由测试：PUT/DELETE 模板的落盘/失败语义（在临时插件副本上跑 apply，
 * pluginRoot 解析到临时目录，数据文件不碰仓库）。
 * @module dsh-maze/index-routes.test
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, chmodSync, existsSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/** 最小 req/res 假体：readJsonBody 靠 on('data'/'end') 收 JSON。 */
type FakeReq = {
  method: string; url: string; headers: Record<string, string>;
  on: (ev: string, cb: (chunk?: Buffer) => void) => void; destroy: () => void;
};
type FakeRes = { status: number; body: string; writeHead: (s: number) => void; end: (b?: string) => void };

const fakeReq = (method: string, url: string, body?: unknown): FakeReq & { __fire: () => void } => {
  const listeners = new Map<string, Array<(c?: Buffer) => void>>();
  return {
    method, url, headers: { host: 'localhost' },
    on: (ev, cb) => { (listeners.get(ev) ?? listeners.set(ev, []).get(ev)!).push(cb); },
    destroy: () => {},
    __fire: () => {
      const raw = body === undefined ? '' : JSON.stringify(body);
      for (const cb of listeners.get('data') ?? []) cb(Buffer.from(raw));
      for (const cb of listeners.get('end') ?? []) cb();
    },
  };
};
const fakeRes = (): FakeRes => {
  const r = { status: 0, body: '', writeHead: (s: number) => { r.status = s; }, end: (b?: string) => { r.body = b ?? ''; } };
  return r as FakeRes;
};

/** 插件注册的系统提示段定义（只列测试用到的字段）。 */
interface SectionDef {
  name: string;
  order: number;
  text: (context: unknown) => string;
  /** 宿主的逐字保留开关：常驻段必须关掉变量替换。 */
  interpolate?: boolean;
}

interface Harness {
  call: (method: string, path: string, body?: unknown) => Promise<{ status: number; json: Record<string, unknown> }>;
  dataDir: string;
  /** 内存会话 s1 的日志（常驻记录应落在这里）。 */
  sessionEvents: () => unknown[];
  /** 插件经 ctx.logger.warn 打出的告警。 */
  warns: string[];
  /** 模拟宿主投递一条会话事件。 */
  emit: (event: string, payload: unknown) => void;
  dispose: () => void;
  /** 内存会话 s1 本体（系统提示段按会话对象读日志）。 */
  session: () => unknown;
  /** 取插件注册的某个系统提示段在给定上下文下的文本（宿主每次拼系统提示都重算）。 */
  sectionText: (name: string, context: unknown) => string;
  /** 取插件注册的某个系统提示段的注册选项（逐字保留等）。 */
  sectionFlags: (name: string) => Pick<SectionDef, 'interpolate'>;
}

interface MountOptions {
  /** flush 的返回值（false = 宿主没有持久化监听）；给出 flushError 时忽略 */
  flushResult?: boolean;
  /** flush 抛出的错误（落盘失败） */
  flushError?: Error;
  /** 替身 appendPluginRecord 抛出的错误文案（记录被会话日志拒绝） */
  recordError?: string;
  /** false = 宿主没有 sessions 服务 */
  withSessions?: boolean;
  /** 内存会话的事件暴露面：events（checkout）或 snapshotEvents()（安装版）；默认 events */
  sessionShape?: 'events' | 'snapshot';
  /** 会话载入延迟（sessions.get 前 N 次查不到 s1）：模拟界面切会话瞬间读取先于宿主载入 */
  sessionLiveAfter?: number;
}

/** 组装插件副本 + mock ctx，捕获全部 HTTP 路由。 */
const mount = async (config: Record<string, unknown> = {}, options: MountOptions = {}): Promise<Harness> => {
  // 复刻安装布局 profileRoot/node_modules/dsh-maze：resolveDataDir 从插件目录向上
  // 找 profile 根的 package.json，扁平副本会让数据错落临时回退目录
  const root = mkdtempSync(join(tmpdir(), 'maze-routes-'));
  const tmp = join(root, 'node_modules', 'dsh-maze');
  cpSync(require.resolve('./index.js').replace(/lib\/index\.js$/, 'lib'), join(tmp, 'lib'), { recursive: true });
  cpSync(require.resolve('./index.js').replace(/lib\/index\.js$/, 'package.json'), join(tmp, 'package.json'));
  writeFileSync(join(root, 'package.json'), '{"name":"maze-route-test-profile","private":true}\n');
  // 依赖解析：插件运行时依赖（schemastery）经仓库 node_modules 符号链接进插件目录
  // （root/node_modules 已被安装布局本身占用，链接挂在 dsh-maze 内一样命中解析链）
  symlinkSync(fileURLToPath(new URL('../node_modules', import.meta.url)), join(tmp, 'node_modules'), 'dir');
  const mod = await import(join(tmp, 'lib', 'index.js'));
  const handlers = new Map<string, (req: FakeReq, res: FakeRes) => unknown>();
  const disposers: Array<() => void> = [];
  // cordis effect 约定：回调返回清理函数；这里统一收窄进 disposers 供卸载
  const track = (fn: () => unknown): void => { const d = fn(); if (typeof d === 'function') disposers.push(d as () => void); };
  // 事件监听表：常驻缓存靠 session/event 刷新，测试要能手动触发
  const listeners = new Map<string, (session: unknown, payload: unknown) => void>();
  const warns: string[] = [];
  // 插件注册的系统提示段：常驻段每次拼系统提示时现算，测试要能直接调用它的 text
  const sections: SectionDef[] = [];
  // 常驻开关经宿主 sessions 服务拿活跃会话并落盘：用一个内存会话顶替（事件监听靠 id 归桶）
  const sessionLog: unknown[] = [];
  // 两个构建的会话暴露面不同：安装版没有 events，只有 snapshotEvents()
  const session = options.sessionShape === 'snapshot'
    ? { id: 's1', snapshotEvents: () => sessionLog }
    : { id: 's1', events: sessionLog };
  let notYetLive = options.sessionLiveAfter ?? 0;
  const sessions = {
    get: (id: string) => {
      if (id !== 's1') return undefined;
      if (notYetLive > 0) { notYetLive -= 1; return undefined; }
      return session;
    },
    flush: async () => {
      if (options.flushError !== undefined) throw options.flushError;
      return options.flushResult ?? true;
    },
  };
  const ctx = {
    on: (event: string, cb: (session: unknown, payload: unknown) => void) => { listeners.set(event, cb); return () => listeners.delete(event); },
    effect: (fn: () => unknown) => track(fn),
    inject: (deps: readonly string[], cb: (c: unknown) => void) => {
      if (deps.includes('webServer')) {
        cb({
          webServer: { register: (def: { path: string; handler: (req: FakeReq, res: FakeRes) => unknown }) => {
            handlers.set(def.path, def.handler);
            return () => handlers.delete(def.path);
          } },
          effect: (fn: () => unknown) => track(fn),
        });
      } else if (deps.includes('commands')) {
        cb({ commands: { register: () => () => {} }, effect: (fn: () => unknown) => track(fn) });
      } else if (deps.includes('systemPrompt')) {
        cb({ systemPrompt: { section: (def: SectionDef) => { sections.push(def); return () => {}; } }, effect: (fn: () => unknown) => track(fn) });
      } else if (deps.includes('sessions') && options.withSessions !== false) {
        cb({ sessions, effect: (fn: () => unknown) => track(fn) });
      }
    },
    get: () => undefined,
    logger: { warn: (msg: string) => { warns.push(msg); }, info: () => {} },
  };
  // dsh-session 的 appendPluginRecord 只存在于宿主进程内的模块：路由里 `await import('@deepseek-ai/dsh-session')`
  // 从插件副本出发解析，这里在临时 profile 的 node_modules 放一个替身包
  mkdirSync(join(root, 'node_modules', '@deepseek-ai', 'dsh-session'), { recursive: true });
  writeFileSync(join(root, 'node_modules', '@deepseek-ai', 'dsh-session', 'package.json'), '{"name":"@deepseek-ai/dsh-session","type":"module","exports":"./index.js"}\n');
  writeFileSync(join(root, 'node_modules', '@deepseek-ai', 'dsh-session', 'index.js'), [
    'export function appendPluginRecord(session, type, data) {',
    options.recordError === undefined ? '' : `  throw new Error(${JSON.stringify(options.recordError)});`,
    '  (session.snapshotEvents?.() ?? session.events).push({ type, data, ignorable: true });',
    '}',
    '',
  ].join('\n'));
  mod.apply(ctx, config);
  const dataDir = join(root, 'data', 'dsh-maze');
  return {
    dataDir,
    sessionEvents: () => sessionLog,
    warns,
    /** 模拟宿主向插件投递一条会话事件（刷新常驻缓存用）。 */
    emit: (event: string, payload: unknown) => listeners.get(event)?.(session, payload),
    call: async (method, path, body) => {
      // 路由按精确路径注册：查询串只进 req.url，不参与查表
      const handler = handlers.get(path.split('?')[0]!);
      assert.ok(handler !== undefined, `路由未注册: ${path}`);
      const req = fakeReq(method, path, body);
      const res = fakeRes();
      const ret = handler(req, res);
      req.__fire();
      if (ret instanceof Promise) await ret;
      return { status: res.status, json: JSON.parse(res.body === '' ? '{}' : res.body) as Record<string, unknown> };
    },
    dispose: () => { for (const d of disposers) d(); rmSync(root, { recursive: true, force: true }); },
    session: () => session,
    sectionText: (name, context) => sections.find((s) => s.name === name)?.text(context) ?? '',
    sectionFlags: (name) => {
      const found = sections.find((s) => s.name === name);
      assert.ok(found !== undefined, `系统提示段未注册: ${name}`);
      return { interpolate: found.interpolate };
    },
  };
};

const tplBody = (id: string, name: string) => ({
  id, name,
  layers: [
    { id: 'd1', name: '拆解', prompt: '拆', hosts: [] },
    { id: 'w1', name: '执行', prompt: '做', hosts: [{ hostId: 'teddy', agent: '', model: '', parallel: 1 }] },
  ],
});

test('PUT/DELETE 模板：合法落盘、非法 400、未知删除 404、失败不改内存', async () => {
  const h = await mount();
  try {
    // 合法 PUT：200 + 落盘 narratives.json
    let out = await h.call('PUT', '/maze/narratives/template', { template: tplBody('t1', '测试线') });
    assert.equal(out.status, 200);
    assert.ok(existsSync(join(h.dataDir, 'narratives.json')));
    // 非法 PUT：400 带错误说明，且不落盘（内容不变）
    out = await h.call('PUT', '/maze/narratives/template', { template: { id: 'bad', name: '', layers: [] } });
    assert.equal(out.status, 400);
    assert.ok(String((out.json as { error?: string }).error).includes('name'));
    // 未知删除：404
    out = await h.call('DELETE', '/maze/narratives/template', { templateId: 'nope' });
    assert.equal(out.status, 404);
    // 落盘失败（数据目录只读）：PUT 回 500，且内存态不变——GET 里 t1 仍在、坏模板未混入。
    // chmod 恢复放 finally：断言中途抛错时只读目录会让 rmSync 失败，泄漏临时目录并掩盖真因
    chmodSync(h.dataDir, 0o500);
    try {
      out = await h.call('PUT', '/maze/narratives/template', { template: tplBody('t2', '失败线') });
      assert.equal(out.status, 500);
      out = await h.call('GET', '/maze/narratives/state');
      const ids = ((out.json as { templates?: Array<{ id: string }> }).templates ?? []).map((t) => t.id);
      assert.ok(ids.includes('t1'));
      assert.ok(!ids.includes('t2'));
    } finally { chmodSync(h.dataDir, 0o700); }
  } finally { h.dispose(); }
});

test('容量与撞名：超上限 400、名字撞已有 id 400、正常补充 200', async () => {
  const h = await mount();
  try {
    // 内置条数占额（NARRATIVES_MAX=12）：先从快照数出内置条数，剩余额度全部灌满到顶——
    // 不写死条数，内置故事线增减时这里不用跟着改
    const boot = await h.call('GET', '/maze/narratives/state');
    const room = 12 - (boot.json as { templates: unknown[] }).templates.length;
    for (let i = 0; i < room; i++) {
      const out = await h.call('PUT', '/maze/narratives/template', { template: tplBody(`c${i}`, `容量线${i}`) });
      assert.equal(out.status, 200, `第 ${i} 条应成功`);
    }
    // 再多一条：400 超上限
    let out = await h.call('PUT', '/maze/narratives/template', { template: tplBody(`c${room}`, '超限线') });
    assert.equal(out.status, 400);
    assert.ok(String((out.json as { error?: string }).error).includes('上限'));
    // 释放一个额度（删一条自定义），让后续用例能越过容量门、打到目标检查
    out = await h.call('DELETE', '/maze/narratives/template', { templateId: 'c0' });
    assert.equal(out.status, 200);
    // 名字撞已有模板 id：400（防 merge 层名-id 交叉冲突变成 500）
    out = await h.call('PUT', '/maze/narratives/template', { template: tplBody('fresh', 'feature-line') });
    assert.equal(out.status, 400);
    assert.ok(String((out.json as { error?: string }).error).includes('冲突'));
    // 空出的额度可以补新条目
    out = await h.call('PUT', '/maze/narratives/template', { template: tplBody(`c${room}`, '超限线') });
    assert.equal(out.status, 200);
    // 落盘核验：c0 是 store 来源，删除=从 store 移除（无墓碑——墓碑只防 config/内置复活）；
    // 超限线在盘上
    const disk = JSON.parse(readFileSync(join(h.dataDir, 'narratives.json'), 'utf8')) as { deletedIds: string[]; templates: Array<{ id: string }> };
    assert.equal(disk.deletedIds.includes('c0'), false);
    assert.equal(disk.templates.some((t) => t.id === 'c0'), false);
    assert.ok(disk.templates.some((t) => t.id === `c${room}`));
  } finally { h.dispose(); }
});

test('内置模板删除=墓碑；同 id PUT 复活', async () => {
  const h = await mount();
  try {
    let out = await h.call('DELETE', '/maze/narratives/template', { templateId: 'fix-line' });
    assert.equal(out.status, 200);
    out = await h.call('GET', '/maze/narratives/state');
    const ids = ((out.json as { templates?: Array<{ id: string }> }).templates ?? []).map((t) => t.id);
    assert.ok(!ids.includes('fix-line'), '墓碑后内置不可见');
    // 同 id PUT：墓碑解除，自定义形态顶上
    out = await h.call('PUT', '/maze/narratives/template', { template: tplBody('fix-line', '自定义修复线') });
    assert.equal(out.status, 200);
    const disk = JSON.parse(readFileSync(join(h.dataDir, 'narratives.json'), 'utf8')) as { deletedIds: string[] };
    assert.equal(disk.deletedIds.includes('fix-line'), false, '复活清墓碑');
  } finally { h.dispose(); }
});

test('常驻开关：未选故事线 400、会话未打开 404、开关写会话日志并刷新快照（宿主无持久化监听也算成功）', async () => {
  const h = await mount({}, { flushResult: false });
  try {
    // 参数形状不对：400
    let out = await h.call('PUT', '/maze/narratives/resident', { sessionId: '', enabled: true });
    assert.equal(out.status, 400);
    // 没选故事线就开：400（常驻依赖选中故事线）
    out = await h.call('PUT', '/maze/narratives/resident', { sessionId: 's1', enabled: true });
    assert.equal(out.status, 400);
    assert.ok(String((out.json as { error?: string }).error).includes('先选一条故事线'));
    // 选一条再开：200，记录落进会话日志（关闭也记一条，保留开启时的故事线；记录带着所属会话 id）
    out = await h.call('POST', '/maze/narratives/select', { templateId: 'feature-line' });
    assert.equal(out.status, 200);
    out = await h.call('PUT', '/maze/narratives/resident', { sessionId: 's1', enabled: true });
    assert.equal(out.status, 200);
    assert.deepEqual((out.json as { resident?: unknown }).resident, { enabled: true, templateId: 'feature-line' });
    assert.deepEqual(h.sessionEvents(), [{ type: 'plugin:dsh-maze/resident', data: { enabled: true, templateId: 'feature-line', sessionId: 's1' }, ignorable: true }]);
    // GET ?session= 带该会话的常驻态；不带 session 恒为关闭态
    out = await h.call('GET', '/maze/narratives/state?session=s1');
    assert.deepEqual((out.json as { resident?: unknown }).resident, { enabled: true, templateId: 'feature-line' });
    out = await h.call('GET', '/maze/narratives/state');
    assert.deepEqual((out.json as { resident?: unknown }).resident, { enabled: false, templateId: '' });
    // 会话未打开：404
    out = await h.call('PUT', '/maze/narratives/resident', { sessionId: 'nope', enabled: false });
    assert.equal(out.status, 404);
    assert.equal(h.warns.length, 0, '无持久化监听不是失败，不告警');
  } finally { h.dispose(); }
});

test('常驻快照：缓存未命中时按会话日志回填（重启后的界面快照），未打开的会话为关闭态', async () => {
  const h = await mount();
  try {
    // 模拟上一进程写下的记录：直接在会话日志里，插件的读缓存是空的
    h.sessionEvents().push({ type: 'plugin:dsh-maze/resident', data: { enabled: true, templateId: 'fix-line', sessionId: 's1' }, ignorable: true });
    let out = await h.call('GET', '/maze/narratives/state?session=s1');
    assert.deepEqual((out.json as { resident?: unknown }).resident, { enabled: true, templateId: 'fix-line' });
    out = await h.call('GET', '/maze/narratives/state?session=nope');
    assert.deepEqual((out.json as { resident?: unknown }).resident, { enabled: false, templateId: '' });
    // 回填之后正常关闭：记录写的是关闭当时选中的故事线
    await h.call('POST', '/maze/narratives/select', { templateId: 'feature-line' });
    out = await h.call('PUT', '/maze/narratives/resident', { sessionId: 's1', enabled: false });
    assert.equal(out.status, 200);
    out = await h.call('GET', '/maze/narratives/state?session=s1');
    assert.deepEqual((out.json as { resident?: unknown }).resident, { enabled: false, templateId: 'feature-line' });
  } finally { h.dispose(); }
});

test('常驻开关：落盘失败只告警不回滚（记录已进日志）；session/event 里的常驻记录会刷新缓存', async () => {
  const h = await mount({}, { flushError: new Error('disk full') });
  try {
    await h.call('POST', '/maze/narratives/select', { templateId: 'fix-line' });
    // 落盘失败：记录已在日志里，开关照常生效，只留一条带原因的告警
    let out = await h.call('PUT', '/maze/narratives/resident', { sessionId: 's1', enabled: true });
    assert.equal(out.status, 200);
    out = await h.call('GET', '/maze/narratives/state?session=s1');
    assert.deepEqual((out.json as { resident?: unknown }).resident, { enabled: true, templateId: 'fix-line' });
    assert.equal(h.warns.length, 1);
    assert.ok(h.warns[0]?.includes('disk full'));
    // 另一窗口/重放写入的记录经 session/event 到达：缓存随之刷新
    h.emit('session/event', { type: 'plugin:dsh-maze/resident', ignorable: true, data: { enabled: true, templateId: 'fix-line', sessionId: 's1' } });
    out = await h.call('GET', '/maze/narratives/state?session=s1');
    assert.deepEqual((out.json as { resident?: unknown }).resident, { enabled: true, templateId: 'fix-line' });
    // 坏记录不覆盖缓存
    h.emit('session/event', { type: 'plugin:dsh-maze/resident', ignorable: true, data: { enabled: 'yes' } });
    out = await h.call('GET', '/maze/narratives/state?session=s1');
    assert.equal(((out.json as { resident?: { enabled: boolean } }).resident)?.enabled, true);
    // 别的会话的记录不覆盖缓存（fork 子代理重放父会话日志前缀时的记录属于父会话）
    await h.call('POST', '/maze/narratives/select', { templateId: 'review-panel' });
    h.emit('session/event', { type: 'plugin:dsh-maze/resident', ignorable: true, data: { enabled: false, templateId: 'review-panel', sessionId: 's2' } });
    out = await h.call('GET', '/maze/narratives/state?session=s1');
    assert.deepEqual((out.json as { resident?: unknown }).resident, { enabled: true, templateId: 'fix-line' });
  } finally { h.dispose(); }
});

test('常驻开关：宿主没有 sessions 服务回 503；记录被会话日志拒绝回 500、读缓存不变并告警', async () => {
  const bare = await mount({}, { withSessions: false });
  try {
    // 路由照常注册：服务缺席只在开关那一步报 503，其余功能不受影响
    let out = await bare.call('GET', '/maze/narratives/state');
    assert.equal(out.status, 200);
    await bare.call('POST', '/maze/narratives/select', { templateId: 'feature-line' });
    out = await bare.call('PUT', '/maze/narratives/resident', { sessionId: 's1', enabled: true });
    assert.equal(out.status, 503);
  } finally { bare.dispose(); }

  const rejected = await mount({}, { recordError: 'session not live' });
  try {
    await rejected.call('POST', '/maze/narratives/select', { templateId: 'feature-line' });
    let out = await rejected.call('PUT', '/maze/narratives/resident', { sessionId: 's1', enabled: true });
    assert.equal(out.status, 500);
    assert.ok(String((out.json as { error?: string }).error).includes('session not live'));
    out = await rejected.call('GET', '/maze/narratives/state?session=s1');
    assert.deepEqual((out.json as { resident?: unknown }).resident, { enabled: false, templateId: '' });
    assert.equal(rejected.sessionEvents().length, 0, '被拒绝的记录不进日志');
    assert.equal(rejected.warns.length, 1);
  } finally { rejected.dispose(); }
});

test('常驻系统提示段：开启后系统提示带故事线浓缩并跟随当前选中的故事线；关闭/未选/选中的故事线被删则空；兼容安装版 snapshotEvents() 会话', async () => {
  // 安装版 Session 只暴露 snapshotEvents()（没有 events）：这条链在真机上出过「开关显示已开，系统提示却恒空」
  const h = await mount({}, { sessionShape: 'snapshot' });
  try {
    const section = () => h.sectionText('maze:resident', { agent: { session: h.session() } });
    assert.equal(section(), '', '没开常驻：空段');
    assert.equal(h.sectionText('maze:resident', {}), '', '没有主会话（子 agent 的请求）：空段');
    // 选中故事线但没开常驻：仍然空
    await h.call('POST', '/maze/narratives/select', { templateId: 'feature-line' });
    assert.equal(section(), '');
    // 开启：浓缩后的故事线进系统提示（拆解判断 + 环列表 + 派活规矩，并行上限预计算）
    let out = await h.call('PUT', '/maze/narratives/resident', { sessionId: 's1', enabled: true });
    assert.equal(out.status, 200);
    const on = section();
    assert.ok(on.startsWith('【功能开发线 · 常驻】'), on.slice(0, 40));
    assert.ok(on.includes('一、先判断自己做还是派') && on.includes('请用户勾选') && on.includes('四、派活规矩'), '四段齐全');
    assert.ok(on.includes('- 实现：Teddy（环境默认，最多 2 路并行）。'), '功能开发线的执行环：Teddy、并行上限 2');
    // fork 子代理：日志是父会话（s1）的前缀、含 s1 的常驻记录，但它是另一个会话——不带常驻
    // （否则每条派出去的子任务都会反过来「按故事线拆解派活」）
    assert.equal(h.sectionText('maze:resident', { agent: { session: { id: 'child', snapshotEvents: () => h.sessionEvents() } } }), '', 'fork 子会话不带常驻');
    // 常驻跟随当前选中的故事线：换一条立即生效，不用重开
    await h.call('POST', '/maze/narratives/select', { templateId: 'review-panel' });
    assert.ok(section().startsWith('【多视角评审线 · 常驻】'));
    // 关闭即消失
    await h.call('PUT', '/maze/narratives/resident', { sessionId: 's1', enabled: false });
    assert.equal(section(), '');
    // 选中的故事线被删：常驻失效（关闭态语义），不抛
    await h.call('PUT', '/maze/narratives/template', { template: tplBody('t9', '临时线') });
    await h.call('POST', '/maze/narratives/select', { templateId: 't9' });
    await h.call('PUT', '/maze/narratives/resident', { sessionId: 's1', enabled: true });
    assert.ok(section().startsWith('【临时线 · 常驻】'));
    await h.call('DELETE', '/maze/narratives/template', { templateId: 't9' });
    assert.equal(section(), '');
    assert.equal(h.warns.length, 0);
  } finally { h.dispose(); }
});

test('读取先于会话载入：GET ?session= 等会话进入活跃态后按日志回填；一直等不到按关闭态', async () => {
  // 切会话瞬间（或启动时恢复上次会话）：客户端的读取可能先于宿主把会话载入会话服务。
  // 立刻回关闭态会让界面一直停在错的开关上（真机上出过：重启后点开常驻已开的旧会话，胶囊不带「常驻」）
  const slow = await mount({}, { sessionLiveAfter: 3 });
  try {
    slow.sessionEvents().push({ type: 'plugin:dsh-maze/resident', data: { enabled: true, templateId: 'fix-line', sessionId: 's1' }, ignorable: true });
    const out = await slow.call('GET', '/maze/narratives/state?session=s1');
    assert.deepEqual((out.json as { resident?: unknown }).resident, { enabled: true, templateId: 'fix-line' }, '前几次查不到会话，等到载入后按日志回填');
  } finally { slow.dispose(); }
  // 会话始终不活跃：等满上限才按未打开（关闭态）回
  const gone = await mount({}, { sessionLiveAfter: Number.POSITIVE_INFINITY });
  try {
    const started = Date.now();
    const out = await gone.call('GET', '/maze/narratives/state?session=s1');
    assert.deepEqual((out.json as { resident?: unknown }).resident, { enabled: false, templateId: '' });
    assert.ok(Date.now() - started >= 1900, `应等满等待上限，实际 ${Date.now() - started}ms`);
  } finally { gone.dispose(); }
});

test('常驻提示预览：未选故事线 400；选中后返回的文本与系统提示段逐字相同，并跟随选中的故事线', async () => {
  const h = await mount({});
  try {
    let out = await h.call('GET', '/maze/narratives/resident-prompt');
    assert.equal(out.status, 400, '未选故事线：没有可预览的提示');
    assert.equal(out.json.error, '先选一条故事线');
    await h.call('POST', '/maze/narratives/select', { templateId: 'feature-line' });
    out = await h.call('GET', '/maze/narratives/resident-prompt');
    assert.equal(out.status, 200);
    assert.deepEqual(out.json.template, { id: 'feature-line', name: '功能开发线' });
    // 常驻没开：系统提示段是空的，预览照样给出「开了会发什么」
    assert.equal(h.sectionText('maze:resident', { agent: { session: h.session() } }), '');
    await h.call('PUT', '/maze/narratives/resident', { sessionId: 's1', enabled: true });
    const section = h.sectionText('maze:resident', { agent: { session: h.session() } });
    assert.equal(out.json.text, section, '预览文本 = 随请求发送的常驻段');
    // 换选故事线：预览与系统提示段一起跟着变
    await h.call('POST', '/maze/narratives/select', { templateId: 'review-panel' });
    out = await h.call('GET', '/maze/narratives/resident-prompt');
    assert.deepEqual(out.json.template, { id: 'review-panel', name: '多视角评审线' });
    assert.equal(out.json.text, h.sectionText('maze:resident', { agent: { session: h.session() } }));
    assert.notEqual(out.json.text, section, '两条故事线的常驻段不同');
    // 删掉选中的故事线：选中态一并清空，预览与系统提示段一起回「未选」
    await h.call('DELETE', '/maze/narratives/template', { templateId: 'review-panel' });
    out = await h.call('GET', '/maze/narratives/resident-prompt');
    assert.equal(out.status, 400);
    assert.equal(h.sectionText('maze:resident', { agent: { session: h.session() } }), '');
    assert.equal((await h.call('POST', '/maze/narratives/resident-prompt')).status, 405);
  } finally { h.dispose(); }
});

test('常驻系统提示段逐字保留：故事线提示词里的 {{…}} 不当变量替换', async () => {
  const h = await mount({});
  try {
    assert.deepEqual(h.sectionFlags('maze:resident'), { interpolate: false });
    // 真机上出过：首环提示词带 {{name}} 时，开着常驻的会话每一步都报 unknown prompt variable，整轮失败
    const braces = tplBody('t-braces', '模板语法线');
    braces.layers[0]!.prompt = '每条用户消息先归类。{{name}} 是模板写法的示例，按原样理解。';
    assert.equal((await h.call('PUT', '/maze/narratives/template', { template: braces })).status, 200);
    await h.call('POST', '/maze/narratives/select', { templateId: 't-braces' });
    await h.call('PUT', '/maze/narratives/resident', { sessionId: 's1', enabled: true });
    const section = h.sectionText('maze:resident', { agent: { session: h.session() } });
    assert.ok(section.includes('{{name}} 是模板写法的示例'), '常驻段原样带着 {{name}}');
  } finally { h.dispose(); }
});
