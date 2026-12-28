// Carrega os módulos no Node e liga o mesmo Stockfish usado no navegador.
const path = require('path'), { spawn } = require('child_process');
globalThis.PL = { Chess: require('../../work/chess.cjs').Chess };
for (const f of ['tatica', 'aberturas', 'motor', 'instrutor', 'robos', 'voz']) require('../src/' + f + '.js');
module.exports.PL = globalThis.PL;
module.exports.criarMotor = () => {
  const p = spawn(process.execPath, [path.join(__dirname, '../vendor/stockfish-19-lite-single.js')], { cwd: path.join(__dirname, '../vendor') });
  let fn = () => {}, resto = '';
  p.stdout.on('data', d => { const l = (resto + d).split('\n'); resto = l.pop(); l.forEach(x => fn(x)); });
  const m = new PL.Motor({ enviar: t => p.stdin.write(t + '\n'), aoReceber: f => (fn = f) });
  m.fechar = () => p.kill();
  return m;
};
