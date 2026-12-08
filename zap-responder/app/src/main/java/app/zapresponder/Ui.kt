package app.zapresponder

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

val Marinho = Color(0xFF0F2A4A)
val Amarelo = Color(0xFFFFC23D)
val Verde = Color(0xFF0A8F3C)
val Vermelho = Color(0xFFC62828)

private val Claro = lightColorScheme(
    primary = Marinho, onPrimary = Color.White, secondary = Amarelo, onSecondary = Marinho,
    background = Color(0xFFF2F4F8), onBackground = Color(0xFF1B2433), surface = Color.White, onSurface = Color(0xFF1B2433),
    onSurfaceVariant = Color(0xFF6B7686), outlineVariant = Color(0xFFEEF1F5), primaryContainer = Color(0xFFFFE9B0),
    onPrimaryContainer = Marinho, surfaceContainer = Color.White, surfaceContainerHigh = Color.White, error = Vermelho)
private val Escuro = darkColorScheme(
    primary = Amarelo, onPrimary = Marinho, secondary = Amarelo, onSecondary = Marinho,
    background = Color(0xFF0B1626), onBackground = Color(0xFFE8EEF6), surface = Color(0xFF13233A), onSurface = Color(0xFFE8EEF6),
    onSurfaceVariant = Color(0xFF8EA0B8), outlineVariant = Color(0xFF1F3352), primaryContainer = Color(0xFF24395A),
    onPrimaryContainer = Amarelo, surfaceContainer = Color(0xFF0F1D31), surfaceContainerHigh = Color(0xFF13233A), error = Color(0xFFFF6B6B))

/** Tema: "auto" segue o celular, "claro" ou "escuro". */
@Composable fun TemaZap(modo: String, c: @Composable () -> Unit) {
    val escuro = when (modo) { "claro" -> false; "escuro" -> true; else -> androidx.compose.foundation.isSystemInDarkTheme() }
    MaterialTheme(colorScheme = if (escuro) Escuro else Claro, content = c)
}

@Composable fun corTopo() = if (MaterialTheme.colorScheme.background == Claro.background) Marinho else Color(0xFF0F1D31)
@Composable fun corOk() = if (MaterialTheme.colorScheme.background == Claro.background) Verde else Color(0xFF3DDC84)

@Composable fun Topo(titulo: String, voltar: (() -> Unit)? = null, acao: @Composable RowScope.() -> Unit = {}) =
    Row(Modifier.fillMaxWidth().background(corTopo()).statusBarsPadding().height(56.dp).padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        if (voltar != null) IconButton(voltar) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Voltar", tint = Color.White) } else Spacer(Modifier.width(10.dp))
        Text(titulo, color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        acao()
    }

@Composable fun Secao(t: String) = Text(t, color = MaterialTheme.colorScheme.primary.let { if (it == Amarelo) Amarelo else Marinho },
    fontWeight = FontWeight.Bold, fontSize = 13.sp, modifier = Modifier.padding(start = 6.dp, top = 14.dp, bottom = 6.dp))

@Composable fun Grupo(c: @Composable ColumnScope.() -> Unit) =
    Surface(shape = RoundedCornerShape(14.dp), color = MaterialTheme.colorScheme.surface, modifier = Modifier.fillMaxWidth().padding(bottom = 6.dp)) { Column(content = c) }

/** Uma opção: ícone + título curto + valor em cinza. À direita: seta, chave ou nada. */
@Composable fun Linha(icone: ImageVector, titulo: String, valor: String = "", cor: Color = Color.Unspecified,
                      chave: Boolean? = null, onChave: (Boolean) -> Unit = {}, seta: Boolean = chave == null, valorCor: Color = Color.Unspecified,
                      onClick: (() -> Unit)? = null) {
    Row(Modifier.fillMaxWidth().then(if (onClick != null) Modifier.clickable(onClick = onClick) else if (chave != null) Modifier.clickable { onChave(!chave) } else Modifier)
        .padding(horizontal = 14.dp, vertical = 11.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icone, null, tint = if (cor == Color.Unspecified) MaterialTheme.colorScheme.onSurface.copy(alpha = .85f) else cor, modifier = Modifier.size(24.dp))
        Spacer(Modifier.width(16.dp))
        Column(Modifier.weight(1f)) {
            Text(titulo, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = MaterialTheme.colorScheme.onSurface)
            if (valor.isNotEmpty()) Text(valor, fontSize = 13.sp, color = if (valorCor == Color.Unspecified) MaterialTheme.colorScheme.onSurfaceVariant else valorCor, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        when {
            chave != null -> Switch(chave, onChave, colors = SwitchDefaults.colors(checkedTrackColor = corOk(), checkedThumbColor = Color.White))
            seta && onClick != null -> Icon(Icons.Rounded.ChevronRight, null, tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .6f))
        }
    }
}

@Composable fun Divisor() = HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant, modifier = Modifier.padding(start = 54.dp))

data class Op(val id: String, val titulo: String, val desc: String = "")

/** Base de toda tela de opção: seta, título, PRONTO (opcional) e conteúdo rolando. O voltar do celular faz o mesmo que a seta. */
@Composable fun TelaInteira(titulo: String, voltar: () -> Unit, pronto: Boolean = true, c: @Composable ColumnScope.() -> Unit) {
    androidx.activity.compose.BackHandler(onBack = voltar)
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        Topo(titulo, voltar) { if (pronto) TextButton(voltar) { Text("PRONTO", color = Amarelo, fontWeight = FontWeight.Bold) } }
        // Espaço para a barra de navegação e o teclado: sem isso o último item fica escondido atrás deles.
        Column(Modifier.imePadding().navigationBarsPadding().padding(horizontal = 10.dp).verticalScroll(rememberScrollState()).padding(bottom = 24.dp), content = c)
    }
}

@Composable fun Explicacao(t: String) = Text(t, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(6.dp, 12.dp, 6.dp, 6.dp))

/** Tela de escolha: cada opção com título + 1 frase; tocou, já fica salvo. extra = campos embaixo da opção marcada (salvam sozinhos). */
@Composable fun TelaEscolha(titulo: String, desc: String, ops: List<Op>, atual: String, voltar: () -> Unit,
                            extra: @Composable (String) -> Unit = {}, onEscolher: (String) -> Unit) = TelaInteira(titulo, voltar) {
    var sel by remember { mutableStateOf(atual) }
    Explicacao(desc)
    Grupo {
        ops.forEachIndexed { i, o ->
            if (i > 0) Divisor()
            Row(Modifier.fillMaxWidth().selectable(sel == o.id) { sel = o.id; onEscolher(o.id) }.padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically) {
                RadioButton(sel == o.id, null, Modifier.size(24.dp))
                Spacer(Modifier.width(16.dp))
                Column {
                    Text(o.titulo, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = MaterialTheme.colorScheme.onSurface)
                    if (o.desc.isNotEmpty()) Text(o.desc, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            if (sel == o.id) Box(Modifier.padding(start = 54.dp, end = 14.dp, bottom = 10.dp)) { extra(o.id) }
        }
    }
}

/** Tela de texto: salva ao voltar (seta, PRONTO ou voltar do celular). */
@Composable fun TelaTexto(titulo: String, dica: String, valor: String, voltar: () -> Unit, linhas: Int = 1, onSalvar: (String) -> Unit) {
    var v by remember { mutableStateOf(valor) }
    TelaInteira(titulo, { onSalvar(v); voltar() }) {
        Explicacao(dica)
        Grupo { OutlinedTextField(v, { v = it }, Modifier.fillMaxWidth().padding(12.dp), minLines = linhas, singleLine = linhas == 1) }
    }
}

/** Tela de etiquetas: cada palavra ou frase fica separada; o × tira, o + (ou Enter) põe. Repetida não entra. Salva a cada mudança. */
@OptIn(ExperimentalLayoutApi::class)
@Composable fun TelaEtiquetas(titulo: String, dica: String, valores: List<String>, onMudar: (List<String>) -> Unit, onFechar: () -> Unit,
                              varias: Boolean = false) {   // varias = aceita texto de várias linhas (colar um modelo inteiro); o + é que põe
    var lista by remember { mutableStateOf(valores) }
    var novo by remember { mutableStateOf("") }
    fun mudar(l: List<String>) { lista = l; onMudar(l) }
    fun por() { val t = novo.trim(); if (t.isNotEmpty() && lista.none { Motor.norm(it) == Motor.norm(t) }) mudar(lista + t); novo = "" }
    TelaInteira(titulo, { por(); onFechar() }) {
        Explicacao(dica)
        Grupo {
            Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(novo, { novo = it }, Modifier.weight(1f), placeholder = { Text(if (varias) "Cole ou escreva e toque em +" else "Escreva e toque em +") },
                    singleLine = !varias, maxLines = if (varias) 6 else 1,
                    keyboardOptions = KeyboardOptions(imeAction = if (varias) ImeAction.Default else ImeAction.Done), keyboardActions = KeyboardActions(onDone = { por() }))
                Spacer(Modifier.width(10.dp))
                FilledIconButton(::por) { Icon(Icons.Rounded.Add, "Adicionar") }
            }
        }
        Secao(when (lista.size) { 0 -> "Nenhuma ainda"; 1 -> "1 etiqueta"; else -> "${lista.size} etiquetas" })
        if (lista.isNotEmpty()) Grupo {
            FlowRow(Modifier.padding(12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                lista.forEach { t ->
                    InputChip(false, { mudar(lista - t) }, { Text(t, fontSize = 15.sp, maxLines = 4, overflow = TextOverflow.Ellipsis) },
                        trailingIcon = { Icon(Icons.Rounded.Close, "Tirar $t", Modifier.size(18.dp)) },
                        colors = InputChipDefaults.inputChipColors(containerColor = MaterialTheme.colorScheme.background), border = null)
                }
            }
        }
        Text("Toque no × para tirar uma etiqueta.", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(6.dp))
    }
}

fun hm(min: Int) = "%02d:%02d".format(min / 60, min % 60)
fun lerHm(s: String): Int? = Regex("^(\\d{1,2}):?(\\d{2})$").find(s.trim())?.destructured?.let { (h, m) -> (h.toInt() * 60 + m.toInt()).takeIf { h.toInt() < 24 && m.toInt() < 60 } }
