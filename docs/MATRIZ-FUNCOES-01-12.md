# Matriz de funções — teste real em 01/12/2026 (extensão 1.68.14 → 1.68.15)

**Como foi testado.** Cópia da extensão carregada num Chrome do container, logado na conta Business do Johon (WhatsApp `2.3000.1056633114`). Cada método da ponte (`page/bridge.js`, 89 métodos) foi chamado contra o WhatsApp REAL.
- **Leitura:** em toda a conta (só forma/contagem do resultado; nenhum texto, nome ou telefone foi guardado).
- **Escrita:** SÓ no contato de teste (Johon, +55 62 9343-2396), com limpeza no fim (mensagens apagadas para todos; conversa de volta a: não arquivada, não silenciada, sem marca, sem fixar).
- **Não testado** = destrutivo, publica algo para terceiros ou depende de algo externo. Está listado ao final com o motivo.
- Limite honesto: testa a **ponte** (a parte que fala com o WhatsApp). A tela (`content/main.js`) tem o teste simulado (`test/smoke.py`), não o real.

## Resultado em uma linha
**75 dos 89 métodos foram testados. 74 funcionaram. 1 estava QUEBRADA de verdade — `group.getInviteCode` (convite de grupo) — e foi consertada na 1.68.15.** Nenhuma função foi retirada: nenhuma das testadas está morta. Os 14 não testados são destrutivos, publicam algo ou dependem de algo externo (lista ao final).

## O que quebrou e o que foi feito
| Chamada | Sintoma | Causa | Correção |
|---|---|---|---|
| `conviteGrupo`, `enviarConvite`, `sendEspecial(convite)`, convites de **Pedidos de grupos** | `Cannot read properties of undefined (reading 'iAmAdmin')` | O WhatsApp mudou o argumento de `fetchMexGroupInviteCode`; **wa-js 4.7.1 e 4.8.5** falham igual. Em Pedidos de grupos o erro era engolido (`catch`) e virava "sem código de convite". | `codigoDoGrupo()` usa a função do próprio WhatsApp `WAWebGroupInviteAction.queryGroupInviteCode(groupMetadata)` e lê `groupMetadata.inviteCode` (leitura; **não** revoga o link). Testado em 5 grupos (código de 22 letras) e convites entregues ao contato de teste. A wa-js ficou só como reserva. |

## Funções, uma a uma
Legenda: ✅ funcionou no teste real · ✅* funcionou, com ressalva · ⚪ não testável aqui (motivo no fim) · 🔧 consertada agora.
Todas dependem do **Acesso da equipe** (convite `AZ1…` + planilha do administrador): sem ele o painel só mostra Configurações. Liga/desliga em Configurações › Partes do painel.

| Função | Para que serve | Depende de (além do acesso) | Chamadas testadas | Veredito |
|---|---|---|---|---|
| Respostas rápidas | Enviar textos/arquivos/contatos/itens salvos com atalho | wa-js: enviar texto/arquivo/contato, "digitando/gravando" | `sendText` 1,1 s · `sendFile` 1,3 s · `sendContact` 0,4 s · `composing`/`recording` 2 s · `sendActive` ✅ | ✅ manter |
| Itens especiais | Enquete, localização, convite de grupo, Pix | wa-js; admin do grupo (convite) | localização ✅ · enquete ✅ (`selecionaveis` indefinido ⇒ ilimitada: bug de tela) · convite 🔧 · Pix ⚪ | ✅* manter |
| Aguardando resposta | Lista de quem espera resposta | — | `aguardando` (207 conversas) ✅ · `naoRespondidas` ✅ | ✅ manter |
| Assinatura | Nome antes das mensagens | — | `setInputText` ✅ · `sendActive` ✅ | ✅* (risco de envio duplicado, ver revisão) |
| Iniciar conversa | Abrir conversa com número não salvo / wa.me | — | `startChat` ✅ · `openChat` ✅ (agora marca como lida) · `rascunho` ✅ | ✅ manter |
| Enviar para vários | Arquivos/texto para vários grupos e contatos | wa-js; ritmo configurável | `sendText`/`sendFile` ✅ (envio em si 0,5–1,3 s; o tempo total vem das esperas configuradas) | ✅ manter |
| Status | Publicar status | — | `myStatus` ✅ (23) · `sendStatus`/`removeStatus` ⚪ | ✅* leitura / ⚪ publicar |
| Fixadas | Fixar sem limite (local) | — | `applyPins` ✅ (pôr e tirar) | ✅ manter |
| Exportar conversa | .zip com texto e mídia de um período | — | `exportarLer` ✅ · `exportarMidia` ✅* (respondeu; o arquivo não foi conferido) | ✅* |
| Contato do cliente | Contato e aparelho provável | — | `contatoInfo` ✅ · `contatoAparelho` ✅ | ✅* (regra `aparelho.js:7` erra o WhatsApp Web, ver revisão) |
| Ocultas | Arquivar+silenciar+esconder a linha | — | `ocultar` (ocultar e restaurar) ✅ · `archive` ✅ · `arquivadasFora` ✅ · `chatPorNome` ✅ | ✅ manter |
| Apagar mensagens (para todos) | Apagar as suas mensagens para todos | — | `minhasMsgs` ✅ · `apagarParaTodos` ✅ (confirmado no celular: "mensagem apagada") | ✅ manter |
| Recuperar apagadas | Guarda cópia do que o contato apagou | — | `recuperarAtivo` ✅ (liga/desliga) · captura de apagada ⚪ (precisa de um contato apagando) | ✅* |
| Etiquetas | Etiquetar conversas (Business) | conta Business | `labels` ✅ (3) · `label` pôr/tirar ✅ | ✅ manter |
| Grupos só na aba Grupos | Esconde grupos fora da aba | — | `gruposSo` ✅ (desligado) · ligado ⚪ | ✅* |
| Vagas nos grupos | Vagas que faltam em cada grupo | — | `vagasGrupos` ✅ · `marcarLinhas` ✅ · `amostraLinhas` ✅ | ✅ manter |
| Pedidos de grupos | Aprovar pedidos em lote, sem duplicar | admin dos grupos | `pedidosLista` ✅ · `pedidosPlano` (prévia) ✅ · `gruposAdmin` (31) ✅ · `painelConjunto` ✅ · `duplicadosConjunto` ✅ · convites 🔧 · aprovar ⚪ | ✅ manter |
| Limpar conversas | Apagar paradas há N dias | — | `limpezaListar` ✅ · `limpezaGrupoVelhas` ✅ · apagar ⚪ | ✅* |
| Atendente IA / Memória / Escuta | Robô que responde com a IA e aprende | **chave da IA (Gemini)**; liga em Atendimento | `atendAtivo` ✅ · `historicoChat` ✅ · `conversasParaTreino` ✅ · chamada à IA ⚪ | ✅* |
| Resumo do que perdi | A IA resume as não lidas | **chave da IA** | `naoLidas` ✅ · IA ⚪ | ✅* |
| Avaliação do atendimento | Quem ficou sem resposta e tempos | — (sem IA) | `conversasParaTreino` ✅ | ✅ manter |
| Ligação → mensagem | Responde quem ligou | **Sonda do servidor ligada** (o aviso `terminate accepted_elsewhere` vem dela) | `ligacaoAtivo` ✅ · `ligacaoContexto` ✅ · ligação real ⚪ | ✅* |
| Recado com música | Recado = música do Spotify | **Client ID do Spotify + login**; módulo `WAWebTextStatusAction` | `recadoEstado` ✅ (módulo presente) · escrever o Recado ⚪ | ✅* |
| Lista de frete | Puxa a lista da planilha Google | **link do script da planilha** | não usa o WhatsApp para ler ⚪ | ⚪ |
| Central da equipe / Acesso | Dono do cliente, passar cliente | **planilha do administrador** | não usa o WhatsApp ⚪ | ⚪ |
| Backup | Cópia das configurações | — | só local ⚪ (testes unitários) | ✅ |
| Botão das apagadas | ↩ no topo da conversa | Recuperar apagadas | só tela ⚪ | ✅ |
| Tema | Claro/escuro do WhatsApp | — | `setTheme` ⚪ (recarrega a página) | ⚪ |
| Laboratório | Liga "recursos escondidos" (chaves do WhatsApp só no seu navegador) | — | `labList` ✅ · `labReset` ✅ · `labRetomar` ✅ · `labSet` ⚪ | ✅* — **não se sabe o que cada chave faz**; ver abaixo |
| Diagnóstico / mapa | Autoteste e pacote para o Claude | — | `diag` ✅ · `probe` (9 testes) ✅ · `mapa` ✅ · `inventario` ✅ · `referencias` ✅ · `explorar` ✅ · `sondaLimites` ✅ · `monitorLer` ✅ · `tetoOficial` ✅ · `restricoes` ✅ · `limitesWA` ✅ · `estadoLeitura` ✅ | ✅ manter |
| Pesquisa do código do WhatsApp | Baixar o texto das funções (`codigoWA/Ids/Lote`) | — | todos ✅ | ✅ (ferramenta de pesquisa) |
| Sonda do servidor / registros | Registrar abertura, conexões e pedidos | — | `sondaServidor` ✅ · `auditoria` ✅ | ✅ manter |

## O que NÃO foi testado (e por quê) — os 14 métodos: `baixarAudio`, `block`, `enviarConvites`, `labSet`, `limparRegistros`, `limpezaApagar`, `limpezaGrupoApagar`, `recadoLimpar`, `recadoTexto`, `recarregar`, `removeStatus`, `removerDuplicados`, `sendStatus`, `setTheme`
`sendStatus`, `removeStatus` (publicam para os seus contatos) · `block` · `setTheme`, `recarregar` (recarregam a página) · `limpezaApagar`, `limpezaGrupoApagar` (apagam de verdade, inclusive no celular) · `enviarConvites` em lote, `pedidosPlano` com `executar`, `padronizar` com dados, `removerDuplicados` (mexem em grupos/pessoas reais) · `recadoTexto`/`recadoLimpar` (mudam o Recado visível aos contatos) · `labSet` (muda chaves do WhatsApp) · `limparRegistros` · `baixarAudio` · Pix (mandaria uma chave de pagamento) · tudo que chama a IA, o Spotify, a planilha ou o administrador.

## Peso da extensão (medido)
| Parte | Tamanho |
|---|---|
| `content/main.js` (painel) | 626 KB |
| `lib/wppconnect-wa.js` (biblioteca do WhatsApp) | 550 KB |
| `page/` (ponte, sonda, guardas) | 204 KB |
| demais `lib/` + `background.js` + `registros` | ~120 KB |
| **Total que o Chrome carrega** | **~1,5 MB (527 KB compactado)** |
| `docs/` + `test/` + `tools/` + `planilha/` | ~2,9 MB (nada disso roda no Chrome) |

**Onde dá para emagrecer de verdade:** o zip entregue leva `docs`, `test`, `tools` e `planilha` (1,88 MB). Só o que roda, o zip tem **527 KB (−72%)**, sem mudar uma linha de função. Retirar funções economiza pouco: a maior parte do peso é o painel e a biblioteca do WhatsApp, que as funções usam.

## Candidatas a retirar (decisão do Johon — nenhuma está quebrada)
1. **Laboratório** (`labSet/labList/labReset/labRetomar` + catálogo de 22 chaves): funciona, mas o próprio texto diz "ainda não sabemos o que cada um faz" e só muda o seu navegador (não o servidor). Risco > benefício.
2. **Ferramentas de pesquisa** (`codigoWA/codigoIds/codigoLote`, `explorar`, `sondaLimites`): serviram para estas análises. Pesadas e só úteis ao Claude; podem sair do uso diário (ficar em modo avançado).
