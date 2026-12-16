/* Ajustar foto (copiado do CRM do Grupo RMB, public/conta.js): arrastar para posicionar, zoom e pinça,
   recorte em círculo; devolve um JPEG 400x400 em data URL (ou null se cancelar). */
(() => {
  const T = 400; // tamanho final salvo
  const ZMAX = 4;
  function ajustar(img) {
    return new Promise((fim) => {
      const dlg = document.createElement('dialog'); dlg.className = 'pfdlg fotodlg'; dlg.setAttribute('aria-label', 'Ajustar foto');
      dlg.innerHTML = `<div class="pf-card">
        <button class="pf-x" type="button" data-sair aria-label="Cancelar">×</button>
        <h2>Ajustar foto</h2>
        <p class="sub">Arraste a foto para posicionar e use o zoom para aproximar. O que fica dentro do círculo é o que aparece no menu.</p>
        <div class="foto-palco" tabindex="0" autofocus aria-label="Foto: arraste ou use as setas para mover"><canvas></canvas><div class="foto-mascara" aria-hidden="true"></div></div>
        <label class="foto-zoom"><span aria-hidden="true">−</span><input type="range" min="1" max="${ZMAX}" step="0.01" value="1" aria-label="Zoom"><span aria-hidden="true">+</span></label>
        <div class="pf-acoes"><button class="pri" type="button" data-salvar>Usar esta foto</button><button type="button" data-centro>Centralizar</button><button type="button" data-sair>Cancelar</button></div>
      </div>`;
      document.body.append(dlg);
      const palco = dlg.querySelector('.foto-palco'); const cv = palco.querySelector('canvas'); const g = cv.getContext('2d');
      const zoom = dlg.querySelector('input[type=range]');
      const W = img.width; const H = img.height;
      const st = { z: 1, x: 0, y: 0 }; // x/y: centro da foto em relação ao centro do quadro (fração do lado do quadro)
      let S = 0; // lado do quadro na tela (px)
      const base = () => Math.max(1 / W, 1 / H); // escala que cobre o quadro de lado 1
      function prender() {
        const k = base() * st.z; const mx = Math.max(0, (W * k - 1) / 2); const my = Math.max(0, (H * k - 1) / 2);
        st.x = Math.min(mx, Math.max(-mx, st.x)); st.y = Math.min(my, Math.max(-my, st.y));
      }
      // desenha num canvas de lado L (tela ou arquivo final)
      function pintar(ctx, L) {
        const k = base() * st.z * L;
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, L, L); // PNG transparente não vira preto
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, L / 2 + st.x * L - (W * k) / 2, L / 2 + st.y * L - (H * k) / 2, W * k, H * k);
      }
      function desenhar() {
        S = palco.clientWidth; const dpr = window.devicePixelRatio || 1;
        if (cv.width !== Math.round(S * dpr)) { cv.width = cv.height = Math.round(S * dpr); }
        prender(); pintar(g, cv.width);
      }
      function zoomPara(z) { st.z = Math.min(ZMAX, Math.max(1, z)); zoom.value = st.z; desenhar(); }
      // arrastar (mouse e dedo) e pinça com dois dedos
      const toques = new Map(); let pinca = null;
      palco.addEventListener('pointerdown', (ev) => { palco.setPointerCapture(ev.pointerId); toques.set(ev.pointerId, [ev.clientX, ev.clientY]); palco.classList.add('arrastando'); });
      palco.addEventListener('pointermove', (ev) => {
        const a = toques.get(ev.pointerId); if (!a) return;
        if (toques.size === 2) {
          toques.set(ev.pointerId, [ev.clientX, ev.clientY]);
          const [p, q] = [...toques.values()]; const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
          if (pinca) zoomPara(pinca.z * (d / pinca.d)); else pinca = { d, z: st.z };
          return;
        }
        st.x += (ev.clientX - a[0]) / S; st.y += (ev.clientY - a[1]) / S;
        toques.set(ev.pointerId, [ev.clientX, ev.clientY]); desenhar();
      });
      const soltar = (ev) => { toques.delete(ev.pointerId); if (toques.size < 2) pinca = null; if (!toques.size) palco.classList.remove('arrastando'); };
      palco.addEventListener('pointerup', soltar); palco.addEventListener('pointercancel', soltar);
      palco.addEventListener('wheel', (ev) => { ev.preventDefault(); zoomPara(st.z * (ev.deltaY < 0 ? 1.08 : 1 / 1.08)); }, { passive: false });
      palco.addEventListener('keydown', (ev) => {
        const p = 0.02; const m = { ArrowLeft: [-p, 0], ArrowRight: [p, 0], ArrowUp: [0, -p], ArrowDown: [0, p] }[ev.key];
        if (m) { ev.preventDefault(); st.x += m[0]; st.y += m[1]; desenhar(); }
        if (ev.key === '+' || ev.key === '=') zoomPara(st.z * 1.1);
        if (ev.key === '-') zoomPara(st.z / 1.1);
      });
      zoom.addEventListener('input', () => zoomPara(Number(zoom.value)));
      const fechar = (v) => { dlg.close(); dlg.remove(); window.removeEventListener('resize', desenhar); fim(v); };
      dlg.addEventListener('cancel', (ev) => { ev.preventDefault(); fechar(null); });
      for (const b of dlg.querySelectorAll('[data-sair]')) b.addEventListener('click', () => fechar(null));
      dlg.querySelector('[data-centro]').addEventListener('click', () => { st.x = 0; st.y = 0; zoomPara(1); });
      dlg.querySelector('[data-salvar]').addEventListener('click', () => {
        const out = document.createElement('canvas'); out.width = out.height = T; pintar(out.getContext('2d'), T);
        fechar(out.toDataURL('image/jpeg', 0.88));
      });
      window.addEventListener('resize', desenhar);
      dlg.showModal(); desenhar();
      window.fotoAjusteTeste = { st, desenhar, zoomPara }; // usado nos testes de tela
    });
  }

  window.FotoAjuste = ajustar;
})();
