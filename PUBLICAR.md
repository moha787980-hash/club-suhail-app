# Publicar las dos apps · pasos en orden

Nada de esto está hecho todavía. La rama es `claude/apps-kebab-y-supermercado`.

## Antes

1. **Comprobar la base real, sin cambiar nada:** que la función `tpv` de verdad solo use `caja_identificar`, `caja_compra`, `caja_alta` y `caja_entregar_canje`, y si lee o escribe a mano en `clientes` o `canjes`. No es igual que la de GitHub: no la sustituyas.
2. **Copia de seguridad** de la base.
3. **Fotos:** el repositorio es público. Si se añaden las de la web privada, se verán. Avisar antes.

## El día

1. **Base:** aplicar `005_carta_kebab.sql` (con los precios confirmados), `006_tiendas.sql` y `007_dos_tiendas.sql`. No cambian puntos, clientes ni tarjetas. La web de ahora sigue funcionando con la base nueva, así que este paso va primero.
2. **Caja Suhail:** pasar una tarjeta, cobrar y entregar un premio.
3. **Función `tpv` real:** añadir solo `devolver` y `cupon` (están en `supabase/functions/tpv/index.ts`).
4. **Función `enviar-push`:** desplegar la de esta rama.
5. **Tarjetas del Kebab:** Gestión, Kebab, Tarjetas, Importar. La lista de números no se sube a GitHub.
6. **Web y Android:** pasar la rama a `main`. Sale la web y dos APK de prueba.

## Lo que cambia para el cliente

- Los puntos de un premio ya no se quitan al pedirlo. Se quitan al entregarlo, y el código dura 10 minutos.
- Los premios pedidos con la app de antes siguen valiendo y no caducan.
- Kebab: 1 € es 1 punto y 10 puntos son 1 €. Empieza el 1 de enero de 2027. Sus puntos no caducan. Todo se cambia en Gestión, Reglas de puntos.

## Lo que falta

- **HioPOS:** mientras Mosaico no diga cómo manda las ventas, los puntos del Kebab se suman en `/caja.html` con un usuario de la tienda Kebab. Si los puntos se quedan en HioPOS, la app no los puede enseñar.
- **Caja Suhail** no enseña todavía las ofertas activadas ni tiene botón de devolución. En `/caja.html` sí están.
- **Avisos al móvil:** funcionan en la web. En las apps de las tiendas de Google y Apple hace falta Firebase.
- **App Store:** `node preparar.mjs kebab ios` crea el proyecto, pero hay que compilarlo en un Mac. Sin probar.
- **Google Play:** falta la clave para firmar, y la página de privacidad con los datos legales de la empresa.

## Pruebas

```
sh tests/reset_db.sh && python3 tests/test_db.py
sh tests/reset_db.sh && (python3 tests/mock_supabase.py &) && node tests/test_apps.cjs
```
