/* QR de la tarjeta, hecho aquí mismo (sin librerías ni internet).
   Versión 1 (21×21 cuadros, los más grandes posibles) con la mayor corrección de errores que quepa:
   se lee aunque la pantalla esté rayada o con reflejos. Dentro va solo el número de la tarjeta,
   el mismo del código de barras: el lector de la caja lo escribe igual que al pasar la de plástico. */
function codigoQR(texto) {
  const AN = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  texto = String(texto);
  const bits = [], mete = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); };
  if (/^\d+$/.test(texto)) {
    mete(1, 4); mete(texto.length, 10);
    for (let i = 0; i < texto.length; i += 3) { const g = texto.substr(i, 3); mete(+g, [0, 4, 7, 10][g.length]); }
  } else if ([...texto].every((c) => AN.includes(c))) {
    mete(2, 4); mete(texto.length, 9);
    for (let i = 0; i < texto.length; i += 2) {
      if (i + 1 < texto.length) mete(AN.indexOf(texto[i]) * 45 + AN.indexOf(texto[i + 1]), 11); else mete(AN.indexOf(texto[i]), 6);
    }
  } else throw new Error('Texto no válido para el QR');
  // nivel: [datos, corrección, bits de formato]  ·  de más a menos resistente: H, Q, M, L
  const nivel = [[9, 17, 2], [13, 13, 3], [16, 10, 0], [19, 7, 1]].find((n) => bits.length <= n[0] * 8);
  if (!nivel) throw new Error('Texto demasiado largo para el QR');
  const [nd, nc, fmt] = nivel;
  for (let i = 0; i < 4 && bits.length < nd * 8; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const dat = []; for (let i = 0; i < bits.length; i += 8) dat.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let r = 0; dat.length < nd; r ^= 1) dat.push(r ? 0x11 : 0xEC);
  // Reed-Solomon en GF(256)
  const ex = new Array(512), lg = new Array(256);
  for (let i = 0, x = 1; i < 255; i++) { ex[i] = ex[i + 255] = x; lg[x] = i; x <<= 1; if (x & 256) x ^= 0x11D; }
  const mul = (a, b) => (a && b ? ex[lg[a] + lg[b]] : 0);
  let gen = [1]; for (let i = 0; i < nc; i++) { const g = new Array(gen.length + 1).fill(0); gen.forEach((c, j) => { g[j] ^= c; g[j + 1] ^= mul(c, ex[i]); }); gen = g; }
  const res = dat.concat(new Array(nc).fill(0));
  for (let i = 0; i < nd; i++) { const c = res[i]; if (c) gen.forEach((g, j) => { res[i + j] ^= mul(g, c); }); }
  const todo = dat.concat(res.slice(nd)), flujo = todo.flatMap((b) => [7, 6, 5, 4, 3, 2, 1, 0].map((k) => (b >> k) & 1));
  // dibujo fijo: tres esquinas, líneas de guía y hueco del formato
  const N = 21, base = Array.from({ length: N }, () => new Array(N).fill(null));
  for (const [f, c] of [[0, 0], [0, 14], [14, 0]]) for (let y = -1; y < 8; y++) for (let x = -1; x < 8; x++) {
    const Y = f + y, X = c + x; if (Y < 0 || X < 0 || Y >= N || X >= N) continue;
    base[Y][X] = x >= 0 && x < 7 && y >= 0 && y < 7 && (x === 0 || x === 6 || y === 0 || y === 6 || (x > 1 && x < 5 && y > 1 && y < 5)) ? 1 : 0;
  }
  for (let i = 8; i < 13; i++) base[6][i] = base[i][6] = (i + 1) % 2;
  const FMT = [[[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]],
    [[20, 8], [19, 8], [18, 8], [17, 8], [16, 8], [15, 8], [14, 8], [8, 13], [8, 14], [8, 15], [8, 16], [8, 17], [8, 18], [8, 19], [8, 20]]];
  FMT.flat().forEach(([y, x]) => { base[y][x] = 0; }); base[13][8] = 1;
  const MASC = [(y, x) => (y + x) % 2, (y) => y % 2, (y, x) => x % 3, (y, x) => (y + x) % 3, (y, x) => ((y >> 1) + Math.floor(x / 3)) % 2,
    (y, x) => (y * x) % 2 + (y * x) % 3, (y, x) => ((y * x) % 2 + (y * x) % 3) % 2, (y, x) => ((y + x) % 2 + (y * x) % 3) % 2];
  const hace = (m) => {
    const q = base.map((f) => f.slice()); let k = 0;
    for (let c = N - 1, sube = true; c > 0; c -= 2, sube = !sube) {
      if (c === 6) c--;
      for (let i = 0; i < N; i++) { const y = sube ? N - 1 - i : i; for (const x of [c, c - 1]) if (base[y][x] === null) q[y][x] = (flujo[k++] || 0) ^ (MASC[m](y, x) === 0 ? 1 : 0); }
    }
    let v = (fmt << 3) | m, r = v << 10; for (let i = 14; i >= 10; i--) if ((r >> i) & 1) r ^= 0x537 << (i - 10);
    v = ((v << 10) | r) ^ 0x5412;
    FMT.forEach((l) => l.forEach(([y, x], i) => { q[y][x] = (v >> (14 - i)) & 1; }));
    return q;
  };
  const nota = (q) => {
    let p = 0; const T = q[0].map((_, x) => q.map((f) => f[x]));
    for (const L of q.concat(T)) {
      for (let i = 0, n = 1; i < N; i++, n++) if (i === N - 1 || L[i] !== L[i + 1]) { if (n >= 5) p += n - 2; n = 0; }
      const s = L.join(''); for (const pat of ['10111010000', '00001011101']) for (let i = s.indexOf(pat); i >= 0; i = s.indexOf(pat, i + 1)) p += 40;
    }
    for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) if (q[y][x] === q[y][x + 1] && q[y][x] === q[y + 1][x] && q[y][x] === q[y + 1][x + 1]) p += 3;
    return p + Math.floor(Math.abs(q.flat().reduce((a, b) => a + b, 0) / (N * N) - .5) * 20) * 10;
  };
  return MASC.map((_, m) => hace(m)).reduce((a, b) => (nota(b) < nota(a) ? b : a));
}
function codigoQRSVG(texto) {
  const q = codigoQR(texto), n = q.length + 8; let d = '';
  q.forEach((f, y) => { for (let x = 0; x < f.length; x++) if (f[x]) { let w = 1; while (f[x + w]) w++; d += `M${x + 4} ${y + 4}h${w}v1h-${w}z`; x += w; } });
  return `<svg viewBox="0 0 ${n} ${n}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" role="img" aria-label="Código QR de tu tarjeta"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path fill="#000" d="${d}"/></svg>`;
}
if (typeof module !== 'undefined') module.exports = { codigoQR, codigoQRSVG };
