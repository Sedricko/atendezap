# AtendeZap — mapa de funções (v1.39, organizado por ASSUNTO)

Regra: **cada opção mora onde se trata do seu assunto.** Grupo está em Grupos, privacidade em Privacidade, ferramenta em Ferramentas, diagnóstico em Diagnóstico.
O que ainda não foi confirmado no WhatsApp de verdade leva a etiqueta **🧪** (na aba e em "Partes do painel"). Função nova NASCE com 🧪 e só perde a etiqueta quando o Johon confirma no WhatsApp real.

## A barra (6 ícones) e o que tem em cada um
| Ícone | Assunto | Abas |
|---|---|---|
| ⚡ **Atendimento** | responder clientes | Respostas · Aguardando · Assinatura · Atendente IA · Memória IA · Lista de frete · Resumo 🧪 |
| 👥 **Grupos** | tudo de grupos | Pedidos · Conjuntos · Ajustes (vagas e "só na aba Grupos") |
| 🧰 **Ferramentas** | ações e utilitários | Iniciar conversa · Enviar para vários · Fixadas · Contato 🧪 · Exportar 🧪 · Backup |
| 🔒 **Privacidade** | o que aparece e o que some | Ocultas · Apagar 🧪 · Recuperar 🧪 |
| 🩺 **Diagnóstico** | saúde e análise | Saúde · Limites do WhatsApp · Avaliação 🧪 · Envios à IA · Laboratório 🧪 |
| ⚙ **Configurações** | a conta e o painel | Geral: Acesso da equipe, Posição do painel, Assistente de IA (chave), Partes do painel |

A aba **Ajustes** de Grupos, a **Lista de frete** e **Limites** moravam em Configurações; foram para o seu assunto. As chaves da planilha continuam as mesmas (`vagas`, `gruposSo`, `cargas`, `cfgLimites`).

## Inventário (recurso = a linha da aba Perfis da planilha)
Grau: ✅ confirmada no seu WhatsApp (autoteste ✔ real e/ou uso real) · 🟡 confirmada pelos testes, sem relato recente seu · 🧪 em teste (falta confirmar no WhatsApp real).
| Função | Onde | Recurso | Grau |
|---|---|---|---|
| Respostas rápidas | Atendimento › Respostas | `replies` | ✅ |
| Aguardando resposta | Atendimento › Aguardando | `fila` | 🟡 |
| Assinatura | Atendimento › Assinatura | `sig` | ✅ |
| Atendente IA (robô) | Atendimento › Atendente IA / Memória IA | `atendente` / `memoria` | ✅ (pendentes dentro dele: trava de robô único, modelo reserva, chaves em projetos diferentes) |
| Transcrição de áudios | Atendente IA › Ajustes | `iaAudio` | 🧪 |
| Lista de frete | Atendimento › Lista de frete | `cargas` | ✅ |
| Pedidos de grupos / Conjuntos | Grupos › Pedidos / Conjuntos | `pedidos` / `unicos` | ✅ |
| Vagas nos grupos | Grupos › Ajustes | `vagas` | ✅ |
| Grupos só na aba Grupos | Grupos › Ajustes | `gruposSo` | ✅ (correção do "Mostrar contato" aguarda o seu retorno) |
| Iniciar conversa | Ferramentas › Iniciar conversa | `start` | ✅ |
| Enviar para vários (+ Status) | Ferramentas › Enviar para vários | `lote` | ✅ |
| Fixadas | Ferramentas › Fixadas | `pins` | ✅ |
| Exportar conversa (texto, planilha e mídia de um período) | Ferramentas › Exportar | `exportar` | 🧪 |
| Contato do cliente + aparelho provável (Android/iPhone/Web) | Ferramentas › Contato | `contato` | 🧪 (é um palpite pelo formato dos ids) |
| Escuta automática + banco de conhecimento + aprovação automática com prova | Atendimento › Memória IA | `escuta` | 🧪 |
| Resumo do que perdi (IA resume as não lidas) | Atendimento › Resumo | `resumo` | 🧪 |
| Ligação não atendida → mensagem automática | Atendimento › Aguardando (card) | `ligacao` | 🧪 (não sei se o WhatsApp Web avisa a ligação) |
| Avaliação do atendimento contra a memória (sem IA) | Diagnóstico › Avaliação | `avaliacao` | 🧪 |
| Envios à IA (o que foi mandado ao Google, já mascarado, só na memória da página; com tempo e erro de cada envio) | Diagnóstico › Envios à IA | `iaenvios` | ✅ regra simples |
| Pacote de diagnóstico .zip (relatório, mapa e o que mudou, estrutura, ambiente, erros, chamadas, IA) | Diagnóstico › Saúde › Avançado | `diagAvancado` | ✅ |
| Começar aqui (primeira configuração guiada) | Configurações › Geral (cartão no topo) | *(sempre)* | ✅ |
| Testar a memória (o robô responde as perguntas que aprendeu?) | Atendente IA › Treino | *(parte do `atendente`)* | 🧪 |
| Backup | Ferramentas › Backup | `backup` | 🟡 |
| Ocultas | Privacidade › Ocultas | `ocultas` | 🟡 |
| Apagar para todos, a qualquer tempo | Privacidade › Apagar | `apagar` | 🧪 (falta saber se o servidor aceita as antigas) |
| Recuperar apagadas | Privacidade › Recuperar | `recuperar` | 🧪 (falta o teste com um contato apagando) |
| Limpar conversas antigas (individuais por 30–360 dias parados; grupos: mensagens antigas só para você) | Privacidade › Limpar | `limpeza` | 🧪 (v1.48; regras em `lib/limpeza.js`) |
| Central da equipe (de quem é o cliente, passar cliente para um colega) | Atendimento › Equipe | `equipeCentral` | 🧪 (v1.52; planilha só com impressão digital) |
| Risco de banimento (o que o AtendeZap enviou hoje × faixas de cautela + teto do WhatsApp) | Diagnóstico › Limites | `cfgLimites` | ✅ regra simples (v1.50) |
| Sonda de limitações e Explorar o WhatsApp (mapa de todos os módulos por tema) | Diagnóstico › Limites / Laboratório › Explorar | `cfgLimites` / `lab` | 🧪 (v1.50; só leitura) |
| Monitor de limitações (o que mudou desde que você viu) e o que o WhatsApp registra | Diagnóstico › Limites | `cfgLimites` | ✅ só leitura (v1.49) |
| Funções do WhatsApp agrupadas com as dependências (um botão) | Diagnóstico › Laboratório › Funções | `lab` | 🧪 (v1.49) |
| Modo leve (vagas a cada 10 s, grupos a cada 5 min, autoteste de hora em hora) | Diagnóstico › Saúde › Desempenho / Configurações › Partes do painel | *(vem com `diag`)* | ✅ regra simples (v1.52.1) |
| Largura da lista de conversas do WhatsApp (arrastar a borda ou pelo controle) | Configurações › Posição do painel | `cfgPosicao` | 🧪 (v1.53.3) |
| Ver status em tela cheia (passar para o lado, apagar este) | Ferramentas › Enviar para vários › Meus status | `lote` | 🧪 (v1.53.0) |
| Planilha do administrador organizada sozinha (ordem das abas e colunas, Global completa, Saude limitada a `saudeDias`, versão do script no Acesso) | planilha / Configurações › Acesso da equipe | *(sempre)* | 🧪 (v1.52.2; só simulador) |
| Pacote de diagnóstico completo na planilha (aba Pacotes, de hora em hora e no botão) e aba Monitor (🔴/🟡/🟢/⚪ + e-mail) | Diagnóstico › Saúde › Avançado / planilha | `coletarSaude` + `coletarPacote` | 🧪 (v1.52.1; só simulador) |
| Desempenho ao vivo (peso, memória, chamadas mais lentas, comparação com o dia anterior) | Diagnóstico › Saúde | *(vem com `diag`)* | ✅ regra simples (v1.48) |
| Diagnóstico (+ relatório, arquivos de suporte) | Diagnóstico › Saúde | `diag` (+ `diagAvancado`) | ✅ |
| Limites do WhatsApp | Diagnóstico › Limites | `cfgLimites` | ✅ |
| Laboratório (chaves escondidas) | Diagnóstico › Laboratório | `lab` | 🧪 (1 recurso testado: "1 apareceu, 0 não") |
| Acesso da equipe | Configurações › Geral | *(sempre aparece)* | ✅ |
| Posição · Assistente de IA (chave) · Partes do painel | Configurações › Geral | `cfgPosicao` · `cfgIA` · `cfgPartes` | ✅ |

## Ainda NÃO existem (nascem com 🧪 quando forem feitas)
Alerta de contato online · quadro Kanban leve · mensagens agendadas.

## Como TIRAR o 🧪 de uma função (quando o Johon confirmar)
1. `content/main.js`: apague o `, 'teste'` da linha da função em `MODULOS`.
2. `planilha/AdminControle.gs`: apague o `[Em teste] ` da descrição em `ADM_RECURSOS`.
3. Rode `node test/util.test.js`, `node test/admin.test.js` e o smoke completo.

## Como ADICIONAR uma função nova
1. Escolha o assunto (ícone) e a aba: `HUBS` e `HUB_DE` em `content/main.js`.
2. Crie o recurso: `AZACESSO.MODULOS`/`RECURSOS` (`lib/acesso.js`), `MODULOS` (com `'teste'`), `ADM_RECURSOS` e o bloco do assunto em `ADM_GRUPOS`.
3. Rode os testes (eles conferem que painel e planilha têm a mesma lista).

## Para confirmar cada 🧪 no WhatsApp real: veja `docs/TESTE-REAL.md`.
