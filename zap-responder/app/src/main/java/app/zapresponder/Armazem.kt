package app.zapresponder

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** Guarda regras, estado das conversas e ajustes no próprio celular. */
object Armazem {
    private lateinit var ctx: Context
    private lateinit var dir: File
    @Volatile var regras: List<Regra> = emptyList(); private set
    val estado = Estado()

    fun iniciar(c: Context) {
        ctx = c; dir = c.filesDir
        val arq = File(dir, "regras.json")
        if (arq.exists()) runCatching { val a = JSONArray(arq.readText()); regras = (0 until a.length()).map { Regra.de(a.getJSONObject(it)) } }
            .onFailure { Diag.erro("regras", "não li regras.json: ${it.message}") }
        runCatching {
            val j = JSONObject(File(dir, "estado.json").readText())
            j.optJSONObject("auto")?.let { o -> o.keys().forEach { k -> val a = o.getJSONArray(k); estado.auto[k] = MutableList(a.length()) { a.getLong(it) } } }
            j.optJSONObject("pausas")?.let { o -> o.keys().forEach { k -> val p = o.getJSONObject(k); estado.pausas[k] = Pausa(p.getString("nome"), p.getLong("ate"), p.getString("motivo")) } }
        }
    }

    private fun salvarRegras(l: List<Regra>) { regras = l; File(dir, "regras.json").writeText(JSONArray(l.map { it.json() }).toString()) }
    fun salvarRegra(r: Regra) = salvarRegras(if (regras.any { it.id == r.id }) regras.map { if (it.id == r.id) r else it } else regras + r)
    /** Backup: troca todas as regras pelas do arquivo. */
    fun substituirRegras(json: String) { val a = JSONArray(json); salvarRegras((0 until a.length()).map { Regra.de(a.getJSONObject(it)) }) }
    fun regrasJson(): String = File(dir, "regras.json").takeIf { it.exists() }?.readText() ?: "[]"
    fun apagarRegra(id: Long) { regras.firstOrNull { it.id == id }?.anexos?.forEach { apagarArquivo(it.arquivo) }; salvarRegras(regras.filterNot { it.id == id }) }

    // ---- Arquivos dos anexos (filesDir/anexos): cópia própria, continua valendo se o original for apagado ----
    fun pastaAnexos() = File(dir, "anexos").apply { mkdirs() }
    /** Só nomes gerados pelo app (sem "/" nem ".."): o JavaScript pede arquivos por nome. */
    fun arquivoAnexo(nome: String): File? = nome.takeIf { it.matches(Regex("[A-Za-z0-9._-]+")) && !it.startsWith(".") }?.let { File(pastaAnexos(), it) }?.takeIf { it.isFile }
    fun apagarArquivo(nome: String) { if (nome.isNotEmpty()) arquivoAnexo(nome)?.delete() }

    fun pausar(chat: String, p: Pausa) { synchronized(estado) { estado.pausas[chat] = p }; salvarEstado() }
    fun liberar(chat: String) { synchronized(estado) { estado.pausas.remove(chat) }; salvarEstado() }
    fun pausas(agora: Long) = synchronized(estado) { estado.pausas.filter { it.value.ate > agora }.toList().sortedBy { it.second.ate } }

    fun salvarEstado() = runCatching {
        val j = JSONObject()
        synchronized(estado) {
            val agora = System.currentTimeMillis()
            estado.pausas.entries.removeAll { it.value.ate <= agora }
            j.put("auto", JSONObject(estado.auto.filterValues { l -> l.any { agora - it < Motor.DIA } }.mapValues { JSONArray(it.value) }))
            j.put("pausas", JSONObject(estado.pausas.mapValues { it.value.json() }))
        }
        File(dir, "estado.json").writeText(j.toString())
    }.onFailure { Diag.erro("estado", it.message) }

    // ---- Ajustes (SharedPreferences "zap") ----
    fun p() = ZapService.prefs(ctx)
    fun config() = p().let { s ->
        Config(
            ligado = s.getBoolean("respostas", false), confirmar = s.getBoolean("confirmar", false),
            assumirMin = s.getInt("assumirMin", 30), assumirUltima = s.getBoolean("assumirUltima", true), assumirGrupos = s.getBoolean("assumirGrupos", true),
            teto = s.getInt("teto", 20), dias = s.getString("dias", "2,3,4,5,6")!!.split(",").mapNotNull { it.toIntOrNull() }.toSet(),
            inicio = s.getInt("inicio", 8 * 60), fim = s.getInt("fim", 18 * 60), reserva = s.getBoolean("reserva", true),
            fonte = s.getString("fonte", "app")!!, extras = s.getInt("extras", 5), fora = s.getBoolean("fora", false),
            ignorar = runCatching { JSONArray(s.getString("ignorar", "[]")).let { a -> (0 until a.length()).map(a::getString) } }.getOrDefault(emptyList()),
            semLinks = s.getBoolean("semLinks", false), textoSemLimite = s.getBoolean("textoSemLimite", false), robo = s.getInt("robo", 5), notifTambem = s.getBoolean("notifTambem", true), horarioPlanilha = s.getBoolean("horarioPlanilha", false),
            lerImagem = s.getBoolean("lerImagem", false), sondaServidor = s.getBoolean("sondaServidor", true), presencaDisponivel = s.getBoolean("presencaDisponivel", false), wifiAlto = s.getBoolean("wifiAlto", false), ritmoHumano = s.getInt("ritmoHumano", 0), paginaPrioridade = s.getBoolean("paginaPrioridade", false), loteFila = s.getBoolean("loteFila", false), recargaSurdo = s.getBoolean("recargaSurdo", true), varios = s.getInt("varios", 1), aberturaTem = s.getString("aberturaTem", "")!!, aberturaSem = s.getString("aberturaSem", "")!!, iaMidia = s.getBoolean("iaMidia", false), iaChave = s.getString("iaChave", "")!!, iaModelo = s.getString("iaModelo", "")!!, iaInstrucao = s.getString("iaInstrucao", "")!!, iaTeto = s.getInt("iaTeto", 200), recuperar = s.getInt("recuperar", 0),
            ignorados = runCatching { JSONArray(s.getString("ignorados", "[]")).let { a -> (0 until a.length()).map { a.getJSONObject(it).let { o -> o.optString("nome") to o.optString("numero") } } } }.getOrDefault(emptyList()))
    }

    /** A resposta de "Quando Não Encontrar" (planilha): mensagem e anexos, guardados como uma regra. */
    fun fora() = runCatching { Regra.de(JSONObject(p().getString("foraResposta", "")!!)) }.getOrElse { Regra(0, "Quando Não Encontrar") }
    fun salvarFora(r: Regra) = p().edit().putString("foraResposta", r.json().toString()).apply()
}
