// Aberturas mais comuns, com a ideia de cada lado. A busca é por posição, então transposições também são reconhecidas.
(function (PL) {
  const LISTA = [
    ['e4', 'Abertura do Peão do Rei', 'ocupar o centro e abrir caminho para a dama e o bispo do rei', 'disputar o centro, com e5, ou atacá-lo pelo lado'],
    ['d4', 'Abertura do Peão da Dama', 'ocupar o centro com um peão já defendido pela dama', 'impedir que as brancas joguem também e4 com conforto'],
    ['c4', 'Abertura Inglesa', 'controlar d5 pelo flanco, sem expor o peão central', 'ocupar o centro com e5 ou espelhar com c5'],
    ['Nf3', 'Abertura Réti', 'desenvolver primeiro e só depois decidir quais peões ocupam o centro', 'ocupar o centro com d5 ou esperar com Cf6'],
    ['e4 e5', 'Jogo Aberto', 'atacar o peão de e5 e desenvolver com ganho de tempo', 'manter o peão de e5 e desenvolver no mesmo ritmo'],
    ['e4 e5 Nf3', 'Jogo Aberto', 'atacar e5 já no segundo lance e preparar o roque', 'defender e5 desenvolvendo, de preferência com Cc6'],
    ['e4 e5 Nf3 Nc6 Bc4', 'Abertura Italiana', 'apontar o bispo para f7, o ponto mais fraco ao lado do rei, e rocar cedo', 'desenvolver com Bc5 ou Cf6 e disputar o centro com d5 quando possível'],
    ['e4 e5 Nf3 Nc6 Bc4 Bc5', 'Italiana, Giuoco Piano', 'preparar c3 e d4 para tomar o centro', 'manter o bispo ativo em c5 e completar o desenvolvimento'],
    ['e4 e5 Nf3 Nc6 Bc4 Nf6', 'Italiana, Dois Cavalos', 'defender e4 com d3 ou atacar f7 com Cg5', 'contra-atacar e4 em vez de só defender'],
    ['e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5', 'Dois Cavalos, ataque a f7', 'atacar f7 com cavalo e bispo ao mesmo tempo', 'fechar a diagonal do bispo com d5, mesmo entregando um peão'],
    ['e4 e5 Nf3 Nc6 Bb5', 'Abertura Espanhola (Ruy López)', 'pressionar o cavalo que defende e5 e preparar o roque', 'questionar o bispo com a6 e sustentar o centro'],
    ['e4 e5 Nf3 Nc6 Bb5 a6', 'Espanhola, Defesa Morphy', 'manter a pressão recuando para a4 ou trocar em c6', 'obrigar o bispo a decidir e ganhar espaço na ala da dama'],
    ['e4 e5 Nf3 Nc6 d4', 'Abertura Escocesa', 'abrir o centro cedo e ganhar atividade', 'trocar em d4 e atacar o cavalo centralizado'],
    ['e4 e5 Nf3 Nf6', 'Defesa Petrov', 'aproveitar o centro aberto com d4 ou Cxe5', 'responder ao ataque a e5 atacando e4'],
    ['e4 e5 Nf3 d6', 'Defesa Philidor', 'ganhar espaço com d4', 'segurar e5 com solidez, aceitando menos espaço'],
    ['e4 e5 f4', 'Gambito do Rei', 'entregar o peão de f para abrir a coluna e dominar o centro', 'aceitar o peão ou contra-atacar com d5'],
    ['e4 e5 Nc3', 'Abertura Vienense', 'reforçar e4 e preparar f4', 'desenvolver com Cf6 e buscar d5'],
    ['e4 e5 Bc4', 'Abertura do Bispo', 'mirar f7 desde o segundo lance', 'desenvolver com Cf6, atacando e4'],
    ['e4 e5 Qh5', 'Ataque da Dama precoce', 'atacar e5 e sonhar com o mate em f7', 'defender com calma (Cc6 e depois g6) e ganhar tempo atacando a dama'],
    ['e4 c5', 'Defesa Siciliana', 'abrir o centro com d4 e atacar antes que as pretas se organizem', 'trocar o peão de c pelo de d e jogar pela coluna c'],
    ['e4 c5 Nf3 d6 d4 cxd4 Nxd4', 'Siciliana Aberta', 'usar a vantagem de espaço e desenvolvimento para atacar', 'pressionar pela coluna c e contra e4'],
    ['e4 c5 Nf3 Nc6 d4 cxd4 Nxd4', 'Siciliana Aberta', 'usar a vantagem de espaço e desenvolvimento para atacar', 'pressionar pela coluna c e contra d4'],
    ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'Siciliana Najdorf', 'desenvolver rápido e atacar no centro ou na ala do rei', 'controlar b5 e preparar b5 ou e5'],
    ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', 'Siciliana Dragão', 'rocar grande e avançar os peões da ala do rei', 'usar o bispo de g7 na grande diagonal'],
    ['e4 e6', 'Defesa Francesa', 'ocupar o centro com d4 e ganhar espaço', 'atacar o centro com d5 e depois c5'],
    ['e4 e6 d4 d5', 'Defesa Francesa', 'decidir entre avançar, trocar ou defender e4', 'pressionar d4 com c5 e resolver o bispo de casas claras'],
    ['e4 c6', 'Defesa Caro-Kann', 'ocupar o centro com d4', 'jogar d5 com apoio, sem trancar o bispo de c8'],
    ['e4 c6 d4 d5', 'Defesa Caro-Kann', 'decidir entre avançar, trocar ou defender e4', 'desenvolver o bispo de c8 antes de jogar e6'],
    ['e4 d5', 'Defesa Escandinava', 'capturar em d5 e ganhar tempo atacando a dama', 'abrir o centro já no primeiro lance'],
    ['e4 Nf6', 'Defesa Alekhine', 'avançar e5 e ganhar espaço', 'provocar o avanço dos peões para atacá-los depois'],
    ['e4 d6', 'Defesa Pirc', 'ocupar o centro com d4 e desenvolver', 'deixar as brancas ocuparem o centro e atacá-lo com as peças'],
    ['e4 g6', 'Defesa Moderna', 'ocupar o centro com d4 e desenvolver', 'pressionar o centro com o bispo em g7'],
    ['d4 d5', 'Jogo Fechado', 'pressionar d5 com c4', 'sustentar d5 e desenvolver'],
    ['d4 d5 c4', 'Gambito da Dama', 'oferecer o peão de c para desviar o defensor do centro', 'aceitar, sustentar com e6 ou sustentar com c6'],
    ['d4 d5 c4 e6', 'Gambito da Dama Recusado', 'pressionar d5 com Cc3 e Bg5', 'manter d5 firme e liberar o jogo com c5'],
    ['d4 d5 c4 c6', 'Defesa Eslava', 'pressionar d5 e preparar e4', 'manter d5 sem trancar o bispo de c8'],
    ['d4 d5 c4 dxc4', 'Gambito da Dama Aceito', 'recuperar o peão e dominar o centro com e4', 'usar o tempo ganho para desenvolver e jogar c5'],
    ['d4 d5 Bf4', 'Sistema Londres', 'montar uma estrutura sólida (e3, c3, Cf3) com o bispo já fora', 'atacar com c5 e Db6 antes que a estrutura fique pronta'],
    ['d4 d5 Nf3 Nf6 Bf4', 'Sistema Londres', 'montar uma estrutura sólida (e3, c3) com o bispo já fora', 'atacar com c5 e Db6 antes que a estrutura fique pronta'],
    ['d4 Nf6', 'Defesa Índia', 'ganhar espaço com c4', 'controlar e4 com o cavalo antes de definir os peões'],
    ['d4 Nf6 c4 g6', 'Defesa Índia do Rei', 'ocupar o centro com e4 e avançar na ala da dama', 'deixar o centro para as brancas e atacá-lo com e5 ou c5'],
    ['d4 Nf6 c4 g6 Nc3 d5', 'Defesa Grünfeld', 'construir um centro forte com e4', 'atacar esse centro com c5 e o bispo de g7'],
    ['d4 Nf6 c4 e6 Nc3 Bb4', 'Defesa Nimzo-Índia', 'conquistar o par de bispos ou o centro com e4', 'cravar o cavalo de c3 e controlar e4'],
    ['d4 Nf6 c4 e6 Nf3 b6', 'Defesa Índia da Dama', 'preparar e4 ou o fianqueto em g2', 'controlar e4 com o bispo em b7'],
    ['d4 f5', 'Defesa Holandesa', 'explorar o rei mais aberto com g3 e Bg2', 'controlar e4 e atacar na ala do rei'],
    ['c4 e5', 'Inglesa, Siciliana Invertida', 'jogar uma Siciliana com um tempo a mais', 'ocupar o centro e desenvolver rápido'],
  ];
  const chave = fen => fen.split(' ').slice(0, 3).join(' ');
  let mapa = null;
  function montar() {
    mapa = new Map();
    for (const [seq, nome, brancas, pretas] of LISTA) {
      const g = new PL.Chess();
      for (const s of seq.split(' ')) g.move(s);
      mapa.set(chave(g.fen()), { nome, brancas, pretas });
    }
  }
  PL.abertura = fen => { if (!mapa) montar(); return mapa.get(chave(fen)) || null; };
})(globalThis.PL ??= {});
