package app.zapresponder

import android.content.ClipData
import android.content.ClipboardManager
import android.graphics.Bitmap
import android.os.Bundle
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter
import kotlinx.coroutines.delay

/** Tela Conectar: só o QR (ou o código de 8 letras), vindos do WhatsApp Web escondido. "Modo completo" abre a página inteira. */
class ConectarActivity : ComponentActivity() {
    private var completo: WebView? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Conectar precisa do serviço rodando (é ele que segura o WhatsApp Web).
        ZapService.prefs(this).edit().putBoolean("ligado", true).apply()
        ZapService.iniciar(this); Vigia.agendar(this)
        Diag.evento("conectar", "tela aberta")
        setContent { MaterialTheme(colorScheme = lightColorScheme(primary = Color(0xFF0F2A4A))) { Tela() } }
    }

    @Composable fun Tela() {
        var tique by remember { mutableIntStateOf(0) }
        LaunchedEffect(Unit) { while (true) { delay(1000); tique++; if (Conexao.pedindo && System.currentTimeMillis() - Conexao.pedidoEm > 30_000) { Conexao.pedindo = false; if (Conexao.codigo.isBlank() && Conexao.codigoErro.isBlank()) Conexao.codigoErro = "Sem resposta da página do WhatsApp em 30 s. Tente de novo; se repetir, mande o relatório." } } }
        var numero by remember { mutableStateOf("55") }
        val foco = LocalFocusManager.current
        // imePadding: com o teclado aberto a tela encolhe e rola, em vez de o teclado cobrir o botão e o código.
        Column(Modifier.fillMaxSize().background(Color.White).imePadding().verticalScroll(rememberScrollState()).statusBarsPadding().padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally) {
            // Só relê o estado a cada segundo. Antes a tela inteira era recriada (key): o campo do número perdia o foco e o teclado fechava (15/11).
            tique.let { _ ->
                val est = Diag.estadoWA
                Text("Conectar o WhatsApp", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = Color(0xFF0F2A4A))
                Spacer(Modifier.height(8.dp))
                when {
                    est == "conectado" -> {
                        Text("✅ Conectado", fontSize = 22.sp, color = Color(0xFF0A8F3C), fontWeight = FontWeight.Bold)
                        Text("Pode voltar. O Zap Responder segue conectado em segundo plano.", color = Color.Gray)
                        Spacer(Modifier.height(12.dp))
                        Button({ finish() }) { Text("Voltar") }
                        Spacer(Modifier.height(24.dp))
                        OutlinedButton({ ZapService.atual?.js("window.__zapSair&&__zapSair()"); Diag.evento("conectar", "desconectado pelo app") }) { Text("Desconectar este aparelho") }
                    }
                    Conexao.qr.isNotBlank() -> {
                        Text("No celular com o WhatsApp: ⋮ → Aparelhos conectados → Conectar aparelho, e aponte a câmera:", fontSize = 13.sp)
                        Spacer(Modifier.height(10.dp))
                        qrBitmap(Conexao.qr)?.let { Image(it.asImageBitmap(), "QR de conexão", Modifier.size(280.dp)) }
                        Text("O QR muda sozinho a cada ~20 s.", fontSize = 11.sp, color = Color.Gray)
                    }
                    Conexao.codigo.isNotBlank() && Conexao.esperandoPessoa(System.currentTimeMillis()) -> Text("Aguardando você digitar o código no WhatsApp…", color = Color.Gray)
                    else -> { CircularProgressIndicator(); Text("Carregando o WhatsApp Web… ($est)", color = Color.Gray) }
                }
                if (est != "conectado") {
                    HorizontalDivider(Modifier.padding(vertical = 16.dp))
                    Text("Ou: conectar com número de telefone (é o mesmo celular?)", fontWeight = FontWeight.Bold)
                    OutlinedTextField(numero, { numero = it.filter(Char::isDigit).take(15) }, label = { Text("Número com 55 e DDD") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone), singleLine = true)
                    Button({ foco.clearFocus(); Conexao.codigo = ""; Conexao.codigoErro = ""; Conexao.pedindo = true; Conexao.pedidoEm = System.currentTimeMillis()
                        ZapService.atual?.js("(window.__zapCodigo?__zapCodigo('$numero'):ZapAndroid.codigoErro('A página do WhatsApp ainda não está pronta (ponte não carregou). Espere uns segundos e tente de novo.'))") },
                        enabled = numero.length >= 12 && !Conexao.pedindo) { Text(if (Conexao.pedindo) "Gerando…" else "Gerar código") }
                    if (Conexao.codigoErro.isNotBlank()) Text(Conexao.codigoErro, color = Color(0xFFB3261E), fontSize = 13.sp)
                    if (Conexao.codigo.isNotBlank()) {
                        Text(Conexao.codigo.chunked(4).joinToString("-"), fontSize = 34.sp, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, color = Color(0xFF0F2A4A))
                        OutlinedButton({ getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Código", Conexao.codigo)); Toast.makeText(this@ConectarActivity, "Código copiado", Toast.LENGTH_SHORT).show() }) { Text("Copiar Código") }
                        Text("No WhatsApp: ⋮ → Aparelhos conectados → Conectar aparelho → \"Conectar com número de telefone\" e digite ou cole este código.", fontSize = 12.sp)
                    }
                    Spacer(Modifier.height(20.dp))
                    TextButton({ abrirCompleto() }) { Text("Não apareceu? Abrir o WhatsApp Web completo") }
                }
            }
        }
    }

    private fun qrBitmap(texto: String): Bitmap? = runCatching {
        val m = QRCodeWriter().encode(texto, BarcodeFormat.QR_CODE, 600, 600)
        Bitmap.createBitmap(m.width, m.height, Bitmap.Config.RGB_565).apply {
            val px = IntArray(m.width * m.height) { if (m.get(it % m.width, it / m.width)) 0xFF0F2A4A.toInt() else -1 }
            setPixels(px, 0, m.width, 0, 0, m.width, m.height)
        }
    }.getOrNull()

    /** Plano B: a página inteira, visível (o serviço pausa a dele para não abrir duas vezes). */
    private fun abrirCompleto() {
        ZapService.iniciar(this, ZapService.PAUSAR)
        val w = WebView(this); Web.preparar(w)
        w.webViewClient = object : WebViewClient() {
            // A página de computador é larga: pede 1100 px de largura e o celular reduz para caber.
            override fun onPageFinished(v: WebView, url: String) {
                v.evaluateJavascript("(function(){var m=document.querySelector('meta[name=viewport]')||document.head.appendChild(document.createElement('meta'));m.name='viewport';m.content='width=1100';})()", null)
                if (url.startsWith(Web.URL)) Web.injetarWaJs(v)   // conectando por aqui, o aparelho também se chama "Zap Responder"
            }
        }
        setContentView(w); w.loadUrl(Web.URL); completo = w
    }

    override fun onDestroy() {
        completo?.let { it.destroy(); ZapService.iniciar(this, ZapService.RETOMAR) }
        super.onDestroy()
    }
}
