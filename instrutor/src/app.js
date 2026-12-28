// Interface: partida, painel do instrutor, revisão e progresso.
(function (PL) {
  const T = PL.tatica, $ = id => document.getElementById(id), espera = ms => new Promise(r => setTimeout(r, ms));
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const rico = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const FEN0 = new PL.Chess().fen();
  const POSICOES = [
    ['inicial', 'Posição inicial', ''],
    ['fdama', 'Final: rei e dama contra rei', '4k3/8/8/8/8/8/8/3QK3 w - - 0 1'],
    ['ftorre', 'Final: rei e torre contra rei', '4k3/8/8/8/8/8/8/R3K3 w - - 0 1'],
    ['fpeao', 'Final: rei e peão contra rei', '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1'],
    ['flucena', 'Final de torres: posição de Lucena', '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1'],
    ['erro', 'Um dos meus erros', ''],
    ['fen', 'Outra posição (FEN)', ''],
  ];

  // ---------- dados guardados no navegador ----------
  const guarda = {
    ler(k, p) { try { return JSON.parse(localStorage.getItem('pl-instrutor-' + k)) ?? p; } catch { return p; } },
    por(k, v) { try { localStorage.setItem('pl-instrutor-' + k, JSON.stringify(v)); } catch { /* sem armazenamento: segue só na memória */ } },
  };
  let prefs = { modo: 'guiado', robo: 'nico', cor: 'w', notacao: 'pt', ...guarda.ler('prefs', {}) };
  let erros = guarda.ler('erros', []), progresso = guarda.ler('progresso', []);
  const salvarPrefs = () => guarda.por('prefs', prefs);

  // ---------- estado da partida ----------
  let P = null;          // { robo, aluno, inicial, lances[], notas{}, evals{}, fim, treino }
  let vez = 0;           // invalida tarefas antigas ao voltar lance ou recomeçar
  let turno = null, turnoP = null; // análise da posição em que o aluno joga
  let ver = null;        // lance que está sendo revisto (índice) ou null
  let linha = null;      // linha do motor mostrada no tabuleiro
  let sel = null, girado = false, dica = 0, ameacaVista = false, ocupado = false, motor, motorFalhou = false, ultimoDesenho = '';
  const robo = () => PL.ROBOS.find(r => r.id === P.robo) || PL.ROBOS[0];
  function jogoAte(n = P.lances.length) {
    const g = new PL.Chess(P.inicial);
    for (const u of P.lances.slice(0, n)) g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    return g;
  }
  let jogo, historia; // cópias da posição atual, refeitas por atualizar()
  function atualizar() { jogo = jogoAte(); historia = jogo.history({ verbose: true }); }
  const salvar = () => guarda.por('partida', P);
  const minhaVez = () => !P.fim && jogo.turn() === P.aluno;
  const brancas = (valor, quem) => (quem === 'w' ? valor : -valor);

  // ---------- motor ----------
  function criarMotor() {
    const { js, wasm } = PL.ativos;
    const antes = 'const __b=Uint8Array.from(atob("' + wasm + '"),c=>c.charCodeAt(0));self.fetch=async()=>new Response(__b,{headers:{"content-type":"application/wasm"}});\n';
    const w = new Worker(URL.createObjectURL(new Blob([antes, js], { type: 'text/javascript' })));
    const m = new PL.Motor({ enviar: t => w.postMessage(t), aoReceber: f => (w.onmessage = e => f(e.data)) });
    w.onerror = e => { m.falhar(new Error(e.message || 'motor indisponível')); };
    return m;
  }
  function falhou(e) {
    if (motorFalhou) return;
    console.error(e); motorFalhou = true; ocupado = false; desenhar();
  }

  // ---------- andamento ----------
  function comecar(op) {
    vez++; motor?.parar(); PL.voz.calar();
    P = { id: Date.now(), robo: op.robo, aluno: op.aluno, inicial: op.inicial || FEN0, lances: [], notas: {}, evals: {}, fim: null, treino: op.treino || null };
    girado = P.aluno === 'b'; limparVista(); atualizar(); salvar(); seguir();
  }
  function limparVista() { ver = null; linha = null; sel = null; dica = 0; ameacaVista = false; }
  function seguir() {
    turno = null; ocupado = false; desenhar();
    if (P.fim) return;
    if (minhaVez()) turnoP = analisarTurno(vez).catch(falhou);
    else responder(vez).catch(falhou);
  }
  async function analisarTurno(v) {
    const n = P.lances.length, fen = jogo.fen(), ant = historia[n - 1] || null, aluno = P.aluno, partida = P;
    const antes = await motor.analisar(fen, { multipv: 4, ms: 800 });
    if (v !== vez) return null;
    const topo = antes.linhas[0], lida = await PL.lerAmeaca(motor, fen, topo.valor);
    if (v !== vez) return null;
    const j = PL.jogar(fen, topo.uci), ameaca = lida?.real ? lida : null;
    const depois = j.g.isGameOver() ? null : await PL.lerAmeaca(motor, j.fen, -topo.valor, 200);
    if (v !== vez) return null;
    const t = { n, fen, antes, lida, ameaca, melhor: melhorDe(fen, antes, { aluno, anterior: ant, ameaca, depois }), roteiro: PL.roteiro(fen, aluno, lida) };
    partida.evals[n] = brancas(topo.valor, aluno);
    if (ant) partida.notas[n] = notaDoRobo(ant, n, t, partida);
    if (n === P.lances.length) { turno = t; salvar(); desenhar(); if (!linha && ver === null) PL.voz.falar(falaRobo(partida.notas[n], true) + ' ' + falaVez(t), partida.notas[n - 1]?.quem !== 'aluno'); }
    return t;
  }
  function melhorDe(fen, an, ctx) {
    const l = an.linhas[0], j = PL.jogar(fen, l.uci);
    return { uci: l.uci, san: j.m.san, fen, pv: l.pv, mate: l.mate, valor: l.valor, razoes: PL.razoes({ fen, uci: l.uci, pv: l.pv, valor: l.valor, mate: l.mate, ...ctx }) };
  }
  function notaDoRobo(m, n, t, p) {
    const cor = m.color, ab = PL.abertura(m.after), topo = t?.antes.linhas[0], previsto = p.evals[n - 1];
    const razoes = PL.razoes({ fen: m.before, uci: m.lan, pv: [m.lan, ...(topo?.pv || [])], valor: topo ? -topo.valor : 0, mate: topo?.mate < 0 ? -topo.mate + (m.san.includes('#') ? 0 : 1) : 0, aluno: p.aluno, anterior: historia[n - 2], semAbertura: true });
    const queda = topo && previsto !== undefined ? PL.chance(brancas(previsto, cor)) - PL.chance(-topo.valor) : 0;
    return { quem: 'robo', san: m.san, razoes, estrategia: PL.estrategia(m.after, cor, { aluno: p.aluno }, ab), plano: PL.planoDoAdversario(t?.lida, p.aluno), ameaca: t?.ameaca ? { san: t.ameaca.san, efeito: t.ameaca.efeito, de: t.ameaca.de, para: t.ameaca.para } : null, queda };
  }

  async function jogarAluno(uci) {
    if (!minhaVez() || ocupado) return;
    const v = vez, fen = jogo.fen(), feito = PL.jogar(fen, uci);
    if (!feito) return;
    const pendente = turnoP, n = P.lances.length + 1, assistido = prefs.modo === 'guiado' || dica >= 3;
    const anterior = historia[n - 2];
    ocupado = true; limparVista(); PL.voz.calar();
    P.lances.push(uci); atualizar(); desenhar();
    if (motorFalhou) return;
    const t = await pendente;
    if (v !== vez || !t) return;
    const acabou = feito.g.isGameOver() || jogo.isGameOver();
    const depois = acabou ? null : await motor.analisar(feito.fen, { multipv: 2, ms: 500 });
    if (v !== vez) return;
    const fimValor = feito.g.isCheckmate() ? 20000 : acabou ? 0 : undefined;
    const perda = PL.perdaDoLance(t.antes, uci, depois, fimValor), igual = t.melhor.uci === uci;
    const valorDepois = fimValor ?? -depois.linhas[0].valor;
    const r = depois?.linhas[0];
    const nota = { quem: 'aluno', san: feito.m.san, uci, perda, assistido, ...PL.classificar(perda, igual), melhor: t.melhor,
      razoes: igual ? t.melhor.razoes : PL.razoes({ fen, uci, pv: [uci, ...(r?.pv || [])], valor: valorDepois, mate: r?.mate < 0 ? 1 - r.mate : 0, aluno: P.aluno, anterior, ameaca: perda < 5 ? t.ameaca : null }) };
    if (perda >= 5) nota.pior = PL.porQuePior({ fen, uci, antes: t.antes, depois, aluno: P.aluno, ameaca: t.ameaca });
    P.notas[n] = nota; P.evals[n] = brancas(valorDepois, P.aluno);
    if (perda >= 10) lembrarErro({ fen, aluno: P.aluno, jogado: feito.m.san, tema: nota.pior.tema });
    if (P.treino && n === 1 && perda < 5) { nota.resolvido = true; erros = erros.filter(e => e.fen !== P.treino); guarda.por('erros', erros); }
    salvar(); desenhar();
    PL.voz.falar(falaAluno(nota));
    if (conferirFim()) return;
    await responder(v);
  }
  async function responder(v) {
    ocupado = true; desenhar();
    const fen = jogo.fen(), [u] = await Promise.all([PL.lanceDoRobo(motor, robo(), fen), espera(450)]);
    if (v !== vez) return;
    P.lances.push(u); atualizar(); salvar();
    if (jogo.isGameOver()) { const n = P.lances.length; P.notas[n] = notaDoRobo(historia[n - 1], n, null, P); }
    if (conferirFim()) return;
    seguir();
  }
  function conferirFim(motivo) {
    if (!motivo && !jogo.isGameOver()) return false;
    let r;
    if (motivo) r = { res: '*', texto: 'Partida encerrada para revisão' };
    else if (jogo.isCheckmate()) { const ganhou = jogo.turn() !== P.aluno; r = { res: jogo.turn() === 'w' ? '0-1' : '1-0', ganhou, texto: ganhou ? 'Você deu xeque-mate' : robo().nome + ' deu xeque-mate' }; }
    else r = { res: '1/2-1/2', texto: 'Empate por ' + (jogo.isStalemate() ? 'afogamento' : jogo.isInsufficientMaterial() ? 'material insuficiente' : jogo.isThreefoldRepetition() ? 'repetição de posições' : 'regra dos 50 lances') };
    P.fim = r; ocupado = false; turno = null;
    const s = resumo();
    if (s.total >= 5) { progresso = progresso.filter(p => p.id !== P.id); progresso.push({ id: P.id, data: Date.now(), robo: P.robo, res: r.res === '*' ? 'encerrada' : r.res === '1/2-1/2' ? 'empate' : r.ganhou ? 'vitória' : 'derrota', precisao: s.precisao, sozinho: s.sozinho, total: s.total, temas: s.temas }); progresso = progresso.slice(-60); guarda.por('progresso', progresso); }
    salvar(); desenhar();
    PL.voz.falar(falaFim(s), false);
    return true;
  }
  function lembrarErro(e) {
    erros = [...erros.filter(x => x.fen !== e.fen), { ...e, data: Date.now() }].slice(-40);
    guarda.por('erros', erros);
  }
  function voltarPara(n) { // n = lances que ficam no tabuleiro
    vez++; motor.parar(); PL.voz.calar();
    P.lances = P.lances.slice(0, n);
    for (const o of [P.notas, P.evals]) for (const k of Object.keys(o)) if (k > n) delete o[k];
    P.fim = null; limparVista(); atualizar(); salvar(); seguir();
  }
  function voltarLance() {
    let n = P.lances.length - 1;
    while (n > 0 && historia[n]?.color !== P.aluno) n--;
    if (n >= 0 && historia[n]?.color === P.aluno) voltarPara(n);
  }
  function resumo() {
    const meus = Object.entries(P.notas).filter(([, x]) => x.quem === 'aluno').map(([n, x]) => ({ n: Number(n), ...x }));
    const temas = {}, cont = {};
    for (const x of meus) { cont[x.nome] = (cont[x.nome] || 0) + 1; if (x.pior) temas[x.pior.tema] = (temas[x.pior.tema] || 0) + 1; }
    const media = meus.length ? meus.reduce((a, x) => a + Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * x.perda) - 3.1669)), 0) / meus.length : 0;
    return { total: meus.length, precisao: Math.round(media), sozinho: meus.filter(x => !x.assistido).length, temas, cont, criticos: meus.filter(x => x.perda >= 8).sort((a, b) => b.perda - a.perda).slice(0, 5).sort((a, b) => a.n - b.n) };
  }

  // ---------- desenho do tabuleiro ----------
  function posicaoVista() {
    if (linha) return { fen: linha.fens[linha.i], ult: linha.i ? linha.lances[linha.i - 1] : null };
    const n = ver ?? P.lances.length;
    return { fen: n === P.lances.length ? jogo.fen() : n ? historia[n - 1].after : P.inicial, ult: n ? historia[n - 1] : null };
  }
  const interativo = () => minhaVez() && !ocupado && ver === null && !linha;
  function desenharTabuleiro() {
    const { fen, ult } = posicaoVista(), { b } = T.ler(fen), g = T.abrir(fen), xeque = g.inCheck() ? T.casa(T.rei(b, g.turn())) : null;
    const destinos = sel && interativo() ? new Set(g.moves({ square: sel, verbose: true }).map(m => m.to)) : new Set();
    const foco = document.activeElement?.dataset?.casa;
    let h = '';
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const i = girado ? 7 - x + 8 * y : x + 8 * (7 - y), s = T.casa(i), p = b[i];
      const cls = ['sq', (T.col(i) + T.lin(i)) % 2 ? '' : 'esc', ult && (s === ult.from || s === ult.to) ? 'ult' : '', s === sel ? 'sel' : '', s === xeque ? 'xeque' : '', destinos.has(s) ? 'pode' + (p ? ' cheia' : '') : '', interativo() && dica === 2 && turno?.melhor.uci.startsWith(s) ? 'dica' : ''].filter(Boolean).join(' ');
      h += '<button class="' + cls + '" data-casa="' + s + '" tabindex="' + (s === (foco || 'e2') ? 0 : -1) + '" aria-label="' + s + (p ? ', ' + PL.nomePeca(p.t) + (p.c === 'w' ? ' branco' : ' preto') : '') + '">' + (p ? PL.desenhos[p.c + p.t] : '') + (y === 7 ? '<small class="f">' + s[0] + '</small>' : '') + (x === 0 ? '<small class="r">' + s[1] + '</small>' : '') + '</button>';
    }
    $('tab').innerHTML = h;
    if (foco) $('tab').querySelector('[data-casa="' + foco + '"]')?.focus({ preventScroll: true });
    const id = fen + (ult?.lan || '');
    if (ult && id !== ultimoDesenho && !arrastou && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
      const de = $('tab').querySelector('[data-casa="' + ult.from + '"]'), pr = $('tab').querySelector('[data-casa="' + ult.to + '"]'), svg = pr.querySelector('svg');
      if (svg?.animate) { pr.style.zIndex = 2; const A = de.getBoundingClientRect(), B = pr.getBoundingClientRect(); svg.animate([{ transform: `translate(${A.left - B.left}px,${A.top - B.top}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' }); }
    }
    if (ult && ultimoDesenho && id !== ultimoDesenho) PL.som.tocar();
    ultimoDesenho = id; arrastou = false;
    desenharSetas();
    const v = linha ? null : P.evals[ver ?? P.lances.length] ?? P.evals[(ver ?? P.lances.length) - 1];
    if (v !== null) { const c = PL.chance(v ?? 0); $('barra').firstElementChild.style.height = c + '%'; $('barra').setAttribute('aria-label', 'Chance das brancas: ' + Math.round(c) + '%'); }
    $('barra').classList.toggle('virada', girado);
  }
  function seta(de, para, cor) {
    const xy = s => { const i = T.idx(s), x = T.col(i), y = 7 - T.lin(i); return girado ? [7.5 - x, 7.5 - y] : [x + 0.5, y + 0.5]; };
    const [a, b] = xy(de), [c, d] = xy(para), k = Math.hypot(c - a, d - b), u = (c - a) / k, w = (d - b) / k, px = c - u * 0.42, py = d - w * 0.42;
    return `<g opacity=".82" fill="${cor}" stroke="${cor}"><line x1="${a + u * 0.25}" y1="${b + w * 0.25}" x2="${px}" y2="${py}" stroke-width=".16"/><path stroke="none" d="M${c - u * 0.08} ${d - w * 0.08}L${px - w * 0.24} ${py + u * 0.24}L${px + w * 0.24} ${py - u * 0.24}z"/></g>`;
  }
  function desenharSetas() {
    let h = '';
    if (!linha && ver === null && interativo() && turno) {
      const guiado = prefs.modo === 'guiado', a = turno.ameaca;
      if (a && (guiado || ameacaVista)) h += seta(a.de, a.para, '#d8432f');
      if (guiado || dica >= 3) h += seta(turno.melhor.uci.slice(0, 2), turno.melhor.uci.slice(2, 4), '#3f7d12');
    } else if (!linha && ver !== null) {
      const n = P.notas[ver];
      if (n?.quem === 'aluno' && n.perda >= 2) { const { from, to } = historia[ver - 1]; h += seta(from, to, '#d8432f') + seta(n.melhor.uci.slice(0, 2), n.melhor.uci.slice(2, 4), '#3f7d12'); }
    }
    $('setas').innerHTML = h;
  }
  function desenharJogadores() {
    const { b } = T.ler(posicaoVista().fen), falta = cor => { const cheio = { q: 1, r: 2, b: 2, n: 2, p: 8 }; for (const p of b) if (p?.c === cor && p.t !== 'k') cheio[p.t]--; return Object.values(cheio).some(x => x > 0); };
    const saldo = T.material(b) / 100, r = robo(), ele = T.outra(P.aluno);
    const vant = cor => { const s = Math.round(saldo * (cor === 'w' ? 1 : -1)); return s > 0 && falta(T.outra(cor)) ? '+' + s + ' em material' : ''; };
    const linhaDe = cor => cor === P.aluno ? PL.desenhos[cor + 'k'] + '<b>Você</b><span class="cap">' + vant(cor) + '</span>' : PL.desenhos[ele + r.peca] + '<b>' + r.nome + '</b> <em>' + r.nivel + (ocupado && !P.fim && jogo.turn() === ele ? ', pensando' : '') + '</em><span class="cap">' + vant(cor) + '</span>';
    $('jogBaixo').innerHTML = linhaDe(girado ? 'b' : 'w'); $('jogCima').innerHTML = linhaDe(girado ? 'w' : 'b');
  }
  function desenharLances() {
    const el = $('lances'), atual = ver ?? P.lances.length;
    el.innerHTML = historia.length ? historia.map((m, i) => (m.color === 'w' || !i ? '<span>' + m.before.split(' ')[5] + (m.color === 'w' ? '.' : '...') + '</span>' : '') + '<button data-n="' + (i + 1) + '"' + (i + 1 === atual ? ' aria-current="step"' : '') + '>' + esc(PL.san(m.san)) + (P.notas[i + 1]?.quem === 'aluno' ? '<i class="pt ' + P.notas[i + 1].nivel + '" title="' + P.notas[i + 1].nome + '"></i>' : '') + '</button>').join('') : 'Os lances aparecem aqui.';
    const c = el.querySelector('[aria-current]');
    if (c) el.scrollLeft = c.offsetLeft - el.offsetLeft - el.clientWidth / 2;
    const max = linha ? linha.fens.length - 1 : P.lances.length, i = linha ? linha.i : atual;
    $('nvIni').disabled = $('nvAnt').disabled = i <= 0; $('nvProx').disabled = $('nvFim').disabled = i >= max;
    $('btVoltar').disabled = !historia.some(m => m.color === P.aluno);
    $('btEncerrar').disabled = !!P.fim || !P.lances.length;
  }

  // ---------- painel do instrutor ----------
  const itens = r => (r.length ? '<ul>' + r.map(x => '<li>' + rico(x.texto) + '</li>').join('') + '</ul>' : '');
  const botao = (acao, texto, forte) => '<button data-acao="' + acao + '"' + (forte ? ' class="forte"' : '') + '>' + texto + '</button>';
  const cabeca = (san, resto) => '<h3><span class="san">' + esc(PL.san(san)) + '</span> ' + resto + '</h3>';
  function cartaAluno(n, x, completo) {
    let h = '<div class="carta' + (x.perda >= 10 ? ' aviso' : '') + '"><p class="sub" style="margin:0">Seu lance</p>' + cabeca(x.san, '<span class="selo ' + x.nivel + '">' + x.nome + '</span>');
    if (x.resolvido) h += '<p><b>Erro corrigido.</b> Esta posição saiu da sua lista de treino.</p>';
    if (x.pior) {
      h += '<p>' + rico(x.pior.texto) + '</p>';
      h += '<p>Melhor era <b>' + esc(PL.san(x.melhor.san)) + '</b>:</p>' + itens(x.melhor.razoes);
      h += '<div class="acoes">' + botao('refazer:' + n, 'Refazer este lance', x.perda >= 10) + botao('linhaNota:' + n, 'Ver a linha correta') + '</div>';
    } else {
      h += itens(completo ? x.razoes : x.razoes.slice(0, 1));
      if (x.nome !== 'Melhor lance') h += '<p class="sub">O motor preferia <b>' + esc(PL.san(x.melhor.san)) + '</b>' + (x.melhor.razoes[0] ? ': ' + rico(x.melhor.razoes[0].texto[0].toLowerCase() + x.melhor.razoes[0].texto.slice(1)) : '.') + '</p>';
    }
    return h + '</div>';
  }
  function cartaRobo(x, viva) {
    const escondido = viva && prefs.modo === 'pense' && !ameacaVista;
    let h = '<div class="carta"><p class="sub" style="margin:0">Lance de ' + robo().nome + '</p>' + cabeca(x.san, '') + itens(x.razoes.slice(0, 2));
    const est = [...x.estrategia, ...(x.plano && !escondido ? [x.plano] : [])];
    if (est.length) h += '<p><b>Estratégia:</b> ' + rico(est.join(' ')) + '</p>';
    if (x.ameaca && !escondido) h += '<p class="ameaca"><b>Ameaça:</b> ' + rico('**' + PL.san(x.ameaca.san) + '**, que ' + x.ameaca.efeito) + '.</p>';
    if (x.queda >= 10) h += '<p><b>Foi um erro.</b> ' + (viva ? 'Existe uma chance para você nesta posição.' : 'Ele abriu uma chance para você.').replace('Ele', robo().nome) + '</p>';
    return h + '</div>';
  }
  function candidatos(t) {
    const topo = t.antes.linhas[0], l = t.antes.linhas, dif = l[1] ? PL.chance(topo.valor) - PL.chance(l[1].valor) : 100;
    const frase = l.length < 2 ? '' : dif >= 12 ? 'Só este lance resolve: a segunda opção é bem pior.' : dif < 2.5 ? 'Há mais de um bom caminho aqui; escolha o plano que você entende.' : 'As alternativas são jogáveis, mas um pouco piores.';
    return (frase ? '<p class="sub">' + frase + '</p>' : '') + '<details><summary>Comparar candidatos</summary><div class="cand">' + l.map(x => { const c = PL.chance(x.valor); return '<b>' + esc(PL.san(PL.jogar(t.fen, x.uci).m.san)) + '</b><div><i style="width:' + c + '%"></i></div><span>' + (x.mate ? 'mate ' + Math.abs(x.mate) : (x.valor >= 0 ? '+' : '−') + (Math.abs(x.valor) / 100).toFixed(1).replace('.', ',')) + '</span>'; }).join('') + '</div><p class="sub" style="margin-top:8px">A barra é a sua chance; o número é a vantagem em peões.</p></details>';
  }
  function cartaVez(t) {
    const m = t.melhor, topo = t.antes.linhas[0], perg = PL.PERGUNTAS[m.razoes[0]?.tipo] || PL.PERGUNTAS.plano;
    const lugar = PL.placar(topo.valor, topo.mate, P.aluno, P.aluno);
    const rot = abertas => t.roteiro.map((x, i) => '<details' + (i === 0 && ameacaVista && !abertas ? ' open' : '') + ' data-rot="' + i + '"><summary>' + (i + 1) + '. ' + x.q + '</summary><p>' + rico(x.a) + '</p></details>').join('');
    if (prefs.modo === 'guiado' || dica >= 3) {
      return '<div class="carta vez"><p class="sub" style="margin:0">Sua vez. ' + lugar + '. O melhor lance é</p>' + cabeca(m.san, '') + itens(m.razoes) +
        '<p class="pergunta">Para achar sozinho, pergunte: “' + perg + '”</p><div class="acoes">' + botao('linhaMelhor', 'Ver a continuação') + '</div>' + candidatos(t) +
        '<details data-rot="t"><summary>Roteiro completo desta posição</summary>' + rot(true) + '</details></div>';
    }
    let h = '<div class="carta vez"><h3>Pense antes de jogar</h3><p class="sub">' + lugar + '. Responda a cada pergunta e só depois confira.</p>' + rot(false);
    if (dica >= 1) h += '<p class="pergunta">A pergunta que decide aqui: “' + perg + '”</p>';
    if (dica >= 2) h += '<p>Olhe para a peça destacada em ' + m.uci.slice(0, 2) + '.</p>';
    return h + '<div class="acoes">' + botao('dica', ['Dica: qual pergunta decide?', 'Dica: qual peça?', 'Mostrar o melhor lance'][dica]) + (dica < 2 ? botao('revelar', 'Mostrar o melhor lance') : '') + '</div></div>';
  }
  function cartaFim() {
    const s = resumo(), tema = Object.entries(s.temas).sort((a, b) => b[1] - a[1])[0];
    let h = '<div class="carta vez"><h3>' + P.fim.texto + '</h3><div class="num"><div><b>' + s.precisao + '%</b>precisão</div><div><b>' + ((s.cont['Melhor lance'] || 0) + (s.cont.Excelente || 0)) + ' de ' + s.total + '</b>lances ótimos</div><div><b>' + ((s.cont.Erro || 0) + (s.cont['Erro grave'] || 0)) + '</b>' + ((s.cont.Erro || 0) + (s.cont['Erro grave'] || 0) === 1 ? 'erro' : 'erros') + '</div></div>';
    if (s.total - s.sozinho > 0) h += '<p class="sub">' + (s.total - s.sozinho) + ' lances foram feitos com o melhor lance à vista.</p>';
    if (tema) h += '<p><b>O que treinar: ' + PL.TEMAS[tema[0]].nome.toLowerCase() + '</b> (' + tema[1] + (tema[1] === 1 ? ' vez' : ' vezes') + '). ' + PL.TEMAS[tema[0]].dica + '</p>';
    else if (s.total) h += '<p>Nenhum deslize relevante. Tente um adversário mais forte ou o modo “Pensar primeiro”.</p>';
    if (s.criticos.length) h += '<p><b>Momentos decisivos</b></p><div class="chips">' + s.criticos.map(c => '<button data-n="' + c.n + '">' + historia[c.n - 1].before.split(' ')[5] + (P.aluno === 'w' ? '. ' : '... ') + esc(PL.san(c.san)) + '<i class="pt ' + c.nivel + '"></i></button>').join('') + '</div>';
    return h + '<div class="acoes">' + botao('nova', 'Nova partida', true) + botao('pgn', 'Copiar PGN') + (erros.length ? botao('treinar', 'Treinar meus erros (' + erros.length + ')') : '') + '</div></div>';
  }
  // ---------- o mesmo conteúdo, resumido para ser ouvido ----------
  const bold = san => '**' + PL.san(san) + '**';
  function falaAluno(x) {
    let t = 'Você jogou ' + bold(x.san) + '. ' + x.nome + '. ';
    if (x.pior) t += x.pior.texto + ' Melhor era ' + bold(x.melhor.san) + '. ' + PL.falado(x.melhor.razoes[0]?.texto || '');
    return t;
  }
  function falaRobo(x, viva) {
    if (!x) return '';
    const escondido = viva && prefs.modo === 'pense' && !ameacaVista;
    return [robo().nome + ' jogou ' + bold(x.san) + '.', PL.falado(x.razoes[0]?.texto || ''), x.estrategia[0] || (escondido ? '' : x.plano) || '',
      x.ameaca && !escondido ? 'Atenção à ameaça: ' + bold(x.ameaca.san) + ', que ' + x.ameaca.efeito + '.' : '', x.queda >= 10 ? 'Foi um erro, e abriu uma chance para você.' : ''].filter(Boolean).join(' ');
  }
  function falaVez(t) {
    const m = t.melhor;
    if (prefs.modo === 'guiado' || dica >= 3) return 'Sua vez. O melhor lance é ' + bold(m.san) + '. ' + m.razoes.slice(0, 2).map(r => PL.falado(r.texto)).join(' ');
    if (dica === 2) return 'Olhe para a peça de ' + m.uci.slice(0, 2) + '.';
    if (dica === 1) return 'A pergunta que decide aqui: ' + (PL.PERGUNTAS[m.razoes[0]?.tipo] || PL.PERGUNTAS.plano);
    return 'Sua vez. Pense antes de jogar: o que o adversário ameaça?';
  }
  function falaFim(s) {
    const tema = Object.entries(s.temas).sort((a, b) => b[1] - a[1])[0];
    return P.fim.texto + '. ' + (s.total ? 'Sua precisão foi de ' + s.precisao + ' por cento. ' : '') + (tema ? 'O que treinar: ' + PL.TEMAS[tema[0]].nome.toLowerCase() + '. ' + PL.TEMAS[tema[0]].dica : '');
  }
  function falarVista() { // lance que está sendo revisto
    PL.voz.calar();
    const x = ver !== null && P.notas[ver];
    if (x) PL.voz.falar(x.quem === 'aluno' ? falaAluno(x) : falaRobo(x, false));
  }
  function falarDica() { PL.voz.calar(); PL.voz.falar(falaVez(turno)); }
  function desenharVoz() {
    $('voz').hidden = !PL.voz.disponivel;
    $('btVoz').textContent = PL.voz.ligada ? 'Voz ligada' : 'Voz desligada'; $('btVoz').setAttribute('aria-pressed', PL.voz.ligada);
    $('btRepetir').hidden = !PL.voz.ligada; $('btRepetir').textContent = PL.voz.falando ? 'Parar' : 'Repetir';
    $('avisoVoz').textContent = PL.voz.aviso; $('avisoVoz').hidden = !PL.voz.aviso;
  }
  PL.voz.aoMudar = desenharVoz;
  $('btVoz').onclick = () => PL.voz.ligar(!PL.voz.ligada);
  $('btRepetir').onclick = () => (PL.voz.falando ? PL.voz.calar() : PL.voz.repetir());

  function desenharPainel() {
    let h = '';
    const n = P.lances.length;
    if (motorFalhou) h = '<div class="carta aviso"><h3>A análise parou</h3><p>O Stockfish não respondeu, e sem ele o instrutor não consegue comentar. Recarregue a página: a partida está salva. Se continuar, use um navegador atualizado.</p></div>';
    else if (linha) h = '<div class="carta vez"><h3>' + esc(linha.titulo) + '</h3><p>' + esc(linha.texto) + '</p><p class="sub">Use as setas embaixo do tabuleiro. Lance ' + linha.i + ' de ' + (linha.fens.length - 1) + '.</p><div class="acoes">' + botao('fecharLinha', 'Voltar à partida', true) + '</div></div>';
    else if (ver !== null) {
      const x = P.notas[ver];
      h = '<div class="acoes" style="margin:0 0 12px">' + botao('aoVivo', P.fim ? 'Voltar ao resumo' : 'Voltar à partida', true) + '</div>' + (x ? (x.quem === 'aluno' ? cartaAluno(ver, x, true) : cartaRobo(x, false)) : '<div class="carta"><p style="margin:0">' + (ver ? 'Sem comentário para este lance.' : 'Posição inicial.') + '</p></div>');
    } else {
      if (P.fim) h += cartaFim();
      const ultAluno = P.notas[n]?.quem === 'aluno' ? n : P.notas[n - 1]?.quem === 'aluno' ? n - 1 : 0;
      if (ultAluno) h += cartaAluno(ultAluno, P.notas[ultAluno], ultAluno === n);
      if (P.notas[n]?.quem === 'robo') h += cartaRobo(P.notas[n], !P.fim);
      if (!P.fim) {
        if (minhaVez() && turno) h += cartaVez(turno);
        else h += '<div class="carta pensando">' + (minhaVez() ? 'Analisando a posição para você…' : !ultAluno || P.notas[n]?.quem !== 'aluno' ? (P.lances.length ? 'Avaliando o seu lance…' : robo().nome + ' começa…') : robo().nome + ' está pensando…') + '</div>';
      }
    }
    $('painel').innerHTML = h;
    $('mdGuiado').setAttribute('aria-pressed', prefs.modo === 'guiado'); $('mdPense').setAttribute('aria-pressed', prefs.modo === 'pense');
  }
  function desenhar() { desenharTabuleiro(); desenharJogadores(); desenharLances(); desenharPainel(); }

  // ---------- linha do motor no tabuleiro ----------
  function mostrarLinha(titulo, fen, pv) {
    const fens = [fen], lances = [];
    for (const u of pv.slice(0, 8)) { const j = PL.jogar(fens[fens.length - 1], u); if (!j) break; fens.push(j.fen); lances.push(j.m); }
    linha = { titulo, texto: PL.linhaTexto(fen, pv, 8), fens, lances, i: 1 }; sel = null; desenhar();
  }
  function navegar(d) {
    if (linha) linha.i = Math.max(0, Math.min(linha.fens.length - 1, d === -Infinity ? 0 : d === Infinity ? 99 : linha.i + d));
    else { const n = P.lances.length, x = Math.max(0, Math.min(n, (ver ?? n) + d)); ver = x === n ? null : x; }
    sel = null; desenhar(); if (!linha) falarVista();
  }

  // ---------- entrada no tabuleiro ----------
  let toque = null, arrastou = false;
  function escolher(s) {
    if (!interativo()) return;
    const p = jogo.get(s);
    if (sel && sel !== s && tentar(sel, s)) return;
    sel = p?.color === P.aluno && sel !== s ? s : null;
    desenharTabuleiro();
  }
  function tentar(de, para) {
    const ops = jogo.moves({ square: de, verbose: true }).filter(m => m.to === para);
    if (!ops.length) return false;
    if (ops[0].promotion) {
      $('promo').innerHTML = ['q', 'r', 'b', 'n'].map(t => '<button data-promo="' + t + '" aria-label="' + PL.nomePeca(t) + '">' + PL.desenhos[P.aluno + t] + '</button>').join('');
      $('promo').onclick = e => { const t = e.target.closest('[data-promo]')?.dataset.promo; if (t) { $('dlPromo').close(); jogarAluno(de + para + t).catch(falhou); } };
      $('dlPromo').showModal();
    } else jogarAluno(ops[0].lan).catch(falhou);
    return true;
  }
  const casaEm = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-casa]')?.dataset.casa;
  $('tab').addEventListener('pointerdown', e => {
    const s = e.target.closest('[data-casa]')?.dataset.casa;
    if (!s || !interativo() || e.button) return;
    const p = jogo.get(s);
    toque = { s, x: e.clientX, y: e.clientY, minha: p?.color === P.aluno, jaSel: sel === s };
    if (toque.minha && sel !== s) { sel = s; desenharTabuleiro(); }
  });
  addEventListener('pointermove', e => {
    if (!toque?.minha) return;
    if (!toque.f && Math.hypot(e.clientX - toque.x, e.clientY - toque.y) > 6) {
      const q = $('tab').querySelector('[data-casa="' + toque.s + '"]'), f = document.createElement('div');
      f.className = 'arrasta'; f.style.width = f.style.height = q.clientWidth * 1.15 + 'px'; f.innerHTML = q.querySelector('svg').outerHTML; q.classList.add('vazia'); document.body.append(f); toque.f = f;
    }
    if (toque.f) { toque.f.style.left = e.clientX + 'px'; toque.f.style.top = e.clientY + 'px'; }
  });
  function soltar(e) {
    if (!toque) return;
    const t = toque, s = e.type === 'pointerup' ? casaEm(e) : null; toque = null;
    if (t.f) { t.f.remove(); arrastou = true; if (!(s && s !== t.s && sel && tentar(t.s, s))) { sel = null; desenharTabuleiro(); } arrastou = false; }
    else if (e.type === 'pointerup') { if (t.minha) { if (t.jaSel) { sel = null; desenharTabuleiro(); } } else escolher(t.s); }
  }
  addEventListener('pointerup', soltar); addEventListener('pointercancel', soltar);
  $('tab').addEventListener('keydown', e => {
    const s = e.target.dataset.casa, d = { ArrowUp: 8, ArrowDown: -8, ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!s) return;
    if (d) { e.preventDefault(); e.stopPropagation(); const i = T.idx(s) + (girado ? -d : d); if (i >= 0 && i < 64 && (Math.abs(d) === 8 || (i >> 3) === (T.idx(s) >> 3))) { const q = $('tab').querySelector('[data-casa="' + T.casa(i) + '"]'); e.target.tabIndex = -1; q.tabIndex = 0; q.focus(); } }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); escolher(s); }
  });
  addEventListener('keydown', e => {
    if (e.target.closest('input,select,dialog,[data-casa]')) return;
    if (e.key === 'ArrowLeft') navegar(-1); else if (e.key === 'ArrowRight') navegar(1);
    else if (e.key === 'Escape') { linha = null; ver = null; desenhar(); }
  });

  // ---------- botões ----------
  const acoes = {
    dica() { dica++; desenhar(); falarDica(); }, revelar() { dica = 3; desenhar(); falarDica(); },
    linhaMelhor() { mostrarLinha('A continuação esperada', turno.fen, turno.melhor.pv); },
    linhaNota(n) { const m = P.notas[n].melhor; mostrarLinha('Como seria com ' + PL.san(m.san), m.fen, m.pv); },
    refazer(n) { voltarPara(Number(n) - 1); },
    fecharLinha() { linha = null; desenhar(); }, aoVivo() { ver = null; desenhar(); },
    nova: abrirNova, treinar() { treinar(); },
    async pgn(_, b) {
      const g = jogoAte(); g.setHeader('White', P.aluno === 'w' ? 'Você' : robo().nome); g.setHeader('Black', P.aluno === 'b' ? 'Você' : robo().nome); g.setHeader('Result', P.fim?.res || '*');
      try { await navigator.clipboard.writeText(g.pgn()); b.textContent = 'PGN copiado'; } catch { b.insertAdjacentHTML('afterend', '<input readonly aria-label="PGN" value="' + esc(g.pgn().replace(/\s+/g, ' ')) + '">'); }
    },
  };
  $('painel').addEventListener('click', e => {
    const b = e.target.closest('button'), s = e.target.closest('summary');
    if (s?.parentElement.dataset.rot === '0' && !ameacaVista && prefs.modo === 'pense') { e.preventDefault(); ameacaVista = true; desenhar(); PL.voz.calar(); PL.voz.falar(turno.roteiro[0].a); return; }
    if (!b) return;
    if (b.dataset.n) { ver = Number(b.dataset.n); desenhar(); falarVista(); return; }
    const [a, x] = (b.dataset.acao || '').split(':');
    acoes[a]?.(x, b);
  });
  $('lances').addEventListener('click', e => { const n = Number(e.target.closest('[data-n]')?.dataset.n); if (n) { linha = null; ver = n === P.lances.length && !P.fim ? null : n; sel = null; desenhar(); falarVista(); } });
  $('nvIni').onclick = () => navegar(-Infinity); $('nvAnt').onclick = () => navegar(-1); $('nvProx').onclick = () => navegar(1); $('nvFim').onclick = () => navegar(Infinity);
  $('btVoltar').onclick = voltarLance; $('btVirar').onclick = () => { girado = !girado; desenhar(); };
  function desenharSom() {
    const l = PL.som.ligado, b = $('btSom');
    b.setAttribute('aria-pressed', l); b.title = l ? 'Som ligado' : 'Som desligado';
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/>' + (l ? '<path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>' : '<path d="M17 9.5l5 5M22 9.5l-5 5"/>') + '</svg>';
  }
  $('btSom').onclick = () => { PL.som.ligar(!PL.som.ligado); PL.som.tocar(); desenharSom(); };
  $('btEncerrar').onclick = () => { vez++; motor.parar(); limparVista(); conferirFim('fim'); };
  $('mdGuiado').onclick = () => { prefs.modo = 'guiado'; salvarPrefs(); desenhar(); PL.voz.calar(); };
  $('mdPense').onclick = () => { prefs.modo = 'pense'; dica = 0; ameacaVista = false; salvarPrefs(); desenhar(); PL.voz.calar(); };

  // ---------- nova partida ----------
  let escolha = {};
  function abrirNova() {
    escolha = { robo: prefs.robo, cor: prefs.cor }; $('erroNova').textContent = '';
    $('posicao').innerHTML = POSICOES.filter(p => p[0] !== 'erro' || erros.length).map(p => '<option value="' + p[0] + '">' + p[1] + (p[0] === 'erro' ? ' (' + erros.length + ')' : '') + '</option>').join('');
    $('caixaFen').hidden = true; $('notacao').value = prefs.notacao; pintarNova(); if (!$('dlNova').open) $('dlNova').showModal();
  }
  function pintarNova() {
    $('robos').innerHTML = PL.ROBOS.map(r => '<button type="button" role="radio" data-robo="' + r.id + '" aria-checked="' + (r.id === escolha.robo) + '">' + PL.desenhos['w' + r.peca] + '<span><b>' + r.nome + '</b>, nível ' + r.grau + ' de 6</span><small>' + r.texto + '</small></button>').join('');
    $('cores').innerHTML = [['w', 'Brancas'], ['b', 'Pretas'], ['s', 'Sortear']].map(([v, t]) => '<button type="button" role="radio" data-cor="' + v + '" aria-checked="' + (v === escolha.cor) + '">' + t + '</button>').join('');
  }
  $('fmNova').addEventListener('click', e => { const b = e.target.closest('[data-robo],[data-cor]'); if (!b) return; if (b.dataset.robo) escolha.robo = b.dataset.robo; else escolha.cor = b.dataset.cor; const q = b.dataset.robo ? '[data-robo="' + b.dataset.robo + '"]' : '[data-cor="' + b.dataset.cor + '"]'; pintarNova(); $('fmNova').querySelector(q).focus(); });
  $('posicao').onchange = () => { $('caixaFen').hidden = $('posicao').value !== 'fen'; };
  $('cancelaNova').onclick = () => $('dlNova').close();
  $('btNova').onclick = abrirNova;
  $('fmNova').addEventListener('submit', e => {
    e.preventDefault();
    const pos = $('posicao').value;
    Object.assign(prefs, { robo: escolha.robo, cor: escolha.cor, notacao: $('notacao').value }); PL.notacao = prefs.notacao; salvarPrefs();
    if (pos === 'erro') { $('dlNova').close(); treinar(); return; }
    let inicial = POSICOES.find(p => p[0] === pos)[2], aluno = escolha.cor === 's' ? (Math.random() < 0.5 ? 'w' : 'b') : escolha.cor;
    if (pos === 'fen') {
      inicial = $('fen').value.trim();
      const g = T.abrir(inicial);
      if (!g || g.isGameOver()) { $('erroNova').textContent = g ? 'Nesta posição a partida já terminou.' : 'Esta FEN não é válida. Confira se copiou a linha inteira.'; return; }
    } else if (inicial) aluno = 'w'; // nos finais de estudo, o aluno fica com o lado que precisa vencer
    $('dlNova').close(); comecar({ robo: escolha.robo, aluno, inicial });
  });
  function treinar() {
    const e = erros[Math.floor(Math.random() * erros.length)];
    if (!e) return;
    prefs.modo = 'pense'; salvarPrefs(); if ($('dlProgresso').open) $('dlProgresso').close();
    comecar({ robo: prefs.robo, aluno: e.aluno, inicial: e.fen, treino: e.fen });
  }

  // ---------- progresso ----------
  $('btProgresso').onclick = () => {
    const temas = {}; for (const p of progresso) for (const [k, v] of Object.entries(p.temas)) temas[k] = (temas[k] || 0) + v;
    const lista = Object.entries(temas).sort((a, b) => b[1] - a[1]), sos = progresso.filter(p => p.sozinho === p.total), med = a => Math.round(a.reduce((x, p) => x + p.precisao, 0) / a.length);
    $('progresso').innerHTML = '<h2>Seu progresso</h2>' + (progresso.length ? '<div class="num"><div><b>' + progresso.length + '</b>partidas</div><div><b>' + progresso.filter(p => p.res === 'vitória').length + '</b>vitórias</div>' + (sos.length ? '<div><b>' + med(sos.slice(-10)) + '%</b>precisão sem ajuda</div>' : '') + '</div>' +
      (lista.length ? '<p style="margin-top:14px"><b>Erro mais comum: ' + PL.TEMAS[lista[0][0]].nome.toLowerCase() + '.</b> ' + PL.TEMAS[lista[0][0]].dica + '</p><ul class="hist">' + lista.map(([k, v]) => '<li><span>' + PL.TEMAS[k].nome + '</span><b>' + v + '</b></li>').join('') + '</ul>' : '') +
      '<h3 style="margin-top:14px">Últimas partidas</h3><ul class="hist">' + progresso.slice(-8).reverse().map(p => '<li><span>' + new Date(p.data).toLocaleDateString('pt-BR') + ', ' + (PL.ROBOS.find(r => r.id === p.robo)?.nome || '') + ', ' + esc(p.res) + '</span><span>' + p.precisao + '%' + (p.sozinho < p.total ? ' com ajuda' : '') + '</span></li>').join('') + '</ul>'
      : '<p style="margin-top:10px">Termine uma partida de pelo menos cinco lances para ver aqui a sua precisão e os erros que mais se repetem.</p>') +
      (erros.length ? '<div class="acoes"><button id="treinaErros">Treinar meus erros (' + erros.length + ')</button></div>' : '') + '<p class="sub" style="margin-top:12px">Os dados ficam só neste navegador.</p>';
    if ($('treinaErros')) $('treinaErros').onclick = treinar;
    $('dlProgresso').showModal();
  };
  $('fechaProgresso').onclick = () => $('dlProgresso').close();

  // ---------- conversa livre (só quando a página roda no claude.ai) ----------
  (async () => {
    const sample = await globalThis.claude?.use?.('sample');
    if (!sample) return;
    $('conversa').hidden = false;
    const ideias = ['Qual é o meu plano aqui?', 'Explique a ideia do adversário', 'Que erro típico devo evitar?'];
    $('sugestoes').innerHTML = ideias.map(t => '<button type="button">' + t + '</button>').join('');
    let falas = [], aberta = false, partidaDaConversa = null;
    const fala = (cls, txt) => { const p = document.createElement('p'); p.className = cls; p.textContent = txt; $('falas').append(p); return p; };
    async function perguntar(q) {
      if (aberta || !q) return;
      aberta = true;
      if (partidaDaConversa !== P) { falas = []; partidaDaConversa = P; }
      const g = T.abrir(posicaoVista().fen), fen = g.fen(), t = turno?.fen === fen ? turno : null;
      fala('eu', q); const alvo = fala('', 'Pensando…');
      const fatos = ['FEN: ' + fen, 'Aluno joga de ' + (P.aluno === 'w' ? 'brancas' : 'pretas'), 'Partida: ' + historia.slice(0, ver ?? undefined).map(m => m.san).join(' '),
        t && 'Melhor lance (Stockfish): ' + t.melhor.san + '. Linha: ' + PL.linhaTexto(fen, t.melhor.pv, 8) + '. Motivos: ' + t.melhor.razoes.map(r => r.texto).join(' '),
        t && 'Candidatos: ' + t.antes.linhas.map(l => PL.jogar(fen, l.uci).m.san + ' ' + (l.mate ? 'mate ' + l.mate : l.valor / 100)).join(', '),
        t?.ameaca && 'Ameaça do adversário: ' + t.ameaca.san + ', que ' + t.ameaca.efeito].filter(Boolean).join('\n');
      const regra = 'Você é instrutor de xadrez e fala português do Brasil, com calma e clareza, para um adulto que está aprendendo a pensar no jogo. Responda em até 120 palavras, sem títulos nem listas longas. Baseie-se só nos fatos abaixo e na ferramenta avaliar_lance; use-a antes de julgar qualquer lance que não esteja nos fatos. Não invente variantes. Use a notação ' + (PL.notacao === 'pt' ? 'portuguesa (R, D, T, B, C)' : 'internacional') + ' na resposta e, na ferramenta, a internacional. ' + (prefs.modo === 'pense' && dica < 3 && t ? 'O aluno está no modo "pensar primeiro": não revele o melhor lance a menos que ele peça; conduza com perguntas.' : 'Termine, quando couber, com a pergunta que o aluno deveria fazer a si mesmo.');
      const conv = [...falas.slice(-6), { role: 'user', content: regra + '\n\nFATOS DA POSIÇÃO ATUAL\n' + fatos + '\n\nPERGUNTA DO ALUNO\n' + q }];
      try {
        const r = await sample(conv, {
          onText: ({ text }) => { alvo.textContent = text; }, cache: false,
          tools: [{ name: 'avaliar_lance', description: 'Avalia com o Stockfish um lance legal na posição atual. Devolve a avaliação para quem joga e a melhor resposta.', inputSchema: { type: 'object', properties: { lance: { type: 'string', description: 'Lance em notação internacional (SAN), por exemplo Nxe5' } }, required: ['lance'] },
            async execute({ lance }) {
              const h = T.abrir(fen); let m; try { m = h.move(String(lance)); } catch { return { erro: 'Lance ilegal nesta posição' }; }
              if (h.isGameOver()) return { lance: m.san, fim: h.isCheckmate() ? 'xeque-mate' : 'empate' };
              const a = (await motor.analisar(h.fen(), { ms: 400 })).linhas[0];
              return { lance: m.san, avaliacao_para_quem_jogou: a.mate ? 'mate em ' + -a.mate : -a.valor / 100, continuacao: PL.linhaTexto(h.fen(), a.pv, 6) };
            } }],
        });
        alvo.textContent = r.text.replace(/\*\*/g, '');
        PL.voz.calar(); PL.voz.falar(r.text);
        falas.push({ role: 'user', content: q }, { role: 'assistant', content: r.text });
      } catch (e) { alvo.textContent = e?.code === 'rate_limited' ? 'Muitas perguntas em sequência. Espere um pouco e tente de novo.' : 'Não consegui responder agora. As explicações do painel continuam funcionando.'; if (e?.code === 'not_granted') $('conversa').hidden = true; }
      aberta = false;
    }
    $('fmPergunta').addEventListener('submit', e => { e.preventDefault(); const q = $('pergunta').value.trim(); if (!aberta && q) { $('pergunta').value = ''; perguntar(q); } });
    $('sugestoes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) perguntar(b.textContent); });
  })().catch(() => {});

  // ---------- início ----------
  function valida(p) { try { if (!p?.lances) return false; P = p; atualizar(); return true; } catch { return false; } }
  function iniciar(vindo) {
    $('marca').innerHTML = PL.desenhos.wn; desenharSom(); desenharVoz(); PL.voz.iniciar(); PL.notacao = prefs.notacao;
    try { motor = criarMotor(); motor.pronto.catch(falhou); } catch (e) { motorFalhou = true; console.error(e); }
    if (valida(vindo?.P) || valida(guarda.ler('partida', null))) { girado = P.aluno === 'b'; seguir(); }
    else comecar({ robo: prefs.robo, aluno: 'w' });
    PL.app = { get P() { return P; }, get turno() { return turno; }, get ocupado() { return ocupado; }, jogar: jogarAluno };
  }
  const hot = globalThis.claude?.hot;
  hot?.snapshot?.(() => ({ P }));
  if (hot?.ready) hot.ready(iniciar); else iniciar(hot?.data);
})(globalThis.PL ??= {});
