/**
 * 常驻提示：把一条故事线浓缩成每一步都带上的系统提示段。
 *
 * 与启程消息（narrative-script）共用同一份模板，差别在用法：启程是
 * 一次性的对话消息（拆解后停下等确认、带 workflow 脚本骨架）；常驻是
 * 开关打开期间每一步请求模型前都重新拼进去的系统提示——不进对话历史，
 * 压缩冲不掉，关掉即消失。常驻与启程走同一条流程——判断、拆解、弹窗请用户审核——
 * 差别在确认之后：启程立即按环节执行，常驻是把勾中的任务记下来、合适的时候再派。
 * 程序只拼装流程：自己做还是派（首环提示词，来自故事线）/ 请用户勾选 / 派给谁（用哪个模型）/
 * 派出去与冲突等待的规矩；怎么拆、脚本怎么写、在跑排队的账都由主会话自己管。
 * @module dsh-maze/resident
 */

import { type NarrativeHost, type NarrativeLayer, type NarrativeTemplate } from './narratives.js'
import { type HostNameLookUp } from './narrative-script.js'

/**
 * 派活规矩的固定文字（每条故事线都一样）：后台派出去 + 冲突等待。
 * 派出去的授权来自用户在弹窗里的勾选（见下面的勾选确认）；只交代用哪个模型、冲突怎么等，
 * 在跑和排队的任务怎么记、脚本怎么写由主会话自己管。
 */
const RULES = [
  '四、派活规矩',
  // 派出去的授权=用户的勾选：workflow 工具自带的说明是「用户明确要求才用 workflow，一两次委派优先 subagent」，
  // 只有 workflow 能按故事线指定的模型派活，所以点明勾选即用户的要求。
  // 后台启动=工具立即返回，结果随完成通知自动回到主会话（新开一轮），主会话不阻塞；
  // 宿主 job 工具的提示要求「给出最终答复前收集仍在跑的 job」，所以点明结果会自动回来、不必等。
  '1. 用户在勾选卡上勾中的任务，就是他要求你用 workflow 派的活：用 workflow 后台启动（run_in_background: true），按上面指定的模型派出去。派出去就结束这一轮，不用等它跑完：结果会随完成通知自动回来，到时再检查完成情况并告诉用户。',
  // 冲突等待：同一批文件并行改会互相覆盖，依赖在跑任务的结果要等它完成。
  // 排队的任务只存在于主会话自己的回复里（宿主只记在跑的），所以要求写明在等谁；
  // 唤醒点是完成通知或用户再来消息，不另加机制。
  '2. 新任务会和在跑的任务改到同一批文件或模块，或者要用它们的结果时，先不派，记为排队任务，在回复里写明在等谁；等那些任务完成，或用户再来消息时，再把不冲突的派出去。这期间照常做别的事。',
]

/** 接待员的路由（provider/model 都没配=跟随环境默认）：告诉主会话这一环派活用哪个模型。
 *  两个字段各自独立可配——只配其中一个时只显示配了的那个。 */
function routeOf(host: NarrativeHost): string {
  const parts: string[] = []
  if (host.agent !== '') parts.push(host.agent)
  if (host.model !== '') parts.push(host.model)
  return parts.length === 0 ? '环境默认' : parts.join('/')
}

/** 「请用户勾选」一段的收尾，拆不拆分子任务的故事线通用。 */
const CONFIRM_TAIL = '勾选的才派；没勾的、用户跳过的都不派，照常结束这一轮。用户另外写了意见的，按意见修订，必要时再确认一次。'

/**
 * 「请用户勾选」一段：勾选卡上的选项跟着故事线走——不拆分子任务的故事线（decompose: false）
 * 整个任务是唯一选项；其余每个子任务一个选项。与启程消息对 decompose 的处理同一口径。
 * @param tpl - 环序模板。
 * @returns 这一段的完整文字。
 */
function confirmSection(tpl: NarrativeTemplate): string {
  const header = `header 用「${tpl.name}·派发确认」。`
  return tpl.decompose === false
    ? `二、要派的，先请用户勾选\n这条故事线不拆分子任务：整个任务作为唯一选项，调用 ask_user_question 请用户勾选要不要派（multi_select: true），${header}\n${CONFIRM_TAIL}`
    : `二、要拆的，先请用户勾选要派的子任务\n把要派的任务拆成子任务，调用 ask_user_question 请用户勾选：每个子任务一个选项（multi_select: true），${header}\n${CONFIRM_TAIL}`
}

/** 多行提示词压成单行（拼进环列表行）。 */
function oneLine(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').trim()
}

/** 回溯说明：质检环失败退回目标环重做（非质检环返回空串）。 */
function retryLine(layer: NarrativeLayer, tpl: NarrativeTemplate): string {
  const rt = layer.retry
  if (rt === undefined) return ''
  const target = tpl.layers.find(l => l.id === rt.toLayerId)?.name ?? rt.toLayerId
  return `不合格的退回「${target}」重做，最多 ${rt.maxRounds} 轮。`
}

/** 环列表行：环名：接待员（路由，最多 N 路并行）。提示词 + 回溯说明。 */
function ringLine(layer: NarrativeLayer, tpl: NarrativeTemplate, hostOf: HostNameLookUp): string {
  const cast = layer.hosts.map(a => `${hostOf(a.hostId) ?? a.hostId}（${routeOf(a)}，最多 ${a.parallel} 路并行）`).join('、')
  return `- ${layer.name}：${cast}。${oneLine(layer.prompt)}${retryLine(layer, tpl)}`
}

/**
 * 合成常驻系统提示段：先判断自己做还是派（首环提示词）/ 请用户勾选要派的任务 /
 * 派给谁（接待员与模型）/ 派活规矩。
 * 默认不派：要拆的先弹窗请用户勾选，勾选的才成为任务（与启程相反——启程默认放行，跳过也执行）。
 * 怎么派不写（子任务怎么拆、脚本怎么写由主会话自己决定）。
 * 「派给谁」只列接待员与模型、不带「用 workflow、按指定模型」：这两点规矩第 1 条已经说了。
 * 单环故事线没有执行环：首环提示词就是全部说明，不派活——勾选确认与派活规矩整段不给。
 * @param tpl - 环序模板。
 * @param hostOf - 接待员名册查找。
 * @returns 完整常驻提示文本。
 */
export function composeResidentPrompt(tpl: NarrativeTemplate, hostOf: HostNameLookUp): string {
  const first = tpl.layers[0]!
  const title = `【${tpl.name} · 常驻】`
  const execRings = tpl.layers.slice(1)
  if (execRings.length === 0) {
    return `${title}你按这条故事线工作，每条用户消息都走下面的流程，不需要用户输入命令。\n\n这条故事线只有一环：全部在当前会话直接完成，不派活。\n${oneLine(first.prompt)}`
  }
  const head = `${title}你按这条故事线工作，每条用户消息都走下面的流程，不需要用户输入命令。`
  const rings = execRings.map(layer => ringLine(layer, tpl, hostOf)).join('\n')
  return `${head}

一、先判断自己做还是派
${oneLine(first.prompt)}

${confirmSection(tpl)}

三、派给谁
${rings}

${RULES.join('\n')}`
}

/**
 * 常驻状态：开关 + 绑定的故事线（关闭时也保留 templateId，供界面回显）。
 */
export interface ResidentState {
  readonly enabled: boolean
  readonly templateId: string
}

/** 会话日志里的一条常驻记录：状态 + 它所属的主会话 id。 */
export interface ResidentRecord extends ResidentState {
  readonly sessionId: string
}

/** 会话日志里的常驻记录类型（plugin 记录是表外 ignorable 事件，无需声明合并进 SessionEventMap）。 */
export const RESIDENT_RECORD_TYPE = 'plugin:dsh-maze/resident'

/** 关闭态的初始值。 */
export const RESIDENT_OFF: ResidentState = Object.freeze({ enabled: false, templateId: '' })

/**
 * 解析一条常驻记录的 data；形状不对返回 undefined（坏记录跳过，不让整段会话读不出来）。
 * @param data - 记录 data（未知来源的 JSON）。
 * @returns 合法的常驻记录，或 undefined。
 */
export function residentFromRecord(data: unknown): ResidentRecord | undefined {
  if (typeof data !== 'object' || data === null) return undefined
  const { enabled, templateId, sessionId } = data as { enabled?: unknown; templateId?: unknown; sessionId?: unknown }
  if (typeof enabled !== 'boolean' || typeof templateId !== 'string') return undefined
  if (typeof sessionId !== 'string' || sessionId === '') return undefined
  return { enabled, templateId, sessionId }
}

/**
 * 记录去掉所属会话 id：界面快照、读缓存与接口响应只暴露开关状态。
 * @param record - 一条合法常驻记录。
 * @returns 只含 enabled / templateId 的状态。
 */
export function toResidentState(record: ResidentRecord): ResidentState {
  return { enabled: record.enabled, templateId: record.templateId }
}

/** 会话日志事件的只读最小视图（只用到判定记录所需的三个字段）。 */
export interface RecordEvent {
  readonly type: string
  readonly ignorable?: boolean
  readonly data?: unknown
}

/**
 * 倒序扫会话日志，取本会话最近一条合法常驻记录（每次开关都会追加一条记录，最后一条为准）。
 * 只认 sessionId 相同的记录：fork 子代理带着父会话日志的前缀（里面有父会话的常驻记录），
 * 但它是另一个会话，不跟着常驻——否则每条派出去的子任务都会反过来「按故事线拆解派活」。
 * @param events - 会话日志（只读）。
 * @param sessionId - 要读取的会话 id。
 * @returns 最近一条本会话记录的状态；没有=关闭态。
 */
export function residentFromEvents(events: readonly RecordEvent[], sessionId: string): ResidentState {
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i]!
    if (ev.type !== RESIDENT_RECORD_TYPE || ev.ignorable !== true) continue
    const record = residentFromRecord(ev.data)
    // 坏记录跳过继续往前找：最新一条坏了不该把开关状态打回关闭
    if (record === undefined || record.sessionId !== sessionId) continue
    return toResidentState(record)
  }
  return RESIDENT_OFF
}

/**
 * 取会话的事件快照，供倒序扫描常驻记录。宿主两个构建的 Session 暴露面不同：安装版是
 * snapshotEvents()（全量快照，下次追加前复用），checkout 是 events getter。
 * @param session - 宿主的会话对象（跨构建，未知形状）。
 * @returns 事件数组；两种暴露面都没有时 undefined，调用方按关闭态处理。
 */
export function sessionEventsOf(session: unknown): readonly RecordEvent[] | undefined {
  if (typeof session !== 'object' || session === null) return undefined
  const s = session as { events?: unknown; snapshotEvents?: unknown }
  if (Array.isArray(s.events)) return s.events as readonly RecordEvent[]
  if (typeof s.snapshotEvents !== 'function') return undefined
  const snapshot = (s.snapshotEvents as () => unknown).call(session)
  return Array.isArray(snapshot) ? snapshot as readonly RecordEvent[] : undefined
}
