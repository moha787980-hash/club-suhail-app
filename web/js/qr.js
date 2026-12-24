/* Código QR con el número de la tarjeta, para lectores que no leen las barras (como los de algunos kioscos).
   Hasta 17 cifras, o hasta 10 letras mayúsculas y cifras (los códigos de premio): es el QR más pequeño (21 × 21) con la corrección de errores más alta, así se lee aunque la pantalla brille. */
function codigoQRSVG(code) {
  const letras = !/^\d{1,17}$/.test(code), AZ = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (letras && !/^[0-9A-Z]{1,10}$/.test(code)) return '';
  const N = 21, bits = [], mete = (v, n) => { while (n--) bits.push(v >> n & 1); };
  // datos: modo numérico, cuántas cifras, las cifras de tres en tres, y relleno hasta 9 bytes
  mete(letras ? 2 : 1, 4); mete(code.length, letras ? 9 : 10);
  if (letras) for (let i = 0; i < code.length; i += 2) { const a = AZ.indexOf(code[i]); i + 1 < code.length ? mete(a * 45 + AZ.indexOf(code[i + 1]), 11) : mete(a, 6); }
  else for (let i = 0; i < code.length; i += 3) { const s = code.substr(i, 3); mete(+s, [0, 4, 7, 10][s.length]); }
  mete(0, Math.min(4, 72 - bits.length)); while (bits.length % 8) bits.push(0);
  const d = []; for (let i = 0; i < bits.length; i += 8) d.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let r = 0xEC; d.length < 9; r ^= 0xEC ^ 0x11) d.push(r);
  // corrección de errores (Reed-Solomon, 17 bytes)
  const por = (a, b) => { let p = 0; for (; b; b >>= 1) { if (b & 1) p ^= a; a = a << 1 ^ (a & 128 ? 0x11D : 0); } return p; };
  let g = [1]; for (let i = 0, a = 1; i < 17; i++, a = por(a, 2)) { const n = [...g, 0]; g.forEach((x, j) => n[j + 1] ^= por(x, a)); g = n; }
  const resto = [...d, ...Array(17).fill(0)]; for (let i = 0; i < 9; i++) { const f = resto[i]; g.forEach((x, j) => resto[i + j] ^= por(x, f)); }
  const todo = []; for (const b of [...d, ...resto.slice(9)]) for (let i = 7; i >= 0; i--) todo.push(b >> i & 1);
  // dibujo fijo: las tres esquinas, las líneas de puntos y el formato (corrección alta, máscara 0)
  const m = Array.from({ length: N }, () => Array(N).fill(null));
  for (const [y, x] of [[0, 0], [0, 14], [14, 0]]) for (let i = -1; i < 8; i++) for (let j = -1; j < 8; j++) if (m[y + i] && x + j >= 0 && x + j < N) {
    const k = Math.max(Math.abs(i - 3), Math.abs(j - 3)); m[y + i][x + j] = k === 4 || k === 2 ? 0 : 1; }
  for (let i = 8; i < 13; i++) m[6][i] = m[i][6] = i % 2 ? 0 : 1;
  const F = '001011010001001'; m[13][8] = 1;
  for (let i = 0; i < 15; i++) {
    const v = +F[i];
    if (i < 8) m[8][i < 6 ? i : i + 1] = v; else m[i < 9 ? 7 : 14 - i][8] = v;
    if (i < 7) m[20 - i][8] = v; else m[8][i + 6] = v;
  }
  // los datos suben y bajan en zigzag, de derecha a izquierda
  let p = 0; for (let x = 20, sube = true; x > 0; x -= 2, sube = !sube) { if (x === 6) x--;
    for (let k = 0; k < N; k++) for (const c of [x, x - 1]) { const y = sube ? 20 - k : k; if (m[y][c] === null) m[y][c] = todo[p++] ^ ((y + c) % 2 ? 0 : 1); } }
  let r = ''; m.forEach((f, y) => f.forEach((v, x) => { if (v) r += `M${x + 4} ${y + 4}h1v1h-1z`; }));
  return `<svg viewBox="0 0 29 29" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" role="img" aria-label="Código QR ${code}"><path fill="#fff" d="M0 0h29v29H0z"/><path fill="#111" d="${r}"/></svg>`;
}
