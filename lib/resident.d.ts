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
import { type NarrativeTemplate } from './narratives.js';
import { type HostNameLookUp } from './narrative-script.js';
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
export declare function composeResidentPrompt(tpl: NarrativeTemplate, hostOf: HostNameLookUp): string;
/**
 * 常驻状态：开关 + 绑定的故事线（关闭时也保留 templateId，供界面回显）。
 */
export interface ResidentState {
    readonly enabled: boolean;
    readonly templateId: string;
}
/** 会话日志里的一条常驻记录：状态 + 它所属的主会话 id。 */
export interface ResidentRecord extends ResidentState {
    readonly sessionId: string;
}
/** 会话日志里的常驻记录类型（plugin 记录是表外 ignorable 事件，无需声明合并进 SessionEventMap）。 */
export declare const RESIDENT_RECORD_TYPE = "plugin:dsh-maze/resident";
/** 关闭态的初始值。 */
export declare const RESIDENT_OFF: ResidentState;
/**
 * 解析一条常驻记录的 data；形状不对返回 undefined（坏记录跳过，不让整段会话读不出来）。
 * @param data - 记录 data（未知来源的 JSON）。
 * @returns 合法的常驻记录，或 undefined。
 */
export declare function residentFromRecord(data: unknown): ResidentRecord | undefined;
/**
 * 记录去掉所属会话 id：界面快照、读缓存与接口响应只暴露开关状态。
 * @param record - 一条合法常驻记录。
 * @returns 只含 enabled / templateId 的状态。
 */
export declare function toResidentState(record: ResidentRecord): ResidentState;
/** 会话日志事件的只读最小视图（只用到判定记录所需的三个字段）。 */
export interface RecordEvent {
    readonly type: string;
    readonly ignorable?: boolean;
    readonly data?: unknown;
}
/**
 * 倒序扫会话日志，取本会话最近一条合法常驻记录（每次开关都会追加一条记录，最后一条为准）。
 * 只认 sessionId 相同的记录：fork 子代理带着父会话日志的前缀（里面有父会话的常驻记录），
 * 但它是另一个会话，不跟着常驻——否则每条派出去的子任务都会反过来「按故事线拆解派活」。
 * @param events - 会话日志（只读）。
 * @param sessionId - 要读取的会话 id。
 * @returns 最近一条本会话记录的状态；没有=关闭态。
 */
export declare function residentFromEvents(events: readonly RecordEvent[], sessionId: string): ResidentState;
/**
 * 取会话的事件快照，供倒序扫描常驻记录。宿主两个构建的 Session 暴露面不同：安装版是
 * snapshotEvents()（全量快照，下次追加前复用），checkout 是 events getter。
 * @param session - 宿主的会话对象（跨构建，未知形状）。
 * @returns 事件数组；两种暴露面都没有时 undefined，调用方按关闭态处理。
 */
export declare function sessionEventsOf(session: unknown): readonly RecordEvent[] | undefined;
