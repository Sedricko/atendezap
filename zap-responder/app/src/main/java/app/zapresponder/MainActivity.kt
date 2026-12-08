package app.zapresponder

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.location.LocationManager
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Build
import android.net.Uri
import android.os.Bundle
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.provider.OpenableColumns
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Chat
import androidx.compose.material.icons.automirrored.rounded.Label
import androidx.compose.material.icons.automirrored.rounded.ManageSearch
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlin.concurrent.thread

class MainActivity : ComponentActivity() {
    private val tique = mutableIntStateOf(0)
    private var tema by mutableStateOf("auto")
    private val p get() = Armazem.p()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        if (ZapService.ligado(this)) { ZapService.iniciar(this); Vigia.agendar(this) }
        tema = p.getString("tema", "auto")!!
        setContent { TemaZap(tema) { App() } }
    }

    override fun onResume() { super.onResume(); Planilha.talvez(this) }

    private fun toast(t: String) = Toast.makeText(this, t, Toast.LENGTH_SHORT).show()
    private fun atualizar() { tique.intValue++ }
    private fun conectar() = startActivity(Intent(this, ConectarActivity::class.java))

    // ================= Estrutura =================
    @Composable fun App() {
        var aba by rememberSaveable { mutableIntStateOf(0) }
        var tela by rememberSaveable { mutableStateOf("") }
        LaunchedEffect(Unit) { while (true) { delay(1500); tique.intValue++ } }
        BackHandler(tela.isNotEmpty()) { tela = "" }
        val abrir: (String) -> Unit = { tela = it }
        Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
            when {
                tela.startsWith("editor:") -> Editor(tela.removePrefix("editor:").toLong()) { tela = "" }
                tela == "diag" -> Diagnostico { tela = "" }
                tela == "24h" -> Funcionar { tela = "" }
                tela == "atual" -> Atualizacoes { tela = "" }
                tela == "tplan" -> TelaTestarPlanilha { tela = "" }
                tela.startsWith("aj:") -> AjusteTela(tela.removePrefix("aj:")) { tela = "" }
                else -> Scaffold(
                    containerColor = MaterialTheme.colorScheme.background,
                    topBar = { Topo(listOf("Zap Responder", "Regras", "Conversas", "Ajustes")[aba]) },
                    floatingActionButton = {
                        if (aba == 1 && Armazem.config().fonte == "app") FloatingActionButton({ val r = Regra(System.currentTimeMillis()); Armazem.salvarRegra(r); abrir("editor:${r.id}") },
                            containerColor = Amarelo, contentColor = Marinho, shape = RoundedCornerShape(16.dp)) { Icon(Icons.Rounded.Add, "Nova regra") }
                    },
                    bottomBar = {
                        NavigationBar(containerColor = MaterialTheme.colorScheme.surfaceContainer) {
                            listOf(Icons.Rounded.Home to "Início", Icons.Rounded.Forum to "Regras", Icons.AutoMirrored.Rounded.Chat to "Conversas", Icons.Rounded.Settings to "Ajustes")
                                .forEachIndexed { i, (ic, t) ->
                                    NavigationBarItem(aba == i, { aba = i }, { Icon(ic, t) }, label = { Text(t, fontSize = 11.sp) },
                                        colors = NavigationBarItemDefaults.colors(indicatorColor = MaterialTheme.colorScheme.primaryContainer,
                                            selectedIconColor = MaterialTheme.colorScheme.onPrimaryContainer, selectedTextColor = MaterialTheme.colorScheme.onSurface))
                                }
                        }
                    }
                ) { pad ->
                    Column(Modifier.padding(pad).padding(horizontal = 10.dp).verticalScroll(rememberScrollState())) {
                        when (aba) { 0 -> Inicio(abrir); 1 -> Regras(abrir); 2 -> Conversas(); else -> Ajustes(abrir) }
                        Spacer(Modifier.height(90.dp))
                    }
                }
            }
        }
    }

    // ================= Início =================
    @Composable fun Inicio(abrir: (String) -> Unit) {
        tique.intValue
        val ligado = p.getBoolean("respostas", false)
        Surface(shape = RoundedCornerShape(16.dp), color = corTopo(), modifier = Modifier.fillMaxWidth().padding(top = 10.dp, bottom = 6.dp)) {
            Row(Modifier.padding(18.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Resposta Automática", color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.Medium)
                    Text(if (ligado) "ATIVADA" else "DESLIGADA", color = if (ligado) Amarelo else Color(0xFF9FB0C8), fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                }
                Switch(ligado, { on ->
                    p.edit().putBoolean("respostas", on).apply()
                    if (on && !ZapService.ligado(this@MainActivity)) { p.edit().putBoolean("ligado", true).apply(); ZapService.iniciar(this@MainActivity); Vigia.agendar(this@MainActivity) }
                    if (on && Armazem.regras.none { it.ligada }) toast("Ligado. Agora crie uma regra na aba Regras.")
                    atualizar()
                }, colors = SwitchDefaults.colors(checkedTrackColor = Amarelo, checkedThumbColor = Marinho))
            }
        }
        Grupo {
            val (txt, cor) = estadoWhatsApp()
            Linha(if (cor == corOk()) Icons.Rounded.Wifi else Icons.Rounded.WifiOff, "WhatsApp", txt, cor = cor, valorCor = cor) { conectar() }
        }
        if (Atendente.pendentes.isNotEmpty()) {
            Secao("Aguardando você")
            Grupo {
                Atendente.pendentes.toList().forEach { (id, e) ->
                    Linha(Icons.Rounded.MarkChatUnread, "Responder ${e.m.nome}?", "\"${e.m.texto.take(40)}\" → ${e.textos.firstOrNull().orEmpty().take(60)}" +
                        (if (e.textos.size > 1) " (+${e.textos.size - 1})" else "") + (if (e.anexos.isNotEmpty()) " + 📎 ${e.anexos.size}" else ""))
                    Row(Modifier.padding(start = 54.dp, bottom = 8.dp)) {
                        Button({ Atendente.confirmar(id, true); atualizar() }) { Text("Enviar") }; Spacer(Modifier.width(8.dp))
                        OutlinedButton({ Atendente.confirmar(id, false); atualizar() }) { Text("Ignorar") }
                    }
                }
            }
        }
        if (!Permissoes.essenciaisOk(this)) Grupo { Linha(Icons.Rounded.Warning, "Funcionar 24h", "Falta liberar permissões — toque para ver", cor = Vermelho, valorCor = Vermelho) { abrir("24h") } }
    }

    @Composable fun estadoWhatsApp(): Pair<String, Color> {
        val reserva = Reserva.permitido(this) && Armazem.config().reserva
        return when {
            !ZapService.ligado(this) -> (if (reserva) "Desligado · só a reserva pela notificação" else "Desligado · toque para conectar") to Vermelho
            Reserva.webOk() -> "Conectado · sinal há ${(System.currentTimeMillis() - Diag.ultimoSinal) / 1000} s" to corOk()
            Diag.estadoWA == "sem login" -> "Desconectado · toque para conectar" to Vermelho
            else -> "${Diag.estadoWA.replaceFirstChar { it.uppercase() }}…" + (if (reserva) " · reserva ativa" else "") to Color(0xFFB26A00)
        }
    }

    // ================= Regras =================
    private val QUANDO = listOf(Op("sempre", "Sempre", "A qualquer hora."), Op("dentro", "No horário de funcionamento", "Só dentro do horário."),
        Op("fora", "Fora do horário", "Só fora do horário (noite, fim de semana)."))

    private val ONDE = listOf(
        Op("igual", "Mensagem igual", "A mensagem é só a palavra-chave."),
        Op("comeca", "Começa com", "A mensagem começa com a palavra-chave."),
        Op("termina", "Termina com", "A mensagem termina com a palavra-chave."),
        Op("curta", "Mensagem curta", "Em qualquer parte, se a mensagem for curta."),
        Op("qualquer", "Em qualquer parte", "Até no meio de texto longo."))

    private val VARIACOES = listOf(
        Op("exata", "Só a palavra exata", "Aceita apenas a palavra como foi escrita."),
        Op("plural", "Plural e feminino", "Aceita plural, feminino, diminutivo e letras repetidas."),
        Op("digitacao", "Plural, feminino e erro de digitação", "Também aceita 1 letra errada em palavras longas."))

    private fun ondeTxt(r: Regra) = ONDE.first { it.id == r.onde }.titulo + if (r.onde == "curta") " (até ${r.maxPalavras} palavras)" else ""

    private fun resumo(r: Regra) = ondeTxt(r) + ": " + r.palavras.joinToString(if (r.todas) " + " else ", ").ifBlank { "(sem palavras)" } +
        when (r.quando) { "fora" -> " · fora do horário"; "dentro" -> " · no horário"; else -> "" }

    @Composable fun Regras(abrir: (String) -> Unit) {
        tique.intValue
        if (Armazem.config().fonte == "planilha") return RegrasPlanilha(abrir)
        if (Armazem.regras.isEmpty()) {
            Text("Nenhuma regra ainda. Toque em ＋ para criar.", color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(20.dp))
            return
        }
        Spacer(Modifier.height(10.dp))
        Grupo {
            Armazem.regras.forEachIndexed { i, r ->
                if (i > 0) Divisor()
                Row(Modifier.fillMaxWidth().clickable { abrir("editor:${r.id}") }.padding(start = 14.dp, end = 8.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.Key, null, tint = if (r.ligada) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.width(16.dp))
                    Column(Modifier.weight(1f)) {
                        Text("${i + 1}. ${r.nome}", fontSize = 15.sp, fontWeight = FontWeight.Medium, color = MaterialTheme.colorScheme.onSurface)
                        Text(resumo(r), fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Switch(r.ligada, { Armazem.salvarRegra(r.copy(ligada = it)); atualizar() }, colors = SwitchDefaults.colors(checkedTrackColor = corOk(), checkedThumbColor = Color.White))
                }
            }
        }
        Text("Toque para editar. Se duas regras combinarem, responde a de cima.", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.fillMaxWidth().padding(8.dp), textAlign = TextAlign.Center)
    }

    @Composable fun Editor(id: Long, voltar: () -> Unit) {
        var r by remember(id) { mutableStateOf(Armazem.regras.firstOrNull { it.id == id } ?: Regra(id)) }
        var dlg by remember { mutableStateOf("") }
        fun salvar(n: Regra) { r = n; Armazem.salvarRegra(n) }
        val fechar = { dlg = "" }
        when (dlg) {   // cada opção abre na sua própria tela
            "nome" -> return TelaTexto("Nome", "Só para você reconhecer a regra.", r.nome, fechar) { salvar(r.copy(nome = it.trim().ifBlank { "Regra" })) }
            "palavras" -> return TelaEtiquetas("Palavras ou Frases-chave", (if (r.todas) "A mensagem precisa ter todas." else "Basta uma delas.") + " Maiúsculas e acentos não importam.", r.palavras,
                { salvar(r.copy(palavras = it)) }, fechar)
            "onde" -> return TelaEscolha("Onde Procurar", "Onde a palavra-chave precisa estar na mensagem.", ONDE, r.onde, fechar, extra = { id ->
                if (id == "curta") {
                    var n by remember { mutableStateOf("${r.maxPalavras}") }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Até ", fontSize = 14.sp, color = MaterialTheme.colorScheme.onSurface)
                        OutlinedTextField(n, { t -> n = t.filter(Char::isDigit).take(2); n.toIntOrNull()?.let { salvar(r.copy(maxPalavras = it.coerceIn(1, 50))) } },
                            Modifier.width(76.dp), singleLine = true)
                        Text(" palavras", fontSize = 14.sp, color = MaterialTheme.colorScheme.onSurface)
                    }
                } }) { salvar(r.copy(onde = it)) }
            "variacoes" -> return TelaEscolha("Aceitar Variações", "Quanto a mensagem pode ser diferente da palavra-chave.", VARIACOES, r.variacoes, fechar) { salvar(r.copy(variacoes = it)) }
            "excecoes" -> return TelaEtiquetas("Não Responder Se Tiver", "Se a mensagem tiver uma delas, a regra não responde.", r.excecoes,
                { salvar(r.copy(excecoes = it)) }, fechar)
            "resposta" -> return TelaTexto("Mensagem de Resposta", "O que o robô manda quando a regra combina.", r.resposta, fechar, linhas = 6) { salvar(r.copy(resposta = it)) }
            "quando" -> return TelaEscolha("Quando Responder", "O horário fica em Ajustes → Horário de Funcionamento.", QUANDO, r.quando, fechar) { salvar(r.copy(quando = it)) }
            "anexo" -> return TelaAnexos(r, { salvar(it) }, fechar)
            "testar" -> return TelaTestar(r, fechar)
        }
        TelaInteira(r.nome, voltar) {
            Secao("Regra")
            Grupo {
                Linha(Icons.AutoMirrored.Rounded.Label, "Nome", r.nome) { dlg = "nome" }; Divisor()
                Linha(Icons.Rounded.PowerSettingsNew, "Regra Ligada", if (r.ligada) "Ligada" else "Desligada", chave = r.ligada, onChave = { salvar(r.copy(ligada = it)) })
            }
            Secao("Mensagem Recebida")
            Grupo {
                Linha(Icons.Rounded.Key, "Palavras ou Frases-chave", r.palavras.joinToString(", ").ifBlank { "Toque para escrever" },
                    valorCor = if (r.palavras.isEmpty()) Vermelho else Color.Unspecified) { dlg = "palavras" }; Divisor()
                Linha(Icons.Rounded.Checklist, "Exigir Todas as Palavras", if (r.todas) "A mensagem precisa ter todas" else "Basta uma delas",
                    chave = r.todas, onChave = { salvar(r.copy(todas = it)) }); Divisor()
                Linha(Icons.AutoMirrored.Rounded.ManageSearch, "Onde Procurar", ondeTxt(r)) { dlg = "onde" }; Divisor()
                Linha(Icons.Rounded.Spellcheck, "Aceitar Variações", VARIACOES.first { it.id == r.variacoes }.titulo) { dlg = "variacoes" }; Divisor()
                Linha(Icons.Rounded.Block, "Não Responder Se Tiver", r.excecoes.joinToString(", ").ifBlank { "Nenhuma" }) { dlg = "excecoes" }
            }
            Secao("Resposta")
            Grupo {
                Linha(Icons.Rounded.ChatBubble, "Mensagem de Resposta", r.resposta.ifBlank { "Toque para escrever" },
                    valorCor = if (!r.temResposta()) Vermelho else Color.Unspecified) { dlg = "resposta" }; Divisor()
                Linha(Icons.Rounded.AttachFile, "Anexos", anexosTxt(r.anexos)) { dlg = "anexo" }
            }
            Secao("Tempo")
            Grupo { Linha(Icons.Rounded.CalendarMonth, "Quando Responder", QUANDO.first { it.id == r.quando }.titulo) { dlg = "quando" } }
            Secao("Testar")
            Grupo { Linha(Icons.Rounded.PlayArrow, "Testar Aqui", "Veja se esta regra responde a uma mensagem") { dlg = "testar" } }
            Spacer(Modifier.height(14.dp))
            Grupo { Linha(Icons.Rounded.Delete, "Excluir Regra", cor = Vermelho) { dlg = "excluir" } }
            Spacer(Modifier.height(40.dp))
        }
        if (dlg == "excluir") AlertDialog(fechar, title = { Text("Excluir \"${r.nome}\"?") }, text = { Text("Não dá para desfazer.") },
            confirmButton = { TextButton({ Armazem.apagarRegra(r.id); fechar(); voltar() }) { Text("EXCLUIR", color = Vermelho) } },
            dismissButton = { TextButton(fechar) { Text("CANCELAR") } })
    }

    // ================= Anexo =================
    private val ANEXOS = listOf(Op("midia", "Foto ou Vídeo", "Da galeria do celular."), Op("arquivo", "Arquivo", "PDF, planilha, documento."),
        Op("audio", "Áudio", "Gravado na hora ou escolhido."), Op("local", "Localização", "A pessoa abre no mapa."),
        Op("contato", "Contato", "Cartão de contato; a pessoa toca e salva."), Op("grupo", "Link de Grupo", "Convite de um grupo do WhatsApp; a pessoa toca e entra."))
    private val CURTO = mapOf("midia" to "foto/vídeo", "arquivo" to "arquivo", "audio" to "áudio", "local" to "localização", "contato" to "contato", "grupo" to "link de grupo")
    private val ESPERAS = listOf(1, 2, 3, 5, 10, 20, 30, 60).map { Op("$it", if (it == 1) "1 segundo" else "$it segundos") }
    private fun esperaTxt(s: Int) = ESPERAS.firstOrNull { it.id == "$s" }?.titulo ?: "$s segundos"
    private fun icone(a: Anexo) = when (a.tipo) { "midia" -> Icons.Rounded.Image; "audio" -> Icons.Rounded.Mic; "local" -> Icons.Rounded.LocationOn; "contato" -> Icons.Rounded.Person; "grupo" -> Icons.Rounded.Groups; else -> Icons.Rounded.Description }
    private fun anexosTxt(l: List<Anexo>) = if (l.isEmpty()) "Nenhum" else "${l.size} ${if (l.size == 1) "item" else "itens"}: " + l.joinToString(", ") { CURTO[it.tipo] ?: it.tipo }
    private val LIMITE = 15L * 1024 * 1024   // WhatsApp aceita mais, mas o arquivo passa inteiro pela ponte do WhatsApp Web

    private fun tamanho(b: Long) = if (b < 1024 * 1024) "${(b + 1023) / 1024} KB" else "%.1f MB".format(b / 1048576.0).replace('.', ',')
    private fun anexoTxt(a: Anexo?) = when {
        a == null -> "Nenhum"
        !a.pronto() -> ANEXOS.first { it.id == a.tipo }.titulo + " · falta escolher"
        a.tipo == "contato" -> "Contato · ${a.nome.ifBlank { "sem nome" }} (+${a.numero})"
        a.tipo == "grupo" -> "Link de Grupo · " + a.nome.removePrefix("https://")
        a.tipo == "local" -> "Localização · " + a.nome.ifBlank { "%.5f, %.5f".format(a.lat, a.lng) }
        else -> ANEXOS.first { it.id == a.tipo }.titulo + " · ${a.nome} (${tamanho(a.tamanho)})"
    }

    /** Copia o arquivo escolhido para dentro do app (continua valendo se o original for apagado). null = não deu (já avisou). */
    private fun copiarAnexo(uri: Uri, tipo: String, regra: Long): Anexo? = runCatching {
        var nome = "anexo"; var tam = -1L
        contentResolver.query(uri, null, null, null, null)?.use { c ->
            if (c.moveToFirst()) {
                c.getColumnIndex(OpenableColumns.DISPLAY_NAME).takeIf { it >= 0 }?.let { nome = c.getString(it) ?: nome }
                c.getColumnIndex(OpenableColumns.SIZE).takeIf { it >= 0 }?.let { tam = c.getLong(it) }
            }
        }
        if (tam > LIMITE) { toast("Arquivo muito grande: o máximo é 15 MB"); return null }
        val ext = nome.substringAfterLast('.', "").filter(Char::isLetterOrDigit).take(6)
        val dest = java.io.File(Armazem.pastaAnexos(), "r$regra-${System.currentTimeMillis()}" + if (ext.isNotEmpty()) ".$ext" else "")
        contentResolver.openInputStream(uri)!!.use { i -> dest.outputStream().use { i.copyTo(it) } }
        if (dest.length() > LIMITE) { dest.delete(); toast("Arquivo muito grande: o máximo é 15 MB"); return null }
        Anexo(tipo, dest.name, nome, contentResolver.getType(uri) ?: "application/octet-stream", dest.length())
    }.getOrElse { Diag.erro("anexo", it.message); toast("Não consegui copiar o arquivo"); null }

    /** Lista de anexos da regra: em ordem, com ↑ ↓ × e "Adicionar Anexo". Cada item tem a sua espera antes de ir. */
    @Composable fun TelaAnexos(r: Regra, salvar: (Regra) -> Unit, voltar: () -> Unit) {
        var editando by remember { mutableStateOf<Int?>(null) }
        fun lista(l: List<Anexo>) = salvar(r.copy(anexos = l))
        editando?.let { i ->
            return TelaAnexo(r.anexos.getOrNull(i), r.id, { n -> lista(if (i < r.anexos.size) r.anexos.mapIndexed { j, a -> if (j == i) n else a } else r.anexos + n) }) {
                lista(r.anexos.filter { it.pronto() }); editando = null }   // o que ficou sem escolher sai da lista
        }
        TelaInteira("Anexos", voltar) {
            Explicacao("Vão nesta ordem, depois da mensagem. Cada item espera o seu tempo antes de ir. Use as setas para mudar a ordem.")
            if (r.anexos.isNotEmpty()) Grupo {
                r.anexos.forEachIndexed { i, a ->
                    if (i > 0) Divisor()
                    Row(Modifier.fillMaxWidth().clickable { editando = i }.padding(start = 12.dp, end = 4.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(24.dp).background(Marinho, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) { Text("${i + 1}", color = Amarelo, fontSize = 12.sp, fontWeight = FontWeight.Bold) }
                        Spacer(Modifier.width(12.dp))
                        Icon(icone(a), null, tint = MaterialTheme.colorScheme.onSurface)
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(ANEXOS.first { it.id == a.tipo }.titulo, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = MaterialTheme.colorScheme.onSurface)
                            Text("Após ${esperaTxt(a.espera)} · " + anexoTxt(a).substringAfter(" · "), fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        IconButton({ lista(r.anexos.toMutableList().apply { add(i - 1, removeAt(i)) }) }, enabled = i > 0) { Icon(Icons.Rounded.ArrowUpward, "Subir") }
                        IconButton({ lista(r.anexos.toMutableList().apply { add(i + 1, removeAt(i)) }) }, enabled = i < r.anexos.lastIndex) { Icon(Icons.Rounded.ArrowDownward, "Descer") }
                        IconButton({ Armazem.apagarArquivo(a.arquivo); lista(r.anexos.filterIndexed { j, _ -> j != i }) }) { Icon(Icons.Rounded.Close, "Tirar") }
                    }
                }
            }
            Grupo { Linha(Icons.Rounded.AddCircle, "Adicionar Anexo", "Até 10 itens") { if (r.anexos.size < 10) editando = r.anexos.size else toast("O máximo é 10 anexos") } }
        }
    }

    /** Um anexo da lista: o tipo e o que mandar. mudar(null) não acontece aqui; para tirar, use o × da lista. */
    @Composable fun TelaAnexo(atual: Anexo?, regra: Long, mudar: (Anexo) -> Unit, voltar: () -> Unit) {
        var esperando by remember { mutableStateOf(false) }
        fun trocar(n: Anexo?) { if (n == null) return; atual?.arquivo?.let { if (it != n.arquivo) Armazem.apagarArquivo(it) }; mudar(n.copy(espera = atual?.espera ?: n.espera)) }
        if (esperando && atual != null) return TelaEscolha("Esperar Antes de Enviar", "Segundos de espera antes de enviar este item.", ESPERAS, "${atual.espera}", { esperando = false }) {
            mudar(atual.copy(espera = it.toInt())) }
        val midia = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { u -> u?.let { copiarAnexo(it, "midia", regra)?.let(::trocar) } }
        val doc = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { u -> u?.let { copiarAnexo(it, "arquivo", regra)?.let(::trocar) } }
        // Áudio do celular: só .ogg/.opus sai bem como mensagem de voz; os outros vão como arquivo de áudio.
        val audio = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { u -> u?.let { copiarAnexo(it, "audio", regra)?.let { a ->
            val ogg = "ogg" in a.mime || "opus" in a.mime
            if (ogg) Armazem.arquivoAnexo(a.arquivo)?.let(::reembalar)
            trocar(a.copy(voz = ogg, mime = if (ogg) "audio/ogg; codecs=opus" else a.mime)) } } }
        TelaEscolha("Anexo", "Escolha o tipo e o que mandar.", ANEXOS, atual?.tipo ?: "", voltar, extra = { id -> Column {
            if (id == "grupo") LinkGrupo(atual?.takeIf { it.tipo == "grupo" } ?: Anexo("grupo"), ::trocar)
            else if (id == "contato") Contato(atual?.takeIf { it.tipo == "contato" } ?: Anexo("contato"), ::trocar)
            else if (id == "local") Local(atual?.takeIf { it.tipo == "local" } ?: Anexo("local"), ::trocar)
            else if (id == "audio") Audio(atual?.takeIf { it.tipo == "audio" && it.arquivo.isNotEmpty() }, regra, ::trocar) { audio.launch(arrayOf("audio/*")) }
            else Column {
                val a = atual?.takeIf { it.tipo == id && it.arquivo.isNotEmpty() }
                Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.background) {
                    Linha(if (id == "midia") Icons.Rounded.PhotoLibrary else Icons.Rounded.Description, if (id == "midia") "Escolher Foto ou Vídeo" else "Escolher Arquivo",
                        a?.let { "${it.nome} (${tamanho(it.tamanho)})" } ?: "Toque para escolher", valorCor = if (a == null) Vermelho else Color.Unspecified) {
                        if (id == "midia") midia.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo)) else doc.launch(arrayOf("*/*"))
                    }
                }
                if (a != null && a.mime.startsWith("image/")) {
                    val foto = remember(a.arquivo) { Armazem.arquivoAnexo(a.arquivo)?.let { f ->
                        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }; BitmapFactory.decodeFile(f.path, o)
                        o.inSampleSize = maxOf(1, maxOf(o.outWidth, o.outHeight) / 800); o.inJustDecodeBounds = false
                        BitmapFactory.decodeFile(f.path, o) } }
                    foto?.let { Image(it.asImageBitmap(), "Prévia", Modifier.padding(top = 8.dp).fillMaxWidth().heightIn(max = 220.dp).clip(RoundedCornerShape(10.dp)), contentScale = ContentScale.Crop) }
                }
            }
            if (atual?.tipo == id) Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.background, modifier = Modifier.padding(top = 8.dp)) {
                Linha(Icons.Rounded.Timer, "Esperar Antes de Enviar", esperaTxt(atual.espera)) { esperando = true }
            }
        } }) { id -> trocar(if (atual?.tipo == id) atual else Anexo(id)) }
    }

    /** Localização: onde o celular está, ou um link do mapa colado; o nome aparece no pin. */
    @Composable fun Local(a: Anexo, trocar: (Anexo?) -> Unit) {
        var link by remember { mutableStateOf("") }
        var nome by remember { mutableStateOf(a.nome) }
        fun usar(c: Pair<Double, Double>?) { if (c == null) toast("Não achei o lugar nesse link") else { trocar(a.copy(lat = c.first, lng = c.second, nome = nome.trim())); link = ""; toast("Localização escolhida") } }
        fun aplicarLink() {
            val t = link.trim(); if (t.isEmpty()) return
            Mapa.coordenadas(t)?.let { usar(it); return }
            if (!t.startsWith("http")) { usar(null); return }
            toast("Abrindo o link…")
            thread { val c = runCatching { Mapa.coordenadas(java.net.URLDecoder.decode(seguirLink(t), "UTF-8")) }.getOrNull(); runOnUiThread { usar(c) } }   // links curtos (maps.app.goo.gl) levam ao endereço completo
        }
        @android.annotation.SuppressLint("MissingPermission")
        fun aqui() {
            val lm = getSystemService(LocationManager::class.java)
            val prov = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER).firstOrNull { lm.isProviderEnabled(it) } ?: return toast("Ligue a localização do celular")
            toast("Procurando onde você está…")
            val pronto = { l: android.location.Location? -> (l ?: lm.getLastKnownLocation(prov))?.let { usar(it.latitude to it.longitude) } ?: toast("Não consegui a localização agora") }
            if (Build.VERSION.SDK_INT >= 30) lm.getCurrentLocation(prov, null, mainExecutor) { pronto(it) } else pronto(null)
        }
        val pedirGps = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { r -> if (r.values.any { it }) aqui() else toast("Sem a permissão de localização, cole um link do mapa") }
        Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.background) {
            Column {
                Linha(Icons.Rounded.MyLocation, "Usar Minha Localização", "Onde o celular está agora") {
                    if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) aqui()
                    else pedirGps.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
                }
                Divisor()
                Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(link, { link = it }, Modifier.weight(1f), label = { Text("Ou cole o link do mapa") }, singleLine = true,
                        keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(imeAction = androidx.compose.ui.text.input.ImeAction.Done),
                        keyboardActions = androidx.compose.foundation.text.KeyboardActions(onDone = { aplicarLink() }))
                    Spacer(Modifier.width(10.dp))
                    FilledIconButton(::aplicarLink) { Icon(Icons.Rounded.Check, "Usar link") }
                }
                Divisor()
                OutlinedTextField(nome, { nome = it; if (a.pronto()) trocar(a.copy(nome = it.trim())) }, Modifier.fillMaxWidth().padding(12.dp),
                    label = { Text("Nome do Local") }, placeholder = { Text("Ex.: Transportes Poloni") }, singleLine = true)
                if (a.pronto()) {
                    Divisor()
                    Linha(Icons.Rounded.Map, "Ver no Mapa", "%.5f, %.5f".format(a.lat, a.lng)) {
                        runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:${a.lat},${a.lng}?q=${a.lat},${a.lng}(${Uri.encode(a.nome)})"))) }.onFailure { toast("Nenhum app de mapa") }
                    }
                } else Text("Escolha onde fica: sua localização ou um link do mapa.", fontSize = 13.sp, color = Vermelho, modifier = Modifier.padding(start = 14.dp, bottom = 12.dp))
            }
        }
    }

    /** Link de Grupo: cola o convite (WhatsApp → grupo → Convidar via link → Copiar link); vale só link chat.whatsapp.com. */
    @Composable fun LinkGrupo(a: Anexo, trocar: (Anexo?) -> Unit) {
        var t by remember { mutableStateOf(a.nome) }
        Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.background) {
            Column {
                OutlinedTextField(t, { v -> t = v; linkGrupo(v)?.let { trocar(a.copy(nome = it)) } }, Modifier.fillMaxWidth().padding(12.dp),
                    label = { Text("Link do grupo") }, placeholder = { Text("https://chat.whatsapp.com/…") }, singleLine = true)
                if (linkGrupo(t) == null) Text("Cole o link de convite do grupo (chat.whatsapp.com/…).", fontSize = 13.sp, color = Vermelho,
                    modifier = Modifier.padding(start = 14.dp, end = 14.dp, bottom = 12.dp))
            }
        }
    }

    /** Contato: escolhido na agenda (o app só lê o contato escolhido, sem acesso à agenda inteira). */
    @Composable fun Contato(a: Anexo, trocar: (Anexo?) -> Unit) {
        val agenda = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
            val u = res.data?.data ?: return@rememberLauncherForActivityResult
            val (nome, num) = runCatching { contentResolver.query(u, arrayOf(Phone.DISPLAY_NAME, Phone.NUMBER), null, null, null)?.use { c ->
                if (c.moveToFirst()) (c.getString(0) ?: "") to (c.getString(1) ?: "") else null } }.getOrNull() ?: return@rememberLauncherForActivityResult toast("Não consegui ler o contato")
            numeroWhats(num)?.let { trocar(a.copy(nome = nome, numero = it)) } ?: toast("Esse número não parece de WhatsApp: $num")
        }
        Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.background) {
            Column {
                Linha(Icons.Rounded.Contacts, "Escolher da Agenda", if (a.pronto()) "Trocar o contato" else "Abre os contatos do celular") {
                    runCatching { agenda.launch(Intent(Intent.ACTION_PICK, Phone.CONTENT_URI)) }.onFailure { toast("Não consegui abrir a agenda") }
                }
                if (a.pronto()) { Divisor(); Linha(Icons.Rounded.Person, a.nome.ifBlank { "Contato" }, "+${a.numero}") }
                else Text("Escolha um contato da agenda.", fontSize = 13.sp, color = Vermelho, modifier = Modifier.padding(start = 14.dp, bottom = 12.dp))
            }
        }
    }

    /** Segue os redirecionamentos de um link curto até o endereço final (até 5 saltos). */
    private fun seguirLink(inicio: String): String {
        var url = inicio
        repeat(5) {
            val c = java.net.URL(url).openConnection() as java.net.HttpURLConnection
            c.instanceFollowRedirects = false; c.connectTimeout = 10_000; c.readTimeout = 10_000
            val prox = c.getHeaderField("Location"); c.disconnect()
            url = prox?.let { java.net.URL(java.net.URL(url), it).toString() } ?: return url
        }
        return url
    }

    /** Deixa o Ogg/Opus no padrão de mensagem de voz do WhatsApp (se não der, fica como está). */
    private fun reembalar(f: java.io.File) = runCatching { OggOpus.reembalar(f.readBytes())?.let { f.writeBytes(it) } ?: Diag.evento("audio", "não reembalei ${f.name}") }
        .onFailure { Diag.erro("audio", it.message) }

    /** Áudio da resposta: gravar na hora (formato de mensagem de voz do WhatsApp), escolher do celular e ouvir antes. */
    @Composable fun Audio(a: Anexo?, regra: Long, trocar: (Anexo?) -> Unit, escolher: () -> Unit) {
        var gravador by remember { mutableStateOf<MediaRecorder?>(null) }
        var arq by remember { mutableStateOf<java.io.File?>(null) }
        var inicio by remember { mutableLongStateOf(0L) }
        var seg by remember { mutableIntStateOf(0) }
        val niveis = remember { mutableStateListOf<Int>() }
        var player by remember { mutableStateOf<MediaPlayer?>(null) }
        fun parar(salvar: Boolean) {
            val g = gravador ?: return; gravador = null
            val ok = runCatching { g.stop() }.isSuccess; g.release()
            val f = arq ?: return
            if (salvar && ok && seg >= 1) reembalar(f)
            if (salvar && ok && seg >= 1) trocar(Anexo("audio", f.name, "Gravação ${seg / 60}:${"%02d".format(seg % 60)}", "audio/ogg; codecs=opus", f.length(), voz = true))
            else { f.delete(); if (salvar) toast("Gravação muito curta") }
        }
        fun gravar() = runCatching {
            val f = java.io.File(Armazem.pastaAnexos(), "r$regra-${System.currentTimeMillis()}.ogg")
            gravador = (if (Build.VERSION.SDK_INT >= 31) MediaRecorder(this@MainActivity) else @Suppress("DEPRECATION") MediaRecorder()).apply {
                setAudioSource(MediaRecorder.AudioSource.MIC); setOutputFormat(MediaRecorder.OutputFormat.OGG); setAudioEncoder(MediaRecorder.AudioEncoder.OPUS)
                setAudioSamplingRate(48000); setAudioEncodingBitRate(32000); setAudioChannels(1)
                setMaxDuration(5 * 60_000); setOutputFile(f.path); prepare(); start()
            }
            arq = f; inicio = System.currentTimeMillis(); seg = 0; niveis.clear()
        }.onFailure { Diag.erro("gravar", it.message); toast("Não consegui gravar") }
        val pedirMic = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> if (ok) gravar() else toast("Sem o microfone não dá para gravar") }
        LaunchedEffect(gravador) {
            while (gravador != null) {
                delay(150); seg = ((System.currentTimeMillis() - inicio) / 1000).toInt()
                niveis.add((gravador?.maxAmplitude ?: 0) / 1200); if (niveis.size > 24) niveis.removeAt(0)
                if (seg >= 300) parar(true)
            }
        }
        DisposableEffect(Unit) { onDispose { parar(false); player?.release() } }   // saiu da tela gravando: descarta
        Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.background) {
            Column {
                Column(Modifier.fillMaxWidth().padding(vertical = 14.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    FilledIconButton({ if (gravador != null) parar(true) else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) gravar() else pedirMic.launch(Manifest.permission.RECORD_AUDIO) },
                        Modifier.size(64.dp), colors = IconButtonDefaults.filledIconButtonColors(containerColor = Vermelho, contentColor = Color.White)) {
                        Icon(if (gravador != null) Icons.Rounded.Stop else Icons.Rounded.Mic, if (gravador != null) "Parar" else "Gravar", Modifier.size(32.dp))
                    }
                    if (gravador != null) {
                        Text("● ${seg / 60}:${"%02d".format(seg % 60)}", color = Vermelho, fontSize = 20.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(top = 6.dp))
                        Row(Modifier.height(28.dp).padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                            niveis.forEach { Box(Modifier.width(3.dp).height((4 + it.coerceAtMost(24)).dp).background(MaterialTheme.colorScheme.onSurface, RoundedCornerShape(2.dp))) }
                        }
                        Text("Gravando… toque para parar", fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    } else Text(if (a == null) "Toque para gravar" else "Toque para gravar de novo", fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 6.dp))
                }
                Divisor()
                Linha(Icons.Rounded.UploadFile, "Ou Escolher Áudio", "Do celular") { if (gravador == null) escolher() }
                if (a != null) {
                    Divisor()
                    Linha(if (player != null) Icons.Rounded.Stop else Icons.Rounded.PlayArrow, if (player != null) "Parar" else "Ouvir", "${a.nome} (${tamanho(a.tamanho)})") {
                        player?.let { it.release(); player = null } ?: Armazem.arquivoAnexo(a.arquivo)?.let { f ->
                            player = MediaPlayer().apply { setDataSource(f.path); setOnCompletionListener { it.release(); player = null }; prepare(); start() } }
                    }
                    Divisor()
                    Linha(Icons.Rounded.RecordVoiceOver, "Como Mensagem de Voz", if (a.voz) "Aparece como áudio gravado" else "Aparece como arquivo de áudio",
                        chave = a.voz, onChave = { trocar(a.copy(voz = it)) })
                }
            }
        }
    }

    /** Testar Aqui: escreve como cliente e vê se esta regra responderia, e por quê. Nada é enviado. */
    @Composable fun TelaTestar(r: Regra, voltar: () -> Unit) = TelaInteira("Testar Aqui", voltar) {
        var msg by remember { mutableStateOf("") }
        var res by remember { mutableStateOf<Pair<Boolean, String>?>(null) }
        val testar = { if (msg.isNotBlank()) res = Motor.testar(r, msg, Armazem.config(), System.currentTimeMillis()) }
        Explicacao("Escreva como se fosse o cliente. Nada é enviado.")
        Grupo {
            Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(msg, { msg = it; res = null }, Modifier.weight(1f), placeholder = { Text("Mensagem do cliente") }, minLines = 1,
                    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(imeAction = androidx.compose.ui.text.input.ImeAction.Done),
                    keyboardActions = androidx.compose.foundation.text.KeyboardActions(onDone = { testar() }))
                Spacer(Modifier.width(10.dp))
                FilledIconButton(testar) { Icon(Icons.Rounded.PlayArrow, "Testar") }
            }
        }
        res?.let { (sim, porque) ->
            Secao("Resultado")
            Grupo {
                Linha(if (sim) Icons.Rounded.CheckCircle else Icons.Rounded.Cancel, if (sim) "Responderia" else "Não Responderia", porque,
                    cor = if (sim) corOk() else Vermelho)
                if (sim && r.resposta.isNotBlank()) { Divisor(); Linha(Icons.Rounded.ChatBubble, "Resposta", r.resposta) }
                if (sim) r.anexos.filter { it.pronto() }.forEachIndexed { i, a -> Divisor(); Linha(icone(a), "Anexo ${i + 1}", anexoTxt(a)) }
            }
        }
    }

    // ================= Conversas (pausadas) =================
    @Composable fun Conversas() {
        tique.intValue
        val agora = System.currentTimeMillis()
        val l = Armazem.pausas(agora)
        if (l.isEmpty()) {
            Text("Nenhuma conversa pausada.\nQuando você responde alguém na mão, a conversa aparece aqui.", color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(16.dp))
            return
        }
        Secao("Pausadas")
        Grupo {
            l.forEachIndexed { i, (chat, pz) ->
                if (i > 0) Divisor()
                Row(Modifier.padding(start = 14.dp, end = 6.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.PauseCircle, null, tint = MaterialTheme.colorScheme.onSurface)
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f)) {
                        Text(pz.nome, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = MaterialTheme.colorScheme.onSurface)
                        Text(pz.motivo.replaceFirstChar { it.uppercase() } + " · " + if (pz.ate == Long.MAX_VALUE) "até liberar" else "faltam ${(pz.ate - agora) / 60_000 + 1} min",
                            fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    if (pz.ate != Long.MAX_VALUE) TextButton({ Armazem.pausar(chat, pz.copy(ate = pz.ate + 30 * 60_000)); atualizar() }) { Text("+30 min") }
                    TextButton({ Armazem.liberar(chat); atualizar() }) { Text("Liberar") }
                }
            }
        }
    }

    // ================= Ajustes =================
    private val TEMAS = listOf(Op("auto", "Automático", "Segue o modo claro/escuro do celular."), Op("claro", "Claro"), Op("escuro", "Escuro"))

    @Composable fun Ajustes(abrir: (String) -> Unit) {
        tique.intValue
        val c = Armazem.config()
        fun salvar(f: android.content.SharedPreferences.Editor.() -> Unit) { p.edit().apply(f).apply(); atualizar() }
        val assumirTxt = when (c.assumirMin) { 0 -> "Não pausar"; -1 -> "Pausar até eu liberar"; -2 -> "Pausar até o fim do dia"; else -> "Pausar por " + if (c.assumirMin >= 60) "${c.assumirMin / 60} h" else (if (c.assumirMin == 1) "1 minuto" else "${c.assumirMin} minutos") }
        val diasTxt = listOf(1 to "Dom", 2 to "Seg", 3 to "Ter", 4 to "Qua", 5 to "Qui", 6 to "Sex", 7 to "Sáb").filter { it.first in c.dias }.joinToString(", ") { it.second }
        Secao("Atendimento")
        Grupo {
            Linha(Icons.Rounded.TableChart, "Fonte das Respostas", if (c.fonte == "planilha") "Planilha · ${Planilha.linhas.size} linhas" else "Regras do App") { abrir("aj:fonte") }; Divisor()
            Linha(Icons.Rounded.SmartToy, "Modo de Resposta", if (c.confirmar) "Confirmar antes de enviar" else "Automático") { abrir("aj:modo") }; Divisor()
            Linha(Icons.Rounded.FrontHand, "Quando Eu Assumir a Conversa", assumirTxt) { abrir("aj:assumir") }; Divisor()
            Linha(Icons.Rounded.Schedule, "Horário de Funcionamento", "${diasTxt.ifBlank { "Nenhum dia" }} · ${hm(c.inicio)} às ${hm(c.fim)}") { abrir("aj:horario") }; Divisor()
            Linha(Icons.Rounded.Speed, "Limite por Conversa", "Até ${c.teto} respostas por dia") { abrir("aj:teto") }; Divisor()
            Linha(Icons.Rounded.Shield, "Proteção Contra Robôs", if (c.robo > 0) "${c.robo} respostas por minuto" else "Desligada") { abrir("aj:robo") }; Divisor()
            Linha(Icons.Rounded.Schedule, "Ritmo da Resposta", when (c.ritmoHumano) { 1 -> "2 a 6 s, com digitando…"; 2 -> "4 a 12 s, com digitando…"; else -> "Imediato (como sempre foi)" }) { abrir("aj:ritmo") }; Divisor()
            Linha(Icons.Rounded.DocumentScanner, "Ler Texto em Imagens", if (c.lerImagem) "Lê a rota em prints, no próprio celular" else "Desligado",
                chave = c.lerImagem, onChave = { salvar { putBoolean("lerImagem", it) } }); Divisor()
            Linha(Icons.Rounded.GraphicEq, "Entender Áudios e Imagens", if (!c.iaMidia) "Desligado" else if (c.iaChave.isBlank()) "Falta a chave da IA" else "Ligado",
                valorCor = if (c.iaMidia && c.iaChave.isBlank()) Vermelho else Color.Unspecified) { abrir("aj:ia") }; Divisor()
            Linha(Icons.Rounded.PersonOff, "Contatos Ignorados", if (c.ignorados.isEmpty()) "Nenhum" else "${c.ignorados.size} ${if (c.ignorados.size == 1) "contato" else "contatos"}") { abrir("aj:ignorados") }
        }
        Secao("Conexão")
        Grupo {
            val (txt, cor) = estadoWhatsApp()
            Linha(Icons.Rounded.Link, "WhatsApp", txt, cor = cor) { conectar() }; Divisor()
            Linha(Icons.Rounded.History, "Responder Mensagens Perdidas", RECUPERAR.first { it.id == "${c.recuperar}" }.titulo) { abrir("aj:recuperar") }; Divisor()
            Linha(Icons.Rounded.CloudSync, "Manter WhatsApp Web Ligado 24h", if (ZapService.ligado(this@MainActivity)) "Ligado" else "Desligado", chave = ZapService.ligado(this@MainActivity), onChave = { on ->
                p.edit().putBoolean("ligado", on).apply()
                if (on) { ZapService.iniciar(this@MainActivity); Vigia.agendar(this@MainActivity) } else ZapService.parar(this@MainActivity)
                atualizar() }); Divisor()
            val itens = Permissoes.lista(this@MainActivity)
            Linha(Icons.Rounded.BatteryChargingFull, "Funcionar 24h", "${itens.count { it.ok }} de ${itens.size} ativos",
                cor = if (Permissoes.essenciaisOk(this@MainActivity)) corOk() else Vermelho) { abrir("24h") }; Divisor()
            val pode = Reserva.permitido(this@MainActivity)
            Linha(Icons.Rounded.PhoneAndroid, "WhatsApp do Robô Neste Celular", PACOTE.first { it.id == Reserva.escolha(this@MainActivity) }.titulo +
                if (Reserva.escolha(this@MainActivity) == "auto") " · " + Reserva.pacoteDoRobo(this@MainActivity).let { p -> PACOTE.firstOrNull { it.id == p }?.titulo ?: "ainda não identificado" } else "") { abrir("aj:pacote") }; Divisor()
            Linha(Icons.Rounded.MarkChatRead, "Receber Pela Notificação Também", if (c.notifTambem) "Se o Web atrasar, responde pela notificação (só texto)" else "Só pelo WhatsApp Web",
                chave = c.notifTambem, onChave = { salvar { putBoolean("notifTambem", it) } }); Divisor()
            Linha(Icons.Rounded.NotificationsActive, "Resposta Reserva", if (!pode) "Falta liberar o acesso às notificações" else "Pela notificação se o Web cair (só texto)",
                chave = c.reserva && pode, onChave = { on ->
                    if (on && !pode) { toast("Libere o Zap Responder na lista"); startActivity(Intent(android.provider.Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
                    salvar { putBoolean("reserva", on) } })
        }
        Secao("App")
        Grupo {
            val erros = Diag.registros().count { it.tipo == "erro" }
            Linha(Icons.Rounded.MonitorHeart, "Diagnóstico", if (erros == 0) "Sem erros nas últimas 24 h" else "$erros erros nas últimas 24 h",
                valorCor = if (erros > 0) Vermelho else Color.Unspecified) { abrir("diag") }; Divisor()
            Linha(Icons.Rounded.SettingsBackupRestore, "Backup das Configurações", "Exportar ou importar para outro celular") { abrir("aj:backup") }; Divisor()
            Linha(Icons.Rounded.SystemUpdate, "Atualizações", "Versão ${BuildConfig.VERSION_NAME}" + (Atualizacao.nova?.let { " · nova: ${it.nome}" } ?: "")) { abrir("atual") }; Divisor()
            Linha(Icons.Rounded.DarkMode, "Tema", TEMAS.first { it.id == tema }.titulo) { abrir("aj:tema") }
        }
    }

    private val FONTES = listOf(Op("app", "Regras do App", "As regras que você cria no celular."),
        Op("planilha", "Planilha", "As linhas da planilha: coluna A = rota ou palavra-chave, coluna B = resposta."))
    private val EXTRAS = listOf(Op("0", "Só a rota", "A mensagem tem que ser só a rota."), Op("3", "Até 3 palavras"), Op("5", "Até 5 palavras", "Recomendado."),
        Op("8", "Até 8 palavras"), Op("10", "Até 10 palavras"), Op("15", "Até 15 palavras"), Op("20", "Até 20 palavras"),
        Op("-1", "Qualquer tamanho", "Pode responder no meio de conversa."))

    private fun estadoPlanilha() = when {
        Planilha.situacao.isNotEmpty() -> "Erro: ${Planilha.situacao}"
        Planilha.ultima == 0L -> "Ainda não sincronizou"
        else -> "${Planilha.linhas.size} linhas · ${Planilha.cidades.nomes.size} cidades · ${Diag.quando(Planilha.ultima)}"
    }

    private fun sincronizar(fim: () -> Unit) = Planilha.sincronizar(this) { ok -> fim(); toast(if (ok) "Planilha sincronizada" else "Não sincronizou: ${Planilha.situacao}"); atualizar() }

    private val FORA = listOf(Op("nao", "Não responder", "Rota que não está na planilha fica sem resposta."),
        Op("sim", "Responder", "Manda a sua mensagem quando pedem uma rota que não está na planilha."))

    /** Ligar o app ao script da planilha: link, código, sincronizar e o limite de palavras. */
    @Composable fun PlanilhaConexao(c: Config, abrir: (String) -> Unit) {
        var url by remember { mutableStateOf(p.getString("planUrl", "")!!) }
        var cod by remember { mutableStateOf(p.getString("planCodigo", "")!!) }
        var indo by remember { mutableStateOf(false) }
        Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.background) {
            Column {
                OutlinedTextField(url, { url = it }, Modifier.fillMaxWidth().padding(12.dp, 12.dp, 12.dp, 4.dp), label = { Text("Link do script (termina em /exec)") }, singleLine = true)
                OutlinedTextField(cod, { cod = it }, Modifier.fillMaxWidth().padding(12.dp, 4.dp, 12.dp, 12.dp), label = { Text("Código") }, singleLine = true,
                    visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation())
                Divisor()
                Linha(Icons.Rounded.Sync, if (indo) "Conectando…" else "Conectar e Sincronizar", estadoPlanilha(), valorCor = if (Planilha.situacao.isNotEmpty()) Vermelho else Color.Unspecified) {
                    if (indo) return@Linha
                    if (!Planilha.urlValida(url) || cod.isBlank()) { toast("Cole o link do script (script.google.com…/exec) e o código"); return@Linha }
                    p.edit().putString("planUrl", url.trim()).putString("planCodigo", cod.trim()).apply()
                    indo = true; sincronizar { indo = false }
                }
                Divisor()
                Linha(Icons.Rounded.Straighten, "Palavras Além da Rota", EXTRAS.first { it.id == "${c.extras}" }.titulo) { abrir("extras") }; Divisor()
                Linha(Icons.Rounded.FormatStrikethrough, "Textos a Ignorar", if (c.ignorar.isEmpty()) "Nenhum" else "${c.ignorar.size} ${if (c.ignorar.size == 1) "texto" else "textos"}") { abrir("ignorar") }; Divisor()
                Linha(Icons.Rounded.AllInclusive, "Sem Limite com Texto Pronto", if (c.textoSemLimite) "Mensagem com um dos textos completo não tem limite" else "Desligado",
                    chave = c.textoSemLimite, onChave = { p.edit().putBoolean("textoSemLimite", it).apply(); atualizar() }); Divisor()
                Linha(Icons.Rounded.LinkOff, "Ignorar Links", if (c.semLinks) "Links não contam como palavras" else "Links contam como palavras",
                    chave = c.semLinks, onChave = { p.edit().putBoolean("semLinks", it).apply(); atualizar() }); Divisor()
                Linha(Icons.Rounded.Schedule, "Respeitar Horário", if (c.horarioPlanilha) "Só responde no Horário de Funcionamento" else "Responde a qualquer hora",
                    chave = c.horarioPlanilha, onChave = { p.edit().putBoolean("horarioPlanilha", it).apply(); atualizar() }); Divisor()
                Linha(Icons.Rounded.DynamicFeed, "Fretes por Pedido", VARIOS.first { it.id == "${c.varios}" }.titulo) { abrir("varios") }; Divisor()
                Linha(Icons.Rounded.Title, "Abertura com Carga", c.aberturaTem.ifBlank { "Desligada" }) { abrir("aberturaTem") }; Divisor()
                Linha(Icons.Rounded.Title, "Abertura sem Carga", c.aberturaSem.ifBlank { "Desligada" }) { abrir("aberturaSem") }; Divisor()
                Linha(Icons.Rounded.SearchOff, "Quando Não Encontrar", if (c.fora) "Responder" else "Não responder") { abrir("fora") }
            }
        }
    }

    /** Aba Regras no modo Planilha: estado da sincronização, Testar Aqui e as linhas (só leitura). */
    @Composable fun RegrasPlanilha(abrir: (String) -> Unit) {
        var indo by remember { mutableStateOf(false) }
        Secao("Planilha")
        Grupo {
            Linha(Icons.Rounded.TableChart, "Sincronização", estadoPlanilha(), valorCor = if (Planilha.situacao.isNotEmpty()) Vermelho else Color.Unspecified); Divisor()
            Linha(Icons.Rounded.Sync, if (indo) "Sincronizando…" else "Sincronizar Agora", "Sozinho a cada 5 minutos") { if (!indo) { indo = true; sincronizar { indo = false } } }; Divisor()
            Linha(Icons.Rounded.PlayArrow, "Testar Aqui", "Veja o que a planilha responderia") { abrir("tplan") }
        }
        Secao("📄 ${Planilha.linhas.size} linhas")
        if (Planilha.linhas.isNotEmpty()) Grupo {
            Planilha.linhas.take(300).forEachIndexed { i, l ->
                if (i > 0) Divisor()
                Linha(if (Rotas.paradas(l.chave) != null) Icons.Rounded.LocalShipping else Icons.Rounded.Key, l.chave, l.resposta.lineSequence().firstOrNull { it.isNotBlank() }.orEmpty())
            }
        }
        Text("Para mudar, edite na planilha. As regras do app ficam guardadas: volte em Ajustes → Fonte das Respostas.", fontSize = 12.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.fillMaxWidth().padding(8.dp), textAlign = TextAlign.Center)
    }

    /** Testar Aqui da planilha: o que responderia e por quê. Nada é enviado; não conta pausas nem limites. */
    @Composable fun TelaTestarPlanilha(voltar: () -> Unit) = TelaInteira("Testar Aqui", voltar) {
        var msg by remember { mutableStateOf("") }
        var res by remember { mutableStateOf<Achado?>(null) }
        val limpa = { Armazem.config().let { c -> Rotas.limpar(msg, c.ignorar, c.semLinks) } }
        val limite = { limpa().limite(Armazem.config().extras, Armazem.config().textoSemLimite) }
        val testar = { if (msg.isNotBlank()) res = Rotas.procurar(limpa().texto, Planilha.linhas, limite()) }
        Explicacao("Escreva como se fosse o motorista. Nada é enviado.")
        Grupo {
            Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(msg, { msg = it; res = null }, Modifier.weight(1f), placeholder = { Text("Ex.: uberlandia jacarei") },
                    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(imeAction = androidx.compose.ui.text.input.ImeAction.Done),
                    keyboardActions = androidx.compose.foundation.text.KeyboardActions(onDone = { testar() }))
                Spacer(Modifier.width(10.dp))
                FilledIconButton(testar) { Icon(Icons.Rounded.PlayArrow, "Testar") }
            }
        }
        res?.let { a ->
            val c = Armazem.config()
            val rota = if (a.linhas.isEmpty() && a.motivo.startsWith("Nenhuma")) Rotas.foraDaPlanilha(limpa().texto, Planilha.cidades, limite()) else null
            val fora = Armazem.fora().takeIf { rota != null && c.fora && it.temResposta() }
            if (rota != null) {
                Secao("Resultado")
                Grupo {
                    Linha(if (fora != null) Icons.Rounded.CheckCircle else Icons.Rounded.Cancel, if (fora != null) "Responderia" else "Não Responderia",
                        "Rota fora da planilha ($rota). " + when {
                            !c.fora -> "Quando Não Encontrar está em Não responder."
                            fora == null -> "Falta a mensagem de Quando Não Encontrar."
                            else -> "Manda a resposta de Quando Não Encontrar."
                        }, cor = if (fora != null) corOk() else Vermelho)
                    fora?.let { r ->
                        if (r.resposta.isNotBlank()) { Divisor(); Linha(Icons.Rounded.ChatBubble, "Mensagem", r.resposta.lines().filter { it.isNotBlank() }.take(4).joinToString("\n")) }
                        if (r.anexos.isNotEmpty()) { Divisor(); Linha(Icons.Rounded.AttachFile, "Anexos", anexosTxt(r.anexos)) }
                    }
                }
                return@let
            }
            Secao("Resultado")
            Grupo {
                Linha(if (a.linhas.isNotEmpty()) Icons.Rounded.CheckCircle else Icons.Rounded.Cancel, if (a.linhas.isNotEmpty()) "Responderia" else "Não Responderia", a.motivo,
                    cor = if (a.linhas.isNotEmpty()) corOk() else Vermelho)
                a.linhas.forEachIndexed { i, l -> Divisor(); Linha(Icons.Rounded.ChatBubble, "Resposta ${i + 1} · linha ${l.linha}", l.resposta.lines().filter { it.isNotBlank() }.take(4).joinToString("\n")) }
            }
        }
    }

    private val MODOS = listOf(Op("auto", "Automático", "Responde sozinho."), Op("conf", "Confirmar antes de enviar", "Te avisa e só envia se você tocar em Enviar."))
    private val ASSUMIR = listOf(Op("0", "Não pausar"), Op("1", "1 minuto"), Op("5", "5 minutos"), Op("10", "10 minutos"), Op("15", "15 minutos"), Op("30", "30 minutos"), Op("60", "1 hora"), Op("120", "2 horas"),
        Op("240", "4 horas"), Op("-2", "Até o fim do dia"), Op("-1", "Até eu liberar", "Libere na aba Conversas."))

    /** As opções de Ajustes, cada uma na sua tela. */
    @Composable fun AjusteTela(qual: String, voltar: () -> Unit) {
        tique.intValue
        val c = Armazem.config()
        fun salvar(f: android.content.SharedPreferences.Editor.() -> Unit) { p.edit().apply(f).apply(); atualizar() }
        when (qual) {
            "fonte" -> {
                var sub by remember { mutableStateOf("") }
                var f by remember { mutableStateOf(Armazem.fora()) }
                fun salvarFora(n: Regra) { f = n; Armazem.salvarFora(n); atualizar() }
                when (sub) {
                    "extras" -> return TelaEscolha("Palavras Além da Rota", "Quantas palavras a mensagem pode ter além da rota. Evita responder no meio de conversa.", EXTRAS, "${c.extras}",
                        { sub = "" }) { v -> salvar { putInt("extras", v.toInt()) } }
                    "varios" -> return TelaEscolha("Fretes por Pedido", "Quando a mesma mensagem pede mais de uma rota da planilha, o robô manda uma resposta para cada frete, na ordem do pedido.", VARIOS, "${c.varios}",
                        { sub = "" }) { v -> salvar { putInt("varios", v.toInt()) } }
                    "aberturaTem" -> return TelaTexto("Abertura com Carga", "Frase que vai em cima da resposta quando a rota tem carga. Use {origem} e {destino}. Ex.: Frete {origem} x {destino} disponível. Abaixo os detalhes. Em branco, não põe.",
                        c.aberturaTem, { sub = "" }, linhas = 3) { salvar { putString("aberturaTem", it.trim()) } }
                    "aberturaSem" -> return TelaTexto("Abertura sem Carga", "Frase que vai em cima da resposta quando a rota está sem carga. Use {origem} e {destino}. Ex.: Frete {origem} x {destino} indisponível no momento. Em branco, não põe.",
                        c.aberturaSem, { sub = "" }, linhas = 3) { salvar { putString("aberturaSem", it.trim()) } }
                    "foraMsg" -> return TelaTexto("Mensagem de Resposta", "O que o robô manda quando a rota não está na planilha. Ex.: o link do grupo.", f.resposta,
                        { sub = "fora" }, linhas = 6) { salvarFora(f.copy(resposta = it)) }
                    "foraAnexos" -> return TelaAnexos(f, ::salvarFora) { sub = "fora" }
                    "ignorar" -> return TelaEtiquetas("Textos a Ignorar", "Frases prontas que não contam como palavras além da rota. Pode colar o modelo inteiro, deixando um espaço duplo ou uma linha onde apagou o que muda.",
                        c.ignorar, { l -> salvar { putString("ignorar", org.json.JSONArray(l).toString()) } }, { sub = "" }, varias = true)
                    "fora" -> return TelaEscolha("Quando Não Encontrar", "Quando a mensagem tem duas cidades (origem e destino) e a rota não está na planilha.", FORA,
                        if (c.fora) "sim" else "nao", { sub = "" }, extra = { id -> if (id == "sim") Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.background) {
                            Column {
                                Linha(Icons.Rounded.ChatBubble, "Mensagem de Resposta", f.resposta.ifBlank { "Toque para escrever" },
                                    valorCor = if (!f.temResposta()) Vermelho else Color.Unspecified) { sub = "foraMsg" }; Divisor()
                                Linha(Icons.Rounded.AttachFile, "Anexos", anexosTxt(f.anexos)) { sub = "foraAnexos" }
                            }
                        } }) { v -> salvar { putBoolean("fora", v == "sim") } }
                }
                TelaEscolha("Fonte das Respostas", "De onde vêm as respostas: um ou outro.", FONTES, c.fonte, voltar,
                    extra = { id -> if (id == "planilha") PlanilhaConexao(c) { sub = it } }) { v -> salvar { putString("fonte", v) } }
            }
            "modo" -> TelaEscolha("Modo de Resposta", "Como o robô envia a resposta.", MODOS, if (c.confirmar) "conf" else "auto", voltar) { v -> salvar { putBoolean("confirmar", v == "conf") } }
            "assumir" -> TelaEscolha("Quando Eu Assumir a Conversa", "Se você responder alguém na mão, o robô fica quieto naquela conversa.", ASSUMIR, "${c.assumirMin}", voltar,
                extra = { id -> if (id != "0") Column {
                    Row(verticalAlignment = Alignment.CenterVertically) { Checkbox(c.assumirUltima, { v -> salvar { putBoolean("assumirUltima", v) } }); Text("Renovar a cada mensagem minha", fontSize = 14.sp, color = MaterialTheme.colorScheme.onSurface) }
                    Row(verticalAlignment = Alignment.CenterVertically) { Checkbox(c.assumirGrupos, { v -> salvar { putBoolean("assumirGrupos", v) } }); Text("Vale também para grupos", fontSize = 14.sp, color = MaterialTheme.colorScheme.onSurface) }
                } }) { v -> salvar { putInt("assumirMin", v.toInt()) } }
            "horario" -> TelaHorario(c, voltar) { d, i, f -> salvar { putString("dias", d.sorted().joinToString(",")); putInt("inicio", i); putInt("fim", f) } }
            "teto" -> TelaEscolha("Limite por Conversa", "Proteção: no máximo esta quantidade de respostas do robô por conversa por dia.",
                listOf(5, 10, 20, 50, 100).map { Op("$it", "$it respostas por dia") }, "${c.teto}", voltar) { v -> salvar { putInt("teto", v.toInt()) } }
            "tema" -> TelaEscolha("Tema", "As cores do app.", TEMAS, tema, voltar) { v -> p.edit().putString("tema", v).apply(); tema = v }
            "ritmo" -> TelaEscolha("Ritmo da Resposta", "O WhatsApp avisa que detecta ferramentas que mandam mensagens automáticas. Responder na hora e sempre com a mesma pausa parece robô: aqui o app espera um tempo sorteado, mostra \"digitando…\" e varia a pausa entre as mensagens.",
                RITMO, "${c.ritmoHumano}", voltar) { v -> salvar { putInt("ritmoHumano", v.toInt()) } }
            "robo" -> TelaEscolha("Proteção Contra Robôs", "Para de responder quando outro robô responde na hora, em sequência. Pessoa escrevendo normal não conta.",
                ROBO, "${c.robo}", voltar) { v -> salvar { putInt("robo", v.toInt()) } }
            "ia" -> {
                var sub by remember { mutableStateOf("") }
                var testando by remember { mutableStateOf(false) }
                when (sub) {
                    "chave" -> return TelaTexto("Chave da IA", "A chave do Gemini (Google AI Studio › Get API key). Fica só neste celular e não entra no backup.", c.iaChave, { sub = "" }) { salvar { putString("iaChave", it.trim()) } }
                    "modelo" -> return TelaTexto("Modelo da IA", "O nome do modelo do Gemini. Em branco usa ${Ia.MODELO}.", c.iaModelo, { sub = "" }) { salvar { putString("iaModelo", it.trim()) } }
                    "instrucao" -> return TelaTexto("Instrução para a IA", "O que a IA deve devolver do áudio ou da imagem. Em branco usa a instrução padrão: só o pedido, com as cidades.", c.iaInstrucao.ifBlank { Ia.INSTRUCAO }, { sub = "" }, linhas = 6) { salvar { putString("iaInstrucao", it.trim().takeIf { t -> t != Ia.INSTRUCAO }.orEmpty()) } }
                    "teto" -> return TelaEscolha("Limite por Dia", "Proteção de custo: no máximo esta quantidade de áudios e imagens enviados à IA por dia.", IA_TETO, "${c.iaTeto}", { sub = "" }) { v -> salvar { putInt("iaTeto", v.toInt()) } }
                }
                TelaEscolha("Entender Áudios e Imagens", "Áudios e imagens das conversas individuais vão para a IA do Google, que devolve o pedido em texto; o robô procura a rota nele. Só pelo WhatsApp Web. Visualização única nunca é enviada.",
                    IA_MIDIA, if (c.iaMidia) "sim" else "nao", voltar, extra = { id -> if (id == "sim") Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.background) {
                        Column {
                            Linha(Icons.Rounded.Key, "Chave da IA", if (c.iaChave.isBlank()) "Toque para colar" else "Guardada", valorCor = if (c.iaChave.isBlank()) Vermelho else Color.Unspecified) { sub = "chave" }; Divisor()
                            Linha(Icons.Rounded.Memory, "Modelo da IA", c.iaModelo.ifBlank { Ia.MODELO }) { sub = "modelo" }; Divisor()
                            Linha(Icons.Rounded.EditNote, "Instrução para a IA", if (c.iaInstrucao.isBlank()) "Padrão" else "Personalizada") { sub = "instrucao" }; Divisor()
                            Linha(Icons.Rounded.Speed, "Limite por Dia", IA_TETO.first { it.id == "${c.iaTeto}" }.titulo) { sub = "teto" }; Divisor()
                            Linha(Icons.Rounded.PlayArrow, if (testando) "Testando…" else "Testar a Chave", "Pergunta algo simples à IA") {
                                if (testando) return@Linha
                                if (c.iaChave.isBlank()) { toast("Cole a chave da IA primeiro"); return@Linha }
                                testando = true
                                kotlin.concurrent.thread {
                                    val r = Ia.pedir(c.iaChave, c.iaModelo, "Responda só: ok")
                                    runOnUiThread { testando = false; toast(r.fold({ "A IA respondeu: funcionando" }, { "Não funcionou: ${it.message}" })) }
                                }
                            }
                        }
                    } }) { v -> salvar { putBoolean("iaMidia", v == "sim") } }
            }
            "backup" -> TelaBackup(voltar)
            "pacote" -> TelaEscolha("WhatsApp do Robô Neste Celular", "Qual WhatsApp deste celular é o número do robô. A Resposta Reserva e a conferência pelas notificações usam só ele.",
                PACOTE, Reserva.escolha(this@MainActivity), voltar) { v -> salvar { putString("pacoteEscolha", v) }; Diag.pacoteRobo = "" }
            "recuperar" -> TelaEscolha("Responder Mensagens Perdidas", "Responde as que chegaram com o WhatsApp Web fora ou atrasadas (aguardando mensagem) e ficaram sem resposta.",
                RECUPERAR, "${c.recuperar}", voltar) { v -> salvar { putInt("recuperar", v.toInt()) } }
            "ignorados" -> TelaIgnorados(c.ignorados, voltar) { l -> salvar { putString("ignorados", org.json.JSONArray(l.map { (n, d) -> org.json.JSONObject().put("nome", n).put("numero", d) }).toString()) } }
        }
    }

    /** Backup das Configurações: exportar para um arquivo e importar de um arquivo (troca as deste celular). */
    @Composable fun TelaBackup(voltar: () -> Unit) {
        var lida by remember { mutableStateOf<Backup.Copia?>(null) }
        val exportar = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { u -> u ?: return@rememberLauncherForActivityResult
            runCatching {
                val anexos = Armazem.pastaAnexos().listFiles()?.filter { it.isFile }?.associate { it.name to it.readBytes() }.orEmpty()
                val txt = Backup.exportar(p.all, Armazem.regrasJson(), anexos, BuildConfig.VERSION_NAME)
                contentResolver.openOutputStream(u)!!.use { it.write(txt.toByteArray()) }
                toast("Backup salvo (${anexos.size} anexo(s))")
            }.onFailure { Diag.erro("backup", it.message); toast("Não consegui salvar: ${it.message}") }
        }
        val importar = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { u -> u ?: return@rememberLauncherForActivityResult
            runCatching { lida = Backup.ler(contentResolver.openInputStream(u)!!.use { it.readBytes().toString(Charsets.UTF_8) }) }
                .onFailure { toast("Não consegui ler: ${it.message}") }
        }
        TelaInteira("Backup das Configurações", voltar) {
            Explicacao("Leva tudo para outro celular: regras, planilha, textos a ignorar, contatos ignorados, opções e anexos. O que é deste aparelho (qual WhatsApp é o do robô, permissões) fica de fora.")
            Grupo {
                Linha(Icons.Rounded.Upload, "Exportar", "Salva um arquivo com as configurações deste celular") {
                    exportar.launch("zap-responder-config-" + java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT).format(java.util.Date()) + ".json") }; Divisor()
                Linha(Icons.Rounded.Download, "Importar", "Troca as configurações deste celular pelas do arquivo") { importar.launch(arrayOf("application/json", "text/*", "application/octet-stream")) }
            }
            Text("O arquivo leva o link e o código da planilha: guarde em lugar seguro e não envie para outras pessoas.", fontSize = 12.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.fillMaxWidth().padding(8.dp), textAlign = TextAlign.Center)
        }
        lida?.let { c -> AlertDialog({ lida = null }, title = { Text("Importar configurações?") },
            text = { Text("As configurações e as regras deste celular serão trocadas pelas do arquivo (versão ${c.versao.ifBlank { "?" }}, ${c.anexos.size} anexo(s)).") },
            confirmButton = { TextButton({
                runCatching {
                    val e = p.edit()
                    for ((k, v) in c.prefs) when (v) { is Boolean -> e.putBoolean(k, v); is Int -> e.putInt(k, v); is Long -> e.putLong(k, v); is Float -> e.putFloat(k, v)
                        is Set<*> -> e.putStringSet(k, v.map { it.toString() }.toSet()); else -> e.putString(k, v.toString()) }
                    e.apply()
                    for ((nome, bytes) in c.anexos) java.io.File(Armazem.pastaAnexos(), nome).writeBytes(bytes)
                    Armazem.substituirRegras(c.regras)
                    Diag.evento("backup", "configurações importadas (versão ${c.versao}, ${c.prefs.size} ajustes, ${c.anexos.size} anexo(s))")
                    toast("Configurações importadas"); Planilha.sincronizar(this@MainActivity)
                }.onFailure { Diag.erro("backup", it.message); toast("Não consegui importar: ${it.message}") }
                lida = null; atualizar() }) { Text("IMPORTAR") } },
            dismissButton = { TextButton({ lida = null }) { Text("CANCELAR") } })
        }
    }

    private val PACOTE = listOf(Op("auto", "Automático", "O app descobre pela notificação da mesma conversa."), Op("com.whatsapp", "WhatsApp"),
        Op("com.whatsapp.w4b", "WhatsApp Business"),
        Op("nenhum", "Não está neste celular", "O número do robô está em outro celular: sem Resposta Reserva e sem conferência pelas notificações."))
    private val RECUPERAR = listOf(Op("0", "Desligado", "Mensagens que chegaram com o WhatsApp Web fora ficam para você."),
        Op("10", "Até 10 minutos"), Op("30", "Até 30 minutos"), Op("60", "Até 1 hora", "Recomendado: o WhatsApp chega a atrasar mais de 30 min."))
    private val VARIOS = listOf(Op("1", "Só Um Frete", "Responde a melhor rota do pedido."), Op("2", "Até 2 Fretes"), Op("3", "Até 3 Fretes", "Recomendado."), Op("5", "Até 5 Fretes"))
    private val IA_MIDIA = listOf(Op("nao", "Desligado", "Nada sai do celular."), Op("sim", "Ligado", "Áudios e imagens vão para a IA do Google."))
    private val IA_TETO = listOf(Op("50", "50 por dia"), Op("100", "100 por dia"), Op("200", "200 por dia", "Recomendado."), Op("500", "500 por dia"), Op("0", "Sem limite"))
    private val RITMO = listOf(Op("0", "Imediato", "Como sempre foi."), Op("1", "Curto", "2 a 6 segundos antes de responder."), Op("2", "Médio", "4 a 12 segundos antes de responder."))
    private val ROBO = listOf(Op("3", "3 respostas por minuto"), Op("5", "5 respostas por minuto", "Recomendado."), Op("10", "10 respostas por minuto"),
        Op("15", "15 respostas por minuto"), Op("20", "20 respostas por minuto"), Op("25", "25 respostas por minuto"), Op("30", "30 respostas por minuto"),
        Op("0", "Desligada", "Nunca para por parecer robô."))

    /** Contatos Ignorados: escolhidos da agenda; o robô nunca responde a eles. */
    @Composable fun TelaIgnorados(lista: List<Pair<String, String>>, voltar: () -> Unit, salvar: (List<Pair<String, String>>) -> Unit) {
        var l by remember { mutableStateOf(lista) }
        var escolhendo by remember { mutableStateOf(false) }
        fun mudar(n: List<Pair<String, String>>) { l = n; salvar(n) }
        fun juntar(novos: List<Pair<String, String>>): Int { val n = novos.filter { x -> l.none { it.second == x.second } }; if (n.isNotEmpty()) mudar(l + n); return n.size }
        if (escolhendo) return TelaAgenda(l.map { it.second }.toSet(), { escolhendo = false }) { marcados, tirados ->
            mudar(l.filterNot { it.second in tirados }.let { base -> base + marcados.filter { x -> base.none { it.second == x.second } } }) }
        val permissao = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> if (ok) escolhendo = true else toast("Sem a permissão de contatos, importe um CSV") }
        val csv = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { u -> u ?: return@rememberLauncherForActivityResult
            val lidos = runCatching { contentResolver.openInputStream(u)!!.use { it.readBytes().toString(Charsets.UTF_8) } }.map(::contatosCsv).getOrElse { Diag.erro("csv", it.message); emptyList() }
            toast(if (lidos.isEmpty()) "Não achei contatos com número nesse arquivo" else "${juntar(lidos)} contatos adicionados de ${lidos.size} no arquivo") }
        TelaInteira("Contatos Ignorados", voltar) {
            Explicacao("O robô nunca responde a estes contatos. Ex.: parceiros, outros robôs, a equipe.")
            Grupo {
                Linha(Icons.Rounded.Contacts, "Escolher da Agenda", "Marque os contatos do celular") {
                    if (checkSelfPermission(Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED) escolhendo = true else permissao.launch(Manifest.permission.READ_CONTACTS) }; Divisor()
                Linha(Icons.Rounded.UploadFile, "Importar CSV", "Arquivo com nome e número") { csv.launch(arrayOf("text/*", "application/vnd.ms-excel", "application/octet-stream")) }
            }
            if (l.isNotEmpty()) {
                Secao(if (l.size == 1) "1 contato" else "${l.size} contatos")
                Grupo {
                    l.forEachIndexed { i, (nome, num) ->
                        if (i > 0) Divisor()
                        Row(Modifier.fillMaxWidth().padding(start = 14.dp, end = 4.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Rounded.Person, null, tint = MaterialTheme.colorScheme.onSurface)
                            Spacer(Modifier.width(16.dp))
                            Column(Modifier.weight(1f)) {
                                Text(nome.ifBlank { "Contato" }, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = MaterialTheme.colorScheme.onSurface)
                                Text("+$num", fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            IconButton({ mudar(l.filterIndexed { j, _ -> j != i }) }) { Icon(Icons.Rounded.Close, "Tirar") }
                        }
                    }
                }
            }
        }
    }

    /** A agenda do celular com busca e caixinhas: marcou = ignorado; desmarcou um que estava = sai da lista. Salva ao voltar. */
    @Composable fun TelaAgenda(jaIgnorados: Set<String>, voltar: () -> Unit, salvar: (List<Pair<String, String>>, Set<String>) -> Unit) {
        val todos = remember { runCatching { contentResolver.query(Phone.CONTENT_URI, arrayOf(Phone.DISPLAY_NAME, Phone.NUMBER), null, null, Phone.DISPLAY_NAME + " ASC")?.use { c ->
            buildList { while (c.moveToNext()) numeroWhats(c.getString(1) ?: "")?.let { add((c.getString(0) ?: "") to it) } } }.orEmpty().distinctBy { it.second } }
            .getOrElse { Diag.erro("agenda", it.message); emptyList() } }
        val marcados = remember { mutableStateListOf<String>().apply { addAll(jaIgnorados) } }
        var busca by remember { mutableStateOf("") }
        TelaInteira("Escolher da Agenda", { salvar(todos.filter { it.second in marcados && it.second !in jaIgnorados }, jaIgnorados - marcados.toSet()); voltar() }) {
            Explicacao("Marque quem o robô deve ignorar. ${todos.size} contatos com número de WhatsApp.")
            Grupo { OutlinedTextField(busca, { busca = it }, Modifier.fillMaxWidth().padding(12.dp), placeholder = { Text("Buscar nome ou número") }, singleLine = true) }
            val achados = todos.filter { busca.isBlank() || Motor.norm(it.first).contains(Motor.norm(busca)) || it.second.contains(busca.filter(Char::isDigit).ifEmpty { "\u0000" }) }
            Secao("${marcados.count { m -> todos.any { it.second == m } }} marcados" + if (achados.size > 300) " · mostrando 300, use a busca" else "")
            if (achados.isNotEmpty()) Grupo {
                achados.take(300).forEachIndexed { i, (nome, num) ->
                    if (i > 0) Divisor()
                    val on = num in marcados
                    Row(Modifier.fillMaxWidth().clickable { if (on) marcados.remove(num) else marcados.add(num) }.padding(start = 6.dp, end = 14.dp, top = 2.dp, bottom = 2.dp),
                        verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(on, { if (on) marcados.remove(num) else marcados.add(num) })
                        Column(Modifier.weight(1f)) {
                            Text(nome.ifBlank { "Sem nome" }, fontSize = 15.sp, color = MaterialTheme.colorScheme.onSurface)
                            Text("+$num", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
    }


    /** Horário: salva ao voltar; se a hora estiver errada, avisa e fica na tela. */
    @OptIn(ExperimentalLayoutApi::class)
    @Composable fun TelaHorario(c: Config, voltar: () -> Unit, ok: (Set<Int>, Int, Int) -> Unit) {
        var dias by remember { mutableStateOf(c.dias) }
        var ini by remember { mutableStateOf(hm(c.inicio)) }
        var fim by remember { mutableStateOf(hm(c.fim)) }
        TelaInteira("Horário de Funcionamento", { val i = lerHm(ini); val f = lerHm(fim); if (i == null || f == null) toast("Use o formato 08:00") else { ok(dias, i, f); voltar() } }) {
            Explicacao("Usado pelas regras \"No horário\" e \"Fora do horário\".")
            Secao("Dias")
            Grupo {
                FlowRow(Modifier.padding(12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(2 to "Seg", 3 to "Ter", 4 to "Qua", 5 to "Qui", 6 to "Sex", 7 to "Sáb", 1 to "Dom").forEach { (d, t) ->
                        FilterChip(d in dias, { dias = if (d in dias) dias - d else dias + d }, { Text(t, fontSize = 15.sp) }) }
                }
            }
            Secao("Horário")
            Grupo {
                Row(Modifier.padding(12.dp)) {
                    OutlinedTextField(ini, { ini = it }, Modifier.weight(1f), label = { Text("Início") }, singleLine = true); Spacer(Modifier.width(10.dp))
                    OutlinedTextField(fim, { fim = it }, Modifier.weight(1f), label = { Text("Fim") }, singleLine = true)
                }
            }
        }
    }

    // ================= Telas internas de Ajustes =================
    @Composable fun Funcionar(voltar: () -> Unit) = TelaInteira("Funcionar 24h", voltar, pronto = false) {
        tique.intValue
        Text("Cada item ajuda o Android a não fechar o Zap Responder. Os marcados como essencial são obrigatórios.", fontSize = 13.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(6.dp, 10.dp))
        Grupo {
            Permissoes.lista(this@MainActivity).forEachIndexed { i, it ->
                if (i > 0) Divisor()
                Linha(if (it.ok) Icons.Rounded.CheckCircle else Icons.Rounded.Cancel, it.nome + if (it.essencial) " · essencial" else "", it.porque,
                    cor = if (it.ok) corOk() else Vermelho, seta = !it.ok, onClick = if (it.ok) null else ({ abrirPermissao(it) }))
                if (!it.ok && it.conferir) TextButton({ p.edit().putBoolean("marcaConferida", true).apply(); atualizar() }, Modifier.padding(start = 46.dp)) { Text("Já conferi") }
            }
        }
        Text("No Android 15+, se \"Acesso às notificações\" estiver cinza: Configurações → Apps → Zap Responder → ⋮ → Permitir configurações restritas.",
            fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(6.dp))
    }

    /** Tenta as telas em ordem; só anota erro se nenhuma abrir. */
    private fun abrirPermissao(it: Item) {
        if (it.abrir.none { i -> runCatching { startActivity(i) }.isSuccess }) Diag.erro("permissao", "${it.nome}: nenhuma tela abriu")
    }

    @Composable fun Diagnostico(voltar: () -> Unit) = TelaInteira("Diagnóstico", voltar, pronto = false) {
        tique.intValue
        var confirmar by remember { mutableStateOf(false) }
        if (confirmar) AlertDialog({ confirmar = false }, title = { Text("Limpar o registro?") },
            text = { Text("Apaga todos os erros e eventos e zera os contadores. As regras e os ajustes não mudam.") },
            confirmButton = { TextButton({ Diag.limpar(); confirmar = false; atualizar(); toast("Registro limpo") }) { Text("LIMPAR", color = Vermelho) } },
            dismissButton = { TextButton({ confirmar = false }) { Text("CANCELAR") } })
        Spacer(Modifier.height(10.dp))
        Grupo {
            Linha(Icons.Rounded.ContentCopy, "Copiar Relatório", "Para colar e mandar para análise") {
                runCatching { getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Relatório", Diag.relatorio(this@MainActivity))); toast("Relatório copiado") }
                    .onFailure { toast("Grande demais para copiar: use Compartilhar Relatório (vai como arquivo)") } }; Divisor()
            Linha(Icons.Rounded.Share, "Compartilhar Relatório") {
                runCatching {
                    val texto = Diag.relatorio(this@MainActivity)
                    val pasta = java.io.File(cacheDir, "relatorio").apply { mkdirs(); listFiles()?.forEach { it.delete() } }
                    val arq = java.io.File(pasta, "zap-relatorio-" + java.text.SimpleDateFormat("yyyyMMdd-HHmm", java.util.Locale.US).format(java.util.Date()) + ".txt").apply { writeText(texto) }
                    val uri = androidx.core.content.FileProvider.getUriForFile(this@MainActivity, "$packageName.arquivos", arq)
                    startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "Enviar relatório"))
                }.onFailure { toast("Não consegui compartilhar: " + (it.message ?: it.javaClass.simpleName).take(80)) } }; Divisor()
            Linha(Icons.Rounded.DeleteSweep, "Limpar Registro", "Apaga erros, eventos e contadores") { confirmar = true }; Divisor()
            Armazem.config().let { c -> Linha(Icons.Rounded.Sensors, "Sonda do Servidor", if (c.sondaServidor) "Anota no relatório o que o WhatsApp pede e o que o servidor responde" else "Desligada",
                chave = c.sondaServidor, onChave = { ZapService.prefs(this@MainActivity).edit().putBoolean("sondaServidor", it).apply(); atualizar(); toast("Vale na próxima abertura do WhatsApp Web") }) }
            Divisor()
            Armazem.config().let { c -> Linha(Icons.Rounded.Wifi, "Wi-Fi Sempre Ligado (teste de atraso)", if (c.wifiAlto) "Ligado: segura o Wi-Fi para o Android não pôr o rádio em economia (mais bateria)" else "Desligado. Vale na próxima vez que o serviço iniciar",
                chave = c.wifiAlto, onChave = { ZapService.prefs(this@MainActivity).edit().putBoolean("wifiAlto", it).apply(); atualizar(); toast("Vale quando o serviço reiniciar (feche e abra o app)") }) }
            Divisor()
            Armazem.config().let { c -> Linha(Icons.Rounded.Speed, "Prioridade da Página (teste de atraso)", if (c.paginaPrioridade) "Ligado: o processo do WhatsApp Web tem prioridade alta mesmo sem aparecer" else "Desligado. Vale na próxima abertura do WhatsApp Web",
                chave = c.paginaPrioridade, onChave = { ZapService.prefs(this@MainActivity).edit().putBoolean("paginaPrioridade", it).apply(); atualizar(); toast("Vale na próxima abertura do WhatsApp Web") }) }
            Divisor()
            Armazem.config().let { c -> Linha(Icons.Rounded.Download, "Lote Maior da Fila (teste de atraso)", if (c.loteFila) "Ligado: o Web pede lotes maiores ao esvaziar a fila offline (experimental)" else "Desligado. Experimental: muda uma configuração do WhatsApp Web",
                chave = c.loteFila, onChave = { ZapService.prefs(this@MainActivity).edit().putBoolean("loteFila", it).apply(); atualizar(); toast("Vale na próxima abertura do WhatsApp Web") }) }
            Divisor()
            Armazem.config().let { c -> Linha(Icons.Rounded.Refresh, "Recarregar Quando o Web Ficar Surdo", if (c.recargaSurdo) "Ligado (como sempre foi)" else "Desligado: só anota no relatório, sem recarregar (para comparar)",
                chave = c.recargaSurdo, onChave = { ZapService.prefs(this@MainActivity).edit().putBoolean("recargaSurdo", it).apply(); atualizar() }) }
            Divisor()
            Armazem.config().let { c -> Linha(Icons.Rounded.Visibility, "Aparecer Disponível (teste de atraso)", if (c.presencaDisponivel) "Ligado: o WhatsApp Web não manda \"indisponível\" (você aparece online enquanto o app está aberto)" else "Desligado (como sempre foi). Ligue por um dia para ver se o atraso do Web muda",
                chave = c.presencaDisponivel, onChave = { ZapService.prefs(this@MainActivity).edit().putBoolean("presencaDisponivel", it).apply(); atualizar(); toast("Vale na próxima abertura do WhatsApp Web") }) }
        }
        Text("O relatório não leva mensagens nem números: só contagens e eventos técnicos (na sonda, telefones viram apelidos como #a1b2).", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(6.dp))
        val (erros, eventos) = Diag.registros().partition { it.tipo == "erro" }
        @Composable fun lista(l: List<Registro>, cor: Color) = Grupo {
            Column(Modifier.padding(10.dp)) {
                l.take(200).forEach { r -> Text("${Diag.quando(r.ts)} ${r.onde}: ${r.msg}", fontFamily = FontFamily.Monospace, fontSize = 10.5.sp, color = cor, modifier = Modifier.padding(vertical = 2.dp)) }
            }
        }
        Secao(if (erros.isEmpty()) "Erros: nenhum nas últimas 24 h" else "Erros (últimas 24 h): ${erros.size}")
        if (erros.isNotEmpty()) lista(erros, Vermelho)
        Secao("Eventos (mais novo primeiro)")
        lista(eventos, MaterialTheme.colorScheme.onSurfaceVariant)
    }

    @Composable fun Atualizacoes(voltar: () -> Unit) = TelaInteira("Atualizações", voltar, pronto = false) {
        tique.intValue
        val n = Atualizacao.nova
        Secao("Versão")
        Grupo {
            Linha(Icons.Rounded.PhoneAndroid, "Instalada", BuildConfig.VERSION_NAME); Divisor()
            Linha(Icons.Rounded.Update, "Procurar Agora", "Última: ${Diag.quando(Atualizacao.ultimaBusca)} ${Atualizacao.situacao}") { thread { Atualizacao.buscar() }; toast("Procurando…") }
            if (n != null) { Divisor(); Linha(Icons.Rounded.SystemUpdate, "Instalar ${n.nome}", "Instala por cima, sem perder nada", cor = corOk()) { Atualizacao.instalar(this@MainActivity, n) } }
        }
        if (n != null && n.notas.isNotBlank()) { Secao("O que mudou"); Grupo { Text(n.notas.take(1500), Modifier.padding(12.dp), fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurface) } }
        Text("Procura sozinho a cada 6 h e instala por cima.", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(6.dp))
    }
}
