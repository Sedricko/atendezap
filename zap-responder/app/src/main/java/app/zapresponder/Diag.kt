package app.zapresponder

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** Um registro do Diagnóstico: erro ou evento do monitor (queda, reconexão, serviço iniciado...). */
data class Registro(val ts: Long, val tipo: String, val onde: String, val msg: String)

/** Regras puras (testadas em DiagTest): o que fica guardado. */
object Poda {
    const val DIA = 24 * 60 * 60 * 1000L
    /** Erros: só as últimas 24 h (como na extensão). Eventos: os 1000 mais novos (a sonda anota cada mensagem recebida). */
    fun podar(lista: List<Registro>, agora: Long): List<Registro> {
        val erros = lista.filter { it.tipo == "erro" && agora - it.ts < DIA }
        val eventos = lista.filter { it.tipo != "erro" }.sortedByDescending { it.ts }.take(1000)
        return (erros + eventos).sortedByDescending { it.ts }
    }
}

/** Diagnóstico: registro de erros, monitor de eventos e contadores. Fica só no celular (arquivo do app). */
object Diag {
    private lateinit var arq: File
    private val lista = mutableListOf<Registro>()
    private val cont = mutableMapOf<String, Long>()
    @Volatile var ultimoSinal = 0L          // último "estou vivo" do WhatsApp Web
    @Volatile var desdeEstado = 0L           // quando o estado do WhatsApp Web mudou pela última vez
    @Volatile var estadoWA = "desconectado"  // desconectado | carregando | conectado | sem login | pausado
        set(v) { if (v != field) desdeEstado = System.currentTimeMillis(); field = v }
    @Volatile var versaoWA = ""
    @Volatile var ligadoDesde = 0L
    // shortcut: a sonda do servidor fica só na memória (some se o app reiniciar); gravar em arquivo se precisar dela depois de um travamento do app
    @Volatile var sonda = ""; @Volatile var sondaAntes = ""; @Volatile var sondaDesde = ""
    @Volatile var redeModo = ""; @Volatile var redeEstado = ""   // conexão do WhatsApp Web com o servidor (MAIN/NORMAL = pronto; SYNCING = baixando o histórico)
    @Volatile var ouvidoAte = 0L             // última mensagem ouvida antes da última recarga (Responder Mensagens Perdidas)
    val escuta = Escuta()                    // mensagens avisadas pelo celular × chegadas pelo WhatsApp Web
    // 0.7.22: a ENTREGA do WhatsApp Web por minuto (vem da sonda da página a cada 30 s). Fica aqui, no app, e por isso sobrevive às recargas da página.
    private val entrega = java.util.TreeMap<String, String>()
    private val avisosFila = ArrayList<String>()
    fun entrega(json: String) { synchronized(entrega) {
        runCatching {
            val j = JSONObject(json); val l = j.getJSONObject("linha"); l.keys().forEach { entrega[it] = l.getJSONObject(it).toString() }
            while (entrega.size > 720) entrega.pollFirstEntry()
            val e = j.getJSONArray("eventos"); for (i in 0 until e.length()) e.getString(i).let { if (it !in avisosFila) avisosFila += it }
            while (avisosFila.size > 200) avisosFila.removeAt(0)
        }
    } }
    // 0.7.36: o que o WebView TEM guardado do WhatsApp Web (login = IndexedDB + Local Storage). Relatório 0.7.35: o login caiu em TODA instalação por cima (17:45 e 18:00). Registrar no início do serviço e na
    // queda diz se os dados SOBREVIVERAM à atualização (e o WhatsApp pediu pareamento mesmo assim) ou SUMIRAM (problema do app/aparelho).
    fun dadosWebView(ctx: Context, quando: String) { runCatching {
        val raiz = File(ctx.applicationInfo.dataDir, "app_webview"); val agora = System.currentTimeMillis()
        fun tam(f: File): Long = if (f.isFile) f.length() else f.listFiles()?.sumOf { tam(it) } ?: 0L
        fun novo(f: File): Long = if (f.isFile) f.lastModified() else f.listFiles()?.maxOfOrNull { novo(it) } ?: 0L
        val partes = listOf("IndexedDB", "Local Storage", "Cookies", "Session Storage", "Service Worker").mapNotNull { n ->
            raiz.walkTopDown().maxDepth(3).firstOrNull { it.name == n }?.let { "$n ${tam(it) / 1024} KB (mexido há ${(agora - novo(it)) / 60000} min)" } }
        val pm = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
        evento("dados do WhatsApp", "$quando · app ${pm.versionName} instalado em ${java.text.SimpleDateFormat("dd/MM HH:mm", java.util.Locale.US).format(java.util.Date(pm.firstInstallTime))}, atualizado em ${java.text.SimpleDateFormat("dd/MM HH:mm", java.util.Locale.US).format(java.util.Date(pm.lastUpdateTime))} · " + (if (partes.isEmpty()) "SEM dados do WebView (pasta ${if (raiz.exists()) "vazia" else "não existe"})" else partes.joinToString(" · ")))
    } }
    // 0.7.35: INVENTÁRIO do WhatsApp Web (chaves do servidor, limites e funções, com o que mudou desde a leitura anterior) e HISTÓRICO das aberturas da página, em arquivos (sobrevivem ao reinício do app).
    private var ctxArq: Context? = null
    @Volatile var inventarioTexto = ""
    private fun arquivoDe(nome: String) = File(ctxArq!!.filesDir, nome)
    fun inventarioLer(): String = runCatching { arquivoDe("inventario.json").takeIf { it.exists() }?.readText().orEmpty() }.getOrDefault("")
    fun inventarioGravar(atual: String, texto: String) { runCatching { synchronized(this) { arquivoDe("inventario.json").writeText(atual.take(900_000)); inventarioTexto = texto } } }
    /** Resumos de aberturas anteriores da página (sonda): acrescenta ao arquivo, guarda só o fim (150 mil letras). */
    fun aberturaGuardar(desde: String, resumo: String) { runCatching { synchronized(this) { val f = arquivoDe("aberturas.log"); val t = (if (f.exists()) f.readText() else "") + "## aberta às $desde\n${resumo.take(12000)}\n"; f.writeText(if (t.length > 150_000) t.takeLast(150_000) else t) } } }
    private fun aberturasTexto(): String = runCatching { arquivoDe("aberturas.log").takeIf { it.exists() }?.readText()?.takeLast(60_000).orEmpty() }.getOrDefault("")
    // 0.7.32: ESTADO DO APARELHO por minuto, para cruzar com a ENTREGA do Web. Relatório de 20/11 (0.7.31): TODAS as mensagens do Web vieram pela fila do servidor (0 ao vivo o dia inteiro, atraso de até 169 min),
    // enquanto de manhã (08:25–08:52) chegavam ao vivo. Hipótese a testar: Doze / tela apagada / poupança / Wi-Fi sem internet. Letras: T/t tela acesa/apagada · D/d doze · P/p poupança · C/c carregando · W validado/w sem internet/x sem Wi-Fi.
    private val aparelho = java.util.TreeMap<String, String>()
    fun aparelho(ctx: android.content.Context) = runCatching {
        val pm = ctx.getSystemService(android.os.PowerManager::class.java); val cm = ctx.getSystemService(android.net.ConnectivityManager::class.java)
        val bm = ctx.getSystemService(android.os.BatteryManager::class.java); val nc = cm.getNetworkCapabilities(cm.activeNetwork)
        val wifi = nc?.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI) == true; val ok = nc?.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
        val bits = (if (pm.isInteractive) "T" else "t") + (if (pm.isDeviceIdleMode) "D" else "d") + (if (pm.isPowerSaveMode) "P" else "p") + (if (bm.isCharging) "C" else "c") + (if (wifi) (if (ok) "W" else "w") else "x")
        val k = java.text.SimpleDateFormat("yyyy-MM-dd HH:mm", java.util.Locale.US).format(java.util.Date())
        synchronized(aparelho) { aparelho[k] = (aparelho[k].orEmpty() + bits).toSet().joinToString(""); while (aparelho.size > 1500) aparelho.pollFirstEntry() }
    }
    private fun aparelhoTexto(f: String): String { val a = synchronized(aparelho) { aparelho[f] } ?: return ""
        return " · aparelho: " + (if ('T' in a) "tela acesa" else "tela apagada") + (if ('D' in a) ", DOZE" else "") + (if ('P' in a) ", poupança" else "") + (if ('C' in a) ", carregando" else "") + (if ('x' in a) ", sem Wi-Fi" else if ('w' in a) ", Wi-Fi sem internet" else "") }
    /** Por hora: minutos com tela apagada / doze / poupança / sem Wi-Fi e quantas mensagens do Web vieram ao vivo × pela fila. */
    private fun horasTexto(): String = buildString {
        val porHora = java.util.TreeMap<String, IntArray>()   // [minutos, apagada, doze, poupança, semWifi, aoVivo, fila]
        synchronized(aparelho) { aparelho.forEach { (k, a) -> val v = porHora.getOrPut(k.substring(0, 13)) { IntArray(9) }; v[0]++; if ('T' !in a) v[1]++; if ('D' in a) v[2]++; if ('P' in a) v[3]++; if ('x' in a || 'w' in a) v[4]++ } }
        synchronized(entrega) { entrega.forEach { (k, j) -> runCatching { val b = JSONObject(j); val v = porHora.getOrPut(k.substring(0, 13)) { IntArray(9) }; v[5] += b.optInt("m") - b.optInt("mo"); v[6] += b.optInt("mo"); v[7] += b.optInt("pn"); v[8] = maxOf(v[8], b.optInt("pm")) } } }
        if (porHora.isEmpty()) return ""
        appendLine("POR HORA: APARELHO × ENTREGA DO WEB (mais novo primeiro; ao vivo = chegou na hora; fila = veio do servidor depois):")
        porHora.descendingMap().entries.take(30).forEach { (h, v) -> appendLine("${h.substring(8, 10)}/${h.substring(5, 7)} ${h.substring(11)}h · ${v[0]} min medidos · tela apagada ${v[1]} · doze ${v[2]} · poupança ${v[3]} · sem Wi-Fi/sem internet ${v[4]} · mensagens ao vivo ${v[5]} · pela fila ${v[6]} · pausas do JS acima de 3 s: ${v[7]} (maior ${v[8] / 1000} s)") }
        appendLine()
    }
    /** Quanto o Web demorou, depois da notificação, para entregar a MESMA mensagem (últimas 60). */
    private val lags = ArrayDeque<Pair<Long, Long>>()
    fun lag(ms: Long) = synchronized(lags) { lags.addLast(System.currentTimeMillis() to ms); while (lags.size > 60) lags.removeFirst() }
    /** Formato das notificações do WhatsApp (só NOMES de campos, nunca o conteúdo): serve para ver o que dá para extrair delas além do texto. */
    private val formasNotif = LinkedHashMap<String, Int>()
    fun formaNotif(f: String) = synchronized(formasNotif) { if (f in formasNotif || formasNotif.size < 30) formasNotif[f] = (formasNotif[f] ?: 0) + 1 }
    private fun entregaTexto(): String = buildString {
        synchronized(entrega) {
            if (entrega.isNotEmpty()) {
                appendLine("ENTREGA DO WHATSAPP WEB POR MINUTO (mais novo primeiro; só minutos com mensagem ou status; offline = veio da fila do servidor):")
                val fmt = java.text.SimpleDateFormat("yyyy-MM-dd HH:mm", java.util.Locale.US); val sai = java.text.SimpleDateFormat("dd/MM HH:mm", java.util.Locale.US)
                entrega.descendingMap().entries.asSequence().mapNotNull { (k, v) -> runCatching { k to JSONObject(v) }.getOrNull() }.filter { (_, b) -> b.optInt("m") + b.optInt("s") + b.optInt("pn") > 0 }.take(300).forEach { (k, b) ->
                    val h = runCatching { sai.format(fmt.parse(k)!!) }.getOrDefault(k)
                    appendLine("$h msg ${b.optInt("m")} (${b.optInt("mo")} offline) · status ${b.optInt("s")} (${b.optInt("so")}) · recibos ${b.optInt("r")} (${b.optInt("ro")}) · atraso máx ${b.optInt("d") / 60} min ${b.optInt("d") % 60} s${if (b.optInt("pn") > 0) " · pausas do JS ${b.optInt("pn")} (máx ${b.optInt("pm") / 1000} s)" else ""}${aparelhoTexto(k)}")
                }
                appendLine()
            }
            if (avisosFila.isNotEmpty()) { appendLine("AVISOS DA FILA DO SERVIDOR (offline_preview = quantas coisas esperavam este aparelho; mais novo primeiro):"); avisosFila.asReversed().take(40).forEach { appendLine(it) }; appendLine() }
        }
        synchronized(lags) {
            if (lags.isNotEmpty()) {
                val s = lags.map { it.second / 1000 }.sorted()
                appendLine("ATRASO DO WEB × NOTIFICAÇÃO (a mesma mensagem; últimas ${lags.size}): mediana ${s[s.size / 2]} s · máximo ${s.last()} s")
                appendLine(lags.reversed().take(30).joinToString(" · ") { "${java.text.SimpleDateFormat("HH:mm", java.util.Locale.US).format(java.util.Date(it.first))} +${it.second / 1000}s" }); appendLine()
            }
        }
        synchronized(formasNotif) { if (formasNotif.isNotEmpty()) { appendLine("FORMATO DAS NOTIFICAÇÕES (só nomes de campos):"); formasNotif.forEach { (f, n) -> appendLine("${n}× $f") }; appendLine() } }
    }
    @Volatile var pacoteRobo = ""            // o WhatsApp do celular que é o mesmo número do robô (aprendido pelo nome da conversa)

    fun iniciar(ctx: Context) {
        ctxArq = ctx.applicationContext
        arq = File(ctx.filesDir, "diag.json")
        runCatching {
            val j = JSONObject(arq.readText())
            val a = j.getJSONArray("lista")
            synchronized(lista) { for (i in 0 until a.length()) a.getJSONObject(i).let { lista += Registro(it.getLong("ts"), it.getString("tipo"), it.getString("onde"), it.getString("msg")) } }
            val c = j.getJSONObject("cont"); synchronized(cont) { c.keys().forEach { cont[it] = c.getLong(it) } }
        }
    }

    fun erro(onde: String, msg: String?) = anotar("erro", onde, msg ?: "?")
    fun evento(onde: String, msg: String) = anotar("evento", onde, msg)

    fun somar(chave: String, n: Long = 1) { synchronized(cont) { cont[chave] = (cont[chave] ?: 0) + n }; salvar() }
    fun registros(): List<Registro> = synchronized(lista) { lista.toList() }
    /** Apaga o registro inteiro (erros e eventos) e zera os contadores. */
    fun limpar() { synchronized(lista) { lista.clear() }; synchronized(cont) { cont.clear() }; salvar() }

    private fun anotar(tipo: String, onde: String, msg: String) {
        synchronized(lista) {
            lista.add(0, Registro(System.currentTimeMillis(), tipo, onde, msg.take(1500)))
            val p = Poda.podar(lista, System.currentTimeMillis()); lista.clear(); lista += p
        }
        salvar()
    }

    // 0.6.13: gravava o arquivo inteiro (até 1000 eventos) a cada evento, na linha de quem chamou: com 30 mensagens de uma vez travava o celular.
    // Agora junta tudo e grava no máximo a cada 3 s, fora da linha principal.
    private val gravador = java.util.concurrent.Executors.newSingleThreadScheduledExecutor()
    private val marcado = java.util.concurrent.atomic.AtomicBoolean(false)
    private fun salvar() {
        if (marcado.compareAndSet(false, true)) gravador.schedule({ marcado.set(false); gravar() }, 3, java.util.concurrent.TimeUnit.SECONDS)
    }
    private fun gravar() {
        if (!::arq.isInitialized) return
        val j = JSONObject()
        val a = JSONArray()
        synchronized(lista) { lista.forEach { a.put(JSONObject().put("ts", it.ts).put("tipo", it.tipo).put("onde", it.onde).put("msg", it.msg)) } }
        j.put("lista", a)
        j.put("cont", JSONObject(synchronized(cont) { cont.toMap() }))
        runCatching { arq.writeText(j.toString()) }
    }

    /** Texto do relatório para mandar ao Claude (sem mensagens nem telefones: só contagens e eventos técnicos). */
    fun relatorio(ctx: Context): String = buildString {
        appendLine("Relatório Zap Responder ${BuildConfig.VERSION_NAME} · Android ${android.os.Build.VERSION.RELEASE} (API ${android.os.Build.VERSION.SDK_INT}) · ${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}")
        appendLine("WhatsApp Web: $estadoWA ${versaoWA.ifBlank { "" }} · último sinal: ${quando(ultimoSinal)} · ligado desde: ${quando(ligadoDesde)}")
        appendLine("Escuta: última mensagem pelo Web: ${quando(escuta.ultimaWeb)} · avisadas pelo celular sem chegar pelo Web: ${escuta.semWeb}" + (if (escuta.atrasadaEm > 0) " · última mensagem ANTIGA entregue pelo Web (atrasada): ${quando(escuta.atrasadaEm)}" else "") +
            " · WhatsApp do robô no celular: ${when (Reserva.escolha(ctx)) { "nenhum" -> "não está neste celular (sem reserva e sem conferência)"; "auto" -> Reserva.pacoteDoRobo(ctx).ifBlank { "ainda não identificado" } + " (automático)"; else -> Reserva.escolha(ctx) + " (escolhido)" }}")
        appendLine("Gerado: ${quando(System.currentTimeMillis())}")
        val c = Armazem.config()
        appendLine("Resposta automática: ${if (c.ligado) "LIGADA" else "DESLIGADA"} · modo: ${if (c.confirmar) "confirmar antes" else "automático"} · reserva: ${if (Reserva.permitido(ctx)) "liberada" else "sem acesso"}${if (c.reserva) "" else " (desligada)"}")
        appendLine(if (c.fonte == "planilha") "Fonte: planilha · ${Planilha.linhas.size} linhas · sincronizada: ${quando(Planilha.ultima)} · palavras além da rota: ${if (c.extras < 0) "qualquer" else "até ${c.extras}"}" +
            (Planilha.situacao.takeIf { it.isNotEmpty() }?.let { " · ERRO: $it" } ?: "") +
            "\nPlanilha, opções: textos a ignorar: ${c.ignorar.size} · sem limite com texto pronto: ${if (c.textoSemLimite) "ligado" else "desligado"}" +
            " · ignorar links: ${if (c.semLinks) "ligado" else "desligado"} · quando não encontrar: ${if (c.fora) "responder" else "não responder"}" +
            " · cidades conhecidas: ${Planilha.cidades.nomes.size} · respeitar horário: ${if (c.horarioPlanilha) "ligado" else "desligado"}" +
            " · fretes por pedido: ${if (c.varios > 1) "até ${c.varios}" else "só um"} · abertura da resposta: ${listOfNotNull("com carga".takeIf { c.aberturaTem.isNotBlank() }, "sem carga".takeIf { c.aberturaSem.isNotBlank() }).joinToString(" e ").ifEmpty { "desligada" }}"
            else "Fonte: regras do app · ${Armazem.regras.size} regras (${Armazem.regras.count { it.ligada }} ligadas)")
        val dias = listOf(1 to "Dom", 2 to "Seg", 3 to "Ter", 4 to "Qua", 5 to "Qui", 6 to "Sex", 7 to "Sáb").filter { it.first in c.dias }.joinToString(",") { it.second }
        appendLine("Ajustes: proteção contra robôs: ${if (c.robo > 0) "${c.robo} respostas por minuto" else "desligada"} · contatos ignorados: ${c.ignorados.size}" +
            " · mensagens perdidas: ${if (c.recuperar > 0) "responde até ${c.recuperar} min" else "desligado"}" +
            " · receber pela notificação também: ${if (c.notifTambem) "ligado" else "desligado"}" +
            " · presença: ${if (c.presencaDisponivel) "DISPONÍVEL (teste)" else "indisponível (padrão)"} · ritmo da resposta: ${when (c.ritmoHumano) { 1 -> "curto (2–6 s)"; 2 -> "médio (4–12 s)"; else -> "imediato" }} · Wi-Fi sempre ligado: ${if (c.wifiAlto) "sim (teste)" else "não"} · prioridade da página: ${if (c.paginaPrioridade) "alta (teste)" else "normal"} · lote da fila: ${if (c.loteFila) "maior (teste)" else "padrão"} · recarga por surdo: ${if (c.recargaSurdo) "ligada" else "DESLIGADA"} · sonda do servidor: ${if (c.sondaServidor) "ligada" else "desligada"} · ler texto em imagens: ${if (c.lerImagem) "ligado" else "desligado"} · entender áudios e imagens: ${if (!c.iaMidia) "desligado" else if (c.iaChave.isBlank()) "ligado, falta a chave" else "ligado (${c.iaModelo.ifBlank { Ia.MODELO }}, até ${if (c.iaTeto > 0) c.iaTeto else "sem limite"}/dia)"}")
        appendLine("Ajustes: limite ${c.teto}/dia por conversa · ao assumir: ${when (c.assumirMin) { 0 -> "não pausa"; -1 -> "pausa até liberar"; -2 -> "pausa até o fim do dia"; else -> "pausa ${c.assumirMin} min" }}" +
            " · horário: $dias ${"%02d:%02d".format(c.inicio / 60, c.inicio % 60)}–${"%02d:%02d".format(c.fim / 60, c.fim % 60)} · conversas pausadas agora: ${Armazem.pausas(System.currentTimeMillis()).size}")
        appendLine("Contadores (desde a última limpeza): " + synchronized(cont) { cont.entries.joinToString { "${it.key}=${it.value}" } })
        appendLine("Funcionar 24h: " + Permissoes.lista(ctx).joinToString { "${if (it.ok) "✓" else "✗"} ${it.nome}" })
        val (erros, eventos) = registros().partition { it.tipo == "erro" }
        appendLine()
        appendLine("ERROS (últimas 24 h): ${erros.size}")
        erros.take(50).forEach { appendLine("${quando(it.ts)} ${it.onde}: ${it.msg}") }
        appendLine()
        appendLine("EVENTOS (mais novo primeiro):")
        eventos.take(120).forEach { appendLine("${quando(it.ts)} ${it.onde}: ${it.msg}") }
        registros().filter { it.onde == "conectividade" }.take(8).takeIf { it.isNotEmpty() }?.let { l -> appendLine(); appendLine("CONECTIVIDADE (últimos avisos das opções de teste):"); l.forEach { appendLine("${quando(it.ts)} ${it.msg}") } }
        appendLine(); append(horasTexto()); append(entregaTexto())
        if (sonda.isNotEmpty()) { appendLine(); appendLine(sonda) }
        if (sondaAntes.isNotEmpty()) { appendLine(); appendLine("ABERTURA ANTERIOR DA PÁGINA — $sondaAntes") }
        if (inventarioTexto.isNotEmpty()) { appendLine(); appendLine(inventarioTexto) }
        aberturasTexto().takeIf { it.isNotEmpty() }?.let { appendLine(); appendLine("ABERTURAS ANTERIORES DA PÁGINA (guardadas no app; mais antigas primeiro; só o fim):"); appendLine(it) }
    }

    fun quando(t: Long) = if (t <= 0) "nunca" else java.text.SimpleDateFormat("dd/MM HH:mm:ss", java.util.Locale.forLanguageTag("pt-BR")).format(java.util.Date(t))
}
