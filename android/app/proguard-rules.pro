# JS köprüsü: @JavascriptInterface yöntemleri adlarıyla korunmalı.
-keepclassmembers class app.kabin.shell.KabinBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
