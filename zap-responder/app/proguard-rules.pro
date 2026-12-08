# A ponte é chamada pelo JavaScript do WhatsApp Web: os métodos não podem ser renomeados nem removidos.
-keepclassmembers class app.zapresponder.Ponte { @android.webkit.JavascriptInterface <methods>; }
-keepattributes JavascriptInterface

# "Ler Texto em Imagens" (ML Kit): as peças do leitor são criadas pelo nome (reflexão) e chamadas pela biblioteca nativa.
# Sem isto o encolhedor tirava o construtor dos registradores e o leitor não era montado: NullPointerException em TextRecognition.getClient (14/11, 0.7.1).
-keep class * implements com.google.firebase.components.ComponentRegistrar { <init>(); }
-keep class com.google.mlkit.** { *; }
-keep class com.google.android.libraries.vision.visionkit.** { *; }
-keep class com.google.android.gms.internal.mlkit_vision_text_bundled_common.** { *; }
