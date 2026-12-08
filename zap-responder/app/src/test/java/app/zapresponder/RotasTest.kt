package app.zapresponder

import org.junit.Assert.*
import org.junit.Test

/** Os exemplos de docs/PLANO-PLANILHA.md, com linhas no formato da planilha "Cargas disponiveis". */
class RotasTest {
    private val linhas = listOf(
        Linha(3, "Uberlândia/MG para Jacareí/SP", "carga UDI-JAC"),
        Linha(4, "Embu das Artes/SP para Serra/ES", "embu 1"),
        Linha(5, "Embu das Artes/SP para Serra/ES", "embu 2"),
        Linha(6, "Indaiatuba/SP ➔ Louveira/SP ➔ Aparecida de Goiânia/GO", "indaiatuba com parada"),
        Linha(7, "Extrema/MG para Vila Velha/ES", "extrema ativa"),
        Linha(8, "Cabo de Santo Agostinho/PE para Jundiaí/SP", "cabo"),
        Linha(9, "Serra/MG para Belo Horizonte/MG", "serra mg"),
        Linha(28, "Lista", "a lista"),
        Linha(29, "Gerar Lista", "lista completa"),
        Linha(40, "Extrema/MG para Vila Velha/ES", "❌ *FRETE INDISPONÍVEL*"),
        Linha(41, "Guarujá/SP para Extrema/MG", "❌ *FRETE INDISPONÍVEL*"),
        Linha(42, "Guarujá/SP para Extrema/MG", "❌ *FRETE INDISPONÍVEL*"),
    )
    private fun r(t: String, max: Int = 5) = Rotas.procurar(t, linhas, max).linhas.map { it.resposta }

    @Test fun exemplosDoPlano() {
        for (t in listOf("uberlandia-mg-para-jacarei-sp", "Uberlandia MG pra Jacarei SP", "uberlandia/mg x jacarei/sp", "🚛 Uberlândia/MG para Jacareí/SP",
            "Uberlândia MG ➔ Jacareí SP", "uberlandia jacarei", "Uberlândia Jacareí", "uberlandia mg jacarei sp", "tem carga uberlandia jacarei?",
            "uberlandai jacarei", "Bom dia, tem carga de uberlândia mg para jacareí sp?"))
            assertEquals(t, listOf("carga UDI-JAC"), r(t))
        for (t in listOf("jacarei uberlandia", "jacarei sp para uberlandia mg", "uberlandia", "uberlandiajacarei",
            "Boa tarde amigo, ainda tem aquela carga de uberlândia pra jacareí?", "ontem eu fui de uberlândia pra jacareí e o trânsito tava ruim"))
            assertEquals(t, emptyList<String>(), r(t))
    }

    @Test fun textosAIgnorar() {
        val t = "*Olá, sou Fulano e estou disponível* para carregar seu frete de Uberlândia/MG para Jacareí/SP de EMBALAGEM.\n" +
            "✅ *Meu perfil:* https://exemplo.com.br/perfil/8zj9y\n*A carga ainda está disponível?*"
        val ign = listOf("Olá, sou", "e estou disponível para carregar seu frete de", "Meu perfil", "A carga ainda está disponível?")
        val l = Rotas.limpar(t, ign, true)
        assertEquals("fulano uberlandia mg jacarei sp de embalagem", l.texto); assertTrue(l.comTexto)
        assertEquals(listOf("carga UDI-JAC"), r(l.texto))                                   // sobram 3 palavras: dentro do limite de 5
        assertEquals(emptyList<String>(), r(Rotas.limpar(t, emptyList(), false).texto))     // sem a opção, passa do limite
        // Sem Limite com Texto Pronto: nome e produto compridos passam; sem nenhum dos textos, o limite continua
        val longo = Rotas.limpar(t.replace("Fulano", "Maria Aparecida dos Santos Silva").replace("EMBALAGEM", "MATERIAL DE CONSTRUCAO E FERRAGENS EM GERAL"), ign, true)
        assertEquals(listOf("carga UDI-JAC"), r(longo.texto, longo.limite(5, true)))
        assertEquals(emptyList<String>(), r(longo.texto, longo.limite(5, false)))
        assertEquals(5, Rotas.limpar("ontem fui de uberlandia pra jacarei e o transito tava ruim demais", ign, true).limite(5, true))
    }

    @Test fun modeloColadoInteiro() {
        // O modelo como o usuário colou: o que muda (nome, cidades, produto) apagado, deixando os buracos.
        val modelo = "*Olá, sou  e estou disponível* para carregar seu frete de  para  de .\n\nTambém sou Motorista VIP 💎 e você pode verificar meus dados no link abaixo\n\n" +
            "✅ *Meu perfil Fretebras:* https://novacentral.fretebras.com.br/perfil-motorista/\n\n📦 *Frete de TRANSPORTES POLONI:* https://www.fretebras.com.br/frete/transportes-poloni/carga-de-\n\n*A carga ainda está disponível?*"
        val msg = "*Olá, sou Maria Aparecida dos Santos e estou disponível* para carregar seu frete de Uberlândia/MG para Jacareí/SP de MATERIAL DE CONSTRUÇÃO E FERRAGENS.\n\n" +
            "Também sou Motorista VIP 💎 e você pode verificar meus dados no link abaixo\n\n✅ *Meu perfil Fretebras:* https://novacentral.fretebras.com.br/perfil-motorista/8zj9y\n\n" +
            "📦 *Frete de TRANSPORTES POLONI:* https://www.fretebras.com.br/frete/transportes-poloni/carga-de-uberlandia-mg-para-jacarei-sp/veiculo-carreta/especie-outro/carga-embalagem/1770322018980/\n\n*A carga ainda está disponível?*"
        for (links in listOf(true, false)) {
            val l = Rotas.limpar(msg, listOf(modelo), links)
            assertTrue(l.comTexto)
            assertEquals(listOf("carga UDI-JAC"), r(l.texto, l.limite(5, true)))
        }
        assertEquals("maria aparecida dos santos uberlandia mg jacarei sp de material de construcao e ferragens", Rotas.limpar(msg, listOf(modelo), true).texto)
        // Só um pedaço do modelo ("Olá, sou") numa conversa: o limite continua
        val conversa = Rotas.limpar("Olá, sou o João, ontem fui de Uberlândia pra Jacareí e o pneu furou na estrada", listOf(modelo), true)
        assertFalse(conversa.comTexto)
        assertEquals(emptyList<String>(), r(conversa.texto, conversa.limite(8, true)))
    }

    @Test fun limiteDePalavras() {
        assertEquals("Sobraram 9 palavras além da rota; o limite é 5.", Rotas.procurar("ontem eu fui de uberlândia pra jacareí e o trânsito tava ruim", linhas, 5).motivo)
        assertEquals(listOf("carga UDI-JAC"), r("ontem eu fui de uberlândia pra jacareí e o trânsito tava ruim", -1))   // qualquer tamanho
        assertEquals(emptyList<String>(), r("tem carga uberlandia jacarei", 0))                                       // só a rota
        assertEquals(listOf("carga UDI-JAC"), r("uberlandia jacarei", 0))
    }

    @Test fun repetidasParadasFechadas() {
        assertEquals(listOf("embu 1"), r("embu das artes serra es"))                           // rota repetida: só a mais atual (a de cima) ("serra" sem estado é ambígua aqui)
        assertEquals("\"Embu das Artes/SP para Serra/ES\" (linha 4, a mais atual de 2).", Rotas.procurar("embu das artes serra es", linhas, 5).motivo)
        assertEquals(listOf("indaiatuba com parada"), r("Indaiatuba/SP para Aparecida de Goiânia/GO"))   // como aparece na Lista
        assertEquals(listOf("indaiatuba com parada"), r("indaiatuba louveira aparecida de goiania"))
        assertEquals(listOf("extrema ativa"), r("extrema vila velha"))                         // ativa vale; fechada fica de fora
        assertEquals(listOf("❌ *FRETE INDISPONÍVEL*"), r("guaruja extrema"))                  // só fechadas: manda uma vez
        assertEquals(listOf("cabo"), r("cabo de santo agostinho para jundiai"))                 // cidade de várias palavras
    }

    @Test fun estadoEAmbiguidade() {
        val l2 = linhas + Linha(10, "Serra/ES para São Paulo/SP", "serra es")
        assertEquals(listOf("serra es"), Rotas.procurar("serra es sao paulo", l2, 5).linhas.map { it.resposta })
        assertEquals(listOf("serra mg"), Rotas.procurar("serra mg belo horizonte", l2, 5).linhas.map { it.resposta })
        val sem = Rotas.procurar("serra sao paulo", l2, 5)
        assertTrue(sem.linhas.isEmpty()); assertTrue(sem.motivo, sem.motivo.contains("mais de um estado"))
        assertEquals(emptyList<String>(), r("uberlandia sp jacarei"))                          // estado errado
    }

    @Test fun palavraChaveQueNaoERota() {
        assertEquals(listOf("a lista"), r("Lista"))
        assertEquals(listOf("lista completa"), r("gerar lista"))
        assertEquals(listOf("a lista"), r("me manda a lista por favor"))
    }

    @Test fun lendoRotas() {
        assertNull(Rotas.paradas("Lista"))
        assertEquals(listOf(Rotas.Parada(listOf("cariacica", "nova", "venecia"), "es"), Rotas.Parada(listOf("sao", "paulo"), "sp")),
            Rotas.paradas("Cariacica / Nova Venecia/ES para São Paulo/SP"))
    }

    @Test fun rotaForaDaPlanilha() {
        val cid = Rotas.cidades(listOf("Uberlândia (MG)", "Jacareí (SP)", "Goiânia (GO)", "Serra (ES)", "Feira de Santana (BA)", "A", ""), linhas)
        fun f(t: String, max: Int = 5) = Rotas.foraDaPlanilha(t, cid, max)
        assertEquals("goiania → feira de santana", f("carga-de-goiania-go-para-feira-de-santana-ba"))
        assertEquals("goiania → feira de santana", f("tem carga goiania pra feira de santana?"))
        assertEquals("jacarei → uberlandia", f("jacarei uberlandia"))                     // contramão também é rota fora da planilha
        assertEquals("guaruja → serra", f("guaruja serra"))                              // cidade só da planilha (Guarujá) vale sem a Ref_Cidades
        assertEquals("goiania → jacarei", f("goinaia jacarei"))                          // 1 letra trocada em nome longo
        assertNull(f("goiania"))                                                         // uma cidade só
        assertNull(f("goiania mg jacarei"))                                              // estado errado
        assertNull(f("ontem eu fui de goiania pra jacarei e o transito tava ruim"))     // palavras demais
        assertEquals("goiania → jacarei", f("ontem eu fui de goiania pra jacarei e o transito tava ruim", -1))
        assertNull(f("bom dia tudo bem"))
    }

    @Test fun rotaSoNoLink() {
        // FreteBras "Página do frete": a rota vem só no endereço; com Ignorar Links ele sai do texto mas fica guardado para procurar
        val msg = "Olá, vi seu frete na FreteBras, e tenho interesse em negociar.\nPágina do frete: https://www.fretebras.com.br/frete/transportes-poloni/carga-de-igarassu-pe-para-jacarei-sp/veiculo-carreta/especie-outro/carga-bebida/1774161089880"
        val linhas = listOf(Linha(6, "Igarassu/PE para Jacareí/SP", "tem"), Linha(7, "Serra/ES para Cuiabá/MT", "outra"))
        val l = Rotas.limpar(msg, listOf("Olá, vi seu frete na FreteBras, e tenho interesse em negociar.\nPágina do frete:"), true)
        assertTrue(Rotas.palavras(l.texto).isEmpty())
        assertEquals(listOf(6), Rotas.procurar(l.links, linhas, -1).linhas.map { it.linha })
        assertEquals("", Rotas.limpar(msg, emptyList(), false).links)
    }

    @Test fun rotaLidaDeImagem() {
        // cartão de frete lido do print: a sigla do estado vem solta e a ordem das palavras varia; sem as siglas a rota é achada, na ordem certa
        val linhas = listOf(Linha(5, "Itabirito/MG para Jacareí/SP", "tem"), Linha(7, "Serra/ES para Cuiabá/MT", "outra"))
        fun achar(t: String) = Rotas.procurar(Rotas.palavras(t).filter { it !in Rotas.UFS }.joinToString(" "), linhas, -1).linhas.map { it.linha }
        assertEquals(listOf(5), achar("MG ITABIRITO SP JACAREI EMBALAGEM RASTREADO SEGURO RECOLHA Sex 13/11 11:00 CARRETA SIDER 25 TON OFERTA DE FRETE R$ 5.100,00"))
        assertEquals(listOf(5), achar("MG SP ITABIRITO JACAREI EMBALAGEM CARRETA"))
        assertEquals(emptyList<Int>(), achar("SP JACAREI MG ITABIRITO EMBALAGEM CARRETA"))   // ordem invertida = outra rota (Jacareí → Itabirito)
    }

    @Test fun aberturaDaResposta() {
        assertEquals("Frete Goiânia x São Paulo disponível. Abaixo os detalhes.", Rotas.abertura("Frete {origem} x {destino} disponível. Abaixo os detalhes.", "Goiânia/GO para São Paulo/SP"))
        assertEquals("Rota: Viana/ES ➔ Feira de Santana/BA", Rotas.abertura("Rota: {rota}", "Viana/ES ➔ Feira de Santana/BA"))
        assertEquals("", Rotas.abertura("Frete {origem}", "Lista")); assertEquals("", Rotas.abertura("  ", "Goiânia/GO para São Paulo/SP"))
        assertFalse(Rotas.procurar("goiania sao paulo", listOf(Linha(5, "Goiânia/GO para São Paulo/SP", "detalhes")), 5).semCarga)
    }

    @Test fun fretesPorPedido() {
        val linhas = listOf(Linha(12, "Viana/ES para Feira de Santana/BA", "🚛 viana"), Linha(92, "Igarassu/PE para Jacareí/SP", "❌ fechada"), Linha(93, "Igarassu/PE para Jacareí/SP", "❌ fechada 2"),
            Linha(20, "Viana/ES para Jacareí/SP", "🚛 cruzada"), Linha(30, "Serra/ES para Cuiabá/MT", "🚛 serra"), Linha(26, "Lista", "lista"))
        fun l(t: String, max: Int = 3, extras: Int = 8) = Rotas.procurarTodas(t, linhas, extras, max).map { it.linhas.map { x -> x.linha } to it.semCarga }
        // duas rotas no pedido: uma resposta por frete, na ordem; a rota "cruzada" (origem de uma + destino da outra) não entra
        assertEquals(listOf(listOf(12) to false, listOf(92) to true), l("Tem Viana x Feira de Santana e Igarassu x Jacareí?"))
        assertEquals(listOf(listOf(92) to true, listOf(12) to false), l("igarassu jacarei, viana feira de santana"))
        assertEquals(2, l("serra cuiaba, viana feira de santana, igarassu jacarei", max = 2).size)          // teto
        // uma rota só, opção desligada, nenhuma rota, ou sobrando palavras demais: igual ao procurar()
        assertEquals(listOf(listOf(12) to false), l("viana feira de santana"))
        assertEquals(1, l("Tem Viana x Feira de Santana e Igarassu x Jacareí?", max = 1).size)
        assertEquals(listOf(emptyList<Int>() to false), l("bom dia tudo bem"))
        assertEquals(1, l("viana feira de santana e igarassu jacarei mas eu queria saber tambem se voces pagam bem e quando carrega amanha cedo", extras = 5).size)
    }

    @Test fun imagemComCidadesDistantes() {
        val linhas = listOf(Linha(92, "Igarassu/PE para Jacareí/SP", "x"))
        val longe = "igarassu " + (1..40).joinToString(" ") { "palavra$it" } + " jacarei"
        assertEquals(listOf(92), Rotas.procurar(longe, linhas, -1).linhas.map { it.linha })                 // sem a regra, casava
        assertEquals(emptyList<Int>(), Rotas.procurar(longe, linhas, -1, entre = 8).linhas.map { it.linha })   // print longo: não é pedido
        assertEquals(listOf(92), Rotas.procurar("pe igarassu jacarei bebida rastreado seguro recolha carreta 27 ton oferta de frete", linhas, -1, entre = 8).linhas.map { it.linha })
    }
}
