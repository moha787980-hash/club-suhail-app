// La tarjeta para Google Wallet. No es un archivo, es un enlace: lleva dentro la tarjeta firmada, y Google la guarda en la cuenta del cliente cuando él dice que sí.
import { abre, type Bytes, firma, partido, secreto, texto, type Tienda } from "./comun.ts";

const b64 = (d: Bytes) => btoa(String.fromCharCode(...d)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

// En GOOGLE_CLAVE vale pegar entero el archivo .json que da Google, que ya trae el correo: así nadie tiene que buscar la clave en medio de un archivo
function cuenta() {
  const pegado = secreto("GOOGLE_CLAVE"); if (pegado[0] !== "{") return { correo: secreto("GOOGLE_CORREO"), clave: abre("GOOGLE_CLAVE") };
  let j; try { j = JSON.parse(pegado); } catch { throw new Error("GOOGLE_CLAVE no está bien pegado: es el archivo .json entero, de la primera llave a la última"); }
  return { correo: String(j.client_email || secreto("GOOGLE_CORREO")), clave: abre("GOOGLE_CLAVE", String(j.private_key)) };
}

export async function enlace(t: Tienda, n: string, de: string): Promise<string> {
  const emisor = secreto("GOOGLE_EMISOR"), { correo, clave } = cuenta(), clase = `${emisor}.suhail-${t.ref}`;
  // Google no cambia una tarjeta que ya tiene. Con un poco del nombre en su referencia, quien lo corrige en la app y la guarda otra vez ve el bueno
  const ref = `${emisor}.${n}-${b64(new Uint8Array(await crypto.subtle.digest("SHA-256", texto(de)))).slice(0, 6)}`;
  const linea = (campo: string) => ({ oneItem: { item: { firstValue: { fields: [{ fieldPath: campo }] } } } });
  const carta = {
    iss: correo, aud: "google", typ: "savetowallet", iat: Math.floor(Date.now() / 1000), origins: [],
    payload: {
      // La primera vez que alguien guarda una, Google crea con esto el modelo de la tienda. Después, el logo, los colores y los textos se cambian en su consola
      loyaltyClasses: [{
        id: clase, issuerName: t.nombre, programName: "Tu tarjeta", accountNameLabel: "Nombre", reviewStatus: "UNDER_REVIEW", multipleDevicesAndHoldersAllowedStatus: "MULTIPLE_HOLDERS",
        hexBackgroundColor: t.tono, programLogo: { sourceUri: { uri: t.icono } }, textModulesData: [{ id: "uso", header: "Cómo se usa", body: t.uso }],
        classTemplateInfo: { cardTemplateOverride: { cardRowTemplateInfos: [linea("object.accountName"), linea("class.textModulesData['uso']")] } },
      }],
      loyaltyObjects: [{ id: ref, classId: clase, state: "ACTIVE", ...(de ? { accountName: de } : {}), barcode: { type: "QR_CODE", value: n, alternateText: partido(n) } }],
    },
  };
  const firmado = `${b64(texto(JSON.stringify({ alg: "RS256", typ: "JWT" })))}.${b64(texto(JSON.stringify(carta)))}`;
  return `https://pay.google.com/gp/v/save/${firmado}.${b64(await firma("GOOGLE_CLAVE", clave, texto(firmado)))}`;
}
