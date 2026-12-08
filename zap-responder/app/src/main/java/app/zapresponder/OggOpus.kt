package app.zapresponder

import java.io.ByteArrayOutputStream

/**
 * Reembala um áudio Ogg/Opus no padrão exato de mensagem de voz (RFC 7845), sem mexer no som:
 * cabeçalho OpusHead/OpusTags limpos, posição de tempo (granule) certa em cada página e marca de fim.
 * O Ogg gravado pelo Android toca no celular, mas o WhatsApp de quem recebe recusa ("algo errado com o arquivo").
 */
object OggOpus {
    /** null = não é Ogg/Opus que dê para ler (fica o arquivo original). */
    fun reembalar(ogg: ByteArray): ByteArray? {
        val pacotes = pacotes(ogg) ?: return null
        val head = pacotes.firstOrNull()?.takeIf { it.size >= 19 && String(it, 0, 8, Charsets.US_ASCII) == "OpusHead" } ?: return null
        val audio = pacotes.drop(1).filterNot { it.size >= 8 && String(it, 0, 8, Charsets.US_ASCII) == "OpusTags" }.filter { it.isNotEmpty() }
        if (audio.isEmpty()) return null
        val canais = head[9].toInt() and 0xFF
        if (canais !in 1..2) return null
        val novoHead = ByteArray(19).also {
            "OpusHead".toByteArray(Charsets.US_ASCII).copyInto(it); it[8] = 1; it[9] = canais.toByte()
            head.copyInto(it, 10, 10, 16)   // pre-skip e taxa original; ganho 0 e mapeamento 0 (mono/estéreo)
        }
        val vendor = "Zap Responder".toByteArray(Charsets.US_ASCII)
        val tags = ByteArrayOutputStream().apply { write("OpusTags".toByteArray(Charsets.US_ASCII)); le32(vendor.size); write(vendor); le32(0) }.toByteArray()

        val out = ByteArrayOutputStream()
        var seq = 0
        fun pagina(ps: List<ByteArray>, granule: Long, tipo: Int) {
            val lacing = ByteArrayOutputStream(); val corpo = ByteArrayOutputStream()
            for (p in ps) { var n = p.size; while (n >= 255) { lacing.write(255); n -= 255 }; lacing.write(n); corpo.write(p) }
            val h = ByteArrayOutputStream().apply {
                write("OggS".toByteArray(Charsets.US_ASCII)); write(0); write(tipo)
                for (i in 0 until 8) write((granule ushr (8 * i)).toInt() and 0xFF)
                le32(SERIE); le32(seq++); le32(0); write(lacing.size()); write(lacing.toByteArray())
            }.toByteArray()
            val pg = h + corpo.toByteArray()
            val c = crc(pg); for (i in 0 until 4) pg[22 + i] = (c ushr (8 * i)).toByte()
            out.write(pg)
        }
        pagina(listOf(novoHead), 0, 2)          // começo do fluxo
        pagina(listOf(tags), 0, 0)
        var granule = 0L
        var lote = mutableListOf<ByteArray>(); var seg = 0
        audio.forEachIndexed { i, p ->
            val s = p.size / 255 + 1
            if (lote.isNotEmpty() && (seg + s > 255 || lote.size >= 50)) { pagina(lote, granule, 0); lote = mutableListOf(); seg = 0 }
            lote += p; seg += s; granule += amostras(p)
            if (i == audio.lastIndex) pagina(lote, granule, 4)   // fim do fluxo
        }
        return out.toByteArray()
    }

    private const val SERIE = 0x5A415052   // "ZAPR"

    /** Duração do pacote Opus em amostras de 48 kHz, pelo primeiro byte (TOC). */
    fun amostras(p: ByteArray): Int {
        val toc = p[0].toInt() and 0xFF
        val cfg = toc shr 3
        val dez = when {   // duração de cada quadro em décimos de ms
            cfg < 12 -> intArrayOf(100, 200, 400, 600)[cfg % 4]
            cfg < 16 -> intArrayOf(100, 200)[cfg % 2]
            else -> intArrayOf(25, 50, 100, 200)[cfg % 4]
        }
        val quadros = when (toc and 3) { 0 -> 1; 3 -> if (p.size > 1) p[1].toInt() and 0x3F else 1; else -> 2 }
        return quadros * dez * 48 / 10
    }

    /** Lê todos os pacotes de um arquivo Ogg (juntando os que atravessam páginas). */
    fun pacotes(b: ByteArray): List<ByteArray>? {
        val res = mutableListOf<ByteArray>(); var atual = ByteArrayOutputStream(); var i = 0
        while (i + 27 <= b.size) {
            if (b[i] != 'O'.code.toByte() || b[i + 1] != 'g'.code.toByte() || b[i + 2] != 'g'.code.toByte() || b[i + 3] != 'S'.code.toByte()) return null
            val n = b[i + 26].toInt() and 0xFF
            var d = i + 27 + n
            if (d > b.size) return null
            for (k in 0 until n) {
                val l = b[i + 27 + k].toInt() and 0xFF
                if (d + l > b.size) return null
                atual.write(b, d, l); d += l
                if (l < 255) { res += atual.toByteArray(); atual = ByteArrayOutputStream() }
            }
            i = d
        }
        return res.takeIf { it.isNotEmpty() }
    }

    /** CRC do Ogg (polinômio 0x04C11DB7, sem reflexão). */
    fun crc(b: ByteArray): Int {
        var c = 0
        for (x in b) {
            c = c xor ((x.toInt() and 0xFF) shl 24)
            repeat(8) { c = if (c and 0x80000000.toInt() != 0) (c shl 1) xor 0x04C11DB7 else c shl 1 }
        }
        return c
    }

    private fun ByteArrayOutputStream.le32(v: Int) { for (i in 0 until 4) write((v ushr (8 * i)) and 0xFF) }
}
