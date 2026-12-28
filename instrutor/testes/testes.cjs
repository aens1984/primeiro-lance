// node instrutor/testes/testes.cjs
const assert = require('assert'), { PL, criarMotor } = require('./preparar.cjs'), T = PL.tatica;
let n = 0;
const teste = async (nome, fn) => { await fn(); n++; console.log('ok  ' + nome); };
const depoisDe = seq => { const g = new PL.Chess(); for (const s of seq.split(' ')) g.move(s); return g; };
const textos = r => r.map(x => x.texto).join(' ');
(async () => {
  const motor = criarMotor();
  try {
    await teste('trocas: peça defendida por peão não é presa fácil', () => {
      const { b } = T.ler('4k3/8/3p4/4n3/8/8/4R3/4K3 w - - 0 1');
      assert(T.ganhoDaCaptura(b, T.idx('e2'), T.idx('e5')) < 0);
      const l = T.ler('4k3/8/8/4n3/8/8/4R3/4K3 w - - 0 1').b;
      assert.equal(T.ganhoDaCaptura(l, T.idx('e2'), T.idx('e5')), 300);
    });
    await teste('trocas: atacante cravado no rei não conta', () => {
      // o cavalo de e3 está cravado pela torre de e8, logo o peão de d5 não cai
      assert.equal(T.capturasBoas('4r1k1/8/8/3p4/8/4N3/8/4K3 w - - 0 1', 'w').length, 0);
    });
    await teste('en passant e roque no tabuleiro interno batem com chess.js', () => {
      for (const [fen, uci] of [['4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', 'e5d6'], ['4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'e1c1'], ['4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'e1g1']]) {
        const n = T.mover(T.ler(fen).b, T.idx(uci.slice(0, 2)), T.idx(uci.slice(2)));
        assert.deepEqual(n, T.ler(PL.jogar(fen, uci).fen).b);
      }
    });
    await teste('todas as aberturas da lista são sequências legais e reconhecidas', () => {
      assert.equal(PL.abertura(depoisDe('e4 c5').fen()).nome, 'Defesa Siciliana');
      assert.equal(PL.abertura(depoisDe('Nf3 d5 d4 Nf6 c4').fen()), null);
      assert.equal(PL.abertura(depoisDe('d4 Nf6 Nf3 d5 Bf4').fen()).nome, 'Sistema Londres');
    });
    await teste('lances e casas são lidos por extenso', () => {
      const f = PL.falado;
      assert.equal(f('**Cbxd7+**'), 'cavalo de bê captura em dê sete, xeque');
      assert.equal(f('**exd5**'), 'peão de é captura em dê cinco');
      assert.equal(f('**a1=D#**'), 'peão em á um, promovendo a dama, xeque-mate');
      assert.equal(f('**O-O-O**'), 'roque grande');
      assert.equal(f('Defende d4 e e5.'), 'Defende dê quatro e é cinco.');
      assert.equal(f('defender com Cc6'), 'defender com cavalo em cê seis');
      assert.equal(f('Ganha uma torre na sequência: 1. Ce7+ Rf8 2. Cxc8.'), 'Ganha uma torre na sequência.');
      PL.notacao = 'en'; assert.equal(f('**Rxe5**, com Tb1'), 'torre captura em é cinco, com torre em bê um'); PL.notacao = 'pt';
    });
    await teste('garfo é nomeado', async () => {
      const fen = '2r3k1/5ppp/8/3N4/8/8/5PPP/6K1 w - - 0 1';
      const a = await motor.analisar(fen, { multipv: 3, ms: 400 });
      assert.equal(a.linhas[0].uci, 'd5e7');
      const t = textos(PL.razoes({ fen, uci: 'd5e7', pv: a.linhas[0].pv, valor: a.linhas[0].valor, aluno: 'w' }));
      assert.match(t, /ataque duplo/); assert.match(t, /Ganha uma torre/);
    });
    await teste('cravada é nomeada', () => {
      const g = depoisDe('d4 d5 c4 e6 Nc3 Nf6 Bg5'), h = g.history({ verbose: true }).pop();
      assert.doesNotMatch(textos(PL.razoes({ fen: h.before, uci: h.lan, valor: 0, aluno: 'b' })), /undefined/);
      const f = '4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1';
      assert.match(textos(PL.razoes({ fen: f, uci: 'f1b5', valor: 100, aluno: 'w' })), /Crava o cavalo adversário de c6 contra o rei/);
    });
    await teste('mate do pastor: ameaça detectada, e ignorá-la é erro grave', async () => {
      const g = depoisDe('e4 e5 Bc4 Nc6 Qh5'), fen = g.fen();
      const a = await motor.analisar(fen, { multipv: 4, ms: 500 });
      const am = await PL.lerAmeaca(motor, fen, a.linhas[0].valor);
      assert(am.real); assert.equal(am.san, 'Qxf7#');
      const j = PL.jogar(fen, 'g8f6'), d = await motor.analisar(j.fen, { multipv: 2, ms: 300 });
      assert.equal(PL.classificar(PL.perdaDoLance(a, 'g8f6', d), false).nome, 'Erro grave');
      const p = PL.porQuePior({ fen, uci: 'g8f6', antes: a, depois: d, aluno: 'b', ameaca: am });
      assert.match(p.texto, /Dxf7#.*mate em 1/);
      const m = a.linhas[0];
      assert.match(textos(PL.razoes({ fen, uci: m.uci, pv: m.pv, valor: m.valor, aluno: 'b', ameaca: am })), /ameaça/i);
    });
    await teste('peça entregue é explicada', async () => {
      const fen = depoisDe('e4 e5 Nf3 d6').fen(), a = await motor.analisar(fen, { multipv: 4, ms: 400 });
      const j = PL.jogar(fen, 'f3e5'), d = await motor.analisar(j.fen, { multipv: 2, ms: 300 });
      const p = PL.porQuePior({ fen, uci: 'f3e5', antes: a, depois: d, aluno: 'w' });
      assert.match(p.texto, /dxe5/); assert.equal(p.tema, 'solta');
    });
    await teste('robôs só fazem lances legais e o mais forte vence o mais fraco', async () => {
      const g = new PL.Chess(), [nico] = PL.ROBOS, vera = PL.ROBOS[3];
      while (!g.isGameOver() && g.moveNumber() < 120) {
        const u = await PL.lanceDoRobo(motor, g.turn() === 'w' ? nico : vera, g.fen());
        g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      }
      assert(g.isCheckmate() && g.turn() === 'w', 'resultado inesperado: ' + g.pgn());
    });
    await teste('partida inteira: textos sem buracos em toda posição', async () => {
      const g = new PL.Chess();
      let ant = null;
      while (!g.isGameOver() && g.moveNumber() < 45) {
        const fen = g.fen(), aluno = g.turn(), a = await motor.analisar(fen, { multipv: 3, ms: 60 }), t = a.linhas[0];
        const am = await PL.lerAmeaca(motor, fen, t.valor, 40);
        const saida = [textos(PL.razoes({ fen, uci: t.uci, pv: t.pv, valor: t.valor, mate: t.mate, aluno, anterior: ant, ameaca: am?.real ? am : null })), PL.planoDoAdversario(am, aluno) || '', PL.estrategia(fen, T.outra(aluno), { aluno }, PL.abertura(fen)).join(' '), JSON.stringify(PL.roteiro(fen, aluno, am))].filter(Boolean).join(' ');
        assert.doesNotMatch(saida, /undefined|null|NaN|\bem \./, fen + '\n' + saida);
        assert(saida.length > 40);
        const u = await PL.lanceDoRobo(motor, PL.ROBOS[g.moveNumber() % 3], fen);
        ant = g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      }
    });
    console.log('\n' + n + ' testes passaram');
  } finally { motor.fechar(); }
})().catch(e => { console.error(e); process.exit(1); });
