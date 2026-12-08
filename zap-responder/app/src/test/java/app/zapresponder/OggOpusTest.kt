package app.zapresponder

import org.junit.Assert.*
import org.junit.Test
import java.io.File

class OggOpusTest {
    private val original = javaClass.getResource("/voz.ogg")!!.readBytes()   // 3 s, mono, gerado pelo ffmpeg

    /** Lê as páginas: (tipo, granule, crc ok). */
    private fun paginas(b: ByteArray): List<Triple<Int, Long, Boolean>> {
        val res = mutableListOf<Triple<Int, Long, Boolean>>(); var i = 0
        while (i < b.size) {
            val n = b[i + 26].toInt() and 0xFF
            val fim = i + 27 + n + (0 until n).sumOf { b[i + 27 + it].toInt() and 0xFF }
            val pg = b.copyOfRange(i, fim)
            val crc = (0 until 4).fold(0) { a, k -> a or ((pg[22 + k].toInt() and 0xFF) shl (8 * k)) }
            for (k in 0 until 4) pg[22 + k] = 0
            res += Triple(b[i + 5].toInt(), (0 until 8).fold(0L) { a, k -> a or ((b[i + 6 + k].toLong() and 0xFF) shl (8 * k)) }, OggOpus.crc(pg) == crc)
            i = fim
        }
        return res
    }

    @Test fun reembalaNoPadrao() {
        val novo = OggOpus.reembalar(original)!!
        val ps = paginas(novo)
        assertTrue(ps.all { it.third })                       // todo CRC certo
        assertEquals(2, ps.first().first)                     // começo do fluxo
        assertEquals(4, ps.last().first)                      // fim do fluxo
        val audio = OggOpus.pacotes(novo)!!.drop(2)
        assertEquals(OggOpus.pacotes(original)!!.size - 2, audio.size)   // nenhum pacote de som perdido
        assertEquals(audio.sumOf { OggOpus.amostras(it) }.toLong(), ps.last().second)
        assertTrue(ps.zipWithNext().all { (a, b) -> b.second >= a.second })
        File("build/voz-reembalada.ogg").writeBytes(novo)    // para conferir com o ffmpeg
    }

    @Test fun naoMexeNoQueNaoEOgg() {
        assertNull(OggOpus.reembalar("ID3 isto é mp3".toByteArray()))
        assertNull(OggOpus.reembalar(ByteArray(0)))
    }
}
