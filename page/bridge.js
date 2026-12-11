// Roda no contexto da página (MAIN world), ao lado da wa-js (WPP).
// Recebe pedidos do content script via postMessage e executa só os métodos abaixo.
(() => {
  // Janela extra do WhatsApp (ligação em "Mover para nova janela"): foi aberta pela janela principal.
  // Lá não tem lista de conversas nem a wa-js funciona: a extensão não faz nada.
  try { if (window.opener && window.opener.location.host === location.host) return; } catch {}
  if (window.__azBridge) return;
  window.__azBridge = true;

  const post = (msg) => window.postMessage({ __az: 1, ...msg }, location.origin);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Na wa-js 4.7.1 isBusiness fica em WPP.profile (não em WPP.conn)
  const isBiz = () => { try { return !!(WPP.profile?.isBusiness || WPP.conn?.isBusiness)?.(); } catch { return null; } };
  // Função interna do WhatsApp que apaga (revoga) um status. A wa-js 4.7.1 procura o módulo "WAWebRevokeStatusAction";
  // no WhatsApp 2.3000.1050579926 ele se chama "WAWebDeleteStatusAction" (achado pelo mapa do Johon).
  // Ordem: função conhecida da wa-js -> nomes conhecidos -> módulos de AÇÃO com status+delete/revoke no nome
  // (ignora WASmaxIn*/WASmaxOut*, que só leem/montam pacotes, e Newsletter). Só guarda quando acha.
  let revokeAchado = null;
  const moduleIds = () => Object.keys(WPP.loader?.moduleRequire?.m || {});
  // WAWebDeleteStatusAction NÃO serve: só tem clearStatusForRemovedContact/deleteStatusForContact (limpa status de contatos).
  const NOMES_APAGAR = ['WAWebRevokeStatusAction'];
  const EXPORTS_APAGAR = ['sendStatusRevokeMsgAction', 'deleteStatusAction', 'sendStatusDeleteMsgAction', 'revokeStatusAction', 'deleteStatus', 'revokeStatus', 'default'];
  const candidatosApagar = () => {
    const ids = moduleIds();
    const pareceAcao = (i) => /^WAWeb/.test(i) && /Status/.test(i) && /(Delete|Revoke)/.test(i) && /Action$/.test(i) && !/Newsletter|Wam|Enum/.test(i);
    return [...NOMES_APAGAR.filter((n) => ids.includes(n)), ...ids.filter((i) => pareceAcao(i) && !NOMES_APAGAR.includes(i))];
  };
  const funcCache = { v: null, t: 0 };   // v1.62.5: leitura das funções dos módulos a cada 6 h, não a cada autoteste
  const loadMod = (id) => { try { return WPP.loader.loadModule(id); } catch { return null; } };
  // v1.68.15 (teste ao vivo de 1/12 com o WhatsApp 2.3000.1056633114): `WPP.group.getInviteCode` QUEBROU nas wa-js 4.7.1 e 4.8.5 ("Cannot read properties of undefined (reading 'iAmAdmin')" dentro de fetchMexGroupInviteCode: o WhatsApp mudou o argumento).
  // O WhatsApp guarda o código em `chat.groupMetadata.inviteCode`; a própria função dele `WAWebGroupInviteAction.queryGroupInviteCode(groupMetadata)` o atualiza (leitura, não revoga). Usa isso; a wa-js fica de reserva.
  const codigoDoGrupo = async (g) => {
    try {
      let c = WPP.whatsapp.ChatStore.get(g); if (!c) c = await WPP.chat.find(g);
      const gm = c && c.groupMetadata; let M = loadMod('WAWebGroupInviteAction');
      if (!M && gm && !gm.inviteCode) for (let i = 0; i < 6 && !M; i++) { await new Promise((r) => setTimeout(r, 500)); M = loadMod('WAWebGroupInviteAction'); }   // logo depois de abrir a página o módulo ainda não carregou e o grupo ainda não tem código (a 1ª chamada falhava)
      if (gm && typeof M?.queryGroupInviteCode === 'function') { try { await M.queryGroupInviteCode(gm); } catch { /* usa o que já estava guardado */ } }
      if (gm && gm.inviteCode) return String(gm.inviteCode);
    } catch { /* tenta a wa-js */ }
    return WPP.group.getInviteCode(g);
  };
  // Funções de REVOGAR STATUS em qualquer módulo de revogar/status (só nomes; nenhuma é chamada aqui). Ordem: nome mais parecido primeiro.
  const buscaRevokeStatus = () => {
    const out = [], ids = moduleIds().filter((i) => /^WAWeb/.test(i) && (/Revoke/.test(i) || /Status/.test(i) && /(Action|Actions|Utils)$/.test(i)) && !/Newsletter|Wam|Enum|Parse|Format|Render|Metric|Proto|Smax|\.react$|Coex|Orphan|Associated|Addon|Privacy|Contact/.test(i));
    for (const id of ids) { const m = loadMod(id); if (!m || typeof m !== 'object') continue;
      for (const k of Object.keys(m)) if (typeof m[k] === 'function' && /revok/i.test(k) && /status/i.test(k) && !/contact|newsletter|decrypt/i.test(k)) out.push({ id, k }); }
    return out.sort((a, b) => (/^send/i.test(b.k) ? 1 : 0) - (/^send/i.test(a.k) ? 1 : 0));
  };
  const findRevoke = () => {
    if (revokeAchado) return revokeAchado;
    const conhecido = WPP.whatsapp?.functions?.revokeStatus;
    if (typeof conhecido === 'function') return (revokeAchado = { fn: conhecido, onde: 'functions.revokeStatus' });
    for (const id of candidatosApagar()) {
      const m = loadMod(id);
      if (!m) continue;
      // só exports de REVOGAR (apagar para todos); nada de "Contact" (limpeza local de status de contatos)
      const k = [...EXPORTS_APAGAR, ...Object.keys(m)].find((n) => typeof m[n] === 'function' && /revoke|^default$/i.test(n) && !/contact/i.test(n));
      if (k) return (revokeAchado = { fn: m[k], onde: `${id}.${k}` });
    }
    const achado = buscaRevokeStatus()[0];   // v1.52.7: o WhatsApp 2.3000.1053579369 tirou o "sendStatusRevokeMsgAction" que a wa-js usa: procura o novo nome
    if (achado) { const m = loadMod(achado.id); if (typeof m?.[achado.k] === 'function') return (revokeAchado = { fn: m[achado.k], onde: `${achado.id}.${achado.k}` }); }
    return null;
  };
  // Para o relatório/mapa: módulos candidatos e o que cada um exporta
  const revokeCandidatos = () => candidatosApagar().slice(0, 10).map((id) => {
    const m = loadMod(id);
    return id + (m ? ' {' + Object.keys(m).filter((k) => typeof m[k] === 'function').join(', ') + '}' : ' (não carregou)');
  });
  // Chaves de recurso (testes A/B) do WhatsApp: nome + valor atual. Só leitura.
  const recursosInternos = () => {
    try {
      return (WPP.conn.getABProps?.() || []).map((p) => {
        const v = p.configValue ?? p.value;
        return { nome: p.name || String(p.configCode), valor: typeof v === 'object' ? JSON.stringify(v) : v };
      }).sort((a, b) => String(a.nome).localeCompare(String(b.nome)));
    } catch (e) { return [{ erro: e?.message || String(e) }]; }
  };
  // v1.14.1: chave nova (zera o que foi "aprendido" antes: o caminho WPP.chat.deleteMessage podia só apagar de DENTRO do navegador
  // e o status voltava ao recarregar). Lápides: ids que o Johon apagou, para marcar "↩ voltou" se o WhatsApp recriar.
  const VIA = 'az-apagar-status-2', TOMB = 'az-status-apagados';
  const viaSalva = () => { try { return localStorage.getItem(VIA); } catch { return null; } };
  const lerTomb = () => {
    try { const o = JSON.parse(localStorage.getItem(TOMB) || '{}') || {}; const lim = Date.now() - 3 * 86400000; for (const k of Object.keys(o)) if (!(o[k].t > lim)) delete o[k]; return o; } catch { return {}; }
  };
  const marcarApagado = (id, ok = null) => { try { const o = lerTomb(); o[id] = { t: Date.now(), n: (o[id]?.n || 0) + 1, ok }; localStorage.setItem(TOMB, JSON.stringify(o)); } catch { /* sem storage */ } };
  // v1.55.5 (Johon: "ele poderia mesmo era checar se foi apagado"): o celular não pode ser consultado daqui, mas o servidor do WhatsApp responde ao pedido de apagar.
  // true = o servidor aceitou (aí o status sai do celular e dos contatos) · false = recusou · null = este caminho não devolve a resposta.
  const revogouMesmo = (ret) => {
    const r = ret && typeof ret === 'object' ? (ret.messageSendResult ?? ret.result ?? null) : null;
    window.__azRevRet = { tipo: typeof ret, chaves: ret && typeof ret === 'object' ? Object.keys(ret).slice(0, 8) : [], resultado: r == null ? null : String(r).slice(0, 20) };   // só para o mapa (sem dados)
    if (r == null) return null;
    const OK = loadMod('WAWebSendMsgResultAction')?.SendMsgResult?.OK ?? 'OK';
    return r === OK || String(r).toUpperCase() === 'OK';
  };
  const esperaVolta = () => (typeof window.__azEsperaVolta === 'number' ? window.__azEsperaVolta : 3000); // gancho de teste; padrão 3 s
  const PAUSA_ADD = 'az-pausa-adicionar', NIVEL_ADD = 'az-pausa-nivel', PAUSAS_MIN = [30, 120, 360, 1440];   // 1ª vez 30 min; se o WhatsApp insistir, 2 h, 6 h e 24 h   // v1.54.8: até quando não adicionar ninguém em grupo (o WhatsApp respondeu rate-overlimit)
  const naoPersistiu = new Set(); // caminhos que "apagaram" mas o status voltou sozinho: ficam por último
  // Outras funções de revogar/apagar que os módulos de status do WhatsApp exportam (descobertas em tempo de execução)
  const MODS_STATUS = ['WAWebSendStatusMsgAction', 'WAWebStatusPostingUtils', 'WAWebStatusCollection', 'WAWebResendStatusMsg', 'WAWebPostSendStatusFailure'];
  const extrasApagar = () => {
    const out = [];
    for (const id of MODS_STATUS) {
      const m = loadMod(id); if (!m) continue;
      for (const k of Object.keys(m)) if (typeof m[k] === 'function' && /revoke|delet|remov/i.test(k) && !/contact/i.test(k)) out.push({ id, k, fn: m[k] });
    }
    return out;
  };
  // só para o mapa: o que os módulos de status exportam (nomes de funções, nunca dados)
  const statusExports = () => {
    const out = {};
    const ids = [...new Set([...MODS_STATUS, ...moduleIds().filter((i) => /^WAWeb/.test(i) && /Status/.test(i) && /(Action|Utils|Msg|Collection|Store|Job)$/.test(i) && !/Wam|Enum|Newsletter|Smax|Usync|Privacy|Mute|Poster|Impression|Download|Thumbnail|Sync|Reaction|Text/.test(i))])].slice(0, 30);
    for (const id of ids) { const m = loadMod(id); if (m) out[id] = Object.keys(m).filter((k) => typeof m[k] === 'function').slice(0, 25); }
    return out;
  };
  // Caminhos para apagar (revogar) um status meu, do mais específico ao mais genérico.
  const metodosApagar = async (mine) => {
    const out = [];
    const r = findRevoke();
    if (r) out.push({ nome: r.onde, fn: (msg) => r.fn(mine, msg) });
    // função do próprio WhatsApp (aparece no mapa como "removeStatusMessage"): tentamos com os argumentos mais prováveis
    const Cmd = WPP.whatsapp?.Cmd;
    let chatStatus = null;
    try { chatStatus = WPP.whatsapp.ChatStore?.get?.('status@broadcast') || (await WPP.chat.find('status@broadcast').catch(() => null)); } catch {}
    // v1.54.7: no WhatsApp 2.3000.1054… o revogar de qualquer mensagem mora em WAWebRevokeMsgAction.sendRevoke (pacote de 11/11: os outros caminhos "chamam" e o status fica)
    const rma = loadMod('WAWebRevokeMsgAction');
    if (chatStatus && typeof rma?.sendRevoke === 'function') out.push({ nome: 'WAWebRevokeMsgAction.sendRevoke', fn: (msg) => rma.sendRevoke({ type: 'message', data: msg }, 'Sender', true) });   // v1.55.3: pelo código do WhatsApp (pacote de 13/11): sendRevoke(registro {type, data}, tipo, clearMedia, viewMode). O tipo 'Sender' NÃO foi confirmado
    // (o caminho "Cmd.sendRevokeMsgs(meu StatusV3)" saiu na v1.54.7: falhava sempre com "reading 'sendRevokeMsgs'")
    if (chatStatus && typeof Cmd?.sendRevokeMsgs === 'function') out.push({ nome: 'Cmd.sendRevokeMsgs(chat status@broadcast)', fn: (msg) => Cmd.sendRevokeMsgs(chatStatus, { type: 'message', list: [msg] }, { clearMedia: true }) });
    for (const x of extrasApagar()) out.push({ nome: `${x.id}.${x.k}`, fn: (msg) => x.fn(msg) });
    // caminho oficial da wa-js para "apagar para todos" (busca a mensagem e a conversa por conta própria)
    out.push({ nome: 'WPP.chat.deleteMessage', fn: (msg) => WPP.chat.deleteMessage('status@broadcast', msg.id._serialized, true, true) });
    out.push({ nome: 'WPP.status.remove', fn: (msg) => WPP.status.remove(msg.id._serialized) });
    // POR ÚLTIMO: removeStatusMessage espera uma LISTA (com 1 item dava "e is not iterable") e pode só tirar da SUA tela. O nome começa com "local?" para o painel avisar.
    const rsm = WPP.whatsapp?.functions?.removeStatusMessage;
    if (typeof rsm === 'function') out.push({ nome: 'local? functions.removeStatusMessage([msg])', fn: (msg) => rsm([msg]) });
    return out;
  };
  // ===== Laboratório: ligar/desligar chaves de recurso (A/B) do WhatsApp, só neste navegador =====
  // Mesmo mecanismo da wa-js: troca as funções getABProp* do módulo WAWebABProps por uma versão que,
  // para as chaves alteradas, devolve o valor escolhido. Guardado no localStorage do WhatsApp.
  // Modo seguro: se o WhatsApp não chegou a ficar pronto na abertura anterior com chaves alteradas, pausa tudo.
  const LAB = 'az-lab', LAB_BOOT = 'az-lab-boot', LAB_PAUSA = 'az-lab-pausado';
  const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} }, del: (k) => { try { localStorage.removeItem(k); } catch {} } };
  let labOverrides = {};
  try { labOverrides = JSON.parse(ls.get(LAB) || '{}') || {}; } catch { labOverrides = {}; }
  // LAB_BOOT = quantas aberturas seguidas não chegaram a "pronto". Uma só acontece à toa (recarregou no meio,
  // atualizou a extensão, WhatsApp aberto em outra aba); pausa só na 2ª seguida.
  let falhas = parseInt(ls.get(LAB_BOOT), 10) || 0;
  if (falhas > 100) falhas = 1; // versões antigas guardavam a hora aqui
  if (falhas >= 2 && Object.keys(labOverrides).length && !ls.get(LAB_PAUSA)) ls.set(LAB_PAUSA, 'modo seguro: o WhatsApp não terminou de carregar 2 vezes seguidas');
  ls.set(LAB_BOOT, String(falhas + 1));
  const labPausado = () => ls.get(LAB_PAUSA);
  let labInstalado = false;
  const instalarLab = () => {
    if (labInstalado) return true;
    let m = null;
    try { m = WPP?.loader?.loadModule?.('WAWebABProps'); } catch { m = null; }
    if (!m) return false;
    let n = 0;
    for (const k of Object.keys(m)) {
      if (typeof m[k] !== 'function' || !/^getABProp/.test(k)) continue;
      const orig = m[k];
      m[k] = function (nome, ...resto) {
        if (typeof nome === 'string' && !labPausado() && Object.prototype.hasOwnProperty.call(labOverrides, nome)) return labOverrides[nome];
        return orig.call(this, nome, ...resto);
      };
      n++;
    }
    labInstalado = n > 0;
    return labInstalado;
  };
  // tenta instalar o quanto antes (antes do WhatsApp ler as chaves na abertura)
  // v1.68.3 (Johon: "a barra de rolagem fica subindo sozinha quando procuro uma conversa antiga"): quando o AtendeZap faz o WhatsApp reordenar a lista (sort / fixadas), a lista pode voltar ao topo.
  // Guarda a posição da rolagem antes e devolve se ela caiu de repente. shortcut: acha a rolagem por estilo (overflow), reavaliar se o WhatsApp mudar a lista.
  const comRolagem = (fn) => {
    let el = null, y = 0;
    try { const lado = document.querySelector('#pane-side'); el = lado && [lado, ...lado.querySelectorAll('div')].find((e) => e.scrollHeight > e.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(e).overflowY)); y = el ? el.scrollTop : 0; } catch { el = null; }
    const r = fn();
    if (el && y > 150) { const volta = () => { try { if (el.scrollTop < y - 100) el.scrollTop = y; } catch { /* lista saiu */ } }; requestAnimationFrame(() => { volta(); requestAnimationFrame(volta); }); setTimeout(volta, 150); }
    return r;
  };
  // v1.68.13 (teste ao vivo de 30/11 com o contato de teste): abrir a conversa por `chat.openChatBottom` ABRE e deixa a tela com as mensagens, mas NÃO marca como lida (contador continuou 1 depois de 9 s);
  // `chat.markIsRead` zerou na hora (1 → 0). Quem abre uma conversa pela extensão quer ler: marca como lida (só com a aba visível) e anota o antes/depois nos marcos da página.
  const abrirLendo = async (id) => {
    await WPP.chat.openChatBottom(id);
    try { const c = WPP.whatsapp.ChatStore.get(id); const antes = c && c.unreadCount; if (c && (antes > 0 || antes === -1 || c.markedUnread) && !document.hidden) { await WPP.chat.markIsRead(id); window.__azCedo?.marco?.(`conversa aberta pela extensão: não lidas ${antes} → ${c.unreadCount}`); } } catch { /* abrir já deu certo; marcar como lida é um extra */ }
  };
  const LEITURA = !!window.__azLeitura;   // v1.68.0: modo leitura = não instala nada no WhatsApp
  const labBoot = setInterval(() => { if (LEITURA) return clearInterval(labBoot); if (instalarLab()) clearInterval(labBoot); }, 200);
  setTimeout(() => clearInterval(labBoot), 180000);
  const salvarLab = () => ls.set(LAB, JSON.stringify(labOverrides));
  const labEstado = () => ({ overrides: labOverrides, pausado: labPausado(), instalado: labInstalado });

  // v1.62.4 / v1.63.0: o limite é SÓ o que o servidor informa (group_size_limit, pela mesma função que o WhatsApp Web usa). Se ela não responder o limite é DESCONHECIDO (null): nada de chute
  // (o 1024 que tínhamos como padrão mostrou-se errado: o WhatsApp já aceita 1.500). Quem usa o limite trata null como "sem limite informado" e deixa o servidor dizer (com a recusa dele).
  const limiteGrupo = async () => { let l = null; try { const x = await WPP.group.getGroupSizeLimit(); if (x > 0) l = x; } catch { /* sem resposta: desconhecido */ } return l; };
  const evLimite = (o) => { try { const l = JSON.parse(ls.get('az-evidencia-limite') || '[]'); l.unshift({ t: new Date().toLocaleString('pt-BR'), ...o }); ls.set('az-evidencia-limite', JSON.stringify(l.slice(0, 30))); } catch { /* só anotação */ } };
  const isReady = () => !!(window.WPP && (WPP.isFullReady || WPP.isReady || WPP.loader?.isFullReady || WPP.loader?.isReady));
  // v1.62.11 (Johon: "descobrir a função deveria valer para TODAS, para evitar esse tipo de problema"): CURADOR de funções.
  // A wa-js 4.7.1 chama `Objeto.método()` do WhatsApp (ex.: UserPrefs.getMeLidUserOrThrow) e o WhatsApp renomeia métodos de uma versão para outra (5 atualizações em 30 h em 18–19/11).
  // ESPERADO_WAJS = os pares Objeto.método que a wa-js chama (tirados do código dela; um teste confere que a lista bate com lib/wppconnect-wa.js). Para cada um que NÃO existe, procura no mesmo
  // objeto e nas funções do WhatsApp uma função cujo nome diga a mesma coisa, CONFERE chamando (nos getters sem argumento) e instala o substituto. O que curou e o que não achou vai no pacote (mapa.curador).
  const ESPERADO_WAJS = ["ApiContact.getAlternateUserWid", "ApiContact.getCurrentLid", "Base64.encodeB64", "BlocklistStore.get", "BlocklistStore.getModelsArray", "BlocklistStore.on", "BotProfileStore.get", "BusinessProfileStore.fetchBizProfile", "CallStore.get", "CallStore.getModelsArray", "CartStore.findCart", "CartStore.get", "CatalogStore.findProduct", "CatalogStore.get", "ChatPresence.markComposing", "ChatPresence.markPaused", "ChatPresence.markRecording", "ChatStore.findFirst", "ChatStore.get", "ChatStore.getModelsArray", "ChatStore.on", "Cmd.archiveChat", "Cmd.closeChat", "Cmd.downgradeWebclient", "Cmd.on", "Cmd.once", "Cmd.openChatAt", "Cmd.openChatBottom", "Cmd.openChatFromUnread", "Cmd.refreshQR", "Cmd.sendDeleteMsgs", "Cmd.sendRevokeMsgs", "Cmd.sendStarMsgs", "Cmd.sendUnstarMsgs", "Cmd.setActiveFilter", "Cmd.upgradeToMDProd", "ComposeBoxActions.setTextContent", "Conn.on", "ConnGetters.getIsSMB", "ContactStore.find", "ContactStore.gadd", "ContactStore.get", "ContactStore.getModelsArray", "ErrorGuard.skipGuardGlobal", "GroupMetadataStore.find", "GroupMetadataStore.get", "LabelStore.addOrRemoveLabels", "LabelStore.findFirst", "LabelStore.get", "LabelStore.getModelsArray", "LabelStore.getNextAvailableColor", "Lid1X1MigrationUtils.isSyncdSessionMigrated", "Lid1X1MigrationUtils.shouldApplyNonMigratedMessagingRules", "LinkDeviceEvents.off", "LinkDeviceEvents.on", "LruMediaStore.get", "MediaBlobCache.get", "MediaGatingUtils.getUploadLimit", "MexClient.fetchQuery", "MsgInfoStore.find", "MsgKey.fromString", "MsgStore.get", "MsgStore.on", "NetworkStatus.on", "NewsletterStore.findFirst", "NewsletterStore.get", "NewsletterStore.getModelsArray", "OpaqueData.createFromBase64Jpeg", "OpaqueData.createFromData", "PinInChatStore.getByParentMsgKey", "PresenceStore.find", "PresenceStore.get", "PresenceStore.getModelsArray", "PresenceStore.on", "ProfilePicThumbStore.find", "ProfilePicThumbStore.update", "Socket.logout", "Socket.on", "Socket.poke", "StatusStore.find", "StatusV3Store.addStatusMessages", "StatusV3Store.find", "StatusV3Store.get", "StatusV3Store.getMyStatus", "StatusV3Store.handleUpdate", "StatusV3Store.off", "StatusV3Store.on", "Stream.markAvailable", "Stream.markUnavailable", "Stream.on", "Stream.trigger", "UserPrefs.getMaybeMeLidUser", "UserPrefs.getMaybeMePnUser", "UserPrefs.getMaybeMeUser", "UserPrefs.getMe", "UserPrefs.getMeLidUserOrThrow", "VCard.vcardFromContactModel", "WAWebVoipInit.initWAWebVoip", "Wid.isGroup", "Wid.isStatus", "Wid.isStatusV3", "WidFactory.createWid"];
  const SINON = { current: 'me', my: 'me', own: 'me', self: 'me', mine: 'me' }, RUIDO = new Set(['get', 'maybe', 'or', 'throw', 'enforce', 'user', 'is', 'has', 'the', 'a']);
  const tokensDe = (n) => new Set((String(n).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/)).filter(Boolean).map((t) => SINON[t] || t).filter((t) => !RUIDO.has(t)));
  const ehLid = (v) => !!v && (v.server === 'lid' || /@lid$/.test(String(v._serialized || v)));
  const curador = { verificados: 0, ausentes: [], curados: [], ultima: '' };
  const curar = () => {
    try {
      // v1.65.2: só mexe nas funções do WhatsApp DEPOIS que ele terminou de abrir. Pacote de 21/11 (WhatsApp 2.3000.1055673675): a página ficou em branco (sem lista, sem usuário), com "WALogger called before
      // initialization" e "isAuthenticated is not a function" no começo; o curador varre as ~400 funções da wa-js desde o primeiro segundo, o que pode forçar módulos do WhatsApp a carregar antes da hora.
      if (!isReady()) return;
      const W = WPP.whatsapp; if (!W) return;
      const F = W.functions || {}, ausentes = [], curados = curador.curados.filter((c) => c.ok); let n = 0;
      for (const par of ESPERADO_WAJS) {
        const [obj, met] = par.split('.'), O = W[obj]; if (!O || (typeof O !== 'object' && typeof O !== 'function')) continue;
        n++; let existe = false; try { existe = typeof O[met] === 'function'; } catch { existe = false; }
        if (existe) continue;
        const ja = curados.find((c) => c.par === par); if (ja) { try { if (typeof O[met] !== 'function') { O[met] = ja.__f; } } catch { /* fica */ } continue; }
        const alvo = tokensDe(met); if (!alvo.size || !/^get/.test(met)) { ausentes.push(par); continue; }   /* v1.64.0: só getter dá para conferir chamando; os outros só entram na lista de ausentes (sem refazer a busca a cada 3 s) */
        const lugares = [['objeto', O], ['funcoes', F]], cands = [];
        for (const [onde, o] of lugares) { let ks = []; try { ks = Object.keys(o); } catch { ks = []; } for (const k of ks) { if (k === met && onde === 'objeto') continue;   /* função do mesmo nome noutro módulo vale (o WhatsApp muda funções de módulo) */ let f; try { f = o[k]; } catch { continue; } if (typeof f !== 'function') continue;
          const t = tokensDe(k); let todos = true; for (const x of alvo) if (!t.has(x)) { todos = false; break; } if (!todos || t.size - alvo.size > (/^get/.test(met) ? 1 : 0) || (t.has('lid') && !alvo.has('lid')) || (t.has('pn') && !alvo.has('pn'))) continue;   /* nunca troca número por LID */   // função de ação: o nome tem que dizer EXATAMENTE a mesma coisa
          const preferido = (/throw/i.test(met) && /enforce|throw/i.test(k)) || (!/throw/i.test(met) && !/enforce|throw/i.test(k)); cands.push({ onde, k, f, o, t: t.size, preferido }); } }
        cands.sort((a, b) => (b.preferido - a.preferido) || (a.t - b.t) || (a.onde === 'objeto' ? -1 : 1));
        let feito = false;
        for (const c of cands) {
          if (!/^get/.test(met) || c.f.length !== 0) continue;   // v1.63.1: só instala o que dá para CONFERIR chamando (getter sem argumento); getMe<-getIsMe (função com argumento) quebrava o envio de contato
          let v; try { v = c.f.call(c.o); } catch { continue; } if (v === undefined || v === null) continue;
          if (alvo.has('lid') && !ehLid(v)) continue; if (alvo.has('pn') && ehLid(v)) continue;
          const orig = c.f, o = c.o, lanca = /throw/i.test(met), w = function (...a) { const x = orig.apply(o, a); if (lanca && (x === undefined || x === null)) throw new Error('sem valor'); return x; };
          try { O[met] = w; } catch { /* objeto travado */ }
          if (typeof O[met] === 'function') { curados.push({ par, usou: `${c.onde}.${c.k}`, ok: true, quando: new Date().toLocaleTimeString('pt-BR'), __f: w }); feito = true; break; }
        }
        if (!feito) ausentes.push(par + (cands.length ? ` (candidatas: ${cands.slice(0, 3).map((c) => c.k).join(', ')})` : ''));
      }
      curador.verificados = n; curador.ausentes = ausentes; curador.curados = curados; curador.ultima = new Date().toLocaleTimeString('pt-BR');
      window.__azCurador = { verificados: n, ausentes: ausentes.slice(0, 40), curados: curados.map(({ __f, ...r }) => r), ultima: curador.ultima };
    } catch { /* sem o WhatsApp ainda */ }
  };
  // v1.63.2: função que o WhatsApp MUDOU DE MÓDULO (pacote de 20/11 WA 2.3000.1055517766: `getStatusContacts` saiu de WAWebUserPrefsStatus e foi para WAWebStatusContactUtils; a wa-js avisa
  // "Property getStatusContacts … was not found"). Copia a função para o módulo onde a wa-js a procura, só se faltar lá e existir lá no destino. [módulo que a wa-js usa, função, módulo novo]
  const MUDOU = [['WAWebUserPrefsStatus', 'getStatusContacts', 'WAWebStatusContactUtils']], movidos = [];
  const moverFuncoes = () => { if (!isReady()) return; for (const [de, fn, para] of MUDOU) { try {
    if (movidos.includes(fn)) continue; const mm = WPP.loader.__debug?.().modulesMap || {}; if (!mm[de]?.factoryFinished || !mm[para]?.factoryFinished) continue; /* não força carregar módulo */ const A = WPP.loader.loadModule(de), B = WPP.loader.loadModule(para); if (!A || !B || typeof B[fn] !== 'function') continue;
    if (typeof A[fn] === 'function' || typeof A.default?.[fn] === 'function') continue; A[fn] = B[fn]; if (typeof A[fn] === 'function') { movidos.push(fn); window.__azCurador && (window.__azCurador.movidos = [...movidos]); } } catch { /* módulo travado: fica */ } } };
  // v1.66.0: guarda contra a desconexão FALSA (unknown_companion) + registro de TODO logout (motivo e quem pediu) em localStorage, que sobrevive à queda e vai no pacote (`mapa.loginLog`).
  const loginLog = (m) => { try { const l = JSON.parse(ls.get('az-login-log') || '[]'); l.unshift({ t: new Date().toLocaleString('pt-BR'), m: String(m).slice(0, 300) }); ls.set('az-login-log', JSON.stringify(l.slice(0, 40))); } catch { /* sem armazenamento */ } };
  const guardaLogout = setInterval(() => { try {   if (LEITURA) return clearInterval(guardaLogout);
   // só toca no módulo do socket depois de ele ter terminado de carregar (não força o WhatsApp a carregar nada antes da hora)
    if (!window.AZGUARDA || !WPP.loader?.__debug?.().modulesMap?.WAWebSocketModel?.factoryFinished) return;
    const S = WPP.loader.loadModule('WAWebSocketModel')?.Socket;
    if (S && AZGUARDA.instalar(S, { evento: loginLog, modulo: (id) => WPP.loader.loadModule(id), recarregar: () => location.reload() })) clearInterval(guardaLogout);
  } catch { /* ainda sem WhatsApp */ } }, 200);
  const compatLid = curar;   // o nome antigo continua valendo onde já era chamado
  setInterval(() => { if (!LEITURA) { curar(); moverFuncoes(); } }, 3000);
  // Mesmo formato do original: número puro vira @c.us; grupos têm id longo.
  const toWid = (e) => (!e ? '' : /@[\w.]+$/.test(e) ? e : e + (e.length > 16 ? '@g.us' : '@c.us'));   // já tem @ (inclusive @newsletter e @broadcast): fica como está
  // Resolve para o id que o WhatsApp usa de fato (pode ser @lid nas versões novas)
  const resolve = async (e) => { try { return (await WPP.chat.find(toWid(e)))?.id?._serialized || toWid(e); } catch { return toWid(e); } };
  const sid = (w) => (typeof w === 'string' ? w : w?._serialized);

  const info = (chat) => {
    const id = sid(chat.id);
    return {
      id,
      name: chat.formattedTitle || chat.name || chat.contact?.name || chat.contact?.pushname || id.split('@')[0],
      pushname: chat.contact?.pushname || chat.contact?.name || '',
      unread: chat.unreadCount || 0,
      t: chat.t || 0,
      isGroup: !!chat.isGroup,
      archived: !!chat.archive,
    };
  };

  // ---- Vagas nos grupos (v1.14): qual conversa é cada linha da lista? Lê as props do React da própria linha (e, se não achar,
  // usa o nome exibido quando ele é único). Só marca data-az-chat no DOM; o painel desenha o contador. ----
  const fiberDe = (el) => { const k = Object.keys(el).find((x) => x.startsWith('__reactFiber$') || x.startsWith('__reactInternalInstance$')); return k ? el[k] : null; };
  const idDe = (o) => {
    try {
      const v = o?.id?._serialized || o?.chatId?._serialized || o?.wid?._serialized || (typeof o?.id === 'string' ? o.id : '') || (typeof o?._serialized === 'string' ? o._serialized : '');
      return /^[\w.:-]+@(g\.us|c\.us|lid|broadcast|newsletter)$/.test(v) ? v : '';
    } catch { return ''; }
  };
  const PROPS_ID = ['chat', 'chatModel', 'model', 'contact', 'item', 'data', 'chatId', 'id'];
  const idDaLinha = (row) => {
    const alvos = [row, ...Array.from(row.querySelectorAll('div, span')).slice(0, 5)];
    for (const el of alvos) {
      let f = fiberDe(el);
      for (let d = 0; f && d < 30; d++, f = f.return) {
        const p = f.memoizedProps; if (!p || typeof p !== 'object') continue;
        for (const k of PROPS_ID) { const id = idDe(p[k]) || (typeof p[k] === 'string' ? idDe({ id: p[k] }) : ''); if (id) return id; }
        const id = idDe(p); if (id) return id;
      }
    }
    return '';
  };
  // só nomes de props (nunca conteúdo) das primeiras camadas, para eu ajustar se o WhatsApp mudar a estrutura
  const amostraProps = (row) => {
    const out = []; let f = fiberDe(row);
    for (let d = 0; f && d < 6; d++, f = f.return) { const p = f.memoizedProps; out.push(p && typeof p === 'object' ? Object.keys(p).slice(0, 6).join(',') : '-'); }
    return out.join(' > ') || 'sem fiber';
  };
  // Ferramentas de grupo (v1.12.1): ler participantes (com flag de admin), identificar a mesma pessoa por telefone e nomes dos grupos.
  const dupTools = async () => {
    const nomeDe = {};
    for (const c of await WPP.chat.list()) { const i = sid(c.id); if (i && i.endsWith('@g.us')) nomeDe[i] = info(c).name; }
    const userDe = (x) => { const w = x?.id ?? x; return String(w?.user || String(w?._serialized || w || '').split('@')[0]); };
    // lê os participantes pelo modelo (tem isAdmin/isSuperAdmin); sem isso cai na API pública. ok=false se não conseguiu ler nada
    const lerGrupo = async (g) => {
      try {
        const gr = await WPP.group.ensureGroup(g); const ps = gr.groupMetadata.participants;
        const arr = ps.getModelsArray?.() || ps.models || [];
        if (arr.length) return { ok: true, lista: arr.map((p) => ({ wid: p.id, admin: !!(p.isAdmin || p.isSuperAdmin) })) };
      } catch { /* tenta pela API pública */ }
      try { return { ok: true, lista: ((await WPP.group.getParticipants(g)) || []).map((p) => ({ wid: p.id ?? p, admin: !!(p.isAdmin || p.isSuperAdmin) })) }; } catch { return { ok: false, lista: [] }; }
    };
    const memo = new Map();
    const canon = async (wid) => {
      const k = String(wid?._serialized || wid);
      if (memo.has(k)) return memo.get(k);
      let c = userDe(wid);
      if ((wid?.server || k.split('@')[1]) === 'lid') {
        try { const e = await WPP.contact.getPnLidEntry(wid); c = e?.phoneNumber ? userDe(e.phoneNumber) : 'lid:' + c; } catch { c = 'lid:' + c; }
      }
      memo.set(k, c); return c;
    };
    return { nomeDe, userDe, lerGrupo, canon };
  };
  // ---- v1.28: quem pode mandar pedidos à ponte ----
  // O painel manda uma chave (tk) em cada pedido; o 1º pedido com chave define a chave. Pedidos SEM a chave certa continuam possíveis para
  // leituras, mas os métodos que ENVIAM, BLOQUEIAM ou REMOVEM são recusados e todo pedido fica na auditoria. Limite honesto: a ponte vive na mesma
  // página que o WhatsApp, então um script que ESCUTE as mensagens da página ainda consegue ver a chave; isto barra pedidos soltos, não é um cofre.
  const SENSIVEIS = new Set(['limparRegistros', 'codigoWA', 'sendText', 'sendFile', 'sendContact', 'sendStatus', 'statusConteudo', 'statusMiniatura', 'removeStatus', 'block', 'enviarConvite', 'enviarConvites', 'pedidosPlano', 'padronizar', 'sendEspecial', 'removerDuplicados',
    'apagarParaTodos', 'minhasMsgs', 'recuperarAtivo', 'exportarLer', 'exportarMidia', 'contatoAparelho', 'conversasParaTreino', 'naoLidas', 'ligacaoAtivo', 'ligacaoContexto',
    'sendActive', 'historicoChat', 'baixarAudio', 'aguardando', 'votosEnquete', 'limpezaListar', 'limpezaApagar', 'limpezaGrupoVelhas', 'limpezaGrupoApagar',
    'recadoTexto', 'recadoLimpar', 'sondaServidor', 'labSet', 'labReset', 'atendAtivo', 'ocultar', 'archive', 'markUnread', 'label', 'startChat', 'conviteGrupo', 'duplicadosConjunto', 'rascunho', 'setInputText', 'tetoOficial', 'setTheme', 'recarregar', 'listChats']);   // v1.42/v1.47.3/v1.52.6: o que envia, apaga, muda a conversa (sincroniza com o celular), lê conversa/mídia ou entrega dado só obedece ao painel
  let tkOk = null, externas = 0, recusadas = 0; const auditoria = [], pinSemChat = new Map();
  // v1.52.7: as telas de restrição (banimento, teto, timelock…) e quais já estão na memória. As sondas do AtendeZap (mapa, referências, sonda,
  // explorador, teto) carregam módulos e, junto, as dependências deles — inclusive o código dessas telas. O que entrou durante uma leitura nossa
  // fica marcado como "nossa" para o Monitor não dar alarme falso de banimento.
  const RX_RESTR = /TempBan|ReachoutTimelock|NewChatCapped|NewChatMessageCapped|CappingWarning|SuspendedGroup|SuspendedOrTerminated|GroupAppeal|SuspendedCommunity|AccountBan|Banned|Terminated/;
  const restrLidas = () => { let mm = null; try { mm = WPP.loader.__debug?.().modulesMap || null; } catch { /* sem registro */ } return moduleIds().filter((i) => RX_RESTR.test(i)).map((i) => ({ id: i.replace(/^WAWeb/, ''), carregada: !!mm?.[i]?.factoryFinished })); };
  const restrNossas = new Set(), SONDAS = new Set(['mapa', 'referencias', 'sondaLimites', 'explorar', 'tetoOficial', 'removeStatus', 'monitorLer', 'labList']);
  const ehVisuUnica = async (id) => { try { const m = await WPP.chat.getMessageById(id); return !!(m && (m.isViewOnce === true || m.viewOnce === true)); } catch { return false; } };
  // ===== v1.56.0 — SONDA DO SERVIDOR (Johon: "como vamos mapear e resolver sem conhecer o servidor, suas solicitações e respostas?") =====
  // O tráfego com o servidor é cifrado na rede, mas DENTRO da página o WhatsApp monta e lê os pedidos já abertos (nós com tag, atributos e filhos).
  // Com a sonda ligada (opção em Diagnóstico › Avançado; LIGADA por padrão desde a v1.56.4), embrulhamos as funções de comunicação do próprio WhatsApp e anotamos,
  // para cada pedido e cada chegada: a FORMA (tag, tipo, nomes dos atributos, tags dos filhos), o tempo e a forma da resposta. NUNCA o conteúdo:
  // de atributo só sai o valor das chaves de protocolo (xmlns, type, code…); números longos são mascarados. O embrulho só observa: chama a função
  // original com os mesmos argumentos e devolve exatamente o que ela devolveu; qualquer erro da anotação é engolido.
  const SRV = 'az-sonda-servidor';
  const srv = { traco: [], vistos: {}, seq: 0, porId: new Map(), ligada: false, ganchos: [], falhas: [], contagem: {}, ultimos: [], chegadas: [], orig: [], erros: [], errosConta: {}, porAcao: {}, estranhas: {}, porOrigem: {} };   // ultimos = pedidos (→); chegadas = o que veio (←)
  const MODS_COM = ['WAComms', 'WADeprecatedSendIq', 'WAWebDeprecatedSendIqMainThread', 'WAWebCommsHandleLoggedInStanza', 'WAWebCommsHandleStanzaUtils', 'WAWebCommsHandleMessagingStanza', 'WAWebCommsProcessAck', 'WAParseIqResponse'];
  const ATR_VALOR = new Set(['xmlns', 'type', 'category', 'code', 'class', 'text', 'edit', 'mediatype', 'reason', 'error', 'action', 'context']);
  const limpo = (v) => String(v).replace(/\d{6,}/g, '#').slice(0, 30);
  // A forma de um valor qualquer, sem o conteúdo: texto(12), lista(3), {chaves}, sim/não…
  const forma = (v, d = 0) => {
    if (v == null) return 'nada';
    if (typeof v === 'boolean') return v ? 'sim' : 'não';
    if (typeof v === 'number') return 'número';
    if (typeof v === 'string') return `texto(${v.length})`;
    if (typeof v === 'function') return 'função';
    if (v instanceof Uint8Array || v instanceof ArrayBuffer) return `bytes(${v.byteLength})`;
    if (Array.isArray(v)) return `lista(${v.length})` + (v.length && d < 1 ? ' de ' + forma(v[0], d + 1) : '');
    try { const ks = Object.keys(v); return '{' + ks.slice(0, 8).map((k) => (d < 1 && typeof v[k] === 'boolean' ? `${limpo(k)}=${v[k] ? 'sim' : 'não'}` : limpo(k))).join(', ') + (ks.length > 8 ? ', …' : '') + '}'; } catch { return 'objeto'; }
  };
  // A forma CURTA de um nó (para a contagem por tipo): tag[xmlns=…, type=…; outros: nomes] > filhos
  const nohCurto = (n, d = 0) => {
    if (!n || typeof n !== 'object' || typeof n.tag !== 'string') return null;
    const at = n.attrs && typeof n.attrs === 'object' ? Object.keys(n.attrs) : [];
    const claro = (k) => ATR_VALOR.has(k) && (k !== 'text' || n.tag === 'error');   // v1.58.5: "text" só sai em claro no nó de erro (é a fala do servidor); em text_status é o recado do contato
    const com = at.filter(claro).map((k) => `${k}=${limpo(n.attrs[k])}`), sem = at.filter((k) => !claro(k)).map(limpo);
    let s = limpo(n.tag) + (at.length ? '[' + com.concat(sem.length ? ['outros: ' + sem.slice(0, 6).join(' ')] : []).join(', ') + ']' : '');
    if (Array.isArray(n.content) && d < 2) {
      const cont = new Map(); for (const c of n.content.slice(0, 40)) { const f = nohCurto(c, d + 1) || forma(c, 1); cont.set(f, (cont.get(f) || 0) + 1); }
      s += ' > ' + [...cont].slice(0, 5).map(([f, q]) => (q > 1 ? `${q}× ` : '') + f).join(' + ');
    } else if (n.content != null && !Array.isArray(n.content)) s += ' > ' + forma(n.content, 1);
    return s;
  };
  // v1.56.1 (Johon: "ela deve pegar toda a informação, ida e volta, para melhor análise"): o nó COMPLETO — todos os níveis, todos os atributos COM valor.
  // O que identifica pessoa não sai em claro, mas continua comparável: telefone, id de conversa e códigos longos viram um apelido fixo (#a1b2: o mesmo
  // número dá sempre o mesmo apelido nesta sessão, e o final @grupo/@lid/@c.us fica); nome de contato/grupo vira texto(n); a hora (t) vira HH:MM:SS;
  // conteúdo binário (a mensagem cifrada) vira bytes(n) e texto solto vira texto(n). Assim dá para seguir quem falou com quem e o que o servidor respondeu.
  const ATR_NOME = new Set(['notify', 'subject', 'name', 'verified_name', 'pushname', 'vname', 'display_name', 'short', 'description', 'body', 'title', 'text_status']);
  const ATR_SEGREDO = new Set(['auth', 'ip_token', 'token', 'hash', 'key', 'signature', 'password', 'pin', 'secret', 'cookie']);
  const apelidoDe = (s) => { let x = 0; for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0; return '#' + ((x >>> 0) % 65536).toString(16).padStart(4, '0'); };
  const valor = (k, v, tag) => {
    if (v != null && typeof v === 'object') v = v._serialized || (typeof v.toString === 'function' && v.toString !== Object.prototype.toString ? v.toString() : forma(v));
    const s = String(v);
    if (ATR_NOME.has(k) || /name|nick|user|title|subject|body|desc|caption|display|push|label|first|last/i.test(k) || (k === 'text' && tag !== 'error')) return `texto(${s.length})`;   // v1.64.1: nome de atributo que PODE ter dado pessoal nunca sai em claro, mesmo fora da lista
    if (ATR_SEGREDO.has(k) || (s.length > 40 && !/\s/.test(s))) return `segredo(${s.length})`;   // credenciais (ex.: auth do envio de mídia) e valores longos nunca saem
    if (k === 't' && /^\d{10}$/.test(s)) return new Date(+s * 1000).toLocaleTimeString('pt-BR');
    return s.replace(/[A-Za-z0-9]*\d{5,}[A-Za-z0-9]*/g, (m) => apelidoDe(m)).slice(0, 90);
  };
  const noh = (n, d = 0) => {
    if (!n || typeof n !== 'object' || typeof n.tag !== 'string') return null;
    const at = n.attrs && typeof n.attrs === 'object' ? Object.keys(n.attrs) : [];
    let s = limpo(n.tag) + (at.length ? '[' + at.slice(0, 24).map((k) => `${limpo(k)}=${valor(k, n.attrs[k], n.tag)}`).join(', ') + ']' : '');
    if (Array.isArray(n.content)) {
      if (d >= 6) return s + ' > …';
      const partes = []; let ant = null, q = 0;
      const solta = () => { if (ant != null) partes.push((q > 1 ? `${q}× ` : '') + ant); };
      for (const c of n.content.slice(0, 60)) { const f = noh(c, d + 1) || forma(c, 1); if (f === ant) q++; else { solta(); ant = f; q = 1; } }
      solta(); if (n.content.length > 60) partes.push(`… (+${n.content.length - 60})`);
      s += ' > ' + (partes.length > 1 ? '(' + partes.join(' + ') + ')' : partes.join(''));
    } else if (n.content != null) s += ' > ' + forma(n.content, 1);
    return s;
  };
  // v1.57.0 (Johon: "para encontrarmos os erros nas funções, ver como o servidor trata as funções, análise de limites e bloqueios"):
  // (1) cada pedido ao servidor leva o nome da FUNÇÃO da extensão que estava rodando (emCurso); (2) tudo o que o servidor responde como erro,
  // recusa, limite ou bloqueio vai para uma lista própria (erros), contada por função + código; (3) resumo por função (porAcao);
  // (4) os pedidos de internet da página (envio/baixa de mídia etc.) com o código de resposta (http).
  const emCurso = new Map();
  // Funções que rodam sozinhas o tempo todo (ler a tela, fixadas…): não "assinam" o tráfego, senão tudo pareceria delas.
  const PASSIVAS = new Set(['applyPins', 'marcarLinhas', 'gruposSo', 'diag', 'probe', 'mapa', 'inventario', 'monitorLer', 'referencias', 'ligacaoAtivo', 'recuperarAtivo', 'atendAtivo', 'aguardando',
    'ocultar', 'arquivadasFora', 'myStatus', 'ready', 'chatInfo', 'amostraLinhas', 'labList', 'sondaServidor', 'limitesWA', 'estadoLeitura', 'labels', 'recadoEstado', 'limparRegistros', 'codigoWA', 'codigoIds', 'codigoLote']);
  const acaoAgora = () => [...emCurso.keys()].filter((m) => !PASSIVAS.has(m)).slice(0, 3).join(' + ');
  const RX_ERRO = /type=error|\berror\[|[\[ ,]error=|stream:error|\bfailure\b|code=[45]\d\d|^erro:|overlimit|forbidden|not-authorized|not-acceptable|not-allowed|item-not-found|locked|blocklist|\bban|capp|restrict|timelock|bad-request|service-unavailable|resource-limit|conflict|gone\b/i;
  const contaAcao = (acao, campo, n = 1) => { const k = acao || '(WhatsApp, sem ação da extensão)'; const x = (srv.porAcao[k] ||= { pedidos: 0, erros: 0, ms: 0, codigos: {} }); x[campo] += n; return x; };
  // O que o servidor disse de errado: guarda o pedido, a resposta inteira e a função; conta por função + código/texto.
  // v1.62.0: em português simples, o que cada código do servidor quer dizer (para ler o pacote sem adivinhar)
  const CODIGOS = { 400: 'pedido mal formado', 401: 'sem autorização', 403: 'não permitido (privacidade ou permissão)', 404: 'não encontrado', 406: 'não aceito (formato ou estado)', 408: 'tempo esgotado', 409: 'conflito (já existe)', 419: 'limite de tamanho (grupo cheio)', 421: 'aguardando aprovação',
    429: 'limite de velocidade (devagar)', 496: 'falha ao decifrar a mensagem (pede reenvio)', 500: 'erro interno do servidor do WhatsApp', 503: 'servidor indisponível' };
  const explicaErro = (texto, pede) => {
    const por = {}; for (const m of texto.matchAll(/(?:error|code)=(\d{3})/g)) por[m[1]] = (por[m[1]] || 0) + 1;
    const partes = Object.entries(por).map(([c, n]) => `${n}× ${c} ${CODIGOS[c] || 'código desconhecido'}`);
    if (/overlimit/i.test(texto)) partes.push('rate-overlimit: o WhatsApp pediu para ir mais devagar');
    const ns = (pede.match(/xmlns=([^,\]]+)/) || [])[1] || ''; if (/membership_requests_action/.test(pede) && por['500']) partes.push('o pedido foi aceito, mas o servidor falhou ao processar esses participantes (não é limite nem formato)');
    return partes.join(' · ') + (ns ? ` [${ns}]` : '');
  };
  const srvErro = (item, texto) => {
    try {
      if (!RX_ERRO.test(texto)) return;
      item.motivo = explicaErro(texto, item.pede || '');
      const cod = (texto.match(/code=(\d{3})/) || [])[1] || '', txt = (texto.match(/text=([^,\]]+)/) || [])[1] || (texto.match(/^erro: (.{0,40})/) || [])[1] || '', ns = (item.pede.match(/xmlns=([^,\]]+)/) || [])[1] || item.pede.split(/[\[ ]/)[0];
      const rot = [cod, txt].filter(Boolean).join(' ') || 'erro';
      const k = `${item.acao || '(sem ação)'} · ${ns} · ${rot}`.slice(0, 160);
      if (k in srv.errosConta || Object.keys(srv.errosConta).length < 1000) srv.errosConta[k] = (srv.errosConta[k] || 0) + 1;
      const x = contaAcao(item.acao, 'erros'); x.codigos[rot] = (x.codigos[rot] || 0) + 1;
      if (srv.errosConta[k] > 10) return;   // o mesmo erro repetido: só conta
      srv.erros.unshift({ t: item.t, d: item.d, via: item.via, acao: item.acao || '', ms: item.ms, pede: item.pede.slice(0, 600), disse: texto.slice(0, 1200) }); if (srv.erros.length > 1000) srv.erros.length = 1000;
    } catch { /* só anotação */ }
  };
  // Resposta de um pedido que não é "deu certo" (iq result, ack, success) nem um erro que já conheço: fica à parte, para eu aprender os termos novos.
  const srvEstranha = (v, item) => { try {
    const c = nohCurto(v); if (!c || RX_ERRO.test(item.volta) || /^(iq\[[^\]]*type=result|ack\b|success\b|receipt\b)/.test(c)) return;
    const k = `${(item.pede.split(/[\[ ]/)[0])} → ${c}`.slice(0, 200); if (k in srv.estranhas || Object.keys(srv.estranhas).length < 1000) srv.estranhas[k] = (srv.estranhas[k] || 0) + 1; } catch { /* só anotação */ } };
  const srvAnota = (dir, via, sig, curto) => {
    const k = `${dir} ${via}: ${curto || sig}`.slice(0, 260);
    if (k in srv.contagem || Object.keys(srv.contagem).length < 1000) srv.contagem[k] = (srv.contagem[k] || 0) + 1;
    const item = { seq: ++srv.seq, t: new Date().toLocaleTimeString('pt-BR'), ms0: Math.round(performance.now()), d: dir, via, pede: sig.slice(0, 6000) };
    // v1.62.0: o traço completo (sem cortes por repetição) e a ligação resposta ↔ pedido pelo id (a máscara é a mesma nos dois lados)
    try { const idm = sig.match(/\bid=([^,\]]+)/);
      if (idm && dir === '→') { srv.porId.set(idm[1], item); if (srv.porId.size > 3000) srv.porId.delete(srv.porId.keys().next().value); }
      else if (idm && dir === '←' && srv.porId.has(idm[1])) { const rq = srv.porId.get(idm[1]); item.respondeA = { seq: rq.seq, acao: rq.acao || '', via: rq.via, pede: rq.pede.slice(0, 200) }; rq.respostaSeq = item.seq; item.porque = `resposta ao pedido #${rq.seq}${rq.acao ? ' (função ' + rq.acao + ')' : ''}`; }
      else if (dir === '←') item.porque = 'iniciativa do servidor (chegou sem pedido)';
    } catch { /* só anotação */ }
    // v1.62.4 (pacote de 18/11: mapa.json com 6 MB, 2096 das 3000 linhas eram chegadas do servidor sem pedido — recibos): de cada formato dessas, só as 25 primeiras entram no traço
    if (!item.respondeA && (dir === '←' || (dir === '→' && /^o próprio WhatsApp/.test(item.porque || '')))) { const f = dir + (curto || sig).slice(0, 120); /* v1.62.6: também os recibos/acks que o PRÓPRIO WhatsApp envia (1186 das 3000 linhas no pacote de 18/11 18:39) */ srv.vistos[f] = (srv.vistos[f] || 0) + 1; if (srv.vistos[f] > 25 && !RX_ERRO.test(sig)) { item.fora = true; return item; } }
    srv.traco.unshift(item); if (srv.traco.length > 3000) srv.traco.length = 3000;
    const acao = acaoAgora(); if (acao) item.acao = acao;
    // v1.58.3: de ONDE saiu o pedido. A pilha de chamadas diz se quem pediu foi um arquivo da extensão (a ponte, ou a biblioteca wa-js que vem nela)
    // ou o próprio WhatsApp. Foi assim que apareceu (pacote de 15/11) que a wa-js pedia a "presença" de TODAS as conversas a cada abertura.
    const fundo = [...emCurso.keys()].filter((m) => PASSIVAS.has(m)).slice(0, 3).join(' + '); if (fundo) item.fundo = fundo;
    if (dir === '→') { let de = 'WhatsApp'; try { const arqs = [...String(new Error().stack || '').split('\n').slice(3).join('\n').matchAll(/chrome-extension:\/\/[^/]+\/([^:)\s]+)/g)].map((x) => x[1]);
        // a biblioteca na pilha = foi ela (ou a ponte por meio dela). Só a ponte na pilha pode ser o nosso próprio embrulho de outra camada: vale se há uma função nossa rodando.
        de = arqs.find((a) => a !== 'page/bridge.js') || (arqs.length && acao ? 'page/bridge.js' : 'WhatsApp'); } catch { de = '?'; }
      item.origem = de; srv.porOrigem[de] = (srv.porOrigem[de] || 0) + 1;
      item.porque = acao ? `função da extensão: ${acao}` : fundo ? `rotina automática da extensão: ${fundo}` : de === 'WhatsApp' ? 'o próprio WhatsApp (nenhuma função da extensão rodando)' : `arquivo da extensão: ${de}`;
      try { item.pilha = String(new Error().stack || '').split('\n').slice(3, 11).map((l) => l.trim().replace(/^at /, '').replace(/\(?https?:\/\/\S*\/([^/\s)]+)\)?/g, '$1').replace(/\(?chrome-extension:\/\/[^/]+\//, '(').replace(/\d{6,}/g, '#').slice(0, 80)); } catch { /* só anotação */ } }
    // v1.56.3: apagar um status traz milhares de recibos de entrega e eles tomavam o registro inteiro (250 linhas = 18 s). Agora:
    // os PEDIDOS (→) ficam todos numa lista própria; das CHEGADAS (←), só as 5 primeiras de cada formato viram linha (o resto só conta);
    // e a mesma coisa vista em duas camadas do WhatsApp no mesmo instante vira uma linha só.
    const fila = dir === '→' ? srv.ultimos : srv.chegadas, ant = fila[0];
    if (ant && ant.pede === item.pede && Date.now() - (ant.ts || 0) < 80) { ant.via += ' + ' + via; return ant; }
    if (dir === '→') contaAcao(acao, 'pedidos'); else srvErro(item, item.pede);   // o que CHEGA já é a fala do servidor
    if (dir === '←' && srv.contagem[k] > 10) return item;
    item.ts = Date.now(); fila.unshift(item); if (fila.length > 1000) fila.length = 1000;   // v1.58.1 (Johon): 1000 de tudo
    return item;
  };
  const srvEmbrulha = (obj, k, rotulo, dir) => {
    let orig; try { orig = obj[k]; } catch { return; }
    if (typeof orig !== 'function' || orig.__azOrig || /^class\s/.test(Function.prototype.toString.call(orig))) return;
    const w = function (...a) {
      if (new.target) return Reflect.construct(orig, a, new.target);
      // v1.68.11: o servidor avisa quando a ligação foi atendida/recusada em outro aparelho: call > terminate[reason=accepted_elsewhere|rejected_elsewhere, call-id, call-creator] (visto no pacote de 28/11).
      // Guarda (id, motivo, quem ligou, hora) para a "Ligação → mensagem" não responder a quem você atendeu.
      if (dir === '←') try { const n = a.find((x) => x && x.tag === 'call' && Array.isArray(x.content)), t = n && n.content.find((c) => c && c.tag === 'terminate' && /_elsewhere$/.test(String(c.attrs?.reason || '')));
        if (t) { const L = (window.__azCallFim ||= []); L.push({ id: String(t.attrs['call-id'] || ''), r: String(t.attrs.reason), criador: String(t.attrs['call-creator'] || ''), t: Date.now() }); if (L.length > 30) L.shift(); } } catch { /* só anotação */ }
      let item = null, t0 = 0;
      try { const semNo = '(' + a.map((x) => forma(x)).join(', ') + ')'; item = srvAnota(dir, rotulo, a.map((x) => noh(x)).find(Boolean) || semNo, a.map((x) => nohCurto(x)).find(Boolean) || semNo); t0 = performance.now(); } catch { item = null; }
      const r = orig.apply(this, a);
      try {
        if (item && r && typeof r.then === 'function') r.then((v) => { try { item.ms = Math.round(performance.now() - t0); item.volta = (noh(v) || forma(v)).slice(0, 2500); if (dir === '→') { contaAcao(item.acao, 'ms', item.ms); srvErro(item, item.volta); srvEstranha(v, item); } } catch { /* só anotação */ } },
          (e) => { try { item.ms = Math.round(performance.now() - t0); item.volta = 'erro: ' + limpo(e?.message || e); srvErro(item, item.volta); } catch { /* só anotação */ } });
        else if (item && r !== undefined) { item.volta = (noh(r) || forma(r)).slice(0, 2500); if (dir === '→') srvErro(item, item.volta); }
      } catch { /* só anotação */ }
      return r;
    };
    try {
      for (const p of Object.keys(orig)) w[p] = orig[p]; w.prototype = orig.prototype; w.__azOrig = orig;
      const dono = Object.prototype.hasOwnProperty.call(obj, k); obj[k] = w;
      if (obj[k] === w) { srv.orig.push([obj, k, orig, dono]); srv.ganchos.push(rotulo); } else srv.falhas.push(rotulo + ' (não aceita troca)');
    } catch (e) { srv.falhas.push(rotulo + ': ' + limpo(e?.message || e)); }
  };
  // v1.58.0: os pedidos de internet, as conexões e os marcos da abertura são anotados por page/cedo.js desde o primeiro instante da página.
  // Aqui só entra o que a ponte sabe a mais: qual função da extensão estava rodando e se a resposta é um erro.
  const cedo = window.__azCedo || null;
  if (cedo) cedo.aoHttp = (item, ok) => { const acao = acaoAgora(); if (acao) item.acao = acao; if (!ok) srvErro(item, 'erro: http ' + item.volta + (item.disse ? ' — ' + item.disse : '')); };
  const RX_COM = /send|cast|iq|stanza|handle|ack|query|ping/i;
  const srvInstala = (antesDePronto = false) => {
    if (LEITURA || ls.get(SRV) === '0') return false;   // v1.56.4 (Johon): já vem LIGADA; só '0' (desmarcada no painel) desliga
    // v1.58.0: chamada várias vezes desde a abertura; cada vez embrulha o que ainda falta. Antes de o WhatsApp ficar pronto (cedo = true) só toca
    // em módulo que ELE já carregou: carregar antes da hora mudaria a ordem de abertura dele.
    let mm = null; try { mm = WPP.loader.__debug?.().modulesMap || null; } catch { mm = null; }
    srv.falhas = []; if (cedo) cedo.ligada = true;
    for (const id of MODS_COM) {
      if (antesDePronto && !mm?.[id]?.factoryFinished) { srv.falhas.push(id + ' (ainda não carregado pelo WhatsApp)'); continue; }
      const m = loadMod(id); if (!m || typeof m !== 'object') { srv.falhas.push(id + ' (módulo não existe nesta versão)'); continue; }
      const entrada = /Handle|ProcessAck|Parse/.test(id) ? '←' : '→';
      for (const k of Object.keys(m)) if (RX_COM.test(k)) srvEmbrulha(m, k, `${id.replace(/^WA(Web)?/, '')}.${k}`, entrada);
      if (typeof m.comms === 'function') {   // o objeto de comunicação (um só): os métodos ficam nele ou no protótipo
        let c = null; try { c = m.comms(); } catch { c = null; }
        if (c && typeof c === 'object') { const nomes = new Set([...Object.keys(c), ...Object.getOwnPropertyNames(Object.getPrototypeOf(c) || {})]); for (const k of nomes) if (k !== 'constructor' && RX_COM.test(k)) srvEmbrulha(c, k, `comms.${k}`, '→'); }
        else srv.falhas.push('comms() ainda não disponível');
      }
    }
    srv.ganchos = [...new Set(srv.ganchos)]; srv.ligada = srv.ganchos.length > 0;
    return srv.ligada;
  };
  const srvTira = () => { if (cedo) cedo.ligada = false; for (const [obj, k, orig, dono] of srv.orig.splice(0)) { try { if (dono) obj[k] = orig; else delete obj[k]; } catch { /* fica até recarregar */ } } srv.ligada = false; srv.ganchos = []; };
  const srvEstado = () => ({ pedida: ls.get(SRV) !== '0', ligada: srv.ligada, ganchos: [...srv.ganchos, ...(cedo?.ganchos || [])], falhas: srv.falhas.slice(0, 20),
    contagem: Object.entries(srv.contagem).sort((x, y) => y[1] - x[1]).slice(0, 1000).map(([k, q]) => `${q}× ${k}`), ultimos: srv.ultimos, chegadas: srv.chegadas,
    erros: srv.erros, errosConta: Object.entries(srv.errosConta).sort((x, y) => y[1] - x[1]).map(([k, q]) => `${q}× ${k}`), http: cedo ? [...cedo.http].reverse() : [],
    evidenciaLimite: (() => { try { return JSON.parse(ls.get('az-evidencia-limite') || '[]'); } catch { return []; } })(),
    porOrigem: srv.porOrigem, traco: srv.traco, internet: cedo?.trafego || [], quadros: cedo?.quadros || [], mensagensDosProcessos: cedo?.msgsWorker || [],
    naoReconhecidas: Object.entries(srv.estranhas).sort((x, y) => y[1] - x[1]).map(([k, q]) => `${q}× ${k}`),
    abertura: cedo ? { desde: new Date(cedo.desde).toLocaleTimeString('pt-BR'), marcos: cedo.marcos, conexoes: cedo.socket, processos: cedo.workers, errosDaPagina: cedo.erros } : null, sessaoAnterior: cedo?.anterior || null,
    porAcao: Object.fromEntries(Object.entries(srv.porAcao).map(([k, x]) => [k, { pedidos: x.pedidos, erros: x.erros, mediaMs: x.pedidos ? Math.round(x.ms / x.pedidos) : 0, codigos: x.codigos }])) });
  // O essencial desta sessão fica guardado para a PRÓXIMA abertura (recarregou, travou, caiu): erros, contagens, conexões e marcos. Sem o registro longo.
  const srvGuarda = () => { if (ls.get(SRV) === '0' || !cedo) return; try {
    ls.set('az-sonda-antes', JSON.stringify({ de: new Date(cedo.desde).toLocaleString('pt-BR'), ate: new Date().toLocaleString('pt-BR'), marcos: cedo.marcos.slice(-120), conexoes: cedo.socket.slice(-20), processos: cedo.workers.slice(-10),
      errosDaPagina: cedo.erros.slice(-60), erros: srv.erros.slice(0, 80), errosConta: srvEstado().errosConta.slice(0, 80), porAcao: srvEstado().porAcao, naoReconhecidas: srvEstado().naoReconhecidas.slice(0, 40),
      tracoAcoes: srv.traco.filter((x) => x.acao || x.motivo).slice(0, 100).map((x) => ({ ...x, pede: String(x.pede || '').slice(0, 800), volta: String(x.volta || '').slice(0, 800) })) }).slice(0, 900000)); /* v1.62.3: o traço das ações e dos erros sobrevive à recarga (o pacote de 18/11 perdeu a aprovação) */ } catch { /* sem espaço: fica sem */ } };
  setInterval(srvGuarda, 300000); window.addEventListener('pagehide', srvGuarda);
  // v1.66.1 (Johon: "ler antes, durante e depois"): GRAVADOR DE VOO. A cada 30 s e ao sair/esconder a aba, manda um retrato desta abertura (marcos, conexões, o que o servidor disse de relevante para a sessão — stream:error,
  // failure, conflict, remoção de aparelho, logout, offline — e os últimos pedidos/chegadas) para o painel guardar no armazenamento da EXTENSÃO (não no do WhatsApp). Assim a abertura que veio ANTES da queda de login
  // não se perde quando a página recarrega. O painel guarda as últimas 6 aberturas (pacote: gravador.json).
  const REL_SESSAO = /stream:error|^failure|conflict|device_removed|remove|logout|require_auth|link_code|offline\[|success\[|type=devices|xmlstreamend/i;
  const gravaSessao = () => { if (!cedo) return; try {
    const corta = (x, n) => ({ t: x.t, d: x.d, via: x.via, pede: String(x.pede || '').slice(0, n), ...(x.disse ? { disse: String(x.disse).slice(0, 200) } : {}) });
    window.postMessage({ __az: 1, kind: 'evt', type: 'gravador', sessao: { id: cedo.desde, de: new Date(cedo.desde).toLocaleString('pt-BR'), ate: new Date().toLocaleString('pt-BR'), visivel: !document.hidden, marcos: cedo.marcos.slice(-200), conexoes: cedo.socket.slice(-20),
      relevantes: srv.chegadas.filter((x) => REL_SESSAO.test(x.pede || '')).slice(0, 60).map((x) => corta(x, 300)),
      chamadasWA: srv.chegadas.filter((x) => /^call\[/.test(x.pede || '')).slice(0, 20).map((x) => corta(x, 300)),   // v1.68.8: o que o servidor mandou sobre ligações (oferta, aceita em outro aparelho, fim)
      ultimasChegadas: srv.chegadas.slice(0, 30).map((x) => corta(x, 200)), ultimosPedidos: srv.ultimos.slice(0, 30).map((x) => corta(x, 300)),
      erros: srv.erros.slice(0, 30).map((x) => corta(x, 300)), loginLog: JSON.parse(ls.get('az-login-log') || '[]').slice(0, 15) } }, location.origin); } catch { /* só anotação */ } };
  setInterval(gravaSessao, 30000); window.addEventListener('pagehide', gravaSessao); document.addEventListener('visibilitychange', () => { if (document.hidden) gravaSessao(); });
  // Entra o mais cedo possível: tenta a cada 300 ms desde já (até 3 min) e de novo quando o WhatsApp fica pronto.
  { let n = 0; const cedoT = setInterval(() => { if (++n > 600 || announced) return clearInterval(cedoT); try { if (window.WPP?.loader?.loadModule) srvInstala(true); } catch { /* tenta de novo */ } }, 300); }
  // Para o mapa (sem ligar nada): o que os módulos de comunicação exportam nesta versão — nome, nº de argumentos e o começo do código.
  const comunicacao = () => { const o = {}; for (const id of MODS_COM) { const m = loadMod(id); if (!m || typeof m !== 'object') { o[id] = null; continue; }
    o[id] = Object.fromEntries(Object.keys(m).slice(0, 30).map((k) => [k, typeof m[k] === 'function' ? 'fn/' + m[k].length + ' ' + String(m[k].__azOrig || m[k]).replace(/\s+/g, ' ').slice(0, 220) : typeof m[k]]));
    if (typeof m.comms === 'function') { try { const c = m.comms(); o[id + '.comms()'] = c ? [...new Set([...Object.keys(c), ...Object.getOwnPropertyNames(Object.getPrototypeOf(c) || {})])].filter((k) => typeof c[k] === 'function').slice(0, 60) : null; } catch (e) { o[id + '.comms()'] = 'erro: ' + limpo(e?.message || e); } } }
    return o; };

  // ===== v1.59.0 — RECADO (o texto de perfil novo, com validade) =====
  // A wa-js 4.7.1 só escreve o "Info" antigo. O Recado novo tem módulo próprio do WhatsApp (TextStatusAction.setMyTextStatus), cujos argumentos não são
  // públicos. Por isso a extensão APRENDE com um exemplo real: a pessoa salva o Recado uma vez à mão (texto "teste", validade 1 hora) e o gancho guarda a forma
  // dos argumentos. Depois repetimos a mesma chamada trocando só o texto e a validade. Sem exemplo, nada é escrito (nunca um palpite).
  const RECADO_MOD = 'WAWebTextStatusAction', RECADO_MOLDE = 'az-recado-molde';
  let recadoNosso = false, recadoUlt = null;
  const snapArg = (v, d = 0) => {
    if (v == null || ['string', 'number', 'boolean'].includes(typeof v)) return v;
    if (typeof v === 'function' || d > 2) return null;
    if (Array.isArray(v)) return v.slice(0, 10).map((x) => snapArg(x, d + 1));
    try { const o = {}; for (const k of Object.keys(v).slice(0, 20)) { const x = snapArg(v[k], d + 1); if (x !== null || v[k] === null) o[k] = x; } return o; } catch { return null; }
  };
  const recadoGancho = () => {
    const m = loadMod(RECADO_MOD), orig = m?.setMyTextStatus;
    if (typeof orig !== 'function' || orig.__azRecado) return !!orig;
    const w = function (...a) { if (!recadoNosso) { try { ls.set(RECADO_MOLDE, JSON.stringify({ t: Date.now(), args: a.map((x) => snapArg(x)) })); } catch { /* só aprendizado */ } } return orig.apply(this, a); };
    try { for (const p of Object.keys(orig)) w[p] = orig[p]; w.__azRecado = orig; m.setMyTextStatus = w; return m.setMyTextStatus === w; } catch { return false; }
  };
  // v1.68.9 (Johon: "não deixa eu ativar"): o exemplo aprendido nunca chegava (o gancho não pegava o salvar). O formato vem do código do WhatsApp: setMyTextStatus({ duration (segundos), emoji, text }).
  // Sem exemplo aprendido, usa esse formato conhecido (padrao: true); se o WhatsApp mudar, a troca falha e o painel avisa. shortcut: formato fixo do bundle de nov/2026, o aprendido tem prioridade.
  const recadoMolde = () => { try { const m = JSON.parse(ls.get(RECADO_MOLDE) || 'null'); if (m?.args?.some(achaTexto)) return m; } catch { /* sem aprendido */ }   // só vale o aprendido com a palavra teste (um Recado salvo com outro texto não mostra onde trocar: cai no padrão)
    try { if (typeof loadMod(RECADO_MOD)?.setMyTextStatus === 'function') return { t: Date.now(), padrao: true, args: [{ duration: 3600, emoji: null, text: 'teste' }] }; } catch { /* sem módulo */ }
    return null; };
  const EXEMPLO_TEXTO = 'teste', EXEMPLO_SEG = 3600;
  // O exemplo vale se tem o texto "teste" e (se o WhatsApp usa número para a validade) o número 3600: assim sabemos onde trocar.
  const achaTexto = (v) => (typeof v === 'string' ? v.trim().toLowerCase() === EXEMPLO_TEXTO : v && typeof v === 'object' ? Object.values(v).some(achaTexto) : false);
  const troca = (v, texto, seg) => (typeof v === 'string' ? (v.trim().toLowerCase() === EXEMPLO_TEXTO ? texto : v) : typeof v === 'number' ? (v === EXEMPLO_SEG ? seg : v)
    : Array.isArray(v) ? v.map((x) => troca(x, texto, seg)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, troca(x, texto, seg)])) : v);
  const recadoEscreve = async (texto, seg) => {
    const m = loadMod(RECADO_MOD); if (typeof m?.setMyTextStatus !== 'function') return { erro: 'modulo', msg: 'Esta versão do WhatsApp não tem o Recado novo.' };
    recadoGancho();
    const mol = recadoMolde(); if (!mol?.args || !mol.args.some(achaTexto)) return { erro: 'molde', msg: 'Falta o exemplo: salve o Recado uma vez à mão com o texto "teste" e validade de 1 hora.' };
    const orig = m.setMyTextStatus.__azRecado || m.setMyTextStatus, args = mol.args.map((a) => troca(a, texto, seg));
    recadoNosso = true;
    try { const r = await orig.apply(m, args); recadoUlt = { t: Date.now(), ok: true, texto: texto.length, seg }; return { ok: true, volta: forma(r) }; }
    catch (e) { recadoUlt = { t: Date.now(), ok: false, erro: String(e?.message || e).slice(0, 200) }; return { erro: 'chamada', msg: String(e?.message || e).slice(0, 200) }; }
    finally { recadoNosso = false; }
  };
  // ===== v1.61.0 — guardar a mídia ASSIM QUE CHEGA (opção "Guardar também ao chegar", DESLIGADA de fábrica) =====
  // O WhatsApp Web só tem o arquivo inteiro de uma foto, vídeo ou áudio depois que ele é aberto; se o contato apaga antes, só sobra a miniatura. Aqui o arquivo é baixado
  // quando a mensagem chega e entregue ao painel (que guarda neste computador, por prazo). Um de cada vez, com pausa, e só o que cabe no limite: nunca em rajada.
  const PRE_TIPOS = /^(image|video|ptt|audio|document|sticker)$/, preFila = [], preVistos = new Set();
  let preRodando = false, preUltimo = 0;
  const b64De = async (blob) => { const b = new Uint8Array(await blob.arrayBuffer()); let bin = ''; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(bin); };
  const preEnfileira = (msg, status) => {
    const cfg = window.__azRecuperar; if (!cfg?.antecipar || !msg?.id) return;
    const tipo = String(msg.type || ''), idStr = msg.id._serialized || '';
    const qual = status ? 'status' : tipo === 'ptt' ? 'audio' : tipo;   // v1.62.1: só os tipos escolhidos na caixinha
    if (!cfg.tipos.includes(qual)) return;
    if (!PRE_TIPOS.test(tipo) || !idStr || msg.id.fromMe || msg.isViewOnce === true || msg.viewOnce === true || preVistos.has(idStr)) return;
    const chatId = sid(msg.id.remote) || '', grupo = /@g\.us$/.test(chatId);
    if ((grupo && !cfg.grupos) || (Number(msg.size) || 0) > cfg.maxBytes) return;
    preVistos.add(idStr); if (preVistos.size > 5000) preVistos.clear();
    if (preFila.length >= 40) return;                                       // fila cheia: descarta (nunca acumula atrás do WhatsApp)
    preFila.push({ id: idStr, cod: msg.id.id || '', chatId, tipo, status: !!status, mime: String(msg.mimetype || ''), nome: String(msg.filename || '').slice(0, 120) });
    preRoda();
  };
  const preRoda = async () => {
    if (preRodando) return; preRodando = true;
    try {
      while (preFila.length && window.__azRecuperar?.antecipar) {
        const it = preFila.shift(), espera = 1500 - (Date.now() - preUltimo); if (espera > 0) await new Promise((r) => setTimeout(r, espera));
        preUltimo = Date.now();
        try {
          const blob = await WPP.chat.downloadMedia(it.id); if (!blob || blob.size > window.__azRecuperar.maxBytes) continue;
          post({ kind: 'evt', type: 'msg_pre_midia', pre: { ...it, mime: blob.type || it.mime || '', bytes: blob.size, b64: await b64De(blob) } });
        } catch { /* o WhatsApp não devolveu o arquivo: fica sem cópia antecipada */ }
      }
    } finally { preRodando = false; }
  };
  // Status: o WhatsApp não avisa cada status novo pelo mesmo caminho; confere a lista de status carregados de tempos em tempos. Na 1ª conferência só marca os que já existiam.
  let preStatusIniciado = false;
  const preStatusVarre = () => {
    try {
      if (!window.__azRecuperar?.antecipar) return;
      const lista = WPP.whatsapp.StatusV3Store?.getModelsArray?.() || [], primeira = !preStatusIniciado; preStatusIniciado = true; let n = 0;
      for (const s of lista) for (const m of s.msgs?.getModelsArray?.() || []) {
        const idStr = m?.id?._serialized; if (!idStr || preVistos.has(idStr)) continue;
        if (primeira) { preVistos.add(idStr); continue; }
        if (n++ < 10) preEnfileira(m, true);
      }
    } catch { /* sem a lista de status */ }
  };
  setInterval(preStatusVarre, 45000);
  // v1.68.19 (Johon: conversa lida segue em "Não lidas"): limpa sozinho o contador preso. Só conversa individual com visto pendente, sem mensagem nova do contato, sem marca manual "não lida", mensagem mais recente com 2+ min e aba visível.
  const limpaFantasmas = async () => {
    if (LEITURA || document.hidden || !window.WPP?.whatsapp?.ChatStore) return;
    try {
      const agora = Date.now() / 1000; let n = 0;
      for (const c of WPP.whatsapp.ChatStore.getModelsArray()) {
        if (n >= 3) break;
        if (c.isGroup || c.markedUnread || !(c.unreadCount > 0) || !(c.pendingSeenCount > 0)) continue;
        const ms = c.msgs.getModelsArray(), u = ms[ms.length - 1];
        if (!u || ms.some((m) => m.isNewMsg && !m.id.fromMe) || agora - (u.t || 0) < 120) continue;
        n++; await WPP.chat.markIsRead(c.id._serialized);
        window.__azCedo?.marco?.('contador preso limpo (conversa individual sem mensagem nova)');
      }
    } catch { /* sem a lista de conversas: tenta no próximo ciclo */ }
  };
  setInterval(limpaFantasmas, 60000);
  const api = {
    // Recado com música: estado (para o painel e para o pacote), escrever e limpar. Só escreve com exemplo aprendido.
    recadoEstado: (instalar = true) => {
      const m = loadMod(RECADO_MOD), f = m?.setMyTextStatus, ok = typeof f === 'function', mol = recadoMolde();
      if (ok && instalar) recadoGancho();
      return { modulo: ok, exporta: ok ? Object.keys(m).slice(0, 12) : [], assinatura: ok ? String(f.__azRecado || f).replace(/\s+/g, ' ').slice(0, 700) : '', exemplo: !!mol?.args?.some(achaTexto),
        molde: mol ? { quando: mol.padrao ? 'formato padrão do WhatsApp' : new Date(mol.t).toLocaleString('pt-BR'), args: mol.args } : null, ultimo: recadoUlt };
    },
    recadoTexto: (texto, seg = EXEMPLO_SEG) => recadoEscreve(String(texto || '').slice(0, 50), Number(seg) || EXEMPLO_SEG),
    recadoLimpar: () => recadoEscreve('', EXEMPLO_SEG),
    // Liga/desliga a sonda do servidor (fica guardado neste navegador; ligada, entra sozinha a cada abertura do WhatsApp)
    sondaServidor: (on) => { if (on) { ls.set(SRV, '1'); srvInstala(); } else { ls.set(SRV, '0'); ls.del('az-sonda-antes'); srvTira(); } return srvEstado(); },
    // v1.63.1 (Johon: "limpar os logs para ver o que a nova atualização traz"): zera o que a sonda anotou (igual ao "Limpar Registro" do app). Não mexe em opções nem no que foi configurado.
    limparRegistros: () => { for (const k of ['traco', 'ultimos', 'chegadas', 'erros', 'falhas']) srv[k].length = 0; for (const k of ['vistos', 'contagem', 'errosConta', 'porAcao', 'estranhas', 'porOrigem']) srv[k] = {};
      if (cedo) for (const k of ['marcos', 'socket', 'workers', 'erros']) if (Array.isArray(cedo[k])) cedo[k].length = 0;
      ls.del('az-sonda-antes'); ls.del('az-evidencia-limite'); return true; },
    // v1.63.2 (Johon: "precisamos ler tudo e entender tudo"): o TEXTO das funções do WhatsApp que importam para o que a extensão usa (conta, identificadores LID/número, envio, grupos, privacidade).
    // Só código do WhatsApp (nada de conversa); cada função até 1500 letras, no máximo ~1,5 MB. `extra` = nomes de módulo/função a incluir (ex.: os que apareceram em erros).
    codigoWA: (extra = []) => { const re = new RegExp('UserPrefs|MeUser|LidMigrat|LidPn|WidFactory|WAWebWid|SendMsg|SendTextMsg|SendContact|VCard|GroupMembership|MembershipRequest|PrivacyToken|Capping' + (extra.length ? '|' + extra.map((x) => String(x).replace(/[^\w]/g, '')).filter(Boolean).join('|') : ''), 'i'), out = {}; let total = 0, mods = 0;
      try { const mm = WPP.loader.__debug?.().modulesMap || {};
        for (const id of Object.keys(mm)) { if (total > 1.5e6) break; if (!mm[id]?.factoryFinished || !re.test(id)) continue; let m = null; try { m = loadMod(id); } catch { m = null; } if (!m || typeof m !== 'object') continue;
          const o = {}; for (const k of Object.keys(m).slice(0, 80)) { let f; try { f = m[k]; } catch { continue; } if (typeof f !== 'function') continue; let t = ''; try { t = Function.prototype.toString.call(f).slice(0, 1500); } catch { continue; } o[k] = t; total += t.length; }
          if (Object.keys(o).length) { out[id] = o; mods++; } } } catch { /* sem registro */ }
      return { modulos: mods, letras: total, codigo: out, pilhas: window.__azPilhas || [] }; },
    // v1.63.3 (Johon: "não quero nada faltando", "precisamos entender tudo"): TODOS os módulos que o WhatsApp já carregou, o texto COMPLETO de cada função exportada (sem corte) e, se o registro guardar, o texto da fábrica do módulo
    // (onde ficam os corpos das funções assíncronas). `codigoIds` lista e mostra a forma do registro; `codigoLote(ids)` devolve um pedaço (a extensão junta). Só código do WhatsApp; nenhuma conversa.
    codigoIds: () => { let mm = {}; try { mm = WPP.loader.__debug?.().modulesMap || {}; } catch { mm = {}; } const todos = Object.keys(mm), ids = todos.filter((id) => mm[id]?.factoryFinished); let forma = null;
      try { const r = mm[ids[0]]; forma = Object.fromEntries(Object.keys(r).map((k) => [k, r[k] === null ? 'null' : Array.isArray(r[k]) ? 'array' : typeof r[k]])); } catch { forma = null; } return { total: todos.length, carregados: ids.length, forma, ids }; },
    codigoLote: (ids = []) => { let mm = {}; try { mm = WPP.loader.__debug?.().modulesMap || {}; } catch { mm = {}; } const out = {};
      for (const id of ids) { const rec = mm[id] || {}, o = {}; let fab = ''; for (const k of ['factory', 'f', 'fn', 'exec', '_factory', 'callback', 'load']) { try { if (typeof rec[k] === 'function') { fab = Function.prototype.toString.call(rec[k]); break; } } catch { /* sem texto */ } }
        let m = null; try { m = loadMod(id); } catch { m = null; }
        if (m && (typeof m === 'object' || typeof m === 'function')) { let ks = []; try { ks = Object.keys(m); } catch { ks = []; } for (const k of ks.slice(0, 400)) { let f; try { f = m[k]; } catch { continue; } if (typeof f !== 'function') continue; try { o[k] = Function.prototype.toString.call(f); } catch { /* sem texto */ } } }
        if (fab || Object.keys(o).length) out[id] = { ...(fab ? { fabrica: fab } : {}), funcoes: o }; }
      return out; },
    ready: () => { const ok = isReady(); if (ok) compatLid(); return ok; },
    auditoria: () => ({ externas, recusadas, ultimas: auditoria.slice(-30) }),
    // Quem é este contato? (salvo na agenda? quais etiquetas?) Decide se o robô atende.
    contatoInfo: async (chatId) => {
      const out = { id: chatId, nome: '', salvo: null, etiquetas: [] };
      let nome = '';
      try { const ch = await WPP.chat.find(toWid(chatId)); if (ch) { nome = info(ch).name || ''; out.etiquetas = (ch.labels || []).map((x) => String(x?.id ?? x)); } } catch { /* sem chat */ }
      try {
        const ct = await WPP.contact.get(toWid(chatId));
        if (ct && typeof ct.isMyContact === 'boolean') out.salvo = ct.isMyContact;
        else if (ct && ['boolean', 'number'].includes(typeof ct.isAddressBookContact)) out.salvo = !!ct.isAddressBookContact;
      } catch { /* plano B abaixo */ }
      out.nome = nome;
      if (out.salvo === null) out.salvo = !/^\+?[\d\s()\-]{8,}$/.test(String(nome).trim()); // plano B: contato sem nome salvo aparece como número
      return out;
    },
    activeChat: () => {
      const c = WPP.chat.getActiveChat();
      return c ? info(c) : null;
    },
    chatInfo: async (ids) => {
      const out = [];
      for (const id of ids) {
        try {
          let c = null; try { c = WPP.whatsapp.ChatStore?.get?.(toWid(id)) || null; } catch { /* sem a memória */ }   // v1.52.1: memória do WhatsApp primeiro (era média de 1,4 s perguntando ao servidor)
          if (!c) c = await WPP.chat.find(toWid(id));
          if (c) out.push(info(c));
          else out.push({ id, name: id.split('@')[0], unread: 0, t: 0, missing: true });
        } catch {
          out.push({ id, name: id.split('@')[0], unread: 0, t: 0, missing: true });
        }
      }
      return out;
    },
    openChat: async (id) => { await abrirLendo(await resolve(id)); return true; },
    startChat: async (number, text) => {
      const r = await WPP.contact.queryExists(number + '@c.us');
      if (!r) return { exists: false };
      const id = await resolve(sid(r.wid));
      await abrirLendo(id);
      if (text) { await sleep(500); await WPP.chat.setInputText(text, id); }
      return { exists: true, id };
    },
    setInputText: async (text) => { await WPP.chat.setInputText(text); return true; },
    sendActive: async (text) => {
      const c = WPP.chat.getActiveChat();
      if (!c) throw new Error('nenhuma conversa aberta');
      await WPP.chat.setInputText('', c.id._serialized);
      await WPP.chat.sendTextMessage(c.id._serialized, text, { createChat: true, waitForAck: false });
      return true;
    },
    // Conversas para o envio em lote (grupos e contatos; sem status, canais e listas de transmissão)
    listChats: async () => (await WPP.chat.list())
      .map((c) => ({ ...info(c), id: sid(c.id) }))
      .filter((c) => /@(c\.us|lid|g\.us)$/.test(c.id))
      .sort((a, b) => b.t - a.t),
    // Fila "aguardando resposta": conversas cuja ÚLTIMA mensagem é do cliente (não sua), há pelo menos `min` minutos.
    // Ignora arquivadas (inclui as ocultas), avisos do sistema e, se pedido, grupos. Mais antigas primeiro.
    aguardando: async (min = 15, grupos = false) => {
      const agora = Date.now() / 1000;
      const SISTEMA = /^(e2e_notification|notification_template|gp2|protocol|ciphertext|revoked|broadcast_notification|newsletter_notification)$/;
      const out = [];
      for (const c of await WPP.chat.list()) {
        const id = sid(c.id);
        if (!/@(c\.us|lid|g\.us)$/.test(id) || c.archive || (c.isGroup && !grupos)) continue;
        const msgs = c.msgs?.getModelsArray?.() || c.msgs?._models || [];
        let m = null;
        for (let i = msgs.length - 1; i >= 0; i--) if (!SISTEMA.test(msgs[i].type || '')) { m = msgs[i]; break; }
        if (!m || m.id?.fromMe || !m.t || agora - m.t < min * 60) continue;
        out.push({ ...info(c), desde: m.t, tipo: m.type, previa: m.type === 'chat' ? String(m.body || '').slice(0, 70) : '' });
      }
      return out.sort((a, b) => a.desde - b.desde);
    },
    // ---- Status (stories) ----
    sendStatus: async (kind, data, opts = {}) => {
      if (kind === 'text') await WPP.status.sendTextStatus(data, opts);
      else if (kind === 'image') await WPP.status.sendImageStatus(data, opts);
      else if (kind === 'video') await WPP.status.sendVideoStatus(data, opts);
      else throw new Error('o status só aceita texto, foto ou vídeo');
      return true;
    },
    // Meus status das últimas 24h (miniatura vem do body das mídias, que o WhatsApp guarda como jpeg base64)
    // A lista local pode guardar "fantasmas": envios que nunca chegaram ao servidor (ack < 1, ex.: o envio estourou o
    // tempo) e status vencidos. Vencidos saem; os não publicados vêm marcados (publicado: false).
    myStatus: async () => {
      const st = await WPP.status.getMyStatus();
      const msgs = st?.msgs?.getModelsArray?.() || st?.msgs?._models || [];
      const limite = Date.now() / 1000 - 86400, tomb = lerTomb(), out = [];
      for (const m of msgs.filter((x) => !x.isRevoked && x.type !== 'revoked' && (x.t || 0) > limite)) {
        const id = m.id._serialized;
        // v1.55.5 (Johon: "se foi apagado, limpar da memória"): o servidor confirmou que apagou e já passaram 2 min, mas o WhatsApp Web ainda guarda:
        // tira da memória deste computador. Se não conseguir tirar, segue na lista marcado como confirmado (o painel deixa fora, com "Mostrar").
        if (tomb[id]?.ok === true && Date.now() - tomb[id].t > 120000) {
          let saiu = false; try { st.msgs.remove(m); saiu = !(st.msgs.getModelsArray?.() || st.msgs._models || []).includes(m); } catch { saiu = false; }
          if (saiu) { window.__azStLimpos = (window.__azStLimpos || 0) + 1; continue; }
        }
        // o modelo do StatusV3 é "leve" (sem miniatura); o completo vem do MsgStore
        const f = (await Promise.resolve().then(() => WPP.chat.getMessageById(id)).catch(() => null)) || m;
        const ack = f.ack ?? m.ack ?? null, tipo = f.type || m.type;
        out.push({
          id, type: tipo, t: m.t || 0, ack,
          publicado: !(typeof ack === 'number' && ack < 1),
          text: tipo === 'chat' ? f.body || '' : f.caption || m.caption || '',
          thumb: (tipo === 'image' || tipo === 'video') && typeof f.body === 'string' && f.body.length > 20 && f.body.length < 400000 ? 'data:image/jpeg;base64,' + f.body : null,
          bg: typeof f.backgroundColor === 'number' ? '#' + (f.backgroundColor >>> 0).toString(16).padStart(8, '0').slice(2) : null,
          temMidia: tipo === 'chat' ? null : !!(f.directPath || f.mediaKey || f.filehash), // sem isso a miniatura/arquivo não existe mais
          voltou: !!tomb[id], tentativas: tomb[id]?.n || 0, apagadoEm: tomb[id]?.t || 0, confirmado: tomb[id]?.ok === true,
        });
      }
      return out.sort((a, b) => b.t - a.t);
    },
    // v1.70.0 (Johon: "não está dando para pré-visualizar o status"): quando o WhatsApp não traz a miniatura pronta, gera uma do próprio arquivo (foto reduzida ou 1º quadro do vídeo).
    statusMiniatura: async (id) => {
      const blob = await WPP.chat.downloadMedia(id);
      if (!blob || blob.size > 40e6) return null;
      const W = 480, url = URL.createObjectURL(blob);
      try {
        const el = blob.type.startsWith('video') ? document.createElement('video') : new Image();
        await new Promise((ok, no) => {
          if (el.tagName === 'VIDEO') { el.muted = true; el.preload = 'auto'; el.onloadeddata = () => { el.currentTime = Math.min(0.2, (el.duration || 1) / 2); }; el.onseeked = ok; } else el.onload = ok;
          el.onerror = () => no(new Error('não abriu o arquivo')); el.src = url; setTimeout(() => no(new Error('demorou')), 15000);
        });
        const w0 = el.videoWidth || el.naturalWidth, h0 = el.videoHeight || el.naturalHeight; if (!w0 || !h0) return null;
        const c = document.createElement('canvas'); c.width = Math.min(W, w0); c.height = Math.round(c.width * h0 / w0);
        c.getContext('2d').drawImage(el, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', 0.7);
      } finally { URL.revokeObjectURL(url); }
    },
    // v1.70.0: lê um status meu (texto, foto ou vídeo) por inteiro para republicar quando vencer. O arquivo vem do próprio WhatsApp, sem recomprimir.
    statusConteudo: async (id) => {
      const f = await Promise.resolve().then(() => WPP.chat.getMessageById(id)).catch(() => null);
      if (!f) throw new Error('status não encontrado (já expirou ou foi apagado?)');
      if (f.type === 'chat') return { tipo: 'text', texto: f.body || '', bg: typeof f.backgroundColor === 'number' ? '#' + (f.backgroundColor >>> 0).toString(16).padStart(8, '0').slice(2) : null };
      if (f.type !== 'image' && f.type !== 'video') throw new Error('só texto, foto ou vídeo');
      const blob = await WPP.chat.downloadMedia(id);
      if (!blob) throw new Error('o WhatsApp não tem mais o arquivo deste status');
      if (blob.size > 64e6) throw new Error('arquivo grande demais (' + Math.round(blob.size / 1e6) + ' MB)');
      const dataUrl = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
      return { tipo: f.type, legenda: f.caption || '', mime: blob.type || '', dataUrl };
    },
    // WPP.status.remove procura o status pelo número (getMaybeMePnUser) e falha em contas já migradas para @lid.
    // Por isso usamos o status que getMyStatus acha e chamamos a função interna de revogar do WhatsApp.
    // Apagar um status meu: tenta os caminhos em ordem e confere se ele sumiu de verdade depois de cada um.
    // O caminho que funcionou fica salvo (localStorage do WhatsApp) e é tentado primeiro nas próximas vezes.
    removeStatus: async (id) => {
      const mine = WPP.whatsapp.StatusV3Store?.getMyStatus?.() || (await WPP.status.getMyStatus());
      const lista = () => mine?.msgs?.getModelsArray?.() || mine?.msgs?._models || [];
      const daLista = lista().find((m) => m.id._serialized === id);
      if (!daLista) throw new Error('status não encontrado (já expirou ou foi apagado?)');
      // depois de recarregar a página o modelo do StatusV3 é "leve"; o revogar precisa do modelo completo do MsgStore
      const msg = (await Promise.resolve().then(() => WPP.chat.getMessageById(id)).catch(() => null)) || daLista;
      const sumiu = () => { const m = lista().find((x) => x.id._serialized === id); return !m || m.isRevoked || m.type === 'revoked'; };
      const confere = async () => { for (let i = 0; i < 20 && !sumiu(); i++) await sleep(250); return sumiu(); };
      // Nunca chegou ao servidor (ack < 1) ou já venceu: não há o que revogar para os contatos, é só lixo local.
      // Apaga "só para mim" e, se ainda ficar, tira da lista desta sessão.
      // "sumiu e continua sumido": o WhatsApp às vezes recria o status logo depois (reenvio/sincronização). Por isso confere de novo.
      const sumiuMesmo = async () => { if (!(await confere())) return false; await sleep(esperaVolta()); return sumiu(); };
      if ((typeof msg.ack === 'number' && msg.ack < 1) || (msg.t || 0) < Date.now() / 1000 - 86400) {
        try { await WPP.chat.deleteMessage('status@broadcast', id, true, false); } catch { /* tenta tirar da lista abaixo */ }
        if (!(await confere())) { try { mine.msgs.remove(daLista); } catch { /* sem remove */ } }
        if (sumiu()) { await sleep(esperaVolta()); if (sumiu()) { marcarApagado(id); return 'local (não publicado)'; } }
      }
      const metodos = await metodosApagar(mine);
      const salvo = viaSalva();
      const peso = (m) => (naoPersistiu.has(m.nome) ? 2 : m.nome === salvo ? 0 : 1);
      metodos.sort((x, y) => peso(x) - peso(y));
      const erros = [];
      for (const mt of metodos) {
        let aceito = null;
        try { aceito = revogouMesmo(await mt.fn(msg)); } catch (e) { erros.push(`${mt.nome}: ${e?.message || e}`); continue; }
        if (aceito === false) { erros.push(`${mt.nome}: o servidor do WhatsApp recusou o pedido de apagar`); continue; }
        // v1.56.3 (pacote de 14/11 22:33, com a sonda): o servidor confirma em ~1 s (ack class=status, edit=7), mas cada apagar levava 7 a 14 s esperando
        // "será que volta?". Com a confirmação do servidor não precisa: espera a lista local soltar (até 5 s) e, se não soltar, tira da memória.
        if (aceito === true) {
          if (!(await confere())) { try { mine.msgs.remove(lista().find((x) => x.id._serialized === id)); } catch { /* fica marcado como confirmado: a lista do painel deixa fora */ } }
          try { localStorage.setItem(VIA, mt.nome); } catch { /* sem storage */ }
          marcarApagado(id, true);
          return mt.nome;
        }
        if (await sumiuMesmo()) {
          try { localStorage.setItem(VIA, mt.nome); } catch { /* sem storage */ }
          marcarApagado(id, aceito);
          // v1.54.7: o pacote de 11/11 tinha 8 status que VOLTARAM minutos depois. Confere de novo em 1 min; se voltou, esse caminho perde a vez e o registro avisa.
          setTimeout(() => {
            if (sumiu()) return;
            naoPersistiu.add(mt.nome);
            try { if (localStorage.getItem(VIA) === mt.nome) localStorage.removeItem(VIA); } catch { /* sem storage */ }
            post({ kind: 'evt', type: 'console', origem: 'extensao', msg: `status voltou 1 min depois de apagado por ${mt.nome}; da próxima vez tento outro caminho primeiro` });
          }, 60000);
          return mt.nome;
        }
        if (sumiu()) erros.push(`${mt.nome}: sumiu mas voltou sozinho`), naoPersistiu.add(mt.nome);
        else erros.push(`${mt.nome}: chamado, mas o status continua`);
      }
      try { localStorage.removeItem(VIA); } catch { /* sem storage */ } // o diagnóstico não deve dizer "funcionou da última vez"
      throw new Error('não consegui apagar. Tentativas: ' + (erros.join(' | ') || 'nenhum método disponível'));
    },
    // Limites do próprio WhatsApp lidos das chaves de configuração (só leitura). Servem para avisar ANTES de enviar algo que vai falhar.
    // v1.68.14 (Johon: a conversa continua em "Não lidas" mesmo depois de aberta): FOTO do estado de leitura das conversas que o WhatsApp deste navegador considera não lidas. Só números e marcas, sem nome/telefone/texto (id vira apelido).
    estadoLeitura: () => {
      const l = WPP.whatsapp.ChatStore.getModelsArray(), ap = (s) => { let x = 0; for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0; return '#' + ((x >>> 0) % 65536).toString(16).padStart(4, '0'); };
      const nl = l.filter((c) => (c.unreadCount != null && c.unreadCount !== 0) || c.markedUnread), agora = Date.now() / 1000;
      return { conversas: l.length, naoLidasPeloContador: nl.length, aba: (() => { try { return document.hidden ? 'segundo plano' : (document.hasFocus() ? 'em foco' : 'sem foco'); } catch { return '?'; } })(),
        itens: nl.slice(0, 30).map((c) => { let ult = null, n = 0, novas = 0; try { const ms = c.msgs.getModelsArray(); n = ms.length; novas = ms.filter((m) => m.isNewMsg && !m.id.fromMe).length; const u = ms[n - 1]; if (u) ult = { minha: !!u.id.fromMe, tipo: u.type, idadeH: Math.round((agora - (u.t || 0)) / 3600), ack: u.ack }; } catch { /* sem mensagens carregadas */ }
          return { id: ap(String(c.id._serialized || '')), servidor: c.id.server, grupo: !!c.isGroup, arquivada: !!c.archive, silenciada: !!(c.mute && c.mute.isMuted), unread: c.unreadCount, marcadaNaoLida: c.markedUnread, pendenteDeVisto: c.pendingSeenCount, mencao: c.unreadMentionCount, msgsCarregadas: n, novasDoContato: novas, ultima: ult }; }) };
    },
    limitesWA: () => {
      const mapa = new Map(recursosInternos().map((r) => [r.nome, r.valor]));
      const n = (k) => { const v = mapa.get(k); return typeof v === 'number' ? v : (v != null && v !== '' && !Number.isNaN(+v) ? +v : null); };
      const dias = n('scheduled_messages_window_duration_max_seconds'), hist = n('group_history_new_user_threshold_secs');
      const b = (k) => { const v = mapa.get(k); return v === true || v === 'true' ? true : v === false || v === 'false' ? false : null; };
      // v1.63.0: TODOS os números de limite que o WhatsApp manda para a conta (nome da chave → valor), para o pacote cruzar com as funções que os leem (limitesAtlas)
      const catalogo = {}; for (const [k, v] of mapa) { if (typeof v === 'number' && /limit|max_|_max|capping|quota|daily|per_day|threshold|ceiling/i.test(k)) catalogo[k] = v; }
      return { catalogo, membrosGrupo: n('group_size_limit'), statusMidiaMB: n('default_status_media_limit_mb'), statusVideoSeg: n('status_video_max_duration'),
        midiaMB: n('default_media_limit_mb'), videoMB: n('default_video_limit_mb'), msgsFixadas: n('pinned_messages_m2_pin_max'), selecaoMidias: n('media_picker_select_limit'),
        editarMin: n('message_edit_window_duration_seconds') ? Math.round(n('message_edit_window_duration_seconds') / 60) : null, opcoesEnquete: n('poll_option_count'),
        descGrupo: n('group_description_length'), assuntoGrupo: n('group_max_subject'), agendarDias: dias ? Math.round(dias / 86400) : null,
        // v1.47.5: o que o WhatsApp controla/observa NA SUA CONTA (só leitura, para respeitar; nunca para burlar)
        vigia: { tetoNovas: b('wa_individual_new_chat_msg_capping_enabled'), tetoNovasLimite: n('wa_individual_new_chat_msg_capping_limit'), tetoConversasLimite: n('wa_individual_new_chat_thread_capping_limit'),
          tetoAvisoPct: n('new_chat_msg_capping_first_warning_threshold_percentage'), transmissao: n('smba_business_broadcast_recipient_limit'), transmissaoPremium: n('smbi_premium_broadcast_max_recipient_limit'),
          denunciaAntes: b('enable_spam_reporting_pre_logging'), desconhecido: b('unknown_user_persistence_logging_enabled'), historicoGrupoDias: hist ? Math.round(hist / 86400) : null } };
    },
    // Tema do próprio WhatsApp ('dark' | 'light' | 'system'); fica salvo e a wa-js recarrega a página.
    setTheme: async (t) => { await WPP.conn.setTheme(t); return true; },
    sendText: async (id, text) => { compatLid(); await WPP.chat.sendTextMessage(id, text, { createChat: true }); return true; },
    sendFile: async (id, dataUrl, opts) => { compatLid(); await WPP.chat.sendFileMessage(id, dataUrl, { createChat: true, ...opts }); return true; },
    composing: async (id, s) => { await WPP.chat.markIsComposing(id, s * 1000); await sleep(s * 1000); return true; },
    recording: async (id, s) => { await WPP.chat.markIsRecording(id, s * 1000); await sleep(s * 1000); return true; },
    archive: async (id, v) => { await WPP.chat.archive(id, v); return true; },
    markUnread: async (id) => { await WPP.chat.markIsUnread(id); return true; },
    sendContact: async (id, numero, nome) => { compatLid(); await WPP.chat.sendVCardContactMessage(id, { id: numero + '@c.us', name: nome }); return true; },
    block: async (id) => { await (WPP.blocklist?.blockContact || WPP.contact.blockContact)(id); return true; },
    // Fixar do AtendeZap (mesmo mecanismo do original): chat.pin = timestamp só neste navegador,
    // sem limite de 3 e sem ir ao servidor. Quem está mais acima na lista recebe o maior valor.
    // v1.47.5: roda a cada 20 s. Antes procurava cada fixada no servidor (média de 5 s, pico de 4,6 min no pacote de 06/11).
    // Agora usa a memória do WhatsApp (na hora); só pergunta ao servidor o que não está lá, e uma conversa que não existe mais só é perguntada de novo em 10 min.
    applyPins: async (ids, removed = []) => {
      const achar = async (id) => {
        try { const c = WPP.whatsapp.ChatStore?.get?.(toWid(id)); if (c) return c; } catch { /* sem a memória: vai ao servidor */ }
        if ((pinSemChat.get(id) || 0) > Date.now()) return null;
        const c = await WPP.chat.find(toWid(id)).catch(() => null); if (!c) pinSemChat.set(id, Date.now() + 600000); return c;
      };
      for (const id of removed) { const c = await achar(id); if (c) delete c.__x_pin; }
      // v1.48: se as fixadas já estão na ordem certa, não regrava. Cada regravação faz o WhatsApp reorganizar a lista INTEIRA (antes, a cada 20 s).
      const cs = (await Promise.all(ids.map(achar))).filter(Boolean);
      if (!removed.length && cs.every((c, i) => c.pin > 0 && (i === 0 || cs[i - 1].pin > c.pin))) return true;
      const base = Date.now();
      comRolagem(() => cs.forEach((c, i) => { c.pin = base + cs.length - i; }));
      return true;
    },
    // ---- Limpar conversas antigas (v1.48) ----
    // Só a data da última mensagem, não lidas, fixada e quantas etiquetas: nada de conteúdo.
    limpezaListar: async () => (await WPP.chat.list()).map((c) => { const id = sid(c.id) || ''; return { id, nome: info(c).name || '', grupo: id.endsWith('@g.us'), t: c.t || 0, unread: c.unreadCount || 0, pin: !!c.pin, labels: (c.labels || []).length }; }),
    // Conversa individual: limpa mantendo as mensagens com estrela; se não sobrou nenhuma, apaga a conversa. Grupo NUNCA passa por aqui.
    limpezaApagar: async (id, tEsperado) => {
      if (!/@(c\.us|lid)$/.test(String(id))) throw new Error('só conversa individual');
      // v1.68.12: a lista pode ter sido lida horas antes; relê na hora e NÃO apaga o que mudou (mensagem nova, fixada, etiqueta, não lida)
      try { const c0 = WPP.whatsapp.ChatStore.get(id); if (c0 && ((tEsperado && (c0.t || 0) > tEsperado) || c0.pin || (c0.unreadCount || 0) !== 0 || (c0.labels && c0.labels.length))) return { pulou: 'a conversa mudou desde a leitura' }; } catch { /* sem a memória do WhatsApp: segue como antes */ }
      await WPP.chat.clear(id, true);
      const resto = await WPP.chat.getMessages(id, { count: -1 }).catch(() => []);
      if ((resto || []).some((m) => m?.star)) return { ficou: 'estrela' };
      await WPP.chat.delete(id); return { apagou: true };
    },
    // Grupo: ids das mensagens com mais de N dias (as com estrela ficam). Só o que este computador tem carregado.
    limpezaGrupoVelhas: async (id, dias) => {
      if (!String(id).endsWith('@g.us')) throw new Error('só grupo');
      const msgs = await WPP.chat.getMessages(id, { count: -1 }), lim = Date.now() - dias * 864e5;
      return { total: msgs.length, velhas: msgs.filter((m) => m?.t > 0 && m.t * 1000 <= lim && !m.star).map((m) => m.id?._serialized).filter(Boolean) };
    },
    // Apaga SÓ PARA VOCÊ (revoke = false): os outros participantes continuam vendo. Nunca sai do grupo.
    limpezaGrupoApagar: async (id, ids) => {
      if (!String(id).endsWith('@g.us')) throw new Error('só grupo');
      // v1.48.1: WPP.chat.deleteMessage apaga UMA por vez por dentro (um aviso "Mensagem apagada para mim" por mensagem e, em grupo, um "sou admin?" por mensagem).
      // Aqui vai a lista inteira numa chamada só do próprio WhatsApp (o mesmo Cmd.sendDeleteMsgs que a wa-js usa): um aviso por lote. O painel manda lotes de até 100.
      const Cmd = WPP.whatsapp?.Cmd, chat = WPP.whatsapp?.ChatStore?.get?.(id) || await WPP.chat.find(id).catch(() => null);
      const msgs = typeof Cmd?.sendDeleteMsgs === 'function' && chat ? (await WPP.chat.getMessageById(ids).catch(() => [])).filter(Boolean) : [];
      if (msgs.length) { await Cmd.sendDeleteMsgs(chat, { type: 'message', list: msgs }, false); return { n: msgs.length }; }
      await WPP.chat.deleteMessage(id, ids, false, false); return { n: ids.length };   // sem o caminho direto: o antigo (devagar, um aviso por mensagem)
    },
    // ---- Pedidos para entrar no grupo (v1.12) ----
    // pedidosLista: grupos em que você é admin e que têm pedidos pendentes (ids = só esses grupos; vazio = todos).
    pedidosLista: async (ids) => {
      const todos = (await WPP.chat.list()).filter((c) => (sid(c.id) || '').endsWith('@g.us'));
      const alvo = Array.isArray(ids) && ids.length ? todos.filter((c) => ids.includes(sid(c.id))) : todos;
      const out = [];
      const um = async (c) => {
        const id = sid(c.id);
        if (c.groupMetadata?.membershipApprovalMode === false) return; // sem aprovação de membros: não tem pedidos
        try { if (!(await WPP.group.iAmAdmin(id))) return; } catch { return; }
        try { const r = await WPP.group.getMembershipRequests(id); if (r?.length) out.push({ id, name: info(c).name, n: r.length }); } catch { /* sem acesso */ }
      };
      for (let i = 0; i < alvo.length; i += 6) await Promise.all(alvo.slice(i, i + 6).map(um));
      return out.sort((a, b) => b.n - a.n);
    },
    // pedidosPlano: prévia (executar=false) ou aprovação (executar=true) dos pedidos de `grupos`, na ordem dada.
    // conjuntos = [[idGrupo, idGrupo…]…]: quem JÁ está em outro grupo do mesmo conjunto (ou acabou de ser aprovado em um)
    // não é aprovado: fica pendente (ou é recusado, se recusar=true). Aprova em lotes de 20 com pausa entre eles.
    pedidosPlano: async (grupos, conjuntos = [], opc = {}) => {
      const { executar = false, recusar = false, excedente = false } = opc;
      // v1.54.4: quem já recebeu convite (últimos 3 dias) não é adicionado de novo: cada tentativa gera convite novo e o anterior "expira".
      const convidados = new Set((opc.convidados || []).map(String));
      const nomeDe = {};
      for (const c of await WPP.chat.list()) { const i = sid(c.id); if (i && i.endsWith('@g.us')) nomeDe[i] = info(c).name; }
      const limInf = await limiteGrupo(), lim = limInf ?? 1e9;   // sem limite informado: 1e9 (o servidor decide e diz)
      const userDe = (x) => { const w = x?.id ?? x; return String(w?.user || String(w?._serialized || w || '').split('@')[0]); };
      const cache = new Map(); // grupo -> Set de "usuários" (parte antes do @)
      // v1.54.5: todas as formas conhecidas de um id (telefone e @lid), pelas funções do WhatsApp (estão no mapa: getPhoneNumber, getCurrentLid, getPnForLid)
      const FN = WPP.whatsapp.functions || {};
      const outrasFormas = (w, modelo) => {
        const out = new Set([userDe(w)]);
        const add = (x) => { if (x) out.add(userDe(x)); };
        try { add(modelo?.phoneNumber); add(modelo?.lid); } catch { /* sem campos */ }
        try { const lid = w?.isLid?.() ?? String(w?._serialized || w).endsWith('@lid'); if (lid) { add(FN.getPhoneNumber?.(w)); add(FN.getPnForLid?.(w)); } else add(FN.getCurrentLid?.(w)); } catch { /* sem mapeamento */ }
        return out;
      };
      const membros = async (g) => {
        if (!cache.has(g)) {
          let lista = [];
          try { lista = await WPP.group.getParticipants(g); } catch { /* tenta pelo modelo */ }
          if (!lista?.length) {
            try { const gr = await WPP.group.ensureGroup(g); const ps = gr.groupMetadata.participants; lista = ps.getModelsArray?.() || ps.models || []; } catch { lista = []; }
          }
          // v1.54.5: cada membro pelas DUAS formas (telefone e código @lid). O pedido vem com @lid e o grupo pode listar pelo telefone
          // (ou o contrário): sem as duas, quem já está num grupo do conjunto não era reconhecido como duplicado.
          const set = new Set();
          for (const p of lista || []) for (const u of outrasFormas(p?.id ?? p, p)) set.add(u);
          cache.set(g, set);
        }
        return cache.get(g);
      };
      // quantos membros tem agora (contador do WhatsApp; senão o tamanho da lista) — e quanto já foi "ocupado" neste plano
      const ocupado = new Map();
      const ocup = async (g) => {
        if (!ocupado.has(g)) {
          let n = 0;
          try { n = (await WPP.chat.find(toWid(g)))?.groupMetadata?.participants?.length || 0; } catch { /* tenta abaixo */ }
          if (!n) { try { n = (await WPP.group.ensureGroup(g)).groupMetadata.participants.length || 0; } catch { /* usa a lista */ } }
          if (!n) n = (await membros(g)).size;
          ocupado.set(g, n);
        }
        return ocupado.get(g);
      };
      // todas as formas de identificar a pessoa (telefone e lid), porque o grupo pode listar de um jeito e o pedido de outro
      const formas = async (wid) => {
        const set = outrasFormas(wid?.id ?? wid);
        let tel = null;
        try {
          const e = await WPP.contact.getPnLidEntry(wid);
          if (e?.phoneNumber) { tel = userDe(e.phoneNumber); set.add(tel); }
          if (e?.lid) set.add(userDe(e.lid));
        } catch { /* sem mapeamento */ }
        const w = wid?.id ?? wid;
        if (!tel && w?.server === 'c.us') tel = userDe(w);
        return { set, tel, rotulo: tel ? '+' + tel : 'contato …' + userDe(wid).slice(-4) };
      };
      const irmaos = (g) => [...new Set(conjuntos.filter((c) => c.includes(g)).flat().filter((x) => x !== g))];
      // v1.54.6: onde procurar duplicado. dupTodos = todos os grupos em que você é admin (os conjuntos continuam só como DESTINO).
      let meusGrupos = null;
      if (opc.dupTodos) {
        meusGrupos = [];
        for (const c of await WPP.chat.list()) { const i = sid(c.id); if (!i || !i.endsWith('@g.us')) continue; try { if (await WPP.group.iAmAdmin(i)) meusGrupos.push(i); } catch { /* sem dados do grupo */ } }
      }
      const ondeDup = (g) => (meusGrupos ? meusGrupos.filter((x) => x !== g) : irmaos(g));
      const espera = (ms) => new Promise((r) => setTimeout(r, ms));
      const lotes = async (fn, widsList, tam = 20) => {
        let ok = 0, falhas = 0, erro = null, seguidas = 0, parou = false; const cods = {}, porItem = [];   // porItem (só com tam 1): deu certo? na ordem da lista   // cods: motivo da falha → quantas (só códigos/nomes de erro, sem dados de pessoas)
        for (let i = 0; i < widsList.length; i += tam) {
          const lote = widsList.slice(i, i + tam);
          try {
            const res = await fn(lote);
            const ruins = Array.isArray(res) ? res.filter((x) => x && (x.error || x.code >= 400)) : [];
            for (const x of ruins) { const e = x.error?.message || x.error || x.code; let k; try { k = (typeof e === 'object' ? JSON.stringify(e) : String(e)).slice(0, 80); } catch { k = '?'; } cods[k] = (cods[k] || 0) + 1; }   // v1.62.3: objeto de erro virava "[object Object]"
            const f = ruins.length; ok += lote.length - f; falhas += f; if (tam === 1) { porItem.push(f === 0); seguidas = f === 0 ? 0 : seguidas + 1; }
          } catch (e) { falhas += lote.length; erro = e?.message || String(e); if (tam === 1) { porItem.push(false); seguidas++; } }
          if (tam === 1 && seguidas >= 3 && i + tam < widsList.length) { parou = true; break; }   // v1.63.0: 3 recusas seguidas do servidor: para (o resto continua pendente)
          if (i + tam < widsList.length) await espera(1200);
        }
        return { ok, falhas, erro, cods, porItem, parou, restantes: parou ? widsList.length - porItem.length : 0 };
      };
      // v1.54.1: adicionar chamando o WhatsApp direto (sendAddParticipants), com o telefone e o código @lid que ele espera.
      const adicionarDireto = async (grupo, tel, lid) => {
        const F = WPP.whatsapp.functions, W = WPP.whatsapp.WidFactory;
        if (!F?.sendAddParticipants || !W?.createWid || !tel) throw new Error('sem caminho direto');
        const gs = toWid(grupo), lidW = (lid?.id ?? lid), pn = W.createWid(tel + '@c.us');
        const ch = WPP.chat.get(gs) || (await WPP.group.ensureGroup(gs)), gw = ch?.id || W.createWid(gs);
        const item = ch?.groupMetadata?.isLidAddressingMode ? { phoneNumber: pn, lid: typeof lidW === 'string' ? W.createWid(lidW) : lidW } : { phoneNumber: pn };
        const d = await F.sendAddParticipants(gw, [item]);
        if (d?.status >= 400) throw new Error('o WhatsApp recusou (' + d.status + ')');
        const out = {};
        for (const p of d?.participants || []) { const k = 'userWid' in p ? String(p.userWid) : Object.keys(p)[0], v = 'userWid' in p ? p : p[k]; out[k] = { code: Number(v.code), invite_code: v.invite_code, invite_code_exp: Number(v.invite_code_exp) || null }; }
        return out;
      };
      // v1.54.3: a wa-js carrega os dados do grupo (GroupMetadataStore.find) antes de LER pedidos, mas não antes de ADICIONAR.
      // Pelo mapa, o erro vem das leituras da memória (WAWebGroupMetadataGetters): o grupo destino não aberto = dados vazios.
      const carregados = new Set();
      const carregarGrupo = async (g) => {
        if (carregados.has(g)) return; carregados.add(g);
        const W = WPP.whatsapp.WidFactory, wid = W?.createWid ? W.createWid(toWid(g)) : toWid(g);
        try { await WPP.whatsapp.GroupMetadataStore.find(wid); } catch { /* segue: tenta mesmo assim */ }
        try { await WPP.group.ensureGroup(toWid(g)); } catch { /* idem */ }
      };
      const pilha = (e) => String(e?.stack || '').split('\n').slice(1, 6).map((l) => l.trim().replace(/^at /, '').replace(/\(?https?:\/\/\S*\/([^/\s)]+)\)?/g, '$1').replace(/\d{6,}/g, '#').slice(0, 70)).join(' < ') || 'sem pilha';
      const convCache = new Map();
      const codigoConvite = async (g) => { if (!convCache.has(g)) { let c = null; try { c = await codigoDoGrupo(g); } catch { /* sem permissão */ } convCache.set(g, c || null); } return convCache.get(g); };
      const MAX_ADICOES = +ls.get('az-limite-adicao') > 0 ? +ls.get('az-limite-adicao') : Infinity;   // v1.63.0: só o que o SERVIDOR disser (participant_limit); sem isso não há teto nosso (cada adição espera 1,5 s e uma recusa do servidor para tudo)
      let adicoesFeitas = 0;
      const out = [];
      for (const g of grupos) {
        const item = { id: g, name: nomeDe[g] || g, pedidos: 0, aprovar: [], duplicados: [], aprovados: 0, recusados: 0, falhas: 0,
          vagas: 0, redirecionar: [], semVaga: [], adicionados: 0, jaEra: 0, privacidade: 0, aguardando: 0, limpos: 0, convites: [] };
        let reqs = [];
        try { reqs = (await WPP.group.getMembershipRequests(g)) || []; } catch (e) { item.erro = 'ler pedidos: ' + (e?.message || String(e)); out.push(item); continue; }
        item.pedidos = reqs.length;
        const ok = [], dups = [];
        const os = irmaos(g), od = ondeDup(g);
        const meu = (os.length || od.length) ? await membros(g) : null;
        for (const r of reqs) {
          const wid = r?.id ?? r;
          const f = await formas(wid);
          let dup = null;
          for (const o of od) { const m = await membros(o); if ([...f.set].some((u) => m.has(u))) { dup = o; break; } }
          if (dup) { item.duplicados.push({ quem: f.rotulo, ja: nomeDe[dup] || dup }); dups.push(wid); } else ok.push({ wid, f });
        }
        // v1.19: aprova só até caber (o WhatsApp recusa o que passa do limite) e distribui o excedente
        const membrosAntes = await ocup(g);
        item.vagas = Math.max(0, lim - membrosAntes);
        const entram = ok.slice(0, item.vagas), sobra = ok.slice(item.vagas);
        ocupado.set(g, (await ocup(g)) + entram.length);
        for (const x of entram) { item.aprovar.push(x.f.rotulo); if (meu) for (const u of x.f.set) meu.add(u); }
        const redir = [];
        for (const x of sobra) {
          if ([...x.f.set].some((u) => convidados.has(u))) { item.jaConvidados = (item.jaConvidados || 0) + 1; continue; }   // espera a pessoa tocar no convite
          let destino = null, melhor = 0;
          if (excedente) for (const o of os) { const livre = lim - await ocup(o); if (livre > melhor) { melhor = livre; destino = o; } }
          if (destino) {
            ocupado.set(destino, (await ocup(destino)) + 1);
            item.redirecionar.push({ quem: x.f.rotulo, destId: destino, destNome: nomeDe[destino] || destino }); redir.push({ ...x, destino });
            const md = await membros(destino); for (const u of x.f.set) md.add(u);
          } else item.semVaga.push(x.f.rotulo);
        }
        if (executar && entram.length) {
          // v1.62.9: o app do WhatsApp aprova UM pedido por chamada (GroupMembershipRequestUpdate, 1 participante, 2 s de espera). Até 30 pedidos vamos um a um (1,2 s entre eles): além de ser como o app
          // faz, mostra QUAL pessoa falha. Acima de 30, em lotes de 20 como antes.
          const r = await lotes((l) => WPP.group.approve(g, l), entram.map((x) => x.wid), entram.length <= 30 ? 1 : 20); item.aprovados = r.ok; item.falhas += r.falhas;
          // v1.62.4: evidência do limite — o que o servidor devolveu para este grupo (tamanho antes, limite informado, quantos entraram, códigos)
          // v1.62.8: o que os pedidos têm em comum (só CONTAGENS: método do pedido e idade por faixa) + os NOMES dos campos de um pedido, para entender o erro 500 (o app do WhatsApp
          // guarda por pedido: hora, método e quem adicionou)
          const perfil = (() => {
            const met = {}, idade = {}, pessoas = [];
            try {
              for (const [n, x] of entram.entries()) {
                const q = reqs.find((y) => (y?.id ?? y) === x.wid) || {}, ps = { ok: r.porItem?.[n] ?? null, metodo: '', idade: '', username: -1 };
                for (const k of Object.keys(q)) { const v = q[k];
                  if (/method|origin|source|reason|addedby|requestedby/i.test(k) && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')) { const kk = k + '=' + (/by/i.test(k) ? (v ? 'sim' : 'não') : String(v)).slice(0, 30); met[kk] = (met[kk] || 0) + 1; ps.metodo += (ps.metodo ? ' ' : '') + kk; }
                  if (/^(t|time|timestamp|creation|created|requestcreation)/i.test(k) && typeof v === 'number' && v > 0) { const seg = Date.now() / 1000 - (v > 1e12 ? v / 1000 : v), faixa = seg < 3600 ? '<1h' : seg < 86400 ? '<24h' : seg < 604800 ? '<7d' : '>=7d'; idade[faixa] = (idade[faixa] || 0) + 1; ps.idade = faixa; } }
                // v1.62.9: o app do WhatsApp (GroupXmppMethods.createParticipantAttributes) manda, para quem usa @lid: jid + `username` (se a pessoa tem) OU jid + `phone_number`.
                // A wa-js manda sempre jid + phone_number. Hipótese do erro 500: pedido de quem tem username (telefone oculto). username: 1 tem, 0 não tem, -1 contato fora da memória.
                try { const ct = WPP.whatsapp.ContactStore.get(x.wid); ps.username = !ct ? -1 : Object.keys(ct).some((k) => /username/i.test(k) && ct[k]) ? 1 : 0; } catch { ps.username = -1; }
                pessoas.push(ps);
              }
              met.comUsername = pessoas.filter((p) => p.username === 1).length; met.semContatoNaMemoria = pessoas.filter((p) => p.username === -1).length;
            } catch { /* só anotação */ }
            return { metodos: met, idade, pessoas, campos: Object.keys(reqs[0]?.id !== undefined ? reqs[0] : {}).slice(0, 20) };
          })();
          evLimite({ membrosAntes, informado: limInf, pedidos: entram.length, entraram: r.ok, falhas: r.falhas, codigos: r.cods, perfil });
          if (!r.erro && r.falhas) item.erro = `aprovar: o WhatsApp recusou ${r.falhas} (motivo: ${Object.entries(r.cods).map(([k, v]) => k + ' ×' + v).join(', ') || 'sem motivo'})`;
          if (r.parou) item.erro = `aprovar: parei depois de 3 recusas seguidas do servidor (${Object.entries(r.cods).map(([k, v]) => k + ' ×' + v).join(', ') || 'sem motivo'}); ${r.restantes} ficaram pendentes`;   // v1.63.0
          // v1.53.9: sonda — a etapa e o formato do pedido (sem números), para achar a causa do "Data passed to getter…"
          if (r.erro) { const p0 = reqs[0], w0 = entram[0]?.wid; item.erro = 'aprovar: ' + r.erro + ' · pedido: ' + (p0 && typeof p0 === 'object' ? Object.keys(p0).slice(0, 8).join(',') : typeof p0) + ' · id: ' + (w0 && typeof w0 === 'object' ? 'objeto ' + (w0.server || '?') : typeof w0); }
        }
        if (executar && redir.length) {
          const limpar = [];
          for (const x of redir) {
            // v1.54.8: o WhatsApp respondeu "rate-overlimit" (adicionando rápido demais): espera 30 min sem adicionar ninguém (insistir arrisca a conta)
            if (Date.now() < (+ls.get(PAUSA_ADD) || 0)) { item.redirecionar = item.redirecionar.filter((y) => y.quem !== x.f.rotulo); item.semVaga.push(x.f.rotulo); item.erro = `O WhatsApp pediu para ir mais devagar ao adicionar: volto a adicionar às ${new Date(+ls.get(PAUSA_ADD)).toTimeString().slice(0, 5)}. Até lá ficam pendentes.`; continue; }
            if (adicoesFeitas >= MAX_ADICOES) { item.redirecionar = item.redirecionar.filter((y) => y.quem !== x.f.rotulo); item.semVaga.push(x.f.rotulo); continue; }   // passou do teto desta vez: conta só como pendente (antes aparecia nas duas listas)
            adicoesFeitas++;
            const seq0 = srv.seq;   // v1.62.9: a resposta do servidor a ESTE pedido é a que chega depois deste número
            try {
              // v1.54.0: o pedido vem com o código @lid; adicionar por ele dá "Data passed to getter must include an id property" (WhatsApp 2.3000.10539…).
              // Tenta primeiro pelo telefone (quando o WhatsApp sabe), depois pelo código — e anota qual caminho falhou.
              let res, ultErro = null;
              // v1.54.1: o telefone também falhou pelo WPP.group.addParticipants (pacote 14:01). Primeiro chama o WhatsApp direto,
              // com telefone E código juntos (é o que ele monta por dentro); depois os caminhos da biblioteca.
              const pilhas = [];   // v1.54.2: sonda — em que ponto do WhatsApp cada caminho quebra (nomes de função; sem dados)
              await carregarGrupo(x.destino);   // v1.54.3: dados do grupo destino na memória antes de adicionar (senão "Data passed to getter…")
              res = await adicionarDireto(x.destino, x.f.tel, x.wid).catch((e) => { ultErro = e; pilhas.push('direto: ' + pilha(e)); return null; });
              if (!res && /rate-overlimit/i.test(ultErro?.message)) throw ultErro;   // limite do WhatsApp: os outros caminhos só repetiriam o pedido
              if (!res) for (const w of [x.f.tel ? x.f.tel + '@c.us' : null, x.wid].filter(Boolean)) {
                try { res = await WPP.group.addParticipants(x.destino, [w]); ultErro = null; break; } catch (e) { ultErro = e; pilhas.push((String(w).endsWith('@c.us') ? 'telefone: ' : 'código: ') + pilha(e)); }
              }
              if (ultErro) ultErro.pilhas = pilhas;
              if (ultErro && !res) throw ultErro;
              const r = Object.values(res || {})[0] || {}, cod = Number(r.code);
              if (cod === 200) { item.adicionados++; limpar.push(x.wid); ls.set(NIVEL_ADD, '0'); }
              else if (cod === 409) { item.jaEra++; limpar.push(x.wid); }
              else if (cod === 403) { item.privacidade++; item.convites.push({ id: String(x.wid?._serialized || x.wid), quem: x.f.rotulo, destId: x.destino, destNome: nomeDe[x.destino] || x.destino, code: r.invite_code || null, exp: r.invite_code_exp || null }); }
              else if (cod === 419) { evLimite({ adicionando: true, informado: limInf, membrosDestino: await ocup(x.destino), codigo: 419 }); item.falhas++; }
              else if (cod === 421) item.aguardando++;
              else item.falhas++;
            } catch (e) {
              if (/rate-overlimit/i.test(e?.message)) {
                // v1.62.9: o app do WhatsApp (código decompilado 2.26.45.83) lê `backoff` (segundos), `participant_limit` e `rate_limit_type` (GROUP/USER) da recusa por limite.
                // Pega do traço a resposta DESTE pedido: guarda inteira na evidência (para ver os nomes reais no Web) e espera o `backoff` que o servidor mandou.
                { const r = srv.traco.find((t) => t.seq > seq0 && /overlimit|backoff|rate_limit/i.test(String(t.volta || '') + String(t.pede || ''))) || {}, txt = String(r.pede || '') + ' ⇒ ' + String(r.volta || '');
                  const bo = +((/\bbackoff=(\d+)/.exec(txt) || [])[1]) || 0, lp = +((/\bparticipant_limit=(\d+)/.exec(txt) || [])[1]) || 0, tipo = (/rate_limit_type=([A-Za-z_]+)/.exec(txt) || [])[1] || '';
                  evLimite({ rateLimit: true, resposta: txt.slice(0, 700), backoffSeg: bo, participantLimit: lp, tipo });
                  if (lp > 0) ls.set('az-limite-adicao', String(lp));
                  if (bo > 0) ls.set(PAUSA_ADD, String(Date.now() + Math.min(bo, 172800) * 1000));   // o que o servidor mandou (no máximo 48 h)
                  else { const n = Math.min(PAUSAS_MIN.length, (+ls.get(NIVEL_ADD) || 0) + 1); ls.set(NIVEL_ADD, String(n)); ls.set(PAUSA_ADD, String(Date.now() + PAUSAS_MIN[n - 1] * 60000)); } } item.semVaga.push(x.f.rotulo); item.redirecionar = item.redirecionar.filter((y) => y.quem !== x.f.rotulo); item.erro = 'O WhatsApp pediu para ir mais devagar ao adicionar (rate-overlimit): paro de adicionar por um tempo (cada vez que ele insiste, mais). Os pedidos ficam pendentes.'; continue; }
              // v1.54.1: não conseguiu adicionar: em vez de perder a pessoa, vira convite pronto do outro grupo (botão "Enviar convites").
              const code = await codigoConvite(x.destino);
              if (code) { item.porConvite = (item.porConvite || 0) + 1; item.convites.push({ id: x.f.tel ? x.f.tel + '@c.us' : String(x.wid?._serialized || x.wid), quem: x.f.rotulo, destId: x.destino, destNome: nomeDe[x.destino] || x.destino, code, exp: null }); }
              else item.falhas++;
              item.erro = 'adicionar em outro grupo: ' + (e?.message || String(e)) + ' · id: ' + ((x.wid?.id ?? x.wid)?.server || typeof x.wid) + (x.f.tel ? ' · com telefone' : ' · sem telefone conhecido') + (code ? ' · virou convite' : ' · sem código de convite do grupo') + (e?.pilhas?.length ? ' · onde quebrou: ' + e.pilhas.join(' | ') : '');
            }
            await espera(1500);
          }
          // quem já foi colocado em outro grupo sai da fila deste (senão voltaria a aparecer como pendente)
          if (limpar.length) { const r = await lotes((l) => WPP.group.reject(g, l), limpar); item.limpos = r.ok; }
        }
        if (executar && recusar && dups.length) { const r = await lotes((l) => WPP.group.reject(g, l), dups); item.recusados = r.ok; item.falhas += r.falhas; if (r.erro) item.erro = 'recusar: ' + r.erro; }
        out.push(item);
      }
      return out;
    },
    // convites exclusivos (cartão nativo do WhatsApp) para quem a privacidade não deixou adicionar. Poucos por vez e com pausa.
    enviarConvites: async (lista, legenda = '') => {
      const espera = (ms) => new Promise((r) => setTimeout(r, ms));
      let enviados = 0, falhas = 0; const erros = [], ids = [];
      for (const c of (lista || []).slice(0, 20)) {
        try {
          if (!c.code) throw new Error('sem código de convite');
          await WPP.chat.sendGroupInviteMessage(c.id, { groupId: c.destId, inviteCode: c.code, inviteCodeExpiration: c.exp || undefined, caption: legenda || '' });
          enviados++; ids.push(String(c.id).split('@')[0]);   // v1.54.4: quem recebeu (o painel lembra por 3 dias)
        } catch (e) { falhas++; if (erros.length < 3) erros.push(e?.message || String(e)); }
        await espera(4000);
      }
      return { enviados, falhas, erros, ids, restantes: Math.max(0, (lista || []).length - 20) };
    },
    // ---- v1.19: conjuntos de grupos ----
    // grupos em que você é ADMIN (com membros e limite), para escolher e gravar nos conjuntos
    gruposAdmin: async () => {
      const lim = await limiteGrupo();
      const todos = (await WPP.chat.list()).filter((c) => (sid(c.id) || '').endsWith('@g.us'));
      const out = [], t0 = performance.now(); let parcial = false;
      const um = async (c) => {
        const id = sid(c.id);
        try { if (!(await WPP.group.iAmAdmin(id))) return; } catch { return; }
        let m = c.groupMetadata?.participants?.length || 0;
        if (!m) { try { m = (await WPP.group.ensureGroup(id)).groupMetadata.participants.length || 0; } catch { /* sem contagem */ } }
        out.push({ id, name: info(c).name, m, l: lim });
      };
      for (let i = 0; i < todos.length; i += 6) { if (performance.now() - t0 > 45000) { parcial = true; break; } await Promise.all(todos.slice(i, i + 6).map(um)); }
      return { grupos: out.sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR')), total: todos.length, parcial };
    },
    // painel do conjunto: membros, limite e pedidos pendentes de cada grupo
    painelConjunto: async (ids) => {
      const lim = await limiteGrupo();
      const nomeDe = {};
      for (const c of await WPP.chat.list()) { const i = sid(c.id); if (i && i.endsWith('@g.us')) nomeDe[i] = info(c).name; }
      const out = [];
      for (const g of ids || []) {
        let m = 0;
        try { m = (await WPP.chat.find(toWid(g)))?.groupMetadata?.participants?.length || 0; } catch { /* tenta abaixo */ }
        if (!m) { try { m = (await WPP.group.ensureGroup(g)).groupMetadata.participants.length || 0; } catch { /* sem contagem */ } }
        let pend = null; try { pend = ((await WPP.group.getMembershipRequests(g)) || []).length; } catch { /* sem permissão */ }
        out.push({ id: g, name: nomeDe[g] || g, m, l: lim, pend });
      }
      return out;
    },
    // link público de convite do grupo; e o cartão de convite enviado numa conversa
    conviteGrupo: async (g) => { const code = await codigoDoGrupo(g); return { code, link: 'https://chat.whatsapp.com/' + code }; },
    enviarConvite: async (chatId, g, legenda = '') => {
      const code = await codigoDoGrupo(g);
      await WPP.chat.sendGroupInviteMessage(chatId, { groupId: g, inviteCode: code, caption: legenda || '' });
      return true;
    },
    // padronizar: aplica a mesma descrição/nome/ícone/permissões aos grupos (um a um, com pausa). Cada campo é opcional.
    padronizar: async (grupos, o = {}) => {
      const espera = (ms) => new Promise((r) => setTimeout(r, ms));
      const nomeDe = {};
      for (const c of await WPP.chat.list()) { const i = sid(c.id); if (i && i.endsWith('@g.us')) nomeDe[i] = info(c).name; }
      const out = [];
      for (const g of grupos || []) {
        const it = { id: g, name: nomeDe[g] || g, feito: [], erros: [] };
        const faz = async (rot, fn) => { try { await fn(); it.feito.push(rot); } catch (e) { it.erros.push(`${rot}: ${e?.message || e}`); } };
        if (typeof o.desc === 'string' && o.desc.trim()) await faz('descrição', () => WPP.group.setDescription(g, o.desc));
        if (typeof o.nome === 'string' && o.nome.trim()) await faz('nome', () => WPP.group.setSubject(g, o.nome.trim()));
        if (o.announcement === true || o.announcement === false) await faz(o.announcement ? 'só admins enviam' : 'todos enviam', () => WPP.group.setProperty(g, 'announcement', o.announcement));
        if (o.restrict === true || o.restrict === false) await faz(o.restrict ? 'só admins editam' : 'todos editam', () => WPP.group.setProperty(g, 'restrict', o.restrict));
        if (o.icone) await faz('ícone', () => WPP.group.setIcon(g, o.icone));
        out.push(it);
        await espera(1500);
      }
      return out;
    },
    // ação "Item especial" das respostas rápidas
    sendEspecial: async (chatId, a) => {
      switch (a.sub) {
        case 'pix': return WPP.chat.sendPixKeyMessage(chatId, { keyType: a.tipoChave || 'EVP', name: a.recebedor, key: a.chave }, {});
        case 'localizacao': return WPP.chat.sendLocationMessage(chatId, { lat: Number(a.lat), lng: Number(a.lng), name: a.nomeLocal || undefined, address: a.endereco || undefined });
        case 'enquete': return WPP.chat.sendCreatePollMessage(chatId, a.pergunta, String(a.opcoes || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 12), { selectableCount: Number(a.selecionaveis) || 0 });
        case 'convite': { const code = await codigoDoGrupo(a.grupoId); return WPP.chat.sendGroupInviteMessage(chatId, { groupId: a.grupoId, inviteCode: code, caption: a.legenda || '' }); }
        default: throw new Error('item especial desconhecido: ' + a.sub);
      }
    },
    // votos da última enquete da conversa (quem votou em quê)
    votosEnquete: async (chatId) => {
      const msgs = await WPP.chat.getMessages(chatId, { count: 100 });
      const poll = [...(msgs || [])].reverse().find((m) => m.type === 'poll_creation');
      if (!poll) return { erro: 'Nenhuma enquete recente neste grupo.' };
      const v = await WPP.chat.getVotes(poll.id);
      const { canon } = await dupTools();
      const opcoes = (poll.pollOptions || []).map((o) => ({ nome: o.name, quem: [] }));
      for (const x of v.votes || []) {
        const c = await canon(x.sender), rot = c.startsWith('lid:') ? 'contato …' + c.slice(-4) : '+' + c;
        for (const i of Object.keys(x.selectedOptions || {})) if (opcoes[i]) opcoes[i].quem.push(rot);
      }
      return { pergunta: poll.pollName || poll.body || 'Enquete', total: (v.votes || []).length, opcoes };
    },
    // ---- Vagas nos grupos (v1.14) ----
    // marcarLinhas: põe data-az-chat=<id da conversa> em cada linha da lista. Devolve só contagens (e nomes de props se falhar).
    marcarLinhas: async () => {
      const rows = [...document.querySelectorAll('#pane-side [role="listitem"], #pane-side [role="row"]')];
      let fiber = 0, nome = 0, semId = 0, amostra = '', porNome = null;
      for (const row of rows) {
        let id = idDaLinha(row), via = 'fiber';
        if (!id) { // plano B: nome exibido, só se for único entre as conversas
          const t = row.querySelector('span[title]')?.getAttribute('title');
          if (t) {
            if (!porNome) { porNome = new Map(); for (const c of await WPP.chat.list()) { const n = info(c).name; porNome.set(n, [...(porNome.get(n) || []), sid(c.id)]); } }
            const l = porNome.get(t); if (l?.length === 1) { id = l[0]; via = 'nome'; }
          }
        }
        if (id) { row.setAttribute('data-az-chat', id); if (via === 'fiber') fiber++; else nome++; }
        else { row.removeAttribute('data-az-chat'); semId++; if (!amostra) amostra = amostraProps(row); }
      }
      return { linhas: rows.length, fiber, nome, semId, amostra };
    },
    // amostraLinhas: para o Diagnóstico/estrutura da tela — nomes das props do React das 3 primeiras linhas (nunca conteúdo)
    amostraLinhas: () => [...document.querySelectorAll('#pane-side [role="listitem"], #pane-side [role="row"]')].slice(0, 3)
      .map((row) => ({ achou: !!idDaLinha(row), props: amostraProps(row) })),
    // vagasGrupos: {idGrupo: {m: membros, l: limite}}. Usa o que já está carregado; só busca no servidor o que falta (3 por vez).
    vagasGrupos: async (ids) => {
      const lim = await limiteGrupo();
      const out = {}, lista = (ids || []).filter((i) => String(i).endsWith('@g.us'));
      const um = async (id) => {
        let n = 0;
        try { n = (await WPP.chat.find(toWid(id)))?.groupMetadata?.participants?.length || 0; } catch { /* tenta abaixo */ }
        if (!n) { try { n = (await WPP.group.ensureGroup(id)).groupMetadata.participants.length || 0; } catch { /* sem dado */ } }
        if (n) out[id] = { m: n, l: lim };
      };
      for (let i = 0; i < lista.length; i += 3) await Promise.all(lista.slice(i, i + 3).map(um));
      return out;
    },
    // v1.16 — inventário para comparar leituras: nomes dos módulos e valor de TODAS as chaves (numéricas e de texto também)
    inventario: () => ({
      versao: window.Debug?.VERSION || null, modulos: moduleIds(),
      flags: Object.fromEntries(recursosInternos().filter((r) => r.nome && !r.erro).map((r) => [r.nome, r.valor])),
      funcoes: (() => { if (funcCache.v && Date.now() - funcCache.t < 6 * 3600000) return funcCache.v; const o = {}; try { const mm = WPP.loader.__debug?.().modulesMap || {};   // só módulos que o WhatsApp JÁ carregou (carregar outros mudaria a ordem de abertura dele)
        for (const id of Object.keys(mm)) { if (!mm[id]?.factoryFinished) continue; let m = null; try { m = loadMod(id); } catch { m = null; } if (!m || typeof m !== 'object') continue;
          const nomes = []; for (const k of Object.keys(m)) { try { if (typeof m[k] === 'function') nomes.push(k); } catch { /* getter que falha */ } if (nomes.length >= 120) break; }
          if (nomes.length) o[id] = nomes.sort().join(','); } } catch { /* sem registro */ } funcCache.v = o; funcCache.t = Date.now(); return o; })(),
    }),
    // v1.17 — "o que cada chave controla". No WhatsApp 2.3000.1050721289 o loader é o da Meta (loaderType "meta"), NÃO o webpack:
    // moduleRequire.m[id] quase nunca é a função do módulo. Dois caminhos: A) tenta o registro mesmo assim e conta os formatos;
    // B) PORTÕES: carrega os módulos Gating/Gate/Experiment/Eligib… (~330) pelo loadModule, lê o NOME das funções exportadas, o texto
    // delas (onde aparece o nome da chave) e, nas is*/has*/can*/should* sem parâmetros, o valor ATUAL (ligado/desligado nesta conta).
    // Em fatias (cede ao navegador); só nomes de módulos/funções/chaves e booleanos — nenhum conteúdo de conversa.
    referencias: async () => {
      const t0 = performance.now(), reg = WPP.loader?.moduleRequire?.m, ids = moduleIds();
      const flags = new Set(recursosInternos().filter((r) => r.nome && !r.erro).map((r) => r.nome));
      const RE = /["']([a-z][a-z0-9_]{5,90})["']/g, respira = () => new Promise((r) => setTimeout(r, 0));
      const achar = (fonte, cb) => { RE.lastIndex = 0; const vistos = new Set(); for (let x = RE.exec(fonte); x; x = RE.exec(fonte)) if (flags.has(x[1]) && !vistos.has(x[1])) { vistos.add(x[1]); cb(x[1]); } };
      const tipoDe = (r) => (r === null ? 'null' : Array.isArray(r) ? 'array' : typeof r);
      // ---- A) registro
      const tipos = {}, via = {}, ref = {}; let lidosReg = 0;
      const fonteDe = (rec) => {
        if (typeof rec === 'function') return ['fn', rec];
        if (Array.isArray(rec)) { const f = rec.find((x) => typeof x === 'function'); return f ? ['array', f] : null; }
        if (rec && typeof rec === 'object') for (const k of ['factory', 'f', 'fn', 'exec', 'load', '_factory', 'callback']) if (typeof rec[k] === 'function') return [k, rec[k]];
        return null;
      };
      for (let i = 0; i < ids.length; i++) {
        let rec; try { rec = reg?.[ids[i]]; } catch { rec = undefined; }
        const t = tipoDe(rec); tipos[t] = (tipos[t] || 0) + 1;
        const f = fonteDe(rec);
        if (f) { try { const txt = Function.prototype.toString.call(f[1]); via[f[0]] = (via[f[0]] || 0) + 1; lidosReg++; achar(txt, (n) => { const l = (ref[n] ||= []); if (l.length < 8) l.push(i); }); } catch { /* sem texto */ } }
        if (i % 200 === 199) await respira();
      }
      // v1.20: a wa-js expõe WPP.loader.moduleSource; descubro o que ele devolve (texto do módulo?) para o próximo ajuste
      const fonteMod = [];
      for (const id of ['WAWebABProps', 'WAWebStatusGatingUtils', ids[0]].filter(Boolean)) {
        try { const r = await WPP.loader.moduleSource?.(id); fonteMod.push({ id, tipo: tipoDe(r), len: typeof r === 'string' ? r.length : null }); }
        catch (e) { fonteMod.push({ id, erro: String(e?.message || e).slice(0, 80) }); }
      }
      const amostra = ['WAWebABProps', 'WAWebStatusGatingUtils', ids[0], ids[Math.floor(ids.length / 2)]].filter(Boolean).map((id) => {
        let rec; try { rec = reg?.[id]; } catch { rec = undefined; }
        return { id, tipo: tipoDe(rec), chaves: rec && typeof rec === 'object' ? Object.keys(rec).slice(0, 12) : null };
      });
      // ---- B) portões
      const GATE = /Gating|GateModel|Gate$|Gates$|ABProp|Experiment|Rollout|Eligib|FeatureFlag|Killswitch/;
      const alvo = ids.filter((i) => /^WA/.test(i) && GATE.test(i)), portoes = {}, nomes = {};
      let carregados = 0, funcoes = 0, chamadas = 0;
      const tB = performance.now();
      for (let j = 0; j < alvo.length && performance.now() - tB < 40000; j++) {
        const mod = loadMod(alvo[j]);
        if (!mod || typeof mod !== 'object') continue;
        carregados++;
        const nome = alvo[j].replace(/^WAWeb/, ''), fns = {};
        let chaves = []; try { chaves = Object.keys(mod).slice(0, 60); } catch { /* exports protegidos */ }
        for (const k of chaves) {
          let fn; try { fn = mod[k]; } catch { continue; }
          if (typeof fn !== 'function') continue;
          funcoes++;
          const fl = []; let v = null;
          try { achar(Function.prototype.toString.call(fn), (n) => fl.push(n)); } catch { /* sem texto */ }
          if (/^(is|has|can|should)[A-Z]/.test(k) && fn.length === 0) { // só leitura de estado: sem parâmetros e nunca "use*" (hooks do React)
            try { const r = fn(); v = r && typeof r.then === 'function' ? 'async' : (typeof r === 'boolean' || typeof r === 'number') ? r : null; chamadas++; } catch { v = 'erro'; }
          }
          fns[k] = [v, fl.slice(0, 6)];
          for (const n of fl) { const l = (nomes[n] ||= []); if (l.length < 4) l.push(`${nome}.${k}`); }
        }
        if (Object.keys(fns).length) portoes[nome] = fns;
        if (j % 12 === 11) await respira();
      }
      for (const n of Object.keys(ref)) { const l = (nomes[n] ||= []); for (const i of ref[n].slice(0, 2)) if (l.length < 4) l.push(ids[i]); }
      return { ref, nomes, portoes, stats: {
        modulos: ids.length, flagsTotal: flags.size, flagsComModulo: Object.keys(nomes).length, ms: Math.round(performance.now() - t0),
        registro: { tipos, via, lidos: lidosReg, flags: Object.keys(ref).length, amostra, moduleSource: fonteMod },
        portoes: { alvo: alvo.length, carregados, funcoes, chamadas, flags: Object.keys(nomes).filter((n) => Object.values(portoes).some((m) => Object.values(m).some((x) => x[1].includes(n)))).length },
      } };
    },
    // v1.20 — "Grupos só na aba Grupos". O WhatsApp decide quem entra na lista chamando getShouldAppearInList(chat); a própria wa-js
    // já troca essa função (é o que o WPP.chat.setChatList faz). Aqui trocamos DE NOVO, por cima, com a regra por aba — sem usar o
    // setChatList, que reinicia a aba ativa para "Tudo". O conteúdo manda o estado (liga/desliga, aba, busca) sempre que muda;
    // a regra só esconde GRUPO quando a aba é Tudo/Não lidas/Favoritas e não há texto na busca. Reversível: desligado = função original.
    gruposSo: (cfg) => {
      const GS = (window.__azGS ||= { cfg: {}, mod: null });
      GS.cfg = { ligado: !!cfg?.ligado, aba: cfg?.aba || null, busca: !!cfg?.busca };
      GS.esconde ||= (chat) => {
        const c = GS.cfg;
        if (!c.ligado || c.busca) return false;
        if (c.aba !== 'todas' && c.aba !== 'naolidas' && c.aba !== 'favoritas') return false; // aba Grupos, lista própria ou sem abas (Arquivadas)
        const id = chat?.id;
        return !!id && typeof id.isGroup === 'function' && id.isGroup();
      };
      if (!GS.mod) {
        let mod = null;
        try { mod = WPP.loader.search((m) => m && typeof m.getShouldAppearInList === 'function' && typeof m.getPreviewMessage === 'function'); } catch { mod = null; }
        if (!mod) return { ok: false, motivo: 'não achei o módulo getShouldAppearInList no WhatsApp' };
        const orig = mod.getShouldAppearInList;
        const nova = function (...a) {
          try { if (GS.esconde(a[0])) return false; } catch { /* na dúvida, o WhatsApp decide */ }
          return orig.apply(this, a);
        };
        try { Object.defineProperties(nova, Object.getOwnPropertyDescriptors(orig)); } catch { /* mesmas marcas da original (a wa-js faz igual) */ }
        try { mod.getShouldAppearInList = nova; } catch { return { ok: false, motivo: 'o WhatsApp não deixou trocar a função' }; }
        if (mod.getShouldAppearInList !== nova) return { ok: false, motivo: 'a troca da função não pegou' };
        GS.mod = mod;
      }
      try { comRolagem(() => WPP.whatsapp.ChatStore.trigger('sort')); } catch { /* sem ChatStore: a lista se atualiza no próximo evento */ }
      return { ok: true };
    },
    // ---- v1.22 Atendente IA ----
    // Só avisamos o painel de mensagens novas quando o Atendente está ligado (sem isso, nenhum evento é repassado).
    atendAtivo: (on) => { window.__azAtend = !!on; return true; },
    // v1.38 — liga/desliga o "Recuperar apagadas" (cfg = { grupos, midia, maxMB } ou null). Desligado, o ouvinte de apagadas não faz nada.
    recuperarAtivo: (cfg) => { window.__azRecuperar = cfg ? { grupos: cfg.grupos !== false, midia: cfg.midia === true, antecipar: cfg.antecipar === true, tipos: Array.isArray(cfg.tipos) ? cfg.tipos : ['image', 'audio', 'document', 'sticker'], maxBytes: Math.min(16e6, Math.max(1e6, (Number(cfg.maxMB) || 3) * 1e6)) } : null; if (!cfg || !cfg.antecipar) preFila.length = 0; return true; },
    // Últimas mensagens da conversa em texto (mídias viram [áudio], [imagem]…). Fica só na memória do painel.
    historicoChat: async (chatId, n = 16) => {
      const msgs = await WPP.chat.getMessages(chatId, { count: Math.min(40, n + 4) });
      let chat = null; try { chat = await WPP.chat.find(toWid(chatId)); } catch { /* sem nome */ }
      const rot = { audio: '[áudio]', ptt: '[áudio]', image: '[imagem]', video: '[vídeo]', document: '[documento]', sticker: '[figurinha]', location: '[localização]', vcard: '[contato]', multi_vcard: '[contatos]' };
      const lista = (msgs || []).filter((m) => m.type !== 'revoked' && !/e2e|notification|gp2|protocol|call_log|ciphertext/.test(m.type || ''))   // ciphertext = "aguardando a mensagem": o robô não responde a isso
        .map((m) => ({ de: m.id?.fromMe ? 'atendente' : 'cliente', tipo: m.type, t: m.t || 0, ...((m.type === 'ptt' || m.type === 'audio') && !(m.isViewOnce || m.viewOnce) ? { mid: String(m.id?._serialized || ''), dur: Number(m.duration) || 0 } : {}),
          texto: m.type === 'chat' ? String(m.body || '') : `${m.caption ? m.caption + ' ' : ''}${rot[m.type] || '[' + m.type + ']'}`.trim() }))
        .filter((x) => x.texto).sort((x, y) => x.t - y.t).slice(-n);
      return { nome: chat ? info(chat).name : '', msgs: lista };
    },
    // v1.37 — as MINHAS mensagens enviadas na conversa (para apagar PARA TODOS a qualquer tempo). Só o necessário para a lista: id, hora, tipo e um trecho do texto. Nada disto sai do computador.
    minhasMsgs: async (chatId, n = 30) => {
      const msgs = await WPP.chat.getMessages(chatId, { count: Math.min(100, Math.max(10, n + 20)) });
      const rot = { audio: '[áudio]', ptt: '[áudio]', image: '[imagem]', video: '[vídeo]', document: '[documento]', sticker: '[figurinha]', location: '[localização]', vcard: '[contato]', multi_vcard: '[contatos]', poll_creation: '[enquete]' };
      const lista = (msgs || []).filter((m) => m.id?.fromMe && m.type !== 'revoked' && !/e2e|notification|gp2|protocol|call_log/.test(m.type || '') && m.id?._serialized)
        .map((m) => ({ id: String(m.id._serialized), t: m.t || 0, tipo: m.type, texto: (m.type === 'chat' ? String(m.body || '') : `${m.caption ? m.caption + ' ' : ''}${rot[m.type] || '[' + m.type + ']'}`).replace(/\s+/g, ' ').trim().slice(0, 90) }))
        .sort((x, y) => y.t - x.t).slice(0, n);
      return { msgs: lista };
    },
    // v1.37 — apaga PARA TODOS, uma a uma e com pausa, SÓ mensagens minhas; depois confere se virou "apagada" (o servidor do WhatsApp decide se aceita as muito antigas). Devolve [{id, ok, motivo}].
    apagarParaTodos: async (chatId, ids) => {
      const out = [], pausa = (ms) => new Promise((r) => setTimeout(r, ms));
      for (const id of (Array.isArray(ids) ? ids : []).slice(0, 50)) {
        try {
          const m = await WPP.chat.getMessageById(id);
          if (!m || !m.id?.fromMe) { out.push({ id, ok: false, motivo: 'não é uma mensagem sua (ou não foi encontrada)' }); continue; }
          if (m.type === 'revoked') { out.push({ id, ok: true, motivo: 'já estava apagada' }); continue; }
          await WPP.chat.deleteMessage(chatId, id, false, true);
          await pausa(1200);
          const dep = await WPP.chat.getMessageById(id).catch(() => null), ok = !dep || dep.type === 'revoked';
          out.push({ id, ok, motivo: ok ? '' : 'o WhatsApp não confirmou: o servidor pode recusar mensagens muito antigas' });
        } catch (e) { out.push({ id, ok: false, motivo: String(e?.message || e).slice(0, 120) }); }
        await pausa(500);
      }
      return out;
    },
    // v1.44 — RESUMIR O QUE PERDI: só leitura. Conversas individuais com mensagens NÃO LIDAS (as últimas N de cada), para o painel mascarar e a IA resumir.
    naoLidas: async (maxChats, porChat) => {
      const mc = Math.min(40, Math.max(3, Number(maxChats) || 15)), pc = Math.min(40, Math.max(3, Number(porChat) || 20));
      const lista = (await WPP.chat.list()).filter((c) => { const i = sid(c.id) || ''; return i && !/@(g\.us|broadcast|newsletter)$/.test(i) && (c.unreadCount || 0) !== 0; }).sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, mc), chats = [];
      for (const c of lista) {
        try {
          const n = Math.min(pc, c.unreadCount > 0 ? c.unreadCount : 5), ms = await WPP.chat.getMessages(sid(c.id), { count: n + 3 });
          const msgs = (ms || []).filter((m) => m?.id?._serialized && !m.id.fromMe && m.type !== 'revoked' && !/e2e|notification|gp2|protocol|call_log|ciphertext/.test(m.type || '')).sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, n).reverse()
            .map((m) => ({ t: m.t || 0, tipo: m.type || '', texto: String(m.type === 'chat' ? (m.body || '') : (m.caption || '')).slice(0, 400) }));
          if (msgs.length) chats.push({ id: sid(c.id), nome: info(c).name, nao: c.unreadCount > 0 ? c.unreadCount : msgs.length, msgs });
        } catch { /* conversa sem acesso: segue */ }
        await new Promise((r) => setTimeout(r, 100));
      }
      return { chats, total: lista.length };
    },
    // v1.44 — LIGAÇÃO → RESPOSTA AUTOMÁTICA. ligacaoAtivo liga/desliga o aviso; ligacaoContexto diz quando foi a SUA última mensagem (para não responder a quem você já atendeu).
    ligacaoAtivo: (on) => { window.__azLigacao = !!on; return true; },
    ligacaoContexto: async (chatId) => {
      const ms = await WPP.chat.getMessages(chatId, { count: 15 });
      // v1.68.5: "Ligação atendida em outro dispositivo" é uma mensagem call_log com callOutcome; se existe uma depois desta ligação e não é perdida/recusada, você atendeu (no celular).
      const logs = (ms || []).filter((m) => m?.type === 'call_log').map((m) => ({ t: m.t || 0, r: String(m.callOutcome ?? m.__x_callOutcome ?? m.get?.('callOutcome') ?? m.attributes?.callOutcome ?? m.toJSON?.().callOutcome ?? '') }));   // o WhatsApp usa texto: Completed/Missed/Rejected/Canceled/AcceptedElsewhere/Ongoing/Failed/Unknown
      return { ultimaMinha: (ms || []).filter((m) => m?.id?.fromMe).reduce((mx, m) => Math.max(mx, m.t || 0), 0), chamadas: logs.slice(-5), fim: (window.__azCallFim || []).filter((f) => Date.now() - f.t < 900000) };
    },
    // v1.43 — APARELHO DO CONTATO: devolve só os ids das últimas mensagens RECEBIDAS dele (da mais nova para a mais antiga). Quem decide o palpite (Android/iPhone/Web) é o painel (lib/aparelho.js).
    contatoAparelho: async (chatId, n = 40) => {
      const grupo = /@g\.us$/.test(String(chatId));
      if (grupo) return { grupo: true, ids: [] };
      const msgs = await WPP.chat.getMessages(chatId, { count: Math.min(100, Math.max(10, Number(n) || 40)) });
      const ids = (msgs || []).filter((m) => m?.id?._serialized && !m.id.fromMe && !/e2e|notification|gp2|protocol|call_log|ciphertext/.test(m.type || '')).sort((a, b) => (b.t || 0) - (a.t || 0)).map((m) => String(m.id._serialized)).slice(0, 40);
      return { grupo: false, ids };
    },
    // v1.43 — TREINO COM CONVERSAS REAIS: só leitura. Conversas individuais (sem grupos) com movimento nos últimos `dias`, e só as mensagens de TEXTO (sem mídia). Nada sai do computador aqui:
    // o painel monta as trocas, mascara os dados pessoais e só então (com a sua confirmação) manda o resumo à IA.
    conversasParaTreino: async (dias, maxChats, porChat) => {
      const desde = Date.now() / 1000 - Math.min(60, Math.max(1, Number(dias) || 14)) * 86400, mc = Math.min(80, Math.max(5, Number(maxChats) || 30)), pc = Math.min(120, Math.max(20, Number(porChat) || 60));
      const lista = (await WPP.chat.list()).filter((c) => { const i = sid(c.id) || ''; return i && !/@(g\.us|broadcast|newsletter)$/.test(i) && (c.t || 0) >= desde; }).sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, mc);
      const chats = [];
      for (const c of lista) {
        try {
          const ms = await WPP.chat.getMessages(sid(c.id), { count: pc });
          const msgs = (ms || []).filter((m) => m?.id?._serialized && m.type === 'chat' && (m.t || 0) >= desde && String(m.body || '').trim()).map((m) => ({ t: m.t, fromMe: !!m.id.fromMe, texto: String(m.body).slice(0, 500) })).sort((a, b) => a.t - b.t);
          if (msgs.length) chats.push({ id: sid(c.id), nome: info(c).name, msgs });
        } catch { /* conversa sem acesso: segue */ }
        await new Promise((r) => setTimeout(r, 120));
      }
      return { chats, lidas: lista.length };
    },
    // v1.42 — EXPORTAR CONVERSA. Lê a conversa em páginas (da mais nova para a mais antiga) até passar do início do período e devolve só as mensagens de [de, ate] (milissegundos).
    // Só enxerga o que o WhatsApp Web consegue carregar; `maisAntiga` diz até onde ele chegou (o painel avisa se o começo do período ficou de fora).
    exportarLer: async (chatId, deMs, ateMs) => {
      const de = Number(deMs) / 1000, ate = Number(ateMs) / 1000;
      if (!(de > 0 && ate >= de)) throw new Error('intervalo inválido');
      const MAX = 30000, t0 = Date.now(), vistos = new Map();
      let ancora = '', paginas = 0, truncado = false;
      for (;;) {
        const lote = await WPP.chat.getMessages(chatId, ancora ? { count: 200, id: ancora } : { count: 200 }); paginas++;
        let novos = 0;
        for (const m of lote || []) { const id = m?.id?._serialized; if (id && !vistos.has(id)) { vistos.set(id, m); novos++; } }
        if (!novos) break;                                                   // não há mais mensagens anteriores
        const velha = [...vistos.values()].sort((a, b) => (a.t || 0) - (b.t || 0))[0];
        if ((velha.t || 0) < de) break;                                      // já passou do começo do período
        if (vistos.size >= MAX || paginas >= 160 || Date.now() - t0 > 180000) { truncado = true; break; }
        ancora = velha.id._serialized;
      }
      const todas = [...vistos.values()].sort((a, b) => (a.t || 0) - (b.t || 0));
      let chatNome = ''; try { const c = WPP.whatsapp.ChatStore.get(chatId); chatNome = c ? info(c).name : ''; } catch { chatNome = ''; }
      const grupo = /@g\.us$/.test(chatId), IGN = /^(e2e_notification|notification|notification_template|gp2|protocol|ciphertext|call_log|broadcast_notification)$/;
      const msgs = todas.filter((m) => (m.t || 0) >= de && (m.t || 0) <= ate && !IGN.test(m.type || '')).map((m) => {
        const tipo = m.type || '', apagada = tipo === 'revoked', fromMe = !!m.id?.fromMe;
        const quem = fromMe ? 'Eu' : String(m.senderObj?.pushname || m.senderObj?.formattedName || m.senderObj?.name || m.notifyName || (grupo ? (sid(m.author) || sid(m.from) || '') : chatNome) || '').replace(/@.*/, '').slice(0, 80);
        return { id: m.id._serialized, t: m.t || 0, fromMe, de: quem, tipo, apagada, viewOnce: !!(m.isViewOnce === true || m.viewOnce === true),
          texto: apagada ? '' : String(tipo === 'chat' ? (m.body || '') : (m.caption || '')).slice(0, 8000), mime: String(m.mimetype || ''), nome: String(m.filename || '').slice(0, 120), dur: Number(m.duration) || 0, tam: Number(m.size) || 0, lat: m.lat, lng: m.lng };
      });
      return { msgs, truncado, paginas, maisAntiga: todas[0]?.t || 0, chatNome, grupo, total: todas.length };
    },
    // v1.42 — baixa UMA mídia da conversa para o .zip (o WhatsApp pode já não ter o arquivo: aí devolve o motivo e o painel segue em frente).
    exportarMidia: async (id, maxBytes) => {
      const max = Math.min(100e6, Math.max(1e5, Number(maxBytes) || 25e6));
      try {
        if (await ehVisuUnica(id)) return { ok: false, motivo: 'visualização única: não se baixa' };
        const blob = await WPP.chat.downloadMedia(id);
        if (!blob) return { ok: false, motivo: 'o WhatsApp não devolveu o arquivo' };
        if (blob.size > max) return { ok: false, motivo: `arquivo grande demais (${(blob.size / 1e6).toFixed(1)} MB)` };
        return { ok: true, mime: blob.type || '', buf: await blob.arrayBuffer() };
      } catch (e) { return { ok: false, motivo: String(e?.message || e).slice(0, 120) }; }
    },
    // v1.52.6: regra do projeto — visualização única nunca é baixada, exportada nem transcrita (a conferência é aqui, na ponte, não só no painel)
    // v1.29 — baixa UM áudio (para a IA transcrever). Devolve {mime, b64, bytes}; recusa arquivos grandes demais.
    baixarAudio: async (mid, maxBytes = 4000000) => {
      if (await ehVisuUnica(mid)) throw new Error('visualização única: não se baixa nem se transcreve');
      const blob = await WPP.chat.downloadMedia(mid);
      if (!blob) throw new Error('não consegui baixar o áudio');
      if (blob.size > maxBytes) throw new Error('áudio grande demais (' + Math.round(blob.size / 1024) + ' KB)');
      const bytes = new Uint8Array(await blob.arrayBuffer()); let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return { mime: blob.type || 'audio/ogg', b64: btoa(bin), bytes: blob.size };
    },
    // v1.24 — conversas individuais com mensagem NÃO lida nas últimas N horas (o robô as retoma depois de uma parada do computador/aba).
    naoRespondidas: async (horas = 3) => {
      const limite = Date.now() / 1000 - Math.max(0.1, Number(horas) || 3) * 3600, out = [];
      for (const c of await WPP.chat.list()) {
        const id = sid(c.id);
        if (!id || /@(g\.us|broadcast|newsletter)$/.test(id) || id === 'status@broadcast') continue;
        if ((c.unreadCount || 0) > 0 && (c.t || 0) >= limite) out.push({ id, t: c.t });
      }
      return out.sort((x, y) => y.t - x.t).slice(0, 30);
    },
    // Coloca um texto no campo de mensagem da conversa (não envia).
    rascunho: async (chatId, texto) => { await abrirLendo(await resolve(chatId)); await WPP.chat.setInputText(texto, chatId); return true; },
    // ---- Duplicados que JÁ existem num conjunto "sem duplicar" (v1.12.1) ----
    // duplicadosConjunto: quem está em 2+ grupos do conjunto (só leitura). Devolve {grupos, itens:[{quem, grupos:[{id,name,pid,admin}]}]}.
    // pid = id da pessoa DENTRO daquele grupo (é o que a remoção usa). Compara por telefone, resolvendo lid → telefone.
    duplicadosConjunto: async (grupos) => {
      const { nomeDe, lerGrupo, canon } = await dupTools();
      let eu = null;
      try { eu = await canon(WPP.conn.getMyUserId()); } catch { /* sem isso, só não esconde você mesmo */ }
      const por = new Map(); // canônico -> [{g, pid, admin}]
      for (const g of grupos) {
        const ps = (await lerGrupo(g)).lista;
        for (let i = 0; i < ps.length; i += 25) {
          const cs = await Promise.all(ps.slice(i, i + 25).map((p) => canon(p.wid)));
          cs.forEach((c, j) => { if (c === eu) return; if (!por.has(c)) por.set(c, []); por.get(c).push({ g, pid: String(ps[i + j].wid?._serialized || ps[i + j].wid), admin: ps[i + j].admin }); });
        }
      }
      const itens = [];
      for (const [c, lista] of por) {
        const gs = [...new Map(lista.map((x) => [x.g, x])).values()];
        if (gs.length < 2) continue;
        itens.push({ quem: c.startsWith('lid:') ? 'contato …' + c.slice(-4) : '+' + c, protegido: gs.some((x) => x.admin), grupos: gs.map((x) => ({ id: x.g, name: nomeDe[x.g] || x.g, pid: x.pid, admin: x.admin })) });
      }
      itens.sort((a, b) => b.grupos.length - a.grupos.length || a.quem.localeCompare(b.quem));
      return { grupos: grupos.map((g) => ({ id: g, name: nomeDe[g] || g })), itens };
    },
    // removerDuplicados: remocoes = {idGrupo: [pid…]}; conjunto = ids de TODOS os grupos do conjunto.
    // ADMINISTRADOR NUNCA É REMOVIDO, nem se for admin em outro grupo do conjunto: a ponte lê de novo os admins de cada grupo do
    // conjunto (e do grupo alvo) e tira do pedido quem for admin em qualquer um. Se não conseguir conferir, não remove ninguém.
    // Só age onde você é admin; lotes de 10 com pausa.
    removerDuplicados: async (remocoes, conjunto = []) => {
      const { nomeDe, lerGrupo, canon } = await dupTools();
      const espera = (ms) => new Promise((r) => setTimeout(r, ms));
      const alvos = Object.keys(remocoes || {});
      const adminsCanon = new Set();
      let conferiu = true;
      for (const g of new Set([...conjunto, ...alvos])) {
        const r = await lerGrupo(g);
        if (!r.ok || !r.lista.length || !r.lista.some((p) => p.admin)) { conferiu = false; continue; }   // nenhum admin na leitura = leitura sem a marca de admin: não remove ninguém
        for (const p of r.lista) if (p.admin) adminsCanon.add(await canon(p.wid));
      }
      const out = [];
      for (const [g, ids] of Object.entries(remocoes || {})) {
        const item = { id: g, name: nomeDe[g] || g, pedidos: ids.length, removidos: 0, falhas: 0, protegidos: 0 };
        if (!conferiu) { item.falhas = ids.length; item.erro = 'não consegui conferir quem é admin; nada foi removido'; out.push(item); continue; }
        let admin = false;
        try { admin = await WPP.group.iAmAdmin(g); } catch { /* trata como sem permissão */ }
        if (!admin) { item.falhas = ids.length; item.erro = 'você não é admin deste grupo'; out.push(item); continue; }
        const widPor = new Map((await lerGrupo(g)).lista.map((p) => [String(p.wid?._serialized || p.wid), p.wid]));
        const alvo = [];
        for (const id of ids) {
          const w = widPor.get(String(id));
          if (!w || adminsCanon.has(await canon(w))) continue; // admin em algum grupo do conjunto (ou fora do grupo): fica
          alvo.push(id);
        }
        item.protegidos = ids.length - alvo.length;
        for (let i = 0; i < alvo.length; i += 10) {
          const lote = alvo.slice(i, i + 10);
          try {
            const res = await WPP.group.removeParticipants(g, lote);
            const f = Array.isArray(res) ? res.filter((x) => x && (x.error || x.code >= 400)).length : 0;
            item.removidos += lote.length - f; item.falhas += f;
          } catch (e) { item.falhas += lote.length; item.erro = e?.message || String(e); }
          if (i + 10 < alvo.length) await espera(1500);
        }
        out.push(item);
      }
      return out;
    },
    // Conversa oculta = arquivada + silenciada "Sempre" (expiration -1, igual ao Silenciar › Sempre do WhatsApp).
    // A wa-js recusa -1 em WPP.chat.mute, então chama o modelo do chat direto (é o que ela faz por dentro).
    // Isso sincroniza com o celular. sim=false desarquiva e tira o silêncio.
    ocultar: async (ids, sim = true) => {
      const out = {};
      for (const id of ids) {
        const c = await WPP.chat.find(toWid(id)).catch(() => null);
        if (!c) { out[id] = null; continue; }
        try {
          const mutada = () => c.mute?.expiration === -1 || c.mute?.expiration > Date.now() / 1000;
          if (sim) {
            if (!c.archive) await WPP.chat.archive(c.id, true);
            if (!mutada()) {
              try { await c.mute.mute({ expiration: -1, isAutoMuted: false, sendDevice: true }); }
              catch { await WPP.chat.mute(c.id, { duration: 10 * 365 * 86400 }); }
            }
          } else {
            if (c.archive) await WPP.chat.archive(c.id, false);
            if (mutada()) await (c.mute?.unmute ? c.mute.unmute({ sendDevice: true }) : WPP.chat.unmute(c.id));
          }
          out[id] = { nome: c.formattedTitle || c.name || c.contact?.formattedName || id.split('@')[0], arquivada: !!c.archive, silenciada: mutada() };
        } catch (e) { out[id] = { erro: e.message }; }
      }
      return out;
    },
    // Quantas conversas arquivadas NÃO são ocultas (0 = a faixa "Arquivadas" só teria ocultas e pode sumir)
    arquivadasFora: async (ids, detalhe = false) => {
      const ocultas = new Set(ids), fora = (await WPP.chat.list()).filter((c) => c.archive && !ocultas.has(c.id._serialized));
      // v1.68.6: com detalhe, devolve quem são (o painel de Ocultas mostra e oferece "Ocultar todas"): id, nome e se tem não lida
      return detalhe ? fora.map((c) => ({ id: c.id._serialized, nome: c.formattedTitle || c.name || c.contact?.formattedName || c.id._serialized.split('@')[0], nova: (c.unreadCount || 0) > 0 || !!c.hasUnreadMention })) : fora.length;
    },
    // Menu do botão direito na lista só dá o nome exibido: acha o id da conversa por ele
    chatPorNome: async (nome) => {
      const l = await WPP.chat.list();
      const cs = l.filter((x) => (x.formattedTitle || x.name || x.contact?.formattedName) === nome);
      return cs.length === 1 ? cs[0].id._serialized : null;   // dois com o mesmo nome: não chuta (ocultaria a conversa errada)
    },
    // Diagnóstico: o que existe nesta versão do WhatsApp/wa-js
    diag: () => { const WPP = window.WPP; return {   // sem wa-js carregada o WPP nem existe: o Diagnóstico existe justamente para esse caso
      wppLoaded: !!WPP,
      waJs: WPP?.version || null,
      waVersion: WPP?.whatsapp?.Features?.getVersion?.() || window.Debug?.VERSION || null,
      ready: isReady(),
      fullReady: !!(WPP?.isFullReady || WPP?.loader?.isFullReady),
      hasLoader: !!WPP?.loader, hasWebpack: !!WPP?.webpack,
      active: (() => { try { const c = WPP.chat.getActiveChat(); return c ? c.id._serialized : null; } catch (e) { return 'erro: ' + e.message; } })(),
      // Funções da wa-js que a extensão usa (ao usar uma nova, acrescente aqui para o Diagnóstico checar)
      fnMap: Object.fromEntries(['chat.sendTextMessage', 'chat.sendFileMessage', 'chat.sendVCardContactMessage', 'chat.setInputText', 'conn.setTheme', 'chat.list', 'status.sendTextStatus', 'status.sendImageStatus', 'status.sendVideoStatus', 'status.getMyStatus', 'status.remove', 'whatsapp.Cmd.sendRevokeMsgs', 'chat.deleteMessage', 'chat.getMessageById',
        'chat.openChatBottom', 'chat.markIsRead', 'chat.find', 'chat.getActiveChat', 'chat.markIsComposing', 'chat.markIsRecording', 'chat.archive', 'chat.mute', 'chat.unmute', 'chat.markIsUnread',
        'contact.queryExists', 'chat.downloadMedia', 'chat.clear', 'chat.delete', 'group.getMembershipRequests', 'group.approve', 'group.reject', 'group.getParticipants', 'group.iAmAdmin', 'group.removeParticipants', 'group.ensureGroup', 'group.getGroupSizeLimit', 'loader.search', 'group.addParticipants', 'group.getInviteCode', 'group.setDescription', 'group.setSubject', 'group.setProperty', 'group.setIcon', 'chat.sendGroupInviteMessage', 'chat.sendPixKeyMessage', 'chat.sendLocationMessage', 'chat.sendCreatePollMessage', 'chat.getVotes', 'chat.getMessages', 'conn.getMyUserId', 'contact.getPnLidEntry', 'blocklist.blockContact', 'labels.getAllLabels', 'labels.addOrRemoveLabels', 'profile.isBusiness']
        .map((p) => [p, typeof p.split('.').reduce((o, k) => o?.[k], WPP) === 'function'])
        .concat([['interno.apagarStatus', !!findRevoke() || typeof WPP.whatsapp?.Cmd?.sendRevokeMsgs === 'function']])),
      apagarStatusVia: viaSalva() || findRevoke()?.onde || null,
      modulosRevoke: revokeCandidatos(),
      limites: (() => { try { return api.limitesWA(); } catch { return null; } })(),
      business: isBiz(),
      lab: labEstado(),
      modulosAusentes: window.__azModulosAusentes || [],
      wrapInofensivos: window.__azWrapInofensivos || [],   // funções do WhatsApp que a wa-js tentou embrulhar e não existem mais (sem efeito)
      console: window.__azConsole || null,
    }; },
    labList: () => ({ ...labEstado(), recursos: recursosInternos() }),
    // v1.51: CONTADOR OFICIAL DO TETO — o que o próprio WhatsApp diz (barrado? avisado? % usada?). Só funções de LEITURA sem parâmetro
    // (is/get/should/can), nunca fetch/update/clear/set/send/log/subscribe. Só números, liga/desliga e datas; nada de contato.
    // v1.52: também o BLOQUEIO PARA CONTATAR PESSOAS NOVAS (ReachoutTimelockUtils), achado no relatório de 07/11: vem em "timelock".
    tetoOficial: async (ID = 'WAWebIndividualNewChatMessageCappingLimitUtils') => {
      let rec = null; try { rec = WPP.loader.__debug?.().modulesMap?.[ID] || null; } catch { /* sem registro */ }
      const m = rec?.factoryFinished && rec.exports ? rec.exports : loadMod(ID);
      if (!m || typeof m !== 'object') return { existe: false, ...(ID === 'WAWebIndividualNewChatMessageCappingLimitUtils' ? { timelock: await api.tetoOficial('WAWebReachoutTimelockUtils') } : {}) };
      const serial = (v) => { if (v == null || ['boolean', 'number', 'string'].includes(typeof v)) return typeof v === 'string' ? v.slice(0, 80) : v; try { const s = JSON.stringify(v); return s.length > 1500 ? s.slice(0, 1500) + '…' : JSON.parse(s); } catch { return typeof v; } };
      const out = { existe: true, leituras: {}, parametros: {} };
      for (const k of Object.keys(m)) {
        const fn = m[k]; if (typeof fn !== 'function') continue;
        out.parametros[k] = fn.length;
        if (!/^(is|get|should|can)[A-Z]/.test(k) || /fetch|update|clear|set|send|log|subscri|mutat|delete|reset/i.test(k) || fn.length > 0) continue;
        try { let r = fn(); if (r && typeof r.then === 'function') r = await Promise.race([r, sleep(2000).then(() => '(demorou)')]); out.leituras[k] = serial(r); }
        catch (e) { out.leituras[k] = 'erro: ' + String(e?.message || e).slice(0, 60); }
      }
      if (ID === 'WAWebIndividualNewChatMessageCappingLimitUtils') out.timelock = await api.tetoOficial('WAWebReachoutTimelockUtils');
      return out;
    },
    // v1.51: VIGIA DAS RESTRIÇÕES — telas de banimento temporário, bloqueio para contatar pessoas novas, limite atingido, grupo suspenso…
    // O WhatsApp só carrega o código dessas telas quando vai mostrar (ou preparar) uma delas: "carregada" aqui = sinal para olhar.
    restricoes: () => restrLidas().map((x) => ({ ...x, nossa: restrNossas.has(x.id) })),   // nossa = entrou na memória por uma leitura do AtendeZap, não pelo WhatsApp
    // v1.50: EXPLORADOR — mapeia TODOS os módulos do WhatsApp por tema (o que ele sabe fazer, guarda, busca, mostra, mede e esconde).
    // Ações e dados: também os NOMES do que cada módulo exporta (nunca chama nada). Só nomes técnicos; sem mensagens, contatos ou números.
    explorar: async () => {
      const t0 = performance.now(), ids = moduleIds(), respira = () => new Promise((r) => setTimeout(r, 0)), curto = (i) => i.replace(/^WAWeb/, '');
      const TEMAS = { acoes: /(Action|Actions|Cmd)$/, dados: /(Store|Collection|Model|Table|Db)$/, recursos: /Gating|GateModel|ABProp|Experiment|Rollout|Eligib|FeatureFlag|Killswitch|KillSwitch/,
        telas: /\.react$|Loadable$/, servidor: /(Job|Query|Mutation|Subscription)$|^WAWebMex|Fetch[A-Z]|Iq[A-Z]|Api$/, registros: /WamEvent$/,
        limites: /Capping|Capped|Quota|Limit|Spam|Report|Block|Ban[A-Z]|Banned|Restrict|Integrity|Enforcement|RateLimit|Suspend|Abuse|Suspicious|Defense|Appeal|Violation|Throttl|Quarantine|Fraud|Scam/ };
      const COM_EXPORTS = new Set(['acoes', 'dados', 'limites', 'recursos', 'servidor', 'registros']),   // v1.51: telas ficam só com o nome (são milhares)
      out = { temas: {}, total: ids.length }; let lidos = 0, cortado = false, mapaMods = null;
      try { mapaMods = WPP.loader.__debug?.().modulesMap || null; } catch { /* sem acesso */ }
      try { const um = mapaMods && Object.values(mapaMods).find((r) => r && typeof r === 'object'); out.camposDoRegistro = um ? Object.keys(um).slice(0, 20) : null; } catch { out.camposDoRegistro = null; }   // para o próximo ajuste
      for (const [tema, rx] of Object.entries(TEMAS)) {
        const l = ids.filter((i) => rx.test(i) && !(tema === 'limites' && /\.react$|Loadable$|WamEvent$/.test(i))), itens = [];
        for (const [j, id] of l.entries()) {
          const it = { id: curto(id) };
          if (COM_EXPORTS.has(tema) && !cortado) {
            if (performance.now() - t0 > 40000) cortado = true;
            else {
              // SÓ o que o WhatsApp JÁ carregou (lido do registro do módulo, sem executar nada); os outros ficam só com o nome
              let rec = null; try { rec = mapaMods?.[id] || null; } catch { /* sem registro */ }
              const ex = rec && (rec.factoryFinished === true || rec.exports) ? rec.exports : null;
              if (ex && typeof ex === 'object') { lidos++; try { it.exporta = Object.keys(ex).slice(0, 40); } catch { /* protegido */ } } else it.naoCarregado = true;
            }
            if (j % 15 === 14) await respira();
          }
          itens.push(it);
        }
        out.temas[tema] = { total: l.length, itens };
      }
      out.lidos = lidos; out.cortado = cortado; out.ms = Math.round(performance.now() - t0);
      return out;
    },
    // v1.50: SONDA DE LIMITAÇÕES — procura em TODOS os módulos do WhatsApp com assunto de limite/teto/cota/spam/denúncia/bloqueio/banimento/restrição/integridade/suspensão.
    // De cada um: o que ele exporta (nome e tipo), as chaves que o código dele cita e o resultado das funções de LEITURA de estado (is/has/can/should, sem parâmetros).
    // Nunca chama nada que envia, busca no servidor ou muda algo; nada de mensagens, contatos ou números (só nomes técnicos e liga/desliga).
    sondaLimites: async () => {
      const t0 = performance.now(), ids = moduleIds(), flags = new Set(recursosInternos().map((r) => r.nome).filter(Boolean));
      const ASSUNTO = /Capping|Capped|Quota|Limit|Spam|Report|Block|Ban[A-Z]|Banned|Restrict|Integrity|Enforcement|RateLimit|Suspend|Suspension|Abuse|Suspicious|Reachout|Defense|Appeal|Violation|Throttl|Quarantine|Fraud|Scam/;
      const TELA = /\.react$|Loadable|Banner|Modal|Toast|Icon|Popup|Bubble/, DADOS = /WamEvent$|WamEnum|\.graphql$|Query$/;
      const achados = ids.filter((i) => ASSUNTO.test(i)), RE = /["']([a-z][a-z0-9_]{5,90})["']/g, respira = () => new Promise((r) => setTimeout(r, 0));
      const out = { total: achados.length, telas: achados.filter((i) => TELA.test(i)).map((i) => i.replace(/^WAWeb/, '')), registros: achados.filter((i) => /WamEvent$/.test(i)).map((i) => i.replace(/^WAWeb|WamEvent$/g, '')),
        buscasNoServidor: achados.filter((i) => /Job|Query|Fetch/.test(i) && !/WamEvent/.test(i)).map((i) => i.replace(/^WAWeb/, '')), modulos: {}, lidos: 0 };
      for (const [j, id] of achados.filter((i) => !TELA.test(i) && !DADOS.test(i)).entries()) {
        if (performance.now() - t0 > 30000) { out.cortado = true; break; }
        const mod = loadMod(id); if (!mod || typeof mod !== 'object') continue;
        out.lidos++; const info = { exporta: {}, leituras: {}, chaves: [] };
        let ks = []; try { ks = Object.keys(mod).slice(0, 80); } catch { /* protegido */ }
        for (const k of ks) {
          let v; try { v = mod[k]; } catch { continue; }
          if (typeof v === 'function') {
            info.exporta[k] = 'função';
            try { const txt = Function.prototype.toString.call(v); RE.lastIndex = 0; for (let x = RE.exec(txt); x; x = RE.exec(txt)) if (flags.has(x[1]) && !info.chaves.includes(x[1]) && info.chaves.length < 12) info.chaves.push(x[1]); } catch { /* sem texto */ }
            if (/^(is|has|can|should)[A-Z]/.test(k) && v.length === 0) { try { const r = v(); info.leituras[k] = typeof r === 'boolean' || typeof r === 'number' ? r : r && typeof r.then === 'function' ? 'assíncrona' : typeof r; } catch { info.leituras[k] = 'erro'; } }
          } else info.exporta[k] = v === null ? 'null' : typeof v === 'object' ? 'objeto' : typeof v === 'string' ? `texto(${v.length})` : `${typeof v}: ${String(v).slice(0, 20)}`;
        }
        out.modulos[id.replace(/^WAWeb/, '')] = info;
        if (j % 10 === 9) await respira();
      }
      out.ms = Math.round(performance.now() - t0);
      return out;
    },
    // v1.49: monitor de limitações — as chaves (o painel escolhe as de limite) e os nomes dos módulos de telemetria. Só nomes e valores do WhatsApp.
    monitorLer: () => ({ recursos: recursosInternos(), eventos: moduleIds().filter((n) => n.endsWith('WamEvent')) }),
    labSet: (nome, valor) => {
      if (/capping|spam|integrity|restrict|enforce|ban|block|report|limit|quota|kill_switch|defense/i.test(String(nome))) throw new Error('chave de proteção do WhatsApp (anti-spam, limite, integridade): o Laboratório não mexe');   // mesma lista do PERIGO de lib/funcoes.js
      if (valor !== null && valor !== undefined && typeof valor !== 'boolean' && typeof valor !== 'number') throw new Error('valor inválido');
      if (valor === null || valor === undefined) delete labOverrides[nome];
      else labOverrides[nome] = valor;
      salvarLab();
      instalarLab();
      return labEstado();
    },
    labReset: () => { labOverrides = {}; salvarLab(); ls.del(LAB_PAUSA); return labEstado(); },
    labRetomar: () => { ls.del(LAB_PAUSA); return labEstado(); },
    recarregar: () => { setTimeout(() => location.reload(), 300); return true; },
    // Mapa geral do WhatsApp para ajustes futuros: nomes dos módulos internos, funções da wa-js e marcadores da tela.
    // Não inclui contatos, números nem mensagens (só nomes técnicos).
    mapa: () => {
      const ids = moduleIds();
      const PALAVRAS = ['revoke', 'status', 'send', 'pin', 'label', 'compose', 'theme', 'chat', 'msg', 'media', 'contact', 'group', 'archive', 'block', 'lid', 'newsletter', 'presence'];
      // v1.15: o antigo "indice" repetia 100% dos nomes de "modulos" (136 KB) e cortava cada palavra em 400; agora só as contagens
      const contagemPorPalavra = Object.fromEntries(PALAVRAS.map((p) => [p, ids.filter((i) => i.toLowerCase().includes(p)).length]));
      const wpp = {};
      for (const ns of Object.keys(WPP).sort()) {
        const v = WPP[ns];
        if (v && typeof v === 'object' && ns !== 'whatsapp') {
          wpp[ns] = Object.keys(v).filter((k) => typeof v[k] === 'function').sort();
        }
      }
      const whatsapp = Object.keys(WPP.whatsapp || {}).sort();
      const functions = Object.keys(WPP.whatsapp?.functions || {}).filter((k) => typeof WPP.whatsapp.functions[k] === 'function').sort();
      const conta = (sel, attr) => {
        const c = {};
        document.querySelectorAll(sel).forEach((e) => { const v = e.getAttribute(attr); c[v] = (c[v] || 0) + 1; });
        return c;
      };
      return {
        whatsapp: window.Debug?.VERSION || null, waJs: WPP.version || null, loaderType: WPP.loader?.loaderType || null,
        totalModulos: ids.length, contagemPorPalavra, modulos: ids,
        wppFuncoes: wpp, whatsappExports: whatsapp, whatsappFunctions: functions,
        apagarStatusVia: viaSalva() || findRevoke()?.onde || null,
        servidor: srvEstado(), comunicacao: (() => { try { return comunicacao(); } catch (e) { return 'erro: ' + limpo(e?.message || e); } })(),   // v1.56.0
        apagarStatusRetorno: window.__azRevRet || null, statusLimposDaMemoria: window.__azStLimpos || 0,   // v1.55.5: o que o pedido de apagar devolveu (formato, sem dados)
        recuperarSonda: window.__azRecStat || null,   // v1.55.1: apagadas achadas direto / pelo código / não achadas (só contagens)
        apagarStatusCandidatos: revokeCandidatos(), apagarStatusBusca: buscaRevokeStatus().slice(0, 12).map((x) => `${x.id}.${x.k}`),   // v1.52.7
        // v1.52.9: a busca por "revok + status" não achou nada no WhatsApp 2.3000.10535…: lista as funções que os módulos de REVOGAR exportam (só nomes) para achar a nova
        revokeExports: (() => { const o = {}; for (const id of moduleIds().filter((i) => /^WAWeb/.test(i) && /Revoke|Delete/.test(i) && !/Newsletter|Wam|Enum|Parse|Format|Render|Metric|Proto|Smax|\.react$|Coex|Orphan|Addon|Mex|Graphql/i.test(i)).slice(0, 60)) { const m = loadMod(id); if (m && typeof m === 'object') o[id.replace(/^WAWeb/, '')] = Object.keys(m).filter((k) => typeof m[k] === 'function').slice(0, 20); } return o; })(),
        // v1.37: onde o WhatsApp guarda o prazo de "Apagar para todos" (só nomes e números de constantes; para um dia ajustarmos a tela do próprio WhatsApp)
        sondaApagarPrazo: (() => {
          const o = {};
          for (const nome of ['WAWebRevokeMsgConstants', 'WAWebRevokeMsgAction', 'WAWebMsgActionCapability']) {
            try { const mod = loadMod(nome); if (!mod) { o[nome] = null; continue; } const ex = {}; for (const k of Object.keys(mod).slice(0, 40)) { const v = mod[k]; ex[k] = typeof v === 'function' ? 'fn/' + v.length + ' ' + String(v).replace(/\s+/g, ' ').slice(0, nome === 'WAWebRevokeMsgAction' ? 1400 : 80) : typeof v === 'number' || typeof v === 'boolean' ? v : typeof v === 'string' ? v.slice(0, 40) : typeof v; } o[nome] = ex; } catch (e) { o[nome] = 'erro: ' + String(e?.message || e).slice(0, 60); }
          }
          return o;
        })(),
        // v1.52.6: as sondas de visualização única (sondaViewOnce/entregaViewOnce) foram REMOVIDAS: regra do projeto, nunca ajudar a abrir visualização única.
        statusExports: (() => { try { return statusExports(); } catch { return null; } })(),
        limites: (() => { try { return api.limitesWA(); } catch { return null; } })(),
        estadoLeitura: (() => { try { return api.estadoLeitura(); } catch (e) { return { erro: String(e && e.message || e) }; } })(),
        curador: window.__azCurador || null,
        loginLog: (() => { try { return JSON.parse(ls.get('az-login-log') || '[]'); } catch { return []; } })(),   // v1.66.0: logouts pedidos e o que a guarda decidiu   // v1.62.11: o que o curador de funções verificou, curou e não achou
        recursos: recursosInternos(),
        tela: { testids: conta('[data-testid]', 'data-testid'), icones: conta('[data-icon]', 'data-icon'), temMain: !!document.getElementById('main'), temSide: !!document.getElementById('side') },
      };
    },
    // Testes ao vivo que não alteram nada (usados pelo autodiagnóstico). Cada um devolve {ok, d}.
    probe: async () => {
      const out = {};
      const t = async (k, fn) => {
        try { out[k] = { ok: true, d: String((await fn()) ?? '') }; }
        catch (e) { out[k] = { ok: false, d: e?.message || String(e) }; }
      };
      const myStatus = async () => WPP.whatsapp.StatusV3Store?.getMyStatus?.() || (await WPP.status.getMyStatus());
      let lista = null; const conversas = async () => (lista ||= await WPP.chat.list());   // v1.52.1: lê a lista UMA vez por autoteste (eram duas, com ~960 conversas)
      await t('listaConversas', async () => (await conversas()).length + ' conversas');
      await t('conversaAtiva', async () => {
        const c = WPP.chat.getActiveChat();
        if (!c) return 'nenhuma aberta';
        const f = await WPP.chat.find(c.id._serialized);
        if (!f) throw new Error('chat.find não achou a conversa aberta');
        return f.id._serialized;
      });
      await t('fixarLocal', async () => {
        const c = WPP.chat.getActiveChat() || (await conversas())[0];
        if (!c) return 'sem conversas para testar';
        if (!('pin' in c) && !('__x_pin' in c)) throw new Error('o modelo de conversa não tem mais o campo pin');
        return 'campo pin presente';
      });
      await t('meusStatus', async () => {
        const st = await myStatus();
        const ms = st?.msgs?.getModelsArray?.() || st?.msgs?._models || [];
        if (!st) return 'sem status hoje';
        const acks = ms.map((m) => m.ack ?? '?').join(',');
        const velhos = ms.filter((m) => (m.t || 0) < Date.now() / 1000 - 86400).length;
        // com arquivo no WhatsApp? (status "fantasma" costuma não ter) e quantos voltaram depois de apagados
        const cheios = await Promise.all(ms.map(async (m) => (await Promise.resolve().then(() => WPP.chat.getMessageById(m.id._serialized)).catch(() => null)) || m));
        const arq = cheios.map((m) => (m.type === 'chat' ? 'texto' : (m.directPath || m.mediaKey || m.filehash) ? 'com-arquivo' : 'SEM-ARQUIVO')).join(',');
        const tomb = lerTomb(), voltaram = ms.filter((m) => tomb[m.id._serialized]).length;
        return `${ms.length} na lista local · ack: [${acks}] (≥1 = chegou ao servidor) · arquivo: [${arq}]${voltaram ? ` · ${voltaram} VOLTARAM depois de apagados` : ''}${velhos ? ` · ${velhos} vencidos` : ''}`;
      });
      await t('apagarStatus', async () => {
        if (!WPP.whatsapp.StatusV3Store?.getMyStatus) throw new Error('StatusV3Store.getMyStatus não encontrado');
        const mt = (await metodosApagar(await myStatus())).map((x) => x.nome);
        const salvo = viaSalva();
        if (typeof WPP.whatsapp?.Cmd?.sendRevokeMsgs !== 'function' && !findRevoke()) throw new Error('nenhuma função de revogar nesta versão. Candidatos: ' + (revokeCandidatos().join(' | ') || 'nenhum'));
        return salvo ? `funcionou da última vez via ${salvo}` : `${mt.length} caminhos para tentar (${mt.join(' → ')}); confirma no primeiro uso`;
      });
      await t('etiquetas', async () => (isBiz() ? (await WPP.labels.getAllLabels()).length + ' etiquetas' : 'conta não Business'));
      await t('tema', async () => {
        if (typeof WPP.conn.getTheme !== 'function') throw new Error('conn.getTheme não encontrado');
        return 'atual: ' + WPP.conn.getTheme();
      });
      await t('recursos', async () => {
        const r = recursosInternos();
        if (r[0]?.erro) throw new Error(r[0].erro);
        const off = r.filter((x) => x.valor === false || x.valor === 0 || x.valor === 'false').length;
        return `${r.length} chaves de recurso · ${off} desligadas (lista completa no "Gerar mapa do WhatsApp")`;
      });
      await t('meuId', async () => {
        const id = WPP.conn.getMyUserId?.();
        if (!id) throw new Error('não foi possível ler o próprio usuário');
        return 'ok';
      });
      return out;
    },
    labels: async () => {
      try {
        if (!isBiz()) return [];
        return (await WPP.labels.getAllLabels()).map((l) => ({ id: l.id, name: l.name, color: l.hexColor }));
      } catch { return []; }
    },
    label: async (id, labelId, type) => { await WPP.labels.addOrRemoveLabels([id], [{ labelId, type }]); return true; },
  };

  window.addEventListener('message', async (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__az !== 1 || d.kind !== 'req') return;
    if (d.tk && !tkOk) tkOk = String(d.tk);
    const confiavel = !!d.tk && String(d.tk) === tkOk;
    if (!confiavel) externas++;
    auditoria.push({ t: Date.now(), m: String(d.method).slice(0, 40), ok: confiavel }); if (auditoria.length > 100) auditoria.shift();
    if (!confiavel && SENSIVEIS.has(d.method)) { recusadas++; return post({ kind: 'res', id: d.id, error: 'recusado: pedido sem a chave do painel (' + d.method + ')' }); }
    const fn = api[d.method];
    if (!fn) return post({ kind: 'res', id: d.id, error: 'método desconhecido: ' + d.method });
    let fp = ''; try { fp = (d.args || []).map((x) => forma(x)).join(', ').slice(0, 160); } catch { fp = ''; }
    try {
      const antes = SONDAS.has(d.method) ? new Set(restrLidas().filter((x) => x.carregada).map((x) => x.id)) : null;
      emCurso.set(d.method, (emCurso.get(d.method) || 0) + 1);
      const result = await fn(...(d.args || []));
      if (antes) for (const x of restrLidas()) if (x.carregada && !antes.has(x.id)) restrNossas.add(x.id);   // carregou durante a nossa leitura
      let fv = ''; try { fv = forma(result).slice(0, 160); } catch { fv = ''; }
      post({ kind: 'res', id: d.id, result, fp, fv });   // fp/fv = a FORMA do que foi pedido e do que voltou (sem conteúdo), para o registro de atividade
    } catch (err) {
      try { if (!PASSIVAS.has(d.method)) srvErro({ t: new Date().toLocaleTimeString('pt-BR'), d: '✖', via: 'extensão', acao: d.method, pede: `${d.method}(${fp})` }, 'erro: ' + limpo(err?.message || err)); } catch { /* só anotação */ }
      try { (window.__azPilhas ||= []).unshift({ t: new Date().toLocaleTimeString('pt-BR'), metodo: d.method, msg: String(err?.message || err).replace(/\d{6,}/g, '#').slice(0, 200), pilha: String(err?.stack || '').split('\n').slice(0, 8).map((l) => l.replace(/https?:\/\/[^\s)]+\//g, '').slice(0, 160)) }); window.__azPilhas.length = Math.min(window.__azPilhas.length, 15); } catch { /* só ajuda */ }   // v1.63.2: a LINHA onde o erro estourou, para não deduzir
      post({ kind: 'res', id: d.id, error: err?.message || String(err), fp });
    } finally { const q = (emCurso.get(d.method) || 1) - 1; if (q > 0) emCurso.set(d.method, q); else emCurso.delete(d.method); }
  });

  const announce = () => {
    ls.del(LAB_BOOT); // chegou a ficar pronto: a abertura deu certo
    post({ kind: 'evt', type: 'ready' });
    try { srvInstala(); } catch { /* a sonda nunca atrapalha a abertura */ }
    try { cedo?.marco('WhatsApp pronto (extensão conectada)');
      WPP.on('conn.stream_mode_changed', (m) => cedo?.marco('conexão do WhatsApp, modo: ' + m)); WPP.on('conn.stream_info_changed', (i) => cedo?.marco('conexão do WhatsApp, estado: ' + i));
      for (const ev of ['conn.authenticated', 'conn.logout', 'conn.require_auth', 'conn.main_ready', 'conn.needs_update']) WPP.on(ev, () => cedo?.marco('WhatsApp: ' + ev.replace('conn.', ''))); } catch { /* sem esses eventos nesta versão */ }
    WPP.on('chat.active_chat', (c) => post({ kind: 'evt', type: 'active_chat', chat: c ? info(c) : null }));
    // v1.22 — mensagens novas (só com o Atendente ligado; nunca de grupos, status ou canais; só dados mínimos)
    // v1.33.1 — grupos: a mensagem nova faz o WhatsApp reinserir o grupo na lista; reaplica o filtro logo depois (antes só no próximo tique de 1 s: o grupo "piscava")
    const reafirmaGrupos = (msg) => {
      const GS = window.__azGS;
      if (!GS?.mod || !GS.esconde?.({ id: { isGroup: () => true } }) || !/@g\.us$/.test(sid(msg?.id?.remote) || '')) return;
      clearTimeout(GS.tm); GS.tm = setTimeout(() => { try { WPP.whatsapp.ChatStore.trigger('sort'); } catch { /* sem ChatStore */ } }, 80);
    };
    WPP.on('chat.new_message', (msg) => {
      try { reafirmaGrupos(msg); } catch { /* mensagem estranha: ignora */ }
      try { if (msg && msg.isNewMsg !== false) preEnfileira(msg, false); } catch { /* só reserva */ }
      try {
        if (!window.__azAtend || !msg || msg.isNewMsg === false) return;
        const id = msg.id, chatId = sid(id?.remote);
        if (!chatId || /@(g\.us|broadcast|newsletter)$/.test(chatId)) return;
        const tipo = msg.type, corpo = tipo === 'chat' ? msg.body : (msg.caption || '');
        post({ kind: 'evt', type: 'new_message', chatId, fromMe: !!id?.fromMe, tipo, body: String(corpo || '').slice(0, 1500), t: msg.t || Math.floor(Date.now() / 1000) });
      } catch { /* mensagem estranha: ignora */ }
    });
    // v1.44 — alguém LIGOU: só avisa o painel (ele decide); desligado, não faz nada. Nunca atende nem rejeita a chamada.
    WPP.on('call.incoming_call', (ev) => {
      if (!window.__azLigacao || !ev) return;
      try {
        const chatId = sid(ev.sender) || (typeof ev.peerJid === 'string' ? ev.peerJid : sid(ev.peerJid)) || '';
        post({ kind: 'evt', type: 'ligacao', chatId, callId: String(ev.id || ''), isGroup: !!ev.isGroup, isVideo: !!ev.isVideo, offerTime: Number(ev.offerTime) || Math.floor(Date.now() / 1000) });
      } catch { /* evento estranho: ignora */ }
    });
    // v1.38 — "Recuperar apagadas". A wa-js emite chat.msg_revoke ANTES de o WhatsApp aplicar o apagar: neste instante a mensagem original ainda está inteira na memória.
    // Tiramos uma "foto" dela (texto, legenda, miniatura) SÍNCRONA e só se a função estiver ligada; a foto/áudio inteiro é tentado depois, se permitido (pode falhar: aí fica a miniatura).
    WPP.on('chat.msg_revoke', (ev) => {
      const cfg = window.__azRecuperar; if (!cfg || !ev) return;
      try {
        if (ev.id?.fromMe) return;                                              // fui eu que apaguei
        const refId = sid(ev.refId) || (typeof ev.refId === 'string' ? ev.refId : '');
        let m = null; try { m = refId ? WPP.whatsapp.MsgStore.get(refId) : null; } catch { m = null; }
        // v1.55.1 (Johon: "nem o que foi apagado dentro da conversa"): o aviso de apagar pode trazer a conversa pelo TELEFONE e a mensagem estar guardada
        // pelo código @lid (ou o contrário): pelo endereço completo não acha. Procura então só pelo código da mensagem; status: na lista de status carregados.
        const cod = ev.refId?.id || String(refId).split('_').filter((p) => !/@/.test(p) && p !== 'true' && p !== 'false')[0] || '';
        const st = (window.__azRecStat ||= { direto: 0, peloCodigo: 0, status: 0, naoAchou: 0, naoAchouStatus: 0 });
        if (m) st.direto++;
        else if (cod) {
          try { m = WPP.whatsapp.MsgStore.getModelsArray().find((x) => x?.id?.id === cod && !x.id.fromMe) || null; } catch { m = null; }
          if (m) st.peloCodigo++;
          else { try { for (const s of WPP.whatsapp.StatusV3Store?.getModelsArray?.() || []) { m = (s.msgs?.getModelsArray?.() || []).find((x) => x?.id?.id === cod) || null; if (m) break; } } catch { m = null; }
            if (m) st.status++; }
        }
        if (!m) /status@broadcast/.test(String(refId) + String(sid(ev.from) || '')) ? st.naoAchouStatus++ : st.naoAchou++;
        const chatId = sid(m?.id?.remote) || sid(ev.from) || '';
        let chatNome = ''; try { const c = chatId ? WPP.whatsapp.ChatStore.get(chatId) : null; chatNome = c ? info(c).name : ''; } catch { chatNome = ''; }
        const grupo = /@g\.us$/.test(chatId), tipo = m?.type || '';
        const midiaTipo = ['image', 'video', 'sticker'].includes(tipo);
        const lerVcard = (v) => { const t = String(v || ''), nome = (/^FN(?:;[^:\r\n]*)?:(.*)$/im.exec(t) || [])[1] || '', fones = [...t.matchAll(/^(?:item\d+\.)?TEL[^:\r\n]*:(.*)$/gim)].map((x) => x[1].trim()).filter(Boolean); return [nome.trim(), ...fones].filter(Boolean).join(' — '); };
        const textoContato = (tipo === 'vcard' ? [m?.body] : tipo === 'multi_vcard' ? (m?.vcardList || []).map((x) => x?.vcard || x) : []).map(lerVcard).filter(Boolean).join('\n');
        const snap = { id: refId || String(ev.id?._serialized || ''), chatId, chatNome, grupo, existe: !!m, tipo, t: m?.t || 0,
          texto: m && !(m.isViewOnce || m.viewOnce) ? String(tipo === 'chat' ? (m.body || '') : textoContato ? textoContato + (m.caption ? '\n' + m.caption : '') : (m.caption || '')).slice(0, 4000) : '', thumb: m && midiaTipo && !(m.isViewOnce || m.viewOnce) ? String(m.body || '').slice(0, 60000) : '',   // visualização única: nada do conteúdo sai da ponte
          mime: m?.mimetype || '', nome: m?.filename || '', dur: Number(m?.duration) || 0, viewOnce: !!(m && (m.isViewOnce === true || m.viewOnce === true)),
          deNome: String(m?.senderObj?.pushname || m?.senderObj?.formattedName || m?.notifyName || (grupo ? '' : chatNome) || '').slice(0, 80) };
        post({ kind: 'evt', type: 'msg_apagada', snap, ev: { fromMe: false, tipo: ev.type } });
        if (cfg.midia && m && !snap.viewOnce && ['image', 'ptt', 'audio', 'video', 'document', 'sticker'].includes(tipo) && refId && (grupo ? cfg.grupos : true)) {
          (async () => {
            try {
              const blob = await WPP.chat.downloadMedia(refId); if (!blob || blob.size > cfg.maxBytes) return;
              const bytes = new Uint8Array(await blob.arrayBuffer()); let bin = '';
              for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
              post({ kind: 'evt', type: 'msg_apagada_midia', id: snap.id, midia: { mime: blob.type || m.mimetype || (tipo === 'image' ? 'image/jpeg' : tipo === 'video' ? 'video/mp4' : tipo === 'sticker' ? 'image/webp' : tipo === 'document' ? 'application/octet-stream' : 'audio/ogg'), nome: m.filename || '', b64: btoa(bin) } });
            } catch { /* o WhatsApp já descartou o arquivo: fica só a miniatura/texto */ }
          })();
        }
      } catch { /* evento estranho: ignora */ }
    });
  };
  // A wa-js 4.x expõe WPP.loader (versões antigas: WPP.webpack). Espera ficar pronta e avisa.
  let announced = false;
  const boot = setInterval(() => {
    if (!window.WPP || announced || !isReady()) return;
    announced = true;
    clearInterval(boot);
    announce();
  }, 500);
})();
