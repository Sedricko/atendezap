package app.zapresponder

import android.annotation.SuppressLint
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

/** Ajustes comuns do WhatsApp Web "por dentro" (serviço invisível e tela Conectar). */
object Web {
    const val URL = "https://web.whatsapp.com/"

    /** Navegador de computador com a mesma versão do Chrome do celular (o WhatsApp recusa versão velha). */
    fun agente(padrao: String): String {
        val chrome = Regex("Chrome/([\\d.]+)").find(padrao)?.groupValues?.get(1) ?: "140.0.0.0"
        return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/$chrome Safari/537.36"
    }

    /** Põe a biblioteca do WhatsApp Web na página. O nome "Zap Responder" aparece em Aparelhos conectados (vale ao conectar). */
    fun injetarWaJs(w: WebView) {
        w.evaluateJavascript("window.WPPConfig=Object.assign(window.WPPConfig||{},{deviceName:'Zap Responder'});", null)
        w.evaluateJavascript(w.context.assets.open("wppconnect-wa.js").bufferedReader().readText() + "\n//# sourceURL=zap/wa-js.js", null)   // o nome deixa a sonda saber de onde saiu cada pedido
    }

    /** "Sonda do Servidor": a captura entra antes de qualquer código do WhatsApp Web, a cada abertura da página (ela mesma confere se a opção está ligada). */
    fun sondaDesdeAbertura(w: WebView) {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT))
            WebViewCompat.addDocumentStartJavaScript(w, w.context.assets.open("cedo.js").bufferedReader().readText(), setOf("https://web.whatsapp.com"))
    }

    @SuppressLint("SetJavaScriptEnabled")
    fun preparar(w: WebView) = w.settings.run {
        javaScriptEnabled = true
        domStorageEnabled = true
        mediaPlaybackRequiresUserGesture = false
        useWideViewPort = true
        loadWithOverviewMode = true
        builtInZoomControls = true
        displayZoomControls = false
        cacheMode = WebSettings.LOAD_DEFAULT
        userAgentString = agente(WebSettings.getDefaultUserAgent(w.context))
    }
}
