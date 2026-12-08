package app.zapresponder

import org.junit.Assert.*
import org.junit.Test

class RegrasPurasTest {
    @Test fun versao() {
        assertTrue(Atualizacao.maisNova("v0.10.0", "0.9.3"))
        assertTrue(Atualizacao.maisNova("0.1.1", "0.1.0"))
        assertFalse(Atualizacao.maisNova("0.1.0", "0.1.0"))
        assertFalse(Atualizacao.maisNova("0.1", "0.1.0"))
        assertFalse(Atualizacao.maisNova("0.0.9", "0.1.0"))
    }

    @Test fun poda() {
        val agora = 10 * Poda.DIA
        val l = listOf(Registro(agora - 1000, "erro", "a", "novo"), Registro(agora - 2 * Poda.DIA, "erro", "a", "velho")) +
            (1..1050).map { Registro(agora - it, "evento", "m", "$it") }
        val p = Poda.podar(l, agora)
        assertEquals(1, p.count { it.tipo == "erro" })
        assertEquals(1000, p.count { it.tipo == "evento" })
        assertEquals("1", p.first { it.tipo == "evento" }.msg)
    }

    @Test fun agente() {
        val ua = Web.agente("Mozilla/5.0 (Linux; Android 17) AppleWebKit/537.36 Chrome/142.0.7444.10 Mobile Safari/537.36")
        assertTrue(ua.contains("Windows NT") && ua.contains("Chrome/142.0.7444.10") && !ua.contains("Mobile"))
    }
}
