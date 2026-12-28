// Som das peças: a amostra de madeira do aplicativo, work/board-sound.wav, embutida na montagem.
(function (PL) {
  let ctx = null, amostra = null, ligado = true;
  try {
    ligado = localStorage.getItem('primeiro-lance-som') !== 'false';
    // uma versão anterior guardava a escolha entre vários sons; dela só interessa o "sem som"
    if (localStorage.getItem('pl-instrutor-som') === 'mudo') { ligado = false; localStorage.setItem('primeiro-lance-som', 'false'); }
    localStorage.removeItem('pl-instrutor-som');
  } catch { /* sem armazenamento */ }
  // O iPhone só libera áudio ao soltar o dedo, por isso não basta ouvir o pointerdown.
  function liberar() {
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!ligado || !Audio) return;
    ctx ??= new Audio();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }
  for (const e of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(e, liberar, { capture: true, passive: true });
  PL.som = {
    get ligado() { return ligado; },
    ligar(v) { ligado = v; try { localStorage.setItem('primeiro-lance-som', String(v)); } catch { /* vale só até fechar */ } liberar(); },
    async tocar() {
      if (!ligado || document.hidden || !ctx) return;
      const pedido = performance.now();
      try {
        amostra ??= await ctx.decodeAudioData(Uint8Array.from(atob('/*SOM_WAV*/'), c => c.charCodeAt(0)).buffer);
        if (ctx.state !== 'running') await ctx.resume();
        if (performance.now() - pedido > 400) return; // atrasado demais para combinar com o movimento
        const f = ctx.createBufferSource();
        f.buffer = amostra; f.connect(ctx.destination); f.start();
      } catch { /* som nunca interrompe a partida */ }
    },
  };
})(globalThis.PL ??= {});
