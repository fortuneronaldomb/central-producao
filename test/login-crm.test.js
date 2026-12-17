'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http');
const { createServer } = require('../server/index');
const { createAuth } = require('../server/auth');

test('login pelo CRM: chave ligada entra, desligada não, 2 etapas pede código, bloqueado aqui não entra', async () => {
  const usuarios = { 'op@x.com': { senha: 'certa', liga: true, totp: false }, 'des@x.com': { senha: 'certa', liga: false }, 'dois@x.com': { senha: 'certa', liga: true, totp: true, quadro: true }, 'sq@x.com': { senha: 'certa', liga: true, soQuadro: true, setor: 'Produção' } };
  const crm = http.createServer((req, res) => {
    let b = ''; req.on('data', c => { b += c; }); req.on('end', () => {
      if (req.headers['x-sistema-token'] !== 't'.repeat(40)) { res.writeHead(401); return res.end('{}'); }
      const d = JSON.parse(b); const u = usuarios[d.email]; res.setHeader('Content-Type', 'application/json');
      if (!u || u.senha !== d.senha) return res.end(JSON.stringify({ ok: false, motivo: 'senha' }));
      if (!u.liga) return res.end(JSON.stringify({ ok: false, motivo: 'desligado' }));
      if (u.totp && d.codigo !== '123456') return res.end(JSON.stringify({ ok: false, motivo: 'codigo' }));
      res.end(JSON.stringify({ ok: true, usuario: { id: 7, nome: 'Operador', email: d.email, perfil: 'Colaborador', empresa: 'fortune', setor: u.setor || '', sistemas: { producao: !u.soQuadro, quadro: !!u.quadro || !!u.soQuadro } } }));
    });
  }).listen(0);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-crm-'));
  const secret = 's'.repeat(40);
  createAuth({ dataDir, secret }).setUser('ronaldo', 'senha-forte-1', 'Ronaldo');
  const srv = createServer({ centralSoAdmin: false, dataDir, sessionSecret: secret, quadroUrl: 'https://quadro.teste', quadroSecret: 'q'.repeat(40), trello: { callTool: async () => ({}) }, boards: [], crmUrl: 'http://127.0.0.1:' + crm.address().port, crmToken: 't'.repeat(40) }).listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const login = d => fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }).then(async r => ({ status: r.status, j: await r.json(), ck: r.headers.get('set-cookie') }));
  try {
    let r = await login({ login: 'ronaldo', senha: 'senha-forte-1' }); assert.equal(r.status, 200, 'usuário da Central continua entrando');
    r = await login({ login: 'des@x.com', senha: 'certa' }); assert.equal(r.status, 403); assert.match(r.j.erro, /desligado/);
    r = await login({ login: 'op@x.com', senha: 'errada' }); assert.equal(r.status, 401);
    r = await login({ login: 'dois@x.com', senha: 'certa' }); assert.equal(r.status, 401); assert.equal(r.j.codigo, true);
    r = await login({ login: 'dois@x.com', senha: 'certa', codigo: '123456' }); assert.equal(r.status, 200); assert.equal(r.j.destino, '/entrar', 'duas chaves: tela com as duas opções');
    const ck2 = r.ck.split(';')[0];
    let x = await fetch(base + '/ir/quadro', { headers: { cookie: ck2 }, redirect: 'manual' });
    const loc = x.headers.get('location'); assert.match(loc, /^https:\/\/quadro\.teste\/sso\?t=/);
    const [b64, sig] = new URL(loc).searchParams.get('t').split('.');
    assert.equal(sig, require('crypto').createHmac('sha256', 'q'.repeat(40)).update(b64).digest('base64url'));
    const passe = JSON.parse(Buffer.from(b64, 'base64url').toString()); assert.equal(passe.l, 'dois@x.com'); assert.ok(passe.exp > Date.now());
    r = await login({ login: 'sq@x.com', senha: 'certa' }); assert.equal(r.j.destino, '/ir/quadro', 'só Trello Grupo: vai direto ao quadro');
    const ck3 = r.ck.split(';')[0];
    assert.equal((await fetch(base + '/api/eu', { headers: { cookie: ck3 } }).then(x => x.json())).papel, 'producao', 'setor Produção do CRM vira a categoria Produção');
    x = await fetch(base + '/', { headers: { cookie: ck3 }, redirect: 'manual' }); assert.equal(x.headers.get('location'), '/entrar', 'sem a chave da Central não abre a Central');
    x = await fetch(base + '/api/mcp', { method: 'POST', headers: { cookie: ck3, 'Content-Type': 'application/json' }, body: '{}' }); assert.equal(x.status, 403);
    r = await login({ login: 'OP@x.com ', senha: 'certa' }); assert.equal(r.status, 200); assert.equal(r.j.nome, 'Operador'); assert.equal(r.j.destino, '/', 'só Central: vai direto');
    const ck = r.ck.split(';')[0];
    const eu = await fetch(base + '/api/eu', { headers: { cookie: ck } }).then(x => x.json());
    assert.equal(eu.papel, 'usuario', 'começa no perfil Usuário da Central'); assert.equal(eu.origem, 'crm');
    assert.equal(eu.perm.acoes.includes('relatorio'), false);
    const a = createAuth({ dataDir, secret }); a.updateUser('op@x.com', { ativo: false });
    r = await login({ login: 'op@x.com', senha: 'certa' }); assert.equal(r.status, 401, 'bloqueado na Central não entra');
  } finally { srv.close(); crm.close(); }
});

test('Minha conta: muda nome, cargo, WhatsApp e foto, mas não o próprio perfil', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-eu-'));
  const secret = 's'.repeat(40);
  createAuth({ dataDir, secret }).setUser('ronaldo', 'senha-forte-1', 'Ronaldo');
  const srv = createServer({ dataDir, sessionSecret: secret, trello: { callTool: async () => ({}) }, boards: [] }).listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: 'ronaldo', senha: 'senha-forte-1' }) });
    const H = { cookie: r.headers.get('set-cookie').split(';')[0], 'Content-Type': 'application/json' };
    const png = 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a', 'hex').toString('base64');
    let x = await fetch(base + '/api/eu', { method: 'PUT', headers: H, body: JSON.stringify({ nome: 'Ronaldo M.', cargo: 'Diretor', telefone: '11988887777', foto: png, papel: 'usuario' }) });
    const u = await x.json(); assert.equal(x.status, 200); assert.equal(u.nome, 'Ronaldo M.'); assert.equal(u.cargo, 'Diretor'); assert.equal(u.papel, 'admin', 'papel não muda por aqui'); assert.ok(u.fotoV);
    x = await fetch(base + '/foto/ronaldo', { headers: H }); assert.equal(x.headers.get('content-type'), 'image/png');
    x = await fetch(base + '/api/eu', { method: 'PUT', headers: H, body: JSON.stringify({ foto: 'data:text/html;base64,PGI+' }) }); assert.equal(x.status, 400);
    x = await fetch(base + '/foto/ronaldo', { redirect: 'manual' }); assert.notEqual(x.status, 200, 'foto só para quem está logado');
  } finally { srv.close(); }
});

test('usuário da Central: chaves Central e Trello Grupo; só o Trello vai direto ao quadro', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-sis-'));
  const a = createAuth({ dataDir, secret: 's', centralSoAdmin: false });
  a.setUser('ronaldo', 'senha-forte-1', 'Ronaldo');
  assert.throws(() => a.createUser({ login: 'x', nome: 'X', senha: 'senha-forte-9', centralGrupo: false, quadroGrupo: false }), /pelo menos um sistema/);
  a.createUser({ login: 'op', nome: 'Op', senha: 'senha-forte-2', centralGrupo: false, quadroGrupo: true });
  assert.deepEqual(a.getUser('op').sistemas, { central: false, quadro: true });
  assert.deepEqual(a.updateUser('op', { centralGrupo: true }).sistemas, { central: true, quadro: true });
  assert.deepEqual(a.getUser('ronaldo').sistemas, { central: true, quadro: true }, 'admin sempre os dois');
  const srv = createServer({ centralSoAdmin: false, dataDir, sessionSecret: 's', trello: { callTool: async () => ({}) }, boards: [] }).listen(0);
  try {
    a.updateUser('op', { centralGrupo: false });
    const r = await fetch('http://127.0.0.1:' + srv.address().port + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: 'op', senha: 'senha-forte-2' }) });
    assert.equal((await r.json()).destino, '/ir/quadro');
  } finally { srv.close(); }
});

test('17/12: só o administrador abre a Central; as outras categorias vão direto ao Trello Grupo', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-so-'));
  const a = createAuth({ dataDir, secret: 's' });
  a.setUser('ronaldo', 'senha-forte-1', 'Ronaldo');
  a.createUser({ login: 'beto', nome: 'Beto', senha: 'senha-forte-3', papel: 'gerente' });
  const srv = createServer({ dataDir, sessionSecret: 's', trello: { callTool: async () => ({}) }, boards: [] }).listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const login = (l, s) => fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: l, senha: s }) }).then(async r => ({ j: await r.json(), ck: r.headers.get('set-cookie').split(';')[0] }));
  try {
    assert.equal((await login('ronaldo', 'senha-forte-1')).j.destino, '/entrar', 'admin escolhe');
    const b = await login('beto', 'senha-forte-3'); assert.equal(b.j.destino, '/ir/quadro', 'gerência vai direto ao quadro');
    const x = await fetch(base + '/', { headers: { cookie: b.ck }, redirect: 'manual' }); assert.equal(x.headers.get('location'), '/entrar');
  } finally { srv.close(); }
});
