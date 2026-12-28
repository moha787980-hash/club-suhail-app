// El visor de otra app cualquiera (Instagram, un lector de códigos…): abre los enlaces dentro, con el WebView de Android, sin salir a Chrome. Solo para la prueba
package es.prueba.visor;
import android.webkit.*;
public class Visor extends android.app.Activity {
  WebView w;
  @Override protected void onCreate(android.os.Bundle b) {
    super.onCreate(b); WebView.setWebContentsDebuggingEnabled(true); w = new WebView(this); w.getSettings().setJavaScriptEnabled(true); w.getSettings().setDomStorageEnabled(true);
    w.setWebViewClient(new WebViewClient()); setContentView(w); w.loadUrl(getIntent().getDataString());
  }
  @Override public void onBackPressed() { if (w.canGoBack()) w.goBack(); else super.onBackPressed(); }
}
