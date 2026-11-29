import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runInSandbox, sandboxLoad } from '../src/modules/scripts/sandbox.js';

const slow = async () => { await new Promise((r) => setTimeout(r, 30)); return { n: 1 }; };

describe('script sandbox under load', () => {
  it('runs many scripts at once, each waiting on the host, without one breaking another', async () => {
    const rs = await Promise.all(Array.from({ length: 40 }, (_, i) => runInSandbox({ code: `const r = await db.find("X", {}); return { i: ${i} };`, host: slow })));
    assert.equal(rs.filter((r) => r.ok).length, 40, JSON.stringify(rs.find((r) => !r.ok)));
    assert.deepEqual(rs.map((r) => r.value.i), Array.from({ length: 40 }, (_, i) => i), 'every run got its own answer');
    assert.equal(sandboxLoad().running, 0); assert.equal(sandboxLoad().waiting, 0);
  });

  it('stops a script that never ends, and the next run is unaffected', async () => {
    const r = await runInSandbox({ code: 'while (true) {}', host: slow, timeoutMs: 300 });
    assert.equal(r.ok, false); assert.match(r.error.message, /time|interrupt/i);
    assert.equal((await runInSandbox({ code: 'return 7;', host: slow })).value, 7);
  });

  it('one organisation cannot take every slot: the others still run while it is queued behind its own cap', async () => {
    const { sandboxLoad } = await import('../src/modules/scripts/sandbox.js');
    const cap = sandboxLoad().perTenant; assert.ok(cap < sandboxLoad().slots, 'a cap below the number of slots');
    const slowCode = 'await db.find("X", {}); return 1;'; const slowHost = async () => { await new Promise((r) => setTimeout(r, 300)); return { n: 1 }; };
    const hog = Array.from({ length: cap * 3 }, () => runInSandbox({ code: slowCode, host: slowHost, tenantKey: 'hog' }));
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(sandboxLoad().running, cap, 'the hog holds only its cap');
    const t0 = Date.now(); const other = await runInSandbox({ code: 'return 7;', host: slowHost, tenantKey: 'other' });
    assert.equal(other.value, 7); assert.ok(Date.now() - t0 < 250, 'another organisation was not made to wait for the hog');
    assert.ok((await Promise.all(hog)).every((r) => r.ok), 'the hog\'s runs all finish, in turn');
  });
});
