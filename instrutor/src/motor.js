// Conversa com o Stockfish (protocolo UCI) dentro de um Web Worker. Uma análise por vez, em fila.
(function (PL) {
  class Motor {
    constructor(porta) { // porta: { enviar(texto), aoReceber(fn) }
      this.porta = porta; this.fila = Promise.resolve(); this.atual = null;
      this.pronto = new Promise((ok, erro) => { this._ok = ok; this._erro = erro; });
      porta.aoReceber(l => this._linha(String(l)));
      porta.enviar('uci');
    }
    falhar(e) { this._erro(e); if (this.atual) { const a = this.atual; this.atual = null; a.erro(e); } }
    _linha(l) {
      if (l.startsWith('uciok')) { this.porta.enviar('setoption name Hash value 32'); this.porta.enviar('isready'); return; }
      if (l.startsWith('readyok')) { this._ok(); return; }
      const a = this.atual;
      if (!a) return;
      if (l.startsWith('info ') && l.includes(' pv ') && !/ (lower|upper)bound /.test(l)) {
        const n = k => Number(l.match(new RegExp(' ' + k + ' (-?\\d+)'))?.[1]);
        const prof = n('depth'), i = n('multipv') || 1;
        const mate = / score mate /.test(l) ? n('score mate') : null;
        (a.porProf[prof] ??= [])[i - 1] = { mate, cp: mate === null ? n('score cp') : null, pv: l.split(' pv ')[1].trim().split(/\s+/), prof };
      } else if (l.startsWith('bestmove')) {
        this.atual = null;
        const profs = Object.keys(a.porProf).map(Number).sort((x, y) => y - x);
        const cheia = q => a.porProf[q].filter(Boolean).length;
        const max = Math.max(0, ...profs.map(cheia));
        const p = profs.find(q => cheia(q) === max);
        const linhas = p === undefined ? [] : a.porProf[p].filter(Boolean).map(x => ({ ...x, uci: x.pv[0], valor: PL.valor(x) })).sort((x, y) => y.valor - x.valor);
        a.ok({ fen: a.fen, linhas, prof: p || 0, melhor: l.split(' ')[1] });
      }
    }
    analisar(fen, { multipv = 1, ms = 700, prof } = {}) {
      const tarefa = async () => {
        await this.pronto;
        return new Promise((ok, erro) => {
          this.atual = { fen, ok, erro, porProf: {} };
          const e = t => this.porta.enviar(t);
          e('setoption name MultiPV value ' + multipv);
          e('position fen ' + fen);
          e('go' + (prof ? ' depth ' + prof : '') + (ms ? ' movetime ' + ms : ''));
        });
      };
      const r = this.fila.then(tarefa);
      this.fila = r.catch(() => {});
      return r;
    }
    parar() { if (this.atual) this.porta.enviar('stop'); }
  }
  // Valor único em centésimos de peão, com mate no extremo.
  PL.valor = x => (x.mate === null || x.mate === undefined ? x.cp : x.mate > 0 ? 20000 - x.mate * 10 : -20000 - x.mate * 10);
  // Chance de vitória em %, pela curva usada publicamente pelo Lichess.
  PL.chance = v => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, v)))) - 1);
  PL.Motor = Motor;
})(globalThis.PL ??= {});
