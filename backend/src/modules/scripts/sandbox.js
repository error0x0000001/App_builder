import { newQuickJSAsyncWASMModule, shouldInterruptAfterDeadline } from 'quickjs-emscripten';

/**
 * Where a script runs. QuickJS compiled to WebAssembly: a separate JavaScript engine with its own heap, so a script has no `process`, no `require`,
 * no network and no file system — only what is handed in below. (Node's `vm` is NOT a security boundary; this is.) Limits per run: wall-clock deadline
 * (an interrupt handler stops even `while (true) {}`), memory, stack depth, log size, and the number of host calls (set by the caller).
 *
 * Guest code sees `record`, `records`, `user`, `trigger`, `params` as plain data and a small API (`db`, `http`, `notify`, `console`) built on ONE host
 * function, `__call(name, json)`; everything the script can do to the world goes through the caller's `host(name, args)`.
 */
/**
 * A WASM module built for async host calls (asyncify) can have only ONE call suspended at a time, so two scripts waiting on the database
 * inside the same module abort it. Every run therefore leases a slot with its own module; when all are busy the run waits in a bounded
 * queue and, past its wait limit or a full queue, is refused with `Busy` (the caller answers 503) — load never crashes the process.
 * SCRIPTS_CONCURRENCY slots (default 4), SCRIPTS_QUEUE waiting runs (default 200), 10 s maximum wait.
 */
const SLOTS = Math.max(1, Number(process.env.SCRIPTS_CONCURRENCY) || 4);
const PER_TENANT = Math.max(1, Number(process.env.SCRIPTS_PER_TENANT) || Math.max(1, Math.floor(SLOTS / 2))); // one organisation never takes every slot
const MAX_QUEUE = Math.max(0, Number(process.env.SCRIPTS_QUEUE) || 200);
const MAX_WAIT_MS = 10_000;
const slots = Array.from({ length: SLOTS }, () => ({ mod: null, busy: false, tenant: null }));
const waiting = [];
const tenantBusy = new Map();
const busy = () => Object.assign(new Error('Scripts are busy right now, try again in a moment'), { name: 'Busy' });
const take = (slot, tenant) => { slot.busy = true; slot.tenant = tenant; tenantBusy.set(tenant, (tenantBusy.get(tenant) ?? 0) + 1); return slot; };
const underCap = (tenant) => (tenantBusy.get(tenant) ?? 0) < PER_TENANT;
function lease(tenant = null) {
  const free = slots.find((x) => !x.busy);
  if (free && underCap(tenant)) return Promise.resolve(take(free, tenant));
  if (waiting.length >= MAX_QUEUE) return Promise.reject(busy());
  return new Promise((resolve, reject) => {
    const w = { resolve, tenant, timer: setTimeout(() => { waiting.splice(waiting.indexOf(w), 1); reject(busy()); }, MAX_WAIT_MS) };
    waiting.push(w);
  });
}
function release(slot) {
  const t = slot.tenant; tenantBusy.set(t, (tenantBusy.get(t) ?? 1) - 1); if (!tenantBusy.get(t)) tenantBusy.delete(t);
  slot.busy = false; slot.tenant = null;
  const at = waiting.findIndex((w) => underCap(w.tenant)); // first in line whose organisation is under its cap
  if (at >= 0) { const [w] = waiting.splice(at, 1); clearTimeout(w.timer); w.resolve(take(slot, w.tenant)); }
}
const moduleOf = async (slot) => (slot.mod ??= await newQuickJSAsyncWASMModule());
/** How many runs are executing and waiting (for health checks and tests). */
export const sandboxLoad = () => ({ running: slots.filter((x) => x.busy).length, waiting: waiting.length, slots: SLOTS, perTenant: PER_TENANT });

const PRELUDE = `
const __json = (v) => JSON.stringify(v === undefined ? null : v);
const __do = (name, ...args) => { const r = JSON.parse(__call(name, __json(args))); if (r.error) { const e = new Error(r.error); e.name = r.name || 'Error'; throw e; } return r.value; };
globalThis.db = {
  find: (object, options = {}) => __do('db.find', object, options),
  get: (object, id) => __do('db.get', object, id),
  create: (object, values) => __do('db.create', object, values),
  update: (object, id, values) => __do('db.update', object, id, values),
  delete: (object, id) => __do('db.delete', object, id),
  count: (object, options = {}) => __do('db.count', object, options),
};
globalThis.http = { request: (options) => __do('http.request', options), get: (url, options = {}) => __do('http.request', { ...options, method: 'GET', url }), post: (url, body, options = {}) => __do('http.request', { ...options, method: 'POST', url, body }) };
globalThis.notify = (message) => __do('notify', message);
globalThis.reject = (message) => { const e = new Error(String(message)); e.name = 'Reject'; throw e; };
const __log = (level) => (...a) => __do('log', level, a.map((x) => (typeof x === 'string' ? x : __json(x))).join(' '));
globalThis.console = { log: __log('info'), info: __log('info'), warn: __log('warn'), error: __log('error') };
`;

/** Runs `code` (the body of an async function) and returns `{ ok, value }` or `{ ok: false, error: { name, message } }`, plus the logs and the time it took. */
export async function runInSandbox(opts) {
  let slot;
  try { slot = await lease(opts.tenantKey ?? null); } catch (e) { return { ok: false, error: { name: e.name, message: e.message }, logs: [], ms: 0, busy: true }; }
  try { return await runLeased(slot, opts); } finally { release(slot); }
}

async function runLeased(slot, { code, globals = {}, host, timeoutMs = 5000, memoryMb = 8, stackKb = 512, maxLogBytes = 20_000 }) {
  const started = Date.now(); const logs = []; let logBytes = 0;
  const finish = (r) => ({ ...r, logs, ms: Date.now() - started });
  const mod = await moduleOf(slot);
  const runtime = mod.newRuntime();
  runtime.setMemoryLimit(memoryMb * 1024 * 1024); runtime.setMaxStackSize(stackKb * 1024);
  const deadline = started + timeoutMs;
  runtime.setInterruptHandler(shouldInterruptAfterDeadline(deadline));
  const ctx = runtime.newContext();
  const handles = [];
  const keep = (h) => { handles.push(h); return h; };
  try {
    const call = ctx.newAsyncifiedFunction('__call', async (nameHandle, argsHandle) => {
      const name = ctx.getString(nameHandle); const args = JSON.parse(ctx.getString(argsHandle));
      let out;
      try {
        if (name === 'log') { const [level, text] = args; if (logBytes < maxLogBytes) { logs.push({ level, text: String(text).slice(0, 2000) }); logBytes += String(text).length; } out = { value: null }; }
        else {
          const left = deadline - Date.now(); if (left <= 0) throw Object.assign(new Error('The script ran out of time'), { name: 'Timeout' });
          const value = await Promise.race([host(name, args), new Promise((_, no) => setTimeout(() => no(Object.assign(new Error('The script ran out of time'), { name: 'Timeout' })), left))]);
          out = { value: value === undefined ? null : value };
        }
      } catch (e) { const detail = e?.details && typeof e.details === 'object' ? Object.entries(e.details).map(([k, m]) => `${k}: ${m}`).join('; ') : null; out = { error: String(detail ?? e?.message ?? e).slice(0, 1000), name: e?.name === 'Reject' || e?.name === 'Timeout' ? e.name : (e?.status === 403 ? 'Forbidden' : 'Error') }; }
      return ctx.newString(JSON.stringify(out));
    });
    keep(call); ctx.setProp(ctx.global, '__call', call);
    for (const [k, v] of Object.entries(globals)) { const s = ctx.newString(JSON.stringify(v ?? null)); ctx.setProp(ctx.global, '__s', s); s.dispose(); const r = ctx.evalCode(`globalThis[${JSON.stringify(k)}] = JSON.parse(globalThis.__s); delete globalThis.__s;`, 'init'); r.error ? r.error.dispose() : r.value.dispose(); }
    const pre = ctx.evalCode(PRELUDE, 'prelude'); if (pre.error) { const e = ctx.dump(pre.error); pre.error.dispose(); return finish({ ok: false, error: { name: 'Error', message: `prelude: ${e?.message}` } }); } pre.value.dispose();

    const evaluated = await ctx.evalCodeAsync(`(async () => {\n${code}\n})()`, 'script.js');
    if (evaluated.error) { const e = ctx.dump(evaluated.error); evaluated.error.dispose(); return finish({ ok: false, error: describe(e) }); }
    const promise = ctx.resolvePromise(evaluated.value); evaluated.value.dispose(); keep(promise);
    runtime.executePendingJobs();
    const settled = await promise;
    if (settled.error) { const e = ctx.dump(settled.error); settled.error.dispose(); return finish({ ok: false, error: describe(e) }); }
    const value = ctx.dump(settled.value); settled.value.dispose();
    const text = JSON.stringify(value ?? null);
    return finish({ ok: true, value: text.length > 200_000 ? { truncated: true } : value ?? null });
  } catch (e) {
    if (/Aborted|memory/i.test(String(e?.message))) slot.mod = null; // a WASM abort poisons the module: the next run on this slot builds a fresh one
    return finish({ ok: false, error: { name: 'Error', message: String(e?.message ?? e).slice(0, 500) } });
  } finally {
    for (const h of handles) { try { h.alive && h.dispose(); } catch { /* already gone */ } }
    try { ctx.dispose(); runtime.dispose(); } catch { slot.mod = null; }
  }
}

function describe(e) {
  if (e && typeof e === 'object') {
    const msg = String(e.message ?? 'Error'); const name = e.name === 'InternalError' && /interrupted/i.test(msg) ? 'Timeout' : e.name === 'InternalError' && /memory/i.test(msg) ? 'Memory' : String(e.name ?? 'Error');
    return { name, message: name === 'Timeout' ? 'The script ran out of time' : name === 'Memory' ? 'The script used too much memory' : msg.slice(0, 1000) };
  }
  return { name: 'Error', message: String(e).slice(0, 1000) };
}

/** Compiles `code` without running it, so a typo is reported when the script is saved, not at the first trigger. */
export async function checkSyntax(code) {
  const slot = await lease().catch(() => null); if (!slot) return { ok: true }; // too busy to check: the script is checked again when it runs
  try { return await checkLeased(slot, code); } finally { release(slot); }
}
async function checkLeased(slot, code) {
  const mod = await moduleOf(slot); const runtime = mod.newRuntime(); runtime.setMemoryLimit(8 * 1024 * 1024); const ctx = runtime.newContext();
  try {
    const r = ctx.evalCode(`(async () => {\n${code}\n})`, 'script.js', { compileOnly: false });
    if (r.error) { const e = ctx.dump(r.error); r.error.dispose(); const line = /script\.js:(\d+)/.exec(String(e?.stack ?? ''))?.[1]; return { ok: false, error: { message: String(e?.message ?? 'Syntax error'), line: line ? Math.max(1, Number(line) - 1) : null } }; }
    r.value.dispose(); return { ok: true };
  } finally { ctx.dispose(); runtime.dispose(); }
}
