'use strict';
const test = require('node:test');
const assert = require('node:assert');
require('../public/model.js');
const M = globalThis.PainelModel;
const c = (...txts) => ({ comments: txts.map((txt, i) => ({ t: 1000 + i, by: 'X', txt })) });

test('comentários: pronto, saída, pago e pendência', () => {
  assert.equal(M.comentOf(c('pedido pronto e embalado')).sit, 'pronto');
  assert.equal(M.comentOf(c('Cliente retirou hoje, retirado ok')).sit, 'saiu');
  assert.equal(M.comentOf(c('Enviado pelos correios, código de rastreio AB123')).saida.tipo, 'enviado');
  assert.equal(M.comentOf(c('foi entregue na recepção')).saida.tipo, 'entregue');
  assert.ok(M.comentOf(c('Pagamento confirmado')).pago);
  assert.equal(M.comentOf(c('ainda não foi feito, falta arte')).sit, 'pendencia');
  assert.equal(M.comentOf(c('não está pronto')).sit, 'pendencia');
  assert.equal(M.comentOf(c('pronto parcial, falta 50 unidades')).sit, 'pendencia'); // "falta" vence
  assert.equal(M.comentOf(c('metade pronta')).sit, 'parcial');
  // vale o mais recente
  assert.equal(M.comentOf(c('pedido pronto', 'deu erro na gravação, refazer')).sit, 'pendencia');
  assert.equal(M.comentOf(c('deu erro na gravação', 'refeito e pronto')).sit, 'pronto');
  assert.equal(M.comentOf(c('ok, recebido o layout')).sit, '');
});

test('comentários de logística do material não contam como pedido pronto ou entregue', () => {
  assert.equal(M.comentOf(c('**NF** 123524 TRANSPORTADORA COLETOU NA SEXTA (11/12) NO FORNECEDOR.')).sit, '');
  assert.equal(M.comentOf(c('**NF** 123524 Saida da unidade GUARULHOS em 14/12/26, 21:20h. Previsao de chegada na unidade BRASILIA (GUARA) em 16/12/26')).sit, '');
  assert.equal(M.comentOf(c('**120-Caneca cerâmica** - ENTREGUE (04 CAIXAS)')).sit, '');
  assert.equal(M.comentOf(c('BLOCO E ECOBAG PRONTOS')).sit, 'pronto');
  assert.equal(M.comentOf(c('pedido entregue ao cliente')).sit, 'saiu');
});
