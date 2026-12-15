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
