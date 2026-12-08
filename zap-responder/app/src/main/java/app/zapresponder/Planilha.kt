package app.zapresponder

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import kotlin.concurrent.thread

/** Lê as regras da planilha pelo script ZapResponder.gs e guarda uma cópia (responde mesmo sem internet). */
object Planilha {
    const val A_CADA = 5 * 60_000L
    @Volatile var linhas: List<Linha> = emptyList(); private set
    @Volatile var ultima = 0L; private set          // última sincronização que deu certo
    @Volatile var situacao = ""; private set        // "" = ok; senão, o erro da última tentativa
    @Volatile var cidades = Rotas.Cidades(emptyMap()); private set   // Ref_Cidades + cidades das rotas: "Quando Não Encontrar"
    private var ref: List<String> = emptyList(); private var refEm = 0L   // Ref_Cidades (script 1.1+), pedida uma vez por dia
    @Volatile private var rodando = false
    private var falhas = 0   // tentativas seguidas sem conseguir
    private lateinit var arq: File

    fun iniciar(c: Context) {
        arq = File(c.filesDir, "planilha.json")
        if (arq.exists()) runCatching {
            val j = JSONObject(arq.readText())
            ultima = j.optLong("ultima"); linhas = ler(j.getJSONArray("linhas"))
            ref = textos(j.optJSONArray("cidades")); refEm = j.optLong("cidadesEm")
            val l = linhas; thread { cidades = Rotas.cidades(ref, l) }   // 5 mil cidades: fora da linha principal
        }.onFailure { Diag.erro("planilha", "não li a cópia: ${it.message}") }
    }

    private fun textos(a: JSONArray?) = a?.let { (0 until it.length()).map(it::getString) } ?: emptyList()
    private fun ler(a: JSONArray) = (0 until a.length()).map { a.getJSONObject(it) }.map { Linha(it.getInt("linha"), it.getString("chave"), it.getString("resposta")) }

    /** Só o script do próprio Google: o código secreto não vai para nenhum outro endereço. */
    fun urlValida(u: String) = u.trim().startsWith("https://script.google.com/")

    /** Busca agora (fora da linha principal). fim(ok) volta na linha principal se quem chamou precisar. */
    fun sincronizar(c: Context, fim: (Boolean) -> Unit = {}) {
        if (rodando) return
        val p = ZapService.prefs(c)
        val url = p.getString("planUrl", "")!!.trim(); val codigo = p.getString("planCodigo", "")!!.trim()
        if (!urlValida(url) || codigo.isEmpty()) { situacao = "falta o link do script ou o código"; fim(false); return }
        rodando = true
        thread {
            val ok = runCatching {
                val con = URL(url + (if ("?" in url) "&" else "?") + "codigo=" + URLEncoder.encode(codigo, "UTF-8") +
                    (if (System.currentTimeMillis() - refEm > Motor.DIA) "&cidades=1" else "")).openConnection() as HttpURLConnection
                con.connectTimeout = 20_000; con.readTimeout = 60_000
                val j = JSONObject(con.inputStream.bufferedReader().readText())
                if (!j.optBoolean("ok")) error(j.optString("erro", "o script recusou"))
                val novas = ler(j.getJSONArray("regras"))
                j.optJSONArray("cidades")?.let { ref = textos(it); refEm = System.currentTimeMillis() }   // script 1.0 não manda: fica com as das rotas
                val antes = linhas.size to cidades.nomes.size
                linhas = novas; ultima = System.currentTimeMillis(); situacao = ""; falhas = 0; cidades = Rotas.cidades(ref, novas)
                arq.writeText(JSONObject().put("ultima", ultima).put("linhas", j.getJSONArray("regras")).put("cidades", JSONArray(ref)).put("cidadesEm", refEm).toString())
                // Só anota quando muda: a cada 5 min enchia o Diagnóstico de linhas iguais.
                if (antes != novas.size to cidades.nomes.size) Diag.evento("planilha", "sincronizada: ${novas.size} linhas · ${cidades.nomes.size} cidades")
            }.onFailure {
                val msg = it.message ?: "erro"
                situacao = when {   // a mensagem de erro pode trazer o link com o código: não vai para o Diagnóstico
                    it is java.net.SocketTimeoutException -> "o Google demorou para responder (tento de novo em 5 min)"
                    it is java.net.UnknownHostException || it is java.net.ConnectException -> "sem internet"
                    "http" in msg || codigo in msg -> "o link do script não respondeu (confira o link e se o script está implantado)"
                    else -> msg.take(120)
                }
                // Uma falha solta não muda nada (o app responde pela cópia): só vira erro na 3ª seguida (15 min sem sincronizar).
                if (++falhas == 3) Diag.erro("planilha", "3 tentativas seguidas falharam: $situacao")
            }.isSuccess
            rodando = false
            android.os.Handler(android.os.Looper.getMainLooper()).post { fim(ok) }
        }
    }

    /** Chamado pelo vigia do serviço e ao abrir o app: sincroniza se a fonte é a planilha e já passaram 5 min. */
    fun talvez(c: Context) {
        if (Armazem.config().fonte == "planilha" && System.currentTimeMillis() - maxOf(ultima, tentou) >= A_CADA) { tentou = System.currentTimeMillis(); sincronizar(c) }
    }
    @Volatile private var tentou = 0L
}
