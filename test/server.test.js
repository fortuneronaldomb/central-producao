'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createServer } = require('../server/index');
const { createAuth } = require('../server/auth');

test('login, painel protegido, api do Trello e cópia compartilhada', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-'));
  const secret = 'segredo-de-teste';
  createAuth({ dataDir, secret }).setUser('ronaldo', 'senha-forte-1', 'Ronaldo');
  const calls = [];
  const trello = { callTool: async (tool, input) => { calls.push([tool, input]); if (input.action === 'falha') throw Object.assign(new Error('429'), { code: 'rate_limited', retryable: true }); return { ok: tool }; } };
  const srv = createServer({ centralSoAdmin: false, dataDir, sessionSecret: secret, trello });
  await new Promise(r => srv.listen(0, r)); t.after(() => srv.close());
  const base = 'http://127.0.0.1:' + srv.address().port;
  const J = { 'Content-Type': 'application/json' };

  let r = await fetch(base + '/', { redirect: 'manual' });
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/login');
  r = await fetch(base + '/api/mcp', { method: 'POST', headers: J, body: '{}' });
  assert.equal(r.status, 401);
  r = await fetch(base + '/login'); assert.equal(r.status, 200);

  r = await fetch(base + '/api/login', { method: 'POST', headers: J, body: JSON.stringify({ login: 'ronaldo', senha: 'errada' }) });
  assert.equal(r.status, 401);
  r = await fetch(base + '/api/login', { method: 'POST', headers: J, body: JSON.stringify({ login: 'Ronaldo', senha: 'senha-forte-1' }) });
  assert.equal(r.status, 200);
  const cookie = r.headers.get('set-cookie').split(';')[0];
  assert.match(cookie, /^cp_sessao=/);
  const H = Object.assign({ Cookie: cookie }, J);

  r = await fetch(base + '/', { headers: H }); assert.equal(r.status, 200);
  const html = await r.text(); assert.match(html, /plataforma\.js[\s\S]*model\.js[\s\S]*app\.js/);
  r = await fetch(base + '/../server/auth.js', { headers: H }); assert.notEqual(r.status, 200);
  r = await fetch(base + '/api/eu', { headers: H }); assert.equal((await r.json()).nome, 'Ronaldo');

  r = await fetch(base + '/api/mcp', { method: 'POST', headers: H, body: JSON.stringify({ server: 'Trello', tool: 'trelloReadCard', input: { action: 'get' } }) });
  assert.deepEqual(await r.json(), { payload: { ok: 'trelloReadCard' } });
  r = await fetch(base + '/api/mcp', { method: 'POST', headers: H, body: JSON.stringify({ server: 'Trello', tool: 'trelloReadCard', input: { action: 'falha' } }) });
  assert.equal(r.status, 429); assert.equal((await r.json()).error.code, 'rate_limited');
  r = await fetch(base + '/api/mcp', { method: 'POST', headers: H, body: JSON.stringify({ server: 'Google Drive', tool: 'search_files', input: {} }) });
  assert.equal((await r.json()).error.code, 'server_not_connected');
  r = await fetch(base + '/api/mcp', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(r.status, 415);

  r = await fetch(base + '/api/db/snap/meta', { headers: H }); assert.deepEqual(await r.json(), { exists: false, data: null });
  r = await fetch(base + '/api/db/snap/meta', { method: 'PUT', headers: H, body: JSON.stringify({ n: 1, at: 5 }) }); assert.equal(r.status, 200);
  r = await fetch(base + '/api/db/snap/meta', { headers: H }); assert.deepEqual(await r.json(), { exists: true, data: { n: 1, at: 5 } });
  r = await fetch(base + '/api/db/..%2Fusuarios', { method: 'PUT', headers: H, body: '{}' }); assert.equal(r.status, 400);

  r = await fetch(base + '/sair', { headers: H, redirect: 'manual' }); assert.equal(r.status, 302);
  r = await fetch(base + '/api/eu', { headers: { Cookie: 'cp_sessao=forjado.abc' } }); assert.equal(r.status, 401);
});
