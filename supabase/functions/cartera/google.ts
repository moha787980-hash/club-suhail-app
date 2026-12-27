// La tarjeta para Google Wallet. No es un archivo, es un enlace: lleva dentro la tarjeta firmada, y Google la guarda en la cuenta del cliente cuando él dice que sí.
import { abre, type Bytes, firma, partido, secreto, texto, type Tienda } from "./comun.ts";

const b64 = (d: Bytes) => btoa(String.fromCharCode(...d)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

// Google pide que la tarjeta firmada no pase de 1.800 letras, y solo la firma ya son 342: va lo justo. Y que el nombre no pase de 20, para que se vea entero: se corta por palabras
const corto = (de: string) => /^.{1,20}(?= |$)|^.{20}/u.exec(de)![0];

export async function enlace(t: Tienda, n: string, de: string): Promise<string> {
  // En GOOGLE_CLAVE vale pegar entero el archivo .json que da Google, que ya trae el correo: así nadie tiene que buscar la clave en medio de un archivo
  const emisor = secreto("GOOGLE_EMISOR"), clave = abre("GOOGLE_CLAVE"), correo = /"client_email"\s*:\s*"([^"]+)"/.exec(secreto("GOOGLE_CLAVE"))?.[1] ?? secreto("GOOGLE_CORREO"), clase = `${emisor}.${t.ref}`;
  // Una tarjeta ya guardada en Google solo se cambia desde su API, no con otro enlace. Con un poco del nombre en su referencia, a quien le corrigen el nombre le sale el bueno al guardarla otra vez, y nadie puede guardar antes la de otro con un nombre de broma
  const ref = `${emisor}.${n}-${b64(new Uint8Array(await crypto.subtle.digest("SHA-256", texto(de)))).slice(0, 6)}`;
  const linea = (campo: string) => ({ oneItem: { item: { firstValue: { fields: [{ fieldPath: campo }] } } } });
  const carta = {
    iss: correo, aud: "google", typ: "savetowallet", iat: Math.floor(Date.now() / 1000), origins: [],
    payload: {
      // La primera vez que alguien guarda una, Google crea con esto el modelo de la tienda. Después, el logo, los colores y los textos se cambian en su consola
      loyaltyClasses: [{
        id: clase, issuerName: t.nombre, programName: t.tarjeta, hexBackgroundColor: t.tono, programLogo: { sourceUri: { uri: t.icono } }, reviewStatus: "UNDER_REVIEW",
        multipleDevicesAndHoldersAllowedStatus: "MULTIPLE_HOLDERS",   // la de plástico la pueden llevar dos de la misma casa
        textModulesData: [{ id: "uso", body: t.uso }],
        classTemplateInfo: { cardTemplateOverride: { cardRowTemplateInfos: [linea("object.accountName"), linea("class.textModulesData['uso']")] } },
      }],
      loyaltyObjects: [{ id: ref, classId: clase, state: "ACTIVE", ...(de ? { accountName: corto(de) } : {}), barcode: { type: t.codigo === "barras" ? "CODE_128" : "QR_CODE", value: n, alternateText: partido(n) } }],
    },
  };
  const firmado = `${b64(texto(JSON.stringify({ alg: "RS256", typ: "JWT" })))}.${b64(texto(JSON.stringify(carta)))}`;
  return `https://pay.google.com/gp/v/save/${firmado}.${b64(await firma("GOOGLE_CLAVE", clave, texto(firmado)))}`;
}
