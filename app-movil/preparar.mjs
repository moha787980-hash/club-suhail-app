// Prepara la app de una tienda en salida/<tienda>: su web, su nombre, sus iconos y el proyecto de Android o de iPhone.
// Uso: node preparar.mjs supermercado|kebab android|ios     VERSION=12 pone el número de versión     FICHA=1.0, la versión que espera la ficha de la App Store
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
// «sobra» es lo que solo usa la otra tienda y «fotos», cómo empiezan las suyas que están sueltas en img/: cada app lleva lo de su tienda y nada más. «corto» es el nombre de debajo del icono: se tiene que parecer al de la ficha, que Apple lo mira (2.3.8)
const APPS = {
  supermercado: { appId: 'es.suhail.club', compras: true, nombre: 'Club Suhail Supermercado', corto: 'Club Suhail', pagina: 'index.html', color: '#FFFFFF', barra: 'LIGHT', sobra: ['kebab.html', 'css/pedir.css', 'js/pedir.js', 'js/catalogo.js', 'js/lector', 'img/k'], fotos: /^(k-|kebab|hamburguesa|patatas|alitas|tacos|carta-|logo-kebab|icon-kebab|rubik)/ },
  kebab: { appId: 'es.suhail.kebab', nombre: 'Kebab Suhail', corto: 'Kebab Suhail', pagina: 'kebab.html', color: '#FFFFFF', barra: 'LIGHT', camara: true, sobra: ['js/compra.js', 'img/ofertas'], fotos: /^(aceite|bissara|cuscus|datil|kurupi|lattafa|manta|ollas|perfume|playadito|polvorones|verdeflor|zumo|tienda-|puerta-|logo-super|compartir|icon-\d|mont)/ },
};
// Lo que recoge la app, para el manifiesto de privacidad de Apple: [dato, va unido al cliente, para qué]. Dice lo mismo que web/privacidad-<tienda>.html y que las respuestas de APP-STORE.md: si cambia uno, cambian los tres
const DATOS = [
  ['Name', true, 'AppFunctionality'], ['PhoneNumber', true, 'AppFunctionality', 'DeveloperAdvertising'], // con el teléfono se entra; las ofertas por WhatsApp, solo a quien las acepta
  ['UserID', true, 'AppFunctionality'], // el número de su tarjeta, que es con lo que se suman los puntos
  ['PurchaseHistory', true, 'AppFunctionality', 'ProductPersonalization'], // sus tickets, y los cupones de quien lleva un mes sin venir. En el Kebab las compras las sabe el kiosco, no la app
  ['OtherDataTypes', true, 'AppFunctionality', 'ProductPersonalization'], // día y mes de cumpleaños, si lo quiere dar
  ['DeviceID', true, 'AppFunctionality'], // dirección IP y tipo de móvil, para proteger las cuentas
  ['ProductInteraction', false, 'Analytics'], // cuántas veces se ve cada oferta, sin saber quién
];
const [tienda, sistema = 'android'] = process.argv.slice(2), a = APPS[tienda];
if (!a || !['android', 'ios'].includes(sistema)) throw new Error('Uso: node preparar.mjs supermercado|kebab android|ios');
const aqui = import.meta.dirname, dir = path.join(aqui, 'salida', tienda), www = path.join(dir, 'www'), version = Math.max(1, parseInt(process.env.VERSION || '1', 10)), ficha = process.env.FICHA || '2.' + version;
if (!/^\d+(\.\d+){0,2}$/.test(ficha)) throw new Error('FICHA tiene que ser un número de versión, como 1.0');
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
fs.cpSync(path.join(aqui, '../web'), www, { recursive: true });
if (a.pagina !== 'index.html') fs.renameSync(path.join(www, a.pagina), path.join(www, 'index.html'));
// la caja y la gestión no van en la app de los clientes; el service worker tampoco, porque la app ya lo lleva todo dentro; ni la foto que sale al mandar el enlace, ni el permiso para la app de Google Play (.well-known), que son de la web. Las páginas legales se abren en clubsuhail.com
for (const f of [...fs.readdirSync(www).filter((x) => /^(ayuda|privacidad|condiciones|borrar-cuenta)-/.test(x)), '.well-known', 'admin.html', 'caja.html', 'css/caja.css', 'css/gestion.css', 'js/comandas.js', 'js/gestion.js', 'sw.js', 'manifest.webmanifest', 'kebab.webmanifest', 'gestion.webmanifest', 'css/club.css', 'css/tema.css', ...a.sobra,
  ...fs.readdirSync(path.join(www, 'img')).filter((x) => a.fotos.test(x) || /^icon-gestion|compartir/.test(x)).map((x) => 'img/' + x)]) fs.rmSync(path.join(www, f), { recursive: true, force: true });
// si la página carga algo de lo que se acaba de quitar, la app no arrancaría: mejor que se pare aquí
for (const [, f] of fs.readFileSync(path.join(www, 'index.html'), 'utf8').matchAll(/(?:src|href)="((?:js|css)\/[^"?#]+)/g)) if (!fs.existsSync(path.join(www, f))) throw new Error(`La página carga ${f}, y está en lo que se le quita a esta app`);
const cambia = (f, fn) => { const p = path.join(dir, f), t = fs.readFileSync(p, 'utf8'), n = fn(t); if (n === t) throw new Error('No se ha podido cambiar ' + f); fs.writeFileSync(p, n); };
// la app instalada no se instala, y no manda a la de la otra tienda, que ahí no está
cambia('www/index.html', (t) => t.replace(/<link rel="manifest"[^>]*>/, '').replace(/\s*<a class="pkeb"[^>]*>[^<]*<\/a>/, '').replace(/<script>(?:(?!<\/script>).)*location\.replace\('kebab\.html'\).*?<\/script>\n?/, ''));
// en Android la página no se mete debajo de la hora ni de los botones del móvil: cada versión lo hace a su manera y se taparían
if (sistema === 'android') cambia('www/index.html', (t) => t.replace(',viewport-fit=cover', ''));
// en iPhone sí: la portada y las cabeceras están dibujadas hasta arriba del todo, y de la hora se encarga iphone.js
else { fs.copyFileSync(path.join(aqui, 'iphone.js'), path.join(www, 'js/iphone.js')); cambia('www/index.html', (t) => t.replace('</body>', '<script src="js/iphone.js"></script></body>')); }
fs.copyFileSync(path.join(aqui, 'package.json'), path.join(dir, 'package.json'));
fs.symlinkSync(path.join(aqui, 'node_modules'), path.join(dir, 'node_modules'));
fs.cpSync(path.join(aqui, 'iconos', tienda), path.join(dir, 'assets'), { recursive: true });
fs.writeFileSync(path.join(dir, 'capacitor.config.json'), JSON.stringify({
  appId: a.appId, appName: a.corto, webDir: 'www', server: { androidScheme: 'https' }, backgroundColor: '#FFFFFF',
  plugins: { SplashScreen: { launchShowDuration: 0, backgroundColor: a.color, showSpinner: false }, StatusBar: { style: a.barra, backgroundColor: a.color, overlaysWebView: sistema === 'ios' }, SystemBars: { style: a.barra } },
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
  // Cada cambio tiene que encontrar su sitio: si Capacitor cambia su plantilla, mejor que se pare aquí que en la revisión de Apple
  const uno = (t, [de, a]) => { if (t.search(de) < 0) throw new Error('El proyecto de iPhone ya no es como antes. No se encuentra ' + de); return t.replace(de, a); };
  const P = 'PrivacyInfo.xcprivacy', F = 'A5C0DE000000000000000001', R = 'A5C0DE000000000000000002', clave = (k, v) => `\n\t<key>${k}</key>\n\t${v}`;
  cambia('ios/App/App.xcodeproj/project.pbxproj', (t) => [
    [/TARGETED_DEVICE_FAMILY = "1,2"/g, 'TARGETED_DEVICE_FAMILY = 1'], [/CURRENT_PROJECT_VERSION = \d+/g, 'CURRENT_PROJECT_VERSION = ' + version], [/MARKETING_VERSION = [\d.]+/g, 'MARKETING_VERSION = ' + ficha], // solo iPhone, con sus números
    [/developmentRegion = en/, 'developmentRegion = es'], [/(knownRegions = \(\s*)en,/, '$1es,'], // si la app dice que es inglesa, el teclado y los menús del iPhone salen en inglés dentro de ella
    // el manifiesto de privacidad solo viaja en la app si está entre los recursos del proyecto
    [/\/\* Begin PBXBuildFile section \*\/\n/, `$&\t\t${R} /* ${P} in Resources */ = {isa = PBXBuildFile; fileRef = ${F} /* ${P} */; };\n`],
    [/\/\* Begin PBXFileReference section \*\/\n/, `$&\t\t${F} /* ${P} */ = {isa = PBXFileReference; lastKnownFileType = text.xml; path = ${P}; sourceTree = "<group>"; };\n`],
    [/\/\* Info\.plist \*\/,\n/, `$&\t\t\t\t${F} /* ${P} */,\n`], [/isa = PBXResourcesBuildPhase;[^(]*\(\n/, `$&\t\t\t\t${R} /* ${P} in Resources */,\n`],
  ].reduce(uno, t));
  cambia('ios/App/App/Info.plist', (t) => [
    [/(<key>CFBundleDevelopmentRegion<\/key>\s*<string>)en/, '$1es'],
    // solo en vertical: tumbada, la tarjeta no cabe y no hay ninguna pantalla pensada así
    [/(<key>UISupportedInterfaceOrientations<\/key>\s*<array>)[^]*?<\/array>/, '$1\n\t\t<string>UIInterfaceOrientationPortrait</string>\n\t</array>'], [/\s*<key>UISupportedInterfaceOrientations~ipad<\/key>\s*<array>[^]*?<\/array>/, ''],
    // solo usa el candado de siempre de las webs (https): dicho aquí, Apple no lo pregunta en cada versión. Y ningún permiso, menos la cámara en el Kebab
    ['<dict>', '<dict>' + clave('CFBundleLocalizations', '<array><string>es</string></array>') + clave('ITSAppUsesNonExemptEncryption', '<false/>') + (a.camara ? clave('NSCameraUsageDescription', '<string>Kebab Suhail usa la cámara para leer el QR de tu tarjeta.</string>') : '')],
  ].reduce(uno, t));
  // Las API que piden motivo (espacio libre, fechas de archivos, UserDefaults…) no las usa nadie aquí: Capacitor trae su propio manifiesto y los añadidos no las tocan
  const D = 'NSPrivacyCollectedDataType', si = (v) => (v ? '<true/>' : '<false/>');
  fs.writeFileSync(path.join(dir, 'ios/App/App', P), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>NSPrivacyTracking</key>
	<false/>
	<key>NSPrivacyCollectedDataTypes</key>
	<array>
${DATOS.filter(([d]) => d !== 'PurchaseHistory' || a.compras).map(([d, suyo, ...para]) => `		<dict>
			<key>${D}</key>
			<string>${D + d}</string>
			<key>${D}Linked</key>
			${si(suyo)}
			<key>${D}Tracking</key>
			<false/>
			<key>${D}Purposes</key>
			<array>${para.map((x) => `<string>${D}Purpose${x}</string>`).join('')}</array>
		</dict>`).join('\n')}
	</array>
</dict>
</plist>
`);
  // Apple no acepta un icono con transparencia: en la cabecera de un PNG van el ancho, el alto y si la lleva
  const i = fs.readFileSync(path.join(dir, 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'));
  if (i.readUInt32BE(16) !== 1024 || i.readUInt32BE(20) !== 1024 || i[25] & 4) throw new Error('El icono tiene que medir 1024 × 1024 y no llevar transparencia');
}
console.log(`${a.nombre}: proyecto listo en app-movil/salida/${tienda}/${sistema}`);
