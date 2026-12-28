package es.suhail.tienda;

import android.content.pm.ActivityInfo;
import android.os.Build;
import android.os.Bundle;
import com.google.androidbrowserhelper.trusted.LauncherActivity;

/** Enseña el logo mientras Chrome abre la tienda. */
public class Entrada extends LauncherActivity {
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    // con el fondo transparente, Android 8.0 no deja fijar el giro y cerraría la app
    if (Build.VERSION.SDK_INT > Build.VERSION_CODES.O) setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
  }
}
