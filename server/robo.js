'use strict';
// "Não sou robô" próprio (Ronaldo, 17/12), sem serviço de fora: o servidor dá um desafio assinado e o navegador,
// quando a pessoa marca a caixa, acha um número que faz o SHA-256 começar com BITS zeros (menos de 1 s num
// celular). Cada desafio vale 10 min e uma vez só. Robôs simples não rodam o JavaScript; os que rodam pagam CPU
// a cada tentativa, somado ao limite de tentativas por IP. Campo escondido "site" (isca): se vier preenchido, é robô.
const crypto = require('crypto');
function createRobo(secret, opts = {}) {
  const BITS = opts.bits || 14, VALE = 10 * 60e3, usados = new Map();
  const sig = s => crypto.createHmac('sha256', secret + ':robo').update(s).digest('base64url');
  function desafio() { const c = crypto.randomBytes(12).toString('base64url') + '.' + (Date.now() + VALE); return { c: c + '.' + sig(c), bits: BITS }; }
  function zeros(buf) { let n = 0; for (const b of buf) { if (b === 0) { n += 8; continue; } n += Math.clz32(b) - 24; break; } return n; }
  function confere(r) {
    if (!r || typeof r !== 'object' || r.site) return false;
    const c = String(r.c || ''), n = String(r.n || ''); if (c.length > 120 || !/^\d{1,9}$/.test(n)) return false;
    const i = c.lastIndexOf('.'); const corpo = c.slice(0, i), s = c.slice(i + 1);
    const ok = Buffer.from(sig(corpo)), got = Buffer.from(s); if (ok.length !== got.length || !crypto.timingSafeEqual(ok, got)) return false;
    const exp = +corpo.split('.')[1]; if (!(exp > Date.now()) || usados.has(c)) return false;
    if (zeros(crypto.createHash('sha256').update(c + ':' + n).digest()) < BITS) return false;
    usados.set(c, exp); if (usados.size > 5000) for (const [k, v] of usados) if (v < Date.now()) usados.delete(k);
    return true;
  }
  // para os testes: resolve um desafio como o navegador faz
  function resolve(c, bits = BITS) { for (let n = 0; ; n++) if (zeros(crypto.createHash('sha256').update(c + ':' + n).digest()) >= bits) return String(n); }
  return { desafio, confere, resolve, BITS };
}
module.exports = { createRobo };
