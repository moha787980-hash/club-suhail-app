// Lo que la muestra necesita y no va en el proyecto, y dónde se deja lo montado. Todo se puede cambiar con variables:
//   PGLITE=/otra/carpeta/package node herramientas/muestra/monta.mjs kebab
const S = process.env.TRABAJO || '/tmp/claude-0/s/566842426030/scratchpad', de = (variable, f) => process.env[variable] || `${S}/${f}`;
module.exports = {
  pglite: de('PGLITE', 'pglite/package'),              // Postgres hecho WebAssembly: «npm pack @electric-sql/pglite@0.6.4», abierto
  caja: de('CAJA', 'caja146/caja-suhail.html'),        // la caja de la tienda, la 14.6. Lleva claves: no puede estar en un repositorio público
  letras: de('LETRAS', 'demo/letras'),                 // sus letras, que son libres: fontsource-…-6.0.0/package/files
  salida: de('SALIDA', 'demo2'),                       // aquí quedan sitio-kebab, sitio-super y capturas
};
