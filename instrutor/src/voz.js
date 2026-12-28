// Voz do instrutor. Usa uma voz neural masculina (voz/leitor.js), executada no próprio aparelho e baixada quando
// a voz é ligada. Onde ela não existe (arquivo aberto sem internet) ou falha, usa a voz do sistema (speechSynthesis).
// Nada do que é lido sai do aparelho.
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

  let ligada = false, tocado = false, ultimo = '', aoMudar = () => {};
  try { ligada = localStorage.getItem('pl-instrutor-voz') === 'sim'; } catch { /* sem armazenamento */ }
  // frase por frase: a primeira sai antes, e falas longas são cortadas por algumas vozes de sistema
  const frases = texto => (texto.match(/[^.!?]+[.!?]*/g) || []).map(f => f.trim()).filter(f => /[\wÀ-ú]/.test(f));

  // ---------- voz neural ----------
  function marca(v) {
    try {
      if (v === undefined) return localStorage.getItem('pl-instrutor-voz-preparo') === 'sim';
      if (v) localStorage.setItem('pl-instrutor-voz-preparo', 'sim'); else localStorage.removeItem('pl-instrutor-voz-preparo');
    } catch { /* sem armazenamento */ }
    return false;
  }
  const PAUSA = 0.22; // segundos entre frases
  const neural = {
    estado: globalThis.Worker && globalThis.WebAssembly && /^https?:$/.test(location.protocol) ? 'parada' : 'falhou', // parada, carregando, pronta, falhou
    progresso: 0, leitor: null, ctx: null, fim: 0, proximo: 0, pedidos: new Map(), tocando: new Set(), prontas: new Map(),
    get falando() { return this.pedidos.size > 0 || this.tocando.size > 0; },
    carregar() {
      if (this.estado !== 'parada') return;
      // Se a página fechou no meio do preparo (pouca memória no celular), não insiste: abre uma vez com a voz do sistema.
      if (marca()) { marca(false); this.estado = 'falhou'; aoMudar(); if (ligada && tocado && ultimo) sistema.falar(ultimo); return; }
      this.estado = 'carregando';
      const falhar = () => { if (this.estado === 'falhou') return; marca(false); this.estado = 'falhou'; this.calar(); this.leitor?.terminate(); aoMudar(); if (ligada && tocado && ultimo) sistema.falar(ultimo); };
      try {
        this.leitor = new Worker('voz/leitor.js', { type: 'module' });
        this.leitor.onerror = falhar;
        this.leitor.onmessage = ({ data }) => {
          if (data.falhou) falhar();
          else if (data.preparando) { this.progresso = 100; marca(true); aoMudar(); }
          else if (data.pronto) { marca(false); this.estado = 'pronta'; aoMudar(); if (ligada && tocado) this.falar(ultimo || 'Voz do instrutor ligada.'); }
          else if (data.progresso !== undefined) { this.progresso = data.progresso; aoMudar(); }
          else this.chegou(data);
        };
        this.leitor.postMessage({ carregar: true });
      } catch { falhar(); }
      aoMudar();
    },
    // No iPhone o áudio só é liberado por um toque.
    liberar() {
      const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Audio || this.estado === 'falhou') return;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* a chave de silêncio continua valendo */ }
      this.ctx ??= new Audio();
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    },
    // As frases são tocadas na ordem pedida, mesmo que uma delas já esteja pronta.
    falar(texto) {
      for (const frase of frases(texto)) {
        const id = ++this.proximo, onda = this.prontas.get(frase);
        this.pedidos.set(id, { frase, onda });
        if (!onda) this.leitor.postMessage({ id, frase });
      }
      this.tocar(); aoMudar();
    },
    chegou({ id, onda, taxa }) {
      const p = this.pedidos.get(id);
      if (!p) return; // calada antes de ficar pronta
      if (!onda || !this.ctx) this.pedidos.delete(id);
      else {
        p.onda = this.ctx.createBuffer(1, onda.length, taxa); p.onda.copyToChannel(onda, 0);
        this.prontas.set(p.frase, p.onda);
        if (this.prontas.size > 30) this.prontas.delete(this.prontas.keys().next().value);
      }
      this.tocar(); aoMudar();
    },
    tocar() {
      for (const [id, { onda }] of this.pedidos) {
        if (!onda || !this.ctx) break;
        const f = this.ctx.createBufferSource(), inicio = Math.max(this.ctx.currentTime + 0.03, this.fim);
        f.buffer = onda; f.connect(this.ctx.destination); f.start(inicio);
        this.fim = inicio + onda.duration + PAUSA;
        this.pedidos.delete(id); this.tocando.add(f);
        f.onended = () => { this.tocando.delete(f); aoMudar(); };
      }
    },
    calar() {
      if (!this.falando) return;
      for (const f of this.tocando) { f.onended = null; f.stop(); }
      this.tocando.clear(); this.pedidos.clear(); this.fim = 0;
      this.leitor?.postMessage({ calar: true });
      aoMudar();
    },
  };

  // ---------- voz do sistema, como reserva ----------
  const sintese = globalThis.speechSynthesis;
  const vozes = () => sintese?.getVoices() || [];
  const idioma = v => v.lang.replace('_', '-').toLowerCase();
  function escolherVoz() {
    const v = vozes(), br = v.filter(x => idioma(x).startsWith('pt-br')), pt = v.filter(x => idioma(x).startsWith('pt'));
    const boa = l => l.find(x => /felipe|daniel|ant[oô]nio|joaquim/i.test(x.name)) || l.find(x => /premium|enhanced|aprimorada|natural/i.test(x.name + x.voiceURI)) || l.find(x => x.default) || l.find(x => /luciana|google/i.test(x.name)) || l[0];
    return boa(br) || boa(pt) || null;
  }
  const sistema = {
    existe: !!sintese && typeof SpeechSynthesisUtterance === 'function',
    vivas: new Set(), // o navegador pode descartar falas sem referência antes de terminá-las
    liberada: false, cancelada: -1000, espera: null, fila: [],
    get falando() { return this.vivas.size > 0; },
    // No iPhone, a primeira fala precisa nascer de um toque; uma fala vazia libera as seguintes.
    liberar() {
      if (this.liberada || !this.existe) return;
      this.liberada = true;
      const u = new SpeechSynthesisUtterance(' '); u.volume = 0; sintese.speak(u);
    },
    falar(texto) {
      if (!this.existe) return;
      // o Safari pode engolir a fala pedida logo depois de um cancel()
      if (this.espera || performance.now() - this.cancelada < 120) { this.fila.push(texto); this.espera ??= setTimeout(() => { this.espera = null; for (const t of this.fila.splice(0)) this.emitir(t); }, 130); }
      else this.emitir(texto);
    },
    emitir(texto) {
      const voz = escolherVoz();
      for (const frase of frases(texto)) {
        const u = new SpeechSynthesisUtterance(frase);
        u.lang = 'pt-BR'; if (voz) u.voice = voz;
        this.vivas.add(u);
        u.onend = u.onerror = () => { this.vivas.delete(u); aoMudar(); };
        sintese.speak(u);
      }
      aoMudar();
    },
    calar() {
      clearTimeout(this.espera); this.espera = null; this.fila = [];
      if (this.vivas.size) { this.vivas.clear(); sintese.cancel(); this.cancelada = performance.now(); aoMudar(); }
    },
  };

  // Enquanto a voz neural carrega, o instrutor espera em vez de começar com a voz do sistema.
  function dizer(texto) {
    if (neural.estado === 'pronta') neural.falar(texto);
    else if (neural.estado === 'falhou') sistema.falar(texto);
    else neural.carregar();
  }
  function liberar() {
    if (!ligada) return;
    tocado = true; neural.liberar(); sistema.liberar();
  }
  if (!globalThis.document) return; // nos testes em Node só o texto falado é usado
  for (const e of ['touchend', 'click', 'keydown']) document.addEventListener(e, liberar, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) PL.voz.calar(); });
  addEventListener('pagehide', () => { neural.calar(); sintese?.cancel(); if (neural.estado === 'carregando') marca(false); });
  vozes();

  PL.voz = {
    disponivel: neural.estado !== 'falhou' || sistema.existe,
    get ligada() { return ligada; },
    get falando() { return neural.falando || sistema.falando; },
    get aviso() {
      if (!ligada) return '';
      if (neural.estado === 'carregando') return neural.progresso === 100 ? 'Preparando a voz do instrutor…' : 'Baixando a voz do instrutor: ' + neural.progresso + '%. São cerca de 60 MB, só na primeira vez.';
      if (neural.estado !== 'falhou') return '';
      const v = vozes();
      return v.length && !escolherVoz() ? 'Este aparelho não tem uma voz em português instalada, por isso a leitura pode sair com sotaque ou não funcionar.'
        : /^https?:$/.test(location.protocol) ? 'A voz natural não abriu neste aparelho, por isso a leitura usa a voz do sistema. Recarregue a página para tentar de novo.' : '';
    },
    set aoMudar(f) { aoMudar = f; },
    iniciar() { if (ligada) neural.carregar(); }, // já estava ligada na visita anterior
    // Junta à fila; quem começa um assunto novo chama calar() antes.
    falar(texto, nova = true) {
      const t = PL.falado(texto);
      ultimo = nova ? t : (ultimo + ' ' + t).trim();
      if (ligada && tocado) dizer(t);
    },
    calar() { neural.calar(); sistema.calar(); },
    repetir() { this.calar(); if (ligada && ultimo) { liberar(); dizer(ultimo); } },
    ligar(v) {
      ligada = v; try { localStorage.setItem('pl-instrutor-voz', v ? 'sim' : 'nao'); } catch { /* vale só até fechar */ }
      if (v) { liberar(); dizer(ultimo || 'Voz do instrutor ligada.'); }
      else { this.calar(); try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch { /* sem efeito */ } }
      aoMudar();
    },
  };
})(globalThis.PL ??= {});
