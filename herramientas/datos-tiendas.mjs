// Crea web/js/tiendas.js (lo que enseña la app sin conexión) y supabase/migrations/005_carta_y_tiendas.sql
// (lo mismo en la base, que es lo que manda y se puede cambiar sin sacar otra versión de la app).
// Uso: node herramientas/datos-tiendas.mjs [carpeta de la web]   (la carpeta hace falta la primera vez y para poner al día las carnes,
// los pasillos, sus fotos y el WhatsApp: la web es privada, así que eso no se sube aquí; ver .gitignore)
import fs from 'node:fs';
import path from 'node:path';
const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const kebab = JSON.parse(fs.readFileSync(path.join(raiz, 'herramientas/carta-kebab.json'), 'utf8'));
const origen = process.argv[2];
const fichero = path.join(raiz, 'herramientas/tiendas.json');
if (origen) {
  const carne = JSON.parse(fs.readFileSync(path.join(origen, 'data/carniceria.json'), 'utf8'));
  const superm = JSON.parse(fs.readFileSync(path.join(origen, 'data/supermercado.json'), 'utf8'));
  const negocios = JSON.parse(fs.readFileSync(path.join(origen, 'data/negocios.json'), 'utf8'));
  const whatsapp = { carniceria: negocios.carniceria.whatsapp, supermercado: negocios.supermercado.whatsapp };
  if (!Object.values(whatsapp).every((n) => /^34\d{9}$/.test(n))) throw new Error('Falta el WhatsApp de las tiendas en la web');
  // ancho que se copia: las portadas a pantalla completa, los pasillos grandes y los cortes en cuadricula (movil de 3x)
  const PORTADAS = { 'portada-chuleton': 1122, 'shawarma-pollo': 1280, 'super-alimentacion': 1280, 'shawarma-ternera': 960 };
  const fotos = new Set(Object.keys(PORTADAS));
  const p = carne.particulares, visibles = p.piezas.filter((x) => x.visible && x.foto);
  const cats = p.categorias.filter((c) => c.visible).map((c) => ({
    nombre: c.nombre,
    piezas: visibles.filter((x) => x.categoria === c.nombre).map((x) => { fotos.add(x.foto); return x.unidad ? [x.nombre, x.foto, x.unidad] : [x.nombre, x.foto]; }),
  })).filter((c) => c.piezas.length);
  const nombres = new Set(cats.flatMap((c) => c.piezas.map((x) => x[0])));
  const platos = p.platos.map((x) => ({ nombre: x.nombre, foto: x.foto, carnes: x.carnes.filter((n) => nombres.has(n)) })).filter((x) => x.carnes.length > 1);
  platos.forEach((x) => fotos.add(x.foto));
  const lista = superm.pasillos || Object.values(superm).find((v) => Array.isArray(v) && v[0]?.productos);
  const pasillos = lista.map((x) => { fotos.add(x.foto); return { nombre: x.nombre, foto: x.foto, productos: x.productos }; });
  for (const f of fotos) {
    const tam = [PORTADAS[f], f.startsWith('super-') ? 960 : 640, 564, 420, 400].filter(Boolean);
    const de = tam.map((t) => path.join(origen, `public/img/carniceria/${f}-${t}.webp`)).find((r) => fs.existsSync(r));
    if (!de) throw new Error('Falta la foto ' + f);
    fs.copyFileSync(de, path.join(raiz, `web/img/t/${f}.webp`));
  }
  fs.writeFileSync(fichero, JSON.stringify({ whatsapp, carnes: cats, platos, pasillos }, null, 1) + '\n');
}
if (!fs.existsSync(fichero)) throw new Error('Falta herramientas/tiendas.json. Créalo así: node herramientas/datos-tiendas.mjs <carpeta de la web>');
const t = JSON.parse(fs.readFileSync(fichero, 'utf8'));
const datos = {
  carniceria: { nombre: 'Carnicería Suhail', direccion: 'C/ Marbella 51, frente al Ayuntamiento', horario: 'Todos los días, de 9:00 a 21:00', whatsapp: t.whatsapp.carniceria, foto: 'img/t/portada-chuleton.webp', corto: 'Elige tus cortes y encarga', carnes: t.carnes, platos: t.platos },
  kebab: { nombre: 'Kebab Suhail', direccion: 'C/ Jacinto Benavente 10', telefono: '952 198 304', foto: 'img/t/shawarma-pollo.webp', corto: 'Mira la carta y pide', menu: kebab },
  supermercado: { nombre: 'Supermercado Suhail', direccion: 'Av. Conde San Isidro 47', horario: 'De 10:00 a 20:00', telefono: '952 58 72 92', whatsapp: t.whatsapp.supermercado, foto: 'img/t/super-alimentacion.webp', corto: 'Ofertas y puntos del Club', pasillos: t.pasillos },
};
fs.writeFileSync(path.join(raiz, 'web/js/tiendas.js'), '/* Creado por herramientas/datos-tiendas.mjs. No lo cambies a mano. */\nwindow.TIENDAS=' + JSON.stringify(datos) + ';\n');
const q = (o) => "'" + (typeof o === 'string' ? o : JSON.stringify(o)).replace(/'/g, "''") + "'";
fs.writeFileSync(path.join(raiz, 'supabase/migrations/005_carta_y_tiendas.sql'), `-- BORRADOR: sin probar. No aplicar en producción todavía.
-- Creado por herramientas/datos-tiendas.mjs: carta del kebab y carnicería abierta en la app.
update negocios set menu = ${q(kebab)}::jsonb where id = 'kebab';
update negocios set estado = 'activo', horario = coalesce(horario, ${q(datos.carniceria.horario)}) where id = 'carniceria' and estado = 'proximamente';
update negocios set descripcion = 'Carne fresca de calidad, cortada al momento. Encarga tus cortes desde la app.' where id = 'carniceria' and descripcion like '%Muy pronto%';
update negocios set horario = coalesce(horario, ${q(datos.supermercado.horario)}) where id = 'supermercado';
`);
console.log('carnes', t.carnes.reduce((n, c) => n + c.piezas.length, 0), '· pasillos', t.pasillos.length, '· carta', kebab.reduce((n, s) => n + (s.filas || []).length, 0));
