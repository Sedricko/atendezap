package app.zapresponder

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import org.json.JSONObject

/** O que mandar para uma mensagem: textos (vão primeiro, 2 s entre eles) e depois os anexos (cada um com a sua espera). */
data class Envio(val m: Recebida, val nome: String, val textos: List<String>, val anexos: List<Anexo>)

/** Recebe as mensagens (Web ou notificação), pergunta ao Motor (ou à planilha) e envia (ou pede confirmação). */
object Atendente {
    private lateinit var app: Context
    private val h = Handler(Looper.getMainLooper())
    val pendentes = LinkedHashMap<Int, Envio>()   // modo confirmar
    private var seq = 100

    fun iniciar(c: Context) { app = c.applicationContext; caminhos.carregar(ZapService.prefs(app).getString("nomesChats", "{}")!!) }
    /** Telefone da conversa do Web: o número do código (@c.us) ou o que o WhatsApp informou para a conversa @lid. */
    private fun fone(chat: String, fone: String = "") = if (chat.endsWith("@c.us")) chat.substringBefore('@') else fone
    private fun aprender(nome: String, chat: String, fone: String = "") { if (caminhos.aprender(nome, chat, fone(chat, fone))) ZapService.prefs(app).edit().putString("nomesChats", caminhos.guardar()).apply() }
    /** A conversa onde valem pausa, limite e proteção. Pela notificação só existe o nome: a conversa do Web com esse nome, ou a pausada com esse nome. */
    private fun conta(m: Recebida): String = if (m.via != "notif") m.chat else caminhos.chatWeb(m.nome)
        ?: synchronized(Armazem.estado) { Armazem.estado.pausas.entries.firstOrNull { Escuta.mesmoNome(it.value.nome, m.nome) }?.key } ?: m.fone.substringBefore(';').takeIf { it.length >= 8 }?.let { "f:$it" } ?: m.chat   // 0.7.31: sem conversa do Web, o telefone do atalho da notificação identifica a pessoa mesmo se o título trocar de número para nome

    fun recebida(m: Recebida) = h.post { runCatching { processar(m) }.onFailure { Diag.erro("atendente", it.stackTraceToString().take(500)) } }
    /** Pela notificação com o Web ouvindo: espera uns segundos; se a mesma chegar pelo Web, ela vai por lá (com anexos). */
    fun recebidaDepois(m: Recebida, ms: Long) = h.postDelayed({ runCatching { processar(m) }.onFailure { Diag.erro("atendente", it.stackTraceToString().take(500)) } }, ms)
    val caminhos = DoisCaminhos().also { it.aoAtraso = { ms -> Diag.lag(ms) } }
    private var iaDia = 0L; private var iaHoje = 0   // shortcut: a contagem do dia fica na memória (zera se o app reiniciar); guardar em arquivo se o custo preocupar

    /**
     * Imagem com "Ler Texto em Imagens": o texto é lido no próprio celular. Senão, com "Entender Áudios e Imagens", o arquivo vai para a IA.
     * Só se o robô pode responder esta conversa (pausada, ignorada, desligado: nem lê nem gasta a IA). O texto segue como mensagem normal.
     */
    fun recebidaMidia(m: Recebida, mime: String, b64: String) = h.post {
        val c = Armazem.config(); val agora = System.currentTimeMillis()
        val arq = "arquivo baixado (${b64.length * 3 / 4 / 1024} KB)"
        if (synchronized(Armazem.estado) { Motor.bloqueio(m.copy(chat = conta(m)), Armazem.estado, c, agora) } != null) { runCatching { processar(m, listOf("$arq; o robô não pode responder esta conversa: nem leu nem mandou à IA")) }; return@post }
        if (m.tipo == "image" && c.lerImagem) {
            Leitor.ler(b64) { r -> runCatching {
                r.onFailure { Diag.erro("ler imagem", (it.message ?: "falhou").take(200)); processar(m, listOf("$arq; leitor de texto do celular: falhou")) }
                r.onSuccess { t -> Diag.somar("imagens lidas"); processar(m.copy(texto = "${m.texto} $t".trim(), lida = true), listOf("$arq; leitor de texto do celular: leu ${Rotas.palavras(t).size} palavra(s)")) }
            }.onFailure { Diag.erro("atendente", it.stackTraceToString().take(500)) } }
            return@post
        }
        if (Motor.inicioDoDia(agora) != iaDia) { iaDia = Motor.inicioDoDia(agora); iaHoje = 0 }
        val cheio = c.iaTeto > 0 && iaHoje >= c.iaTeto
        if (cheio && iaHoje == c.iaTeto) { iaHoje++; Diag.evento("ia", "limite de ${c.iaTeto} áudios/imagens por dia atingido: os próximos de hoje não vão para a IA") }
        if (cheio || !c.iaMidia || c.iaChave.isBlank()) { runCatching { processar(m, listOf("$arq; IA: " + if (cheio) "limite do dia atingido" else "desligada ou sem chave")) }; return@post }
        iaHoje++
        kotlin.concurrent.thread {
            val r = Ia.pedir(c.iaChave, c.iaModelo, c.iaInstrucao, mime, b64)
            h.post { runCatching {
                r.onFailure { Diag.erro("ia", (it.message ?: "sem resposta").take(200)); processar(m, listOf("$arq; IA: falhou")) }
                r.onSuccess { t -> Diag.somar("entendidos pela IA"); processar(m.copy(texto = "${m.texto} $t".trim(), ia = true), listOf("$arq; IA ($iaHoje hoje): devolveu ${Rotas.palavras(t).size} palavra(s)")) }
            }.onFailure { Diag.erro("atendente", it.stackTraceToString().take(500)) } }
        }
    }
    private val pelaNotificacao = HashMap<String, Pair<Int, Long>>()   // conversa (código do Web) → quantos textos o robô mandou pela notificação e quando

    /** Eu mandei mensagem na mão nesta conversa: pausa conforme "Quando eu assumir a conversa". Aviso do sistema (criptografia, reação…) não pausa. */
    fun minha(chat: String, nome: String, grupo: Boolean, tipo: String, codigo: String) = h.post {
        val agora = System.currentTimeMillis()
        aprender(nome, chat)
        val qual = "${apelido(chat)} · ${TIPOS[tipo.substringBefore('/')] ?: tipo.ifBlank { "?" }} · enviada de ${Motor.origem(codigo)}"
        if (!Motor.deVoce(tipo)) { Diag.evento("deste WhatsApp", "$qual → aviso do sistema, não pausa"); return@post }
        // A resposta que o robô mandou pela notificação volta pelo Web como "enviada de celular" (uns 15 s depois): não é você assumindo.
        // 0.6.14: com o Web atrasado ela volta minutos depois (12/11: 15 a 61 s e mais). Vale por 5 min, uma vez por texto enviado.
        // 14/11 12:52: a resposta saiu pela notificação antes de o Web conhecer a conversa; ficou guardada pelo título ("n:…"). Acha pelo nome ou pelo telefone.
        val chaveEco = if (chat in pelaNotificacao) chat else pelaNotificacao.keys.firstOrNull { k -> k.startsWith("n:") && k.removePrefix("n:").let { t ->
            Escuta.mesmoNome(t, nome) || t.filter(Char::isDigit).let { d -> d.length >= 8 && d.takeLast(8) == fone(chat).filter(Char::isDigit).takeLast(8) } } } ?: chat
        val eco = pelaNotificacao[chaveEco]
        if (Motor.origem(codigo) == "celular" && eco != null && eco.first > 0 && agora - eco.second < 300_000) {
            pelaNotificacao[chaveEco] = eco.first - 1 to eco.second; Diag.evento("deste WhatsApp", "$qual → resposta do robô pela notificação, não pausa"); return@post }
        val atual = Armazem.estado.pausaAtiva(chat, agora)
        val ate = Motor.pausaAssumir(Armazem.config(), grupo, agora, atual) ?: return@post
        if (atual?.ate == ate) return@post
        Armazem.pausar(chat, Pausa(nome, ate, "você assumiu"))
        // Renovar não vira evento. O tempo desde a última resposta do robô ajuda a ver se foi o robô confundido com você.
        if (atual == null) Diag.evento("assumiu", "$qual → conversa pausada" +
            (synchronized(Armazem.estado) { Armazem.estado.auto[chat]?.lastOrNull() }?.let { " · ${(agora - it) / 1000} s depois da última resposta do robô" } ?: " · o robô ainda não tinha respondido esta conversa"))
    }

    /** Apelido da conversa no Diagnóstico: o mesmo para a mesma conversa, sem mostrar nome nem número. */
    fun apelido(chat: String) = "#%04x".format(chat.hashCode() and 0xffff)

    private val TIPOS = mapOf("chat" to "texto", "image" to "foto", "video" to "vídeo", "ptt" to "áudio de voz", "audio" to "áudio", "document" to "arquivo",
        "sticker" to "figurinha", "location" to "localização", "vcard" to "contato", "multi_vcard" to "contatos", "revoked" to "apagada", "poll_creation" to "enquete")

    /** Sonda: uma linha por mensagem recebida — o que chegou (sem o texto) e o que o robô decidiu. */
    private fun sonda(m: Recebida, decisao: String) {
        val n = Rotas.palavras(m.texto).size
        val tipo = (TIPOS[m.tipo] ?: m.tipo.ifBlank { "?" }) + if (m.conv) " · com título de conversa" else ""
        // Contatos Ignorados e "pelos dois caminhos" dependem disto: @lid sem telefone só acha pelo nome; notificação de contato não salvo traz o número no título
        val semNumero = if (m.chat.endsWith("@lid") && m.fone.isBlank()) " · sem número (@lid)" else if (m.via == "notif" && m.nome.count(Char::isDigit) >= 8) " · título é número"
            else if (m.via == "notif") (if (m.fone.isBlank()) " · só o nome (sem número na agenda)" else " · número pela agenda") else ""
        val como = if (rastro.isEmpty()) "" else " | como decidiu: " + rastro.joinToString(" → ")
        rastro.clear()
        Diag.evento("recebida", "${apelido(m.chat)} · ${if (m.via != "web") "notificação" else if (m.recuperada) "WhatsApp Web (perdida, recuperada)" else "WhatsApp Web"}$semNumero · $tipo${if (m.ia) " (entendido pela IA)" else if (m.lida) " (texto lido da imagem)" else ""} · $n palavra(s) → $decisao$como")
    }

    // Sonda (0.7.6, pedido do Johon: "pegar tudo que ela faz e por que, como chegou à decisão"): cada passo da decisão desta mensagem, na ordem.
    // Só contagens e resultados: nunca o texto da mensagem, nome ou número. Vai no fim da linha "recebida" do Diagnóstico.
    private val rastro = ArrayList<String>()
    private fun passo(s: String) { rastro += s }

    private fun processar(m: Recebida, antes: List<String> = emptyList()) {
        val c = Armazem.config()
        val agora = System.currentTimeMillis()
        rastro.clear(); rastro += antes
        // Avisos do sistema (criptografia, modelo de notificação, "aguardando mensagem") não são mensagem de pessoa: uma linha curta e pronto.
        if (m.via == "web" && !Motor.deVoce(m.tipo)) { if (!m.grupo) sonda(m, "não respondeu: aviso do sistema do WhatsApp, não é mensagem de pessoa"); return }
        if (m.via == "web") aprender(m.nome, m.chat, m.fone)
        // A mesma mensagem pelos dois caminhos (Web e notificação, inclusive a perdida que o Web recupera depois) é tratada uma vez só.
        if (caminhos.repetida(m.nome, m.texto, m.via, agora, m.recuperada, if (m.via == "web") fone(m.chat, m.fone) else "")) {
            Diag.somar("pelos dois caminhos")
            if (!m.grupo) sonda(m, "não processou de novo: a mesma mensagem já tinha chegado pelo outro caminho (${if (m.via == "web") "notificação" else "WhatsApp Web"})")
            return
        }
        Diag.somar("recebidas")
        passo("outro caminho: ainda não tinha chegado")
        // Perdida recuperada de uma conversa que o robô já respondeu DEPOIS dela (pela notificação; o Web ainda não sabia): responder agora sairia fora de ordem (15/11 10:13).
        if (m.recuperada && m.t > 0 && synchronized(Armazem.estado) { Armazem.estado.auto[conta(m)]?.any { it > m.t } == true }) { sonda(m, "não respondeu: o robô já respondeu esta conversa depois desta mensagem"); return }
        // Pela notificação, a conversa se chama "n:nome": as pausas e limites ficam no código do Web, achado pelo nome.
        val mb = m.copy(chat = conta(m))
        if (m.via == "notif") passo(if (mb.chat != m.chat) "conversa do Web desta pessoa: achada (${apelido(mb.chat)}), pausa e limite valem os dela" else "conversa do Web desta pessoa: não achada, pausa e limite contam só por este nome")
        if (!m.grupo) rastro += synchronized(Armazem.estado) { Motor.exame(mb, Armazem.estado, c, agora) }
        val b = synchronized(Armazem.estado) { Motor.bloqueio(mb, Armazem.estado, c, agora) }
        if (b?.loop == true) {
            Armazem.pausar(mb.chat, Pausa(m.nome, Long.MAX_VALUE, "anti-loop"))
            alerta("Parei de responder ${m.nome}: parece outro robô respondendo. Libere em Conversas.")
            sonda(m, "não respondeu: ${b.motivo}; conversa pausada até você liberar")
            return
        }
        // Grupo é normal ficar quieto e são muitas mensagens: só conta, não vira linha.
        if (b != null) { if (m.grupo) Diag.somar("grupos ignorados") else sonda(m, "não respondeu: ${b.motivo}"); return }
        val (e, porque) = if (c.fonte == "planilha") planilha(m, c)
            else Motor.decidir(m, Armazem.regras, Armazem.estado, c, agora).let { d ->
                passo("fonte: regras do app (${Armazem.regras.count { it.ligada }} ligadas de ${Armazem.regras.size}): ${d.motivo}")
                d.regra?.let { r -> Envio(m, "regra ${r.nome}", listOf(r.resposta).filter(String::isNotBlank), r.anexos.filter { it.pronto() }) } to d.motivo }
        if (e == null) { sonda(m, "não respondeu: ${porque.trimEnd('.')}"); return }
        passo("modo: ${if (c.confirmar) "confirmar antes de enviar" else "automático"}; envio por ${if (m.via == "web") "WhatsApp Web" else "notificação (só texto)"}: ${e.textos.size} texto(s), ${e.anexos.size} anexo(s)")
        sonda(m, (if (c.confirmar) "aguardando você: " else "respondendo: ") + e.nome)
        if (c.confirmar) {
            pendentes.values.removeAll { it.m.chat == m.chat }
            val id = ++seq; pendentes[id] = e; pedirConfirmacao(id, e)
        } else enviar(e)
    }

    /** Planilha: a linha da rota/palavra-chave; senão "Quando Não Encontrar" (pedido de rota que a planilha não tem). E o porquê. */
    /** As respostas das linhas achadas, com a "Abertura da Resposta" em cima (se houver e a linha for rota). */
    private fun respostas(a: Achado, c: Config) = a.linhas.map { l ->
        listOf(Rotas.abertura(if (a.semCarga) c.aberturaSem else c.aberturaTem, l.chave), l.resposta).filter(String::isNotBlank).joinToString("\n\n") }

    private fun planilha(m: Recebida, c: Config): Pair<Envio?, String> {
        passo("fonte: planilha (${Planilha.linhas.size} linhas)")
        if (c.horarioPlanilha) passo("horário de funcionamento: " + if (Motor.dentro(System.currentTimeMillis(), c)) "dentro" else "fora ✖")
        if (c.horarioPlanilha && !Motor.dentro(System.currentTimeMillis(), c)) return null to "fora do Horário de Funcionamento"
        val l = Rotas.limpar(m.texto, c.ignorar, c.semLinks)
        // Um print tem muito texto além da rota (menus, preços): o lido da imagem não tem limite de palavras; sem rota da planilha, fica quieto.
        // Num cartão de frete a sigla do estado fica solta (em cima da cidade): lida fora de ordem, "MG ITABIRITO SP JACAREÍ" não casava. Na imagem as siglas não contam.
        val texto = if (m.lida) Rotas.palavras(l.texto).filter { it !in Rotas.UFS }.joinToString(" ") else l.texto
        val limite = if (m.lida) -1 else l.limite(c.extras, c.textoSemLimite)
        // 14/11 19:41: um print de 217 palavras foi respondido porque duas cidades de uma rota apareciam em algum lugar dele.
        // Na imagem, "Palavras Além da Rota" passa a valer para o que fica ENTRE a origem e o destino (num cartão de frete elas ficam juntas).
        val entre = if (m.lida) c.extras else -1
        passo("limpeza: ${Rotas.palavras(m.texto).size} palavras → ${Rotas.palavras(texto).size} (Textos a Ignorar: ${c.ignorar.size} cadastrado(s), texto pronto completo: ${if (l.comTexto) "sim" else "não"}; " +
            "links: ${if (!c.semLinks) "contam como palavras" else if (l.links.isBlank()) "nenhum" else "tirou ${l.links.split(" ").size}"}${if (m.lida) "; siglas de estado tiradas (imagem)" else ""})")
        passo("limite de palavras além da rota: " + when { m.lida -> "sem limite no total (texto lido de imagem); entre a origem e o destino: ${if (entre < 0) "sem limite" else "até $entre"}"; limite < 0 -> "sem limite (tem um texto pronto completo)"; else -> "$limite" })
        // "19 palavras → Mensagem sem palavras" confundia (13/11): eram todas de Textos a Ignorar ou links.
        // 0.6.16 (13/11, FreteBras "Página do frete: …/carga-de-igarassu-pe-para-jacarei-sp/…"): com Ignorar Links o link não conta como palavras,
        // mas a rota pode estar SÓ nele. Se o resto da mensagem não tem rota, procura dentro do link (sem limite: são palavras do endereço).
        if (l.links.isNotBlank() && Rotas.procurar(texto, Planilha.linhas, limite, entre).linhas.isEmpty()) {
            val b = Rotas.procurar(l.links, Planilha.linhas, -1)
            passo("o texto não tem rota; procurou dentro do link: " + if (b.linhas.isNotEmpty()) "achou" else "não achou")
            if (b.linhas.isNotEmpty()) return Envio(m, "planilha, ${b.motivo.trimEnd('.')} (rota no link)", respostas(b, c), emptyList()) to b.motivo
        }
        if (Rotas.palavras(texto).isEmpty() && Rotas.palavras(m.texto).isNotEmpty()) return null to "só tinha Textos a Ignorar ou links, nenhuma rota"
        // "Fretes por Pedido": várias rotas na mesma mensagem (ou no mesmo link) = uma resposta por frete, na ordem do pedido.
        for ((t, lim, onde) in listOf(Triple(texto, limite, ""), Triple(l.links, -1, " (rota no link)"))) {
            val todas = if (c.varios > 1 && t.isNotBlank()) Rotas.procurarTodas(t, Planilha.linhas, lim, c.varios, if (onde.isEmpty()) entre else -1) else emptyList()
            if (c.varios > 1 && t.isNotBlank() && onde.isEmpty()) passo("fretes por pedido (até ${c.varios}): ${if (todas.size > 1) "${todas.size} rotas no pedido" else "uma rota só ou nenhuma"}")
            if (todas.size > 1) return Envio(m, "planilha, ${todas.size} fretes do pedido (linhas ${todas.joinToString(", ") { it.linhas.first().linha.toString() }})$onde",
                todas.flatMap { respostas(it, c) }, emptyList()) to ""
        }
        val a = Rotas.procurar(texto, Planilha.linhas, limite, entre)
        passo("busca na planilha: " + if (a.linhas.isNotEmpty()) "achou a linha ${a.linhas.first().linha}${if (a.semCarga) " (sem carga ativa)" else ""}" else a.motivo.trimEnd('.'))
        if (a.linhas.isNotEmpty()) {
            passo("abertura da resposta: " + if (Rotas.abertura(if (a.semCarga) c.aberturaSem else c.aberturaTem, a.linhas.first().chave).isNotEmpty()) "sim" else "não")
            return Envio(m, "planilha, ${a.motivo.trimEnd('.')}", respostas(a, c), emptyList()) to a.motivo
        }
        if (!a.motivo.startsWith("Nenhuma")) return null to a.motivo
        if (m.ia || m.lida) { passo("veio de áudio/imagem: sem rota da planilha, fica quieto"); return null to a.motivo }   // a leitura pode ter errado
        val rota = Rotas.foraDaPlanilha(texto, Planilha.cidades, limite)
        passo("rota fora da planilha (duas cidades conhecidas, em ${Planilha.cidades.nomes.size}): " + if (rota != null) "sim" else "não")
        if (rota == null) return null to a.motivo
        passo("Quando Não Encontrar: " + if (!c.fora) "Não responder ✖" else if (!Armazem.fora().temResposta()) "Responder, mas falta a mensagem ✖" else "Responder")
        if (!c.fora) return null to "rota fora da planilha ($rota); Quando Não Encontrar está em Não responder"
        val r = Armazem.fora().takeIf { it.temResposta() } ?: return null to "rota fora da planilha ($rota), mas falta a mensagem de Quando Não Encontrar"
        return Envio(m, "planilha, rota fora da planilha ($rota)", listOf(r.resposta).filter(String::isNotBlank), r.anexos.filter { it.pronto() }) to ""
    }

    private val ultimosEnvios = HashMap<String, Long>()
    /** 0.7.28: a MESMA resposta (mesmos textos e anexos) para a mesma conversa em menos de 20 s não sai de novo, venha de onde vier (Web, notificação, duas mensagens seguidas). */
    private fun repetidoAgora(e: Envio): Boolean {
        val chave = conta(e.m) + "|" + (e.textos + e.anexos.map { it.nome }).joinToString("¦").hashCode()
        val agora = System.currentTimeMillis()
        synchronized(ultimosEnvios) {
            ultimosEnvios.entries.removeAll { agora - it.value > 120_000 }
            val antes = ultimosEnvios[chave]
            if (antes != null && agora - antes < 20_000) return true
            ultimosEnvios[chave] = agora
        }
        return false
    }

    private fun enviar(e: Envio) {
        if (repetidoAgora(e)) { Diag.somar("resposta idêntica em menos de 20 s (não repeti)"); Diag.evento("atendente", "não repeti: a mesma resposta já saiu há menos de 20 s para esta conversa (${e.nome})"); return }
        val m = e.m
        synchronized(Armazem.estado) { Armazem.estado.registrar(conta(m), System.currentTimeMillis()) }
        Armazem.salvarEstado()
        val ok = if (m.via == "web") ZapService.atual?.let {
            // Os textos vão primeiro (2 s entre eles); depois cada anexo, na ordem, esperando os segundos de cada um.
            // 0.7.26 "Ritmo da Resposta": a WhatsApp avisa que detecta "ferramentas que mandam mensagens automáticas". Resposta imediata e sempre 2 s entre as mensagens é padrão de robô:
            // com a opção ligada, espera um tempo sorteado antes da 1ª, mostra "digitando…" e varia a pausa entre as seguintes.
            val ritmo = Armazem.config().ritmoHumano
            val primeira = when (ritmo) { 1 -> (2..6).random(); 2 -> (4..12).random(); else -> 0 }
            val envios = e.textos.mapIndexed { i, t -> (if (i == 0) primeira else if (ritmo > 0) (2..5).random() else 2) to "window.__zapEnviar&&__zapEnviar(${q(m.chat)},${q(t)})" } +
                e.anexos.map { a -> a.espera.coerceAtLeast(1) to when (a.tipo) {
                    "grupo" -> "window.__zapEnviar&&__zapEnviar(${q(m.chat)},${q(a.nome)})"
                    "contato" -> "window.__zapEnviarContato&&__zapEnviarContato(${q(m.chat)},${q(a.numero)},${q(a.nome)})"
                    "local" -> "window.__zapEnviarLocal&&__zapEnviarLocal(${q(m.chat)},${a.lat},${a.lng},${q(a.nome)})"
                    else -> "window.__zapEnviarArquivo&&__zapEnviarArquivo(${q(m.chat)},${q(a.arquivo)},${q(a.mime)},${q(a.nome)}," +
                        "${q(when (a.tipo) { "midia" -> ""; "audio" -> "audio"; else -> "document" })},\"\",${a.voz})"
                } }
            var quando = 0L
            for ((espera, js) in envios) {
                quando += espera * 1000L
                if (ritmo > 0 && js.startsWith("window.__zapEnviar&&")) h.postDelayed({ ZapService.atual?.js("window.__zapDigitando&&__zapDigitando(${q(m.chat)},3000)") }, (quando - 3000L).coerceAtLeast(0))
                h.postDelayed({ ZapService.atual?.js(js) }, quando)
            }
            true
        } ?: false
        else {
            // Link de grupo é texto: vai também pela notificação. Os outros anexos não.
            val textos = e.textos + e.anexos.filter { it.tipo == "grupo" }.map { it.nome }
            if (e.anexos.any { it.tipo != "grupo" }) Diag.evento("reserva", "anexo não vai pela notificação (só texto): ${e.nome}")
            val ritmoN = Armazem.config().ritmoHumano
            var quandoN = when (ritmoN) { 1 -> (2..6).random() * 1000L; 2 -> (4..12).random() * 1000L; else -> 0L }   // 0.7.26: mesmo ritmo da resposta pelo Web
            textos.forEachIndexed { i, t -> if (i > 0) quandoN += if (ritmoN > 0) (2..5).random() * 1000L else 2000L; val q = quandoN; h.postDelayed({ Reserva.responder(m.chat, t) }, q) }
            // Soma com o que ainda não voltou: duas respostas seguidas pela notificação voltam as duas (13/11 19:49: a 2ª pausou a conversa).
            val agora = System.currentTimeMillis(); val antes = pelaNotificacao[conta(m)]?.takeIf { agora - it.second < 300_000 }?.first ?: 0
            pelaNotificacao[conta(m)] = antes + textos.size to agora
            textos.isNotEmpty() && Reserva.instancia != null
        }
        if (ok) { Diag.somar("respostas"); Diag.evento("respondeu", "${e.nome} · ${if (m.via == "web") "WhatsApp Web" else "reserva (notificação)"}" +
            " · ${e.textos.size} texto(s)" + (if (e.anexos.isNotEmpty()) " + ${e.anexos.size} anexo(s)" else "")) }
        else Diag.erro("envio", "não consegui responder (${m.via}): ${e.nome}")
    }

    private fun q(s: String) = JSONObject.quote(s)

    fun confirmar(id: Int, enviar: Boolean) = h.post {
        val e = pendentes.remove(id) ?: return@post
        app.getSystemService(NotificationManager::class.java).cancel(id)
        if (enviar) enviar(e) else Diag.evento("ignorado por você", e.nome)
    }

    private fun pedirConfirmacao(id: Int, e: Envio) {
        fun acao(nome: String, sim: Boolean) = Notification.Action.Builder(null, nome,
            PendingIntent.getBroadcast(app, id * 2 + if (sim) 1 else 0, Intent(app, Acao::class.java).putExtra("id", id).putExtra("sim", sim), PendingIntent.FLAG_IMMUTABLE)).build()
        val txt = "\"${e.m.texto.take(60)}\" → ${e.textos.firstOrNull().orEmpty().take(120)}" + (if (e.textos.size > 1) " (+${e.textos.size - 1})" else "") +
            (if (e.anexos.isNotEmpty()) " + 📎 ${e.anexos.size}" else "")
        app.getSystemService(NotificationManager::class.java).notify(id, Notification.Builder(app, ZapApp.CANAL_ALERTA)
            .setSmallIcon(R.drawable.ic_notif).setContentTitle("Responder ${e.m.nome}? (${e.nome})").setContentText(txt)
            .setStyle(Notification.BigTextStyle().bigText(txt)).addAction(acao("Enviar", true)).addAction(acao("Ignorar", false)).setAutoCancel(true).build())
    }

    private fun alerta(txt: String) {
        Diag.evento("alerta", txt)
        app.getSystemService(NotificationManager::class.java).notify(2, Notification.Builder(app, ZapApp.CANAL_ALERTA)
            .setSmallIcon(R.drawable.ic_notif).setContentTitle("Zap Responder").setContentText(txt)
            .setStyle(Notification.BigTextStyle().bigText(txt)).setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(app, 0, Intent(app, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)).build())
    }

    class Acao : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) { confirmar(i.getIntExtra("id", -1), i.getBooleanExtra("sim", false)) }
    }
}
