# Plano: procura e aceitação de palavras-chave

Status: **proposta**. Nada aqui está no código; cada item só é feito depois do "pode" do Johon, um por versão.

## Problema (teste de 08/11)

Hoje a regra responde se a palavra aparecer **em qualquer parte** da mensagem. Com a palavra-chave "lista", um texto longo que só cita "lista" no meio também recebe resposta, e nem sempre é isso que se quer.

## Ideia central: duas perguntas separadas em cada regra

1. **ONDE procurar** a palavra na mensagem.
2. **QUANTO aceitar** de diferença (variações).

| # | Opção | Escolhas (exemplo: palavra-chave "lista") | Viabilidade |
|---|---|---|---|
| 1 | **Onde Procurar** | **Mensagem igual**: "Lista" ✅, "lista!" ✅, "me manda a lista" ❌ · **Começa com**: "lista de preços" ✅, "a lista" ❌ · **Termina com**: "manda a lista" ✅ · **Mensagem curta**: em qualquer parte, mas só se a mensagem tiver até N palavras (padrão 6): "me manda a lista" ✅, texto longo ❌ · **Em qualquer parte**: como é hoje | Alta. É só lógica de texto no Motor, testável. Atenção: na reserva, a notificação pode cortar mensagens longas, então "termina com" pode falhar lá |
| 2 | **Aceitar Variações** em 3 níveis (troca a chave atual) | **Exata** · **Leves**: letras repetidas, plural com s, hífen ("listaaa", "listas", "lista-") · **Leves + 1 letra errada** (4+ letras): "lsita" ❌ (troca de posição conta 2), "lisa" ✅ | Alta. Já existe na 0.2.4 como liga/desliga; vira uma escolha de 3 |
| 3 | **Não Responder Se Tiver** (exceções) | Palavras que cancelam a regra. Ex.: exceção "espera", então "lista de espera" ❌ e "lista" ✅ | Alta. Mesma comparação, invertida |
| 4 | **Exigir Todas as Palavras** | Desligado: qualquer palavra da lista serve. Ligado: precisa ter todas. Ex.: "frete" + "valor": "valor do frete" ✅, "frete" sozinho ❌ | Alta |
| 5 | **Testar Aqui** (dentro do editor da regra) | Você escreve uma mensagem e vê ✅/❌ e o motivo (ex.: "❌ mensagem com 14 palavras, limite 6") | Alta. Não envia nada. É o que mais ajuda a entender cada opção |

## Estudo (protótipo fora do app, 08/11)

Um protótipo (feito fora do app, não fica no projeto) foi testado com 18 pares que **devem** combinar ("listas~lista", "opções~opção", "obrigada~obrigado", "orçamneto~orçamento"…) e 15 pares que **não podem** combinar ("frente~frete", "lisa~lista", "preso~preço", "caro~carro", "vista~lista"…).

| Nível de variação | Acertos | Confusões |
|---|---|---|
| Exata | 2/18 | 0/15 |
| + letras repetidas (só 3 ou mais: "diaaa") | 3/18 | 0/15 |
| + plural, feminino e diminutivo do português (listas, opções, obrigada, listinha, itens, papéis) | **12/18** | **0/15** |
| + 1 letra errada em palavras de **5+** letras | 16/18 | 5/15 (frente~frete, preso~preço, vista~lista…) |
| + 1 letra errada só em palavras de **7+** letras | **14/18** | **0/15** |

**Conclusões:**
1. O melhor equilíbrio é o **plural/feminino/diminutivo do português**: pega quase tudo sem confundir nada.
2. "1 letra errada" só é seguro em **palavras longas (7+ letras)**: orçamento, entrega, endereço. Em palavras curtas confunde muito.
3. ⚠️ **A 0.2.4 atual é arriscada.** Ela junta letras repetidas duplas (então "caro" = "carro") e aceita 1 letra errada a partir de 4 letras (então "frente" = "frete", "lisa" = "lista"). Proposta: trocar pela regra do protótipo, com a autorização do Johon.
4. Feminino só nas terminações regulares (-ado/-ada, -ido/-ida, -eiro/-eira, -oso/-osa, -or/-ora): aplicado a tudo, confundia casa/caso, conta/conto, porta/porto.
5. A troca de posição de letras ("lsita") deve contar como 1 erro (Damerau), e não 2.

## Outras possibilidades estudadas

- **Predefinições** em vez de várias chaves. Exemplo: **Rigoroso** (mensagem igual, exata), **Normal** (mensagem curta, plural/feminino), **Flexível** (qualquer parte, + erro de digitação). Cada uma pode ser ajustada depois. Isso deixa a configuração mais fácil.
- **Exemplos ao vivo nas janelinhas**, usando a palavra-chave da própria regra. Exemplo: "Mensagem igual: 'lista' ✅ · 'me manda a lista' ❌".
- **Ignorar cumprimentos no "Mensagem igual"**: "oi, lista por favor" contaria como "lista". Usa uma lista fixa de cumprimentos (oi, olá, bom dia, por favor, pfv…).
- **Abreviações de internet** (vc, pq, tb, obg, qto, orç, end…): transformar antes de comparar. Valor baixo, porque as palavras-chave costumam ser palavras normais. Fica para depois, se aparecer o caso.
- **Emoji como palavra-chave** ("👍"): hoje só funciona separado por espaço. É fácil tratar se for útil.
- **Reserva pela notificação**: mensagens longas podem chegar cortadas. É preciso testar no celular antes de confiar em "Termina com" pela reserva.

## Ordem sugerida (uma versão por item, testando no celular entre cada uma)

1. ✅ **Onde Procurar** — feito na 0.2.5 (resolve o caso "lista"). Regras antigas ficam em "Em qualquer parte", para não mudar o que já funciona.
2. ✅ **Testar Aqui** — feito na 0.2.8, para explorar as combinações sem precisar de outro celular.
3. ✅ Feito na 0.2.7 — Variações em níveis, **corrigindo a 0.2.4** conforme o estudo (plural/feminino/diminutivo; 1 letra errada só em 7+ letras).
4. ✅ Exceções — feito na 0.2.9 (com etiquetas nas duas janelinhas).
5. ✅ Exigir todas — feito na 0.2.12.

## Fora do plano (de propósito)

- Entender o **sentido** da frase (IA): é outro assunto, custa e exige chave. Só se o Johon pedir.
- Expressão regular: difícil de usar e propensa a erro. As opções acima cobrem os casos reais.
