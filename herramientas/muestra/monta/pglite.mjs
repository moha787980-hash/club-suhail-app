// De PGlite (Postgres hecho WebAssembly) solo va a la muestra lo que hace falta para abrir una base ya hecha:
// sus piezas de JavaScript, el motor (pglite.wasm) y, de sus 698 archivos de datos, los 17 que se usan.
import fs from 'node:fs'; import path from 'node:path'; import { lee } from './base.mjs';

const para = (t) => { throw new Error(t); };
const HACEN_FALTA = [
  /^\/pglite\/lib\/postgresql\/plpgsql\.so$/, /\/extension\/plpgsql/,                                  // el lenguaje de las funciones
  /\/timezone\/(Europe\/Madrid|UTC|GMT|Etc\/UTC|Etc\/GMT|posixrules)$/, /\/timezonesets\/Default$/,     // las horas
  /^\/pglite\/(bin\/|locale-a|password|pgstdin|pgstdout)/, /^\/home\/postgres\/\.pgpass$/,              // lo que mira al arrancar
];

export function ponPglite(pglite, destino) {
  // las piezas de JavaScript: index.js y las que van llamándose unas a otras
  const piezas = new Map(), trae = (f) => {
    if (piezas.has(f)) return; piezas.set(f, lee(`${pglite}/${f}`));
    for (const m of piezas.get(f).matchAll(/(?:from|import)\s*"\.\/([\w-]+\.js)"/g)) trae(m[1]);
  };
  trae('index.js');

  // la lista de archivos de datos está escrita dentro de una de ellas: se deja en los que hacen falta
  const LISTA = /\{files:\[(\{filename:"[^\]]*)\],remote_package_size:([\de.]+)\}/, conLista = [...piezas].find(([, t]) => LISTA.test(t));
  if (!conLista) para('No encuentro la lista de archivos de PGlite: ha cambiado su forma y hay que mirar monta/pglite.mjs');
  const [nombre, texto] = conLista, m = LISTA.exec(texto), datos = fs.readFileSync(pglite + '/pglite.data'), quedan = [], trozos = []; let n = 0, habia = 0;
  for (const [, f, a, b] of m[1].matchAll(/\{filename:"([^"]+)",start:([\de.]+),end:([\de.]+)\}/g)) {
    habia++; if (!HACEN_FALTA.some((r) => r.test(f))) continue;
    const x = datos.subarray(Number(a), Number(b)); quedan.push(`{filename:"${f}",start:${n},end:${n + x.length}}`); trozos.push(x); n += x.length;
  }
  if (!quedan.some((x) => x.includes('plpgsql.so')) || !quedan.some((x) => x.includes('Europe/Madrid'))) para('A PGlite le falta plpgsql o la hora de Madrid: mira monta/pglite.mjs');
  piezas.set(nombre, texto.replace(m[0], () => `{files:[${quedan.join(',')}],remote_package_size:${n}}`));

  fs.mkdirSync(destino, { recursive: true });
  for (const [f, t] of piezas) fs.writeFileSync(path.join(destino, f), t.replace(/\n?\/\/# sourceMappingURL=.*$/m, ''));
  fs.writeFileSync(destino + '/pglite.bin', Buffer.concat(trozos));                                     // es pglite.data con otro nombre: con .data podría no admitirse
  fs.copyFileSync(pglite + '/pglite.wasm', destino + '/pglite.wasm');
  fs.copyFileSync(path.dirname(pglite) + '/LICENSE', destino + '/licencia-pglite.txt');                 // es libre (Apache 2.0) y pide que su licencia vaya con ella
  return { piezas: piezas.size, archivos: [quedan.length, habia] };
}
