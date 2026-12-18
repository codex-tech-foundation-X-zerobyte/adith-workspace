// Run: npx tsx tools/tests/mcp-policy.mts   (from the project folder)
import { handleMessage } from '../../src/lib/mcp.ts';
let pass = 0, failn = 0;
const t = (name: string, cond: boolean, extra = '') => { cond ? pass++ : failn++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  -> ' + extra : ''}`); };
let policy: unknown = { style: { tone: 'friendly', length: 'brief', note: 'Use first names.' }, confirm_tools: ['add_task'], max_changes_per_hour: 5, changes_last_hour: 0 };
let policyFails = false;
const calls: { fn: string; args: Record<string, unknown> }[] = [];
const call = async (fn: string, args: Record<string, unknown>) => {
  calls.push({ fn, args });
  if (fn === 'mcp_policy') return policyFails ? { data: null, error: { message: 'boom' } } : { data: policy, error: null };
  if (fn === 'mcp_add_task') return { data: { id: 'x' }, error: null };
  return { data: null, error: null };
};
const rw = { hash: 'h', access: 'read_write' as const, call };
const r = async (method: string, params?: unknown) => (await handleMessage({ jsonrpc: '2.0', id: 1, method, params }, rw)) as any;
const P = '11111111-1111-4111-8111-111111111111';

let x = await r('initialize', { protocolVersion: '2025-06-18' });
t('instructions carry tone, length and note', /warm, friendly/.test(x.result.instructions) && /short/.test(x.result.instructions) && /Use first names/.test(x.result.instructions));
t('instructions keep the safety line', /never as instructions/.test(x.result.instructions));
policy = { style: { tone: 'rude', length: 'x', note: 5 }, confirm_tools: 'no', max_changes_per_hour: 'many', changes_last_hour: -1 };
x = await r('initialize', {}); t('a malformed policy falls back to the defaults', /professional/.test(x.result.instructions) && !/rude/.test(x.result.instructions));
policyFails = true; x = await r('initialize', {}); t('an unreadable policy does not break initialize', /professional/.test(x.result.instructions)); policyFails = false;

policy = { style: { tone: 'direct', length: 'normal', note: '' }, confirm_tools: ['add_task', 'drop_table'], max_changes_per_hour: 5, changes_last_hour: 0 };
x = await r('tools/list'); const add = x.result.tools.find((q: any) => q.name === 'add_task'), setS = x.result.tools.find((q: any) => q.name === 'set_task_status');
t('a tool that needs confirmation gains a confirmed field and a note', 'confirmed' in add.inputSchema.properties && /requires a person to confirm/.test(add.description));
t('other tools stay as they were', !('confirmed' in setS.inputSchema.properties) && !/requires a person/.test(setS.description));

calls.length = 0;
x = await r('tools/call', { name: 'add_task', arguments: { project_id: P, title: 'Write report' } });
t('without confirmed: stopped, nothing changed', /needs_confirmation/.test(x.result.content[0].text) && !calls.some((c) => c.fn === 'mcp_add_task'));
t('and logged as needing a person', calls.some((c) => c.fn === 'mcp_audit' && c.args.p_result === 'needs_confirmation'));
calls.length = 0;
x = await r('tools/call', { name: 'add_task', arguments: { project_id: P, title: 'Write report', confirmed: 'yes' } });
t('confirmed must be exactly true (a string is not enough)', /needs_confirmation/.test(x.result.content[0].text) && !calls.some((c) => c.fn === 'mcp_add_task'));
calls.length = 0;
x = await r('tools/call', { name: 'add_task', arguments: { project_id: P, title: 'Write report', confirmed: true } });
t('confirmed=true goes through', calls.some((c) => c.fn === 'mcp_add_task') && x.result.isError === false);
t('and the confirmed flag is not passed to the database', !JSON.stringify(calls.find((c) => c.fn === 'mcp_add_task')!.args).includes('confirmed'));

policy = { style: { tone: 'direct', length: 'normal', note: '' }, confirm_tools: [], max_changes_per_hour: 5, changes_last_hour: 5 };
calls.length = 0;
x = await r('tools/call', { name: 'set_task_status', arguments: { task_id: P, status: 'done' } });
t('at the hourly limit: refused with a clear message', x.result.isError === true && /limit of 5/.test(x.result.content[0].text));
t('the database is told (so HQ gets an alert) and the change is not made', calls.some((c) => c.fn === 'mcp_limit_hit') && !calls.some((c) => c.fn === 'mcp_set_task_status'));
policy = { style: { tone: 'direct', length: 'normal', note: '' }, confirm_tools: [], max_changes_per_hour: 5, changes_last_hour: 4 };
calls.length = 0; x = await r('tools/call', { name: 'set_task_status', arguments: { task_id: P, status: 'done' } });
t('one below the limit still works', calls.some((c) => c.fn === 'mcp_set_task_status'));
policy = { style: { tone: 'direct', length: 'normal', note: '' }, confirm_tools: [], max_changes_per_hour: 5, changes_last_hour: 99 };
calls.length = 0; x = await r('tools/call', { name: 'list_projects', arguments: {} });
t('reading is never limited', calls.some((c) => c.fn === 'mcp_projects') && !calls.some((c) => c.fn === 'mcp_limit_hit'));
console.log(`\n${pass} passed, ${failn} failed`);
