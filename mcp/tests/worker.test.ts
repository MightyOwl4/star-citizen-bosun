// The Worker's own door (security audit 2026-12-18, F-34): a request
// is read whole before any tool sees it, so its size is capped there.
// Runs on Node — it shows the routing and the cap, not the Workers
// runtime (README: smoke the deployed Worker after every deploy).
import { describe, expect, it } from 'vitest';
import app from '../src/worker.ts';
import { MAX_BODY_BYTES } from '../src/guard.ts';

const bindings = { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'anon' };
const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };

const initialize = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'worker-test', version: '0' } },
};

describe('POST /mcp', () => {
  it('answers an ordinary request', async () => {
    const res = await app.request('/mcp', { method: 'POST', headers, body: JSON.stringify(initialize) }, bindings);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('sc-bosun-catalog');
  });

  it('refuses a body over the cap, by its declared length', async () => {
    const body = JSON.stringify({ ...initialize, padding: 'x'.repeat(MAX_BODY_BYTES) });
    const res = await app.request(
      '/mcp',
      { method: 'POST', headers: { ...headers, 'content-length': String(body.length) }, body },
      bindings,
    );
    expect(res.status).toBe(413);
    expect(await res.text()).not.toContain('xxxx');
  });

  it('refuses a body over the cap that declares no length', async () => {
    const body = JSON.stringify({ ...initialize, padding: 'x'.repeat(MAX_BODY_BYTES) });
    const res = await app.request('/mcp', { method: 'POST', headers, body }, bindings);
    expect(res.status).toBe(413);
  });

  it('takes a body just under the cap', async () => {
    // padded inside params, where the protocol lets unknown keys through
    const padded = (n: number) => JSON.stringify({ ...initialize, params: { ...initialize.params, padding: 'x'.repeat(n) } });
    const body = padded(MAX_BODY_BYTES - padded(0).length - 1);
    expect(body.length).toBe(MAX_BODY_BYTES - 1);
    const res = await app.request('/mcp', { method: 'POST', headers, body }, bindings);
    expect(res.status).toBe(200);
  });
});
