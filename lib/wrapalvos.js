// GERADO por tools/gerar-wrapalvos.js a partir de lib/wppconnect-wa.js (43 chamadas de wrapModuleFunction). NÃO edite à mão: o teste confere.
// Carregado no mundo da página ANTES de page/pre.js. [linha, coluna, função do WhatsApp que a wa-js embrulha], em ordem de posição.
(() => {
  'use strict';
  const ALVOS = [[2,108064,"getABPropConfigValue"],[2,108439,"isCallingEnabled"],[2,108491,"isUnsupportedBrowserForWebCalling"],[2,108560,"getUnsupportedBrowserReason"],[2,108625,"isVoipDownloadEnabled"],[2,128157,"handleChatSimpleReceipt"],[2,128274,"handleGroupSimpleReceipt"],[2,128392,"handleStatusSimpleReceipt"],[2,133490,"addToLabelCollection"],[2,133597,"removeLabelFromCollection"],[2,138928,"upsertVotes"],[2,141224,"createOrUpdateReactions"],[2,193726,"getABPropConfigValue"],[2,197000,"createMsgProtobuf"],[2,197842,"encodeMaybeMediaType"],[2,197953,"mediaTypeFromProtobuf"],[2,198393,"typeAttributeFromProtobuf"],[2,199512,"createFanoutMsgStanza"],[2,200726,"encryptAndSendSenderKeyMsg"],[2,201357,"deprecatedSendStanzaAndReturnAck"],[2,201956,"getABPropConfigValue"],[2,225912,"generateVideoThumbsAndDuration"],[2,226678,"processRawSticker"],[2,226948,"uploadMedia"],[2,229796,"typeAttributeFromProtobuf"],[2,231299,"mediaTypeFromProtobuf"],[2,231410,"typeAttributeFromProtobuf"],[2,240072,"getShouldAppearInList"],[2,240631,"isFilterExcludedFromSearchTreatmentInInboxFlow"],[2,244479,"mediaTypeFromProtobuf"],[2,244879,"typeAttributeFromProtobuf"],[2,245301,"isUnreadTypeMsg"],[2,245499,"createChatRecord"],[2,245687,"isLidMigrated"],[2,245779,"getABPropConfigValue"],[2,261186,"getErrorCodeFromLogoutReason"],[2,293864,"getNumChatsPinned"],[2,319026,"updateDBForGroupAction"],[2,421953,"createMsgProtobuf"],[2,422377,"encryptAndSendMsg"],[2,422894,"getABPropConfigValue"],[2,423064,"primaryFeatureEnabled"],[2,426979,"handleSingleMsg"]];
  // inofensivos: ver tools/gerar-wrapalvos.js
  const BENIGNOS = ["isLidMigrated"];
  // pilha de um console.error("func is not a function") -> nome da função que a wa-js tentou embrulhar ('' se não der para saber).
  // 1º quadro da wa-js = dentro do wrapModuleFunction (onde o erro é impresso); 2º = a chamada que pediu o embrulho (a posição que procuramos).
  const resolver = (pilha) => {
    const q = String(pilha || '').split('\n').filter((l) => /wppconnect-wa\.js:\d+:\d+/.test(l)), m = q[1] && /wppconnect-wa\.js:(\d+):(\d+)/.exec(q[1]);
    if (!m) return '';
    const L = +m[1], C = +m[2]; let nome = '';
    for (const [l, c, n] of ALVOS) { if (l < L || (l === L && c <= C)) nome = n; else break; }
    return nome;
  };
  globalThis.AZWRAP = { ALVOS, BENIGNOS, resolver };
})();
