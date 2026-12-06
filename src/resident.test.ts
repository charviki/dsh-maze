/**
 * 常驻提示与常驻记录的单元测试：四段结构（含不拆分的故事线）、路由/回溯/并行上限、记录解析与倒序读取。
 * @module dsh-maze/resident.test
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_TEMPLATES, type NarrativeTemplate } from './narratives.js';
import { composeResidentPrompt, RESIDENT_OFF, RESIDENT_RECORD_TYPE, residentFromEvents, residentFromRecord, sessionEventsOf } from './resident.js';

const tpl = (id: string): NarrativeTemplate => {
  const t = BUILTIN_TEMPLATES.find(x => x.id === id);
  if (t === undefined) throw new Error(`missing builtin ${id}`);
  return t;
};
/** 接待员名查询：hosts 名册的宿主替身。 */
const hostOf = (hostId: string): string => ({ dolores: 'Dolores', teddy: 'Teddy', maeve: 'Maeve', bernard: 'Bernard' } as Record<string, string>)[hostId] ?? hostId;

test('composeResidentPrompt：四段齐全（首环提示词 / 勾选确认 / 派给谁 / 派活规矩）；派之前要用户勾选，怎么派不管', () => {
  const text = composeResidentPrompt(tpl('feature-line'), hostOf);
  assert.ok(text.startsWith('【功能开发线 · 常驻】你按这条故事线工作，每条用户消息都走下面的流程，不需要用户输入命令。')); // 头行不带「不必再向用户确认」
  assert.ok(text.includes('一、先判断自己做还是派'));
  assert.ok(text.includes('改动很小、一步就能做完的任务不拆分、不派活，直接完成。')); // 内置首环补句进了常驻
  assert.ok(text.includes('二、要拆的，先请用户勾选要派的子任务\n'));
  assert.ok(text.includes('调用 ask_user_question 请用户勾选：每个子任务一个选项（multi_select: true），header 用「功能开发线·派发确认」。')); // 弹窗标题跟着故事线名
  assert.ok(text.includes('勾选的才派；没勾的、用户跳过的都不派，照常结束这一轮。'));                  // 默认不派：跳过≠放行
  assert.ok(text.includes('三、派给谁\n')); // 标题不带括号：用 workflow、按指定模型已由规矩第 1 条说明
  assert.ok(text.includes('四、派活规矩'));
  assert.ok(!text.includes('不必再向用户确认'));                                                     // 派出去的授权改为用户的勾选
  // 怎么派由主会话自己决定：不给脚本示例、调用写法、子任务写法；在跑的账也由它自己管：不提 job_list / job_output
  for (const absent of ['脚本示例', '调用写法', '子代理是全新会话', 'pipeline(', '```js', 'job_list', 'job id', 'job_output']) {
    assert.ok(!text.includes(absent), `不该出现：${absent}`);
  }
});

test('composeResidentPrompt：环行带接待员、路由与并行数（配了路由=指定模型）；回溯行指向目标环', () => {
  // 给 Teddy/Maeve 配上路由（内置默认 agent/model 空串），验证环行里带 provider/model
  const base = tpl('feature-line');
  const routed: NarrativeTemplate = {
    ...base,
    layers: base.layers.map((l, i) => i === 0 ? l : { ...l, hosts: l.hosts.map(h => ({ ...h, agent: 'zai-coding-cn', model: h.hostId === 'teddy' ? 'glm-5.3-flash' : 'glm-5.4' })) }),
  };
  const text = composeResidentPrompt(routed, hostOf);
  assert.ok(text.includes('- 实现：Teddy（zai-coding-cn/glm-5.3-flash，最多 2 路并行）。'));
  assert.ok(text.includes('- 质检：Maeve（zai-coding-cn/glm-5.4，最多 1 路并行）。'));
  assert.ok(text.includes('不合格的退回「实现」重做，最多 2 轮。'));
  assert.ok(text.includes('按上面指定的模型派出去'));                      // 规矩指向「派给谁」里的模型
});

test('composeResidentPrompt：路由全空=跟随环境默认；单环故事线只给首环提示词、不带勾选确认与派活规矩', () => {
  const text = composeResidentPrompt(tpl('feature-line'), hostOf);
  assert.ok(text.includes('- 实现：Teddy（环境默认，最多 2 路并行）。'));   // 不带 provider/model=跟随环境默认
  const single: NarrativeTemplate = { id: 'solo', name: '单环线', goalHint: '', layers: [{ id: 'only', name: '直通', prompt: '直接完成。', hosts: [] }] };
  const solo = composeResidentPrompt(single, hostOf);
  assert.equal(solo, '【单环线 · 常驻】你按这条故事线工作，每条用户消息都走下面的流程，不需要用户输入命令。\n\n这条故事线只有一环：全部在当前会话直接完成，不派活。\n直接完成。');
  assert.ok(!solo.includes('派活规矩'));                                  // 不派活的故事线不给派活规矩
  assert.ok(!solo.includes('ask_user_question'));                         // 也不弹窗
  assert.ok(!solo.includes('workflow'));
});

test('composeResidentPrompt：自动派发线=为常驻准备的故事线（首环分流、不设质检环、派活规矩写成主会话不阻塞）', () => {
  const text = composeResidentPrompt(tpl('daily-line'), hostOf);
  assert.ok(text.startsWith('【自动派发线 · 常驻】'));
  assert.ok(text.includes('一、先判断自己做还是派\n每条用户消息先归类'));  // 首环提示词原样成为第一段
  assert.ok(text.includes('一次检索就能答的查询和讨论直接回答，不拆分、不派活'));
  assert.ok(text.includes('header 用「自动派发线·派发确认」。'));
  assert.ok(text.includes('- 实现：Teddy（环境默认，最多 2 路并行）。'));
  assert.ok(!text.includes('- 质检：'));                                  // 不设质检环：完成情况由主会话核对
  // 派活规矩对所有故事线生效：勾选=用户要求用 workflow、后台派出去、派出去就结束本轮、结果自动回来、冲突的记为排队任务
  const common = composeResidentPrompt(tpl('feature-line'), hostOf);
  for (const must of ['用户在勾选卡上勾中的任务，就是他要求你用 workflow 派的活', 'run_in_background: true', '派出去就结束这一轮', '结果会随完成通知自动回来', '记为排队任务，在回复里写明在等谁', '用户再来消息时，再把不冲突的派出去']) {
    assert.ok(text.includes(must), `自动派发线缺：${must}`);
    assert.ok(common.includes(must), `功能开发线缺：${must}`);
  }
});

test('composeResidentPrompt：不拆分子任务的故事线——整个任务是勾选卡上的唯一选项，不说「拆成子任务」', () => {
  const text = composeResidentPrompt(tpl('review-panel'), hostOf);
  assert.ok(text.startsWith('【多视角评审线 · 常驻】'));
  assert.ok(text.includes('一、先判断自己做还是派\n确认评审对象与结论标准；不拆分子任务，整体评审。')); // 首环提示词原样
  // 勾选一段跟着 decompose: false 换说法，与首环的「不拆分子任务」不打架
  assert.ok(text.includes('二、要派的，先请用户勾选\n这条故事线不拆分子任务：整个任务作为唯一选项，调用 ask_user_question 请用户勾选要不要派（multi_select: true），header 用「多视角评审线·派发确认」。\n'));
  assert.ok(text.includes('勾选的才派；没勾的、用户跳过的都不派，照常结束这一轮。'));
  assert.ok(!text.includes('拆成子任务'));
  assert.ok(text.includes('三、派给谁\n')); // 评审与裁决两环照常列出
  assert.ok(text.includes('四、派活规矩'));
});

test('composeResidentPrompt：环里多位接待员逐位列出（各带路由与并行数）', () => {
  const panel: NarrativeTemplate = {
    id: 'two-hosts', name: '双接待员线', goalHint: '',
    layers: [
      { id: 'first', name: '分流', prompt: '先归类。', hosts: [] },
      { id: 'work', name: '实现', prompt: '实现。', hosts: [{ hostId: 'teddy', agent: '', model: '', parallel: 1 }, { hostId: 'maeve', agent: 'codex', model: 'o4-mini', parallel: 2 }] },
    ],
  };
  const text = composeResidentPrompt(panel, hostOf);
  assert.ok(text.includes('- 实现：Teddy（环境默认，最多 1 路并行）、Maeve（codex/o4-mini，最多 2 路并行）。实现。'));
  // 两个字段各自独立可配：只配其中一个时只显示配了的那个，不留「codex/」或「/glm-5.4」
  const half: NarrativeTemplate = {
    ...panel,
    layers: [
      { id: 'first', name: '分流', prompt: '先归类。', hosts: [] },
      { id: 'work', name: '实现', prompt: '实现。', hosts: [{ hostId: 'teddy', agent: '', model: 'glm-5.4', parallel: 1 }, { hostId: 'maeve', agent: 'codex', model: '', parallel: 2 }] },
    ],
  };
  assert.ok(composeResidentPrompt(half, hostOf).includes('- 实现：Teddy（glm-5.4，最多 1 路并行）、Maeve（codex，最多 2 路并行）。'));
});

test('residentFromRecord：只接受 enabled 布尔 + templateId 字符串 + sessionId 非空字符串', () => {
  const full = { enabled: true, templateId: 'feature-line', sessionId: 's1' };
  assert.deepEqual(residentFromRecord(full), full);
  assert.equal(residentFromRecord({ enabled: 'yes', templateId: 'x', sessionId: 's1' }), undefined);
  assert.equal(residentFromRecord({ enabled: true, templateId: 'x' }), undefined);            // 缺 sessionId
  assert.equal(residentFromRecord({ enabled: true, templateId: 'x', sessionId: '' }), undefined); // 空 sessionId
  assert.equal(residentFromRecord(null), undefined);
  assert.equal(residentFromRecord('plugin:dsh-maze/resident'), undefined);
});

test('residentFromEvents：倒序取本会话最近一条合法记录；坏记录与别的会话的记录跳过；无记录=关闭态', () => {
  const ev = (data: unknown, ignorable = true) => ({ type: RESIDENT_RECORD_TYPE, ignorable, data });
  const other = { type: 'turn/start', data: {} };
  assert.deepEqual(residentFromEvents([], 's1'), RESIDENT_OFF);
  assert.deepEqual(residentFromEvents([other, ev({ enabled: true, templateId: 'feature-line', sessionId: 's1' }), other, ev({ enabled: false, templateId: 'fix-line', sessionId: 's1' })], 's1'),
    { enabled: false, templateId: 'fix-line' });                         // 最后一条为准（关也保留 templateId）
  assert.deepEqual(residentFromEvents([ev({ enabled: true, templateId: 'a', sessionId: 's1' }), ev({ broken: true })], 's1'),
    { enabled: true, templateId: 'a' });                                 // 最新一条坏了往前找
  assert.deepEqual(residentFromEvents([ev({ enabled: true, templateId: 'a' }, false)], 's1'), RESIDENT_OFF); // 非 ignorable 不算插件记录
  assert.deepEqual(residentFromEvents([other, { type: RESIDENT_RECORD_TYPE, ignorable: true }], 's1'), RESIDENT_OFF); // 无 data
  // fork 子代理：日志是父会话的前缀，里面的常驻记录属于父会话（s1），子会话（s2）不跟着常驻
  const parentPrefix = [ev({ enabled: true, templateId: 'feature-line', sessionId: 's1' }), other];
  assert.deepEqual(residentFromEvents(parentPrefix, 's2'), RESIDENT_OFF);
  // 响应里不暴露记录所属的 sessionId（只含开关状态）
  assert.deepEqual(Object.keys(residentFromEvents(parentPrefix, 's1')).sort(), ['enabled', 'templateId']);
});

test('sessionEventsOf：兼容两种会话暴露面——checkout 的 events getter 与安装版的 snapshotEvents()', () => {
  const log = [{ type: RESIDENT_RECORD_TYPE, ignorable: true, data: { enabled: true, templateId: 'feature-line', sessionId: 's1' } }];
  assert.equal(sessionEventsOf({ events: log }), log);                       // checkout：直接是数组
  // 安装版：snapshotEvents 是原型方法，内部读 this——必须以会话对象为 this 调用
  class InstalledSession { constructor(private readonly inner: unknown[]) {} snapshotEvents() { return this.inner; } }
  const installed = new InstalledSession(log);
  assert.equal(sessionEventsOf(installed), log);
  assert.equal(sessionEventsOf({ snapshotEvents: () => 'nope' }), undefined); // 返回非数组按没有处理
  assert.equal(sessionEventsOf({ id: 's1' }), undefined);
  assert.equal(sessionEventsOf(undefined), undefined);
  assert.equal(sessionEventsOf('session'), undefined);
  // 端到端：安装版形状的会话经倒序扫描得到开启态
  assert.deepEqual(residentFromEvents(sessionEventsOf(installed) ?? [], 's1'), { enabled: true, templateId: 'feature-line' });
});
