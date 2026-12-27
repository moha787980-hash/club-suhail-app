// El pase de Apple Wallet: un zip con lo que dice la tarjeta (pass.json), sus imágenes, la huella de cada archivo (manifest.json) y la firma de esas huellas (signature).
// Quien guarda otra vez el mismo número no se queda con dos tarjetas: la nueva sustituye a la vieja, porque el número es el de serie
import { abre, type Bytes, firma, partido, RSA, secreto, texto, type Tienda } from "./comun.ts";
import { IMAGENES } from "./imagenes.ts";

const junta = (...p: ArrayLike<number>[]): Bytes => { const r = new Uint8Array(p.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of p) { r.set(x, i); i += x.length; } return r; };
const huella = async (como: string, d: Bytes) => new Uint8Array(await crypto.subtle.digest(como, d));

// Safari olvida la cuenta a los 7 días sin abrir la app: por detrás, la tarjeta dice cómo volver a entrar, igual que la foto. Con 4 cifras solo entra quien tiene una de la app o del Kebab (app_vincular)
const entrar = (n: string) => /^(962[5-9]|963)/.test(n) ? `Si tienes cuenta: tu teléfono y estas 4 cifras, ${n.slice(-4)}.` : "Pide un código en caja.";

export async function pase(t: Tienda, n: string, de: string): Promise<Bytes> {
  const tipo = secreto("APPLE_PASS_TIPO"), equipo = secreto("APPLE_EQUIPO"), codigo = (cual: string) => ({ format: "PKBarcodeFormat" + cual, message: n, messageEncoding: "iso-8859-1", altText: partido(n) });
  const pass = {
    formatVersion: 1, passTypeIdentifier: tipo, teamIdentifier: equipo, serialNumber: n, organizationName: t.nombre, description: `Tarjeta de ${t.nombre}`,
    backgroundColor: t.fondo, foregroundColor: t.letra, labelColor: t.letra,
    barcodes: [...(t.codigo === "barras" ? [codigo("Code128")] : []), codigo("QR")],   // sale el primero que sepa pintar: el reloj de Apple no sabe hacer barras
    storeCard: {
      primaryFields: [de ? { key: "nombre", label: "Nombre", value: de } : { key: "nombre", value: "Tu tarjeta" }],   // la de plástico que se lleva en el móvil no tiene nombre
      secondaryFields: [{ key: "uso", label: "Cómo se usa", value: t.uso }],
      backFields: [{ key: "detras", label: "Cómo se usa", value: t.uso + "." }, { key: "entrar", label: "Para volver a entrar en la app", value: entrar(n) }, { key: "app", label: "La app", value: t.app }, { key: "legal", label: "Condiciones y privacidad", value: t.legal.join("\n") }],
    },
  };
  const archivos: [string, Bytes][] = [["pass.json", texto(JSON.stringify(pass))], ...Object.entries(IMAGENES[t.ref]).map(([k, v]): [string, Bytes] => [k, abre(k, v)])];
  const huellas: Record<string, string> = {}; for (const [k, d] of archivos) huellas[k] = [...await huella("SHA-1", d)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const manifiesto = texto(JSON.stringify(huellas));
  return zip([...archivos, ["manifest.json", manifiesto], ["signature", await sello(manifiesto, tipo, equipo)]]);
}

// ---------- la firma: PKCS#7 separada, con SHA-256, la hora y los dos certificados. Es lo mismo que hace «openssl smime -sign» (tests/test_cartera.py lo compara byte a byte) ----------
// Cada pieza lleva delante qué es y cuánto ocupa
const pieza = (que: number, ...dentro: ArrayLike<number>[]) => { const d = junta(...dentro), l: number[] = []; for (let x = d.length; x; x >>= 8) l.unshift(x & 255); return junta([que, ...(d.length < 128 ? [d.length] : [128 | l.length, ...l])], d); };
function piezas(x: Bytes): Bytes[] {   // las que hay dentro de otra
  const mide = (i: number) => { let largo = x[i + 1], c = i + 2; if (largo > 127) { let k = largo - 128; largo = 0; while (k--) largo = largo * 256 + x[c++]; } return [c, c + largo]; };
  const r: Bytes[] = []; let [i, fin] = mide(0); while (i < fin) { const f = mide(i)[1]; r.push(x.slice(i, f)); i = f; } return r;
}
const oid = (hex: string) => pieza(6, hex.match(/../g)!.map((b) => parseInt(b, 16))), lista = (...p: ArrayLike<number>[]) => pieza(0x30, ...p), grupo = (...p: ArrayLike<number>[]) => pieza(0x31, ...p);
const DATOS = oid("2a864886f70d010701"), FIRMADO = oid("2a864886f70d010702"), QUE = oid("2a864886f70d010903"), RESUMEN = oid("2a864886f70d010904"), HORA = oid("2a864886f70d010905");
const UNO = [2, 1, 1], NADA = [5, 0], SHA256 = lista(oid("608648016503040201"), NADA), CON_RSA = lista(oid("2a864886f70d010101"), NADA);

// Del certificado: su número, quién lo firma, hasta cuándo vale, de quién es y su clave pública. Lo primero puede ser la versión, que no se usa
const mira = (cert: Bytes) => { const p = piezas(piezas(cert)[0] ?? cert); if (p[0]?.[0] === 0xa0) p.shift(); const [serie, , emisor, vale, sujeto, publica] = p; return { serie, emisor, vale, sujeto, publica }; };
const letras = (x: Bytes) => String.fromCharCode(...x);
// Un nombre, escrito para leerlo y sin mirar con qué tipo de letra está guardado por dentro: el mismo puede venir de dos maneras
const dice = (x?: Bytes) => x && piezas(x).flatMap((g) => piezas(g)).flatMap((p) => piezas(p).slice(1)).map((v) => letras(v.slice(2))).join(", ");

async function sello(datos: Bytes, tipo: string, equipo: string): Promise<Bytes> {
  const cert = abre("APPLE_CERTIFICADO"), wwdr = abre("APPLE_WWDR"), clave = abre("APPLE_CLAVE"), c = mira(cert);
  if (!c.publica) throw new Error("APPLE_CERTIFICADO no es un certificado");
  // Con algo cambiado el iPhone solo dice que no puede abrir la tarjeta. Aquí se mira antes, y queda escrito en el registro qué hay que arreglar
  if (![tipo, equipo].every((x) => letras(c.sujeto).includes(x))) throw new Error("APPLE_CERTIFICADO es de otro pase o de otro equipo: no lleva APPLE_PASS_TIPO y APPLE_EQUIPO");
  if (dice(c.emisor) !== dice(mira(wwdr).sujeto)) throw new Error(`APPLE_WWDR no es el que firma nuestro certificado. Hace falta el de «${dice(c.emisor)}»`);
  const h = letras(piezas(c.vale)[1].slice(2)).padStart(15, "20"), hasta = `${h.slice(0, 4)}-${h.slice(4, 6)}-${h.slice(6, 8)}`; // viene con dos cifras de año (261231…) o con cuatro
  if (hasta < new Date().toISOString().slice(0, 10)) throw new Error(`El certificado de Apple caducó el ${hasta}: hay que pedir otro (LEEME.md)`);
  const hora = new Date().toISOString().replace(/\.\d+|[-:T]/g, "").slice(2);
  const firmado = [lista(QUE, grupo(DATOS)), lista(HORA, grupo(pieza(0x17, texto(hora)))), lista(RESUMEN, grupo(pieza(4, await huella("SHA-256", datos))))]; // en este orden: de la más corta a la más larga
  const f = await firma("APPLE_CLAVE", clave, grupo(...firmado));
  if (!await crypto.subtle.verify(RSA, await crypto.subtle.importKey("spki", c.publica, RSA, false, ["verify"]), f, grupo(...firmado))) throw new Error("APPLE_CLAVE no es la de APPLE_CERTIFICADO");
  const quien = lista(UNO, lista(c.emisor, c.serie), SHA256, pieza(0xa0, ...firmado), CON_RSA, pieza(4, f));
  return lista(FIRMADO, pieza(0xa0, lista(UNO, grupo(SHA256), lista(DATOS), pieza(0xa0, wwdr, cert), grupo(quien))));
}

// ---------- el zip, sin comprimir: las imágenes ya vienen comprimidas ----------
const TABLA = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 8; k--;) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = (d: Bytes) => { let c = ~0; for (const b of d) c = TABLA[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };
const dos = (n: number) => [n & 255, (n >> 8) & 255], cuatro = (n: number) => [...dos(n), ...dos(n >>> 16)];
function zip(archivos: [string, Bytes][]): Bytes {
  const dentro: Bytes[] = [], indice: Bytes[] = []; let i = 0;
  for (const [k, d] of archivos) {
    const ficha = junta([20, 0, 0, 0, 0, 0, 0, 0, 33, 0], cuatro(crc(d)), cuatro(d.length), cuatro(d.length), dos(k.length), [0, 0]), uno = junta([80, 75, 3, 4], ficha, texto(k), d);
    dentro.push(uno); indice.push(junta([80, 75, 1, 2, 20, 0], ficha, new Uint8Array(10), cuatro(i), texto(k))); i += uno.length;
  }
  const f = junta(...indice); return junta(...dentro, f, [80, 75, 5, 6, 0, 0, 0, 0], dos(archivos.length), dos(archivos.length), cuatro(f.length), cuatro(i), [0, 0]);
}
