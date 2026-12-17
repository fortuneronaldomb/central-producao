// "Não sou robô": ao marcar a caixa, resolve o desafio do servidor (sha-256) e guarda a prova para o envio.
(function () {
  const zeros = b => { let n = 0; for (const x of b) { if (x === 0) { n += 8; continue; } n += Math.clz32(x) - 24; break; } return n; };
  async function resolver(d) {
    const enc = new TextEncoder();
    for (let n = 0; ; n++) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(d.c + ':' + n))); if (zeros(h) >= d.bits) return String(n); }
  }
  window.Robo = function (caixa) {
    const lab = caixa.closest('label'); let prova = null, rodando = null;
    async function marcar() {
      prova = null; if (!caixa.checked) { lab.classList.remove('ok'); return; }
      lab.classList.add('vendo'); caixa.disabled = true;
      rodando = (async () => { const d = await (await fetch('/api/robo', { cache: 'no-store' })).json(); prova = { c: d.c, n: await resolver(d) }; })();
      try { await rodando; lab.classList.add('ok'); } catch (e) { caixa.checked = false; }
      lab.classList.remove('vendo'); caixa.disabled = false;
    }
    caixa.addEventListener('change', marcar);
    return {
      // a prova vale uma vez: depois de usar, a caixa desmarca
      async pegar() { if (rodando) await rodando.catch(() => {}); const p = prova; prova = null; return p; },
      limpar() { caixa.checked = false; prova = null; lab.classList.remove('ok'); }
    };
  };
})();
