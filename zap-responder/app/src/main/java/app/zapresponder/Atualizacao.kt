package app.zapresponder

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

data class Versao(val nome: String, val apk: String, val notas: String)

/** Atualização: procura no repositório público de versões e instala por cima (mesma assinatura). */
object Atualizacao {
    const val REPO = "Sedricko/zap-responder-versoes"
    @Volatile var nova: Versao? = null
    @Volatile var ultimaBusca = 0L
    @Volatile var situacao = ""

    /** "0.10.0" > "0.9.3". Regra pura, testada em AtualizacaoTest. */
    fun maisNova(a: String, b: String): Boolean {
        val x = a.trimStart('v').split('.', '-').map { it.toIntOrNull() ?: 0 }
        val y = b.trimStart('v').split('.', '-').map { it.toIntOrNull() ?: 0 }
        for (i in 0 until maxOf(x.size, y.size)) {
            val d = x.getOrElse(i) { 0 } - y.getOrElse(i) { 0 }
            if (d != 0) return d > 0
        }
        return false
    }

    /** Busca no GitHub (fora da linha principal). Devolve a versão nova ou null. */
    fun buscar(): Versao? {
        ultimaBusca = System.currentTimeMillis()
        return runCatching {
            val c = URL("https://api.github.com/repos/$REPO/releases/latest").openConnection() as HttpURLConnection
            c.setRequestProperty("Accept", "application/vnd.github+json"); c.connectTimeout = 15_000; c.readTimeout = 15_000
            if (c.responseCode == 404) { situacao = "repositório de versões ainda não existe"; return null }
            val j = JSONObject(c.inputStream.bufferedReader().readText())
            val tag = j.getString("tag_name")
            val ass = j.getJSONArray("assets")
            val apk = (0 until ass.length()).map { ass.getJSONObject(it) }.firstOrNull { it.getString("name").endsWith(".apk") }
                ?.getString("browser_download_url")
            situacao = "ok"
            if (apk != null && maisNova(tag, BuildConfig.VERSION_NAME)) Versao(tag.trimStart('v'), apk, j.optString("body")) else null
        }.getOrElse { situacao = "sem internet ou GitHub fora"; Diag.erro("atualizacao", it.message); null }
            .also { nova = it }
    }

    /** Chamado pelo vigia do serviço a cada minuto; só busca de 6 em 6 h e instala sozinho se achar. */
    fun verificarDeTempoEmTempo(ctx: Context) {
        if (System.currentTimeMillis() - ultimaBusca < 6 * 3600_000L) return
        ultimaBusca = System.currentTimeMillis()
        thread { buscar()?.let { Diag.evento("atualizacao", "versão ${it.nome} encontrada"); instalar(ctx, it) } }
    }

    /** Baixa e instala. A partir da 2ª atualização o Android instala sem perguntar (o app vira o "instalador"). */
    fun instalar(ctx: Context, v: Versao) = thread {
        runCatching {
            val arq = File(ctx.cacheDir, "nova.apk")
            URL(v.apk).openStream().use { i -> arq.outputStream().use { i.copyTo(it) } }
            val pi = ctx.packageManager.packageInstaller
            val p = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
                .apply { setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED) }
            val id = pi.createSession(p)
            pi.openSession(id).use { s ->
                arq.inputStream().use { i -> s.openWrite("app", 0, arq.length()).use { o -> i.copyTo(o); s.fsync(o) } }
                val volta = PendingIntent.getBroadcast(ctx, id, Intent(ctx, Resultado::class.java), PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
                s.commit(volta.intentSender)
            }
            Diag.evento("atualizacao", "instalando ${v.nome}")
        }.onFailure { Diag.erro("atualizacao", it.message) }
    }

    class Resultado : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            when (val st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, -99)) {
                PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                    @Suppress("DEPRECATION") val confirmar = i.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                    Diag.evento("atualizacao", "pedindo sua confirmação")
                    runCatching { c.startActivity(confirmar?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.onFailure { Diag.erro("atualizacao", "abra o app para confirmar: ${it.message}") }
                }
                PackageInstaller.STATUS_SUCCESS -> Diag.evento("atualizacao", "instalada")
                else -> Diag.erro("atualizacao", "falhou ($st): ${i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)}")
            }
        }
    }
}
