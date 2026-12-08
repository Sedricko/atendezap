package app.zapresponder

import android.webkit.JavascriptInterface

/** O que o WhatsApp Web (assets/ponte.js) avisa ao app. Fase 0: estado, sinal e contagem — nada de conteúdo. */
class Ponte(private val aoMudarEstado: (String) -> Unit) {
    @JavascriptInterface fun estado(est: String, versao: String) {
        Diag.ultimoSinal = System.currentTimeMillis()
        Diag.versaoWA = versao.take(40)
        if (est != "sem login") Conexao.qr = ""
        if (est != Diag.estadoWA) { Diag.evento("whatsapp", "${Diag.estadoWA} → $est"); if (est == "sem login") ZapService.atual?.let { Diag.dadosWebView(it, "ao perder o login") }; Diag.estadoWA = est; aoMudarEstado(est) }
    }
    /** Mudança na conexão do WhatsApp Web com o servidor (modo/estado do "stream"): vai para o Diagnóstico. */
    @JavascriptInterface fun rede(info: String) {
        Diag.evento("rede do WhatsApp", info.take(120))
        if (info.startsWith("modo: ")) Diag.redeModo = info.removePrefix("modo: ") else if (info.startsWith("estado: ")) Diag.redeEstado = info.removePrefix("estado: ")
    }
    /** Evento da página (ex.: resumo das mensagens perdidas) para o Diagnóstico. */
    /** A página viu conversas andarem sem o aviso de mensagem nova chegar: recarrega (o serviço decide se já pode). */
    @JavascriptInterface fun parado(sonda: String) { ZapService.atual?.surdo("conversas com mensagem nova sem o aviso chegar ao app", sonda) }
    @JavascriptInterface fun evento(onde: String, msg: String) { Diag.evento(onde.take(40), msg.take(200)) }
    /**
     * "Responder Mensagens Perdidas": a partir de quando procurar ao reconectar (0 = desligado). O mais recente entre o limite da opção
     * e a última mensagem que o app ouviu antes de recarregar: o que veio antes já foi visto (e decidido) — não responde de novo.
     */
    @JavascriptInterface fun recuperarDesde(): Long {
        val min = Armazem.config().recuperar
        return if (min <= 0) 0 else maxOf(System.currentTimeMillis() - min * 60_000L, Diag.ouvidoAte)
    }
    /** Para a mensagem que chega atrasada com a página já aberta: só o tempo da opção (0 = desligado). Repetição e "já respondi depois" o app confere. */
    @JavascriptInterface fun perdidasDesde(): Long = Armazem.config().recuperar.let { if (it <= 0) 0 else System.currentTimeMillis() - it * 60_000L }
    @JavascriptInterface fun qr(texto: String) { Conexao.qr = texto }
    @JavascriptInterface fun codigo(c: String) { Conexao.codigo = c; Conexao.codigoEm = System.currentTimeMillis(); Conexao.pedindo = false }
    @JavascriptInterface fun codigoErro(m: String) { Conexao.codigoErro = m; Conexao.pedindo = false }
    @JavascriptInterface fun mensagem(json: String) {
        val j = org.json.JSONObject(json)
        if (Motor.deVoce(j.optString("tipo", "chat"))) Reserva.chegouPeloWeb(j.optString("nome"))   // aviso do sistema não prova que está ouvindo
        if (j.optBoolean("grupo")) Reserva.grupoVisto(j.optString("tituloGrupo"))
        val m = Recebida(j.getString("chat"), j.optString("nome"), j.optBoolean("grupo"), j.optString("texto"), "web", j.optString("tipo", "chat"), j.optBoolean("recuperada"), j.optString("fone"), t = j.optLong("t") * 1000)
        if (j.optString("midia").isNotEmpty()) Atendente.recebidaMidia(m, j.optString("mime"), j.getString("midia")) else Atendente.recebida(m)
    }
    /** A página só baixa o arquivo se o app for usar: imagem com "Ler Texto em Imagens", ou áudio/imagem com "Entender Áudios e Imagens" (e chave). */
    @JavascriptInterface fun querMidia(tipo: String): Boolean = Armazem.config().let { (tipo == "image" && it.lerImagem) || (it.iaMidia && it.iaChave.isNotBlank()) }
    /** O Web entregou uma mensagem antiga (atrasada): está vivo, só devagar; o "surdo" não recarrega por isso. */
    @JavascriptInterface fun atrasada() { Diag.escuta.atrasada(System.currentTimeMillis()) }
    /** Linha do tempo da entrega por minuto (mensagens/status/recibos, quantos vieram da fila "offline" do servidor, atraso máximo) e avisos da fila. */
    @JavascriptInterface fun entrega(json: String) { Diag.entrega(json) }   // sem retornar Result: com Result o Kotlin muda o nome do método e a página não o acha (0.7.22 a 0.7.26)
    /** Teste de atraso: true = a página NÃO manda "indisponível" (aparece online). */
    @JavascriptInterface fun presencaDisponivel(): Boolean = Armazem.config().presencaDisponivel
    /** Teste: a página pede lotes maiores ao esvaziar a fila offline do WhatsApp Web. */
    @JavascriptInterface fun loteFila(): Boolean = Armazem.config().loteFila
    @JavascriptInterface fun sondaLigada(): Boolean = Armazem.config().sondaServidor
    /** 0.7.35: leitura anterior do inventário do WhatsApp Web (chaves e funções), para a página comparar. Fica em arquivo: sobrevive às recargas e ao reinício do app. */
    @JavascriptInterface fun inventarioAnterior(): String = Diag.inventarioLer()
    @JavascriptInterface fun inventario(atual: String, texto: String) { Diag.inventarioGravar(atual, texto) }
    /** Resumo da sonda do servidor (a cada 30 s e ao fechar a página). Página nova (outra hora de abertura): o resumo da anterior fica guardado. */
    @JavascriptInterface fun sondaServidor(desde: String, resumo: String) = synchronized(Diag) {
        if (desde != Diag.sondaDesde) { if (Diag.sondaDesde.isNotEmpty() && Diag.sonda.isNotEmpty()) Diag.aberturaGuardar(Diag.sondaDesde, Diag.sonda); Diag.sondaAntes = Diag.sonda.take(15000); Diag.sondaDesde = desde }
        Diag.sonda = resumo.take(60000)
    }
    @JavascriptInterface fun minha(chat: String, nome: String, grupo: Boolean, tipo: String, codigo: String) { Atendente.minha(chat, nome, grupo, tipo, codigo) }
    /** O JavaScript busca o arquivo do anexo (só da pasta de anexos do app), em base64. */
    @JavascriptInterface fun arquivo(nome: String): String = Armazem.arquivoAnexo(nome)?.readBytes()?.let { android.util.Base64.encodeToString(it, android.util.Base64.NO_WRAP) } ?: ""
    @JavascriptInterface fun enviado(chat: String, ok: Boolean, erro: String) { if (!ok) Diag.erro("envio", erro.take(200)) }
    private val vistos = HashMap<String, Long>()
    /** Erro da página: ignora "Script error." (sem informação) e o mesmo erro repetido em 10 min. Erro do próprio WhatsApp Web vira aviso, não conta como erro do app. */
    @JavascriptInterface fun erro(onde: String, msg: String) {
        if (msg.startsWith("Script error")) return
        val agora = System.currentTimeMillis()
        synchronized(vistos) { if (agora - (vistos[msg] ?: 0) < 600_000) return; vistos[msg] = agora }
        if (onde == "whatsapp-web") Diag.evento("aviso do WhatsApp Web", msg) else Diag.erro(onde.take(40), msg)
    }
}

/** O que a tela Conectar mostra: o QR atual e o código de 8 letras (vindos do WhatsApp Web escondido). */
object Conexao {
    @Volatile var qr = ""
    @Volatile var codigo = ""
    @Volatile var codigoEm = 0L
    /** Tem QR na tela, ou um código de 8 letras pedido ou gerado há menos de 3 min: a página está esperando a pessoa, não está presa. */
    fun esperandoPessoa(agora: Long) = qr.isNotBlank() || pedindo || (codigo.isNotBlank() && agora - codigoEm < 180_000)
    @Volatile var pedindo = false
    @Volatile var codigoErro = ""
    @Volatile var pedidoEm = 0L
}
