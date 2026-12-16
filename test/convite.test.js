'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { createServer } = require('../server/index');
const { createAuth } = require('../server/auth');

test('convite: cadastro sem senha, link de uso único e WhatsApp', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-'));
  createAuth({ dataDir, secret: 's' }).setUser('ronaldo', 'senha-forte-1', 'Ronaldo');
  const srv = createServer({ dataDir, sessionSecret: 's', trello: { callTool: async () => ({}) }, publicUrl: 'https://central.exemplo.com.br' });
  await new Promise(r => srv.listen(0, r)); t.after(() => srv.close());
  const base = 'http://127.0.0.1:' + srv.address().port;
  const J = { 'Content-Type': 'application/json' };
  let r = await fetch(base + '/api/login', { method: 'POST', headers: J, body: JSON.stringify({ login: 'ronaldo', senha: 'senha-forte-1' }) });
  const A = Object.assign({ Cookie: r.headers.get('set-cookie').split(';')[0] }, J);

  r = await fetch(base + '/api/usuarios', { method: 'POST', headers: A, body: JSON.stringify({ login: 'bia', nome: 'Bia', telefone: '(11) 98888-7777', quadros: ['FG'] }) });
  assert.equal(r.status, 200); const u = await r.json();
  assert.equal(u.telefone, '11988887777'); assert.equal(u.convitePendente, true); assert.equal(u.semSenha, true);
  assert.match(u.convite.link, /^https:\/\/central\.exemplo\.com\.br\/convite\?t=[\w-]{20,}$/);
  const tok = new URL(u.convite.link).searchParams.get('t');

  // sem senha ainda: não entra
  r = await fetch(base + '/api/login', { method: 'POST', headers: J, body: JSON.stringify({ login: 'bia', senha: '' }) }); assert.equal(r.status, 401);
  r = await fetch(base + '/convite'); assert.equal(r.status, 200);
  r = await fetch(base + '/api/convite?t=' + tok); assert.deepEqual(await r.json(), { login: 'bia', nome: 'Bia' });
  r = await fetch(base + '/api/convite?t=errado'); assert.equal(r.status, 404);
  r = await fetch(base + '/api/convite', { method: 'POST', headers: J, body: JSON.stringify({ t: tok, senha: 'curta' }) }); assert.equal(r.status, 400);
  r = await fetch(base + '/api/convite', { method: 'POST', headers: J, body: JSON.stringify({ t: tok, senha: 'senha-da-bia-1' }) });
  assert.equal(r.status, 200); assert.match(r.headers.get('set-cookie'), /cp_sessao=/);
  // o link só vale uma vez
  r = await fetch(base + '/api/convite', { method: 'POST', headers: J, body: JSON.stringify({ t: tok, senha: 'outra-senha-1' }) }); assert.equal(r.status, 400);
  r = await fetch(base + '/api/login', { method: 'POST', headers: J, body: JSON.stringify({ login: 'bia', senha: 'senha-da-bia-1' }) }); assert.equal(r.status, 200);

  // novo convite (reenviar) só para administradores
  r = await fetch(base + '/api/usuarios/bia/convite', { method: 'POST', headers: A, body: '{}' });
  assert.equal(r.status, 200); assert.ok((await r.json()).convite.link);
  r = await fetch(base + '/fonts/geist-latin-wght-normal.woff2'); assert.equal(r.status, 200);
});

test('tela de entrada: recados no período e só números dos alertas', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-'));
  createAuth({ dataDir, secret: 's' }).setUser('ronaldo', 'senha-forte-1', 'Ronaldo');
  const { createStore } = require('../server/store');
  const st = createStore(dataDir);
  st.set('resumo/atual', { at: 1, aberto: 9, vencidos: 3, hoje: 2, logo: 1, filas: { A: 4 }, acaoHoje: [{ sev: 'critico', cli: 'CLIENTE SECRETO' }, { sev: 'alto', cli: 'X' }] });
  st.set('entrada/recados', { lista: [{ tipo: 'aviso', titulo: 'Hoje', mensagem: 'm', autor: 'Ronaldo' }, { titulo: 'Velho', fim: '2020-01-01' }, { titulo: 'Futuro', inicio: '2999-01-01' }] });
  const srv = createServer({ dataDir, sessionSecret: 's', trello: { callTool: async () => ({}) } });
  await new Promise(r => srv.listen(0, r)); t.after(() => srv.close());
  const base = 'http://127.0.0.1:' + srv.address().port;
  const r = await fetch(base + '/api/entrada'); const txt = await r.text(); const j = JSON.parse(txt);
  assert.deepEqual(j.recados.map(x => x.titulo), ['Hoje']);
  assert.deepEqual(j.alertas, { at: 1, aberto: 9, vencidos: 3, hoje: 2, logo: 1, semIniciar: 4, criticos: 1 });
  assert.ok(!/SECRETO/.test(txt));
  // usuário comum não altera os recados
  const J = { 'Content-Type': 'application/json' };
  const a = createAuth({ dataDir, secret: 's' }); a.createUser({ login: 'uu', nome: 'U', senha: 'senha-do-u-1' });
  const l = await fetch(base + '/api/login', { method: 'POST', headers: J, body: JSON.stringify({ login: 'uu', senha: 'senha-do-u-1' }) });
  const U = Object.assign({ Cookie: l.headers.get('set-cookie').split(';')[0] }, J);
  assert.equal((await fetch(base + '/api/db/entrada/recados', { method: 'PUT', headers: U, body: '{"lista":[]}' })).status, 403);
});
