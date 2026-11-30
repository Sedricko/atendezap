# Revisão função por função — 30/11/2026 (extensão 1.68.11 → 1.68.12)

Método: 4 revisões em paralelo, **só leitura do código** (nada foi executado no WhatsApp real por elas). "Visto" = lido na linha citada; "suspeita" = não confirmado.
Legenda: ✅ corrigido na 1.68.12 · ⏳ pendente (decisão ou trabalho maior).

## 1. Mensagens e envio
**Respostas rápidas** (`main.js` runReply ~537, sendReply ~606, Unir ~1149)
- ⏳ Ciclo A→B→A não é barrado (só `sub.id !== r.id`, 593); roda até `depth>3` e some em silêncio.
- ⏳ `activeChatId` com `.catch(() => S.active)` (457): se a consulta falhar, a resposta vai ao último chat conhecido.
- ⏳ Erro no meio aborta o resto sem dizer em que passo parou (604/612); "mídia não encontrada" só avisa (565): tratamento inconsistente.
- ⏳ "Parar" não vale durante "digitando/gravando" (o sleep é dentro da ponte, `bridge.js` 855-856; campo aceita até 300 s).
- ⏳ O Atendente IA chama `runReply` direto (3944/3991) e sobrescreve a barra de progresso.
- ⏳ `runReply` checa `S.sig.ativo` mas não `ligado('sig')` (558 × 699). `duplicateReply` (1175) pode gerar atalho repetido. `{nome}` vazio → "Olá !".

**Assinatura** (695-740)
- ⏳ Possível envio duplicado: espera 400 ms e, se o campo ainda tiver texto, chama `sendActive` (717).
- ⏳ Citação/menção se perdem (só texto puro).

**Iniciar conversa** (743, `bridge.js` 701)
- ⏳ `setInputText` sobrescreve o rascunho existente (706). Falha na consulta aparece como "não tem WhatsApp" (747).

**Enviar para vários** (`runLote` 1407)
- ⏳ Destinos salvos que não estão na lista exibida (apagados ou além dos 300) continuam em `lote.sel` e recebem a mensagem (1661-1700).
- ⏳ Falha parcial zera `lote.files` (1442-1444); não há "reenviar só os que falharam"; sem retomada após recarregar.
- ⏳ Sem freio após N falhas seguidas; ritmo fixo (5 s/2 s) sem variação; `+lote.intChat || 0` transforma campo vazio em zero; `call()` sem timeout.
- ⏳ A confirmação promete "como o dia fica" mas `RK.previsao` ignora `n`/`msgs` (`lib/risco.js`).
- ⏳ GIF vira documento (`fileType`); status "todos publicados" pode ser falso (`contarMeus` conta fantasmas).

**Itens especiais** (`bridge.js` 1225)
- ⏳ Enquete: tela mostra "1 escolha" mas o valor fica indefinido → sai ilimitada (1220/1228). Opções/local sem `applyVars`. `sendEspecial` sem `compatLid()`.

**Lista de frete** — ⏳ sobrescreve o texto digitado sem confirmar (1683/1759); sem trava de clique; prompt da IA só filtra `/^ERRO/` (3803).

## 2. Conversas e grupos
**Pedidos de grupos** (`bridge.js` 908-1223, `main.js` 1795-2000)
- ⏳ `grp.convites.slice(20)` descarta os que falharam (1842); exceção no meio impede `lembrarConvidados`.
- ⏳ 20 mensagens privadas a desconhecidos, pausa fixa 4 s, sem teto diário nem checagem do teto de contatos novos (1154-1165).
- ⏳ `az-limite-adicao` (localStorage) nunca expira (1031/1134). Falha de `reject` ignorada (1146). `approve` "ok" sem prova (997). Prévia ≠ execução (1810/1822).
- ⏳ Padronizar não guarda os valores anteriores (sem desfazer) nem checa se é admin.

**Ocultas** — ⏳ Restaurar sempre desarquiva e dessilencia (não lembra o estado anterior, `bridge.js` 1627); nome duplicado pode restaurar a conversa errada (`main.js` 2493/2503); "Ocultar todas" chama `garantirOcultas` completo por conversa (custo quadrático, 2521).
**Grupos só na aba Grupos** — ⏳ a troca de `getShouldAppearInList` nunca é reconferida depois de instalada (`bridge.js` 1375-1391).
**Fixadas** — ⏳ `.catch(() => {})` esconde erro (251); cache de 10 min de "sem chat" (868); `delete c.__x_pin` pode apagar o pin nativo (suspeita); chamadas sobrepostas sem lock.
**Vagas** — ⏳ `marcarLinhas` a cada 2,5 s; um só limite para todos os grupos (comunidades podem divergir).
**Etiquetas** — ⏳ lista carregada uma vez; se falhar fica `[]` e a tela diz "só no Business" (188/1230).
**Tema** — ⏳ a wa-js recarrega a página 500 ms depois de `setTheme`: interrompe aprovação/lote/robô e perde estado em memória.

## 3. Atendimento e IA
**Central da equipe / Acesso** (`lib/acesso.js`, `equipe.js`, `main.js` 4259-4375)
- ⏳ **PRIVACIDADE:** `nuvemDados` (3290) sobe quase todo o storage para a planilha do admin; `memPerfis`, `memPend`, `atendSug`, `atendEst`, `filaDispensadas` usam o id do chat (`5511…@c.us`) como chave → telefone do cliente vai para a planilha, contra a promessa de `equipe.js:2`. **Decidido pelo Johon (30/11): NÃO alterar** — o projeto é de uso privado, a cópia na planilha pode continuar levando essas chaves.
- ⏳ Cliente de quem saiu da equipe fica preso (só o dono passa o cliente, `.gs` 357-358). Revogar computador não corta quem tem convite (`.gs` 172-180). Regras só valem no navegador.
- ⏳ Token da planilha de frete na URL do GET e comparado com `===` (`AtendeZap.gs` 143); `limpar_` não cobre "IA - Conversas"/"IA - Avaliação".

**Atendente IA / Memória / Escuta**
- ⏳ Máscara (`ia.js` 33) cobre CPF/CNPJ/telefone/e-mail; não cobre nome, endereço, placa, CEP, Pix. Primeiro nome vai sem máscara (3799). Campos `origem/destino/carga/motivo` vão sem máscara para a planilha (`ia.js` 285).
- ⏳ Filtro de dado volátil roda DEPOIS da máscara (4801). `memFila` cortada em 300 sem aviso (4649). `atendPurgar` (LGPD) não cobre `memPerfis`/`memPend`. "Avisa uma vez" não guarda que já avisou (passada a pausa de 20 min, avisa de novo). Limite diário da IA com corrida entre chamadas simultâneas.

**Avaliação** — ⏳ resposta com áudio/foto/documento conta como "sem resposta" (`bridge.js` 1472 só devolve `type==='chat'`); perguntas curtas (<12 caracteres) ignoradas (`treino.js` 7); `atendEnv` guarda só 300 envios.
**Resumo** — ⏳ corta em 14 000 caracteres sem avisar (`resumo.js` 13); JSON quebrado vira "não resumiu" sem erro; `unreadCount !== 0` inclui −1.
**Aguardando resposta** — ⏳ `catch {}` mantém a lista antiga (2334): primeira falha fica em "Procurando…", falha posterior mostra "Ninguém esperando"; "ok/obrigado" conta como esperando; `filaDispensadas` nunca é podada.
**Contato do cliente** — ⏳ `aparelho.js:7`: o teste `id.length > 21` vem antes de `3EB0` → ids de 22 caracteres do WhatsApp Web viram "Android" (a regra é igual à da wa-js 4.7.1). Rótulo "Número:" mostra o id do chat (em `@lid` não é telefone).

## 4. Dados, diagnóstico e infraestrutura
**Ligação → mensagem** — ✅ `await save('ligEstado')` estava dentro de um comentário (bug meu da 1.68.7). ⏳ `decidir` não olha se o número é contato (qualquer número que ligar recebe a mensagem); `catch {}` vazio no envio; sem teto global por hora; `ult` por hash do chatId (@lid × @c.us).
**Backup** — ✅ `mergeBackup` com lista vazia colapsava a atual. ✅ logs (`gravador`, `abasLog`, `sondaSep`, `logBg`) fora do backup e da planilha. ⏳ `doBackup` marca `ultimo` sem saber se o download ocorreu; nome do arquivo em UTC; sem rotação.
**Limpar conversas** — ✅ `limpezaApagar` relê a conversa na hora e pula a que mudou. ⏳ uma confirmação cobre centenas de conversas; estrela não carregada pode ser perdida no `chat.delete` (suspeita).
**Registros / Gravador** — ✅ `registros.js` gerava JSON inválido (`"ts": #`). ✅ `ultimasChegadas`/`ultimosPedidos` do gravador estavam dentro de comentário (bug meu da 1.68.8). ⏳ o gravador escreve até 1,2 MB a cada 30 s por aba.
**Apagar para todos** — ⏳ a tela diz "a qualquer tempo" mas `minhasMsgs` lê só ~50 mensagens (`bridge.js` 1409-1431); `ok = !dep || revoked` conta como apagada a mensagem que sumiu só do store.
**Recuperar apagadas** — ⏳ segundo evento `msg_revoke` pode sobrescrever o registro bom (suspeita); fallback inline casa por HH:MM; IndexedDB sem criptografia e fora do backup.
**Exportar** — ⏳ até 600 MB em memória e CRC32 na thread da aba; cancelamento só no laço de mídia; `exportarLer` reordena a cada página.
**Recado** — ⏳ música que passa de 1 h perde o Recado (a decisão não reescreve quando o texto é igual); aviso de erro antigo fica na tela.
**Laboratório** — ⏳ override devolve o valor sem checar o tipo; bloqueio por regex no nome; modo seguro pausa só na 3ª abertura ruim; `labReset` não desfaz o embrulho.
**Sonda do servidor** — ⏳ ligada por padrão desde o `document_start`; `srvTira` não remove os embrulhos de `cedo.js`; o token `tk` viaja em `postMessage` (legível por scripts da página).
**Diagnóstico** — ⏳ `autoDiag` pode sobrescrever o que o usuário mudou durante a execução. **Sonda separada** — ⏳ `regAba` sem fila (rajadas perdem entradas); `pagina` guarda o caminho cru.

## Lição
Três dos achados mais graves eram **bugs meus**: comentário `//` no meio de uma linha com código depois (engole o resto da linha). Há agora teste estático em `test/util.test.js` ("revisão 1.68.12"). Regra: comentário sempre em linha própria ou no fim da linha, nunca antes de código.
