// Voz do instrutor: usa a voz em português do próprio aparelho (speechSynthesis), sem enviar nada para fora.
(function (PL) {
  const LETRA = { a: 'á', b: 'bê', c: 'cê', d: 'dê', e: 'é', f: 'efe', g: 'gê', h: 'agá' };
  const NUMERO = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito'];
  const PECAS = { pt: { R: 'rei', D: 'dama', T: 'torre', B: 'bispo', C: 'cavalo' }, en: { K: 'rei', Q: 'dama', R: 'torre', B: 'bispo', N: 'cavalo' } };
  const casa = s => LETRA[s[0]] + ' ' + NUMERO[s[1]];
  // "Cbxd7+" vira "cavalo de bê captura em dê sete, xeque"
  function lanceFalado(san, notacao = PL.notacao) {
    const fim = san.endsWith('#') ? ', xeque-mate' : san.endsWith('+') ? ', xeque' : '';
    if (san.startsWith('O-O')) return (san.startsWith('O-O-O') ? 'roque grande' : 'roque pequeno') + fim;
    const m = san.match(/^([KQRNDTBC])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([KQRNDTBC]))?[+#]?$/);
    if (!m) return san;
    const [, p, col, lin, x, alvo, promo] = m, nomes = PECAS[notacao];
    const de = col || lin ? ' de ' + [col && LETRA[col], lin && NUMERO[lin]].filter(Boolean).join(' ') : '';
    return (p ? nomes[p] || p : 'peão') + de + (x ? ' captura em ' : de ? ' para ' : ' em ') + casa(alvo) + (promo ? ', promovendo a ' + (nomes[promo] || promo) : '') + fim;
  }
  PL.falado = function (texto) {
    return texto
      .replace(/ na sequência: [^\n]*$/, ' na sequência.') // variantes longas ficam só na tela
      .replace(/\*\*(.+?)\*\*/g, (_, s) => lanceFalado(s))
      .replace(/(^|[\s(])([RDTBC][a-h]?[1-8]?x?[a-h][1-8][+#]?)(?![\wáéíóúê])/g, (_, a, s) => a + lanceFalado(s, 'pt'))
      .replace(/(^|[\s(])([a-h][1-8])(?![\wáéíóúê])/g, (_, a, s) => a + casa(s))
      .replace(/((?:coluna|coluna aberta|coluna semiaberta|peão de|pelo de|avançar|preparar|com|jogar) )([a-h])(?=[\s,.;:)]|$)(?! (?:o|a|os|as|um|uma) )/g, (_, a, l) => ('ae'.includes(l) && !a.startsWith('coluna') ? a + l : a + LETRA[l]))
      .replace(/[“”*]/g, '').replace(/\s+/g, ' ').trim();
  };

  const sintese = globalThis.speechSynthesis;
  let ligada = false, liberada = false, ultimo = '', aoMudar = () => {};
  const vivas = new Set(); // o navegador pode descartar falas sem referência antes de terminá-las
  try { ligada = localStorage.getItem('pl-instrutor-voz') === 'sim'; } catch { /* sem armazenamento */ }
  const vozes = () => sintese?.getVoices() || [];
  const idioma = v => v.lang.replace('_', '-').toLowerCase();
  function escolherVoz() {
    const v = vozes(), br = v.filter(x => idioma(x).startsWith('pt-br')), pt = v.filter(x => idioma(x).startsWith('pt'));
    const boa = l => l.find(x => /premium|enhanced|aprimorada|natural/i.test(x.name + x.voiceURI)) || l.find(x => x.default) || l.find(x => /luciana|google/i.test(x.name)) || l[0];
    return boa(br) || boa(pt) || null;
  }
  let cancelada = -1000, espera = null, fila = [];
  function dizer(texto) {
    // o Safari pode engolir a fala pedida logo depois de um cancel()
    if (espera || performance.now() - cancelada < 120) { fila.push(texto); espera ??= setTimeout(() => { espera = null; for (const t of fila.splice(0)) emitir(t); }, 130); }
    else emitir(texto);
  }
  function emitir(texto) {
    const voz = escolherVoz();
    // frase por frase: falas longas são cortadas por alguns navegadores
    for (const frase of texto.match(/[^.!?]+[.!?]*/g) || []) {
      if (!frase.trim()) continue;
      const u = new SpeechSynthesisUtterance(frase.trim());
      u.lang = 'pt-BR'; if (voz) u.voice = voz;
      vivas.add(u);
      u.onend = u.onerror = () => { vivas.delete(u); aoMudar(); };
      sintese.speak(u);
    }
    aoMudar();
  }
  // No iPhone, a primeira fala precisa nascer de um toque; uma fala vazia libera as seguintes.
  function liberar() {
    if (liberada || !ligada || !sintese) return;
    liberada = true;
    const u = new SpeechSynthesisUtterance(' '); u.volume = 0; sintese.speak(u);
  }
  if (sintese) {
    for (const e of ['touchend', 'click', 'keydown']) document.addEventListener(e, liberar, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) PL.voz.calar(); });
    addEventListener('pagehide', () => sintese.cancel());
    vozes();
  }
  PL.voz = {
    disponivel: !!sintese && typeof SpeechSynthesisUtterance === 'function',
    get ligada() { return ligada; },
    get falando() { return vivas.size > 0; },
    get semPortugues() { const v = vozes(); return v.length > 0 && !escolherVoz(); },
    set aoMudar(f) { aoMudar = f; },
    // Junta à fila; quem começa um assunto novo chama calar() antes.
    falar(texto, nova = true) {
      const t = PL.falado(texto);
      ultimo = nova ? t : (ultimo + ' ' + t).trim();
      if (ligada && liberada) dizer(t);
    },
    calar() {
      clearTimeout(espera); espera = null; fila = [];
      if (vivas.size) { vivas.clear(); sintese.cancel(); cancelada = performance.now(); aoMudar(); }
    },
    repetir() { this.calar(); if (ligada && ultimo) { liberar(); dizer(ultimo); } },
    ligar(v) {
      ligada = v; try { localStorage.setItem('pl-instrutor-voz', v ? 'sim' : 'nao'); } catch { /* vale só até fechar */ }
      if (v) { liberada = true; dizer(ultimo || 'Voz do instrutor ligada.'); } else this.calar();
      aoMudar();
    },
  };
})(globalThis.PL ??= {});
