package app.zapresponder

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.PixelFormat
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.view.View
import android.view.WindowManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebView
import android.webkit.WebViewClient

/** Fica rodando 24 h: segura o WhatsApp Web invisível, vigia o sinal e recarrega se cair. */
class ZapService : Service() {
    private var web: WebView? = null
    private var naTela = false
    private val h = Handler(Looper.getMainLooper())
    private var trava: PowerManager.WakeLock? = null
    private var wifi: android.net.wifi.WifiManager.WifiLock? = null
    private var pausado = false
    private var quedaDesde = 0L
    private var avisouQueda = false
    private var surdoEm = 0L          // última recarga por "surdo"
    private var surdoSeguidos = 0     // recargas por surdo sem nenhuma mensagem chegar entre elas
    private var surdoDesde = 0L
    private var avisouSurdo = 0L
    private var avisouPlanilha = 0L
    private var recargas = 0          // recargas seguidas por página travada (volta a 0 quando conecta)

    override fun onBind(i: Intent?) = null

    override fun onCreate() {
        super.onCreate()
        atual = this
        // 0.7.24: "Responder Mensagens Perdidas" em 30 min passa para 60 (o Web chegou a atrasar 70 min em 18/11); só uma vez, e só quem estava em 30
        prefs(this).let { p -> if (!p.getBoolean("migr0724", false)) { if (p.getInt("recuperar", 0) == 30) p.edit().putInt("recuperar", 60).apply(); p.edit().putBoolean("migr0724", true).apply() } }
        Diag.ouvidoAte = prefs(this).getLong("ouvido", 0)   // app reiniciou: o que veio até aqui já foi visto (Responder Mensagens Perdidas)
        // v0.6.9: a internet do celular caiu e voltou: recarrega o WhatsApp Web logo (10/11: ficou 23 min surdo depois de uma queda).
        runCatching { getSystemService(android.net.ConnectivityManager::class.java).registerDefaultNetworkCallback(rede) }
        startForeground(1, aviso("Iniciando…"), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        trava = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "zap:servico").apply { acquire() }
        // 0.7.25 (opção "Wi-Fi sempre ligado", TESTE): segura o Wi-Fi para o Android não pôr o rádio em economia de energia (atrasa pacotes). O efeito depende da versão do Android.
        if (Armazem.config().wifiAlto) runCatching {
            wifi = applicationContext.getSystemService(android.net.wifi.WifiManager::class.java).createWifiLock(
                if (android.os.Build.VERSION.SDK_INT >= 34) android.net.wifi.WifiManager.WIFI_MODE_FULL_LOW_LATENCY else android.net.wifi.WifiManager.WIFI_MODE_FULL_HIGH_PERF, "zap:wifi").apply { setReferenceCounted(false); acquire() }
            Diag.evento("conectividade", "Wi-Fi sempre ligado: segurado")
        }
        Diag.ligadoDesde = System.currentTimeMillis()
        Diag.evento("servico", "iniciado")
        Diag.dadosWebView(this, "ao iniciar")
        Diag.somar("inicios")
        abrirWeb()
        h.postDelayed(vigia, 20_000)
    }

    override fun onStartCommand(i: Intent?, flags: Int, id: Int): Int {
        when (i?.action) {
            PAUSAR -> if (!pausado) { pausado = true; web?.loadUrl("about:blank"); Diag.estadoWA = "pausado"; atualizarAviso() }
            RETOMAR -> if (pausado) { pausado = false; Diag.ultimoSinal = System.currentTimeMillis(); web?.loadUrl(Web.URL) }
        }
        return START_STICKY
    }

    private fun fecharWeb() {
        web?.let { w -> if (naTela) runCatching { getSystemService(WindowManager::class.java).removeView(w) }; w.destroy() }
        web = null; naTela = false
    }

    private fun abrirWeb() {
        // Com a tela apagada o Android avisa que a janela sumiu e o navegador freia os temporizadores da página: o WhatsApp Web recebia as mensagens
        // na hora mas só as processava dezenas de minutos depois (sonda de 15/11). Para a página, a janela está sempre visível.
        val w = object : WebView(this) { override fun onWindowVisibilityChanged(visibility: Int) = super.onWindowVisibilityChanged(View.VISIBLE) }
        Web.preparar(w)
        // 0.7.25 (opção "Prioridade da página", TESTE): o processo da página fica com prioridade alta mesmo sem aparecer (o relógio da página chegou a pausar 22 s)
        if (Armazem.config().paginaPrioridade) runCatching { w.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false); Diag.evento("conectividade", "prioridade da página: alta") }
        w.addJavascriptInterface(Ponte { atualizarAviso() }, "ZapAndroid")
        Web.sondaDesdeAbertura(w)
        w.webViewClient = object : WebViewClient() {
            override fun onPageFinished(v: WebView, url: String) {
                if (!url.startsWith(Web.URL)) return
                // O aviso de página pronta pode vir mais de uma vez: a biblioteca só entra uma vez por página (a ponte já se protege sozinha).
                v.evaluateJavascript("!!window.WPP") { tem ->
                    if (tem != "true") Web.injetarWaJs(v)
                    v.evaluateJavascript(assets.open("sonda.js").bufferedReader().readText(), null)
                    v.evaluateJavascript(assets.open("ponte.js").bufferedReader().readText(), null)
                }
            }
            // O Android encerrou o processo da página (falta de memória ou travou): sem tratar, o app inteiro fecharia. Joga a página fora e abre outra.
            override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean {
                Diag.evento("queda", "o Android encerrou a página do WhatsApp Web (${if (d.didCrash()) "ela travou" else "falta de memória"}) — abrindo de novo")
                Diag.somar("quedas")
                if (quedaDesde == 0L) quedaDesde = System.currentTimeMillis()
                Diag.ouvidoAte = Diag.escuta.ultimaWeb
                fecharWeb(); abrirWeb()
                if (pausado) { web?.loadUrl("about:blank"); Diag.estadoWA = "pausado" }
                return true
            }
        }
        // Com "Sobrepor a outros apps": janela invisível do tamanho da tela, para o Android não pausar a página.
        if (Settings.canDrawOverlays(this)) runCatching {
            val p = WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
                PixelFormat.TRANSLUCENT).apply { alpha = 0f }
            getSystemService(WindowManager::class.java).addView(w, p); naTela = true
        }.onFailure { Diag.erro("sobrepor", it.message) }
        if (!naTela) { w.measure(1280, 800); w.layout(0, 0, 1280, 800) }
        w.onResume(); w.resumeTimers()
        Diag.estadoWA = "carregando"; Diag.ultimoSinal = System.currentTimeMillis()
        w.loadUrl(Web.URL)
        web = w
    }

    /** A cada 20 s: sem sinal há 2 min → recarrega; página presa → recarrega (até 3×); caído há 10 min ou sem login de verdade → alerta. De 6 em 6 h, procura atualização. */
    private val vigia = object : Runnable {
        override fun run() {
            val agora = System.currentTimeMillis()
            if (!pausado && agora - Diag.ultimoSinal > 120_000) {
                Diag.evento("queda", "${(agora - Diag.ultimoSinal) / 1000} s sem sinal — recarregando")
                Diag.somar("quedas")
                if (quedaDesde == 0L) quedaDesde = agora
                Diag.estadoWA = "carregando"; Diag.ultimoSinal = agora
                Diag.ouvidoAte = Diag.escuta.ultimaWeb; web?.reload()
            }
            if (Diag.estadoWA == "conectado") {
                if (quedaDesde > 0) Diag.evento("reconectou", "depois de ${(agora - quedaDesde) / 1000} s")
                quedaDesde = 0; avisouQueda = false; recargas = 0
            }
            // Página presa ("sem login" sem QR, ou carregando demais) mas ainda mandando sinal: recarrega até 3 vezes seguidas.
            if (!pausado && recargas < 3 && Motor.travado(Diag.estadoWA, agora - Diag.desdeEstado, Conexao.esperandoPessoa(agora))) {
                recargas++
                Diag.evento("whatsapp", "${Diag.estadoWA} há ${(agora - Diag.desdeEstado) / 1000} s sem QR — recarregando ($recargas/3)")
                Diag.estadoWA = "carregando"; Diag.ultimoSinal = agora
                Diag.ouvidoAte = Diag.escuta.ultimaWeb; web?.reload()
            }
            // Surdo: conectado e com sinal, mas o celular avisou 2+ mensagens em 90 s e nenhuma chegou pelo Web.
            if (Diag.escuta.surdo(agora)) surdo("${Diag.escuta.semWeb} mensagens avisadas pelo celular e nenhuma pelo WhatsApp Web desde ${Diag.quando(Diag.escuta.ultimaWeb)}", null)
            // Desconectado de verdade = o WhatsApp mostra QR (ou já recarregou 3 vezes e nada).
            val semLogin = Diag.estadoWA == "sem login" && (Conexao.qr.isNotBlank() || recargas >= 3)
            val ruim = semLogin || (quedaDesde > 0 && agora - quedaDesde > 600_000)
            if (ruim && !avisouQueda && !pausado) { avisouQueda = true; alerta(if (semLogin) "O WhatsApp foi desconectado. Abra o app e toque em Conectar." else "WhatsApp Web sem resposta há 10 min.") }
            atualizarAviso()
            Atualizacao.verificarDeTempoEmTempo(this@ZapService)
            Planilha.talvez(this@ZapService)
            // Planilha sem sincronizar há 1 h (link fora do ar, sem internet): as respostas podem estar velhas. Avisa uma vez a cada 6 h.
            if (Armazem.config().fonte == "planilha" && Planilha.ultima > 0 && agora - Planilha.ultima > 3600_000 && agora - avisouPlanilha > 6 * 3600_000) {
                avisouPlanilha = agora; alerta("A planilha não sincroniza há ${(agora - Planilha.ultima) / 60_000} min (${Planilha.situacao.ifBlank { "sem resposta" }}). As respostas podem estar desatualizadas.")
            }
            Diag.escuta.ultimaWeb.takeIf { it > 0 }?.let { prefs(this@ZapService).edit().putLong("ouvido", it).apply() }
            Diag.aparelho(this@ZapService)   // 0.7.32: tela/doze/poupança/Wi-Fi a cada 20 s, para cruzar com a entrega do Web
            h.postDelayed(this, 20_000)   // de 20 em 20 s: a página travada é percebida rápido
        }
    }

    private fun atualizarAviso() = getSystemService(android.app.NotificationManager::class.java)
        .notify(1, aviso("WhatsApp Web: ${Diag.estadoWA} · respostas ${if (Armazem.config().ligado) "ligadas" else "desligadas"}"))

    private fun abrirApp() = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)

    private fun aviso(txt: String): Notification = Notification.Builder(this, ZapApp.CANAL_SERVICO)
        .setSmallIcon(R.drawable.ic_notif).setContentTitle("Zap Responder rodando").setContentText(txt)
        .setOngoing(true).setContentIntent(abrirApp()).build()

    private fun alerta(txt: String) {
        Diag.evento("alerta", txt)
        getSystemService(android.app.NotificationManager::class.java).notify(2, Notification.Builder(this, ZapApp.CANAL_ALERTA)
            .setSmallIcon(R.drawable.ic_notif).setContentTitle("Zap Responder").setContentText(txt)
            .setStyle(Notification.BigTextStyle().bigText(txt)).setAutoCancel(true).setContentIntent(abrirApp()).build())
    }

    /** Roda um comando da ponte no WhatsApp Web escondido (tela Conectar). */
    fun js(codigo: String) = h.post { web?.evaluateJavascript(codigo, null) }

    /**
     * WhatsApp Web surdo (conectado, mas sem entregar mensagens): anota a sonda da página e recarrega. No máx. 1 vez a cada 3 min (15 min depois de 2 recargas sem efeito).
     * sonda = o que a página já mandou; null = pergunta agora (__zapSonda) antes de recarregar.
     */
    fun surdo(motivo: String, sonda: String?) = h.post {
        val agora = System.currentTimeMillis()
        // 0.7.21: depois de 2 recargas seguidas sem nenhuma mensagem chegar pelo Web (log de 18/11: 41 min surdo, 3 recargas em 15 min sem efeito), espera 15 min.
        val semEfeito = if (surdoDesde != 0L && Diag.escuta.ultimaWeb >= surdoDesde) 0 else surdoSeguidos
        if (!Armazem.config().recargaSurdo && !pausado && Diag.estadoWA == "conectado" && agora - surdoEm >= 180_000) { surdoEm = agora; Diag.evento("whatsapp", "surdo: $motivo — recarga automática DESLIGADA (opção): só anotei"); Diag.somar("surdo (sem recarregar)"); return@post }
        if (pausado || Diag.estadoWA != "conectado" || agora - surdoEm < (if (semEfeito >= 2) 900_000 else 180_000)) return@post
        surdoEm = agora
        // v0.6.7: ainda baixando o histórico (logo depois de conectar: SYNCING/PAIRING). Recarregar reinicia a sincronização e ela nunca
        // termina (A05, 10/11: preso desde 15:21 com recargas a cada 5 min). Espera terminar.
        if (Diag.redeModo == "SYNCING" || Diag.redeEstado in setOf("SYNCING", "PAIRING", "OPENING", "RESUMING")) {
            Diag.evento("whatsapp", "surdo: $motivo — mas o WhatsApp Web ainda está sincronizando (${Diag.redeModo}/${Diag.redeEstado}): esperando terminar, sem recarregar")
            return@post
        }
        Diag.evento("whatsapp", "surdo: $motivo — recarregando")
        // Recarregar não resolveu 3 vezes seguidas (nenhuma mensagem chegou entre elas): só sair e entrar de novo costuma resolver (10/11).
        if (Diag.escuta.ultimaWeb < surdoDesde || surdoDesde == 0L) surdoSeguidos++ else surdoSeguidos = 1
        if (surdoSeguidos == 1) surdoDesde = agora
        if (surdoSeguidos >= 3 && agora - avisouSurdo > 3600_000) {
            avisouSurdo = agora
            alerta("O WhatsApp Web deste celular não recebe mensagens há ${(agora - Diag.escuta.ultimaWeb.coerceAtLeast(surdoDesde - 300_000)) / 60_000} min, mesmo recarregando. Abra o app, toque em WhatsApp, saia e conecte de novo.")
        }
        Diag.somar("surdo")
        fun recarregar(s: String?) {
            s?.takeIf { it.length > 2 }?.let { Diag.evento("sonda", it.take(300)) }
            Diag.ouvidoAte = Diag.escuta.ultimaWeb   // a última mensagem que chegou de verdade (Responder Mensagens Perdidas busca dali em diante)
            Diag.escuta.recomecar()                   // conta de novo depois da recarga
            Diag.estadoWA = "carregando"; Diag.ultimoSinal = System.currentTimeMillis()
            web?.reload()
        }
        if (sonda != null) recarregar(sonda)
        else web?.evaluateJavascript("window.__zapSonda?__zapSonda():''") { r -> recarregar(runCatching { org.json.JSONTokener(r).nextValue() as? String }.getOrNull()) } ?: recarregar(null)
    }

    private var semRedeDesde = 0L
    private val rede = object : android.net.ConnectivityManager.NetworkCallback() {
        override fun onLost(network: android.net.Network) { h.post { if (semRedeDesde == 0L) semRedeDesde = System.currentTimeMillis() } }
        override fun onAvailable(network: android.net.Network) {
            h.post {
                val fora = if (semRedeDesde > 0) System.currentTimeMillis() - semRedeDesde else 0; semRedeDesde = 0
                if (fora < 20_000 || pausado) return@post
                h.postDelayed({
                    Diag.evento("whatsapp", "internet voltou depois de ${fora / 1000} s — recarregando o WhatsApp Web")
                    Diag.ouvidoAte = Diag.escuta.ultimaWeb; Diag.escuta.recomecar()
                    Diag.estadoWA = "carregando"; Diag.ultimoSinal = System.currentTimeMillis(); web?.reload()
                }, 5_000)
            }
        }
    }

    override fun onDestroy() {
        if (atual === this) atual = null
        h.removeCallbacksAndMessages(null)
        fecharWeb()
        trava?.takeIf { it.isHeld }?.release()
        wifi?.takeIf { it.isHeld }?.release()
        Diag.evento("servico", "parado")
        runCatching { getSystemService(android.net.ConnectivityManager::class.java).unregisterNetworkCallback(rede) }
        super.onDestroy()
    }

    companion object {
        @Volatile var atual: ZapService? = null
        const val PAUSAR = "pausar"
        const val RETOMAR = "retomar"
        fun prefs(c: Context) = c.getSharedPreferences("zap", Context.MODE_PRIVATE)
        fun ligado(c: Context) = prefs(c).getBoolean("ligado", false)
        fun iniciar(c: Context, acao: String? = null) = runCatching {
            c.startForegroundService(Intent(c, ZapService::class.java).setAction(acao))
        }.onFailure { Diag.erro("iniciar", it.message) }
        fun parar(c: Context) = c.stopService(Intent(c, ZapService::class.java))
    }
}
