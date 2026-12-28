// Leitura da posição: ataques, trocas, garfos, cravadas, estrutura.
// Funções puras; tudo que o instrutor afirma sobre o tabuleiro sai daqui ou da linha do Stockfish.
(function (PL) {
  const VALOR = { p: 100, n: 300, b: 310, r: 500, q: 900, k: 10000 };
  const outra = c => (c === 'w' ? 'b' : 'w');
  const idx = s => s.charCodeAt(0) - 97 + 8 * (s.charCodeAt(1) - 49);
  const casa = i => String.fromCharCode(97 + (i % 8)) + (1 + (i >> 3));
  const col = i => i % 8, lin = i => i >> 3;
  const RETAS = [[1, 0], [-1, 0], [0, 1], [0, -1]], DIAGS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const SALTOS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  const direcoes = t => (t === 'b' ? DIAGS : t === 'r' ? RETAS : [...RETAS, ...DIAGS]);

  function ler(fen) {
    const [tab, vez] = fen.split(' ');
    const b = Array(64).fill(null);
    tab.split('/').forEach((linha, r) => {
      let f = 0;
      for (const ch of linha) {
        if (/\d/.test(ch)) f += Number(ch);
        else b[f++ + 8 * (7 - r)] = { t: ch.toLowerCase(), c: ch === ch.toLowerCase() ? 'b' : 'w' };
      }
    });
    return { b, vez };
  }

  // Casas atacadas pela peça em i (inclui casas ocupadas por peças da mesma cor: isso é defender).
  function alcance(b, i) {
    const p = b[i], res = [];
    if (!p) return res;
    const f = col(i), r = lin(i);
    const poe = (df, dr) => { const x = f + df, y = r + dr; if (x >= 0 && x < 8 && y >= 0 && y < 8) { res.push(x + 8 * y); return !b[x + 8 * y]; } return false; };
    if (p.t === 'p') { const d = p.c === 'w' ? 1 : -1; poe(-1, d); poe(1, d); }
    else if (p.t === 'n') SALTOS.forEach(([x, y]) => poe(x, y));
    else if (p.t === 'k') direcoes('q').forEach(([x, y]) => poe(x, y));
    else for (const [x, y] of direcoes(p.t)) for (let k = 1; poe(x * k, y * k); k++);
    return res;
  }

  function atacantes(b, alvo, cor) {
    const res = [];
    for (let i = 0; i < 64; i++) if (b[i]?.c === cor && i !== alvo && alcance(b, i).includes(alvo)) res.push(i);
    return res;
  }
  const rei = (b, cor) => b.findIndex(p => p && p.t === 'k' && p.c === cor);
  function mover(b, de, para, promo) {
    const n = b.slice(), p = n[de];
    // en passant: peão anda na diagonal para casa vazia
    if (p.t === 'p' && col(de) !== col(para) && !n[para]) n[col(para) + 8 * lin(de)] = null;
    if (p.t === 'k' && Math.abs(col(de) - col(para)) === 2) {
      const l = 8 * lin(de), curto = col(para) === 6;
      n[l + (curto ? 5 : 3)] = n[l + (curto ? 7 : 0)]; n[l + (curto ? 7 : 0)] = null;
    }
    n[para] = promo ? { t: promo, c: p.c } : p; n[de] = null;
    return n;
  }
  // Capturas possíveis em "alvo" sem deixar o próprio rei em xeque, da peça mais barata à mais cara.
  function capturadores(b, alvo, cor) {
    return atacantes(b, alvo, cor)
      .filter(i => { const n = mover(b, i, alvo), k = rei(n, cor); return k < 0 || !atacantes(n, k, outra(cor)).length; })
      .sort((x, y) => VALOR[b[x].t] - VALOR[b[y].t]);
  }
  // Avaliação estática de trocas: quanto "cor" ganha, no mínimo, capturando em "alvo".
  function trocas(b, alvo, cor) {
    if (!b[alvo]) return 0;
    const [de] = capturadores(b, alvo, cor);
    if (de === undefined) return 0;
    return Math.max(0, VALOR[b[alvo].t] - trocas(mover(b, de, alvo), alvo, outra(cor)));
  }
  function ganhoDaCaptura(b, de, para, promo) {
    const p = b[de], vit = b[para] || (p.t === 'p' && col(de) !== col(para) ? { t: 'p' } : null);
    return (vit ? VALOR[vit.t] : 0) + (promo ? VALOR[promo] - 100 : 0) - trocas(mover(b, de, para, promo), para, outra(p.c));
  }

  function virarVez(fen) {
    const p = fen.split(' ');
    p[1] = outra(p[1]); p[3] = '-';
    return p.join(' ');
  }
  function abrir(fen) { try { return new PL.Chess(fen); } catch { return null; } }
  function emXeque(fen) { return !!abrir(fen)?.inCheck(); }

  // Capturas que ganham material para "cor", como se fosse a vez dela.
  function capturasBoas(fen, cor) {
    const vez = fen.split(' ')[1];
    if (vez !== cor && emXeque(fen)) return [];
    const g = abrir(vez === cor ? fen : virarVez(fen));
    if (!g) return [];
    const { b } = ler(fen), res = [];
    for (const m of g.moves({ verbose: true })) if (m.captured) {
      const ganho = ganhoDaCaptura(b, idx(m.from), idx(m.to), m.promotion);
      if (ganho >= 80) res.push({ uci: m.lan, san: m.san, de: m.from, para: m.to, alvo: m.captured, peca: m.piece, ganho });
    }
    return res.sort((x, y) => y.ganho - x.ganho);
  }
  // Peças de "cor" que o outro lado captura com lucro.
  function emPerigo(fen, cor) {
    const vistos = new Map();
    for (const c of capturasBoas(fen, outra(cor))) if (!vistos.has(c.para)) vistos.set(c.para, c);
    return [...vistos.values()];
  }
  function semDefesa(fen, cor) {
    const { b } = ler(fen);
    return b.flatMap((p, i) => (p && p.c === cor && p.t !== 'k' && !atacantes(b, i, cor).length ? [{ casa: casa(i), t: p.t }] : []));
  }
  function forcantes(fen) {
    const ms = abrir(fen)?.moves({ verbose: true }) || [];
    return { xeques: ms.filter(m => /[+#]/.test(m.san)), capturas: ms.filter(m => m.captured), total: ms.length };
  }

  function material(b) {
    let v = 0;
    for (const p of b) if (p && p.t !== 'k') v += (p.c === 'w' ? 1 : -1) * VALOR[p.t];
    return v;
  }

  // Percorre a linha do motor até a poeira baixar e conta o que cada lado capturou.
  function saldoDaLinha(fen, pv, max = 9) {
    const g = abrir(fen);
    if (!g) return { net: 0, meu: [], dele: [], lances: [] };
    const cor = g.turn(), meu = [], dele = [], lances = [];
    let melhor = { net: 0, meu: [], dele: [], lances: [] }, net = 0;
    for (let i = 0; i < Math.min(pv.length, max); i++) {
      let m;
      try { m = g.move({ from: pv[i].slice(0, 2), to: pv[i].slice(2, 4), promotion: pv[i][4] }); } catch { break; }
      lances.push(m);
      if (m.captured) { (m.color === cor ? meu : dele).push(m.captured); net += (m.color === cor ? 1 : -1) * VALOR[m.captured]; }
      if (m.promotion) net += (m.color === cor ? 1 : -1) * (VALOR[m.promotion] - 100);
      // posição calma: ninguém em xeque e nenhuma captura lucrativa para quem joga
      const quieto = !g.inCheck() && !capturasBoas(g.fen(), g.turn()).length && !(pv[i + 1] && g.get(pv[i + 1].slice(2, 4)));
      if (quieto || g.isGameOver()) melhor = { net, meu: [...meu], dele: [...dele], lances: [...lances], promo: lances.some(x => x.promotion && x.color === cor), mate: g.isCheckmate() };
    }
    return melhor;
  }

  // Alvos valiosos atacados pela peça na casa i.
  function alvos(b, i) {
    const p = b[i];
    if (!p) return [];
    return alcance(b, i).filter(j => b[j] && b[j].c !== p.c).filter(j => {
      const v = b[j];
      if (v.t === 'k') return true;
      if (VALOR[v.t] > VALOR[p.t] + 50) return true;
      return ganhoDaCaptura(b, i, j) >= 80;
    }).map(casa);
  }
  function segura(b, i) { return trocas(b, i, outra(b[i].c)) < 80; }

  // Alinhamentos: peça de linha -> peça inimiga -> peça inimiga atrás dela.
  function alinhamentos(b, cor) {
    const res = [];
    b.forEach((p, i) => {
      if (!p || p.c !== cor || !'brq'.includes(p.t)) return;
      for (const [x, y] of direcoes(p.t)) {
        const vistos = [];
        for (let k = 1; vistos.length < 2; k++) {
          const f = col(i) + x * k, r = lin(i) + y * k;
          if (f < 0 || f > 7 || r < 0 || r > 7) break;
          const q = b[f + 8 * r];
          if (q) { if (q.c === cor) break; vistos.push(f + 8 * r); }
        }
        if (vistos.length < 2) continue;
        const [a, z] = vistos, A = b[a], Z = b[z];
        if (A.t === 'p') continue;
        if (Z.t === 'k' || (Z.t === 'q' && VALOR[A.t] < 900 && p.t !== 'q')) res.push({ tipo: 'cravada', de: casa(i), frente: casa(a), atras: casa(z), tf: A.t, ta: Z.t });
        else if ((A.t === 'k' || (A.t === 'q' && p.t !== 'q')) && Z.t !== 'p' && (VALOR[Z.t] > VALOR[p.t] || !atacantes(b, z, Z.c).length)) res.push({ tipo: 'espeto', de: casa(i), frente: casa(a), atras: casa(z), tf: A.t, ta: Z.t });
      }
    });
    return res;
  }

  function peaoPassado(b, i) {
    const p = b[i];
    if (!p || p.t !== 'p') return false;
    const d = p.c === 'w' ? 1 : -1;
    for (let r = lin(i) + d; r >= 0 && r < 8; r += d) for (const f of [col(i) - 1, col(i), col(i) + 1]) {
      const q = f >= 0 && f < 8 ? b[f + 8 * r] : null;
      if (q && q.t === 'p' && q.c !== p.c) return false;
    }
    return true;
  }
  function coluna(b, f, cor) {
    let meus = 0, deles = 0;
    for (let r = 0; r < 8; r++) { const p = b[f + 8 * r]; if (p?.t === 'p') p.c === cor ? meus++ : deles++; }
    return meus ? 'fechada' : deles ? 'semiaberta' : 'aberta';
  }
  function zonaDoRei(b, cor) {
    const k = rei(b, cor), res = [];
    if (k < 0) return res;
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const f = col(k) + x, r = lin(k) + y; if (f >= 0 && f < 8 && r >= 0 && r < 8) res.push(f + 8 * r); }
    return res;
  }
  // Peças (sem peões e rei) de "cor" que alcançam a vizinhança do rei adversário.
  function pressaoNoRei(b, cor) {
    const zona = zonaDoRei(b, outra(cor));
    return b.flatMap((p, i) => (p && p.c === cor && !'pk'.includes(p.t) && alcance(b, i).some(j => zona.includes(j)) ? [{ casa: casa(i), t: p.t }] : []));
  }
  function naoDesenvolvidas(b, cor) {
    const r = cor === 'w' ? 0 : 56;
    return [[1, 'n'], [2, 'b'], [5, 'b'], [6, 'n']].filter(([f, t]) => b[r + f]?.t === t && b[r + f].c === cor).map(([f, t]) => ({ casa: casa(r + f), t }));
  }
  function fase(b) {
    const pecas = b.filter(p => p && !'pk'.includes(p.t));
    const peso = pecas.reduce((a, p) => a + VALOR[p.t], 0);
    if (peso <= 2700) return 'final';
    return naoDesenvolvidas(b, 'w').length + naoDesenvolvidas(b, 'b').length >= 3 ? 'abertura' : 'meio-jogo';
  }
  function mobilidade(b, i) { const c = b[i].c; return alcance(b, i).filter(j => b[j]?.c !== c).length; }
  function piorPeca(b, cor) {
    const res = b.flatMap((p, i) => (p && p.c === cor && 'nbr'.includes(p.t) ? [{ casa: casa(i), t: p.t, casas: mobilidade(b, i) }] : []));
    return res.sort((x, y) => x.casas - y.casas || (x.t === 'r') - (y.t === 'r'))[0] || null;
  }

  Object.assign(PL, { VALOR, tatica: { outra, idx, casa, col, lin, ler, alcance, atacantes, mover, trocas, ganhoDaCaptura, virarVez, abrir, emXeque, capturasBoas, emPerigo, semDefesa, forcantes, material, saldoDaLinha, alvos, segura, alinhamentos, peaoPassado, coluna, pressaoNoRei, naoDesenvolvidas, fase, mobilidade, piorPeca, rei } });
})(globalThis.PL ??= {});
