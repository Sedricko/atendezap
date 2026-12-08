# Zap Responder (app Android) — pasta zap-responder do repositório atendezap

- Origem: repositório `Sedricko/zap`, versão **0.7.42**, commit `4bae700` ("Gerar código em etapas com tempo de cada uma"), copiado em 08/12/2026.
- **Não estão aqui (de propósito):** `app/zapresponder.jks` e `app/assinatura.properties` (chave de assinatura: sem eles não sai APK que atualize por cima do instalado; guarde cópia à parte), `local.properties` (caminho do SDK) e a pasta `entrega/`.
- `planilha/ZapResponder.gs`: o ID da planilha foi trocado por `COLE_AQUI_O_ID_DA_PLANILHA`. Se usar este script (projeto separado), coloque o ID real. O script unificado (v9.6, `codigo_unificado.gs`) responde ao app sem precisar de ID.
- Compilar: `./gradlew testDebugUnitTest assembleRelease` (precisa de `local.properties` com `sdk.dir`).
- Este diretório é independente da extensão: a extensão (manifest.json na raiz) não usa nada daqui.
