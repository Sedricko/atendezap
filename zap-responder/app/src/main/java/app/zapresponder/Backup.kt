package app.zapresponder

import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject

/**
 * Backup das Configurações: um arquivo .json com os ajustes, as regras e os arquivos dos anexos, para levar a outro celular.
 * Fica de fora o que é deste aparelho (serviço ligado, qual WhatsApp é o do robô, marcações das permissões). Puro: testado em BackupTest.
 */
object Backup {
    const val FORMATO = "zap-responder-backup-1"
    private val DESTE_CELULAR = setOf("ligado", "pacoteRobo", "pacoteEscolha", "ouvido", "marcaConferida", "nomesChats", "gruposNomes", "iaChave")   // a chave da IA é segredo: não vai para o arquivo

    data class Copia(val prefs: Map<String, Any>, val regras: String, val anexos: Map<String, ByteArray>, val versao: String)

    fun exportar(prefs: Map<String, *>, regras: String, anexos: Map<String, ByteArray>, versao: String, b64: (ByteArray) -> String = ::paraB64): String {
        val p = JSONObject()
        for ((k, v) in prefs) if (k !in DESTE_CELULAR && v != null) p.put(k, when (v) {
            is Boolean -> JSONObject().put("t", "b").put("v", v)
            is Int -> JSONObject().put("t", "i").put("v", v)
            is Long -> JSONObject().put("t", "l").put("v", v)
            is Float -> JSONObject().put("t", "f").put("v", v.toDouble())
            is Set<*> -> JSONObject().put("t", "set").put("v", JSONArray(v.map { it.toString() }))
            else -> JSONObject().put("t", "s").put("v", v.toString())
        })
        val a = JSONObject(); for ((nome, bytes) in anexos) a.put(nome, b64(bytes))
        return JSONObject().put("formato", FORMATO).put("versao", versao).put("ajustes", p).put("regras", JSONArray(regras.ifBlank { "[]" })).put("anexos", a).toString()
    }

    fun ler(texto: String, deB64: (String) -> ByteArray = ::deB64): Copia {
        val j = JSONObject(texto)
        require(j.optString("formato") == FORMATO) { "este arquivo não é um backup do Zap Responder" }
        val p = j.getJSONObject("ajustes"); val prefs = LinkedHashMap<String, Any>()
        for (k in p.keys()) { if (k in DESTE_CELULAR) continue; val o = p.getJSONObject(k)
            prefs[k] = when (o.getString("t")) { "b" -> o.getBoolean("v"); "i" -> o.getInt("v"); "l" -> o.getLong("v"); "f" -> o.getDouble("v").toFloat()
                "set" -> o.getJSONArray("v").let { a -> (0 until a.length()).map(a::getString).toSet() }; else -> o.getString("v") } }
        val a = j.optJSONObject("anexos") ?: JSONObject(); val anexos = LinkedHashMap<String, ByteArray>()
        for (nome in a.keys()) if (nome.matches(Regex("[A-Za-z0-9._-]+")) && !nome.startsWith(".")) anexos[nome] = deB64(a.getString(nome))   // nome de arquivo seguro
        return Copia(prefs, j.optJSONArray("regras")?.toString() ?: "[]", anexos, j.optString("versao"))
    }

    private fun paraB64(b: ByteArray) = Base64.encodeToString(b, Base64.NO_WRAP)
    private fun deB64(s: String): ByteArray = Base64.decode(s, Base64.NO_WRAP)
}
