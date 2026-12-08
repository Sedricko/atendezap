package app.zapresponder

import android.app.Notification
import android.app.RemoteInput
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/** Reserva: quando o WhatsApp Web cai, responde as regras de TEXTO pelo botão "Responder" da notificação. */
class Reserva : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification) {
        if (sbn.packageName !in PACOTES) return
        val n = sbn.notification
        if (n.flags and Notification.FLAG_GROUP_SUMMARY != 0) { if (sbn.packageName == pacoteDoRobo(this)) Diag.somar("notificação-resumo do WhatsApp (ignorada)"); return }
        val ex = n.extras
        // 0.7.22: só NOMES dos campos da notificação e do formato do atalho (nunca o conteúdo), para ver o que dá para extrair além do texto (JID da conversa, mídia…)
        runCatching { Diag.formaNotif((if (sbn.packageName == pacoteDoRobo(this)) "robô" else "outro") + " campos=[" + ex.keySet().sorted().joinToString(",") + "] atalho=" + (n.shortcutId?.let { if (it.contains("@")) "jid@" + it.substringAfter('@') else "id" } ?: "nenhum") +
            " canal=" + n.channelId.orEmpty().replace(Regex("[0-9]{5,}"), "#") + " mensagem=[" + ((ex.getParcelableArray(Notification.EXTRA_MESSAGES)?.lastOrNull() as? Bundle)?.keySet()?.sorted()?.joinToString(",") ?: "nenhuma") + "]") }
        val titulo = (ex.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE)?.toString() ?: ex.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: run { Diag.somar("notificação sem título (ignorada)"); return })
            .replace(CONTAGEM, "").trim()   // "João (2 mensagens)" → "João": o nome tem que ser o mesmo do Web (ignorados, pausa, resposta em dobro)
        val texto = (ex.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: ex.getCharSequence(Notification.EXTRA_TEXT))?.toString() ?: run { Diag.somar("notificação sem texto (ignorada)"); return }   // mensagem longa: o texto inteiro
        // 0.7.7: no WhatsApp Business a notificação de grupo nem sempre vem marcada como grupo (14/11: um "contato" que só mandava anúncios longos e nunca
        // existia no Web). Se o título é o nome de um grupo que o Web já viu, é grupo: o robô não responde dentro de grupo.
        // 0.7.23: o WhatsApp Business põe o identificador da CONVERSA como atalho da notificação (confirmado no código do app 2.26.45.83: monta a
        // MessagingStyle e faz `guk.A0P = jid.getRawString()`). Número@s.whatsapp.net = telefone da pessoa (vale mesmo sem estar na agenda); @g.us = grupo.
        val jid = n.shortcutId?.takeIf { it.contains("@") }
        val foneJid = jid?.takeIf { it.endsWith("@s.whatsapp.net") }?.substringBefore('@')?.filter(Char::isDigit).orEmpty()
        // 0.7.24: o canal diz se é conversa individual ou grupo (código do app: canais individual_chat_defaults e group_chat_defaults)
        val canal = n.channelId.orEmpty()
        val grupo = ex.getBoolean(Notification.EXTRA_IS_GROUP_CONVERSATION) || ehGrupo(this, titulo) || jid?.endsWith("@g.us") == true || canal.startsWith("group_chat_defaults")
        // 0.7.38: antes sumia SEM registro. Agora conta e anota (relatório 0.7.37: uma mensagem de frete às 18:44 não aparece em NENHUM evento — nem como "recebida" nem como "não respondeu").
        val acao = n.actions?.firstOrNull { a -> a.remoteInputs?.isNotEmpty() == true } ?: run {
            if (sbn.packageName == pacoteDoRobo(this)) { Diag.somar("notificação sem botão Responder (ignorada)"); Diag.evento("notificação ignorada", "sem botão Responder · ${texto.trim().split(Regex("\\s+")).size} palavra(s) · canal ${n.channelId.orEmpty().replace(Regex("[0-9]{5,}"), "#")} · atalho ${if (jid != null) "jid@" + jid.substringAfter('@') else "nenhum"}") }
            return }
        val chave = "n:$titulo"
        // 0.7.31: o TÍTULO da mesma conversa muda (20/11: o número virou o nome da agenda no meio da conversa) e a chave do "já vi esta mensagem" mudava junto: a mensagem já respondida
        // voltava como "anterior" na notificação seguinte e a resposta saía em DOBRO. O identificador da conversa (atalho da notificação) não muda: ele é a chave quando existe.
        val idConv = jid ?: chave
        val agora = System.currentTimeMillis()
        @Suppress("DEPRECATION") val mensagens = ex.getParcelableArray(Notification.EXTRA_MESSAGES)?.mapNotNull { it as? Bundle } ?: emptyList()
        val hora = mensagens.lastOrNull()?.getLong("time") ?: 0L
        // Uma mensagem (texto + hora). Tudo o que valia para "a última" vale para cada uma das anteriores da mesma notificação.
        fun entrega(texto: String, hora: Long) {
            // 0.7.16: uns 10 s depois de o robô responder pela notificação, o WhatsApp mostra a própria resposta como notificação (com o nome deste WhatsApp no título).
            // Ela entrava como mensagem recebida de um "contato" que nunca existe no Web (15/11: 76 palavras, logo depois de cada resposta) e contava para o "surdo".
            if (ecoDoRobo(texto, agora)) { Diag.somar("eco da resposta do robô na notificação (descartado)"); return }
            // 0.6.14: o WhatsApp mostra de novo notificações antigas quando chega outra mensagem (12/11: as mesmas 4 às 19:25, 19:40 e 19:54).
            // Elas contavam como mensagens novas: recarga por "surdo" à toa e risco de responder a mesma de novo. A hora da mensagem diz que é a mesma.
            // 0.7.28: a chave é a HORA da mensagem (igual para a "última" e para a mesma mensagem quando aparece como "anterior" numa notificação nova). Antes a "última" usava o
            // texto de EXTRA_TEXT e a "anterior" o texto do pacote: se diferissem (formatação, emoji, corte), a mesma mensagem entrava de novo e a resposta saía em DOBRO (19/11).
            val k = if (hora > 0) "$idConv|$hora" else "$idConv|$texto|0"
            synchronized(vistas) {
                vistas.entries.removeAll { agora - it.value > if (hora > 0) Motor.DIA else 3_600_000 }
                if (vistas.put(k, agora) != null) { Diag.somar("notificações repetidas (descartadas)"); return }
            }
            // Escuta: conta a mensagem avisada pelo celular (só do WhatsApp que é o número do robô; o outro, se houver, é de outro número).
            synchronized(recentes) { recentes.add(Triple(titulo, sbn.packageName, agora)); while (recentes.size > 30) recentes.removeAt(0) }
            if (sbn.packageName == pacoteDoRobo(this)) Diag.escuta.notificacao(agora)
            // v0.6.5: só responde notificação do WhatsApp do robô. Antes respondia qualquer um: no celular com o WhatsApp pessoal,
            // se o Web caísse, as regras do robô iam para os contatos pessoais.
            if (sbn.packageName != pacoteDoRobo(this)) { Diag.somar("notificações do outro WhatsApp (descartadas)"); return }
            val c = Armazem.config(); val web = webOk()
            // v0.6.9 "Receber Pela Notificação Também": a notificação vem do app principal e não sofre o atraso do Web.
            if (!(c.notifTambem || (!web && c.reserva))) { Diag.somar("notificações não usadas (opções desligadas)"); return }
            acoes[chave] = acao
            val m = Recebida(chave, titulo, grupo, texto, "notif", fone = foneJid.ifEmpty { fonesDaAgenda(titulo) }, conv = ex.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE) != null)
            if (web) Atendente.recebidaDepois(m, 8_000) else Atendente.recebida(m)
        }
        // 0.7.24: a notificação guarda as últimas mensagens da conversa. Se duas chegaram antes de o app ler, "o texto" é só a última e a outra se perdia.
        // Entram as ANTERIORES que são de outra pessoa (quem manda é a pessoa; sem remetente = o próprio dono), de até 3 min atrás e ainda não vistas, em ordem.
        var extras = 0
        for (b in mensagens.dropLast(1)) {
            val t = b.getCharSequence("text")?.toString() ?: continue
            val tm = b.getLong("time"); val deOutro = b.containsKey("sender_person") || b.containsKey("sender")
            if (!deOutro || tm <= 0 || agora - tm > 180_000 || synchronized(vistas) { vistas.containsKey("$idConv|$tm") }) continue
            entrega(t, tm); extras++
        }
        if (extras > 0) Diag.somar("mensagens anteriores lidas da mesma notificação")
        entrega(texto, hora)
    }

    /**
     * A notificação só traz o nome. Os números desse nome na agenda deste celular (separados por ";") deixam "Contatos Ignorados" comparar
     * pelo número mesmo quando o nome da lista (ex.: importada de CSV) está escrito diferente. "" = título já é número, sem permissão ou não achou.
     */
    private fun fonesDaAgenda(titulo: String): String = if (titulo.count(Char::isDigit) >= 8) "" else runCatching {
        contentResolver.query(android.provider.ContactsContract.CommonDataKinds.Phone.CONTENT_URI, arrayOf(android.provider.ContactsContract.CommonDataKinds.Phone.NUMBER),
            android.provider.ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " = ?", arrayOf(titulo), null)?.use { c ->
            buildList { while (c.moveToNext() && size < 10) c.getString(0)?.let(::add) } }.orEmpty().joinToString(";")
    }.getOrDefault("")

    companion object {
        private var grupos: MutableSet<String>? = null
        private fun gruposDe(c: Context) = grupos ?: ZapService.prefs(c).getStringSet("gruposNomes", emptySet())!!.toMutableSet().also { grupos = it }
        private fun ehGrupo(c: Context, titulo: String) = Motor.soLetras(titulo).let { it.isNotEmpty() && it in synchronized(this) { gruposDe(c) } }
        /** O WhatsApp Web recebeu mensagem deste grupo: guarda o nome (só letras e números), para reconhecer a notificação dele. */
        fun grupoVisto(titulo: String) {
            val ctx = instancia ?: return; val t = Motor.soLetras(titulo)
            if (t.isEmpty()) return
            synchronized(this) { val g = gruposDe(ctx); if (g.size < 2000 && g.add(t)) ZapService.prefs(ctx).edit().putStringSet("gruposNomes", HashSet(g)).apply() }
        }
        val PACOTES = setOf("com.whatsapp", "com.whatsapp.w4b")
        val CONTAGEM = Regex("\\s*\\(\\d+\\s+(novas?\\s+)?(mensage(m|ns)|messages?)\\)\\s*:?\\s*$", RegexOption.IGNORE_CASE)
        private val recentes = mutableListOf<Triple<String, String, Long>>()   // título, pacote, quando (últimas notificações)

        /** Só um WhatsApp instalado: é ele. Os dois: o aprendido (a mesma conversa chegou pela notificação e pelo Web). */
        /** "WhatsApp do Robô Neste Celular": auto (aprende), com.whatsapp, com.whatsapp.w4b ou nenhum (o número do robô está em outro celular). */
        fun escolha(c: Context) = ZapService.prefs(c).getString("pacoteEscolha", "auto")!!
        fun pacoteDoRobo(c: Context): String {
            when (val e = escolha(c)) { "nenhum" -> return ""; "auto" -> {}; else -> return e }
            if (Diag.pacoteRobo.isEmpty()) Diag.pacoteRobo = ZapService.prefs(c).getString("pacoteRobo", "")!!
            if (Diag.pacoteRobo.isEmpty()) PACOTES.filter { p -> runCatching { c.packageManager.getPackageInfo(p, 0) }.isSuccess }.singleOrNull()?.let { Diag.pacoteRobo = it }
            return Diag.pacoteRobo
        }

        /** Chegou mensagem pelo WhatsApp Web: zera a escuta e, se a mesma conversa acabou de notificar, aprende qual WhatsApp é o do robô. */
        fun chegouPeloWeb(nome: String) {
            val agora = System.currentTimeMillis()
            Diag.escuta.web(agora)
            val ctx = instancia ?: return
            if (escolha(ctx) != "auto" || ZapService.prefs(ctx).getString("pacoteRobo", "")!!.isNotEmpty()) return
            val p = synchronized(recentes) { recentes.lastOrNull { agora - it.third < 30_000 && Escuta.mesmoNome(it.first, nome) }?.second } ?: return
            ZapService.prefs(ctx).edit().putString("pacoteRobo", p).apply(); Diag.pacoteRobo = p
            Diag.evento("escuta", "WhatsApp do robô no celular: $p")
        }
        private val vistas = HashMap<String, Long>()
        private val enviadas = HashMap<String, Long>()   // respostas que o robô mandou pela notificação (só letras e números) → quando
        /** O texto desta notificação é uma resposta que o robô mandou pela notificação nos últimos 10 min? (a notificação pode cortar o fim do texto) */
        private fun ecoDoRobo(texto: String, agora: Long): Boolean = Motor.soLetras(texto).let { t -> t.length >= 20 && synchronized(enviadas) {
            enviadas.entries.removeAll { agora - it.value > 600_000 }
            enviadas.keys.any { it.startsWith(t) || t.startsWith(it) } } }
        private val acoes = java.util.Collections.synchronizedMap(object : LinkedHashMap<String, Notification.Action>() {
            override fun removeEldestEntry(e: MutableMap.MutableEntry<String, Notification.Action>?) = size > 300 })
        @Volatile var instancia: Reserva? = null

        /** O WhatsApp Web está respondendo? Então a reserva fica quieta. */
        fun webOk() = ZapService.atual != null && Diag.estadoWA == "conectado" && System.currentTimeMillis() - Diag.ultimoSinal < 150_000

        fun responder(chave: String, texto: String): Boolean {
            val a = acoes[chave] ?: return false
            val ctx = instancia ?: return false
            return runCatching {
                val dados = Bundle(); a.remoteInputs.forEach { dados.putCharSequence(it.resultKey, texto) }
                val i = Intent(); RemoteInput.addResultsToIntent(a.remoteInputs, i, dados)
                a.actionIntent.send(ctx, 0, i)
                Motor.soLetras(texto).takeIf { it.length >= 20 }?.let { synchronized(enviadas) { enviadas[it] = System.currentTimeMillis() } }
                true
            }.getOrElse { Diag.erro("reserva", it.message); false }
        }

        fun permitido(c: Context) = Settings.Secure.getString(c.contentResolver, "enabled_notification_listeners")
            ?.contains(ComponentName(c, Reserva::class.java).flattenToString()) == true
    }

    override fun onListenerConnected() { instancia = this; Diag.evento("reserva", "notificações ligadas") }
    override fun onListenerDisconnected() { if (instancia === this) instancia = null }
}
