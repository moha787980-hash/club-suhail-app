package es.suhail.tienda;

import android.content.pm.ActivityInfo;
import android.content.pm.ShortcutManager;
import android.os.Build;
import android.os.Bundle;
import com.google.androidbrowserhelper.trusted.LauncherActivity;
import java.util.Collections;

/** Enseña el logo mientras Chrome abre la tienda. */
public class Entrada extends LauncherActivity {
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    // con el fondo transparente, Android 8.0 no deja fijar el giro y cerraría la app
    if (Build.VERSION.SDK_INT > Build.VERSION_CODES.O) setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
  }

  // la librería añade al icono un acceso en inglés, «Site Settings», a los ajustes de Chrome: al cliente no le sirve, y si borra ahí los datos se queda fuera de su cuenta
  @Override protected void launchTwa() {
    super.launchTwa();
    ShortcutManager accesos = Build.VERSION.SDK_INT > Build.VERSION_CODES.N ? getSystemService(ShortcutManager.class) : null;
    if (accesos != null) accesos.removeDynamicShortcuts(Collections.singletonList("android.support.customtabs.action.SITE_SETTINGS_SHORTCUT"));
  }
}
