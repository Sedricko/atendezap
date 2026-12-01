# Teste real das funções e chaves ainda não usadas — 01/12/2026
Conta Business logada no Chrome do container (WhatsApp 2.3000.1056633114, wa-js 4.7.1). Leitura em toda a conta (só forma do resultado); escrita SÓ no contato de teste (Johon), tudo apagado no fim (mensagens revogadas; conversa de volta a não arquivada, sem silêncio, sem fixar, 0 não lidas).

## Funções da wa-js (80 chamadas de leitura + 20 de escrita)
**Funcionam (74):** chat: getNotes, getLastSeen, getMessageACK, getReactions, getPlatformFromMessage, getUnreadChats, generateMessageID, getMessageById, getMessages, list, find, getActiveChat, forwardMessages, sendReactionToMessage, sendTextMessage com `quotedMsg`, pin/unpin da conversa, markIsUnread/markIsRead, unmute, mute (com `expiration` em segundos desde 1970 — número relativo dá `negative_time_mute`). contact: getBusinessProfile, getCommonGroups, getProfilePictureUrl, list, queryWidExists, subscribe/unsubscribePresence. group: getAllGroups, getParticipants, getPastParticipants, iAmMember/RestrictedMember/SuperAdmin. lists/labels: list, paletas, getNewLabelColor. profile: nome, isBusiness, foto. privacy.get, status.get, cart.get, blocklist.all/isBlocked, newsletter.search, util.*, conn.* (todas as 20 de leitura).
**Não funcionam hoje (com motivo):**
| Função | Resultado |
|---|---|
| `chat.canMute` | quebrada: `mute.canMute is not a function` (o WhatsApp mudou) |
| `chat.pinMsg` (fixar mensagem) | quebrada: `reading 'id' of undefined` com id texto e objeto — falha na wa-js/WhatsApp atual |
| `contact.getStatus`, `profile.getMyStatus` | quebradas: erro interno (`reading 'find'`) |
| `chat.prepareLinkPreview` | erro interno (`linkPreview`) |
| `chat.keepMessage` | só vale em grupo (`not_a_group`); não testado em grupo (mexeria em grupo real) |
| `chat.openChatBottom` / `openChatAt` | pelo canal de teste ficaram sem resposta em 15 s (a aba do container fica em segundo plano); a extensão já usa `openChatBottom` com guarda de aba visível — não conclusivo |
| `chat.sendPixKeyMessage` | exige parâmetros que não descobri (`parameter_not_fount`) |
| `catalog.getCollections/getProducts` | `CatalogUnknownError` — a conta não tem catálogo |
| `group.getGroupInfoFromInviteCode` | não testado: o código do grupo não estava carregado (use `codigoDoGrupo` antes) |
| `chat.getQuotedMsg/Key`, `order.get` | só respondem para mensagem que é resposta / pedido real (erro esperado) |

## Laboratório (82 chaves, uma por vez com `labSet`)
- **79 ligam** e o WhatsApp continuou saudável em todas (logado, pronto, 441 conversas, sem pausa do modo seguro). `labReset` voltou tudo (0 ajustes). Confirmado no valor lido pelo WhatsApp: ligar muda `message_yourself_edit_window_is_forever_enabled`, `poll_add_option_enabled`, `privacy_screen_enabled` de falso para verdadeiro e o reset desfaz. `scheduled_messages_sender_enabled` já vem ligada nesta conta.
- **3 recusadas pelo filtro de proteção** (falso positivo do nome): `web_calling_missed_call_banner` ("ban" em *banner* — é a chave principal de uma das 22 entradas, ou seja essa entrada nunca liga), `pending_group_requests_persistent_banner`, `report_to_admin_enabled`.
- **Não verificável aqui:** se a tela nova realmente aparece (precisa olhar o WhatsApp no seu Chrome) e se o servidor aceita o que a tela nova envia.

## O que vale implementar
1. **Poucas funções novas valem**: `chat.getReactions`/`getMessageACK` (entregue/lido por mensagem) e `chat.getUnreadChats` (lista direta das não lidas); `contact.getCommonGroups` (grupos em comum com o cliente) e `getBusinessProfile` (dados do cliente Business) para o card "Contato do cliente"; `group.getPastParticipants` (quem saiu do grupo). Tudo leitura e rápido.
2. **Consertar**: nome da entrada do Laboratório `web_calling_missed_call_banner` (hoje impossível de ligar).
3. **Não vale**: `pinMsg`, `canMute`, `getStatus`, catálogo (sem catálogo na conta) — quebradas ou sem uso.

## Varredura de TODAS as chaves verdadeiro/falso (2.363 de 3.125)
Cada chave foi invertida (ligada se desligada, desligada se ligada) uma por vez, o WhatsApp conferido (logado, pronto, conversas carregadas, erros JS, modo seguro), e a chave devolvida ao normal. Reset no fim de cada lote.
- **2.231 viraram sem nenhum problema** (0 alertas, 0 erros, 0 pausas do modo seguro).
- **132 recusadas** pelo filtro de proteção. Muitas por falso positivo do nome (ex.: `bb_chat_list_banner_*`, "banner" tem "ban"). As reais (`*kill_switch`, `*integrity*`, `*spam*`) devem continuar bloqueadas.
- Numéricas (566): valor+1 uma por vez e devolvida. **495 sem nenhum problema**, 71 recusadas pelo filtro de proteção, 0 alertas.
- Não testadas: 196 de texto (o `labSet` só aceita verdadeiro/falso e número).
- **Limite:** isto prova que mexer na chave não quebra o WhatsApp. NÃO prova que a chave faz algo visível; isso só se vê na tela do seu Chrome.

## O que cada chave faz — leitura do código público do WhatsApp Web (22 067 módulos, baixados com `tools/wa/baixar.py`)
Cruzei os 3.125 nomes de chave com o texto de todos os módulos.
- **1.504 chaves (48%) não aparecem em nenhum módulo do WhatsApp Web**: são do servidor/celular; ligar ou desligar aqui **não faz nada**. (1.243 liga/desliga, 212 numéricas, 47 de texto, 2 decimais.)
- **1.621 chaves são lidas pelo código do Web**; as demais nada. Destas, 584 liga/desliga estão **desligadas** nesta conta (= recurso possível de ligar). Onde cada uma é usada: `docs/CHAVES-USO-NO-CODIGO-01-12.tsv` (chave, valor, módulos).
- Áreas das desligadas: canais (38), chamadas (19+12), IA/Meta AI "Hatch" (15+10+9), Business/anúncios (13), status (13), mídia/vídeo (12), gerenciador de clientes (10), histórico de grupo (9), pedidos de entrada em grupo (8), Pix (7), transmissão Business (7+7), reações/Aura (5).
- **Limite:** "é lida pelo código" mostra a área, mas não prova que a tela aparece (muitas só valem com o servidor liberando junto). Para confirmar uma chave, só vendo na tela.

## Ligar e olhar (Chrome do container, 01/12) — 35 grupos de chaves
Método: ligar o grupo de chaves, recarregar, abrir a conversa de teste (Johon) e ler SÓ os textos dos menus (Anexar, ⋮ da conversa, ⋮ principal, Ferramentas comerciais); comparar com a leitura sem chaves. Sem capturas de tela (mostrariam conversas). Dados: `docs/LIGAR-E-OLHAR-01-12.json`.
- **Aparecem de verdade:**
  - `smb_web_customer_management_*` (11 chaves) → **"Gerenciador de clientes"** em Ferramentas comerciais.
  - `smb_business_broadcast_pro_*` (7) → **"Transmissão comercial"** em Ferramentas comerciais.
- **Já vinham ligados nesta conta:** Evento, Pix, Enquete e Resposta rápida no menu Anexar; "Meta Business Agent" em Ferramentas.
- **Nenhuma mudança nos menus** (os outros 33 grupos): os recursos do catálogo que são de dentro da conversa (botão direito no Enviar, reações, emoji, calendário, formatação, fixar sem prazo, álbum, curtir status, repostar) ou de tela que meu teste não abre. **Não prova que não funcionam**: só que não aparecem nesses menus. Falta olhar na tela real.
- "Mostrar status" aparece e some entre leituras (variação do WhatsApp, não de chave).
- Limite: não testei o botão direito da mensagem (o evento sintético não abre o menu) nem o Enviar com texto.
