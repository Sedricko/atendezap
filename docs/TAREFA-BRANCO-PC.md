# Tarefa para o agente que roda no PC do Johon: achar por que o painel da conversa fica em BRANCO

Repositório: Sedricko/atendezap, branch `claude/affectionate-goldberg-j4z3r0` (extensão Chrome AtendeZap, v1.68.20; leia `docs/SKILL.md` seções 1 a 3 antes). Pasta local: D:\GitHub\atendezap (se não for um repositório git, faça `git clone` da branch acima em outra pasta).

## O problema
No WhatsApp Web do Chrome do Johon, ao colar um link NOVO de mapa (ex.: https://maps.app.goo.gl/...) no campo de mensagem, o painel da conversa (à direita) fica em branco e a conversa vira "Rascunho". Fatos já confirmados pelo Johon:
- só acontece com a extensão AtendeZap instalada;
- só na PRIMEIRA vez que o link carrega (a prévia aparece e depois não dá mais problema);
- trocar de conversa e voltar normaliza.
Não foi reproduzido no container (lá nenhuma conversa abre). Suspeitos: (a) embrulho da wa-js em `genMinimalLinkPreview` (`lib/wppconnect-wa.js`, desligado na 1.68.18 com `if(1)return e(...t)`); (b) ganchos de rede de `page/cedo.js` (`window.fetch`, `XMLHttpRequest`, `WebSocket`, clone das respostas); (c) overrides do Laboratório; (d) `content/main.js` (`onComposerChange`).

## O que fazer (nesta ordem)
1. Carregue a extensão da branch em chrome://extensions (modo desenvolvedor, "Carregar sem compactação") e anote a versão. Abra web.whatsapp.com já logado.
2. REPRODUZA: no contato de teste Johon (+55 62 9343-2396, o único em que se pode escrever) cole um link novo (use um link de mapa que nunca foi colado; NÃO envie a mensagem, só cole; apague o rascunho no fim). Confirme se o painel fica em branco.
3. Com o branco na tela: abra o console (F12) e anote erros (texto do erro e a pilha). Depois gere o pacote de diagnóstico da extensão e leia `marcos`: a 1.68.20 anota "painel da conversa ficou em branco" com os últimos pedidos de internet e erros.
4. FAÇA A/B, um de cada vez, repetindo o passo 2 com link novo a cada tentativa:
   - extensão desligada → branco? (confirma que é a extensão)
   - modo leitura da extensão (`window.__azLeitura`, ver `docs/SKILL.md`) → branco?
   - Laboratório: `labReset` (zera overrides) → branco?
   - comente os ganchos de rede em `page/cedo.js` (blocos fetch, XHR, WebSocket) e recarregue a extensão → branco?
   - se ainda houver, comente o embrulho de link na wa-js ou todos os `wrapModuleFunction` (lista em `lib/wrapalvos.js`).
5. Quando achar o gancho que causa, descubra o porquê (erro exato no console) e proponha a correção mínima. Rode `node test/util.test.js` e `python3 -I test/smoke.py <pasta>`; só envie à branch se passar.

## Regras (inegociáveis)
- Não leia nem mostre conteúdo de mensagens, nomes ou telefones dos clientes no relatório.
- Escreva só no contato Johon; não altere privacidade, perfil, bloqueios, chamadas, grupos nem faça logout.
- Não crie pull request. Não publique nada fora do repositório.
- Português simples; termine o relatório dizendo o que NÃO foi testado.

## Relatório pedido
Versão da extensão, se reproduziu (sim/não), resultado de cada teste A/B (branco ou normal), erros do console (texto), o trecho dos `marcos`, a causa provada ou a melhor hipótese, e o commit se houver correção.
