/* Equipe da produção: setores de gravação, responsáveis, ajudantes, e quem aparece em cada pedido.
   A configuração fica no servidor (equipe/config) e é editada em Configurações; aqui fica o padrão. */
(function (G) {
  'use strict';
  const PADRAO = {
    grupos: [
      { id: 'silk', nome: 'Silkscreen', setores: ['SILK', 'SILKCIL'], resp: ['Guilherme', 'Wanderley', 'Ryan'], apoio: ['Kaique', 'Anderson'] },
      { id: 'laser', nome: 'Laser', setores: ['LASER'], resp: ['Ruan'], apoio: [] },
      { id: 'uv', nome: 'Máquinas UV · DTF rígido', setores: ['DTFUV', 'UV'], resp: ['Antonio'], apoio: [] },
      { id: 'dtftx', nome: 'DTF têxtil', setores: ['DTFTX'], resp: ['Kaique'], apoio: [] }
    ],
    ajudantes: ['Mario', 'Davi', 'Julio', 'Bia', 'Raquel', 'Sarah', 'Docim'],
    estoque: ['Anderson'],
    gerente: ['Beto']
  };
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function valida(eq) {
    const e = eq && Array.isArray(eq.grupos) ? eq : PADRAO;
    const lst = v => (Array.isArray(v) ? v : String(v || '').split(',')).map(x => String(x).trim()).filter(Boolean);
    return {
      grupos: e.grupos.map((g, i) => ({ id: g.id || 'g' + i, nome: String(g.nome || 'Setor').trim(), setores: lst(g.setores), resp: lst(g.resp), apoio: lst(g.apoio) })).filter(g => g.nome),
      ajudantes: lst(e.ajudantes), estoque: lst(e.estoque), gerente: lst(e.gerente)
    };
  }
  function grupoDe(eq, setor) { return eq.grupos.find(g => g.setores.includes(setor)) || null; }
  function gruposDoPedido(eq, c) { const out = []; for (const s of c.setores) { const g = grupoDe(eq, s); if (g && !out.includes(g)) out.push(g); } return out; }
  function todasPessoas(eq) {
    const m = new Map();
    const add = (n, papel) => { const k = norm(n); if (!k) return; if (!m.has(k)) m.set(k, { nome: n, papeis: [] }); m.get(k).papeis.push(papel); };
    eq.grupos.forEach(g => { g.resp.forEach(n => add(n, 'resp:' + g.id)); g.apoio.forEach(n => add(n, 'apoio:' + g.id)); });
    eq.ajudantes.forEach(n => add(n, 'ajudante')); eq.estoque.forEach(n => add(n, 'estoque')); eq.gerente.forEach(n => add(n, 'gerente'));
    return m;
  }
  /* Quem aparece no pedido: membros do cartão, etiquetas e comentários desde que o cartão entrou na etapa atual.
     "FAZENDO: RUAN" / "AJUDANDO: BIA, DAVI" deixam explícito; sem isso, vale o papel da pessoa na equipe. */
  function pessoasDe(eq, c) {
    const P = todasPessoas(eq); const fazendo = new Map(), ajudando = new Map();
    const desde = c.stageSinceMin || 0;
    const fontes = [];
    (c.members || []).forEach(m => fontes.push({ txt: m, fonte: 'membro do cartão' }));
    (c.labels || []).forEach(l => fontes.push({ txt: l, fonte: 'etiqueta' }));
    (c.comments || []).filter(x => x.t >= desde).forEach(x => fontes.push({ txt: x.txt, fonte: 'comentário de ' + new Date(x.t - 3 * 3600e3).toISOString().slice(8, 10) + '/' + new Date(x.t - 3 * 3600e3).toISOString().slice(5, 7), t: x.t }));
    const gruposPed = gruposDoPedido(eq, c).map(g => g.id);
    for (const f of fontes) {
      // "SILK RYAN" é o nome da máquina/setor, não da pessoa
      const u = norm(f.txt).replace(/SILK\s*RYAN/g, ' ');
      const mAj = u.match(/\bAJUD\w*\s*(?:POR|DE|:|-)?\s*([^\n.;]*)/);
      const mFz = u.match(/\b(?:FAZENDO|FEITO\s+POR|QUEM\s+FAZ|RESPONSAVEL|PRODUZINDO|GRAVANDO|OPERADOR)\s*(?:POR|:|-)?\s*([^\n.;]*)/);
      for (const [k, p] of P) {
        const re = new RegExp('(^|[^A-Z])' + esc(k) + '([^A-Z]|$)');
        if (!re.test(u)) continue;
        const reg = { nome: p.nome, fonte: f.fonte };
        if (mAj && re.test(mAj[1])) { ajudando.set(k, reg); continue; }
        if (mFz && re.test(mFz[1])) { fazendo.set(k, reg); continue; }
        const principal = p.papeis.some(x => gruposPed.some(g => x === 'resp:' + g || x === 'apoio:' + g));
        if (principal || (p.papeis.some(x => x.startsWith('resp:')) && !p.papeis.includes('ajudante'))) fazendo.set(k, reg);
        else ajudando.set(k, reg);
      }
    }
    for (const k of fazendo.keys()) ajudando.delete(k);
    return { fazendo: [...fazendo.values()], ajudando: [...ajudando.values()], grupos: gruposDoPedido(eq, c) };
  }
  G.Equipe = { PADRAO, valida, grupoDe, gruposDoPedido, pessoasDe, norm };
})(typeof window !== 'undefined' ? window : globalThis);
