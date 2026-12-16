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
      ajudantes: lst(e.ajudantes), estoque: lst(e.estoque), gerente: lst(e.gerente),
      // contas do Trello que podem dar baixa no estoque (mover de Material chegou para Aguardando produção)
      contasEstoque: e.contasEstoque != null ? lst(e.contasEstoque) : ['ESTOQUE']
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
    // campos Operador/Ajudante (também "Operador 2", "Ajudante 2"... ou texto com vários nomes): valem na hora, sem esperar comentário
    for (const [n, v] of Object.entries(c.cf || {})) {
      if (v == null || v === true || v === 'true' || v === false) continue; const kn = norm(n); const op = /OPERADOR/.test(kn), aj = /AJUDANTE/.test(kn); if (!op && !aj) continue;
      const u = norm(String(v));
      for (const [k, p] of P) if (new RegExp('(^|[^A-Z])' + esc(k) + '([^A-Z]|$)').test(u)) (op ? fazendo : ajudando).set(k, { nome: p.nome, fonte: 'campo ' + n });
    }
    for (const f of fontes) {
      // "SILK RYAN" é o nome da máquina/setor, não da pessoa
      const u = norm(f.txt).replace(/SILK\s*RYAN/g, ' ');
      const mAj = u.match(/\bAJUD\w*\s*(?:POR|DE|:|-)?\s*([^\n.;]*)/);
      const mFz = u.match(/\b(?:PRODUCAO|FAZENDO|FEITO\s+POR|QUEM\s+FAZ|RESPONSAVEL|PRODUZINDO|GRAVANDO|OPERADOR)\s*(?:POR|:|-)?\s*([^\n.;]*)/);
      for (const [k, p] of P) {
        const re = new RegExp('(^|[^A-Z])' + esc(k) + '([^A-Z]|$)');
        if (!re.test(u)) continue;
        if (fazendo.has(k) && /^campo /.test(fazendo.get(k).fonte) || ajudando.has(k) && /^campo /.test(ajudando.get(k).fonte)) continue;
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
  /* Registro do que foi feito, escrito no comentário do cartão. Uma linha por registro:
       FEITO: GUILHERME E DAVI - 300 ECOBAGS - SILK 1 COR
       FEITO: KAIQUE - 50 CAMISETAS - DTF TEXTIL
     Também aceita a forma falada ("Ruan fez 50 copos gravação laser"). Precisa de: palavra FEITO/FEZ/FIZERAM,
     pelo menos uma pessoa da equipe e a quantidade. A técnica vem da linha; se não estiver lá e o pedido tiver
     uma técnica só, usa a do cartão. Ajudante = quem está na lista de ajudantes ou vem depois de "AJUDANTE". */
  /* Início do trabalho (Ronaldo, 16/12): quando o operador pega o pedido, comenta
       PRODUCAO: GUILHERME E DAVI - 300 ECOBAGS - SILK 1 COR
     e, ao terminar, FEITO: com as mesmas pessoas. O tempo de produção é do PRODUCAO: ao FEITO:.
     FEITO: sozinho continua valendo (sem início, sem tempo). */
  const RE_INI = /^\W*(PRODUCAO|PRODUZINDO|INICIO|INICIEI|INICIADO|COMECOU|COMECEI|COMECAMOS)\s*[:\-]/; // checado antes do FEITO e do RETRABALHO
  function iniciosDe(eq, c) {
    const P = todasPessoas(eq); const out = [];
    (c.comments || []).forEach((x, ci) => String(x.txt || '').split(/\n+/).forEach((linha, li) => {
      const u = norm(linha).replace(/SILK\s*RYAN/g, ' SILKCIL ');
      if (!RE_INI.test(u)) return;
      const pessoas = []; for (const [k, p] of P) if (new RegExp('(^|[^A-Z])' + esc(k) + '([^A-Z]|$)').test(u)) pessoas.push(p.nome);
      const PM = G.PainelModel; const tec = PM ? PM.sectorsFrom([u.replace(/SILKCIL/g, 'SILK RYAN CILINDRICO')]) : [];
      if (pessoas.length) out.push({ id: c.id + ':' + ci + ':' + li, t: x.t, por: x.by, txt: linha.trim(), pessoas, tec });
    }));
    return out.sort((a, b) => a.t - b.t);
  }
  // liga cada FEITO: ao PRODUCAO: mais recente (antes dele, no mesmo cartão) com alguém em comum
  // mesma técnica, ou uma das duas linhas não diz a técnica (regra igual à do quadro Trello Grupo)
  const mesmaTec = (s, r) => !(s.tec || []).length || r.tecFonte !== 'comentário' || s.tec.some(t => r.tec.includes(t));
  function ligarInicios(ini, regs) {
    const usado = new Set();
    for (const r of regs.slice().sort((a, b) => a.t - b.t)) {
      const nomes = new Set(r.pessoas.map(p => p.nome));
      const s = ini.filter(x => x.t <= r.t && !usado.has(x.id) && x.pessoas.some(n => nomes.has(n)) && mesmaTec(x, r)).pop();
      if (s) { usado.add(s.id); r.ini = s.t; r.iniTxt = s.txt; r.dur = r.t - s.t; }
    }
    return ini.filter(x => !usado.has(x.id)); // em produção agora (sem FEITO: depois)
  }
  function emProducaoDe(eq, c) { return ligarInicios(iniciosDe(eq, c), registrosDe(eq, c)); }
  const RE_FEZ = /(^|[^A-Z])(FEIT[OA]S?|FEZ|FIZ|FIZERAM|FIZEMOS|PRODUZI\w*)([^A-Z]|$)/;
  function registrosDe(eq, c) {
    const PM = G.PainelModel; const P = todasPessoas(eq); const out = [];
    const ajud = new Set(eq.ajudantes.map(norm));
    (c.comments || []).forEach((x, ci) => {
      String(x.txt || '').split(/\n+/).forEach((linha, li) => {
        const u = norm(linha).replace(/SILK\s*RYAN/g, ' SILKCIL ');
        if (RE_INI.test(u) || !RE_FEZ.test(u)) return;
        // quantidade: primeiro número que não seja de cores, lados, horas ou data
        const sem = u.replace(/\d{1,2}\s*[\/\-]\s*\d{1,2}(\s*[\/\-]\s*\d{2,4})?/g, ' ').replace(/\b\d+\s*(COR(ES)?|LADOS?|H|HORAS?|MIN\w*|X)\b/g, ' ');
        const mq = sem.match(/(?:^|[^\d])(\d{1,3}(?:\.\d{3})+|\d{1,6})(?!\d)\s*(?:UN\w*\.?|P[CÇ]S?\.?|PECAS?)?\s*([A-Z][A-Z]{2,})?/);
        if (!mq) return;
        const qtd = parseInt(mq[1].replace(/\./g, ''), 10); if (!(qtd > 0) || qtd > 500000) return;
        const marc = []; u.replace(/\b(AJUD\w*|OPERADOR\w*|OPERANDO)/g, (mm, w, i) => { marc.push({ i, papel: /^AJUD/.test(w) ? 'ajudante' : 'operador' }); return mm; });
        const pessoas = [];
        for (const [k, p] of P) {
          const re = new RegExp('(^|[^A-Z])' + esc(k) + '([^A-Z]|$)'); const m = re.exec(u); if (!m) continue;
          const mk = marc.filter(z => z.i < m.index).pop();
          const papel = mk ? mk.papel : (ajud.has(k) && !p.papeis.some(z => z.startsWith('resp:') || z.startsWith('apoio:'))) ? 'ajudante' : 'operador';
          pessoas.push({ nome: p.nome, papel });
        }
        if (!pessoas.length) return;
        let tec = PM ? PM.sectorsFrom([u.replace(/SILKCIL/g, 'SILK RYAN CILINDRICO')]) : [], tecFonte = 'comentário';
        if (!tec.length) { const cs = (c.setores || []).filter(s => s !== 'ND'); if (cs.length === 1) { tec = cs; tecFonte = 'cartão'; } else tecFonte = ''; }
        const mc = u.match(/(\d)\s*COR(ES)?/);
        out.push({ id: c.id + ':' + ci + ':' + li, t: x.t, por: x.by, txt: linha.trim(), qtd, ini: null, dur: null, produto: mq[2] && !/^(DE|DA|DO|EM|NA|NO|COM|UNIDADES?|PECAS?)$/.test(mq[2]) ? mq[2].toLowerCase() : '', pessoas, tec, tecFonte, cores: mc ? +mc[1] : null });
      });
    });
    ligarInicios(iniciosDe(eq, c), out);
    return out;
  }
  /* Retrabalho registrado no comentário: "RETRABALHO: KAIQUE - 10 CAMISETAS - GRAVAÇÃO TORTA" (ou REFAZER, DEFEITO).
     Sem nome na linha, conta para quem registrou FEITO: neste cartão antes do comentário. */
  const RE_RET = /(^|[^A-Z])(RETRABALH\w*|REFAZER|REFIZ\w*|DEFEITO\w*|GRAVACAO\s+ERRADA|ERRO\s+(?:NA|DE)\s+GRAVACAO)([^A-Z]|$)/;
  function retrabalhosDe(eq, c, regs) {
    const P = todasPessoas(eq); const out = []; regs = regs || registrosDe(eq, c);
    (c.comments || []).forEach((x, ci) => String(x.txt || '').split(/\n+/).forEach((linha, li) => {
      const u = norm(linha).replace(/SILK\s*RYAN/g, ' ');
      if (RE_INI.test(u) || !RE_RET.test(u) || /\bSEM\s+(RETRABALHO|DEFEITO)|\bNAO\s+(TEM|HOUVE)\s+(RETRABALHO|DEFEITO)/.test(u)) return;
      let pessoas = [];
      for (const [k, p] of P) if (new RegExp('(^|[^A-Z])' + esc(k) + '([^A-Z]|$)').test(u)) pessoas.push(p.nome);
      let fonte = 'nome no comentário';
      if (!pessoas.length) { pessoas = [...new Set(regs.filter(r => r.t <= x.t).flatMap(r => r.pessoas.map(p => p.nome)))]; fonte = 'quem registrou FEITO: no pedido'; }
      const mq = u.match(/(?:^|[^\d])(\d{1,6})(?!\d)\s*(?!COR)/);
      out.push({ id: c.id + ':r' + ci + ':' + li, t: x.t, por: x.by, txt: linha.trim(), pessoas, fonte, qtd: mq ? parseInt(mq[1], 10) : null });
    }));
    return out;
  }
  /* Pessoas da equipe apontadas no próprio cartão: campos Operador e Ajudante (qualquer campo cujo nome tenha essas palavras) e membros. */
  function pessoasCampos(eq, c) {
    const P = todasPessoas(eq); const out = new Map(); const ajud = new Set(eq.ajudantes.map(norm));
    const add = (txt, papel, fonte) => { const u = norm(txt); for (const [k, p] of P) if (new RegExp('(^|[^A-Z])' + esc(k) + '([^A-Z]|$)').test(u) && !out.has(k)) out.set(k, { nome: p.nome, papel: papel || (ajud.has(k) && !p.papeis.some(z => z.startsWith('resp:')) ? 'ajudante' : 'operador'), fonte }); };
    for (const [n, v] of Object.entries(c.cf || {})) { if (v == null || v === true || v === 'true' || v === false) continue; const k = norm(n); if (/OPERADOR/.test(k)) add(String(v), 'operador', 'campo Operador'); else if (/AJUDANTE/.test(k)) add(String(v), 'ajudante', 'campo Ajudante'); }
    (c.members || []).forEach(m => add(m, '', 'membro do cartão'));
    return [...out.values()];
  }
  G.Equipe = { PADRAO, valida, grupoDe, gruposDoPedido, pessoasDe, registrosDe, iniciosDe, emProducaoDe, retrabalhosDe, pessoasCampos, norm };
})(typeof window !== 'undefined' ? window : globalThis);
