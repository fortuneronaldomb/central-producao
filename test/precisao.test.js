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
