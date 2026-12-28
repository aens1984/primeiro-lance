// O instrutor: transforma a análise do Stockfish e a leitura da posição em explicações em português.
// Regra da casa: só afirmar o que foi verificado no tabuleiro ou na linha do motor.
(function (PL) {
  const T = PL.tatica, { idx, casa, col, lin, outra } = T, V = PL.VALOR;
  const NOME = { p: ['o', 'peão'], n: ['o', 'cavalo'], b: ['o', 'bispo'], r: ['a', 'torre'], q: ['a', 'dama'], k: ['o', 'rei'] };
  const fem = t => NOME[t][0] === 'a';
  const CENTRO = ['d4', 'e4', 'd5', 'e5'];

  // ---------- linguagem ----------
  PL.notacao = 'pt';
  PL.san = s => (PL.notacao === 'pt' ? s.replace(/[KQRN]/g, c => ({ K: 'R', Q: 'D', R: 'T', N: 'C' })[c]) : s);
  const lance = s => '**' + PL.san(s) + '**';
  const lista = a => (a.length < 2 ? a[0] || '' : a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1]);
  const minuscula = s => s[0].toLowerCase() + s.slice(1);
  const maiuscula = s => s[0].toUpperCase() + s.slice(1);
  const semPonto = s => s.replace(/[.:]$/, '');
  // Quem é dono da peça fica sempre claro: "seu cavalo", "o cavalo adversário" ou, falando do robô, "o cavalo".
  function peca(t, cor, ctx, onde) {
    const n = NOME[t][1], f = fem(t), fim = onde ? ' de ' + onde : '';
    if (cor === ctx.aluno) return (f ? 'sua ' : 'seu ') + n + fim;
    if (ctx.quem !== ctx.aluno) return NOME[t][0] + ' ' + n + fim;
    return NOME[t][0] + ' ' + n + (f ? ' adversária' : ' adversário') + fim;
  }
  const NUM = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito'];
  function contar(tipos) {
    const n = {};
    for (const t of tipos) n[t] = (n[t] || 0) + 1;
    return lista(['q', 'r', 'b', 'n', 'p'].filter(t => n[t]).map(t => n[t] === 1 ? (fem(t) ? 'uma ' : 'um ') + NOME[t][1]
      : (fem(t) && n[t] === 2 ? 'duas' : NUM[n[t]]) + ' ' + ({ p: 'peões', n: 'cavalos', b: 'bispos', r: 'torres', q: 'damas' })[t]));
  }
  function textoGanho(meu, dele) {
    const a = [...meu], b = [];
    for (const t of dele) {
      let i = a.indexOf(t);
      if (i < 0 && 'nb'.includes(t)) i = a.findIndex(x => 'nb'.includes(x));
      if (i >= 0) a.splice(i, 1); else b.push(t);
    }
    if (!a.length) return 'material';
    if (!b.length) return contar(a);
    if (a.length === 1 && b.length === 1 && a[0] === 'r' && 'nb'.includes(b[0])) return 'a qualidade (torre por ' + NOME[b[0]][1] + ')';
    return contar(a) + ' em troca de ' + contar(b);
  }
  PL.linhaTexto = function (fen, pv, max = 6) {
    const g = T.abrir(fen), res = [];
    for (const u of pv.slice(0, max)) {
      const n = g.moveNumber(), v = g.turn();
      let m;
      try { m = g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
      res.push((v === 'w' ? n + '. ' : res.length ? '' : n + '... ') + PL.san(m.san));
    }
    return res.join(' ');
  };
  const jogar = (fen, uci) => { const g = T.abrir(fen); try { const m = g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); return { m, fen: g.fen(), g }; } catch { return null; } };
  PL.jogar = jogar;

  // ---------- por que este lance? ----------
  const PERGUNTAS = {
    mate: 'Existe um xeque ao qual o rei adversário não consegue responder?',
    material: 'Alguma peça adversária está mal defendida?',
    tatica: 'Se eu começar por xeque, captura ou ameaça, aonde a sequência chega?',
    garfo: 'Algum lance meu ataca duas coisas ao mesmo tempo?',
    linha: 'Há duas peças adversárias na mesma linha, coluna ou diagonal?',
    defesa: 'O que o último lance do adversário está ameaçando?',
    xeque: 'Como saio do xeque melhorando a minha posição?',
    recaptura: 'Posso recuperar o que acabei de perder?',
    rei: 'Meu rei está seguro?',
    desenvolver: 'Qual peça minha ainda não está jogando?',
    centro: 'Quem controla o centro agora?',
    ameaca: 'Que lance meu obriga o adversário a responder?',
    torre: 'Existe coluna aberta para as minhas torres?',
    passado: 'Tenho um peão que pode virar dama?',
    troca: 'Esta troca ajuda mais a mim ou ao adversário?',
    melhorar: 'Qual é a minha pior peça, e onde ela ficaria melhor?',
    plano: 'Se não há nada urgente, qual é o meu plano e que lance o prepara?',
  };
  PL.PERGUNTAS = PERGUNTAS;

  // ctx: { fen, uci, pv, mate, valor, aluno, anterior, ameaca, depois }
  function razoes(entrada) {
    const j = jogar(entrada.fen, entrada.uci);
    if (!j) return [];
    const { m } = j, eu = m.color, ele = outra(eu), ctx = { ...entrada, quem: eu };
    const { b } = T.ler(ctx.fen), { b: d } = T.ler(j.fen), de = idx(m.from), para = idx(m.to);
    const pv = ctx.pv?.[0] === ctx.uci ? ctx.pv : [ctx.uci], res = [];
    const poe = (tipo, peso, texto) => res.push({ tipo, peso, texto });
    const N = t => peca(t, eu, ctx), D = (t, s) => peca(t, ele, ctx, s);
    const legais = T.abrir(ctx.fen).moves().length;

    if (m.san.includes('#')) return [{ tipo: 'mate', peso: 100, texto: 'É xeque-mate: o rei não tem casa de fuga, e o xeque não pode ser bloqueado nem a peça capturada.' }];
    if (legais === 1) poe('xeque', 99, 'É o único lance legal.');
    if (ctx.mate > 0) poe('mate', 95, 'Força o mate em ' + ctx.mate + (ctx.mate === 1 ? ' lance' : ' lances') + ': cada resposta do adversário já está prevista na linha.');
    if (m.promotion) poe('passado', 93, 'Promove o peão a ' + NOME[m.promotion][1] + '.');

    // material
    const saldo = T.saldoDaLinha(ctx.fen, pv), estatico = m.captured ? T.ganhoDaCaptura(b, de, para, m.promotion) : 0;
    const materialEu = T.material(b) * (eu === 'w' ? 1 : -1);
    const recaptura = m.captured && ctx.anterior?.captured && ctx.anterior.to === m.to;
    if (recaptura) poe('recaptura', 91, 'Recaptura em ' + m.to + ' e recupera ' + contar([m.captured]) + '.');
    else if (m.captured && estatico >= 80 && saldo.net > -80) {
      const defendida = T.atacantes(b, para, ele).length;
      poe('material', 90, defendida || m.flags.includes('e') ? 'Captura ' + D(m.captured, m.to) + ', e as trocas em ' + m.to + ' favorecem quem começou.' : 'Captura ' + D(m.captured, m.to) + ', que estava sem defesa.');
    } else if (!(ctx.mate > 0) && saldo.net >= 80 && ctx.valor >= materialEu + saldo.net / 2 && saldo.lances.length > 1) {
      poe('tatica', 89, 'Ganha ' + textoGanho(saldo.meu, saldo.dele) + ' na sequência: ' + PL.linhaTexto(ctx.fen, pv, saldo.lances.length) + '.');
    } else if (m.captured) {
      if (saldo.net <= -80 && ctx.valor > -30 && saldo.lances.length > 1) poe('tatica', 85, 'É um sacrifício: entrega ' + textoGanho(saldo.dele, saldo.meu) + ', e o motor confirma que a atividade compensa.');
      else if (estatico <= -150) poe('troca', 92, 'Captura ' + D(m.captured, m.to) + ', mas a casa está defendida e a conta das trocas não fecha.');
      else poe('troca', 52, 'Troca ' + N(m.piece) + ' por ' + D(m.captured) + (materialEu >= 300 ? '. Com material a mais, trocar peças simplifica o caminho.' : '.'));
    } else if (saldo.net <= -80 && ctx.valor > -30 && saldo.lances.length > 1 && !T.segura(d, para)) poe('tatica', 85, 'É um sacrifício: oferece ' + N(m.piece) + ', e o motor confirma que há compensação.');

    // temas táticos
    const segura = T.segura(d, para), custo = T.trocas(d, para, ele) - (m.captured ? V[m.captured] : 0);
    if (!segura && custo >= 80 && ctx.valor < 0 && saldo.net < 80 && !(ctx.mate > 0) && !recaptura && !(estatico <= -150)) poe('material', 92, 'Deixa ' + peca(m.promotion || m.piece, eu, ctx, m.to) + ' ao alcance de uma captura que custa material.');
    const antes = new Set(T.alvos(b, de));
    const alvos = T.alvos(d, para), grandes = alvos.filter(s => d[idx(s)].t !== 'p');
    const nomeAlvo = s => D(d[idx(s)].t, s);
    if (segura && grandes.length >= 2 && grandes.some(s => !antes.has(s))) poe('garfo', 87, 'Faz um ataque duplo: mira ' + lista(grandes.map(nomeAlvo)) + ' ao mesmo tempo.');
    const velhos = new Set(T.alinhamentos(b, eu).map(a => a.de + a.frente + a.atras));
    for (const a of T.alinhamentos(d, eu)) {
      if (velhos.has(a.de + a.frente + a.atras) || !T.segura(d, idx(a.de))) continue;
      if (a.tipo === 'cravada') poe('linha', 71, 'Crava ' + D(a.tf, a.frente) + ' contra ' + D(a.ta) + (a.ta === 'k' ? ': a peça não pode sair da linha.' : ': se a peça sair, ' + D(a.ta) + ' fica exposta.'));
      else if (m.to === a.de) poe('linha', 82, 'Faz um espeto: ' + D(a.tf, a.frente) + ' precisa sair e deixa ' + D(a.ta, a.atras) + ' para trás.');
    }
    for (let i = 0; i < 64; i++) {
      if (!d[i] || d[i].c !== eu || i === para || !'brq'.includes(d[i].t) || !b[i] || m.san.startsWith('O')) continue;
      const jaVia = new Set(T.alvos(b, i)), novo = T.alvos(d, i).find(s => !jaVia.has(s) && d[idx(s)].t !== 'p' && s !== m.to);
      if (novo) { poe('ameaca', 74, 'Abre a linha ' + (fem(d[i].t) ? 'da ' : 'do ') + NOME[d[i].t][1] + ' de ' + casa(i) + ', que agora ataca ' + nomeAlvo(novo) + '.'); break; }
    }

    // responder a xeque ou ameaça
    if (T.emXeque(ctx.fen) && legais > 1) poe('xeque', 84, m.captured && !recaptura ? 'Sai do xeque capturando a peça que atacava.' : m.piece === 'k' ? 'Tira o rei do xeque.' : 'Bloqueia o xeque.');
    else if (ctx.ameaca) {
      const am = ctx.ameaca, alvo = am.para, depois = T.abrir(j.fen);
      const segue = depois.moves({ verbose: true }).find(x => x.lan === am.uci);
      const alvoTipo = b[idx(alvo)]?.t;
      if (m.captured && m.to === am.de) poe('defesa', 88, 'Elimina a peça que criava a ameaça ' + lance(am.san) + '.');
      else if (m.from === alvo) poe('defesa', 83, 'Tira ' + N(m.piece) + ' de ' + alvo + ', onde estava sob ameaça.');
      else if (!segue) poe('defesa', 83, 'Impede a ameaça ' + lance(am.san) + '.');
      else if (!am.mate && alvoTipo && T.ganhoDaCaptura(d, idx(am.de), idx(alvo)) < 80) poe('defesa', 83, 'Defende ' + peca(alvoTipo, eu, ctx, alvo) + ': agora ' + lance(am.san) + ' não ganha nada.');
      else if (am.mate || ctx.valor > -am.valor + 150) poe('defesa', 68, 'Resolve a ameaça ' + lance(am.san) + ': o motor confirma que ela deixa de funcionar.');
    }

    // ideias posicionais
    if (/^O-O/.test(m.san)) poe('rei', 76, 'Põe o rei em segurança e traz a torre para o jogo.');
    const ab = PL.abertura(j.fen);
    if (ab && !ctx.semAbertura) poe('centro', 73, 'Entra na teoria: ' + ab.nome + '. A ideia é ' + (eu === 'w' ? ab.brancas : ab.pretas) + '.');
    const fase = T.fase(b), novas = CENTRO.filter(s => T.alcance(d, para).includes(idx(s)) && !T.alcance(b, de).includes(idx(s)));
    if (fase !== 'final' && T.naoDesenvolvidas(b, eu).some(x => x.casa === m.from)) {
      poe('desenvolver', 66, 'Desenvolve ' + N(m.piece) + (novas.length ? ', que passa a controlar ' + lista(novas) + '.' : ' e aproxima o roque.'));
    }
    if (m.piece === 'p' && CENTRO.includes(m.to) && fase !== 'final') {
      const abre = T.naoDesenvolvidas(b, eu).find(x => x.t === 'b' && T.mobilidade(d, idx(x.casa)) > T.mobilidade(b, idx(x.casa)));
      poe('centro', 65, 'Ocupa o centro' + (abre ? ' e abre caminho para o bispo de ' + abre.casa : '') + '.');
    }
    if (m.piece === 'p' && !m.captured) {
      const bate = T.alcance(d, para).filter(i => d[i]?.c === ele);
      const peoes = bate.filter(i => d[i].t === 'p');
      if (peoes.length && segura && !CENTRO.includes(m.to)) poe('centro', 56, 'Desafia ' + D('p', casa(peoes[0])) + ' e tenta mudar a estrutura de peões.');
      if (T.peaoPassado(d, para)) { const falta = eu === 'w' ? 7 - lin(para) : lin(para); poe('passado', falta <= 3 ? 72 : 58, 'Avança um peão passado: nenhum peão adversário pode detê-lo, e faltam ' + falta + ' casas para promover.'); }
    }
    if (m.piece === 'r' && segura) {
      const c = T.coluna(d, col(para), eu);
      if (col(de) !== col(para) && c !== 'fechada' && T.coluna(b, col(de), eu) === 'fechada') poe('torre', 61, 'Leva a torre para a coluna ' + c + ' ' + m.to[0] + ', onde ela tem alcance.');
      if (lin(para) === (eu === 'w' ? 6 : 1) && lin(de) !== lin(para)) poe('torre', 63, 'Invade a penúltima fileira, de onde a torre ataca os peões por trás e limita o rei.');
    }
    if (m.piece === 'k' && fase === 'final' && !/^O/.test(m.san)) {
      const dist = i => Math.max(Math.abs(col(i) - 3.5), Math.abs(lin(i) - 3.5));
      const kEle = T.rei(d, ele), dc = Math.abs(col(kEle) - col(para)), dl = Math.abs(lin(kEle) - lin(para));
      if ((dc === 0 && dl === 2) || (dl === 0 && dc === 2)) poe('melhorar', 64, 'Toma a oposição: os reis ficam frente a frente, e é o adversário quem precisa ceder passagem.');
      const meuPeao = T.alcance(d, para).find(i => d[i]?.c === eu && d[i].t === 'p');
      if (meuPeao !== undefined) poe('plano', 51, 'Mantém o rei ao lado do peão de ' + casa(meuPeao) + ', que precisa de escolta.');
      if (dist(para) < dist(de)) poe('melhorar', 59, 'Ativa o rei: no final ele é uma peça de luta e deve ir para o centro.');
    }
    if (alvos.length && segura) {
      const s = alvos.find(x => !antes.has(x));
      if (s && d[idx(s)].t === 'k') poe('ameaca', 46, 'Dá xeque e obriga uma resposta imediata.');
      else if (s && !(grandes.length >= 2)) poe('ameaca', 62, 'Ataca ' + nomeAlvo(s) + '.');
    }
    if (ctx.depois?.real && !m.san.includes('+')) poe('ameaca', 77, 'Cria uma ameaça: se nada for feito, vem ' + lance(ctx.depois.san) + ', que ' + ctx.depois.efeito + '.');
    // reforços: peça própria atacada que ganhou defensor
    for (let i = 0; i < 64; i++) if (b[i]?.c === eu && b[i].t !== 'k' && i !== de && d[i] && (b[i].t !== 'p' || CENTRO.includes(casa(i)) || T.trocas(b, i, ele) >= 80) && T.atacantes(b, i, ele).length && T.alcance(d, para).includes(i) && !T.alcance(b, de).includes(i)) { poe('defesa', 49, 'Reforça ' + peca(b[i].t, eu, ctx, casa(i)) + ', que está sob ataque.'); break; }
    if (m.piece === 'p' && ['a', 'h'].includes(m.to[0]) && !m.captured && fase !== 'final') {
      const alvosP = T.alcance(d, para).map(casa);
      const vigia = alvosP.find(s => T.atacantes(b, idx(s), ele).some(i => 'nb'.includes(b[i].t)));
      if (vigia) poe('plano', 44, 'Tira a casa ' + vigia + ' das peças menores adversárias.');
      const k = T.rei(d, eu);
      if (Math.abs(col(k) - col(para)) <= 1 && lin(k) === (eu === 'w' ? 0 : 7)) poe('rei', 43, 'Abre uma casa de fuga para o rei e evita mate na última fileira.');
    }
    if ('nbrq'.includes(m.piece) && !m.captured) {
      const x = T.mobilidade(b, de), y = T.mobilidade(d, para);
      if (y >= x + 3 && !res.some(r => r.tipo === 'desenvolver')) poe('melhorar', 41, 'Melhora ' + N(m.piece) + ': de ' + x + (x === 1 ? ' casa' : ' casas') + ' para ' + y + ' casas ao alcance.');
    }
    if (!res.length || Math.max(...res.map(r => r.peso)) < 50) {
      const prox = pv[2] && proximoProprio(ctx.fen, pv, ctx);
      if (prox) poe('plano', 30, 'Prepara o próximo passo, ' + prox + '.');
      else if (!res.length) poe('plano', 20, 'Não há nada forçado aqui. O lance mantém a posição firme, e o motor não encontrou alternativa melhor.');
    }
    res.sort((x, y) => y.peso - x.peso);
    // evita repetir a mesma ideia
    const usados = new Set(), fim = [];
    for (const r of res) { if (usados.has(r.tipo) || (r.tipo === 'ameaca' && usados.has('garfo'))) continue; usados.add(r.tipo); fim.push(r); }
    return fim.slice(0, 3);
  }
  // Segundo lance do mesmo lado na linha, com a ideia principal entre parênteses.
  function proximoProprio(fen, pv, ctx) {
    const a = jogar(fen, pv[0]), r = a && jogar(a.fen, pv[1]);
    const s = r && jogar(r.fen, pv[2]);
    if (!s) return null;
    const [z] = razoes({ fen: r.fen, uci: pv[2], pv: [pv[2]], aluno: ctx.aluno, anterior: r.m, valor: 0 });
    return lance(s.m.san) + (z && z.peso > 30 ? ' (' + semPonto(minuscula(z.texto)) + ')' : '');
  }

  // ---------- ameaça: o que aconteceria se quem joga passasse a vez ----------
  async function lerAmeaca(motor, fen, valorAtual, ms = 250) {
    if (T.emXeque(fen)) return null;
    const vir = T.virarVez(fen), g = T.abrir(vir);
    if (!g || !g.moves().length) return null;
    const an = await motor.analisar(vir, { ms }), l = an.linhas[0];
    if (!l) return null;
    const j = jogar(vir, l.uci);
    if (!j) return null;
    const saldo = T.saldoDaLinha(vir, l.pv), custo = PL.chance(valorAtual) - PL.chance(-l.valor);
    const mate = l.mate > 0 && l.mate <= 6 ? l.mate : 0;
    const a = { uci: l.uci, san: j.m.san, de: j.m.from, para: j.m.to, pv: l.pv, fen: vir, mate, valor: l.valor, real: false };
    if (mate) { a.real = true; a.efeito = j.m.san.includes('#') ? 'é xeque-mate' : 'força mate em ' + mate; }
    else if (custo >= 8 && saldo.net >= 80) { a.real = true; a.efeito = 'ganha ' + textoGanho(saldo.meu, saldo.dele); }
    return a;
  }

  // ---------- avaliação ----------
  function classificar(perda, igual) {
    if (igual) return { nome: 'Melhor lance', nivel: 'otimo' };
    if (perda < 2) return { nome: 'Excelente', nivel: 'otimo' };
    if (perda < 5) return { nome: 'Bom lance', nivel: 'bom' };
    if (perda < 10) return { nome: 'Imprecisão', nivel: 'medio' };
    if (perda < 20) return { nome: 'Erro', nivel: 'ruim' };
    return { nome: 'Erro grave', nivel: 'ruim' };
  }
  function perdaDoLance(antes, uci, depois, fimValor) {
    const topo = PL.chance(antes.linhas[0].valor);
    if (antes.linhas[0].uci === uci) return 0;
    const aposBusca = fimValor ?? -depois.linhas[0].valor;
    const naLista = antes.linhas.find(l => l.uci === uci);
    const a = topo - PL.chance(aposBusca), b = naLista ? topo - PL.chance(naLista.valor) : a;
    return Math.max(0, Math.abs(a - b) > 8 ? a : b);
  }
  function placar(v, mate, aluno, vez) {
    const s = aluno === vez ? 1 : -1, x = v * s;
    if (mate) return x > 0 ? 'Você tem mate forçado em ' + Math.abs(mate) : 'O adversário tem mate forçado em ' + Math.abs(mate);
    const a = Math.abs(x);
    if (a < 50) return 'Posição equilibrada';
    const t = a < 120 ? 'pequena vantagem' : a < 300 ? 'vantagem clara' : 'vantagem decisiva';
    return x > 0 ? 'Você tem ' + t : 'O adversário tem ' + t;
  }

  // Por que o lance do aluno ficou atrás do melhor. Devolve { tema, texto }.
  function porQuePior({ fen, uci, antes, depois, aluno, ameaca }) {
    const j = jogar(fen, uci), r = depois?.linhas[0], melhor = antes.linhas[0];
    const ctx = { aluno, quem: outra(aluno) };
    if (r) {
      const resp = jogar(j.fen, r.uci), saldo = T.saldoDaLinha(j.fen, r.pv);
      if (r.mate > 0) return { tema: 'rei', texto: 'Permite ' + lance(resp.m.san) + ', com mate em ' + r.mate + '. Antes de jogar, confira os xeques do adversário.' };
      if (melhor.mate > 0) return { tema: 'mate', texto: 'Havia mate em ' + melhor.mate + ' começando por ' + lance(jogar(fen, melhor.uci).m.san) + '.' };
      if (saldo.net >= 80) {
        const jaHavia = ameaca?.real && ameaca.uci === r.uci;
        const solto = resp.m.captured && !T.atacantes(T.ler(j.fen).b, idx(resp.m.to), aluno).length;
        return { tema: jaHavia ? 'ameaca' : 'solta', texto: (jaHavia ? 'A ameaça continuou de pé: ' : 'Permite ') + lance(resp.m.san) + (solto ? ', que captura ' + peca(resp.m.captured, aluno, ctx, resp.m.to) + ' sem defesa.' : ', que ganha ' + textoGanho(saldo.meu, saldo.dele) + '.') };
      }
    } else if (melhor.mate > 0) return { tema: 'mate', texto: 'Havia mate em ' + melhor.mate + ' começando por ' + lance(jogar(fen, melhor.uci).m.san) + '.' };
    const perdido = T.saldoDaLinha(fen, melhor.pv);
    if (perdido.net >= 80) return { tema: 'tatica', texto: 'Deixou passar uma chance: ' + lance(jogar(fen, melhor.uci).m.san) + ' ganhava ' + textoGanho(perdido.meu, perdido.dele) + '.' };
    return { tema: 'plano', texto: 'Não perde material, mas cede terreno: a melhor resposta é ' + (r ? lance(jogar(j.fen, r.uci).m.san) : 'simples') + ', e o adversário melhora a posição sem esforço.' };
  }

  // ---------- estratégia do adversário ----------
  function estrategia(fen, cor, ctx, ab) {
    const { b } = T.ler(fen), saldo = T.material(b) * (cor === 'w' ? 1 : -1), fase = T.fase(b), frases = [];
    const c = { aluno: ctx.aluno, quem: cor };
    if (ab && fase === 'abertura') frases.push('Abertura: ' + ab.nome + '. A intenção é ' + (cor === 'w' ? ab.brancas : ab.pretas) + '.');
    const press = T.pressaoNoRei(b, cor);
    if (fase !== 'final' && press.length >= 3) frases.push('As peças apontam para o seu rei (' + lista(press.map(p => NOME[p.t][1] + ' de ' + p.casa)) + '): a ideia é atacar.');
    const pass = b.flatMap((p, i) => (p?.c === cor && T.peaoPassado(b, i) && (cor === 'w' ? lin(i) >= 4 : lin(i) <= 3) ? [casa(i)] : []));
    if (pass.length) frases.push('O peão passado de ' + pass[0] + ' é o trunfo: o plano é apoiá-lo até promover.');
    const torre = b.findIndex((p, i) => p?.c === cor && p.t === 'r' && T.coluna(b, col(i), cor) === 'aberta');
    if (torre >= 0 && fase !== 'abertura') frases.push('A torre de ' + casa(torre) + ' ocupa a coluna aberta ' + casa(torre)[0] + ' e quer entrar por ela.');
    if (saldo >= 250) frases.push('Com material a mais, interessa trocar peças e simplificar.');
    else if (saldo <= -250) frases.push('Com material a menos, interessa complicar e evitar trocas.');
    const falta = T.naoDesenvolvidas(b, cor);
    if (!frases.length && fase === 'abertura' && falta.length) frases.push('Ainda falta desenvolver ' + (falta.length === 1 ? 'uma peça (' : falta.length + ' peças (') + lista(falta.map(p => NOME[p.t][1] + ' de ' + p.casa)) + ').');
    if (!frases.length && fase === 'final') frases.push('No final, o plano costuma ser ativar o rei e criar um peão passado.');
    return frases.slice(0, 2);
  }
  function planoDoAdversario(ameaca, aluno) {
    if (!ameaca || ameaca.real) return null;
    const a = jogar(ameaca.fen, ameaca.uci);
    const [z] = razoes({ fen: ameaca.fen, uci: ameaca.uci, pv: [ameaca.uci], aluno, valor: 0 });
    return 'Se pudesse jogar de novo, escolheria ' + lance(a.m.san) + (z ? ': ' + minuscula(z.texto) : '.');
  }

  // ---------- roteiro de pensamento ----------
  function roteiro(fen, aluno, ameaca) {
    const { b } = T.ler(fen), ele = outra(aluno), ctx = { aluno, quem: aluno }, f = T.forcantes(fen);
    const nomes = (a, n = 6) => lista(a.slice(0, n).map(m => lance(m.san))) + (a.length > n ? ' e outros' : '');
    const perigo = T.emPerigo(fen, aluno), chances = T.capturasBoas(fen, aluno).filter(c => !c.san.includes('#'));
    const soltasEle = T.semDefesa(fen, ele).filter(p => p.t !== 'p' && !(p.t === 'r' && T.fase(b) === 'abertura' && /[ah][18]/.test(p.casa)));
    const falta = T.naoDesenvolvidas(b, aluno), pior = T.piorPeca(b, aluno), k = casa(T.rei(b, aluno)), fase = T.fase(b), press = T.pressaoNoRei(b, ele);
    const r = [];
    r.push({ q: 'O que o adversário ameaça?', a: T.emXeque(fen) ? 'Você está em xeque. Só há três saídas: mover o rei, bloquear ou capturar a peça que ataca.'
      : ameaca?.real ? 'Cuidado com ' + lance(ameaca.san) + ', que ' + ameaca.efeito + '.'
        : perigo.length ? 'Atenção a ' + lista(perigo.slice(0, 3).map(p => peca(p.alvo, aluno, ctx, p.para))) + ': dá para capturar ali com lucro.' : 'Nada imediato. Você tem liberdade para seguir o seu plano.' });
    r.push({ q: 'Que lances forçantes eu tenho?', a: (f.xeques.length ? 'Xeques: ' + nomes(f.xeques) + '. ' : 'Nenhum xeque. ') + (f.capturas.length ? 'Capturas: ' + nomes(f.capturas) + '.' : 'Nenhuma captura.') + (chances.length ? ' À primeira vista, ' + lance(chances[0].san) + ' ganha material; calcule a resposta antes de jogar.' : '') });
    r.push({ q: 'Há peças adversárias sem defesa?', a: soltasEle.length ? 'Sim: ' + lista(soltasEle.map(p => NOME[p.t][1] + ' de ' + p.casa)) + '. Peça sem defesa é alvo de ataque duplo.' : 'Nenhuma que chame a atenção agora.' });
    r.push({ q: 'Meu rei está seguro?', a: press.length >= 3 ? 'Cuidado: ' + press.length + ' peças adversárias alcançam a vizinhança do seu rei em ' + k + '.'
      : fase === 'final' ? 'No final o rei deve participar. O seu está em ' + k + '.'
        : /[KQ]/.test(fen.split(' ')[2].replace(aluno === 'w' ? /[kq]/g : /[KQ]/g, '').toUpperCase()) ? 'Ele continua no centro, em ' + k + ', e ainda pode rocar.' : 'Está em ' + k + ', com ' + (press.length ? press.length + (press.length === 1 ? ' peça adversária por perto.' : ' peças adversárias por perto.') : 'nenhuma peça adversária por perto.') });
    r.push({ q: 'Qual é a minha pior peça?', a: fase === 'abertura' && falta.length ? 'Ainda na casa inicial: ' + lista(falta.map(p => NOME[p.t][1] + ' de ' + p.casa)) + '.'
      : pior ? maiuscula(NOME[pior.t][0]) + ' ' + NOME[pior.t][1] + ' de ' + pior.casa + ', com ' + (pior.casas === 1 ? '1 casa' : pior.casas + ' casas') + ' ao alcance.' : 'Você só tem rei, dama ou peões: pense em casas ativas para eles.' });
    return r;
  }

  const TEMAS = {
    ameaca: { nome: 'Ameaça ignorada', dica: 'Antes de escolher o lance, diga em voz alta o que o último lance do adversário quer fazer.' },
    solta: { nome: 'Material entregue', dica: 'Com o lance já escolhido, imagine-o no tabuleiro e procure as capturas do adversário.' },
    tatica: { nome: 'Chance perdida', dica: 'Comece sempre pelos lances forçantes: xeques, capturas e ameaças, nessa ordem.' },
    mate: { nome: 'Mate não visto', dica: 'Liste todos os xeques e, para cada um, conte as fugas do rei.' },
    rei: { nome: 'Rei exposto', dica: 'Confira os xeques do adversário antes de largar a peça e roque cedo.' },
    plano: { nome: 'Lance sem plano', dica: 'Sem nada urgente, melhore a sua pior peça.' },
  };
  Object.assign(PL, { razoes, lerAmeaca, classificar, perdaDoLance, porQuePior, estrategia, planoDoAdversario, roteiro, placar, TEMAS, nomePeca: t => NOME[t][1], listaTexto: lista });
})(globalThis.PL ??= {});
