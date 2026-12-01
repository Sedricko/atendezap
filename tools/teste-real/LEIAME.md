# Teste real contra o WhatsApp (só para a conta do Johon, sob pedido)

Mantém um Chrome (Playwright, já instalado no container) com a extensão carregada e **logado** na conta, e deixa rodar JavaScript na página.

1. `WA_DIR=/tmp/wasessao EXT=/home/user/atendezap python3 tools/teste-real/wa_srv.py &`  (gera `$WA_DIR/qr.png`; escanear em Aparelhos conectados)
2. `tools/teste-real/rodar_lote.sh arquivo.js [segundos]` roda o JS (copie para `$WA_DIR/`) e imprime o resultado.
3. Chamar a ponte da extensão sem a chave do painel só funciona numa CÓPIA de teste: troque `const confiavel = !!d.tk && String(d.tk) === tkOk;` por `const confiavel = true;` em `page/bridge.js` da cópia e use `EXT=` apontando para ela. **Nunca** faça isso na versão que vai ao Chrome do usuário.
4. Regras: leitura em toda a conta (só forma/contagem); escrita SÓ no contato de teste (+55 62 9343-2396, chat "Johon", LID) e o que for criado tem que ser apagado no fim; nada de status, canais, privacidade, perfil, bloqueio, ligação, grupo novo, logout.
5. Se o container reiniciar, o perfil (login) some: refazer o QR. Se `import playwright` falhar: `pip install --break-system-packages playwright==<versão do node: node -e "console.log(require('playwright/package.json').version)">`.
