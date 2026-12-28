// Adversários. Todos, menos Caíssa, escolhem entre lances de uma busca rasa do Stockfish, com erro proposital:
// "temp" é a tolerância a lances piores (em centésimos de peão) e "acaso", a chance de um lance qualquer.
// A ordem de força foi conferida em partidas entre eles; não há equivalência medida com Elo humano.
(function (PL) {
  PL.ROBOS = [
    { id: 'nico', nome: 'Nico', peca: 'p', nivel: 'Iniciante', grau: 1, texto: 'Conhece as regras e gosta de capturar. Deixa peças soltas com frequência.', cfg: { prof: 3, largura: 30, temp: 190, acaso: 0.2 } },
    { id: 'lia', nome: 'Lia', peca: 'n', nivel: 'Casual', grau: 2, texto: 'Procura xeques e ataques, às vezes antes da hora.', cfg: { prof: 5, largura: 16, temp: 85, acaso: 0.06, ataque: 35 } },
    { id: 'otto', nome: 'Otto', peca: 'b', nivel: 'Intermediário', grau: 3, texto: 'Desenvolve bem e raramente entrega peças. Erra em táticas longas.', cfg: { prof: 6, largura: 10, temp: 52, acaso: 0.025 } },
    { id: 'vera', nome: 'Vera', peca: 'r', nivel: 'Clube', grau: 4, texto: 'Jogadora de clube: pune erros e entende de planos.', cfg: { prof: 8, largura: 8, temp: 26 } },
    { id: 'dario', nome: 'Dario', peca: 'q', nivel: 'Avançado', grau: 5, texto: 'Quase não erra em tática. Exige plano e paciência.', cfg: { prof: 11, largura: 5, temp: 10 } },
    { id: 'caissa', nome: 'Caíssa', peca: 'k', nivel: 'Máximo', grau: 6, texto: 'Força total do motor. Serve para estudar, não para ganhar.', cfg: { ms: 700 } },
  ];
  PL.lanceDoRobo = async function (motor, robo, fen, acaso = Math.random) {
    const c = robo.cfg;
    if (!c.temp) return (await motor.analisar(fen, { ms: c.ms })).melhor;
    const g = new PL.Chess(fen), legais = g.moves({ verbose: true });
    if (legais.length === 1) return legais[0].lan;
    if (c.acaso && acaso() < c.acaso) return legais[Math.floor(acaso() * legais.length)].lan;
    const { linhas, melhor } = await motor.analisar(fen, { multipv: c.largura, prof: c.prof, ms: 1500 });
    if (!linhas.length) return melhor;
    const notas = linhas.map(l => {
      const m = legais.find(x => x.lan === l.uci);
      return { uci: l.uci, v: Math.max(-1500, Math.min(1500, l.valor)) + (c.ataque && m && /[+x]/.test(m.san) ? c.ataque : 0) };
    });
    const topo = Math.max(...notas.map(n => n.v));
    let soma = 0;
    for (const n of notas) soma += n.p = Math.exp((n.v - topo) / c.temp);
    let r = acaso() * soma;
    for (const n of notas) if ((r -= n.p) <= 0) return n.uci;
    return notas[0].uci;
  };
})(globalThis.PL ??= {});
