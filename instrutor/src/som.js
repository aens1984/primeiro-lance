// Sons das peças. Três são sintetizados aqui (a madeira vibrando em alguns modos amortecidos, mais o ruído do toque);
// o quarto é a amostra do aplicativo, work/board-sound.wav.
(function (PL) {
  // modos: [frequência Hz, amplitude, duração s]; ruido: [amplitude, duração s, brilho 0..1]; toques: [atraso s, força]
  const RECEITAS = {
    feltro: { modos: [[215, 1, 0.045], [430, 0.75, 0.03], [760, 0.35, 0.016]], ruido: [0.35, 0.007, 0.12], ataque: 0.0025, toques: [[0, 1], [0.058, 0.16]] },
    seca: { modos: [[390, 0.5, 0.026], [1040, 1, 0.017], [1790, 0.6, 0.01], [2870, 0.3, 0.006]], ruido: [0.5, 0.0025, 0.7], ataque: 0.0004, toques: [[0, 1]] },
    oca: { modos: [[285, 1, 0.075], [530, 0.8, 0.05], [905, 0.5, 0.028], [1480, 0.22, 0.014]], ruido: [0.4, 0.004, 0.35], ataque: 0.0008, toques: [[0, 1], [0.043, 0.3]] },
  };
  PL.SONS = [
    { id: 'feltro', nome: 'Base com feltro', texto: 'Macio e abafado, como peça de torneio pousada com cuidado.' },
    { id: 'seca', nome: 'Madeira seca', texto: 'Toque curto e nítido, de madeira batendo em madeira.' },
    { id: 'oca', nome: 'Tabuleiro oco', texto: 'Mais cheio e com ressonância, como tabuleiro dobrável.' },
    { id: 'original', nome: 'Som original', texto: 'A amostra grave que já estava no aplicativo.' },
    { id: 'mudo', nome: 'Sem som', texto: '' },
  ];
  PL.sintetizar = function (id, taxa) {
    const r = RECEITAS[id], n = Math.round(taxa * 0.32), s = new Float32Array(n);
    let semente = 7;
    const acaso = () => (semente = (semente * 16807) % 2147483647) / 1073741823.5 - 1;
    for (const [atraso, forca] of r.toques) {
      let filtro = 0;
      for (let i = Math.round(atraso * taxa), k = 0; i < n; i++, k++) {
        const t = k / taxa;
        let v = 0;
        for (const [f, a, d] of r.modos) v += a * Math.exp(-t / d) * Math.sin(2 * Math.PI * f * t);
        filtro += r.ruido[2] * (acaso() - filtro);
        v += r.ruido[0] / Math.sqrt(r.ruido[2]) * filtro * Math.exp(-t / r.ruido[1]);
        s[i] += forca * v * (1 - Math.exp(-t / r.ataque));
      }
    }
    // volume parecido entre as opções no que um alto-falante pequeno reproduz (acima de uns 400 Hz)
    let grave = 0, energia = 0, pico = 0;
    const c = 1 - Math.exp(-2 * Math.PI * 400 / taxa);
    for (const v of s) { grave += c * (v - grave); energia += (v - grave) ** 2; pico = Math.max(pico, Math.abs(v)); }
    const g = Math.min(0.9 / pico, 1.35 / Math.sqrt(energia * 1000 / taxa));
    const fim = Math.round(taxa * 0.02);
    for (let i = 0; i < n; i++) s[i] *= g * Math.min(1, (n - i) / fim);
    return s;
  };

  let ctx = null, escolha = 'original';
  const prontos = {};
  try {
    const salvo = localStorage.getItem('pl-instrutor-som');
    if (PL.SONS.some(s => s.id === salvo)) escolha = salvo;
    else if (localStorage.getItem('primeiro-lance-som') === 'false') escolha = 'mudo';
  } catch { /* sem armazenamento */ }
  // O iPhone só libera áudio ao soltar o dedo, por isso não basta ouvir o pointerdown.
  function liberar() {
    if (escolha === 'mudo' && !ctx) return;
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio) return;
    ctx ??= new Audio();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }
  for (const e of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(e, liberar, { capture: true, passive: true });
  async function amostra(id) {
    if (prontos[id]) return prontos[id];
    if (id === 'original') return (prontos[id] = await ctx.decodeAudioData(Uint8Array.from(atob('/*SOM_WAV*/'), c => c.charCodeAt(0)).buffer));
    const s = PL.sintetizar(id, ctx.sampleRate), b = ctx.createBuffer(1, s.length, ctx.sampleRate);
    b.getChannelData(0).set(s);
    return (prontos[id] = b);
  }
  PL.som = {
    get escolha() { return escolha; },
    escolher(id) { escolha = id; try { localStorage.setItem('pl-instrutor-som', id); } catch { /* vale só até fechar */ } liberar(); },
    async tocar() {
      if (escolha === 'mudo' || document.hidden || !ctx) return;
      const pedido = performance.now();
      try {
        const b = await amostra(escolha);
        if (ctx.state !== 'running') await ctx.resume();
        if (performance.now() - pedido > 400) return; // atrasado demais para combinar com o movimento
        const f = ctx.createBufferSource();
        f.buffer = b; f.connect(ctx.destination); f.start();
      } catch { /* som nunca interrompe a partida */ }
    },
  };
})(globalThis.PL ??= {});
