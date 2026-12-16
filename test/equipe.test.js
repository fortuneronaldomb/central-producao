'use strict';
const test = require('node:test');
const assert = require('node:assert');
require('../public/equipe.js');
const E = globalThis.Equipe;
const eq = E.valida(null);
const card = (setores, comments, extra) => Object.assign({ setores, labels: [], members: [], comments: comments.map((txt, i) => ({ t: 100 + i, txt, by: 'X' })), stageSinceMin: 0 }, extra || {});

test('responsável do setor e grupos', () => {
  assert.equal(E.grupoDe(eq, 'LASER').resp[0], 'Ruan');
  assert.equal(E.grupoDe(eq, 'DTFTX').resp[0], 'Kaique');
  assert.equal(E.grupoDe(eq, 'SILKCIL').nome, 'Silkscreen');
  assert.equal(E.grupoDe(eq, 'SUB'), null);
});
test('quem está fazendo e quem ajuda', () => {
  let p = E.pessoasDe(eq, card(['LASER'], ['FAZENDO: RUAN', 'AJUDANDO: BIA, DAVI']));
  assert.deepEqual(p.fazendo.map(x => x.nome), ['Ruan']); assert.deepEqual(p.ajudando.map(x => x.nome).sort(), ['Bia', 'Davi']);
  // sem rótulo: papel na equipe decide
  p = E.pessoasDe(eq, card(['SILK'], ['guilherme começou, mario embalando']));
  assert.deepEqual(p.fazendo.map(x => x.nome), ['Guilherme']); assert.deepEqual(p.ajudando.map(x => x.nome), ['Mario']);
  // "SILK RYAN" é a máquina, não a pessoa
  p = E.pessoasDe(eq, card(['SILKCIL'], [], { labels: ['SILK RYAN'] }));
  assert.equal(p.fazendo.length + p.ajudando.length, 0);
  // membro do cartão conta; comentário antigo (antes da etapa atual) não
  p = E.pessoasDe(eq, card(['DTFUV'], ['fazendo: kaique'], { members: ['Antonio Silva'], stageSinceMin: 500 }));
  assert.deepEqual(p.fazendo.map(x => x.nome), ['Antonio']);
  // nome dentro de outra palavra não conta
  p = E.pessoasDe(eq, card(['LASER'], ['DAVIDSON ligou']));
  assert.equal(p.ajudando.length, 0);
});

test('campos Operador/Ajudante (vários) contam como responsáveis na hora', () => {
  require('../public/equipe.js'); const E = globalThis.Equipe; const eq = E.valida(null);
  const c = { cf: { Operador: 'Guilherme', 'Operador 2': 'Kaique', Ajudante: 'Davi, Bia' }, members: [], labels: [], comments: [], setores: [] };
  const p = E.pessoasDe(eq, c);
  assert.deepEqual(p.fazendo.map(x => x.nome).sort(), ['Guilherme', 'Kaique']);
  assert.deepEqual(p.ajudando.map(x => x.nome).sort(), ['Bia', 'Davi']);
  const pc = E.pessoasCampos(eq, c);
  assert.equal(pc.length, 4); assert.equal(pc.find(x => x.nome === 'Bia').papel, 'ajudante');
});

test('PRODUÇÃO: marca o início e FEITO: o fim; tempo de produção', () => {
  const c = card(['SILK'], ['PRODUÇÃO: GUILHERME E DAVI - 300 ECOBAGS - SILK 1 COR', 'PRODUCAO: RUAN - 50 COPOS - LASER', 'FEITO: GUILHERME E DAVI - 300 ECOBAGS - SILK 1 COR', 'FEITO: KAIQUE - 20 CAMISETAS - DTF TEXTIL']);
  c.comments[0].t = 1000; c.comments[1].t = 2000; c.comments[2].t = 5000; c.comments[3].t = 6000;
  const r = E.registrosDe(eq, c);
  assert.equal(r.length, 2, 'PRODUÇÃO: não conta como feito');
  assert.equal(r[0].ini, 1000); assert.equal(r[0].dur, 4000);
  assert.equal(r[1].ini, null, 'FEITO: sozinho continua valendo, sem tempo'); assert.equal(r[1].qtd, 20);
  const agora = E.emProducaoDe(eq, c);
  assert.deepEqual(agora.map(x => x.pessoas), [['Ruan']], 'Ruan começou e ainda não registrou FEITO:');
  assert.ok(E.pessoasDe(eq, card(['LASER'], ['PRODUCAO: RUAN - 50 COPOS'])).fazendo.some(p => p.nome === 'Ruan'));
});

test('PRODUÇÃO: liga ao FEITO: da mesma técnica', () => {
  require('../public/model.js');
  const c = card(['SILK', 'LASER'], ['PRODUCAO: RUAN - 50 COPOS - LASER', 'FEITO: RUAN - 30 CANETAS - SILK', 'FEITO: RUAN - 50 COPOS - LASER']);
  const r = E.registrosDe(eq, c);
  assert.equal(r[0].ini, null, 'outra técnica não liga'); assert.equal(r[1].ini, 100);
});
