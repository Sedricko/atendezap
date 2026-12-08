package app.zapresponder

import java.text.Normalizer

/** Uma linha da planilha: coluna A = rota ou palavra-chave, coluna B = resposta. */
data class Linha(val linha: Int, val chave: String, val resposta: String)

/** O que responder (uma linha só) e por quê. Lista vazia = não responde. */
data class Achado(val linhas: List<Linha>, val motivo: String, val semCarga: Boolean = false)   // semCarga = a rota existe, mas sem carga ativa

/**
 * Compara a mensagem com as linhas da planilha (docs/PLANO-PLANILHA.md). Puro, sem Android (testado em RotasTest).
 * Rota = "Cidade/UF para Cidade/UF" (ou com paradas "A ➔ B ➔ C"): origem e depois destino, UF e "para" opcionais.
 */
object Rotas {
    private val CONECTORES = setOf("para", "pra", "p", "ate", "x")
    val UFS = setOf("ac", "al", "ap", "am", "ba", "ce", "df", "es", "go", "ma", "mt", "ms", "mg", "pa", "pb", "pr", "pe", "pi",
        "rj", "rn", "rs", "ro", "rr", "sc", "sp", "se", "to")

    private fun semAcento(s: String) = Normalizer.normalize(s.lowercase(), Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "")

    /** Palavras do texto: sem acento, emoji e pontuação (barra, hífen, ponto… viram espaço), sem os conectores ("para", "pra", "x"…). */
    fun palavras(s: String) = semAcento(s).replace(Regex("[^\\p{L}\\p{N}]+"), " ").split(" ").filter { it.isNotEmpty() && it !in CONECTORES }

    /**
     * Tira da mensagem o que não deve contar como palavras além da rota: os textos que você cadastrou ("Textos a Ignorar")
     * e, se ligado, os links. texto = as palavras que sobram (vão para procurar e foraDaPlanilha); comTexto = tinha um dos textos inteiro (todos os pedaços dele).
     */
    data class Limpa(val texto: String, val comTexto: Boolean, val links: String = "") {   // links = o texto dos links tirados (a rota pode estar só neles)
        /** "Sem Limite com Texto Pronto": mensagem com um dos seus textos completo não tem limite de palavras além da rota. */
        fun limite(extras: Int, liberar: Boolean) = if (liberar && comTexto) -1 else extras
    }

    fun limpar(texto: String, ignorar: List<String>, semLinks: Boolean): Limpa {
        fun links(s: String) = if (semLinks) s.replace(Regex("(?i)(https?://|www\\.)\\S+"), " ") else s
        val m = palavras(links(texto)).toMutableList()
        // Um modelo colado inteiro, com o que muda apagado: cada pedaço entre os buracos (quebra de linha ou 2+ espaços) é uma frase.
        // Pedaço de uma palavra só ("de") ficaria apagando palavra solta em todo lugar (até de "Cabo de Santo Agostinho"): fica de fora.
        val textos = ignorar.map { t -> t.split(Regex("\\n|\\s{2,}")).map { palavras(links(it)) }.filter { it.size >= 2 } }
        val achadas = HashSet<List<String>>()
        for (t in textos.flatten().distinct().sortedByDescending { it.size }) {   // a frase maior primeiro
            var i = 0
            while (i + t.size <= m.size) if (m.subList(i, i + t.size) == t) { repeat(t.size) { m.removeAt(i) }; achadas += t } else i++
        }
        // Só solta o limite com o texto pronto completo: um pedaço curto ("Olá, sou") aparece em conversa normal.
        val tirados = if (semLinks) Regex("(?i)(https?://|www\\.)\\S+").findAll(texto).joinToString(" ") { it.value } else ""
        return Limpa(m.joinToString(" "), textos.any { it.isNotEmpty() && achadas.containsAll(it) }, tirados)
    }

    /**
     * "Abertura da Resposta": a frase que vai em cima da resposta da rota, com {origem}, {destino} (só a cidade) e {rota} (como está na planilha).
     * "" = sem abertura (modelo em branco, ou a linha não é rota, ex.: "Lista").
     */
    fun abertura(modelo: String, chave: String): String {
        val p = chave.split(Regex("(?i)\\s+para\\s+|\\s*(➔|->|>)\\s*")).map { it.trim() }.filter { it.isNotEmpty() }
        if (modelo.isBlank() || p.size < 2) return ""
        fun cidade(s: String) = s.substringBeforeLast('/').trim()
        return modelo.replace("{origem}", cidade(p.first())).replace("{destino}", cidade(p.last())).replace("{rota}", chave.trim()).trim()
    }

    data class Parada(val cidade: List<String>, val uf: String?)

    /** As paradas de uma rota ("Uberlândia/MG para Jacareí/SP"); null = a linha não é rota (ex.: "Lista"). */
    fun paradas(chave: String): List<Parada>? {
        val partes = semAcento(chave).split(Regex("\\s+para\\s+|\\s*(➔|->|>)\\s*")).map { it.trim() }.filter { it.isNotEmpty() }
        if (partes.size < 2) return null
        return partes.map { p ->
            val pedacos = p.split("/").map { it.trim() }.filter { it.isNotEmpty() }
            val uf = pedacos.lastOrNull()?.takeIf { it in UFS && pedacos.size > 1 }
            val cidade = palavras((if (uf != null) pedacos.dropLast(1) else pedacos).joinToString(" "))
            if (cidade.isEmpty()) return null
            Parada(cidade, uf)
        }
    }

    private fun igual(a: String, b: String) = a == b || Motor.variacao(a, b, true)

    /** Onde a rota aparece na mensagem: (início, fim, palavras usadas) de cada jeito possível. ambiguas = cidades que existem em 2+ estados. */
    private fun casas(m: List<String>, r: List<Parada>, ambiguas: Set<String>, entre: Int = -1): List<Triple<Int, Int, Int>> {
        val o = r.first(); val d = r.last()
        fun cidadeEm(c: List<String>, i: Int) = i + c.size <= m.size && c.indices.all { igual(m[i + it], c[it]) }
        /** Depois da cidade: pula a UF certa; UF diferente recusa; sem UF só vale se a cidade não for ambígua. -1 = não serve. */
        fun depois(p: Parada, fim: Int): Int = when {
            fim < m.size && m[fim] == p.uf -> fim + 1
            fim < m.size && m[fim] in UFS && p.uf != null -> -1
            p.cidade.joinToString(" ") in ambiguas -> -1
            else -> fim
        }
        val out = ArrayList<Triple<Int, Int, Int>>()
        for (i in m.indices) {
            if (!cidadeEm(o.cidade, i)) continue
            val p = depois(o, i + o.cidade.size).takeIf { it >= 0 } ?: continue
            for (j in p until m.size) {
                if (!cidadeEm(d.cidade, j)) continue
                val q = depois(d, j + d.cidade.size).takeIf { it >= 0 } ?: continue
                if (entre < 0 || j - p <= entre) out += Triple(i, q, (p - i) + (q - j))   // entre = máximo de palavras entre a origem e o destino (-1 = tanto faz)
            }
        }
        return out
    }

    /** Quantas palavras sobram além da rota (menor valor possível); null = a rota não está na mensagem. */
    private fun extrasRota(m: List<String>, r: List<Parada>, ambiguas: Set<String>, entre: Int = -1): Int? = casas(m, r, ambiguas, entre).maxOfOrNull { it.third }?.let { m.size - it }

    /**
     * "Fretes por Pedido": todas as rotas da planilha que aparecem na mensagem, na ordem do pedido, até max. Cada uma vira uma resposta.
     * Vale o trecho mais curto de cada rota e os trechos não podem se cruzar (senão a origem de um pedido casaria com o destino do outro).
     * As palavras das outras rotas não contam como extras. Com uma rota só (ou nenhuma, ou passando do limite), devolve o mesmo que procurar().
     */
    fun procurarTodas(texto: String, linhas: List<Linha>, maxExtras: Int, max: Int, entre: Int = -1): List<Achado> {
        val um = listOf(procurar(texto, linhas, maxExtras, entre))
        if (max < 2) return um
        val m = palavras(texto)
        val rotas = linhas.mapNotNull { l -> paradas(l.chave)?.let { l to it } }
        val ambiguas = rotas.flatMap { it.second }.groupBy { it.cidade.joinToString(" ") }.filterValues { ps -> ps.mapNotNull { it.uf }.toSet().size > 1 }.keys
        // por rota (as mesmas paradas): o trecho mais curto onde ela aparece e as linhas dela
        val achadas = rotas.groupBy({ it.second }, { it.first }).mapNotNull { (r, ls) -> casas(m, r, ambiguas, entre).minByOrNull { it.second - it.first }?.let { it to ls } }
        val escolhidas = ArrayList<Pair<Triple<Int, Int, Int>, List<Linha>>>()
        for (a in achadas.sortedBy { it.first.second - it.first.first }) if (escolhidas.none { e -> a.first.first < e.first.second && e.first.first < a.first.second }) escolhidas += a
        if (escolhidas.size < 2) return um
        val extras = m.size - escolhidas.sumOf { it.first.third }
        if (maxExtras >= 0 && extras > maxExtras) return um
        return escolhidas.sortedBy { it.first.first }.take(max).map { (_, ls) ->
            val ativas = ls.filterNot(::fechada); val l = ativas.ifEmpty { ls }.minBy { it.linha }
            Achado(listOf(l), if (ativas.isEmpty()) "Rota sem carga ativa (linha ${l.linha})." else "\"${l.chave}\" (linha ${l.linha}).", ativas.isEmpty())
        }
    }

    /** Palavras que sobram além da palavra-chave (linha que não é rota, ex.: "Lista"); null = não está na mensagem. */
    private fun extrasChave(m: List<String>, k: List<String>): Int? =
        if (k.isEmpty()) null else (0..m.size - k.size).firstOrNull { i -> k.indices.all { igual(m[i + it], k[it]) } }?.let { m.size - k.size }

    /** Cidades conhecidas: nome (em palavras) → UFs (vazio = estado não informado). porPrimeira acelera: são 5 mil cidades. */
    class Cidades(val nomes: Map<List<String>, Set<String>>) {
        internal val porPrimeira = nomes.keys.groupBy { Motor.raiz(it.first()) }
        internal val longas = porPrimeira.keys.filter { it.length >= 7 }
    }

    /** ref = aba Ref_Cidades ("Abadia de Goiás (GO)"); mais as cidades das rotas da planilha (valem mesmo sem a Ref_Cidades). */
    fun cidades(ref: List<String>, linhas: List<Linha>): Cidades {
        val m = HashMap<List<String>, MutableSet<String>>()
        val uf = Regex("^(.+)\\((\\p{L}{2})\\)\\s*$")
        ref.forEach { c -> uf.find(c.trim())?.let { r -> palavras(r.groupValues[1]).takeIf { it.isNotEmpty() }?.let { n -> m.getOrPut(n) { mutableSetOf() } += r.groupValues[2].lowercase() } } }
        linhas.forEach { l -> paradas(l.chave)?.forEach { p -> m.getOrPut(p.cidade) { mutableSetOf() }.apply { p.uf?.let { add(it) } } } }
        return Cidades(m)
    }

    /**
     * Pedido de rota que não está na planilha: origem e destino são cidades conhecidas (UF opcional; UF errada não vale)
     * e sobram no máximo maxExtras palavras. Devolve "origem → destino"; null = não parece pedido de rota.
     * Chame só quando procurar() não achou nada.
     */
    fun foraDaPlanilha(texto: String, cid: Cidades, maxExtras: Int): String? {
        val m = palavras(texto)
        data class Achou(val ini: Int, val fim: Int, val nome: List<String>)
        val achou = m.indices.flatMap { i ->
            val r = Motor.raiz(m[i])
            val primeiras = listOf(r) + (if (m[i].length >= 7) cid.longas.filter { it != r && kotlin.math.abs(it.length - r.length) <= 1 && igual(m[i], it) } else emptyList())
            primeiras.flatMap { cid.porPrimeira[it].orEmpty() }.mapNotNull { n ->
                if (i + n.size > m.size || !n.indices.all { igual(m[i + it], n[it]) }) return@mapNotNull null
                val f = i + n.size; val ufs = cid.nomes.getValue(n)
                when {
                    f < m.size && m[f] in UFS -> if (ufs.isEmpty() || m[f] in ufs) Achou(i, f + 1, n) else null
                    else -> Achou(i, f, n)
                }
            }
        }
        val par = achou.flatMap { o -> achou.filter { d -> d.ini >= o.fim && d.nome != o.nome }.map { d -> Triple(o, d, m.size - (o.fim - o.ini) - (d.fim - d.ini)) } }
            .minByOrNull { it.third } ?: return null
        if (maxExtras >= 0 && par.third > maxExtras) return null
        return par.first.nome.joinToString(" ") + " → " + par.second.nome.joinToString(" ")
    }

    private fun fechada(l: Linha) = l.resposta.trimStart().startsWith("❌")

    /** maxExtras: palavras permitidas além da rota/palavra-chave (-1 = qualquer quantidade). */
    /** entre: máximo de palavras entre a origem e o destino (-1 = tanto faz). Usado no texto lido de imagem: num print longo, duas cidades distantes não são um pedido. */
    fun procurar(texto: String, linhas: List<Linha>, maxExtras: Int, entre: Int = -1): Achado {
        val m = palavras(texto)
        if (m.isEmpty()) return Achado(emptyList(), "Mensagem sem palavras.")
        val rotas = linhas.mapNotNull { l -> paradas(l.chave)?.let { l to it } }
        val ambiguas = rotas.flatMap { it.second }.groupBy { it.cidade.joinToString(" ") }.filterValues { ps -> ps.mapNotNull { it.uf }.toSet().size > 1 }.keys
        val porRota = rotas.mapNotNull { (l, r) -> extrasRota(m, r, ambiguas, entre)?.let { l to it } }
        val candidatos = porRota.ifEmpty { linhas.filter { paradas(it.chave) == null }.mapNotNull { l -> extrasChave(m, palavras(l.chave))?.let { l to it } } }
        if (candidatos.isEmpty()) {
            val semUf = ambiguas.firstOrNull { a -> " ${m.joinToString(" ")} ".contains(" $a ") }
            return Achado(emptyList(), if (semUf != null) "A cidade \"$semUf\" existe em mais de um estado na lista: escreva o estado." else "Nenhuma rota ou palavra-chave da planilha na mensagem.")
        }
        val menor = candidatos.minOf { it.second }
        if (maxExtras >= 0 && menor > maxExtras) return Achado(emptyList(), "Sobraram $menor palavras além da rota; o limite é $maxExtras.")
        val validos = candidatos.filter { maxExtras < 0 || it.second <= maxExtras }
        // Resposta única: vale a carga ativa; com várias, a mais atual = a de cima (a planilha lista da mais nova para a mais antiga).
        // "Indisponível" só se não houver nenhuma ativa.
        val ativas = validos.filterNot { fechada(it.first) }
        val l = (ativas.ifEmpty { validos }).sortedWith(compareBy({ it.second }, { it.first.linha })).first().first
        val outras = ativas.count { it.first.chave == l.chave } - 1
        return Achado(listOf(l), semCarga = ativas.isEmpty(), motivo = when {
            ativas.isEmpty() -> "Rota sem carga ativa (linha ${l.linha})."
            outras > 0 -> "\"${l.chave}\" (linha ${l.linha}, a mais atual de ${outras + 1})."
            else -> "\"${l.chave}\" (linha ${l.linha})."
        })
    }
}
