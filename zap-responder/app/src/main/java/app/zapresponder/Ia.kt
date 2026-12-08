package app.zapresponder

import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** "Entender Áudios e Imagens": manda o áudio ou a imagem para a IA (Gemini, do Google) e recebe o pedido em uma linha de texto. */
object Ia {
    const val MODELO = "gemini-flash-latest"
    const val INSTRUCAO = "Isto foi enviado por um cliente pelo WhatsApp. Escreva em uma linha, em português, só o pedido dele: " +
        "se citar cidades, escreva \"cidade de origem para cidade de destino\"; senão, as palavras principais do pedido (até 8). " +
        "Sem explicações. Se não houver pedido, escreva: nada"

    /** O corpo do pedido (puro, testado): a instrução e, se houver, o arquivo. */
    fun corpo(instrucao: String, mime: String, b64: String): String {
        val partes = JSONArray().put(JSONObject().put("text", instrucao))
        if (b64.isNotEmpty()) partes.put(JSONObject().put("inline_data", JSONObject().put("mime_type", mime.substringBefore(';').trim()).put("data", b64)))
        return JSONObject().put("contents", JSONArray().put(JSONObject().put("parts", partes))).toString()
    }

    /** O texto da resposta (puro, testado). "nada" = a IA não viu pedido nenhum. */
    fun texto(resposta: String): String {
        val partes = JSONObject(resposta).optJSONArray("candidates")?.optJSONObject(0)?.optJSONObject("content")?.optJSONArray("parts") ?: return ""
        val t = (0 until partes.length()).joinToString(" ") { partes.getJSONObject(it).optString("text") }.replace(Regex("\\s+"), " ").trim()
        return if (Motor.norm(t).trim('"', '\'', ' ') == "nada") "" else t.take(300)
    }

    /** Chama a IA (fora da linha principal). A chave vai no cabeçalho, nunca no endereço nem no Diagnóstico. */
    fun pedir(chave: String, modelo: String, instrucao: String, mime: String = "", b64: String = ""): Result<String> = runCatching {
        val con = URL("https://generativelanguage.googleapis.com/v1beta/models/${modelo.ifBlank { MODELO }.filter { it.isLetterOrDigit() || it in "-._" }}:generateContent").openConnection() as HttpURLConnection
        con.requestMethod = "POST"; con.doOutput = true; con.connectTimeout = 20_000; con.readTimeout = 60_000
        con.setRequestProperty("Content-Type", "application/json"); con.setRequestProperty("x-goog-api-key", chave.trim())
        con.outputStream.use { it.write(corpo(instrucao.ifBlank { INSTRUCAO }, mime, b64).toByteArray()) }
        val ok = con.responseCode in 200..299
        val r = (if (ok) con.inputStream else con.errorStream)?.bufferedReader()?.readText().orEmpty()
        if (!ok) error("a IA recusou (${con.responseCode}): " + (runCatching { JSONObject(r).getJSONObject("error").getString("message") }.getOrDefault("sem detalhe")).replace(chave.trim(), "…").take(160))
        texto(r)
    }
}
