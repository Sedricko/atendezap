# Plano: responder pela planilha "Cargas disponiveis" (passo 2)

Status: **combinado com o Johon em 08/11/2026**. Passo 1 (script `planilha/ZapResponder.gs`) entregue; passo 2 (app) começa quando o link do script funcionar.

## Como funciona
- **Ajustes → Fonte das Respostas:** "Regras do App" **ou** "Planilha" (um ou outro, sem misturar). As regras do app ficam guardadas.
- **Cada linha da aba Página1 com resposta = uma regra:** coluna A = palavra-chave, coluna B = resposta. Linha sem resposta (status e resumo no topo) fica de fora.
- O app **sincroniza a cada 5 min**, ao abrir e no botão "Sincronizar Agora"; guarda uma cópia e responde mesmo sem internet.
- A aba Regras mostra as linhas da planilha com 📄 (só leitura); Testar Aqui funciona nelas.

## Comparação por rota (linhas no formato "Cidade/UF para Cidade/UF")
1. Maiúsculas, acentos e **emoji** (ex.: "🚛 ") não importam.
2. **Barra, hífen, ponto, sublinhado e "|" contam como espaço.**
3. **Conectores valem igual e são opcionais:** para, pra, p/, até, x, ➔, ->, >.
4. **Estado (UF) é opcional**; sem estado, só responde se o nome da cidade não existir em dois estados na lista.
5. **Ordem importa: origem → destino.** A rota contrária não responde (só se existir linha dela).
6. **Cidade com mais de uma palavra** funciona ("aparecida de goiania", "cabo de santo agostinho").
7. **Palavras Além da Rota** (Ajustes → Fonte das Respostas → Planilha): conta só as palavras que sobram fora da rota; responde se forem **até 5** (padrão; escolhas: só a rota, até 3, até 5, até 8, qualquer tamanho). Evita responder no meio de conversa. Testar Aqui mostra "Sobraram N palavras além da rota; o limite é 5."
8. **Erro de digitação** no nome da cidade: 1 letra, só em nomes com 7+ letras.
9. **Rota com parada** ("A/UF ➔ B/UF ➔ C/UF") também vale como "A para C" (como aparece na Lista).
10. **Resposta única** (decidido pelo Johon em 08/11): rota com várias cargas manda **só a mais atual** = a de **cima** na planilha (ela lista da mais nova para a mais antiga).
11. **Rota ativa e fechada ao mesmo tempo:** vale a ativa; "indisponível" só se não houver nenhuma ativa.
12. Linhas que não são rota ("Lista", "Gerar Lista") comparam como palavra-chave normal.
13. **Rota que não está na planilha: opção "Quando Não Encontrar"** (0.4.5). Padrão **Não responder**. Em **Responder**, manda a mensagem e os anexos escolhidos
    (ex.: link do grupo), só quando a mensagem tem **duas cidades** (origem → destino), UF opcional (UF errada não vale), dentro de "Palavras Além da Rota".
    Cidades: aba **Ref_Cidades** ("Cidade (UF)", script 1.1, baixada 1× por dia) + as cidades das rotas da planilha (valem com o script 1.0).
    Não usa quando a rota existe, quando a cidade é ambígua na planilha (pede o estado) ou quando passou do limite de palavras.

14. **Textos a Ignorar** (0.4.9–0.5.2): frases prontas (ex.: o modelo do Fretebras) que não contam como palavras além da rota.
    Pode colar o modelo inteiro, apagando o que muda e deixando quebra de linha ou 2 espaços no lugar; pedaço de 1 palavra é descartado.
15. **Sem Limite com Texto Pronto** (0.5.0–0.5.2): mensagem com **todos** os pedaços de um dos Textos a Ignorar não tem limite de palavras. Um pedaço solto ("Olá, sou") não solta.
16. **Ignorar Links**: links não contam como palavras. Palavras Além da Rota ganhou 10, 15 e 20. Nada é específico do Fretebras no código (decisão do Johon).
17. **Anexo Link de Grupo** (0.4.6): convite chat.whatsapp.com, sempre com prévia (decisão do Johon, ciente de que a prévia passa por servidores da wa-js).
18. **Diagnóstico com sonda** (0.4.7–0.5.4): uma linha por mensagem recebida (conversa por apelido #xxxx, tipo, palavras, decisão e motivo);
    pausa mostra tipo e origem (computador/celular); aviso do sistema não pausa; relatório mostra as opções da planilha e as cidades conhecidas.

## Exemplos que viram teste (linha "Uberlândia/MG para Jacareí/SP")
| Mensagem | Responde? |
|---|---|
| uberlandia-mg-para-jacarei-sp | ✅ |
| Uberlandia MG pra Jacarei SP | ✅ |
| uberlandia/mg x jacarei/sp | ✅ |
| 🚛 Uberlândia/MG para Jacareí/SP | ✅ |
| Uberlândia MG ➔ Jacareí SP | ✅ |
| uberlandia jacarei | ✅ |
| Uberlândia Jacareí | ✅ |
| uberlandia mg jacarei sp | ✅ |
| tem carga uberlandia jacarei? | ✅ |
| Bom dia, tem carga de uberlândia mg para jacareí sp? (5 a mais) | ✅ |
| Boa tarde amigo, ainda tem aquela carga de uberlândia pra jacareí? (7 a mais) | ❌ |
| ontem eu fui de uberlândia pra jacareí e o trânsito tava ruim (9 a mais) | ❌ |
| uberlandai jacarei (1 letra errada, 10 letras) | ✅ |
| jacarei uberlandia / jacarei sp para uberlandia mg | ❌ (contrária) |
| uberlandia | ❌ (falta destino) |
| uberlandiajacarei | ❌ (grudado) |
