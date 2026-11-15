// GERADO por tools/gerar-wrapalvos.js a partir de lib/wppconnect-wa.js (44 chamadas de wrapModuleFunction). NÃO edite à mão: o teste confere.
// Carregado no mundo da página ANTES de page/pre.js. [linha, coluna, função do WhatsApp que a wa-js embrulha], em ordem de posição.
(() => {
  'use strict';
  const ALVOS = [[2,108064,"getABPropConfigValue"],[2,108439,"isCallingEnabled"],[2,108491,"isUnsupportedBrowserForWebCalling"],[2,108560,"getUnsupportedBrowserReason"],[2,108625,"isVoipDownloadEnabled"],[2,128157,"handleChatSimpleReceipt"],[2,128274,"handleGroupSimpleReceipt"],[2,128392,"handleStatusSimpleReceipt"],[2,133490,"addToLabelCollection"],[2,133597,"removeLabelFromCollection"],[2,138928,"upsertVotes"],[2,141224,"createOrUpdateReactions"],[2,193726,"getABPropConfigValue"],[2,193843,"genMinimalLinkPreview"],[2,197442,"createMsgProtobuf"],[2,198284,"encodeMaybeMediaType"],[2,198395,"mediaTypeFromProtobuf"],[2,198835,"typeAttributeFromProtobuf"],[2,199954,"createFanoutMsgStanza"],[2,201168,"encryptAndSendSenderKeyMsg"],[2,201799,"deprecatedSendStanzaAndReturnAck"],[2,202398,"getABPropConfigValue"],[2,226354,"generateVideoThumbsAndDuration"],[2,227120,"processRawSticker"],[2,227390,"uploadMedia"],[2,230238,"typeAttributeFromProtobuf"],[2,231741,"mediaTypeFromProtobuf"],[2,231852,"typeAttributeFromProtobuf"],[2,240514,"getShouldAppearInList"],[2,241073,"isFilterExcludedFromSearchTreatmentInInboxFlow"],[2,244921,"mediaTypeFromProtobuf"],[2,245321,"typeAttributeFromProtobuf"],[2,245743,"isUnreadTypeMsg"],[2,245941,"createChatRecord"],[2,246129,"isLidMigrated"],[2,246221,"getABPropConfigValue"],[2,261628,"getErrorCodeFromLogoutReason"],[2,294306,"getNumChatsPinned"],[2,319468,"updateDBForGroupAction"],[2,422395,"createMsgProtobuf"],[2,422819,"encryptAndSendMsg"],[2,423336,"getABPropConfigValue"],[2,423506,"primaryFeatureEnabled"],[2,427421,"handleSingleMsg"]];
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
