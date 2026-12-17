'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createTrello } = require('../server/trello');

const FG = '5ce2b1f7f1bdde76a1695e79';
const OUTRO = 'aaaaaaaaaaaaaaaaaaaaaaaa';

function fakeFetch(routes, log) {
  return async url => {
    const u = new URL(url); log && log.push(u.pathname + '?' + u.searchParams.toString());
    for (const [re, fn] of routes) { const m = u.pathname.match(re); if (m) { const r = fn(u, m); if (r && r.status) return { ok: false, status: r.status, headers: { get: () => r.retryAfter } }; return { ok: true, status: 200, json: async () => r }; } }
    return { ok: false, status: 404, headers: { get: () => null } };
  };
}
const mk = (routes, log) => createTrello({ key: 'k', token: 't', boards: [FG], fetch: fakeFetch(routes, log), minGapMs: 0, cacheTtlMs: 0 });

test('list_by_list devolve cartões no formato do conector', async () => {
  const t = mk([
    [/^\/1\/lists\/L1$/, () => ({ id: 'L1', idBoard: FG, name: 'Em produção' })],
    [/^\/1\/lists\/L1\/cards$/, () => [{ id: 'C1', name: '1234 CLIENTE - VEND', url: 'https://trello.com/c/x', desc: 'd', labels: [{ name: 'LASER' }], due: '2026-12-10T12:00:00.000Z', dueComplete: false, start: null, dateLastActivity: '2026-12-09T10:00:00.000Z', idList: 'L1', idBoard: FG, closed: false, members: [{ fullName: 'Ana' }] }]]
  ]);
  const p = await t.callTool('trelloReadCard', { action: 'list_by_list', listId: 'ari:cloud:trello::list/workspace/w/L1', limit: 50 });
  const c = p.cards.nodes[0];
  assert.equal(c.id, 'C1'); assert.deepEqual(c.list, { id: 'L1', name: 'Em produção' });
  assert.equal(c.lastActivityAt, '2026-12-09T10:00:00.000Z'); assert.deepEqual(c.members, [{ fullName: 'Ana' }]); assert.deepEqual(c.labels[0].name, 'LASER');
  assert.equal(p.cards.pageInfo.hasNextPage, false);
});

test('bloqueia listas de quadros fora do escopo', async () => {
  const t = mk([[/^\/1\/lists\/L9$/, () => ({ id: 'L9', idBoard: OUTRO, name: 'x' })]]);
  await assert.rejects(t.callTool('trelloReadCard', { action: 'list_by_list', listId: 'L9' }), e => e.code === 'blocked_by_policy');
  await assert.rejects(t.callTool('trelloReadBoard', { action: 'list_activity', boardId: OUTRO }), e => e.code === 'blocked_by_policy');
});

test('list_activity do quadro traduz tipos, eventos e paginação', async () => {
  const log = [];
  const acts = [
    { id: 'A3', type: 'updateCard', date: '2026-12-09T12:00:00.000Z', memberCreator: { fullName: 'Ana' }, data: { card: { id: 'C1', name: 'N', shortLink: 'abc' }, listBefore: { id: 'L1', name: 'X' }, listAfter: { id: 'L2', name: 'Y' } } },
    { id: 'A2', type: 'updateCard', date: '2026-12-09T11:00:00.000Z', memberCreator: { fullName: 'Bia' }, data: { card: { id: 'C1', name: 'N', shortLink: 'abc', due: '2026-12-20T12:00:00.000Z' }, old: { due: null } } },
    { id: 'A1', type: 'commentCard', date: '2026-12-09T10:00:00.000Z', memberCreator: { fullName: 'Caio' }, data: { card: { id: 'C1', name: 'N', shortLink: 'abc' }, text: 'ok' } }
  ];
  const t = mk([[/^\/1\/boards\/[^/]+\/actions$/, () => acts]], log);
  const p = await t.callTool('trelloReadBoard', { action: 'list_activity', boardId: 'ari:cloud:trello::board/workspace/w/' + FG, type: ['MOVE_CARD'], limit: 100, cursor: 'A9' });
  assert.match(log[0], /filter=updateCard%3AidList/); assert.match(log[0], /before=A9/);
  assert.equal(p.hasMore, false); assert.equal(p.nextCursor, 'A1');
  const [mv, due, cm] = p.activities;
  assert.equal(mv.listAfter.name, 'Y'); assert.equal(mv.card.url, 'https://trello.com/c/abc'); assert.equal(mv.creator.fullName, 'Ana');
  assert.ok('dueDate' in due); assert.equal(due.dueDate, '2026-12-20T12:00:00.000Z');
  assert.equal(cm.commentText, 'ok'); assert.ok(!('dueDate' in cm));
});

test('vários tipos viram filtros combinados', () => {
  const t = mk([]);
  assert.equal(t._filterOf(['CREATE_CARD', 'CREATE_CARD_FROM_EMAIL', 'COPY_CARD']), 'createCard,emailCard,copyCard');
});

test('campos personalizados com nome, tipo e opção da lista', async () => {
  const t = mk([
    [/^\/1\/cards\/C1$/, () => ({ id: 'C1', idBoard: FG })],
    [/^\/1\/boards\/[^/]+\/customFields$/, () => [
      { id: 'F1', name: 'Material', type: 'list', options: [{ id: 'O1', value: { text: 'Chegou' } }] },
      { id: 'F2', name: 'STE', type: 'checkbox' }, { id: 'F3', name: 'Qtd', type: 'number' }, { id: 'F4', name: 'Layout', type: 'text' }]],
    [/^\/1\/cards\/C1\/customFieldItems$/, () => [
      { idCustomField: 'F1', idValue: 'O1' }, { idCustomField: 'F2', value: { checked: 'true' } }, { idCustomField: 'F3', value: { number: '12' } }, { idCustomField: 'F4', value: { text: 'Aprovado' } }, { idCustomField: 'FX', value: { text: '?' } }]]
  ]);
  const p = await t.callTool('trelloReadCard', { action: 'list_custom_field_items', cardIdOrUrl: 'ari:cloud:trello::card/workspace/w/C1' });
  const o = Object.fromEntries(p.customFieldItems.map(i => [i.customField.name, i.value]));
  assert.deepEqual(o, { Material: { text: 'Chegou' }, STE: { checked: true }, Qtd: { number: 12 }, Layout: { text: 'Aprovado' } });
});

test('get e list_attachments', async () => {
  const t = mk([
    [/^\/1\/cards\/C1$/, () => ({ id: 'C1', idBoard: FG, name: 'N', closed: true, list: { id: 'L5', name: 'Finalizados' } })],
    [/^\/1\/cards\/C1\/attachments$/, () => [{ name: 'arte.pdf', fileName: 'arte.pdf', url: 'https://x/arte.pdf', isUpload: true, date: '2026-12-01T00:00:00.000Z' }]]
  ]);
  const g = await t.callTool('trelloReadCard', { action: 'get', cardIdOrUrl: 'C1' });
  assert.equal(g.card.closed, true); assert.deepEqual(g.card.list, { id: 'L5', name: 'Finalizados' });
  const a = await t.callTool('trelloReadCard', { action: 'list_attachments', cardIdOrUrl: 'C1', limit: 50 });
  assert.deepEqual(a.attachments[0], { name: 'arte.pdf', fileName: 'arte.pdf', url: 'https://x/arte.pdf', isUpload: true, createdAt: '2026-12-01T00:00:00.000Z' });
});

test('429 do Trello vira rate_limited com espera', async () => {
  const t = mk([[/^\/1\/boards\/[^/]+\/actions$/, () => ({ status: 429, retryAfter: '3' })]]);
  await assert.rejects(t.callTool('trelloReadBoard', { action: 'list_activity', boardId: FG }), e => e.code === 'rate_limited' && e.retryAfterMs === 3000 && /429/.test(e.message));
});

test('sem chave configurada avisa server_not_connected', async () => {
  const t = createTrello({ boards: [FG] });
  await assert.rejects(t.callTool('trelloReadCard', { action: 'get', cardIdOrUrl: 'C1' }), e => e.code === 'server_not_connected');
});

test('list_comments lê todos os comentários do cartão, sem corte', async () => {
  const longo = 'X'.repeat(900);
  const t = mk([
    [/^\/1\/cards\/C1$/, () => ({ id: 'C1', idBoard: FG })],
    [/^\/1\/cards\/C1\/actions$/, u => { assert.equal(u.searchParams.get('filter'), 'commentCard'); return [{ id: 'A2', date: '2026-10-02T10:00:00Z', data: { text: longo }, memberCreator: { fullName: 'Bia' } }, { id: 'A1', date: '2026-10-01T10:00:00Z', data: { text: 'FEITO: RUAN - 10 COPOS - LASER' }, memberCreator: { fullName: 'Beto' } }]; }]
  ]);
  const p = await t.callTool('trelloReadCard', { action: 'list_comments', cardIdOrUrl: 'C1', limit: 1000 });
  assert.equal(p.comments.length, 2); assert.equal(p.comments[0].text.length, 900); assert.equal(p.comments[1].creator.fullName, 'Beto'); assert.equal(p.pageInfo.hasNextPage, false);
});

test('list_by_list já traz os campos personalizados (sem uma leitura por cartão)', async () => {
  const log = [];
  const t = mk([
    [/^\/1\/boards\/[a-f0-9]+\/customFields$/, () => [{ id: 'F1', name: 'Material', type: 'list', options: [{ id: 'O1', value: { text: 'Chegou' } }] }]],
    [/^\/1\/lists\/L1$/, () => ({ id: 'L1', idBoard: FG, name: 'Em produção' })],
    [/^\/1\/lists\/L1\/cards$/, () => [{ id: 'C1', name: '1 X', idBoard: FG, customFieldItems: [{ idCustomField: 'F1', idValue: 'O1' }] }]]
  ], log);
  const p = await t.callTool('trelloReadCard', { action: 'list_by_list', listId: 'L1', limit: 50 });
  assert.deepEqual(p.cards.nodes[0].customFieldItems.map(x => [x.customField.name, x.value.text]), [['Material', 'Chegou']]);
  assert.ok(log.some(l => l.includes('customFieldItems=true')));
});
