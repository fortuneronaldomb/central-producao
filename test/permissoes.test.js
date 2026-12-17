'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createServer } = require('../server/index');
const { createAuth } = require('../server/auth');
const { createTrello } = require('../server/trello');

const FG = '5ce2b1f7f1bdde76a1695e79', EV = '5ce2ce6eaa53978d1a1b1366';

test('trello respeita os quadros do usuário', async () => {
  const fetch = async url => {
    const u = new URL(url); const p = u.pathname;
    const r = p === '/1/lists/LE' ? { id: 'LE', idBoard: EV, name: 'x' } : p === '/1/lists/LE/cards' ? [{ id: 'C', idBoard: EV, name: 'n' }] : p.endsWith('/actions') ? [{ id: 'A', type: 'createCard', date: '2026-01-01', data: {} }] : p === '/1/cards/CE' ? { id: 'CE', idBoard: EV } : null;
    return r ? { ok: true, status: 200, json: async () => r } : { ok: false, status: 404, headers: { get: () => null } };
  };
  const t = createTrello({ key: 'k', token: 't', boards: [FG, EV], fetch, minGapMs: 0, cacheTtlMs: 0 });
  const so = { boards: new Set([FG]) };
  assert.equal((await t.callTool('trelloReadCard', { action: 'list_by_list', listId: 'LE' }, so)).cards.nodes.length, 0);
  assert.equal((await t.callTool('trelloReadCard', { action: 'list_by_list', listId: 'LE' })).cards.nodes.length, 1);
  assert.equal((await t.callTool('trelloReadBoard', { action: 'list_activity', boardId: EV }, so)).activities.length, 0);
  assert.equal((await t.callTool('trelloReadBoard', { action: 'list_activity', boardId: FG }, so)).activities.length, 1);
  await assert.rejects(t.callTool('trelloReadCard', { action: 'list_attachments', cardIdOrUrl: 'CE' }, so), e => e.code === 'blocked_by_policy');
});

test('configurações: usuários, papéis, quadros e senha', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-'));
  const secret = 's';
  createAuth({ dataDir, secret }).setUser('ronaldo', 'senha-forte-1', 'Ronaldo'); // usuário antigo, sem papel: vira admin
  const calls = [];
  const trello = { callTool: async (tool, input, ctx) => { calls.push(ctx); return {}; } };
  const srv = createServer({ centralSoAdmin: false, dataDir, sessionSecret: secret, trello, boards: [FG, EV] });
  await new Promise(r => srv.listen(0, r)); t.after(() => srv.close());
  const base = 'http://127.0.0.1:' + srv.address().port;
  const J = { 'Content-Type': 'application/json' };
  const login = async (l, s) => { const r = await fetch(base + '/api/login', { method: 'POST', headers: J, body: JSON.stringify({ login: l, senha: s }) }); return r.ok ? Object.assign({ Cookie: r.headers.get('set-cookie').split(';')[0] }, J) : null; };
  const call = (h, m, u, d) => fetch(base + u, { method: m, headers: h, body: d === undefined ? undefined : JSON.stringify(d) });

  const A = await login('ronaldo', 'senha-forte-1');
  let r = await call(A, 'GET', '/api/eu'); let eu = await r.json();
  assert.equal(eu.papel, 'admin'); assert.deepEqual(eu.quadros, ['FG', 'EV']); assert.equal(eu.todosQuadros, true);
  r = await call(A, 'GET', '/configuracoes'); assert.equal(r.status, 200);
  r = await call(A, 'GET', '/'); assert.match(await r.text(), /window\.USUARIO=\{"login":"ronaldo"/);

  r = await call(A, 'POST', '/api/usuarios', { login: 'Sinara', nome: 'Sinara', senha: 'curta' }); assert.equal(r.status, 400);
  r = await call(A, 'POST', '/api/usuarios', { login: 'Sinara', nome: 'Sinara', senha: 'senha-da-sinara', quadros: ['FG'] }); assert.equal(r.status, 200);
  const cri = await r.json();
  assert.deepEqual({ login: cri.login, nome: cri.nome, papel: cri.papel, quadros: cri.quadros, ativo: cri.ativo, convite: cri.convite }, { login: 'sinara', nome: 'Sinara', papel: 'usuario', quadros: ['FG'], ativo: true, convite: undefined });
  r = await call(A, 'POST', '/api/usuarios', { login: 'sinara', nome: 'X', senha: 'senha-da-sinara' }); assert.equal(r.status, 400);

  const S = await login('sinara', 'senha-da-sinara');
  r = await call(S, 'GET', '/api/usuarios'); assert.equal(r.status, 403);
  r = await call(S, 'POST', '/api/usuarios', { login: 'x', nome: 'x', senha: '12345678' }); assert.equal(r.status, 403);
  r = await call(S, 'POST', '/api/mcp', { server: 'Trello', tool: 'trelloReadCard', input: {} }); assert.equal(r.status, 200);
  assert.deepEqual([...calls.pop().boards], [FG]);
  r = await call(S, 'PUT', '/api/db/snap/meta', { n: 1 }); assert.equal((await r.json()).ignorado, true);
  r = await call(A, 'PUT', '/api/db/snap/meta', { n: 2 });
  r = await call(S, 'GET', '/api/db/snap/meta'); assert.deepEqual(await r.json(), { exists: false, data: null });
  r = await call(A, 'GET', '/api/db/snap/meta'); assert.deepEqual((await r.json()).data, { n: 2 });

  // bloquear derruba a sessão na hora
  r = await call(A, 'PUT', '/api/usuarios/sinara', { ativo: false }); assert.equal(r.status, 200);
  r = await call(S, 'GET', '/api/eu'); assert.equal(r.status, 401);
  assert.equal(await login('sinara', 'senha-da-sinara'), null);
  r = await call(A, 'PUT', '/api/usuarios/sinara', { ativo: true, senha: 'senha-nova-sin' }); assert.equal(r.status, 200);
  assert.ok(await login('sinara', 'senha-nova-sin'));

  // proteções do último administrador
  r = await call(A, 'PUT', '/api/usuarios/ronaldo', { papel: 'usuario' }); assert.equal(r.status, 400);
  r = await call(A, 'DELETE', '/api/usuarios/ronaldo'); assert.equal(r.status, 400);
  r = await call(A, 'PUT', '/api/usuarios/sinara', { quadros: [] }); assert.equal(r.status, 400);

  // trocar a própria senha mantém esta sessão e derruba as outras
  const A2 = await login('ronaldo', 'senha-forte-1');
  await new Promise(r => setTimeout(r, 5));
  r = await call(A, 'POST', '/api/minha-senha', { atual: 'errada', nova: 'outra-senha-1' }); assert.equal(r.status, 400);
  r = await call(A, 'POST', '/api/minha-senha', { atual: 'senha-forte-1', nova: 'outra-senha-1' }); assert.equal(r.status, 200);
  const A3 = Object.assign({}, J, { Cookie: r.headers.get('set-cookie').split(';')[0] });
  r = await call(A3, 'GET', '/api/eu'); assert.equal(r.status, 200);
  r = await call(A2, 'GET', '/api/eu'); assert.equal(r.status, 401);

  r = await call(A3, 'DELETE', '/api/usuarios/sinara'); assert.equal(r.status, 200);
  assert.equal(await login('sinara', 'senha-nova-sin'), null);
});

test('equipe e metas: só administrador grava', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-'));
  const a = createAuth({ dataDir, secret: 's' }); a.setUser('ronaldo', 'senha-forte-1', 'Ronaldo'); a.createUser({ login: 'leo', nome: 'Leo', senha: 'senha-do-leo' });
  const srv = createServer({ centralSoAdmin: false, dataDir, sessionSecret: 's', trello: { callTool: async () => ({}) } });
  await new Promise(r => srv.listen(0, r)); t.after(() => srv.close());
  const base = 'http://127.0.0.1:' + srv.address().port; const J = { 'Content-Type': 'application/json' };
  const login = async (l, s) => { const r = await fetch(base + '/api/login', { method: 'POST', headers: J, body: JSON.stringify({ login: l, senha: s }) }); return Object.assign({ Cookie: r.headers.get('set-cookie').split(';')[0] }, J); };
  const A = await login('ronaldo', 'senha-forte-1'), U = await login('leo', 'senha-do-leo');
  for (const p of ['equipe/config', 'metas/config', 'metas/alertas', 'qualquer/outra']) {
    let r = await fetch(base + '/api/db/' + p, { method: 'PUT', headers: U, body: '{"x":1}' }); assert.equal(r.status, 403);
    r = await fetch(base + '/api/db/' + p, { method: 'PUT', headers: A, body: '{"x":1}' }); assert.equal(r.status, 200);
    r = await fetch(base + '/api/db/' + p, { headers: U }); assert.deepEqual((await r.json()).data, { x: 1 });
  }
  assert.equal((await fetch(base + '/api/db/resumo/atual', { method: 'PUT', headers: U, body: '{"x":1}' })).status, 200);
});

test('perfis de acesso: gerente ajusta a meta do dia, usuário não; abas e ações por perfil', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-'));
  const secret = 's';
  createAuth({ dataDir, secret }).setUser('ronaldo', 'senha-forte-1', 'Ronaldo');
  const srv = createServer({ centralSoAdmin: false, dataDir, sessionSecret: secret, trello: { callTool: async () => ({}) }, boards: [FG, EV] });
  await new Promise(r => srv.listen(0, r)); t.after(() => srv.close());
  const base = 'http://127.0.0.1:' + srv.address().port;
  const J = { 'Content-Type': 'application/json' };
  const login = async (l, s) => { const r = await fetch(base + '/api/login', { method: 'POST', headers: J, body: JSON.stringify({ login: l, senha: s }) }); return r.ok ? Object.assign({ Cookie: r.headers.get('set-cookie').split(';')[0] }, J) : null; };
  const call = (h, m, u, d) => fetch(base + u, { method: m, headers: h, body: d === undefined ? undefined : JSON.stringify(d) });
  const A = await login('ronaldo', 'senha-forte-1');

  let r = await call(A, 'GET', '/api/perfis'); let j = await r.json();
  assert.deepEqual(j.perfis.map(p => p.id), ['admin', 'usuario', 'gerente', 'producao', 'compras', 'vendedor', 'logistica', 'financeiro', 'artes', 'estoque']);
  assert.equal(j.perfis.find(p => p.id === 'gerente').nome, 'Gerência');
  assert.deepEqual(j.perfis.find(p => p.id === 'gerente').acoes, ['meta']);

  await call(A, 'POST', '/api/usuarios', { login: 'beto', nome: 'Beto', senha: 'senha-do-beto', papel: 'gerente' });
  await call(A, 'POST', '/api/usuarios', { login: 'ana', nome: 'Ana', senha: 'senha-da-ana1' });
  r = await call(A, 'POST', '/api/usuarios', { login: 'zz', nome: 'Z', senha: 'senha-do-zzz', papel: 'chefao' }); assert.equal(r.status, 400);
  const B = await login('beto', 'senha-do-beto'), U = await login('ana', 'senha-da-ana1');

  const eu = await (await call(B, 'GET', '/api/eu')).json();
  assert.equal(eu.papel, 'gerente'); assert.equal(eu.perm.nome, 'Gerência'); assert.ok(eu.perm.acoes.includes('meta'));
  r = await call(B, 'GET', '/'); assert.match(await r.text(), /"perm":\{"nome":"Gerência"/);

  // gerente ajusta a meta do dia; usuário comum não; ninguém além do admin mexe em alertas/equipe por padrão
  assert.equal((await call(B, 'PUT', '/api/db/metas/config', { dia: 1, producao: 20 })).status, 200);
  assert.equal((await call(U, 'PUT', '/api/db/metas/config', { dia: 1, producao: 5 })).status, 403);
  assert.equal((await call(B, 'PUT', '/api/db/metas/alertas', { x: 1 })).status, 403);
  assert.equal((await call(B, 'PUT', '/api/db/equipe/config', {})).status, 403);
  assert.equal((await call(B, 'GET', '/api/perfis')).status, 403);

  // admin cria um perfil novo só com algumas abas e libera a equipe
  r = await call(A, 'POST', '/api/perfis', { nome: 'Qualidade', abas: ['meta', 'ranking', 'xx-1'], acoes: ['equipe', 'hackear'] }); j = await r.json();
  assert.equal(r.status, 200); assert.equal(j.id, 'qualidade'); assert.deepEqual(j.abas, ['meta', 'ranking']); assert.deepEqual(j.acoes, ['equipe']);
  assert.equal((await call(A, 'POST', '/api/perfis', { nome: 'qualidade', abas: null })).status, 400);
  assert.equal((await call(A, 'PUT', '/api/perfis/admin', { nome: 'X' })).status, 400);
  assert.equal((await call(A, 'PUT', '/api/usuarios/ana', { papel: 'qualidade' })).status, 200);
  const U2 = await login('ana', 'senha-da-ana1');
  assert.equal((await call(U2, 'PUT', '/api/db/equipe/config', { grupos: [] })).status, 200);
  assert.equal((await call(U2, 'PUT', '/api/db/metas/config', {})).status, 403);
  // perfil em uso não pode ser apagado; o padrão Usuário também não
  assert.equal((await call(A, 'DELETE', '/api/perfis/qualidade')).status, 400);
  assert.equal((await call(A, 'DELETE', '/api/perfis/usuario')).status, 400);
  await call(A, 'PUT', '/api/usuarios/ana', { papel: 'usuario' });
  assert.equal((await call(A, 'DELETE', '/api/perfis/qualidade')).status, 200);
  // categoria apagada não volta sozinha
  assert.equal((await call(A, 'DELETE', '/api/perfis/logistica')).status, 200);
  j = await (await call(A, 'GET', '/api/perfis')).json(); assert.ok(!j.perfis.some(p => p.id === 'logistica'));
});

test('permissoes.js: abas e ações no navegador', () => {
  require('../public/permissoes.js'); const P = globalThis.Perm;
  const g = { papel: 'gerente', perm: { abas: ['meta'], acoes: ['relatorio'] } };
  assert.equal(P.pode('relatorio', g), false); assert.equal(P.pode('exportar', { papel: 'x', perm: { acoes: ['exportar'] } }), false); assert.equal(P.pode('relatorio', { papel: 'admin' }), true); assert.equal(P.pode('meta', g), false);
  assert.equal(P.abaOk('meta', g), true); assert.equal(P.abaOk('ranking', g), false); assert.equal(P.abaOk('como', g), true);
  assert.equal(P.abaOk('ranking', { papel: 'usuario', perm: { abas: null, acoes: [] } }), true);
  assert.equal(P.pode('alertas', { papel: 'admin' }), true);
});
