import { createHmac, timingSafeEqual } from 'node:crypto';
import { Readable } from 'node:stream';

/** What a design may upload. The type comes from the file's own first bytes — never from the name or the browser's claim. */
export const ASSET_KINDS = {
  image: { max: 15 * 1024 * 1024 },
  video: { max: 80 * 1024 * 1024 },
  font: { max: 5 * 1024 * 1024 },
};
export const ASSET_LIMITS = { perProject: 300, bytesPerProject: 1024 * 1024 * 1024 };

const eq = (b, at, text) => b.length >= at + text.length && b.subarray(at, at + text.length).toString('latin1') === text;
const bytes = (b, ...v) => v.every((x, i) => b[i] === x);

/** → { kind, ext, mime } or null. `head` is the first bytes of the file. */
export function sniff(head) {
  const b = Buffer.from(head);
  if (bytes(b, 0x89, 0x50, 0x4e, 0x47)) return { kind: 'image', ext: 'png', mime: 'image/png' };
  if (bytes(b, 0xff, 0xd8, 0xff)) return { kind: 'image', ext: 'jpg', mime: 'image/jpeg' };
  if (eq(b, 0, 'GIF8')) return { kind: 'image', ext: 'gif', mime: 'image/gif' };
  if (eq(b, 0, 'RIFF') && eq(b, 8, 'WEBP')) return { kind: 'image', ext: 'webp', mime: 'image/webp' };
  if (eq(b, 4, 'ftyp')) { const brand = b.subarray(8, 12).toString('latin1'); return brand === 'avif' || brand === 'avis' ? { kind: 'image', ext: 'avif', mime: 'image/avif' } : { kind: 'video', ext: 'mp4', mime: 'video/mp4' }; }
  if (bytes(b, 0x1a, 0x45, 0xdf, 0xa3)) return { kind: 'video', ext: 'webm', mime: 'video/webm' };
  if (eq(b, 0, 'wOF2')) return { kind: 'font', ext: 'woff2', mime: 'font/woff2' };
  if (eq(b, 0, 'wOFF')) return { kind: 'font', ext: 'woff', mime: 'font/woff' };
  if (eq(b, 0, 'OTTO')) return { kind: 'font', ext: 'otf', mime: 'font/otf' };
  if (bytes(b, 0x00, 0x01, 0x00, 0x00) || eq(b, 0, 'true')) return { kind: 'font', ext: 'ttf', mime: 'font/ttf' };
  const text = b.toString('utf8').replace(/^﻿/, '').trimStart();
  if ((text.startsWith('<svg') || text.startsWith('<?xml')) && /<svg[\s>]/i.test(text)) return { kind: 'image', ext: 'svg', mime: 'image/svg+xml' };
  return null;
}

/** Reads the first 512 bytes and hands back a stream that still yields the whole file. */
export async function peek(stream, size = 512) {
  const chunks = []; let have = 0;
  const it = stream[Symbol.asyncIterator]();
  while (have < size) { const { value, done } = await it.next(); if (done) break; chunks.push(value); have += value.length; }
  const head = Buffer.concat(chunks);
  return { head, stream: Readable.from((async function* rest() { if (head.length) yield head; for (;;) { const { value, done } = await it.next(); if (done) return; yield value; } }())) };
}

const sign = (secret, id) => createHmac('sha256', secret).update(`design-asset:${id}`).digest('base64url').slice(0, 24);
export const assetSignatureValid = (secret, id, signature) => { const a = Buffer.from(sign(secret, id)); const b = Buffer.from(String(signature ?? '')); return a.length === b.length && timingSafeEqual(a, b); };
export const assetUrl = (secret, asset) => `/s/_a/${asset.id}/${sign(secret, asset.id)}/${encodeURIComponent((asset.name || 'file').replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '-').slice(0, 60) || 'file')}.${asset.ext}`;
