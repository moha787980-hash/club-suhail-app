// Pone el móvil entero en español, lo mismo que la pantalla de Idiomas de Ajustes: en los Android con Play Store la terminal no puede cambiarlo de otra manera. Lo compila instala.sh y se lanza con app_process
import java.lang.reflect.Method;
import java.util.Locale;
public class Idioma {
  public static void main(String[] a) throws Exception {
    Object am; try { am = Class.forName("android.app.ActivityManager").getMethod("getService").invoke(null); } catch (NoSuchMethodException e) { am = Class.forName("android.app.ActivityManagerNative").getMethod("getDefault").invoke(null); }
    Class<?> I = Class.forName("android.app.IActivityManager"), C = Class.forName("android.content.res.Configuration"); Object c = I.getMethod("getConfiguration").invoke(am);
    C.getMethod("setLocale", Locale.class).invoke(c, new Locale(a[0], a[1])); C.getField("userSetLocale").setBoolean(c, true);
    I.getMethod("updatePersistentConfiguration", C).invoke(am, c); System.out.println("Idioma: " + a[0] + "-" + a[1]);
  }
}
