/* Recorrido entero en un navegador de verdad: las dos apps, la caja y la gestión, contra la base de pruebas.
   Lo normal es `sh tests/todo.sh` (todas) o `sh tests/todo.sh kebab gestion` (solo esas): cada una con su base y su servidor.
   A mano:  sh tests/reset_db.sh && psql -h /tmp -p 5499 -U postgres -d club -q -f tests/demo.sql
            python3 tests/mock_supabase.py &        (deja el servidor en http://localhost:8787)
            node tests/test_apps.js kebab           (necesita Playwright; sin nombre las pasa todas, una detrás de otra)
   Cada archivo de tests/apps trae las suyas: lo que exporta con su nombre es una prueba. `--lista` dice los nombres. */
const fs = require('fs'), path = require('path'), D = path.join(__dirname, 'apps'), pide = process.argv.slice(2);
const partes = Object.assign({}, ...fs.readdirSync(D).filter((f) => f.endsWith('.js') && f !== 'comun.js').sort().map((f) => require(path.join(D, f))));
if (pide[0] === '--lista') { console.log(Object.keys(partes).join(' ')); process.exit(0); }
const { check, abre, cierra } = require('./apps/comun');
(async () => {
  const mal = pide.filter((n) => !partes[n]); if (mal.length) { console.log('  FALLO no hay ninguna prueba que se llame ' + mal.join(', ')); process.exit(1); }
  await abre(); for (const n of pide.length ? pide : Object.keys(partes)) await partes[n]().catch((e) => check(n + ': el recorrido llega al final', false, String(e.stack || e).slice(0, 700)));
  await cierra();
})();
