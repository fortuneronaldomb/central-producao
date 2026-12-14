const test = require('node:test');
const assert = require('node:assert');
require('../public/model.js');
const M = globalThis.PainelModel;
const card = (comments, cf, moves) => ({ comments: comments || [], cf: cf || {}, moves: moves || [], desc: '', created: 0 });

test('transporte: comentário mais recente e campo STE', () => {
  assert.strictEqual(M.logistOf(card([{ t: 1, txt: 'FORNECEDOR AGUARDANDO TRANSPORTADORA COLETAR' }])).k, 'aguard_coleta');
  assert.strictEqual(M.logistOf(card([{ t: 1, txt: 'FORNECEDOR AGUARDANDO TRANSPORTADORA COLETAR' }, { t: 2, txt: 'TRANSPORTADORA COLETOU NA SEXTA (11/12) NO FORNECEDOR' }])).k, 'coletado');
  assert.strictEqual(M.logistOf(card([], { STE: 'MATERIAL COLETADO' })).k, 'coletado');
  // campo mais avançado que o comentário: vale o campo
  assert.strictEqual(M.logistOf(card([{ t: 1, txt: 'aguardando transportadora' }], { STE: 'MATERIAL CONSTA COMO ENTREGUE' })).k, 'entregue');
  assert.strictEqual(M.logistOf(card([{ t: 1, txt: 'produto em falta no fornecedor' }], { STE: 'MATERIAL COLETADO' })).k, 'falta');
  assert.strictEqual(M.logistOf(card([{ t: 1, txt: 'cliente aprovou a arte' }])).k, '');
});

test('passagens por Em produção: início, fim e turno', () => {
  const t0 = Date.UTC(2026, 11, 14, 11, 30); // 08h30 em Brasília
  const c = card([], {}, [
    { t: t0, from: 'fila_producao', to: 'em_producao', by: 'Kaique' },
    { t: t0 + 3 * 36e5, from: 'em_producao', to: 'pronto', by: 'Kaique' },
    { t: t0 + 6 * 36e5, from: 'pronto', to: 'em_producao', by: 'Beto' }
  ]);
  const p = M.producoesOf(c);
  assert.strictEqual(p.length, 2);
  assert.strictEqual(p[0].fim - p[0].ini, 3 * 36e5);
  assert.strictEqual(p[1].fim, null);
  assert.strictEqual(M.turnoOf(p[0].ini), 'manha');
  assert.strictEqual(M.turnoOf(p[1].ini), 'tarde');
  assert.strictEqual(M.turnoOf(Date.UTC(2026, 11, 14, 22, 0)), 'fora'); // 19h
});

test('previsão de chegada: só o que foi escrito até a chegada', () => {
  const c = card([{ t: Date.UTC(2026, 11, 1, 15), txt: 'PREVISAO DE CHEGADA DIA 03-12' }, { t: Date.UTC(2026, 11, 5, 15), txt: 'PREVISAO DE CHEGADA DIA 09-12' }]);
  const now = Date.UTC(2026, 11, 14, 15);
  assert.strictEqual(M.fmtD(M.dayStart(M.prevChegadaOf(c, now).day) + 12 * 36e5), '09/12');
  assert.strictEqual(M.fmtD(M.dayStart(M.prevChegadaOf(c, now, Date.UTC(2026, 11, 4, 15)).day) + 12 * 36e5), '03/12');
});
