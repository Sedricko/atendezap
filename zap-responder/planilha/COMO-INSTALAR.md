# Como ligar a planilha ao Zap Responder (script ZapResponder.gs v1.1.0)

O script só **lê** a aba `Página1` e, uma vez por dia, a lista de cidades da aba `Ref_Cidades` (para "Quando Não Encontrar") da planilha "Cargas disponiveis" (coluna A = palavra-chave, coluna B = resposta).
Ele fica num **projeto separado**, então não mexe no script que gera a planilha.

1. Abra **script.google.com** (com a mesma conta da planilha) → **Novo projeto**. Dê o nome "Zap Responder".
2. Apague o que estiver no editor, **cole todo o conteúdo de `ZapResponder.gs`** e toque em 💾 Salvar.
3. No menu de funções (em cima), escolha **zrCriarCodigo** → **▶ Executar**.
   - Na primeira vez, o Google pede autorização: **Revisar permissões → sua conta → Avançado → Acessar Zap Responder (não seguro) → Permitir**. É o seu próprio script.
   - Embaixo, em **Registro de execução**, aparece `Código do Zap Responder: xxxxxxxxxxxxxxxx`. **Guarde esse código.**
4. **Implantar → Nova implantação** → engrenagem ⚙ → **App da Web**:
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa** (sem o código, ninguém lê nada)
   - **Implantar** → copie o **URL do app da Web** (termina em `/exec`).
5. Teste: abra no navegador `URL?codigo=SEU_CODIGO`. Deve aparecer `"ok":true` e a lista de regras.
6. No app (quando a versão com planilha chegar): **Ajustes → Fonte das Respostas → Planilha**, cole o **URL** e o **código**.

Se trocar o script depois: **Implantar → Gerenciar implantações → ✏ → Versão: Nova versão → Implantar** (o URL continua o mesmo).
