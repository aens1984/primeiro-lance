// Monta instrutor/dist/Primeiro-Lance-Instrutor.html: um arquivo só, com o Stockfish embutido, que abre sem internet.
const fs = require('fs'), path = require('path');
const ler = (...p) => fs.readFileSync(path.join(__dirname, ...p), 'utf8');
const seguro = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const licenca = '/*!\n' + ler('..', 'work', 'chess-LICENSE.txt').replace(/\*\//g, '* /') + '\n*/\n';
const chess = licenca + '(function () { const exports = {};\n' + ler('..', 'work', 'chess.cjs').replace(/\/\/# sourceMappingURL.*/, '') + '\n(globalThis.PL ??= {}).Chess = exports.Chess; })();';
const motor = ler('vendor', 'stockfish-19-lite-single.js');
const wasm = fs.readFileSync(path.join(__dirname, 'vendor', 'stockfish-19-lite-single.wasm')).toString('base64');
const ativos = 'globalThis.PL.ativos = { js: ' + JSON.stringify(motor).replace(/</g, '\\u003c') + ', wasm: "' + wasm + '" };';
// O som das peças é o mesmo do aplicativo: classe PieceSound com a amostra de madeira embutida.
const som = ler('..', 'work', 'board-sound.js').replace('/*PIECE_SOUND_WAV*/', fs.readFileSync(path.join(__dirname, '..', 'work', 'board-sound.wav')).toString('base64'));
const modulos = som + '\n' + ['pecas', 'tatica', 'aberturas', 'motor', 'instrutor', 'robos', 'app'].map(m => ler('src', m + '.js')).join('\n');
const html = ler('src', 'index.html')
  .replace('/*CSS*/', () => ler('src', 'estilo.css'))
  .replace('/*CHESS*/', () => seguro(chess))
  .replace('/*ATIVOS*/', () => ativos)
  .replace('/*MODULOS*/', () => seguro(modulos));
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'Primeiro-Lance-Instrutor.html'), html);
console.log('Criado instrutor/dist/Primeiro-Lance-Instrutor.html (' + (html.length / 1e6).toFixed(1) + ' MB)');
