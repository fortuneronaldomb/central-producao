'use strict';
const test = require('node:test');
const assert = require('node:assert');
require('../public/model.js');
const M = globalThis.PainelModel;
const DAY = 864e5;
const hex = t => Math.floor(t / 1000).toString(16).padStart(8, '0') + '0000000000000000';

test('precisão: avisos fora das contas, vários números e data exata na etapa', () => {
  const now = Date.now(), wStart = now - 60 * DAY;
  const PROD = '637be0a9dd5d550422bbd73f', NOVOS = '62d9abb874a98143c7109bc2';
  const old = hex(now - 200 * DAY), old2 = hex(now - 150 * DAY).slice(0, 23) + '1', novo = hex(now - 3 * DAY).slice(0, 23) + '2', aviso = hex(now - 300 * DAY).slice(0, 23) + '3';
  const card = (id, name, list, ln) => ({ id, name, url: 'u', desc: '', labels: [], due: null, list: { id: list, name: ln }, members: [] });
  const raw = { fetchedAt: now, windowDays: 60, windowStart: wStart, boards: { FG: {
    open: [card(old, '20036 20037 20038 - CONEXIS - DOUGLAS *RMB*', PROD, 'EM PRODUÇÃO'), card(old2, '19143 - League Grafica- DOUGLAS', PROD, 'EM PRODUÇÃO'), card(novo, '20152 - REDE CADE - ALICE *RMB*', NOVOS, 'NOVOS'), card(aviso, '🔬 🔬', NOVOS, 'NOVOS')],
    events: { move: [], due: [], create: [], close: [], comment: [] }, cf: {}, extra: {},
    entradas: { [old]: { list: PROD, t: now - 90 * DAY } } } } };
  const m = M.build(raw, {});
  const by = id => m.cards.find(c => c.id === id);
  assert.deepEqual(m.ignorados.map(x => x.nome), ['🔬 🔬']);
  assert.ok(!m.cards.some(c => c.id === aviso));
  assert.deepEqual(by(old).nums, ['20036', '20037', '20038']); assert.equal(by(old).cliente, 'CONEXIS'); assert.equal(by(old).empresa, 'RMB');
  assert.equal(by(old).stageSince, now - 90 * DAY);   // lido do histórico do cartão
  assert.equal(by(novo).stageSince, by(novo).created); // nasceu na lista dentro da janela
  assert.equal(by(old2).stageSince, null);             // sem como saber: aparece com ">"
});

test('pronto produção (aguardando embalar) e pronto total (embalado) são marcos separados', () => {
  const now = Date.now(), wStart = now - 60 * DAY;
  const PROD = '637be0a9dd5d550422bbd73f', EMB = '6883d8743078c63b5dde904c', PRONTO = '5ce3f3aa614e950e05b08fbe';
  const a = hex(now - 10 * DAY).slice(0, 23) + '4', b = hex(now - 10 * DAY).slice(0, 23) + '5';
  const card = (id, name, list, ln) => ({ id, name, url: 'u', desc: '', labels: [], due: null, list: { id: list, name: ln }, members: [] });
  const mv = (id, t, f, to, by) => ({ id: 'm' + id + t, date: new Date(t).toISOString(), creator: { fullName: by }, card: { id }, listBefore: { id: f }, listAfter: { id: to } });
  const t1 = now - 5 * DAY, t2 = now - 4 * DAY, t3 = now - 3 * DAY;
  const raw = { fetchedAt: now, windowDays: 60, windowStart: wStart, boards: { FG: {
    open: [card(a, '30001 - A - ALICE', PRONTO, 'PEDIDOS PRONTOS'), card(b, '30002 - B - ALICE', EMB, 'AGUARDANDO EMBALAR')],
    events: { move: [mv(a, t1, PROD, EMB, 'Kaique'), mv(a, t3, EMB, PRONTO, 'Bia'), mv(b, t2, PROD, EMB, 'Ruan')], due: [], create: [], close: [], comment: [] }, cf: {}, extra: {} } } };
  const m = M.build(raw, {}); const by = id => m.cards.find(c => c.id === id);
  assert.equal(by(a).concl, t1); assert.equal(by(a).embalado, t3); assert.equal(by(a).embaladoPor, 'Bia'); assert.equal(by(a).status2, 'pronto');
  assert.equal(by(b).concl, t2); assert.equal(by(b).embalado, undefined); assert.equal(by(b).status2, 'embalar');
  assert.ok(!m.open.some(c => c.id === b)); // produção concluída: não conta como "a produzir"
});

test('comentários antigos dos cartões abertos entram, sem duplicar e sem corte', () => {
  const now = Date.now(), wStart = now - 60 * DAY; const PROD = '637be0a9dd5d550422bbd73f';
  const id = hex(now - 200 * DAY).slice(0, 23) + '7';
  const raw = { fetchedAt: now, windowDays: 60, windowStart: wStart, boards: { FG: {
    open: [{ id, name: '19143 - LEAGUE - DOUGLAS', url: 'u', desc: '', labels: [], due: null, list: { id: PROD, name: 'EM PRODUÇÃO' }, members: [] }],
    events: { move: [], due: [], create: [], close: [], comment: [{ id: 'ab1', date: new Date(now - DAY).toISOString(), creator: { fullName: 'Leo' }, card: { id }, commentText: 'novo' }] }, cf: {}, extra: {},
    comAntigos: { [id]: { ate: now, lista: [{ id: 'ab1', date: new Date(now - DAY).toISOString(), by: 'Leo', txt: 'novo' }, { id: 'ab0', date: new Date(now - 100 * DAY).toISOString(), by: 'Ana', txt: 'Y'.repeat(800) }] } } } } };
  const c = M.build(raw, {}).cards.find(x => x.id === id);
  assert.equal(c.comments.length, 2); assert.equal(c.comments[0].txt.length, 800); assert.equal(c.comments[1].txt, 'novo');
});
