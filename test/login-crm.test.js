'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http');
const { createServer } = require('../server/index');
const { createAuth } = require('../server/auth');

test('login pelo CRM: chave ligada entra, desligada não, 2 etapas pede código, bloqueado aqui não entra', async () => {
  const usuarios = { 'op@x.com': { senha: 'certa', liga: true, totp: false }, 'des@x.com': { senha: 'certa', liga: false }, 'dois@x.com': { senha: 'certa', liga: true, totp: true } };
  const crm = http.createServer((req, res) => {
    let b = ''; req.on('data', c => { b += c; }); req.on('end', () => {
      if (req.headers['x-sistema-token'] !== 't'.repeat(40)) { res.writeHead(401); return res.end('{}'); }
      const d = JSON.parse(b); const u = usuarios[d.email]; res.setHeader('Content-Type', 'application/json');
      if (!u || u.senha !== d.senha) return res.end(JSON.stringify({ ok: false, motivo: 'senha' }));
      if (!u.liga) return res.end(JSON.stringify({ ok: false, motivo: 'desligado' }));
      if (u.totp && d.codigo !== '123456') return res.end(JSON.stringify({ ok: false, motivo: 'codigo' }));
      res.end(JSON.stringify({ ok: true, usuario: { id: 7, nome: 'Operador', email: d.email, perfil: 'Colaborador', empresa: 'fortune' } }));
    });
  }).listen(0);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-crm-'));
  const secret = 's'.repeat(40);
  createAuth({ dataDir, secret }).setUser('ronaldo', 'senha-forte-1', 'Ronaldo');
  const srv = createServer({ dataDir, sessionSecret: secret, trello: { callTool: async () => ({}) }, boards: [], crmUrl: 'http://127.0.0.1:' + crm.address().port, crmToken: 't'.repeat(40) }).listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const login = d => fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }).then(async r => ({ status: r.status, j: await r.json(), ck: r.headers.get('set-cookie') }));
  try {
    let r = await login({ login: 'ronaldo', senha: 'senha-forte-1' }); assert.equal(r.status, 200, 'usuário da Central continua entrando');
    r = await login({ login: 'des@x.com', senha: 'certa' }); assert.equal(r.status, 403); assert.match(r.j.erro, /desligado/);
    r = await login({ login: 'op@x.com', senha: 'errada' }); assert.equal(r.status, 401);
    r = await login({ login: 'dois@x.com', senha: 'certa' }); assert.equal(r.status, 401); assert.equal(r.j.codigo, true);
    r = await login({ login: 'dois@x.com', senha: 'certa', codigo: '123456' }); assert.equal(r.status, 200);
    r = await login({ login: 'OP@x.com ', senha: 'certa' }); assert.equal(r.status, 200); assert.equal(r.j.nome, 'Operador');
    const ck = r.ck.split(';')[0];
    const eu = await fetch(base + '/api/eu', { headers: { cookie: ck } }).then(x => x.json());
    assert.equal(eu.papel, 'usuario', 'começa no perfil Usuário da Central'); assert.equal(eu.origem, 'crm');
    assert.equal(eu.perm.acoes.includes('relatorio'), false);
    const a = createAuth({ dataDir, secret }); a.updateUser('op@x.com', { ativo: false });
    r = await login({ login: 'op@x.com', senha: 'certa' }); assert.equal(r.status, 401, 'bloqueado na Central não entra');
  } finally { srv.close(); crm.close(); }
});
