// Prepara la app de una tienda en salida/<tienda>: su web, su nombre, sus iconos y el proyecto de Android o de iPhone.
// Uso: node preparar.mjs supermercado|kebab android|ios     VERSION=12 pone el número de versión
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const APPS = {
  supermercado: { appId: 'es.suhail.club', nombre: 'Supermercado Suhail', corto: 'Súper Suhail', pagina: 'index.html', color: '#FFFFFF', barra: 'LIGHT', sobra: ['kebab.html', 'js/lector', 'img/logo-kebab.webp', 'img/lobster.woff2', 'img/barlow.woff2'] },
  kebab: { appId: 'es.suhail.kebab', nombre: 'Kebab Suhail', corto: 'Kebab Suhail', pagina: 'kebab.html', color: '#FFFFFF', barra: 'LIGHT', camara: true, sobra: ['img/ofertas', 'img/logo-super.webp'] },
};
const [tienda, sistema = 'android'] = process.argv.slice(2), a = APPS[tienda];
if (!a || !['android', 'ios'].includes(sistema)) throw new Error('Uso: node preparar.mjs supermercado|kebab android|ios');
const aqui = import.meta.dirname, dir = path.join(aqui, 'salida', tienda), www = path.join(dir, 'www'), version = Math.max(1, parseInt(process.env.VERSION || '1', 10));
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
fs.cpSync(path.join(aqui, '../web'), www, { recursive: true });
if (a.pagina !== 'index.html') fs.renameSync(path.join(www, a.pagina), path.join(www, 'index.html'));
// la caja y la gestión no van en la app de los clientes; el service worker tampoco, porque la app ya lo lleva todo dentro. Las páginas legales se abren en clubsuhail.com
for (const f of [...fs.readdirSync(www).filter((x) => /^(ayuda|privacidad|condiciones|borrar-cuenta)-/.test(x)), 'admin.html', 'caja.html', 'sw.js', 'manifest.webmanifest', 'kebab.webmanifest', 'gestion.webmanifest', 'img/icon-gestion-192.png', 'img/icon-gestion-512.png', 'css/club.css', 'css/tema.css', ...a.sobra]) fs.rmSync(path.join(www, f), { recursive: true, force: true });
const h = path.join(www, 'index.html'); fs.writeFileSync(h, fs.readFileSync(h, 'utf8').replace(/<link rel="manifest"[^>]*>/, ''));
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
const cambia = (f, fn) => { const p = path.join(dir, f), t = fs.readFileSync(p, 'utf8'), n = fn(t); if (n === t) throw new Error('No se ha podido cambiar ' + f); fs.writeFileSync(p, n); };
if (sistema === 'android') {
  cambia('android/app/build.gradle', (t) => t.replace(/versionCode \d+/, 'versionCode ' + version).replace(/versionName "[^"]*"/, `versionName "2.${version}"`));
  // sin copia de seguridad: la sesión de un cliente no debe pasar a otro móvil
  cambia('android/app/src/main/AndroidManifest.xml', (t) => t.replace('android:allowBackup="true"', 'android:allowBackup="false"')
    .replace('</manifest>', a.camara ? '    <!-- Escanear la tarjeta de plástico -->\n    <uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>' : '</manifest>'));
} else {
  cambia('ios/App/App.xcodeproj/project.pbxproj', (t) => t.replace(/TARGETED_DEVICE_FAMILY = "1,2"/g, 'TARGETED_DEVICE_FAMILY = 1')); // solo iPhone
  if (a.camara) cambia('ios/App/App/Info.plist', (t) => t.replace('<dict>', '<dict>\n\t<key>NSCameraUsageDescription</key>\n\t<string>Kebab Suhail usa la cámara para leer el QR de tu tarjeta.</string>'));
}
console.log(`${a.nombre}: proyecto listo en app-movil/salida/${tienda}/${sistema}`);
