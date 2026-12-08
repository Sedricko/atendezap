package app.zapresponder

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.util.Calendar

class MotorTest {
    private fun hora(dia: Int, h: Int, m: Int = 0) = Calendar.getInstance().apply { set(2026, 10, 2 + dia, h, m, 0) }.timeInMillis // 02/11/2026 = segunda
    private val seg10 = hora(0, 10)
    private fun msg(t: String, chat: String = "c1", grupo: Boolean = false) = Recebida(chat, "Carlos", grupo, t, "web")
    private val cfg = Config()
    private fun regra(vararg p: String, quando: String = "sempre") = Regra(1, "Preço", palavras = p.toList(), resposta = "Segue a tabela", quando = quando)

    @Test fun normaliza() = assertEquals("quanto custa o frete", Motor.norm("  Quanto   CUSTA o FRÉTE??? "))

    @Test fun contemPalavraOuFraseInteira() {
        assertTrue(Motor.combina(regra("preço"), "qual o PRECO?"))
        assertTrue(Motor.combina(regra("quanto custa"), "oi, quanto custa?"))
        assertFalse(Motor.combina(regra("oi"), "boite"))
        assertFalse(Motor.combina(regra(" "), "qualquer coisa"))
    }

    @Test fun ondeProcurar() {
        fun r(onde: String) = regra("lista").copy(onde = onde, maxPalavras = 6)
        val longo = "bom dia, preciso falar sobre o pedido de ontem e também sobre a lista que você mandou semana passada"
        val casos = mapOf(                       // mensagem → igual, começa, termina, curta, qualquer
            "Lista!" to "11111", "lista de preços" to "01011", "quero a lista" to "00111", "me manda a lista por favor" to "00011", longo to "00001")
        for ((t, esperado) in casos) listOf("igual", "comeca", "termina", "curta", "qualquer").forEachIndexed { i, o ->
            assertEquals("$o: $t", esperado[i] == '1', Motor.combina(r(o), t))
        }
        assertTrue(Motor.combina(regra("bom dia").copy(onde = "igual", variacoes = "plural"), "Bom-diaaa!"))
        assertFalse(Motor.combina(regra("bom dia").copy(onde = "igual"), "bom dia lista"))
    }

    @Test fun testarAqui() {
        val r = regra("lista").copy(onde = "curta", maxPalavras = 4, variacoes = "plural")
        assertEquals(true to "Palavra-chave \"lista\".", Motor.testar(r, "Lista!", cfg, seg10))
        assertEquals(true to "Palavra-chave \"lista\", escrita como \"listinha\".", Motor.testar(r, "a listinha", cfg, seg10))
        assertEquals(false to "A mensagem tem 6 palavras; o limite é 4.", Motor.testar(r, "pode me mandar a lista hoje", cfg, seg10))
        assertEquals(false to "A palavra-chave está na mensagem, mas a mensagem não é só ela.", Motor.testar(r.copy(onde = "igual"), "quero a lista", cfg, seg10))
        assertEquals(false to "Nenhuma palavra-chave na mensagem. Aceitando mais variações, seria encontrada.", Motor.testar(regra("orçamento"), "orçamneto", cfg, seg10))
        assertEquals(false to "Nenhuma palavra-chave na mensagem.", Motor.testar(r, "bom dia", cfg, seg10))
        assertFalse(Motor.testar(r.copy(quando = "fora"), "lista", cfg, seg10).first)        // seg 10h = dentro do horário
        assertFalse(Motor.testar(r.copy(ligada = false), "lista", cfg, seg10).first)
        for (t in listOf("Lista!", "a listinha", "pode me mandar a lista hoje", "bom dia")) assertEquals(t, Motor.combina(r, t), Motor.testar(r, t, cfg, seg10).first)
    }

    @Test fun exigirTodas() {
        val r = regra("frete", "valor").copy(todas = true)
        assertTrue(Motor.combina(r, "qual o valor do frete?"))
        assertTrue(Motor.combina(r, "frete: valor?"))                                              // qualquer ordem
        assertFalse(Motor.combina(r, "frete pra SP"))
        assertTrue(Motor.combina(r.copy(todas = false), "frete pra SP"))
        assertFalse(Motor.combina(r.copy(excecoes = listOf("cancelar")), "cancelar o valor do frete"))
        assertTrue(Motor.combina(r.copy(variacoes = "plural"), "valores dos fretes"))
        assertTrue(Motor.combina(r.copy(onde = "igual"), "Valor frete!"))
        assertFalse(Motor.combina(r.copy(onde = "igual"), "qual o valor do frete"))
        assertTrue(Motor.combina(r.copy(onde = "comeca"), "frete qual o valor"))
        assertFalse(Motor.combina(r.copy(onde = "curta", maxPalavras = 3), "qual o valor do frete"))
        assertEquals(false to "Falta a palavra-chave \"valor\".", Motor.testar(r, "frete pra SP", cfg, seg10))
        assertEquals(true to "Tem todas as palavras-chave.", Motor.testar(r, "valor do frete", cfg, seg10))
        assertFalse(Motor.combina(regra().copy(todas = true), "qualquer coisa"))                     // sem palavras não responde
    }

    @Test fun excecoes() {
        val r = regra("lista").copy(excecoes = listOf("espera", "não quero"))
        assertTrue(Motor.combina(r, "me manda a lista"))
        assertFalse(Motor.combina(r, "quero entrar na lista de espera"))
        assertFalse(Motor.combina(r, "a lista? nao quero"))                                     // frase como exceção, sem acento
        assertTrue(Motor.combina(r, "lista de esperas"))                                         // exata: "esperas" não é "espera"
        assertFalse(Motor.combina(r.copy(variacoes = "plural"), "lista de esperas"))              // com variações, a exceção também varia
        assertEquals(false to "A mensagem tem a exceção \"espera\".", Motor.testar(r, "lista de espera", cfg, seg10))
    }

    @Test fun variacoes() {
        val exata = regra("bom dia")
        for (t in listOf("Bom dias", "Bom diaaaa", "Bom-dia")) { assertFalse(t, Motor.combina(exata, t)); assertTrue(t, Motor.combina(exata.copy(variacoes = "plural"), t)) }
        for (t in listOf("Bom noite", "Dia bom", "bom")) assertFalse(t, Motor.combina(exata.copy(variacoes = "digitacao"), t))
    }

    @Test fun estudoDeVariacoes() {   // os pares do estudo (docs/PLANO-PALAVRAS-CHAVE.md) + confusões do português
        val plural = listOf("listas" to "lista", "listinha" to "lista", "opções" to "opção", "preços" to "preço", "obrigada" to "obrigado",
            "valores" to "valor", "itens" to "item", "papéis" to "papel", "diaaaa" to "dia", "cafezinho" to "café", "queridas" to "querido", "entregadora" to "entregador")
        val digitacao = listOf("orçamneto" to "orçamento", "endereso" to "endereço", "entregaa" to "entregas", "orcamnto" to "orcamento")
        val nunca = listOf("frente" to "frete", "lisa" to "lista", "ai" to "oi", "pis" to "pix", "nata" to "nota", "preso" to "preço", "caro" to "carro",
            "vista" to "lista", "mala" to "mola", "valer" to "valor", "entregue" to "entrega", "pista" to "lista", "bolo" to "boleto", "dica" to "dia", "entrga" to "entrega",   // 6 letras: curta demais para aceitar erro
            "casa" to "caso", "conta" to "conto", "porta" to "porto", "forma" to "formo")
        fun ok(w: String, k: String, n: String) = Motor.combina(regra(k).copy(variacoes = n), w)
        for ((w, k) in plural) { assertTrue("$w~$k", ok(w, k, "plural")); assertFalse("$w~$k exata", ok(w, k, "exata")) }
        for ((w, k) in digitacao) { assertTrue("$w~$k", ok(w, k, "digitacao")); assertFalse("$w~$k só plural", ok(w, k, "plural")) }
        for ((w, k) in nunca) assertFalse("$w~$k", ok(w, k, "digitacao"))
        assertTrue(ok("lsita", "lista", "plural").not() && ok("orcametno", "orcamento", "digitacao"))   // troca de vizinhas = 1 erro
    }

    @Test fun primeiraRegraQueCombinaVence() {
        val regras = listOf(regra("preço").copy(id = 1, nome = "A", ligada = false), regra("preço").copy(id = 2, nome = "B"), regra("preço").copy(id = 3, nome = "C"))
        assertEquals("B", Motor.decidir(msg("preço?"), regras, Estado(), cfg, seg10).regra?.nome)
        assertNull(Motor.decidir(msg("bom dia"), regras, Estado(), cfg, seg10).regra)
        assertNull(Motor.decidir(msg("preço"), listOf(regra("preço").copy(resposta = " ")), Estado(), cfg, seg10).regra) // sem resposta não vale
    }

    @Test fun naoRespondeGrupoNemDesligado() {
        assertNull(Motor.decidir(msg("preço", grupo = true), listOf(regra("preço")), Estado(), cfg, seg10).regra)
        assertNull(Motor.decidir(msg("preço"), listOf(regra("preço")), Estado(), cfg.copy(ligado = false), seg10).regra)
    }

    @Test fun travas() {
        val r = listOf(regra("oi"))
        val e = Estado()
        repeat(3) { e.registrar("c1", seg10 + it * 1000L) }
        assertTrue(Motor.decidir(msg("oi"), r, e, cfg.copy(robo = 3), seg10 + 5000).loop)        // 3 em 2 min, respondendo na hora = outro robô
        assertNull(Motor.decidir(msg("oi"), r, e, cfg, seg10 + 5000).loop.takeIf { it })           // padrão (5): ainda não
        assertNotNull(Motor.decidir(msg("oi"), r, e, cfg, seg10 + 10 * 60_000).regra)
        val humano = Estado(); listOf(0L, 30_000L, 60_000L).forEach { humano.registrar("c1", seg10 + it) }
        assertNotNull(Motor.decidir(msg("oi"), r, humano, cfg.copy(robo = 3), seg10 + 85_000).regra)            // 3 em 2 min, mas escreveu 25 s depois: é gente
        val rapido = Estado(); repeat(5) { rapido.registrar("c1", seg10 + it * 2000L) }
        assertTrue(Motor.decidir(msg("oi"), r, rapido, cfg.copy(robo = 5), seg10 + 12_000).loop)
        assertNotNull(Motor.decidir(msg("oi"), r, rapido, cfg.copy(robo = 0), seg10 + 12_000).regra)   // proteção desligada
        // Contatos Ignorados: pelo número (id da conversa) ou pelo nome (conversa @lid)
        val ign = cfg.copy(ignorados = listOf("Transportadora X" to "+55 11 98888-7777"))
        assertEquals("contato ignorado", Motor.decidir(Recebida("5511988887777@c.us", "Fulano", false, "oi", "web"), r, Estado(), ign, seg10).motivo)
        assertEquals("contato ignorado", Motor.decidir(Recebida("123456789012345@lid", "Transportadora X", false, "oi", "web"), r, Estado(), ign, seg10).motivo)
        assertNotNull(Motor.decidir(Recebida("5511977776666@c.us", "Outro", false, "oi", "web"), r, Estado(), ign, seg10).regra)
        val e2 = Estado(); repeat(20) { e2.registrar("c1", seg10 - 5 * 3600_000 + it * 600_000L) }
        assertTrue(Motor.decidir(msg("oi"), r, e2, cfg, seg10).motivo.startsWith("limite"))         // limite por dia
        val e3 = Estado(); e3.pausas["c1"] = Pausa("Carlos", seg10 + 60_000, "você assumiu")
        assertNull(Motor.decidir(msg("oi"), r, e3, cfg, seg10).regra)
        assertNotNull(Motor.decidir(msg("oi"), r, e3, cfg, seg10 + 120_000).regra)                 // pausa venceu
    }

    @Test fun horario() {
        val r = listOf(regra("oi", quando = "fora"))
        assertNull(Motor.decidir(msg("oi"), r, Estado(), cfg, seg10).regra)                        // seg 10h = dentro
        assertNotNull(Motor.decidir(msg("oi"), r, Estado(), cfg, hora(0, 20)).regra)                // seg 20h
        assertNotNull(Motor.decidir(msg("oi"), r, Estado(), cfg, hora(5, 10)).regra)                // sábado
        assertNotNull(Motor.decidir(msg("oi"), listOf(regra("oi", quando = "dentro")), Estado(), cfg, seg10).regra)
        val noite = cfg.copy(dias = setOf(1, 2, 3, 4, 5, 6, 7), inicio = 22 * 60, fim = 6 * 60)
        assertTrue(Motor.dentro(hora(0, 23), noite)); assertTrue(Motor.dentro(hora(1, 5), noite)); assertFalse(Motor.dentro(hora(1, 12), noite))
    }

    @Test fun paginaTravada() {
        assertTrue(Motor.travado("sem login", 25_000, temQr = false))     // sessão existe, só não carregou: recarrega
        assertFalse(Motor.travado("sem login", 25_000, temQr = true))     // QR na tela = desconectado de verdade: espera você
        assertFalse(Motor.travado("sem login", 10_000, temQr = false))    // ainda dentro dos 20 s
        assertTrue(Motor.travado("carregando", 200_000, temQr = false))
        assertFalse(Motor.travado("carregando", 60_000, temQr = false))
        assertFalse(Motor.travado("conectado", 999_999, temQr = false))
    }

    @Test fun pausaQuandoEuAssumo() {
        assertNull(Motor.pausaAssumir(cfg.copy(assumirMin = 0), false, seg10, null))
        assertEquals(seg10 + 30 * 60_000L, Motor.pausaAssumir(cfg, false, seg10, null))
        assertEquals(Long.MAX_VALUE, Motor.pausaAssumir(cfg.copy(assumirMin = -1), false, seg10, null))
        assertNull(Motor.pausaAssumir(cfg.copy(assumirGrupos = false), true, seg10, null))
        val atual = Pausa("x", seg10 + 60_000, "você assumiu")
        assertEquals(seg10 + 60_000, Motor.pausaAssumir(cfg.copy(assumirUltima = false), false, seg10, atual))   // não renova
        assertEquals(seg10 + 30 * 60_000L, Motor.pausaAssumir(cfg, false, seg10, atual))                           // renova
    }

    @Test fun anexoComoResposta() {
        val foto = Anexo("midia", "r1-1.jpg", "tabela.jpg", "image/jpeg", 1000)
        val voz = Anexo("audio", "r1-2.ogg", "Gravação 0:07", "audio/ogg; codecs=opus", 900, voz = true)
        assertEquals(voz, Anexo.de(JSONObject(voz.json().toString())))
        assertNotNull(Motor.decidir(msg("preço"), listOf(regra("preço").copy(resposta = "", anexos = listOf(foto))), Estado(), cfg, seg10).regra)   // só anexo, sem texto
        assertNull(Motor.decidir(msg("preço"), listOf(regra("preço").copy(resposta = "", anexos = listOf(Anexo("midia")))), Estado(), cfg, seg10).regra) // falta escolher
        val r = regra("preço").copy(anexos = listOf(foto, voz.copy(espera = 10)))
        assertEquals(r, Regra.de(JSONObject(r.json().toString())))
        assertTrue(Regra.de(JSONObject("""{"id":3}""")).anexos.isEmpty())
        val antiga = Regra.de(JSONObject("""{"id":4,"anexo":{"tipo":"midia","arquivo":"r4-1.jpg","nome":"a.jpg","mime":"image/jpeg","tamanho":9}}"""))
        assertEquals(listOf(Anexo("midia", "r4-1.jpg", "a.jpg", "image/jpeg", 9)), antiga.anexos)    // anexo único da 0.3.x vira o item 1
        assertEquals(2, antiga.anexos[0].espera)
        val v036 = Regra.de(JSONObject("""{"id":5,"intervalo":5,"anexos":[{"tipo":"local","lat":1.0,"lng":2.0},{"tipo":"contato","numero":"5551999990000"}]}"""))
        assertEquals(listOf(5, 5), v036.anexos.map { it.espera })                                   // intervalo único da 0.3.6 vai para cada item
    }

    @Test fun linkDoMapa() {
        assertEquals(-23.5613 to -46.6565, Mapa.coordenadas("https://www.google.com/maps/place/Av.+Paulista/@-23.5613,-46.6565,17z/data=!3m1"))
        assertEquals(-23.561 to -46.656, Mapa.coordenadas("https://www.google.com/maps/place/x/data=!4m6!3d-23.561!4d-46.656"))
        assertEquals(-30.03 to -51.23, Mapa.coordenadas("https://maps.google.com/?q=-30.03,-51.23"))
        assertEquals(-30.03 to -51.23, Mapa.coordenadas("https://www.google.com/maps/search/?api=1&query=-30.03%2C-51.23"))
        assertEquals(-22.9 to -43.2, Mapa.coordenadas("  -22.9, -43.2 "))
        assertNull(Mapa.coordenadas("https://maps.app.goo.gl/abc123"))      // link curto: o app segue o link antes
        assertNull(Mapa.coordenadas("123.4, 10.0"))                          // fora do mapa
        val local = Anexo("local", nome = "Poloni", lat = -29.9, lng = -51.1)
        assertTrue(local.pronto()); assertFalse(Anexo("local").pronto())
        assertEquals(local, Anexo.de(JSONObject(local.json().toString())))
        assertNotNull(Motor.decidir(msg("onde fica"), listOf(regra("onde fica").copy(resposta = "", anexos = listOf(Anexo("local"), local))), Estado(), cfg, seg10).regra)
    }

    @Test fun numeroDoContato() {
        assertEquals("https://chat.whatsapp.com/AbCdEfGh1234", linkGrupo("Entre no grupo: chat.whatsapp.com/AbCdEfGh1234 ok"))
        assertNull(linkGrupo("https://chat.whatsapp.com/"))
        assertTrue(Anexo("grupo", nome = "https://chat.whatsapp.com/AbCdEfGh1234").pronto())
        val e = Escuta()
        e.notificacao(0); e.notificacao(10_000)
        assertFalse(e.surdo(80_000)); assertTrue(e.surdo(100_000))      // 2 avisos e 90 s sem nada pelo Web
        e.atrasada(100_000); assertFalse(e.surdo(110_000)); assertTrue(e.surdo(701_000))   // 0.7.22: o Web entregando mensagem antiga está vivo: não é surdo por 10 min
        e.web(131_000); assertFalse(e.surdo(400_000))                    // chegou pelo Web: zera
        e.notificacao(140_000); e.recomecar(); assertEquals(131_000L, e.ultimaWeb)   // recarga não muda a última mensagem de verdade
        e.notificacao(401_000); assertFalse(e.surdo(900_000))   // só 1
        assertTrue(Escuta.mesmoNome("+55 11 91935-0333", "5511919350333@c.us")); assertTrue(Escuta.mesmoNome("João Silva", "joao silva"))
        assertFalse(Escuta.mesmoNome("João", "Maria")); assertFalse(Escuta.mesmoNome("", ""))
        val dc = DoisCaminhos()
        assertFalse(dc.repetida("João Silva", "louveira redencao", "web", 0))
        assertTrue(dc.repetida("João Silva", "Louveira Redenção", "notif", 2_000))          // a mesma, pela notificação
        assertFalse(dc.repetida("João Silva", "louveira redencao", "web", 60_000))         // mandou de novo pelo Web: é outra
        assertFalse(dc.repetida("Ana", "lista", "web", 100_000)); assertFalse(dc.repetida("Bia", "lista", "notif", 130_000))   // nomes diferentes, 30 s depois
        // 12/11: o Web traz *negrito*/_itálico_ crus e a notificação mostra formatado; tem que ser a mesma
        assertFalse(dc.repetida("Carlos", "*CARGA DISPONÍVEL* 🚚 _Rio de Janeiro/RJ_ para *Jaguariúna/SP* valor a combinar", "web", 200_000))
        assertTrue(dc.repetida("+55 21 99999-0000", "CARGA DISPONÍVEL 🚚 Rio de Janeiro/RJ para Jaguariúna/SP valor a combinar", "notif", 209_000))
        assertFalse(dc.repetida("Dani", "carga de soja saindo de sorriso mt hoje", "web", 220_000)); assertFalse(dc.repetida("Edu", "frete de milho para santos amanha cedo", "notif", 225_000))   // outra mensagem, mesmo minuto
        // 12/11 10:39: a reserva respondeu pela notificação e, 15 s depois, o Web recuperou a mesma (com 3 palavras a mais na notificação)
        val longa = "carga de soja saindo de sorriso mt para paranagua pr pagamento a vista frete combinado"
        assertFalse(dc.repetida("Fabio", longa + " ver mais detalhes", "notif", 300_000))
        assertTrue(dc.repetida("Fabio", longa, "web", 900_000, recuperada = true))
        assertFalse(dc.repetida("Gil", longa, "web", 900_000, recuperada = true))   // outra pessoa: responde
        // Contatos Ignorados: @lid com o telefone que o Web sabe, nome com emoji, número pelo título da notificação
        val ign = listOf("Zé Transportes" to "+55 11 98888-7777")
        assertTrue(Motor.ignorado(Recebida("123456789012345@lid", "Outro nome", false, "", "web", fone = "5511988887777"), ign))
        assertTrue(Motor.ignorado(Recebida("123456789012345@lid", "🚚 Zé Transportes!", false, "", "web"), ign))
        assertTrue(Motor.ignorado(Recebida("n:x", "+55 11 98888-7777", false, "", "notif"), ign))
        assertTrue(Motor.ignorado(Recebida("5511988887777@c.us", "", false, "", "web"), ign))
        assertFalse(Motor.ignorado(Recebida("123456789012345@lid", "Ana", false, "", "web"), ign))
        assertTrue(Motor.ignorado(Recebida("n:x", "Zezinho do Caminhão", false, "", "notif", fone = "(11) 3333-2222;011 98888-7777"), ign))   // nome diferente, número da agenda igual
        // nome→conversa sobrevive ao reinício do app; título da notificação com contagem vira o nome
        val dc2 = DoisCaminhos(); assertTrue(dc2.aprender("Zé", "1@lid")); assertFalse(dc2.aprender("Zé", "1@lid"))
        val dc3 = DoisCaminhos(); dc3.carregar(dc2.guardar()); assertEquals("1@lid", dc3.chatWeb("ze"))
        assertEquals("João", "João (2 mensagens)".replace(Reserva.CONTAGEM, "").trim()); assertEquals("Ana (SP)", "Ana (SP)".replace(Reserva.CONTAGEM, "").trim())
        // 12/11 19:00: contato não salvo — a notificação mostra o número, o Web mostra o nome; o Web entregou 3 min depois
        val dn = DoisCaminhos()
        assertFalse(dn.repetida("+55 27 98888-1234", "serra cuiaba", "notif", 0))
        assertTrue(dn.repetida("~Carlos", "Serra Cuiabá", "web", 171_000, fone = "5527988881234"))
        assertFalse(dn.repetida("Outro", "serra cuiaba", "web", 175_000, fone = "5511977770000"))   // outra pessoa, mesma rota: responde
        assertTrue(dn.aprender("~Carlos", "99@lid", "5527988881234")); assertEquals("99@lid", dn.chatWeb("+55 27 98888-1234"))
        assertTrue(Escuta.mesmoNome("🚚 Zé!", "ze"))
        dc.aprender("João Silva", "5511999990000@c.us"); assertEquals("5511999990000@c.us", dc.chatWeb("joao silva"))
        assertTrue(Motor.deVoce("chat")); assertTrue(Motor.deVoce("image")); assertFalse(Motor.deVoce("e2e_notification")); assertFalse(Motor.deVoce("protocol"))
        assertEquals("WhatsApp Web/computador", Motor.origem("3EB0C431D2")); assertEquals("celular", Motor.origem("A1B2C3D4E5F6"))
        assertEquals(listOf("Ana" to "5511988887777", "Robô X" to "5521977776666", "Robô X" to "552133334444"),   // 0.7.5: todos os números do contato
            contatosCsv("Nome,Telefone\nAna,(11) 98888-7777\n\"Robô X\",\"+55 21 97777-6666 ::: +55 21 3333-4444\"\nSem número,abc\nAna,11988887777"))
        assertEquals(listOf("Bia" to "5511955554444"), contatosCsv("nome;telefone\nBia;11 95555-4444"))
        assertEquals("5551999990000", numeroWhats("+55 51 99999-0000"))
        assertEquals("5551999990000", numeroWhats("(51) 99999-0000"))
        assertEquals("555133334444", numeroWhats("051 3333-4444"))
        assertEquals("14155550100", numeroWhats("+1 415 555 0100"))
        assertNull(numeroWhats("9999-0000"))                                   // sem DDD
        val c = Anexo("contato", nome = "Carlos", numero = "5551999990000")
        assertTrue(c.pronto()); assertFalse(Anexo("contato").pronto())
        assertEquals(c, Anexo.de(JSONObject(c.json().toString())))
    }

    @Test fun regraEmJson() {
        val r = Regra(9, "Preço", palavras = listOf("preço", "valor"), resposta = "a", quando = "fora", variacoes = "digitacao", onde = "curta", maxPalavras = 4, excecoes = listOf("espera"), todas = true)
        assertEquals(r, Regra.de(JSONObject(r.json().toString())))
        val antiga = JSONObject("""{"id":5,"nome":"Velha","palavras":["oi"],"respostas":["olá","outra"],"tipo":"igual"}""")
        assertEquals("olá", Regra.de(antiga).resposta)
        assertEquals("plural", Regra.de(JSONObject("""{"id":6,"variacoes":true}""")).variacoes)    // chave liga/desliga da 0.2.4–0.2.6
        assertEquals("exata", Regra.de(JSONObject("""{"id":7,"variacoes":false}""")).variacoes)
    }

    @Test fun iaCorpoEResposta() {
        val c = org.json.JSONObject(Ia.corpo("diga", "audio/ogg; codecs=opus", "QUJD")).getJSONArray("contents").getJSONObject(0).getJSONArray("parts")
        assertEquals("diga", c.getJSONObject(0).getString("text")); assertEquals("audio/ogg", c.getJSONObject(1).getJSONObject("inline_data").getString("mime_type"))
        assertEquals(1, org.json.JSONObject(Ia.corpo("diga", "", "")).getJSONArray("contents").getJSONObject(0).getJSONArray("parts").length())
        fun r(t: String) = """{"candidates":[{"content":{"parts":[{"text":${org.json.JSONObject.quote(t)}}]}}]}"""
        assertEquals("Igarassu para Jacareí", Ia.texto(r(" Igarassu para\n Jacareí ")))
        assertEquals("", Ia.texto(r("Nada."))); assertEquals("", Ia.texto("{}"))
    }

    @Test fun exameMostraComoDecidiu() {
        val agora = 1_800_000_000_000L; val e = Estado()
        val c = Config(ligado = true, ignorados = listOf("Zé" to "+55 11 98888-7777"), teto = 2, robo = 5)
        fun ex(m: Recebida, cfg: Config = c) = Motor.exame(m, e, cfg, agora)
        val livre = ex(Recebida("5527999990000@c.us", "Ana", false, "", "web"))
        assertTrue(livre.any { "não está; comparou 1 número(s) e o nome" in it }); assertTrue(livre.any { it == "pausa: não" }); assertTrue(livre.none { "✖" in it })
        assertTrue(ex(Recebida("5511988887777@c.us", "Outro", false, "", "web")).last().contains("bateu pelo número ✖"))
        assertTrue(ex(Recebida("n:x", "🚚 Zé", false, "", "notif")).last().contains("bateu pelo nome ✖"))
        assertEquals(listOf("respostas automáticas: desligadas ✖"), ex(Recebida("1@c.us", "A", false, "", "web"), c.copy(ligado = false)))
        e.pausas["9@c.us"] = Pausa("A", agora + 30_000, "você assumiu"); assertTrue(ex(Recebida("9@c.us", "A", false, "", "web")).last().startsWith("pausa: você assumiu, faltam 30 s"))
        e.registrar("8@c.us", agora - 1000); e.registrar("8@c.us", agora - 500); assertTrue(ex(Recebida("8@c.us", "B", false, "", "web")).last().endsWith("2 de 2 ✖"))
        // o exame barra exatamente quando o bloqueio barra
        for (m in listOf(Recebida("5527999990000@c.us", "Ana", false, "", "web"), Recebida("9@c.us", "A", false, "", "web"), Recebida("8@c.us", "B", false, "", "web"), Recebida("n:x", "Zé", false, "", "notif")))
            assertEquals(Motor.bloqueio(m, e, c, agora) != null, ex(m).last().endsWith("✖"))
    }
}
