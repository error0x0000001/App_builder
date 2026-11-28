// Shared helpers for the demo-site scripts: sign in, call the API, upload files into a design, make media with ffmpeg, and a tiny element-tree builder.
import { randomUUID as id } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const BASE = process.env.API ?? 'http://localhost:4000/api/v1';
let token; const jar = new Map();
const headers = (json) => ({ ...(json ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) });
export async function call(method, route, body) {
  const res = await fetch(BASE + route, { method, headers: headers(true), body: body === undefined ? undefined : JSON.stringify(body) });
  for (const l of res.headers.getSetCookie()) { const [p] = l.split(';'); const [n, ...v] = p.split('='); jar.set(n, v.join('=')); }
  const text = await res.text(); const json = text ? JSON.parse(text) : null; if (json?.accessToken) token = json.accessToken;
  if (res.status >= 400) throw new Error(`${method} ${route} → ${res.status} ${text.slice(0, 500)}`);
  return json;
}
export const login = (email, password) => call('POST', '/auth/login', { email, password });
export async function uploadFile(pid, file, name) {
  const form = new FormData(); form.append('file', new Blob([readFileSync(file)]), name);
  const res = await fetch(`${BASE}/design/projects/${pid}/assets`, { method: 'POST', body: form, headers: headers(false) });
  const text = await res.text(); if (res.status >= 400) throw new Error(`upload ${name} → ${res.status} ${text.slice(0, 300)}`); return JSON.parse(text).asset.id;
}
export const mediaDir = (name) => { const dir = path.join(tmpdir(), name); mkdirSync(dir, { recursive: true }); return dir; };
export const ff = (args) => { const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { stdio: 'inherit' }); if (r.status !== 0) throw new Error('ffmpeg failed — install ffmpeg to build the media'); };
export const py = (args) => { const r = spawnSync('python3', args, { stdio: 'inherit' }); if (r.status !== 0) throw new Error('python3 + fonttools is needed for the condensed fonts (pip install fonttools)'); };
/** A grainy, blurred colour-field picture (JPEG). */
export function artwork(file, [a, b, c], { seed = 3, type = 'spiral', w = 1600, h = 1000 } = {}) {
  if (!existsSync(file)) ff(['-f', 'lavfi', '-i', `gradients=s=400x250:d=1:r=1:nb_colors=3:c0=${a}:c1=${b}:c2=${c}:seed=${seed}:type=${type}:speed=0.00001`, '-frames:v', '1', '-vf', `gblur=sigma=12:steps=2,scale=${w}:${h}:flags=bicubic,eq=contrast=1.08:saturation=1.1,noise=alls=10:allf=t,vignette=PI/6`, '-q:v', '3', file]);
}
// ---- element trees: nodes become element.add operations ----
export const node = (kind, set, children = []) => ({ kind, set, children });
export function emit(ops, n, artboardId, parentId) { const eid = id(); ops.push({ op: 'element.add', id: eid, artboardId, ...(parentId ? { parentId } : {}), kind: n.kind, set: n.set }); for (const c of n.children) emit(ops, c, artboardId, eid); }
export { id };
