package app.zapresponder

import org.junit.Assert.*
import org.junit.Test
import java.util.Base64

class BackupTest {
    private val enc = { b: ByteArray -> Base64.getEncoder().encodeToString(b) }
    private val dec = { s: String -> Base64.getDecoder().decode(s) }

    @Test fun idaEVolta() {
        val prefs = mapOf("fonte" to "planilha", "extras" to 8, "semLinks" to true, "ligado" to true, "pacoteEscolha" to "com.whatsapp", "ouvido" to 5L, "dias" to "2,3")
        val txt = Backup.exportar(prefs, """[{"id":1,"nome":"Oi"}]""", mapOf("r1-1.jpg" to byteArrayOf(1, 2, 3), "../x" to byteArrayOf(9)), "0.6.8", enc)
        val c = Backup.ler(txt, dec)
        assertEquals("planilha", c.prefs["fonte"]); assertEquals(8, c.prefs["extras"]); assertEquals(true, c.prefs["semLinks"])
        assertFalse("ligado" in c.prefs); assertFalse("pacoteEscolha" in c.prefs); assertFalse("ouvido" in c.prefs)   // deste celular
        assertArrayEquals(byteArrayOf(1, 2, 3), c.anexos["r1-1.jpg"]); assertFalse("../x" in c.anexos)               // nome perigoso fica de fora
        assertTrue(c.regras.contains("\"nome\":\"Oi\""))
    }

    @Test(expected = IllegalArgumentException::class) fun naoEBackup() { Backup.ler("""{"formato":"outro"}""", dec) }
}
