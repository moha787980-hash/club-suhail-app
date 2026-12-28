// Prepara la app de una tienda en salida/<tienda>: su web, su nombre, sus iconos y el proyecto de Android o de iPhone.
// Uso: node preparar.mjs supermercado|kebab android|ios     VERSION=12 pone el número de versión
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
// «sobra» es lo que solo usa la otra tienda y «fotos», cómo empiezan las suyas que están sueltas en img/: cada app lleva lo de su tienda y nada más
const APPS = {
  supermercado: { appId: 'es.suhail.club', nombre: 'Supermercado Suhail', corto: 'Súper Suhail', pagina: 'index.html', color: '#FFFFFF', barra: 'LIGHT', sobra: ['kebab.html', 'css/pedir.css', 'js/pedir.js', 'js/catalogo.js', 'js/lector', 'img/k'], fotos: /^(k-|kebab|hamburguesa|patatas|alitas|tacos|carta-|logo-kebab|icon-kebab|rubik)/ },
  kebab: { appId: 'es.suhail.kebab', nombre: 'Kebab Suhail', corto: 'Kebab Suhail', pagina: 'kebab.html', color: '#FFFFFF', barra: 'LIGHT', camara: true, sobra: ['js/compra.js', 'img/ofertas'], fotos: /^(aceite|bissara|cuscus|datil|kurupi|lattafa|manta|ollas|perfume|playadito|polvorones|verdeflor|zumo|tienda-|puerta-|logo-super|compartir|icon-\d|mont)/ },
};
const [tienda, sistema = 'android'] = process.argv.slice(2), a = APPS[tienda];
if (!a || !['android', 'ios'].includes(sistema)) throw new Error('Uso: node preparar.mjs supermercado|kebab android|ios');
const aqui = import.meta.dirname, dir = path.join(aqui, 'salida', tienda), www = path.join(dir, 'www'), version = Math.max(1, parseInt(process.env.VERSION || '1', 10));
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
fs.cpSync(path.join(aqui, '../web'), www, { recursive: true });
if (a.pagina !== 'index.html') fs.renameSync(path.join(www, a.pagina), path.join(www, 'index.html'));
// la caja y la gestión no van en la app de los clientes; el service worker tampoco, porque la app ya lo lleva todo dentro. Las páginas legales se abren en clubsuhail.com
for (const f of [...fs.readdirSync(www).filter((x) => /^(ayuda|privacidad|condiciones|borrar-cuenta)-/.test(x)), 'admin.html', 'caja.html', 'css/caja.css', 'css/gestion.css', 'js/comandas.js', 'js/gestion.js', 'sw.js', 'manifest.webmanifest', 'kebab.webmanifest', 'gestion.webmanifest', 'css/club.css', 'css/tema.css', ...a.sobra,
  ...fs.readdirSync(path.join(www, 'img')).filter((x) => a.fotos.test(x) || /^icon-gestion/.test(x)).map((x) => 'img/' + x)]) fs.rmSync(path.join(www, f), { recursive: true, force: true });
// si la página carga algo de lo que se acaba de quitar, la app no arrancaría: mejor que se pare aquí
for (const [, f] of fs.readFileSync(path.join(www, 'index.html'), 'utf8').matchAll(/(?:src|href)="((?:js|css)\/[^"?#]+)/g)) if (!fs.existsSync(path.join(www, f))) throw new Error(`La página carga ${f}, y está en lo que se le quita a esta app`);
const cambia = (f, fn) => { const p = path.join(dir, f), t = fs.readFileSync(p, 'utf8'), n = fn(t); if (n === t) throw new Error('No se ha podido cambiar ' + f); fs.writeFileSync(p, n); };
cambia('www/index.html', (t) => t.replace(/<link rel="manifest"[^>]*>/, ''));
// en Android la página no se mete debajo de la hora ni de los botones del móvil: cada versión lo hace a su manera y se taparían
if (sistema === 'android') cambia('www/index.html', (t) => t.replace(',viewport-fit=cover', ''));
fs.copyFileSync(path.join(aqui, 'package.json'), path.join(dir, 'package.json'));
fs.symlinkSync(path.join(aqui, 'node_modules'), path.join(dir, 'node_modules'));
fs.cpSync(path.join(aqui, 'iconos', tienda), path.join(dir, 'assets'), { recursive: true });
fs.writeFileSync(path.join(dir, 'capacitor.config.json'), JSON.stringify({
  appId: a.appId, appName: a.corto, webDir: 'www', server: { androidScheme: 'https' }, backgroundColor: '#FFFFFF',
  plugins: { SplashScreen: { launchShowDuration: 0, backgroundColor: a.color, showSpinner: false }, StatusBar: { style: a.barra, backgroundColor: a.color, overlaysWebView: false }, SystemBars: { style: a.barra } },
}, null, 2));
const npx = (...x) => execFileSync('npx', ['--no-install', ...x], { cwd: dir, stdio: 'inherit', env: { ...process.env, CI: '1' } });
npx('cap', 'add', sistema);
npx('capacitor-assets', 'generate', '--' + sistema);
if (sistema === 'android') {
  cambia('android/app/build.gradle', (t) => t.replace(/versionCode \d+/, 'versionCode ' + version).replace(/versionName "[^"]*"/, `versionName "2.${version}"`));
  // siempre en claro, también con el móvil en modo oscuro: si no, la hora y la batería salen en negro sobre negro
  cambia('android/app/src/main/res/values/styles.xml', (t) => t.replace('Theme.AppCompat.DayNight.NoActionBar">', 'Theme.AppCompat.Light.NoActionBar">\n        <item name="android:windowBackground">@android:color/white</item>'));
  // sin copia de seguridad: la sesión de un cliente no debe pasar a otro móvil
  cambia('android/app/src/main/AndroidManifest.xml', (t) => t.replace('android:allowBackup="true"', 'android:allowBackup="false"')
    .replace('</manifest>', a.camara ? '    <!-- Escanear la tarjeta de plástico -->\n    <uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>' : '</manifest>'));
} else {
  // solo iPhone, con su número de versión y en español: si la app dice que es inglesa, el teclado y los menús del iPhone salen en inglés dentro de ella
  cambia('ios/App/App.xcodeproj/project.pbxproj', (t) => t.replace(/TARGETED_DEVICE_FAMILY = "1,2"/g, 'TARGETED_DEVICE_FAMILY = 1').replace(/CURRENT_PROJECT_VERSION = \d+/g, 'CURRENT_PROJECT_VERSION = ' + version).replace(/MARKETING_VERSION = [\d.]+/g, `MARKETING_VERSION = 2.${version}`).replace('developmentRegion = en', 'developmentRegion = es').replace(/(knownRegions = \(\s*)en,/, '$1es,'));
  // solo usa el candado de siempre de las webs (https): dicho aquí, Apple no lo pregunta en cada versión
  cambia('ios/App/App/Info.plist', (t) => t.replace(/(<key>CFBundleDevelopmentRegion<\/key>\s*<string>)en/, '$1es').replace('<dict>', '<dict>\n\t<key>CFBundleLocalizations</key>\n\t<array><string>es</string></array>\n\t<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>'));
  if (a.camara) cambia('ios/App/App/Info.plist', (t) => t.replace('<dict>', '<dict>\n\t<key>NSCameraUsageDescription</key>\n\t<string>Kebab Suhail usa la cámara para leer el QR de tu tarjeta.</string>'));
}
console.log(`${a.nombre}: proyecto listo en app-movil/salida/${tienda}/${sistema}`);
