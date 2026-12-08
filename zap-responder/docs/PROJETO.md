# Zap Responder — Projeto

Versão do documento: 1.0 · 08/11/2026 · Dono: Johon · App atual: 0.3.1

Apêndice técnico: [ANALISE-APPS-BASE.md](ANALISE-APPS-BASE.md), com a análise completa do WhatAuto 4.69 e do AutoResponder para WA 5.3.2.

---

## 0. Regras de trabalho (Johon, 08/11/2026)

- **Não copiar opções de outros projetos ou apps sem autorização do Johon.** Ideias de fora entram só como **sugestão**, e só são feitas depois do "pode".
- **Desenvolver aos poucos:** um passo pequeno por vez. Cada entrega tem versão nova, a lista do que mudou, como testar e os riscos.

## 0.1 Padrão de tela e de escrita (Johon, 09/11/2026): vale para TODA opção nova

Toda opção nova usa os mesmos componentes e o mesmo jeito de escrever. Não se cria componente ou estilo novo sem autorização.

**Layout** (componentes em `Ui.kt`):
- 4 abas embaixo (Início, Regras, Conversas, Ajustes). Subtelas com `Topo`: seta de voltar, título e ação amarela em MAIÚSCULAS ("PRONTO").
- Opções agrupadas em `Secao` (título curto) e `Grupo` (cartão branco/escuro), com `Divisor` entre as linhas.
- Cada opção é uma `Linha`: ícone Material Rounded + **título curto** + **valor atual em cinza**. Seta = abre janelinha. Liga/desliga = chave na própria linha.
- **Toda opção abre na sua própria tela** (`TelaInteira`: seta, título, PRONTO; o voltar do celular faz o mesmo). Decidido pelo Johon em 09/11: "para ficar separado e melhor organizado".
  - Escolha entre opções: `TelaEscolha` (1 frase de explicação, opções em cartão com título + 1 frase; tocou, já salva). Campo extra aparece embaixo da opção marcada.
  - Texto livre: `TelaTexto` (1 frase de dica; salva ao voltar).
  - Lista de palavras ou frases: `TelaEtiquetas` (cada uma vira etiqueta; × tira, + ou Enter põe; salva a cada mudança).
- Janelinha só para **confirmar** algo sem volta ("Excluir regra?", "Limpar o registro?").
- Cores só do tema (marinho #0F2A4A, amarelo #FFC23D, verde = ok, vermelho = erro/excluir/faltando). Claro e escuro sempre funcionando.

**Escrita:**
- Português simples, sem termos técnicos.
- Títulos curtos, com Iniciais Maiúsculas e sem ponto ("Onde Procurar", "Quando Responder").
- Valor em cinza: curto, mostra o que está escolhido ("Mensagem curta (até 6 palavras)").
- Explicações: 1 frase curta, com ponto final. Sem emoji e sem exemplos com ✅/❌ dentro das opções. Exemplos detalhados ficam para o "Testar Aqui".

## 1. Visão

O Zap Responder é um app Android de uso pessoal. Ele responde sozinho às mensagens do WhatsApp (normal e Business) por **regras**: palavras ou frases-chave, horário, contato e grupo. A resposta pode ser **qualquer coisa que o WhatsApp manda**: texto, foto, vídeo, áudio, arquivo, localização, contato ou figurinha. Ele fica funcionando 24 h, mostra os próprios erros num Diagnóstico e se atualiza sozinho.

**Regra de ouro:** o app trabalha **a favor** do dono e **dentro** das regras do WhatsApp. Ele não faz disparo em massa, não manda mensagem para quem não falou primeiro e não burla os limites do WhatsApp.

## 2. Por que fazer o nosso (e não usar os apps base)

Os dois apps base funcionam do mesmo jeito: **leem a notificação e respondem pelo botão "Responder" dela.** Por isso eles têm estes limites:

| Limite dos apps base | Como o Zap Responder resolve |
|---|---|
| Só respondem **texto** | O motor principal é o **WhatsApp Web por dentro**, que manda qualquer mídia |
| Não respondem se a conversa estiver **aberta** no celular, se estiver **silenciada** ou se a notificação **não aparecer** | O WhatsApp Web recebe todas as mensagens, com ou sem notificação |
| O Android 15+ **esconde** notificações "sensíveis" | O WhatsApp Web não depende da notificação |
| Não sabem quando **você** respondeu na mão | O WhatsApp Web vê as suas mensagens, e o robô **pausa aquela conversa** sozinho |
| Nomes de contato podem ser ambíguos | O WhatsApp Web usa o **número** do contato |
| Põem propaganda nas suas respostas (versão grátis) | Nunca |
| Mandam dados para servidores deles | Nada sai do celular. A planilha é **sua** e é opcional |

O que aproveitamos deles: a **ideia de Regra única** (AutoResponder), os **tipos de comparação**, as **pausas por conversa**, as **variáveis**, o **menu numerado** (WhatAuto), o **chat de teste**, o assistente **"Não está funcionando?"** e as **estatísticas**. Aproveitamos só as ideias; nenhum código, desenho ou nome é copiado.

## 3. Arquitetura

```
┌───────────────────────── Zap Responder ─────────────────────────┐
│  Telas (Compose)   Início · Regras · Conversas · Diagnóstico · Ajustes
│        │
│  Motor de Regras (Kotlin puro, 100% testado)
│        │  decide: qual regra, qual resposta, quando, se pode
│   ┌────┴─────────────────────┐
│  Motor Web (principal)       Motor Notificação (reserva)
│  WebView invisível           NotificationListener
│  + wa-js                     só texto, só quando o Web cai
│        │
│  Banco local (SQLite do Android): regras, histórico, pausas, estatística
│  Diagnóstico (erros 24 h, monitor, contadores) · Atualização (GitHub)
│  Ponte Planilha (Apps Script, opcional) ⇄ extensão AtendeZap
└─────────────────────────────────────────────────────────────────┘
```

- **Motor Web (principal):** uma WebView escondida com o WhatsApp Web, mais a biblioteca wa-js. Ela recebe todas as mensagens (`chat.new_message`) e envia texto e mídia (`sendTextMessage`, `sendFileMessage`, localização, contato, figurinha, áudio de voz). Fica no estado "ausente", então você não aparece online por causa do app. *(Feito na Fase 0: conexão, sinal e reconexão.)*
- **Motor Notificação (reserva):** só entra quando o Web fica mais de 2 min sem sinal. Responde **apenas as regras de texto**. Os dois motores anotam a quem já responderam, para nunca responder duas vezes.
- **Motor de Regras:** código puro, sem Android, coberto por testes. Os dois motores usam o mesmo motor, então as regras se comportam igual nos dois.
- **Banco local:** usa o SQLite que já vem no Android, sem bibliotecas extras. Tabelas: `regras`, `respostas` (histórico), `execucao` (pausas e contagem por conversa e regra), `contatos` (contadores), `pendentes` (respostas com atraso).

## 4. A Regra — planejamento (só sugestões; o que existe hoje está em 9.1)

Uma regra só, com seções. A lista é **ordenada**: arrastando, você muda a prioridade, e **a primeira regra que combinar é a que responde**.

| Seção | Opções | Origem |
|---|---|---|
| **Nome e etiqueta** | nome; cor ou etiqueta; ligada ou desligada | A |
| **QUANDO a mensagem…** | **Qualquer mensagem** · **Igual a** · **Contém** (palavra inteira) · **Começa com** · **Termina com** · **Parecida com** (% de semelhança, tolera erro de digitação) · **Padrão** (`*` = qualquer coisa, `//` = "ou") · **Avançado** (expressão regular) · **Primeira mensagem** do contato (boas-vindas, repete a cada N dias) | A + W |
| | Várias palavras ou frases por regra (uma por linha). Sempre ignora maiúsculas, acentos, espaços sobrando e `?!.` | A + W |
| | Tipo da mensagem recebida: texto, foto, áudio, vídeo, documento, localização, figurinha | **novo** |
| **DE QUEM** | individuais / grupos / ambos · só contatos salvos · só **não** salvos · lista de contatos ou grupos escolhidos · lista de ignorados · etiquetas do WhatsApp Business | A + W + **novo** |
| **QUANDO (horário)** | dias da semana e faixas de horário (ex.: seg–sex 08:00–18:00) · "fora do horário" · feriados (lista) | A + **novo** |
| **RESPONDER com** | 1 a 25 respostas, **em sequência** ou **uma sorteada** | A |
| | Cada resposta pode ser: texto · foto · vídeo · áudio (como mensagem de voz) · arquivo/PDF · localização · contato · figurinha · com legenda | **novo** |
| | **Variáveis:** `{nome}` `{primeiro_nome}` `{saudacao}` (bom dia / boa tarde / boa noite) `{data}` `{hora}` `{dia_semana}` `{mensagem}` `{numero}`, mais **textos fixos seus** (ex.: `{pix}`, `{endereco}`) | A + W + **novo** |
| | Responder **citando** a mensagem (opcional) · marcar como lida · mostrar "digitando…" durante o atraso | **novo** |
| **ATRASO** | espera fixa ou aleatória (mín–máx) · aviso "resposta pendente" com **Enviar agora / Cancelar** | A |
| **REPETIÇÃO** (por conversa) | toda vez · **uma vez** · não repetir por X min/h/dias · não repetir nas próximas N mensagens · máximo de respostas por conversa | A + W |
| **FLUXO** | **menu numerado** (1️⃣ 2️⃣…, "0 = menu principal", "voltar", resposta para opção inválida) · sub-regras que só valem logo depois da regra-mãe (tempo limite) · "ir para a regra X" · **"falar com humano"**: o robô para naquela conversa e te avisa | A + W |
| **AVISOS** | me notificar quando esta regra responder · prioridade | A |
| **Origem** | 📱 criada no app · 📄 vinda da planilha (só leitura) · botão "Enviar p/ planilha" | **novo** |

### 4.1 "Quando eu assumir a conversa" (configurável, em Ajustes → Atendimento)

O app sabe que **você** assumiu porque o WhatsApp Web vê a mensagem que você mandou. Ele diferencia a sua mensagem da resposta do robô, mesmo que você mande do celular, do computador ou da extensão.

| Ajuste | Opções | Padrão |
|---|---|---|
| Pausar quando eu assumir | ligado / desligado | ligado |
| Por quanto tempo | 15 min · 30 min · 1 h · 2 h · 4 h · até o fim do dia · **até eu liberar** · personalizado | 30 min |
| O tempo conta a partir de | minha **última** mensagem (renova a cada mensagem minha) · a primeira | a última |
| O que conta como "assumir" | qualquer mensagem minha · só texto (ignora figurinha/reação) | qualquer mensagem |
| Vale para | individuais · grupos · ambos | ambos |
| Avisar quando voltar a responder | sim / não | não |
| Exceções | regras marcadas "responder mesmo assim" (ex.: fora do horário) | nenhuma |

Na aba **Conversas** aparecem as conversas pausadas, com o tempo que falta e os botões **Liberar agora** e **Pausar mais**. Você também pode pausar ou liberar uma conversa **pelo próprio WhatsApp**, mandando um comando para você mesmo, por exemplo `#pausar` e `#liberar` (opcional, configurável).

Legenda: A = ideia do AutoResponder · W = ideia do WhatAuto · **novo** = só o Zap Responder tem.

## 5. O algoritmo (passo a passo)

Para cada mensagem recebida:

1. **Chega a mensagem.** Pelo Web, chega todo tipo; pela notificação, só texto e só no modo reserva.
2. **Descartes rápidos:** é minha; é de status ou canal; é antiga (chegou enquanto o app estava desligado e tem mais de 5 min); o robô está desligado ou fora do horário geral; o contato está na lista global de ignorados.
3. **Travas de segurança, que não podem ser desligadas:**
   - **Anti-loop:** se o outro lado também é robô e já houve mais de 3 trocas automáticas em 2 min, o app para naquela conversa e avisa.
   - **Você assumiu:** se **você** mandou mensagem na mão naquela conversa, o robô pausa **só aquela conversa**, conforme os ajustes do item 4.1.
   - **"Falar com humano" ativo:** o robô fica quieto até você liberar.
   - **Teto diário por conversa** (padrão 20).
4. **Escolher a regra:** percorre a lista **na ordem**. Primeiro as sub-regras da última regra usada com aquele contato, se ainda dentro do tempo limite; depois as demais. Para cada regra, confere: ligada → tipo da mensagem → de quem → horário → repetição/pausa → **comparação do texto**. A **primeira** que passar em tudo vence.
5. **Montar a resposta:** sorteia ou sequencia as respostas e troca as variáveis.
6. **Enviar:**
   - **Modo automático:** espera o atraso (com aviso "Enviar agora / Cancelar") e envia.
   - **Modo confirmar:** te manda uma notificação com **Enviar / Editar / Ignorar**.
   - Entre uma resposta e outra da sequência, espera alguns segundos.
7. **Registrar:** grava no histórico (hora, conversa, regra, o que foi respondido), atualiza contadores e pausas e escreve no Diagnóstico se algo falhou. Se a mídia falhar, tenta mais uma vez. Se falhar de novo, manda **só o texto** e anota o erro.

Esse algoritmo vira um **conjunto de testes automáticos**. Cada caso acima tem um teste, rodado em toda versão.

## 6. Telas (o layout será definido na próxima etapa)

| Aba | O que tem |
|---|---|
| 🏠 **Início** | estado do WhatsApp (conectado/reserva/caiu) · chave geral · modo automático/confirmar · **resumo do dia** (recebidas, respondidas, contatos, tempo economizado) · pendentes para confirmar · atalho "Funcionar 24h" |
| 💬 **Regras** | lista ordenável (arrastar), busca, etiquetas, ➕ · editor por seções (item 4) · **Testar regra** |
| 🗨️ **Conversas** | histórico de respostas (filtro hoje/7/30 dias) · conversas pausadas ("você assumiu", "falar com humano") com botão **liberar** · **chat de teste**, que simula uma mensagem e mostra qual regra responderia e por quê |
| 🩺 **Diagnóstico** | erros 24 h · monitor (quedas, reconexões, reserva ativada) · contadores · **"Não está funcionando?"** (assistente passo a passo) · Funcionar 24h · Copiar/Compartilhar/Enviar p/ planilha |
| ⚙️ **Ajustes** | atendimento (horário geral, padrões de novas regras, travas) · variáveis fixas · planilha · extensão AtendeZap · backup/restaurar · bloqueio do app (digital) · tema claro/escuro · atualizações |

Extras de Android: **bloco de Configurações Rápidas** (liga/desliga), **widget** e notificação fixa com o estado.

## 7. O que NÃO vamos fazer (e por quê)

- **Propaganda ou link nas suas respostas.** Os dois apps base fazem isso na versão grátis.
- **Mensagem de "acompanhamento" automática** para quem não respondeu, disparo em massa ou lista de transmissão. É exatamente o que o anti-spam do WhatsApp pune.
- **WhatsApp modificado** (GB e similares). Arrisca banimento.
- **Atraso "para parecer humano e enganar o WhatsApp".** O atraso existe para a conversa ficar natural, e o **teto por conversa** continua valendo.
- **Desligar a trava anti-loop.**
- **Burlar a proteção do Android** que esconde notificações sensíveis. Nós só explicamos.
- **Mandar suas mensagens para servidor de terceiros.** A planilha e a IA (no futuro) só funcionam se você ligar, com **sua** chave.
- **Ver "online" escondido** ou **mensagens de visualização única.** Mesma regra do AtendeZap.

## 8. Fases de entrega

| Fase | Entrega | Pronto quando… |
|---|---|---|
| **0** ✅ 0.1.0 | Ícone, Funcionar 24h, conexão por código, Diagnóstico, atualização automática | conecta e fica 24 h com quedas recuperadas sozinho (**falta você testar**) |
| **1** ✅ 0.2.0 (falta testar no celular) | Banco local + Motor de Regras + regras de **texto** (todas as comparações, de quem, horário, repetição, variáveis, atraso, modo confirmar) + **reserva por notificação** + "você assumiu" + anti-loop + histórico + chat de teste | uma regra "contém preço" responde certo no Web e, com o Web desligado, pela notificação, sem duplicar |
| **2** 0.3 | **Mídias:** foto, vídeo, áudio de voz, arquivo, localização, contato, figurinha; respostas múltiplas e sorteadas | cada tipo enviado e recebido certo num chat de teste real |
| **3** 0.4 | **Fluxos:** menu numerado, sub-regras, "falar com humano" | menu de 3 níveis navegável, com voltar e opção inválida |
| **4** 0.5 | **Planilha:** regras 📄, envio p/ planilha, pacote de Diagnóstico de hora em hora, backup | regra criada na planilha aparece no app em até 15 min |
| **5** 0.6 | **Estatísticas** (gráficos por dia, hora e regra), bloco rápido, widget, bloqueio do app, tema escuro | — |
| **6** 0.7 | **Conversa com a extensão AtendeZap** pela planilha de administração (quem atende, regras compartilhadas, Monitor) | celular e computador não respondem a mesma mensagem duas vezes |
| Depois | IA opcional (com sua chave), webhook, fretes | — |

Cada fase sai com **número de versão novo**, lista do que mudou, como testar, riscos e o que não foi verificado.

## 9. Qualidade e segurança

- **Testes automáticos** do Motor de Regras, das comparações, das variáveis, da poda do Diagnóstico e da comparação de versão. Rodam a cada build e no GitHub Actions.
- **Assinatura única:** a chave fica fora do GitHub, com uma cópia com o Johon. Sem ela, a atualização não instala por cima.
- **Privacidade:** o relatório de Diagnóstico nunca leva mensagens, números ou contatos. O histórico fica só no celular.
- **Diagnóstico** igual ao da extensão: erros das últimas 24 h, monitor de eventos e contadores.
- `wppconnect-wa.js` é de terceiros (Apache 2.0) e não é editado.

## 9.1 O que o app faz hoje (0.2.2)

- Regra: palavras ou frases-chave ("contém", palavra inteira, sem ligar para maiúsculas/acentos) → uma resposta de texto · **Aceitar Variações** por regra (0.2.7): só a palavra exata / plural e feminino (plural, feminino regular, diminutivo, 3+ letras repetidas, hífen) / + erro de digitação (1 letra em palavras de 7+ letras) · **Onde Procurar** por regra (0.2.5): mensagem igual / começa com / termina com / mensagem curta (até N palavras) / em qualquer parte · Quando responder (sempre / no horário / fora do horário). Se duas combinarem, responde a de cima. · **Anexos** na resposta (até 10 por regra, em ordem; cada item com o seu **Esperar Antes de Enviar** (0.3.7); a mensagem vai sozinha antes): foto/vídeo, arquivo **áudio** (gravado na hora ou escolhido; como mensagem de voz, reembalado no padrão Ogg/Opus) **localização** (onde o celular está ou link do mapa, 0.3.3) ou **contato** (da agenda, 0.3.4), até 15 MB, copiado para dentro do app; texto vai como legenda; pela reserva vai só o texto · **Exigir Todas as Palavras** (0.2.12, desligado por padrão) · **Não Responder Se Tiver** (exceções, 0.2.9) · palavras e exceções como etiquetas (0.2.9) · **Testar Aqui** no editor da regra (0.2.8): diz se responderia e o motivo, sem enviar nada.
- Só conversas individuais (grupos não recebem resposta).
- Ajustes: modo automático/confirmar · quando eu assumir a conversa · horário de funcionamento · limite por conversa (padrão 20/dia) · manter WhatsApp Web 24h · reserva pela notificação · tema claro/escuro/automático.
- Travas fixas: anti-loop (3 respostas em 2 min) e nunca responder mensagens antigas.
- Conversas: lista das pausadas (Liberar / +30 min).

## 9.1.1 Planilha (0.4.0)

Ajustes → **Fonte das Respostas**: Regras do App **ou** Planilha (docs/PLANO-PLANILHA.md). Script `planilha/ZapResponder.gs`; app sincroniza a cada 5 min e guarda cópia; comparação por rota (`Rotas.kt`, testada em RotasTest); Palavras Além da Rota (padrão 5); Testar Aqui da planilha.

## 9.2 Sugestões aguardando autorização (nada disso existe no código)

Cada item só é feito depois do "pode" do Johon, um por vez, para testar e ver o resultado:
responder em grupos · outros tipos de comparação (igual, começa com…) · frequência por conversa · atraso antes de responder · várias respostas · variáveis ({nome}…) · filtros de contato · contatos ignorados · avisar quando responder · chat de teste · histórico · ordenar regras · marcar como lida / "digitando…" · menu (Fase 3) · planilha (Fase 4) · extensão AtendeZap.

## 10. Decisões que faltam (Johon)

1. Criar o repositório **público** `Sedricko/zap-responder-versoes` (atualização automática).
2. Marca e modelo do celular (ajuste "nunca suspender" da marca).
3. Autorizar o envio da **cópia da chave de assinatura**.
4. **Design:** cores (manter o marinho e amarelo do ícone?), tema escuro, navegação (barra de baixo com 5 abas, como na prévia, ou menu lateral).
5. ~~Pausa "você assumiu"~~ → **configurável** (item 4.1), decidido em 08/11. Teto: 20 por dia (padrão, muda em Ajustes). Tema: claro + escuro + automático (decidido 08/11).

## Sonda do servidor no app (0.7.11, 15/11/2026)

A mesma sonda da extensão AtendeZap (v1.58.x), portada: `assets/cedo.js` entra antes de qualquer código do WhatsApp Web (`Web.sondaDesdeAbertura`, `addDocumentStartJavaScript` do androidx.webkit) e anota marcos, `fetch`/XHR, WebSockets, workers e erros da página; `assets/sonda.js` embrulha as funções de comunicação do WhatsApp (pedidos →, chegadas ←, resposta, tempo, origem: WhatsApp / wa-js / ponte, pela pilha — os arquivos injetados levam `//# sourceURL=zap/...`) e a cada 30 s manda um resumo em texto ao app (`Ponte.sondaServidor` → `Diag.sonda`), que vai no fim do Relatório, junto com o resumo da abertura anterior da página. Telefones e ids viram apelido (#a1b2); nomes e conteúdo não saem. Opção "Sonda do Servidor" no Diagnóstico (ligada por padrão; vale na próxima abertura da página). Conferência fora do celular: `node app/src/test/js/sonda.test.js`.

Motivo (relatório de 15/11): a primeira mensagem de conversa nova chega atrasada pelo Web (minutos a mais de 1 h) e depois a conversa fica em tempo real — hipótese: o aparelho conectado não abre a primeira mensagem e pede reenvio (erro de chave). A sonda é para confirmar.

Também na 0.7.11: mensagem perdida recuperada não é respondida se o robô já respondeu a conversa depois dela (a página manda a hora `t` da mensagem).

- **0.7.19 (18/11/2026):** "surdo" mais rápido: 2 avisos do celular e 90 s sem nada pelo Web (antes 3 e 2 min) e recarga no máx. a cada 3 min (antes 5). Motivo: log de 17/11 mostrou 2–5 min de atraso do Web com erro 496 (ack de falha de decifragem).

- **0.7.20 (18/11/2026):** ponte.js cria `UserPrefs.getMeLidUserOrThrow` (usando `getMaybeMeLidUser`) quando o WhatsApp a renomeia; o wa-js 4.7.1 a chama ao enviar (erro "envio: ... is not a function" de 17/11 22:35).

- **0.7.21 (18/11/2026):** recarga por "surdo" espera 15 min (em vez de 3) depois de 2 recargas seguidas sem nenhuma mensagem chegar pelo Web (log 0.7.20: 41 min surdo, mensagens individuais só chegavam em lote "perdida, recuperada"; as notificações cobrem).

- **0.7.22 (19/11/2026):** (1) o "surdo" não recarrega por 10 min depois que o Web entrega uma mensagem ANTIGA (`Escuta.atrasada`, `Z.atrasada()` em ponte.js): está vivo, só atrasado (log 0.7.21: 70 min de atraso, recargas sem efeito); (2) ENTREGA por minuto no relatório (sonda.js `linhaTempo` → `Z.entrega` → `Diag.entrega`, sobrevive às recargas): mensagens/status/recibos, quantos "offline" (fila do servidor), atraso máximo, avisos `offline_preview`; (3) ATRASO DO WEB × NOTIFICAÇÃO por mensagem (`DoisCaminhos.aoAtraso`); (4) FORMATO DAS NOTIFICAÇÕES (só nomes de campos, atalho jid@…) para ver o que dá para extrair além do texto.

- **0.7.23 (19/11/2026):** a notificação do WhatsApp Business traz o JID da conversa em `shortcutId` (decompilado o app 2.26.45.83: `C3598GTj.A06` → `guk.A0P = jid.getRawString()` → `setShortcutId`). `Reserva` usa: `@s.whatsapp.net` = telefone da pessoa (`fone`, vale mesmo sem agenda: lista de ignorados por número) e `@g.us` = grupo (`ehGrupo`). O código do app também mostra que o aparelho principal tem fila `offline_preview`/`offline_resume` própria. Para a conversa @lid o shortcutId não traz telefone.

- **0.7.24 (19/11/2026), a partir da análise do WhatsApp Business 2.26.45.83:** (1) `Reserva` lê TODAS as mensagens da notificação (`EXTRA_MESSAGES`: texto + hora + remetente; as anteriores de outra pessoa, até 3 min, ainda não vistas) e usa o canal `group_chat_defaults` para detectar grupo; (2) "Aparecer Disponível (teste de atraso)" em Diagnóstico: `ponte.js` deixa de chamar `markUnavailable()` (hipótese: a presença `unavailable` faz o servidor enfileirar para o Web; medir com a ENTREGA por minuto); (3) a sonda registra também `peer_device_presence`; (4) migração única: Mensagens Perdidas 30 → 60 min.

- **0.7.25 (19/11/2026): opções de CONECTIVIDADE em Diagnóstico** (todas desligadas, menos a recarga, para testar UMA por vez e comparar a ENTREGA por minuto): Wi-Fi Sempre Ligado (`WifiLock`; ZapService), Prioridade da Página (`setRendererPriorityPolicy(IMPORTANT)`), Lote Maior da Fila (ponte.js `ajusteFila`: `web_offline_dynamic_batch_config` multiplicador 0.25→1.0 via `WAWebABProps.getABPropConfigValue`; experimental, o relatório diz se aplicou), Recarregar Quando o Web Ficar Surdo (ligada; desligada só anota) e Aparecer Disponível (0.7.24). Motivo: o Web atrasou até 87 min com mensagens `offline` (fila do servidor) e o relógio da página chegou a pausar 22 s. O relatório mostra o estado de cada opção.

- **0.7.26 (19/11/2026):** (1) "Ritmo da Resposta" (Ajustes › Atendimento): imediato (padrão, como sempre foi) / 2–6 s / 4–12 s antes de responder, com "digitando…" (`__zapDigitando` → `WPP.chat.markIsComposing`) e pausa variada (2–5 s) entre as mensagens; vale também pela notificação. Motivo: o app do WhatsApp Business 2.26 mostra avisos de ferramentas que mandam mensagens automáticas ("conta pode ser restringida") e o robô respondia na hora (1ª mensagem sem espera, sempre 2 s entre as seguintes). (2) Relatório: CHATS RESTRITOS (contagem por nome de campo acp/restrict nas conversas do Web): o app novo tem "chat restrito" (só o aparelho principal; os vinculados ficam restritos).

- **0.7.27 (19/11/2026), a partir do relatório 0.7.26:** (1) BUG meu das versões 0.7.22–0.7.26: `Ponte.entrega` devolvia `Result` e o Kotlin muda o NOME de métodos assim (sufixo), então `Z.entrega` não existia para a página: a ENTREGA por minuto e os AVISOS DA FILA nunca apareceram; agora devolve Unit. (2) CHATS RESTRITOS: `WPP.chat.list()` é promessa (erro `l.slice is not a function`); usa `ChatStore.getModelsArray()`. (3) O relatório mostra sempre os últimos avisos de CONECTIVIDADE (a lista de eventos só guarda 120). Leitura do relatório 0.7.26 com as opções de teste ligadas: atraso do Web × notificação 0–12 s na maior parte do dia (mediana 140 s só pelo começo da manhã: 130–290 s logo depois de reiniciar), contra até 87 min em 18/11.

- **0.7.28 (19/11/2026): RESPOSTA EM DOBRO (bug meu da 0.7.24).** Depois de ler as mensagens ANTERIORES da notificação, a mesma mensagem entrava duas vezes: a "última" era marcada como vista com o texto de EXTRA_TEXT e a "anterior" era conferida com o texto do pacote (formatação/emoji/corte diferentes) → não casava → entrava de novo pela MESMA via (o `DoisCaminhos` só compara vias diferentes) → duas respostas iguais (19/11 12:55 e 13:00, mesmo `Ref:`). Agora a chave de "visto" é `chat|hora da mensagem` nos dois lugares. Rede de segurança: `Atendente.repetidoAgora` — a mesma resposta (textos+anexos) para a mesma conversa em menos de 20 s não sai de novo (contador "resposta idêntica em menos de 20 s").

- **0.7.29 (20/11/2026):** `compatLid()` em ponte.js (substitui o da 0.7.20, que dependia de `getMaybeMeLidUser`, inexistente no WhatsApp 2.3000.1055414421): procura getEnforceCurrentLid / getCurrentLid / getMaybeMeLidUser… nas funções do WhatsApp e na UserPrefs, CONFERE que devolve @lid, roda a cada 3 s e antes de cada envio; o evento "compat" no relatório diz qual usou (ou quais tentou).

- **0.7.30 (20/11/2026): CURADOR de funções** (o mesmo da extensão 1.62.11; `compatLid()` em ponte.js agora cobre os 102 pares Objeto.método que a wa-js chama, conferidos contra wppconnect-wa.js do app): procura substituto no mesmo objeto e em `WPP.whatsapp.functions`, confere chamando (getter sem argumento), instala; evento "curador" no relatório (curou / sem substituto). Roda a cada 3 s e antes de cada envio.

- **0.7.31 (20/11/2026): resposta em dobro por troca de título.** Relatório 0.7.28: o título da MESMA conversa mudou de número para nome da agenda no meio do atendimento; a chave de "já vi esta mensagem" usava o título (`n:$titulo`), então a mensagem já respondida voltou como "anterior" na notificação seguinte e foi respondida de novo (2 fretes iguais no mesmo chat, 10 s depois). Agora a chave é o identificador da conversa (atalho da notificação) quando existe (`Reserva.idConv`), e a trava de resposta idêntica (`Atendente.conta`) usa o telefone do atalho quando não há conversa do Web. Não verificado: conversas `@lid` (sem telefone no atalho) continuam usando o título.

- **0.7.32 (20/11/2026): estado do aparelho × entrega do Web.** Relatório 0.7.31: o Web entregou TUDO pela fila do servidor o dia inteiro (0 mensagens ao vivo, atraso até 169 min, `offline_preview` de ~2.000–3.000 itens, 70% recibos), enquanto de manhã (08:25–08:52, relatório 0.7.28) chegava ao vivo; a resposta saiu em tempo pela notificação (35 respostas, sem dobro: a correção da 0.7.31 funcionou). "Chats restritos" agora lê 731 conversas: só `isAnnounceGrpRestrict` (5 grupos só-admin); `acp2Setting` existe mas nenhuma conversa o liga → hipótese de chat restrito DESCARTADA. Novo: a cada 20 s o app anota tela acesa/apagada, Doze, poupança, carregando e Wi-Fi com/sem internet (`Diag.aparelho`) e o relatório traz `POR HORA: APARELHO × ENTREGA DO WEB` e o estado em cada linha da ENTREGA. Objetivo: provar ou descartar Doze/tela apagada/Wi-Fi como causa da fila. Não verificado: nada disso muda o comportamento, só mede.

- **0.7.33 (20/11/2026): curador do app igual ao da extensão.** Relatório 0.7.32: o curador do app tinha curado `UserPrefs.getMe<-funcoes.getIsMe` (função COM argumento, instalada sem conferir) — o mesmo defeito que quebrava o envio de contato na extensão (`reading 'isLid'`). Agora só instala getter SEM argumento conferido chamando, não troca número por LID e aceita função de mesmo nome em `funcoes`. Mesmo relatório: o app foi reinstalado/desconectado e o Johon refez o pareamento por código (`link_code_companion_reg` → `stream:error 515` = reinício normal depois de parear); `Acesso às notificações` ficou ✗ e `reserva: sem acesso` (a notificação NÃO está ouvindo até reativar). A tabela "Por hora" da 0.7.32 só começa a encher depois de horas de uso.

- **0.7.34 (20/11/2026): por que o login do Web cai.** Relatório 0.7.33 (20/11 17:32–17:47): o Web perdeu o login 3× (17:36, 17:40:57 — 3 min depois de parear —, 17:45 logo depois de instalar a 0.7.33 por cima) e o Johon refez o pareamento por código a cada vez. Sem prova da causa: a sonda da página só guarda a ÚLTIMA abertura, então o que o servidor disse antes de cada queda se perdeu. Pelo código público do WhatsApp Web (`WAWebHandleStreamError`): `stream:error > conflict[type=replaced]` = a mesma sessão foi aberta em outro lugar; `conflict[type=device_removed]` (ou conflict sem tipo conhecido) = aparelho removido em "Dispositivos conectados" do celular; `code=515/516` = reinício normal. Agora essas falas do servidor (`stream:error`, `failure`, `conflict`, `device_removed`, remoção de aparelho, `type=devices`) vão para os EVENTOS (`login-servidor`), que sobrevivem às recargas. Não há limpeza de dados do WebView no app (conferido: nenhum `deleteAllData`/`removeAllCookies`/`clearCache`).

- **0.7.35 (20/11/2026): a sonda do app passa a fazer o que a da extensão faz.** (1) INVENTÁRIO do WhatsApp Web (`ponte.js › inventario`, a cada 30 min e 25 s depois de abrir): todas as chaves do servidor (AB props), os LIMITES que ele informa (chaves numéricas de limite) e as funções internas; compara com a leitura anterior (arquivo `inventario.json` no app, sobrevive a recargas e atualizações) e mostra no relatório "MUDOU desde a leitura anterior" (chaves novas/sumidas/valores, funções novas/sumidas) + evento `mudou no WhatsApp`. (2) HISTÓRICO das aberturas da página em arquivo (`aberturas.log`, últimas ~150 mil letras): o relatório traz "ABERTURAS ANTERIORES" (antes só a última). (3) falas do servidor sobre a sessão já vão para `login-servidor` (0.7.34). Teste: `node app/src/test/js/inventario.test.js`. Não verificado no celular; o inventário só aparece depois de ~25 s com a página pronta.

- **0.7.36 (20/11/2026): os dados do login sobrevivem à atualização?** Relatório 0.7.35 (18:00): de novo `get_country_code` / `link_code_companion_reg` logo depois de instalar a versão nova (serviço iniciado 18:00:12) — o login caiu em TODA instalação por cima (17:32, 17:45, 18:00). A lista de eventos começava às 18:00:33 e os contadores vieram vazios (provável "Limpar Registro" antes do teste), então a fala do servidor sobre a queda não apareceu. Novo evento `dados do WhatsApp` (ao iniciar o serviço e ao perder o login): tamanho e "mexido há N min" de IndexedDB / Local Storage / Cookies do WebView + versão do app, data da instalação e da última atualização. Se os dados estiverem lá e o WhatsApp pedir pareamento: problema do WhatsApp/da sessão; se sumirem: problema do app/aparelho (ex.: instalação feita desinstalando antes). Não verificado no celular.

- **0.7.37 (20/11/2026): CAUSA do login que cai depois de instalar versão nova + guarda.** Relatório 0.7.36 (18:06): ao iniciar o serviço havia 42 MB de IndexedDB (os dados SOBREVIVERAM à atualização) e 22 s depois a PRÓPRIA página do WhatsApp Web mandou `iq xmlns=md > remove-companion-device[reason=unknown_companion]` (aparece em ABERTURAS ANTERIORES) e apagou o login (IndexedDB 42 MB → 26 KB). Pelo código público (`WAWebInitFromStorage`): no boot ele lê `getLastMobilePlatform()` = `userPrefsIdb.get(MOBILE_PLATFORM)`, que devolve NULL enquanto `loadedUserPrefs == null` (preferências do IndexedDB ainda carregando: log "called before init"); com null chama `Socket.logout('unknown_companion')`. Hipótese: corrida de carregamento na primeira abertura a frio depois da atualização (banco de 42 MB + Service Worker de 27 MB). Guarda (`ponte.js › guardarLogout`): envolve `WPP.whatsapp.Socket.logout`; para `unknown_companion` espera `userPrefsIdb.init()` (até 8 s) e confere de novo `getLastMobilePlatform()`: se EXISTE → falso alarme, não desconecta e recarrega a página (no máx. 3× em 10 min); se não existe → deixa desconectar (caso real). Eventos `login:` no relatório. Teste: `node app/src/test/js/guarda.test.js`. NÃO verificado no celular; se a guarda cancelar e a página recarregar em laço, o limite de 3 evita insistir. O celular mostra "3 de 4 dispositivos" (2 Chrome + Zapresponde): limite de 4 aparelhos vinculados.

- **0.7.38 (20/11/2026): mensagem sem resposta e SEM registro.** Relatório 0.7.37 (18:44): um frete de motorista novo (texto longo com links, número fora da agenda, mesma rota da linha 14 que o robô respondeu 18:04 e 18:16) não foi respondido e não aparece em NENHUM evento (nem "recebida", nem "não respondeu"). A Web entregou 17 mensagens naquele minuto (ao vivo, tela acesa) e a notificação-formato é o normal (`jid@lid`, canal individual) → o app a descartou ANTES de decidir, em um dos retornos silenciosos de `Reserva.onNotificationPosted` (notificação-resumo, sem título, sem texto, sem botão Responder) ou o texto chegou truncado. Agora cada um desses descartes conta em Contadores e, o de "sem botão Responder", gera evento `notificação ignorada` (palavras, canal, tipo de atalho; nunca o texto). Não verificado: qual foi o caso do 18:44 (a informação não existia).

- **0.7.39 (21/11/2026): compartilhar relatório falhava.** O relatório (inventário + aberturas anteriores + 300 minutos de entrega + eventos) passou de ~140 mil letras e o botão "Compartilhar Relatório" mandava tudo em `EXTRA_TEXT`, que estoura o limite do Android (Binder) e falha em silêncio (o Johon teve que colar o texto na conversa). Agora vai como ARQUIVO `.txt` (`FileProvider`, pasta `cache/relatorio`, autoridade `<pacote>.arquivos`); "Copiar" avisa se for grande demais. Relatório de 21/11 00:33 (0.7.38): sessão do Web estável por 5,5 h (19:02–00:33, sem queda de login); das 20:40 em diante TODAS as mensagens do Web chegaram ao vivo, inclusive 1 h 35 min (20:08–21:43) com tela apagada e celular FORA da tomada e `doze 0` → tela apagada/bateria não explicam o atraso do Web (hipótese Doze enfraquecida); as rajadas de fila (19:03–20:38) coincidem com recargas por "surdo" no começo da noite. A mensagem das 18:44 (sem registro) é anterior à 0.7.38; os descartes novos só aparecem a partir daí (4 "sem botão Responder": 3 de grupo, 1 de pedidos de entrada).

- **0.7.40 (21/11/2026): pausas do JavaScript por minuto.** Relatório 21/11 18:31 (0.7.39), 18 h de uso: sessão do Web estável (ligado desde 00:41, sem queda de login), mas de DIA a entrega é em lotes atrasados (mediana 375 s, máx. 3274 s; 28 recargas por surdo; 35–100 mensagens na fila a cada recarga) e de madrugada é ao vivo (01–07h, 0 fila). Doze NÃO explica sozinho: horas de fila com `doze 0` (09–13h: 405/264/256/85/70 na fila) e minutos de Doze sem fila. Dado novo: pausas do temporizador da página (acima de 3 s) — 18 em 37 min de dia contra 19 em 5 h de madrugada (maior 19 s) → a página parece ficar sem CPU de dia. Agora cada pausa vai por MINUTO (`pn`/`pm`) na linha da ENTREGA e a tabela POR HORA traz `pausas do JS acima de 3 s` para cruzar com a fila. Hipótese a testar: CPU/prioridade do renderizador do WebView (outros apps de dia). Não verificado no celular.

- **0.7.41 (27/11/2026): "Gerar código" deixa de falhar em silêncio.** Relatório 27/11 12:13 (0.7.40): Web sem login desde 23/11 11:24 (`device_removed`); só apareceu `link_code_companion_reg stage=get_country_code` (origem: tela do próprio WhatsApp) e nunca o `companion_hello` que devolve o código; ERROS 0. `ponte.js › __zapCodigo`: evento `codigo` por etapa (pedido, pronto, função existe, autenticado, tempo), prazo de 25 s e `Z.codigoErro(motivo)`; o botão (ConectarActivity) avisa se a ponte não carregou e mostra o motivo em vermelho; os 30 s do botão agora também geram mensagem. Teste `app/src/test/js/codigo.test.js` (sucesso, recusa, função ausente, página muda). Não corrige a causa (sockets: `/ws/chat` fecha na hora e `:5222` dura ~3,5 min com 1006, regular; hipótese de rede/VPN/DNS), só mostra o motivo. Não testado em celular.

- **0.7.42 (28/11/2026): "Gerar código" em etapas.** Código do WhatsApp (nov/2026): `startAltLinkingFlow` = (1) `initializeAltDeviceLinking` (chave ADV no IndexedDB), (2) `companionHello` (criptografia), (3) `sendCompanionHello` (pedido `stage=companion_hello`). O `get_country_code` do relatório de 27/11 vem da TELA do WhatsApp, não da nossa chamada: a nossa nunca chegou ao passo 3. `ponte.js › __zapCodigo` chama a etapa 1 sozinha e registra o tempo de cada etapa (evento `codigo`), com prazo de 25 s. Teste atualizado em `codigo.test.js`. Não testado em celular.
