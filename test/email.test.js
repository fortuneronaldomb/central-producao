'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { createServer } = require('../server/index');
const { createAuth } = require('../server/auth');
const { createStore } = require('../server/store');
const { createEmail } = require('../server/email');

// Resend de mentira: guarda o que seria enviado
function falso() {
  const enviados = [];
  const fetch = async (url, o) => { enviados.push(Object.assign({ url, auth: o.headers.Authorization }, JSON.parse(o.body))); return { ok: true, json: async () => ({ id: 'e' + enviados.length }) }; };
  return { enviados, email: createEmail({ key: 're_teste', from: 'Central <producao@grupormbcrm.com.br>', fetch }) };
}
async function subir(t, extra) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-'));
  createAuth({ dataDir, secret: 's' }).setUser('ronaldo', 'senha-forte-1', 'Ronaldo');
  const srv = createServer(Object.assign({ dataDir, sessionSecret: 's', trello: { callTool: async () => ({}) }, publicUrl: 'https://central.exemplo.com.br' }, extra));
  await new Promise(r => srv.listen(0, r)); t.after(() => srv.close());
  const base = 'http://127.0.0.1:' + srv.address().port; const J = { 'Content-Type': 'application/json' };
  const r = await fetch(base + '/api/login', { method: 'POST', headers: J, body: JSON.stringify({ login: 'ronaldo', senha: 'senha-forte-1' }) });
  return { srv, base, J, dataDir, A: Object.assign({ Cookie: r.headers.get('set-cookie').split(';')[0] }, J) };
}

test('e-mail: sem chave nada sai e a Central segue normal', async () => {
  const e = createEmail({ key: '' });
  assert.equal(e.ligado(), false);
  assert.deepEqual(await e.enviar({ para: 'a@b.com', assunto: 'x', html: 'x' }), { ok: false, motivo: 'desligado' });
});

test('e-mail: teste, configuração, convite e esqueci a senha', async t => {
  const { enviados, email } = falso();
  const { base, J, A, dataDir } = await subir(t, { email });
  // teste
  let r = await fetch(base + '/api/email/teste', { method: 'POST', headers: A, body: JSON.stringify({ para: 'eu@exemplo.com' }) });
  assert.equal(r.status, 200); assert.equal(enviados[0].to[0], 'eu@exemplo.com'); assert.equal(enviados[0].auth, 'Bearer re_teste');
  // configuração valida e-mails
  r = await fetch(base + '/api/email', { method: 'PUT', headers: A, body: JSON.stringify({ para: 'a@x.com, ruim', resumo: true }) }); assert.equal(r.status, 400);
  r = await fetch(base + '/api/email', { method: 'PUT', headers: A, body: JSON.stringify({ para: 'a@x.com; B@x.com', resumo: true, hora: 8 }) });
  const c = await r.json(); assert.deepEqual(c.config.para, ['a@x.com', 'b@x.com']); assert.equal(c.config.hora, 8); assert.equal(c.ligado, true);
  // convite: login e-mail (cadastro pela tela de login, aprovado) recebe o link por e-mail
  createAuth({ dataDir, secret: 's' }).pedirAcesso({ nome: 'Bia', email: 'bia@exemplo.com', senha: 'senha-antiga-bia' });
  createAuth({ dataDir, secret: 's' }).aprovar('bia@exemplo.com', 'producao');
  r = await fetch(base + '/api/usuarios/' + encodeURIComponent('bia@exemplo.com') + '/convite', { method: 'POST', headers: A, body: '{}' });
  const u = await r.json(); assert.equal(u.convite.email, 'enviado');
  const conv = enviados.at(-1); assert.equal(conv.to[0], 'bia@exemplo.com'); assert.ok(conv.html.includes(u.convite.link));
  // login sem e-mail: só WhatsApp
  r = await fetch(base + '/api/usuarios', { method: 'POST', headers: A, body: JSON.stringify({ login: 'joao', nome: 'João' }) });
  assert.equal((await r.json()).convite.email, null);
  // esqueci a senha: só quem tem senha daqui, resposta sempre igual
  const antes = enviados.length;
  r = await fetch(base + '/api/senha/esqueci', { method: 'POST', headers: J, body: JSON.stringify({ email: 'ninguem@exemplo.com' }) });
  assert.equal(r.status, 200); assert.equal(enviados.length, antes);
  r = await fetch(base + '/api/senha/esqueci', { method: 'POST', headers: J, body: JSON.stringify({ email: 'Bia@Exemplo.com' }) });
  assert.equal(r.status, 200); assert.equal(enviados.length, antes + 1);
  const link = /href="([^"]+\/convite\?t=[^"]+)"/.exec(enviados.at(-1).html)[1].replace(/&amp;/g, '&');
  const tok = new URL(link).searchParams.get('t');
  r = await fetch(base + '/api/convite', { method: 'POST', headers: J, body: JSON.stringify({ t: tok, senha: 'senha-nova-da-bia' }) }); assert.equal(r.status, 200);
  r = await fetch(base + '/api/login', { method: 'POST', headers: J, body: JSON.stringify({ login: 'bia@exemplo.com', senha: 'senha-nova-da-bia' }) }); assert.equal(r.status, 200);
  // cadastro novo avisa a lista
  r = await fetch(base + '/api/cadastro', { method: 'POST', headers: J, body: JSON.stringify({ nome: 'Caio', email: 'caio@exemplo.com', senha: 'senha-do-caio-1' }) });
  assert.equal(r.status, 200); await new Promise(s => setTimeout(s, 50));
  assert.match(enviados.at(-1).subject, /Cadastro novo.*Caio/); assert.deepEqual(enviados.at(-1).to, ['a@x.com', 'b@x.com']);
  // só administradores
  r = await fetch(base + '/api/email', { headers: J }); assert.equal(r.status, 401);
});

test('resumo diário: uma vez por dia, depois da hora, nunca no domingo', async t => {
  const { enviados, email } = falso();
  let agora = new Date('2026-12-21T09:30:00Z'); // segunda, 6h30 em São Paulo
  const { srv, dataDir } = await subir(t, { email, agora: () => agora });
  const st = createStore(dataDir);
  st.set('email/config', { para: ['g@x.com'], resumo: true, hora: 7, cadastro: true });
  st.set('resumo/atual', { at: agora.toISOString(), aberto: 40, vencidos: 3, hoje: 2, logo: 5, acaoHoje: [{ sev: 'critico', cli: 'ACME <b>', ped: '123', prazo: '20/12', motivo: 'Atrasado', url: 'https://trello.com/c/x' }] });
  assert.equal(await srv.avisos.tique(), null); // antes das 7h
  agora = new Date('2026-12-21T10:05:00Z');
  assert.equal((await srv.avisos.tique()).ok, true);
  assert.equal(await srv.avisos.tique(), null); // já mandou hoje
  assert.equal(enviados.length, 1); assert.match(enviados[0].subject, /3 atrasados, 2 vencem hoje, 1 críticos/);
  assert.ok(enviados[0].html.includes('ACME &lt;b&gt;'));
  agora = new Date('2026-12-27T12:00:00Z'); // domingo
  assert.equal(await srv.avisos.tique(), null);
});
