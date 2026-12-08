package app.zapresponder

import org.json.JSONArray
import org.json.JSONObject
import java.text.Normalizer
import java.util.Calendar

/** Anexo da resposta. tipo: midia (foto/vídeo), arquivo, audio (voz = chega como mensagem de voz) local (lat/lng; nome = nome do local), contato (nome + numero) ou grupo (nome = link de convite). arquivo = nome do arquivo guardado em filesDir/anexos ("" = falta escolher). */
data class Anexo(val tipo: String, val arquivo: String = "", val nome: String = "", val mime: String = "", val tamanho: Long = 0, val voz: Boolean = false,
                 val lat: Double? = null, val lng: Double? = null, val numero: String = "",
                 val espera: Int = 2) {   // segundos de espera antes de enviar este item
    /** Já tem o que mandar (arquivo escolhido, ou o lugar no mapa). */
    fun pronto() = when (tipo) { "local" -> lat != null && lng != null; "contato" -> numero.isNotEmpty(); "grupo" -> linkGrupo(nome) == nome; else -> arquivo.isNotEmpty() }
    fun json(): JSONObject = JSONObject().put("tipo", tipo).put("arquivo", arquivo).put("nome", nome).put("mime", mime).put("tamanho", tamanho).put("voz", voz).put("lat", lat).put("lng", lng).put("numero", numero).put("espera", espera)
    companion object {
        fun de(j: JSONObject?) = j?.let { Anexo(it.getString("tipo"), it.optString("arquivo"), it.optString("nome"), it.optString("mime"), it.optLong("tamanho"), it.optBoolean("voz"),
            it.optDouble("lat").takeUnless(Double::isNaN), it.optDouble("lng").takeUnless(Double::isNaN), it.optString("numero"), it.optInt("espera", 2)) }
    }
}

/** Uma regra: se a mensagem tiver uma das palavras ou frases-chave, responde com o texto. A de cima tem prioridade. */
data class Regra(
    val id: Long,
    val nome: String = "Nova regra",
    val ligada: Boolean = true,
    val palavras: List<String> = emptyList(),
    val resposta: String = "",
    val quando: String = "sempre",   // sempre, dentro, fora (do horário de funcionamento)
    val variacoes: String = "exata", // exata, plural (plural/feminino/diminutivo/repetidas), digitacao (+ 1 letra errada em palavras longas)
    val onde: String = "qualquer",   // onde procurar: igual, comeca, termina, curta, qualquer
    val maxPalavras: Int = 6,        // "curta": a mensagem pode ter até tantas palavras
    val excecoes: List<String> = emptyList(),  // "Não Responder Se Tiver"
    val todas: Boolean = false,               // "Exigir Todas as Palavras"
    val anexos: List<Anexo> = emptyList(),   // vão em ordem, depois da mensagem
) {
    /** Tem o que mandar: texto e/ou algum anexo já escolhido. */
    fun temResposta() = resposta.isNotBlank() || anexos.any { it.pronto() }

    fun json(): JSONObject = JSONObject().put("id", id).put("nome", nome).put("ligada", ligada)
        .put("palavras", JSONArray(palavras)).put("resposta", resposta).put("quando", quando).put("variacoes", variacoes).put("onde", onde).put("maxPalavras", maxPalavras).put("excecoes", JSONArray(excecoes)).put("todas", todas).put("anexos", JSONArray(anexos.map { it.json() }))

    companion object {
        private fun lista(a: JSONArray?) = a?.let { (0 until it.length()).map(it::getString) } ?: emptyList()
        fun de(j: JSONObject) = Regra(j.getLong("id"), j.optString("nome", "Regra"), j.optBoolean("ligada", true),
            lista(j.optJSONArray("palavras")),
            // "respostas" (lista) = regras criadas na 0.2.0/0.2.1: aproveita a primeira resposta
            j.optString("resposta").ifEmpty { j.optJSONArray("respostas")?.optString(0).orEmpty() }, j.optString("quando", "sempre"),
            j.opt("variacoes").let { if (it is String) it else if (it == true) "plural" else "exata" }, // até a 0.2.6 era liga/desliga
            j.optString("onde", "qualquer"), j.optInt("maxPalavras", 6), lista(j.optJSONArray("excecoes")), j.optBoolean("todas"),
            (j.optJSONArray("anexos")?.let { a -> (0 until a.length()).mapNotNull { Anexo.de(a.optJSONObject(it)) } }
                ?: listOfNotNull(Anexo.de(j.optJSONObject("anexo"))))   // até a 0.3.5 era um anexo só
                .map { if (j.has("intervalo")) it.copy(espera = j.optInt("intervalo")) else it })   // na 0.3.6 a espera era uma só, da regra
    }
}

/** Lê o lugar de um link do mapa (Google Maps e parecidos) ou de "latitude, longitude". null = não achou. */
object Mapa {
    private val padroes = listOf("@(-?\\d+\\.\\d+),(-?\\d+\\.\\d+)", "!3d(-?\\d+\\.\\d+)!4d(-?\\d+\\.\\d+)",
        "[?&](?:q|query|ll|destination|daddr|center)=(-?\\d+\\.?\\d*)(?:,|%2C)\\s*(-?\\d+\\.?\\d*)", "^\\s*(-?\\d+\\.\\d+)\\s*[,;]\\s*(-?\\d+\\.\\d+)\\s*$").map(::Regex)
    fun coordenadas(t: String): Pair<Double, Double>? = padroes.firstNotNullOfOrNull { it.find(t) }?.destructured
        ?.let { (a, b) -> a.toDouble() to b.toDouble() }?.takeIf { (a, b) -> a in -90.0..90.0 && b in -180.0..180.0 }
}

/** Link de convite de grupo do WhatsApp achado no texto colado ("Entre no meu grupo: https://chat.whatsapp.com/AbC…"). null = não tem. */
fun linkGrupo(t: String) = Regex("(?:https?://)?chat\\.whatsapp\\.com/(?:invite/)?([A-Za-z0-9]{10,})").find(t)?.let { "https://chat.whatsapp.com/" + it.groupValues[1] }

/**
 * Contatos de um arquivo CSV (Contatos Ignorados): em cada linha, o primeiro campo que é número de WhatsApp vira o número
 * e o primeiro campo com letras vira o nome. Aceita "," ou ";" e o CSV do Google Contatos ("+55 11 9… ::: +55 …" pega o primeiro).
 */
fun contatosCsv(texto: String): List<Pair<String, String>> {
    val linhas = texto.lines().filter { it.isNotBlank() }
    val sep = if (linhas.take(5).sumOf { l -> l.count { it == ';' } } > linhas.take(5).sumOf { l -> l.count { it == ',' } }) ';' else ','
    // 0.7.5: TODOS os números do contato (antes só o primeiro: quem escrevia do 2º número não era ignorado)
    return linhas.flatMap { l ->
        val campos = l.split(sep).map { it.trim().trim('"').trim() }
        val nome = campos.firstOrNull { c -> c.any(Char::isLetter) && numeroWhats(c) == null }.orEmpty()
        campos.flatMap { it.split(":::") }.mapNotNull(::numeroWhats).map { nome to it }
    }.distinctBy { it.second }
}

/** Número do WhatsApp (só dígitos, com DDI) a partir do número da agenda. Sem DDI e com 10–11 dígitos = Brasil (55). null = inválido. */
fun numeroWhats(n: String): String? {
    val d = n.filter(Char::isDigit).trimStart('0')
    return when { n.trim().startsWith("+") || d.length > 11 -> d; d.length in 10..11 -> "55$d"; else -> null }?.takeIf { it.length in 10..15 }
}

/** Mensagem recebida, venha do WhatsApp Web ("web") ou da notificação ("notif"). chat = id da conversa. */
data class Recebida(val chat: String, val nome: String, val grupo: Boolean, val texto: String, val via: String,
                    val tipo: String = "chat",
                    val recuperada: Boolean = false,
                    val fone: String = "",
                    val ia: Boolean = false,
                    val lida: Boolean = false,
                    val t: Long = 0,   // quando foi enviada (só pelo Web; 0 = não sei)
                    val conv: Boolean = false)   // conv = a notificação veio com "título de conversa" (sinal de grupo; por enquanto só vai para a sonda);   // lida = o texto foi lido de uma imagem, no celular;   // o texto veio da IA (áudio ou imagem entendidos)   // fone: telefone da conversa @lid (o WhatsApp Web sabe; "" = não sabe ou não é @lid)   // "Responder Mensagens Perdidas": chegou enquanto o WhatsApp Web estava fora   // tipo do WhatsApp Web: chat (texto), image, video, ptt (voz), audio, document, sticker, location…

data class Pausa(val nome: String, val ate: Long, val motivo: String) {
    fun json(): JSONObject = JSONObject().put("nome", nome).put("ate", ate).put("motivo", motivo)
}

/** Ajustes de atendimento. assumirMin: 0 = não pausa, -1 = até eu liberar, -2 = até o fim do dia. dias: 1 = domingo. */
data class Config(
    val ligado: Boolean = true, val confirmar: Boolean = false,
    val assumirMin: Int = 30, val assumirUltima: Boolean = true, val assumirGrupos: Boolean = true,
    val teto: Int = 20, val dias: Set<Int> = setOf(2, 3, 4, 5, 6), val inicio: Int = 8 * 60, val fim: Int = 18 * 60,
    val reserva: Boolean = true,
    val fonte: String = "app",   // app = regras do app; planilha = linhas da planilha
    val extras: Int = 5,         // planilha: palavras além da rota (-1 = qualquer quantidade)
    val fora: Boolean = false,   // planilha: "Quando Não Encontrar" = responder (com Armazem.fora())
    val ignorar: List<String> = emptyList(),   // planilha: "Textos a Ignorar" (não contam como palavras além da rota)
    val semLinks: Boolean = false,             // planilha: "Ignorar Links"
    val textoSemLimite: Boolean = false,       // planilha: "Sem Limite com Texto Pronto"
    val recuperar: Int = 0,                    // "Responder Mensagens Perdidas": minutos para trás ao reconectar (0 = desligado)
    val varios: Int = 1,                       // "Fretes por Pedido": quantas rotas do mesmo pedido o robô responde (1 = só a melhor, como sempre foi)
    val aberturaTem: String = "", val aberturaSem: String = "",   // "Abertura da Resposta": frase em cima da resposta da rota (com carga / sem carga); "" = não põe
    val lerImagem: Boolean = false,            // "Ler Texto em Imagens" (no próprio celular)
    val ritmoHumano: Int = 0,                  // "Ritmo da Resposta": 0 = imediato (como sempre foi), 1 = 2 a 6 s, 2 = 4 a 12 s antes de responder, com "digitando…" e pausas variadas
    val wifiAlto: Boolean = false,             // TESTE: segura o Wi-Fi ligado (WifiLock) para o Android não pôr o rádio em economia
    val paginaPrioridade: Boolean = false,     // TESTE: o processo da página do WhatsApp com prioridade alta mesmo sem aparecer na tela
    val loteFila: Boolean = false,             // TESTE: pede ao WhatsApp Web lotes maiores ao esvaziar a fila offline (sobrescreve web_offline_dynamic_batch_config)
    val recargaSurdo: Boolean = true,          // recarregar o Web quando ele fica "surdo" (desligado: só anota; serve para comparar)
    val presencaDisponivel: Boolean = false,   // TESTE de atraso: não manda "indisponível" ao WhatsApp (você aparece online); desligado = como sempre foi
    val sondaServidor: Boolean = true,         // "Sonda do Servidor": anota pedidos e respostas do servidor para o Relatório (vale na próxima abertura da página)
    val iaMidia: Boolean = false,              // "Entender Áudios e Imagens" (IA do Google; desligado = nada sai do celular)
    val iaChave: String = "", val iaModelo: String = "", val iaInstrucao: String = "", val iaTeto: Int = 200,   // teto = arquivos por dia (0 = sem limite)
    val horarioPlanilha: Boolean = false,      // "Respeitar Horário": a planilha só responde no Horário de Funcionamento
    val notifTambem: Boolean = true,           // "Receber Pela Notificação Também"
    val robo: Int = 5,                         // "Proteção Contra Robôs": respostas por minuto que contam como robô (0 = desligada)
    val ignorados: List<Pair<String, String>> = emptyList(),   // "Contatos Ignorados": nome e número (da agenda)
)

/** O que o atendimento lembra por conversa (estado.json). */
class Estado {
    val auto = HashMap<String, MutableList<Long>>()   // chat → respostas automáticas das últimas 24 h (limite e anti-loop)
    val pausas = HashMap<String, Pausa>()             // chat → pausa

    fun registrar(chat: String, agora: Long) {
        auto.getOrPut(chat) { mutableListOf() }.apply { add(agora); removeAll { agora - it > Motor.DIA } }
    }

    fun pausaAtiva(chat: String, agora: Long): Pausa? = pausas[chat]?.takeIf { it.ate > agora }
}

/**
 * WhatsApp Web "surdo": a página manda sinal, mas as mensagens não chegam (09/11: 23 min sem nenhuma, conectado).
 * Conferência: o WhatsApp do celular avisa mensagens (notificação) e o Web do app não entrega nenhuma. Puro (testado em MotorTest).
 */
class Escuta {
    var ultimaWeb = 0L; private set
    var semWeb = 0; private set          // notificações seguidas sem nenhuma mensagem pelo Web
    private var desde = 0L
    fun web(agora: Long) { ultimaWeb = agora; semWeb = 0; desde = 0 }
    /** Depois de recarregar: conta de novo, mas guarda a última mensagem que chegou DE VERDADE (antes o horário da recarga ficava no lugar). */
    fun recomecar() { semWeb = 0; desde = 0 }
    fun notificacao(agora: Long) { if (semWeb == 0) desde = agora; semWeb++ }
    /** 0.7.22: o Web entregou uma mensagem ANTIGA (chegando atrasada da fila do WhatsApp): está vivo, só devagar. Recarregar não adianta (log de 18/11: 70 min de atraso, 2 recargas sem efeito). */
    var atrasadaEm = 0L; private set
    fun atrasada(agora: Long) { atrasadaEm = agora }
    /** 2+ mensagens avisadas pelo celular e 90 s desde a primeira, sem nenhuma pelo Web (0.7.19: antes 3 e 2 min; o log de 17/11 mostrou 2–5 min de atraso). */
    fun surdo(agora: Long) = semWeb >= 2 && agora - desde > 90_000 && (atrasadaEm == 0L || agora - atrasadaEm > 600_000)

    companion object {
        /** O nome da notificação é o desta conversa? (nome igual, ou o mesmo número: os 8 últimos dígitos) */
        fun mesmoNome(a: String, b: String): Boolean {
            val da = a.filter(Char::isDigit); val db = b.filter(Char::isDigit)
            val la = Motor.soLetras(a)
            return (la.isNotEmpty() && la == Motor.soLetras(b)) || (da.length >= 8 && db.length >= 8 && da.takeLast(8) == db.takeLast(8))
        }
    }
}

/**
 * "Receber Pela Notificação Também": a mesma mensagem chega pelo WhatsApp Web e pela notificação; a 2ª é ignorada.
 * Mesma mensagem = mesmo texto (60 primeiras letras, a notificação pode cortar) até 3 min, do mesmo nome — ou até 15 s, porque
 * o nome da notificação nem sempre é igual ao do Web (contato sem nome salvo). Também lembra o código da conversa no Web
 * pelo nome, para a mensagem da notificação respeitar a pausa ("você assumiu"). Puro (testado em MotorTest).
 */
class DoisCaminhos {
    private data class Vista(val nome: String, val palavras: List<String>, val t: Long, val via: String, val fone: String)
    /** Os 8 últimos dígitos do telefone: o do Web (número da conversa) ou o que aparece no título da notificação (contato não salvo). */
    private fun f8(nome: String, fone: String) = sequenceOf(fone, nome).map { it.filter(Char::isDigit) }.firstOrNull { it.length >= 8 }?.takeLast(8) ?: ""
    private fun mesma(v: Vista, nome: String, fone: String) = Escuta.mesmoNome(v.nome, nome) || (fone.isNotEmpty() && v.fone == fone)
    private val vistas = ArrayList<Vista>()
    var aoAtraso: ((Long) -> Unit)? = null   // chamado com os ms que o Web levou depois da notificação (a mesma mensagem)
    private val chatDeNome = object : LinkedHashMap<String, String>() { override fun removeEldestEntry(e: MutableMap.MutableEntry<String, String>?) = size > 3000 }
    /** true = aprendeu algo novo (o app guarda, para valer depois de reiniciar). */
    fun aprender(nome: String, chat: String, fone: String = ""): Boolean {
        if (chat.startsWith("n:")) return false
        var novo = false
        if (nome.isNotBlank()) novo = chatDeNome.put(Motor.norm(nome), chat) != chat
        f8("", fone).takeIf { it.isNotEmpty() }?.let { novo = (chatDeNome.put("#$it", chat) != chat) || novo }   // 0.6.14: também pelo telefone
        return novo
    }
    fun guardar(): String = org.json.JSONObject(chatDeNome as Map<*, *>).toString()
    fun carregar(json: String) { runCatching { val j = org.json.JSONObject(json); j.keys().forEach { chatDeNome[it] = j.getString(it) } } }
    fun chatWeb(nome: String): String? = chatDeNome[Motor.norm(nome)] ?: f8(nome, "").takeIf { it.isNotEmpty() }?.let { chatDeNome["#$it"] }
        ?: chatDeNome.entries.firstOrNull { !it.key.startsWith("#") && Escuta.mesmoNome(it.key, nome) }?.value
    /** true = já chegou pelo outro caminho (não processa de novo).
     *  Compara só as palavras: a notificação mostra *negrito*, _itálico_ e emojis de outro jeito que o Web (0.6.10: 34 respostas em dobro em 12/11). */
    fun repetida(nome: String, texto: String, via: String, agora: Long, recuperada: Boolean = false, fone: String = ""): Boolean {
        val f = f8(nome, fone)
        vistas.removeAll { agora - it.t > 3_600_000 }   // 1 h: a "perdida" recuperada pelo Web pode ter chegado pela notificação até 1 h antes
        if (vistas.size > 3000) vistas.subList(0, vistas.size - 3000).clear()
        val p = Rotas.palavras(texto).take(30)
        val par = if (p.isEmpty()) null else vistas.firstOrNull { v -> val dt = agora - v.t; v.via != via && (
            dt < 180_000 && v.palavras == p && (mesma(v, nome, f) || dt < 15_000) ||
            dt < 15_000 && parecidas(v.palavras, p) ||
            // 12/11 19:00: o Web entregou 3 min depois (sem marcar como perdida) o que a notificação já tinha respondido. Mesma pessoa: vale por 10 min.
            dt < 600_000 && mesma(v, nome, f) && (v.palavras == p || parecidas(v.palavras, p)) ||
            recuperada && mesma(v, nome, f) && parecidas(v.palavras, p)) }   // 0.6.11: a reserva já respondeu e o Web recuperou a mesma depois (12/11 10:39)
        val ja = par != null
        if (par != null && par.via == "notif" && via == "web") aoAtraso?.invoke(agora - par.t)   // 0.7.22: quanto o Web demorou em relação à notificação
        if (!ja) vistas.add(Vista(nome, p, agora, via, f))
        return ja
    }
    /** 80% das palavras em comum (a notificação pode cortar ou juntar um pedaço). */
    private fun parecidas(a: List<String>, b: List<String>) = minOf(a.size, b.size) >= 5 && a.toSet().intersect(b.toSet()).size * 5 >= maxOf(a.toSet().size, b.toSet().size) * 4
}

data class Decisao(val regra: Regra?, val motivo: String, val loop: Boolean = false)

/** Regras puras do atendimento (testadas em MotorTest). Não sabe nada de Android. */
object Motor {
    const val DIA = 24 * 3600_000L

    fun norm(s: String): String = Normalizer.normalize(s.lowercase(), Normalizer.Form.NFD)
        .replace(Regex("\\p{M}+"), "").replace(Regex("[?!.,;:]+"), " ").replace(Regex("\\s+"), " ").trim()

    fun inicioDoDia(agora: Long) = Calendar.getInstance().apply {
        timeInMillis = agora; set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
    }.timeInMillis

    /** Dentro do horário de funcionamento? (fim menor que início = atravessa a meia-noite) */
    fun dentro(agora: Long, c: Config): Boolean {
        val k = Calendar.getInstance().apply { timeInMillis = agora }
        val min = k.get(Calendar.HOUR_OF_DAY) * 60 + k.get(Calendar.MINUTE)
        val dia = k.get(Calendar.DAY_OF_WEEK)
        return if (c.inicio <= c.fim) dia in c.dias && min >= c.inicio && min < c.fim
        else (dia in c.dias && min >= c.inicio) || (((dia + 5) % 7 + 1) in c.dias && min < c.fim)
    }

    /** A mensagem tem uma das palavras ou frases-chave (palavras inteiras, sem ligar para maiúsculas e acentos) no lugar escolhido em "onde"? */
    fun combina(r: Regra, texto: String): Boolean {
        val m = palavras(texto, r.variacoes == "exata")
        val achou = if (r.todas) r.palavras.isNotEmpty() && faltaTodas(r, m) == null
            else r.palavras.map { palavras(it, r.variacoes == "exata") }.any { k -> k.isNotEmpty() && noLugar(r, m.size, k.size, posicoes(r, m, k)) != null }
        return achou && excecao(r, m) == null
    }

    /** "Exigir Todas as Palavras": null se a mensagem tem todas, no lugar escolhido em "onde"; senão, o motivo. */
    private fun faltaTodas(r: Regra, m: List<String>): String? {
        val ks = r.palavras.map { it to palavras(it, r.variacoes == "exata") }.filter { it.second.isNotEmpty() }.map { (o, k) -> Triple(o, k, posicoes(r, m, k)) }
        ks.firstOrNull { it.third.isEmpty() }?.let { return "Falta a palavra-chave \"${it.first}\"." }
        return when (r.onde) {
            "igual" -> "A mensagem tem outras palavras além das palavras-chave.".takeIf { ks.sumOf { it.second.size } != m.size }
            "comeca" -> "A mensagem não começa com uma das palavras-chave.".takeIf { ks.none { 0 in it.third } }
            "termina" -> "A mensagem não termina com uma das palavras-chave.".takeIf { ks.none { (m.size - it.second.size) in it.third } }
            "curta" -> "A mensagem tem ${m.size} palavras; o limite é ${r.maxPalavras}.".takeIf { m.size > r.maxPalavras }
            else -> null
        }
    }

    /** Primeira exceção ("Não Responder Se Tiver") que aparece em qualquer parte da mensagem. */
    private fun excecao(r: Regra, m: List<String>) = r.excecoes.firstOrNull { e -> palavras(e, r.variacoes == "exata").let { it.isNotEmpty() && posicoes(r, m, it).isNotEmpty() } }

    /** Em que posições da mensagem a palavra-chave aparece. */
    private fun posicoes(r: Regra, m: List<String>, k: List<String>) = (0..m.size - k.size).filter { i ->
        k.indices.all { j -> if (r.variacoes == "exata") m[i + j] == k[j] else variacao(m[i + j], k[j], r.variacoes == "digitacao") }
    }

    /** Posição que vale para o "onde" da regra (null = não está no lugar certo). */
    private fun noLugar(r: Regra, m: Int, k: Int, ps: List<Int>): Int? = when (r.onde) {
        "igual" -> 0.takeIf { m == k && 0 in ps }
        "comeca" -> 0.takeIf { it in ps }
        "termina" -> (m - k).takeIf { it in ps }
        "curta" -> ps.firstOrNull().takeIf { m <= r.maxPalavras }
        else -> ps.firstOrNull()
    }

    /** "Testar Aqui": esta regra responderia a esta mensagem agora? E por quê. Não olha pausas nem limites da conversa. */
    fun testar(r: Regra, texto: String, c: Config, agora: Long): Pair<Boolean, String> {
        if (!r.ligada) return false to "A regra está desligada."
        if (!r.temResposta()) return false to "A regra não tem mensagem de resposta nem anexos."
        val m = palavras(texto, r.variacoes == "exata")
        if (r.todas) {
            faltaTodas(r, m)?.let { return false to it }
            return depois(r, m, c, agora) ?: (true to "Tem todas as palavras-chave.")
        }
        val achadas = r.palavras.map { it to palavras(it, r.variacoes == "exata") }.filter { it.second.isNotEmpty() }
            .map { (o, k) -> Triple(o, k, posicoes(r, m, k)) }.filter { it.third.isNotEmpty() }
        if (achadas.isEmpty()) return false to "Nenhuma palavra-chave na mensagem." +
            if (r.variacoes != "digitacao" && combina(r.copy(variacoes = "digitacao", onde = "qualquer"), texto)) " Aceitando mais variações, seria encontrada." else ""
        val (o, k, i) = achadas.firstNotNullOfOrNull { (o, k, ps) -> noLugar(r, m.size, k.size, ps)?.let { Triple(o, k, it) } }
            ?: return false to when (r.onde) {
                "igual" -> "A palavra-chave está na mensagem, mas a mensagem não é só ela."
                "comeca" -> "A palavra-chave está na mensagem, mas a mensagem não começa com ela."
                "termina" -> "A palavra-chave está na mensagem, mas a mensagem não termina com ela."
                else -> "A mensagem tem ${m.size} palavras; o limite é ${r.maxPalavras}."
            }
        depois(r, m, c, agora)?.let { return it }
        val escrita = m.subList(i, i + k.size).joinToString(" ")
        return true to "Palavra-chave \"$o\"" + (if (escrita == k.joinToString(" ")) "." else ", escrita como \"$escrita\".")
    }

    /** O que ainda pode barrar depois que as palavras combinaram: exceção e horário. */
    private fun depois(r: Regra, m: List<String>, c: Config, agora: Long): Pair<Boolean, String>? {
        excecao(r, m)?.let { return false to "A mensagem tem a exceção \"$it\"." }
        if (r.quando != "sempre" && (r.quando == "dentro") != dentro(agora, c))
            return false to "A mensagem combina, mas agora está ${if (r.quando == "dentro") "fora do" else "dentro do"} horário de funcionamento."
        return null
    }

    /** Palavras do texto; com variações, hífen e sublinhado contam como espaço ("bom-dia"). */
    private fun palavras(s: String, exata: Boolean) = norm(s).let { if (exata) it else it.replace(Regex("[-_]+"), " ") }.split(" ").filter { it.isNotEmpty() }

    /** A palavra recebida é uma variação da palavra-chave? Mesma raiz (plural, feminino, diminutivo, 3+ letras repetidas)
     *  ou, com digitação, 1 letra errada/trocada em palavras de 7+ letras (em palavras curtas confunde: frete/frente). */
    fun variacao(a: String, b: String, digitacao: Boolean): Boolean {
        if (raiz(a) == raiz(b)) return true
        val x = repetidas(a); val y = repetidas(b)
        return digitacao && minOf(x.length, y.length) >= 7 && umErro(x, y)
    }

    private fun repetidas(w: String) = w.replace(Regex("(.)\\1{2,}"), "$1")   // só 3+ ("diaaa"); "rr"/"ss" mudam a palavra (caro/carro)

    private val PLURAL = listOf("oes" to "ao", "aes" to "ao", "aos" to "ao", "ais" to "al", "eis" to "el", "ois" to "ol", "ns" to "m", "res" to "r", "zes" to "z", "s" to "")
    private val DIMINUTIVO = listOf("zinha" to "", "zinho" to "", "inha" to "a", "inho" to "o")
    private val FEMININO = listOf("ada" to "ado", "ida" to "ido", "eira" to "eiro", "osa" to "oso", "ora" to "or")  // só onde o feminino é regular (casa/caso não)

    /** Forma básica da palavra em português: tira plural, diminutivo e feminino. */
    fun raiz(p: String): String {
        var w = repetidas(p)
        fun tira(l: List<Pair<String, String>>) { l.firstOrNull { (s, _) -> w.length > s.length + 2 && w.endsWith(s) }?.let { (s, t) -> w = w.dropLast(s.length) + t } }
        tira(PLURAL); tira(DIMINUTIVO); tira(FEMININO)
        return w
    }

    /** Diferem em no máximo 1 letra: trocada, a mais, a menos ou duas vizinhas invertidas ("lsita"). */
    private fun umErro(a: String, b: String): Boolean {
        if (a == b) return true
        if (a.length == b.length) {
            val d = a.indices.filter { a[it] != b[it] }
            return d.size == 1 || (d.size == 2 && d[1] == d[0] + 1 && a[d[0]] == b[d[1]] && a[d[1]] == b[d[0]])
        }
        if (kotlin.math.abs(a.length - b.length) > 1) return false
        val (l, c) = if (a.length > b.length) a to b else b to a
        return l.indices.any { l.removeRange(it, it + 1) == c }
    }

    fun decidir(m: Recebida, regras: List<Regra>, e: Estado, c: Config, agora: Long): Decisao {
        bloqueio(m, e, c, agora)?.let { return it }
        val dentro = dentro(agora, c)
        val r = regras.firstOrNull {
            it.ligada && it.temResposta() && combina(it, m.texto) &&
                (it.quando == "sempre" || (it.quando == "dentro") == dentro)
        } ?: return Decisao(null, "nenhuma regra combinou")
        return Decisao(r, "regra \"${r.nome}\"")
    }

    /** Travas que valem para regras do app e para a planilha. null = pode responder. */
    /** "Contatos Ignorados": o mesmo número (8 últimos dígitos do id da conversa ou do telefone da conversa @lid) ou o mesmo nome
     *  (só letras e números: emoji e pontuação não contam; pela notificação só existe o nome). */
    fun ignorado(m: Recebida, lista: List<Pair<String, String>>) = ignoradoPor(m, lista) != null
    private fun fonesDe(m: Recebida) = (listOf(if (m.chat.endsWith("@lid")) "" else m.chat.substringBefore('@'), m.nome) + m.fone.split(';'))
        .map { it.filter(Char::isDigit) }.filter { it.length >= 8 }.map { it.takeLast(8) }.distinct()
    /** Por onde o contato bateu com a lista: "número", "nome" ou null (fora da lista). */
    fun ignoradoPor(m: Recebida, lista: List<Pair<String, String>>): String? {
        val fones = fonesDe(m); val nm = soLetras(m.nome)
        if (lista.any { (_, numero) -> numero.filter(Char::isDigit).let { it.length >= 8 && it.takeLast(8) in fones } }) return "número"
        return if (nm.isNotEmpty() && nm.any(Char::isLetter) && lista.any { (nome, _) -> soLetras(nome) == nm }) "nome" else null
    }

    /**
     * Sonda: as travas na ordem em que o robô confere, cada uma com o resultado (sem nome nem número). Para na que barrou.
     * É o mesmo caminho de bloqueio(); serve para o Diagnóstico mostrar COMO a decisão foi tomada.
     */
    fun exame(m: Recebida, e: Estado, c: Config, agora: Long): List<String> {
        val p = ArrayList<String>()
        if (!c.ligado) return p + "respostas automáticas: desligadas ✖"
        p += "respostas automáticas: ligadas"
        if (m.grupo) return p + "é grupo ✖"
        val comparou = "comparou ${fonesDe(m).size} número(s)" + (if (soLetras(m.nome).any(Char::isLetter)) " e o nome" else ", sem nome")
        ignoradoPor(m, c.ignorados)?.let { return p + "contatos ignorados (${c.ignorados.size} na lista): está na lista, bateu pelo $it ✖" }
        p += "contatos ignorados (${c.ignorados.size} na lista): não está; $comparou"
        e.pausaAtiva(m.chat, agora)?.let { return p + "pausa: ${it.motivo}, ${if (it.ate == Long.MAX_VALUE) "até você liberar" else "faltam ${(it.ate - agora) / 1000} s"} ✖" }
        p += "pausa: não"
        val minhas = e.auto[m.chat].orEmpty(); val hoje = minhas.count { it >= inicioDoDia(agora) }
        p += "respostas hoje nesta conversa: $hoje de ${c.teto}" + if (hoje >= c.teto) " ✖" else ""
        if (hoje >= c.teto) return p
        if (c.robo > 0) {
            val min = minhas.count { agora - it < 60_000 }; val loop = min >= c.robo && agora - minhas.max() < 8_000
            p += "proteção contra robôs: $min de ${c.robo} no último minuto" + if (loop) ", e esta chegou menos de 8 s depois da nossa ✖" else ""
        } else p += "proteção contra robôs: desligada"
        return p
    }
    fun soLetras(s: String) = norm(s).filter(Char::isLetterOrDigit)

    fun bloqueio(m: Recebida, e: Estado, c: Config, agora: Long): Decisao? {
        if (!c.ligado) return Decisao(null, "respostas automáticas desligadas")
        if (m.grupo) return Decisao(null, "grupo (por enquanto só conversas individuais)")
        if (ignorado(m, c.ignorados)) return Decisao(null, "contato ignorado")
        e.pausaAtiva(m.chat, agora)?.let { return Decisao(null, "conversa pausada (${it.motivo})") }
        val minhas = e.auto[m.chat].orEmpty()
        if (minhas.count { it >= inicioDoDia(agora) } >= c.teto) return Decisao(null, "limite de ${c.teto} respostas hoje nesta conversa")
        // Outro robô = N respostas nossas em 1 min ("Proteção Contra Robôs") E a mensagem chegou logo depois da nossa (até 8 s): robô responde na hora.
        // Pessoa pedindo várias rotas seguidas leva mais que isso para escrever (09/11: cliente pedindo 3 rotas em 1 min parou à toa).
        if (c.robo > 0 && minhas.count { agora - it < 60_000 } >= c.robo && agora - minhas.max() < 8_000) return Decisao(null, "parece outro robô (anti-loop)", loop = true)
        return null
    }

    /** A página do WhatsApp Web travou? "Sem login" sem QR por 20 s (a sessão ainda existe, só não carregou) ou "carregando" por 3 min. */
    fun travado(estado: String, msNoEstado: Long, temQr: Boolean) = when (estado) {
        "sem login" -> !temQr && msNoEstado > 20_000
        "carregando" -> msNoEstado > 180_000
        else -> false
    }

    /** Até quando pausar quando eu assumo a conversa (null = não pausa). */
    /** Mensagem que uma pessoa manda (texto, mídia, contato…); o resto é aviso do sistema (criptografia, reação, apagada, chamada…) e não pausa. */
    fun deVoce(tipo: String) = tipo.substringBefore('/') in setOf("chat", "image", "video", "ptt", "audio", "document", "sticker", "location", "vcard", "multi_vcard", "poll_creation")

    /** De onde saiu, pelo código da mensagem: "3EB0…" = WhatsApp Web/computador (inclusive extensões), "3A…" = iPhone, outro = celular. */
    fun origem(codigo: String) = when {
        codigo.startsWith("3EB0") -> "WhatsApp Web/computador"
        codigo.startsWith("3A") -> "iPhone"
        codigo.isBlank() -> "?"
        else -> "celular"
    }

    fun pausaAssumir(c: Config, grupo: Boolean, agora: Long, atual: Pausa?): Long? {
        if (c.assumirMin == 0 || (grupo && !c.assumirGrupos)) return null
        if (atual != null && atual.ate > agora && atual.motivo == "você assumiu" && !c.assumirUltima) return atual.ate
        return when (c.assumirMin) { -1 -> Long.MAX_VALUE; -2 -> inicioDoDia(agora) + DIA - 1; else -> agora + c.assumirMin * 60_000L }
    }
}
