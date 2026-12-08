# Zap Responder (Android)

App pessoal do Johon: mantém o WhatsApp Web "por dentro" (WebView invisível) 24 h e, nas próximas fases, responde por regras.

Projeto completo (funções, algoritmo, fases): [docs/PROJETO.md](docs/PROJETO.md). Análise dos apps de referência: [docs/ANALISE-APPS-BASE.md](docs/ANALISE-APPS-BASE.md).

- Fase 0 (0.1.0): Funcionar 24h, conexão por código de 8 letras, Diagnóstico, atualização automática.
- Fase 1: regras de texto + reserva por notificação (só quando o Web cai).
- Fase 2: mídias. Fase 3: planilha. Depois: conversa com a extensão AtendeZap.

Compilar: `./gradlew testDebugUnitTest assembleRelease` (precisa de `local.properties` com `sdk.dir`).
Assinatura: `app/zapresponder.jks` + `app/assinatura.properties` ficam FORA do git (guarde cópia com você). Sempre a mesma chave, senão a atualização não instala por cima.
Atualizações: releases do repositório público `Sedricko/zap-responder-versoes` (tag `v0.2.0` com o .apk).
`app/src/main/assets/wppconnect-wa.js` é de terceiros (Apache 2.0): não editar.
