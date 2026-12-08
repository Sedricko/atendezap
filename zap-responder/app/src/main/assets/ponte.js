/* Ponte Zap Responder: liga o WhatsApp Web (wa-js) ao app. Fase 0: só estado, sinal e contagem — não guarda conteúdo. */
(function () {
  if (window.__zapPonte) return; window.__zapPonte = true;
  var Z = window.ZapAndroid;
  if (!Z) return;
  window.addEventListener('error', function (e) { try { Z.erro(e.filename ? 'whatsapp-web' : 'ponte', String(e.message || e) + (e.filename ? ' @' + e.filename.split('/').pop().slice(-30) + ':' + e.lineno : '')); } catch (_) {} });
  var pronto = function () { return !!(window.WPP && (WPP.isFullReady || WPP.isReady)); };
  var ligou = false;
  function sinal() {
    var est = 'carregando';
    try {
      if (pronto()) est = WPP.conn.isAuthenticated() ? 'conectado' : 'sem login';
    } catch (e) { est = 'carregando'; }
    var ver = '';
    try { ver = (window.Debug && Debug.VERSION) || ''; } catch (e) {}
    if (ver) window.__zapVersao = String(ver);
    Z.estado(est, String(ver));
    if (est === 'conectado' && !ligou) ligar();
    if (est === 'sem login') qr();
  }
  // Sem login: manda o QR (texto) para o app desenhar na tela dele. O WhatsApp troca o QR a cada ~20 s.
  var ouvindoQr = false;
  function qr() {
    try { WPP.conn.getAuthCode().then(function (c) { Z.qr(c && c.fullCode ? c.fullCode : ''); }, function () {}); } catch (e) {}
    if (ouvindoQr) return; ouvindoQr = true;
    try { WPP.on('conn.auth_code_change', function (c) { Z.qr(c && c.fullCode ? c.fullCode : ''); }); } catch (e) {}
  }
  // "Conectar com número de telefone": o app chama com o número (só dígitos, com 55) e recebe o código de 8 letras.
  // 0.7.41 (Johon: "App não gera o código"): cada etapa vira evento ("codigo") e o motivo da falha vai para a tela (Z.codigoErro). Antes a falha era muda e, passados 30 s, o botão só voltava ao normal.
  window.__zapCodigo = function (num) {
    var t0 = Date.now(), feito = false, seg = function () { return Math.round((Date.now() - t0) / 1000) + ' s'; };
    var falha = function (m) { if (feito) return; feito = true; Z.codigo(''); Z.erro('codigo', m); Z.evento('codigo', 'falhou após ' + seg() + ': ' + m); if (Z.codigoErro) Z.codigoErro(m); };
    try {
      var fn = WPP && WPP.conn && WPP.conn.genLinkDeviceCodeForPhoneNumber;
      Z.evento('codigo', 'pedido (' + String(num).length + ' dígitos) · pronto=' + (pronto() ? 'sim' : 'não') + ' · função=' + (typeof fn) + ' · autenticado=' + (function () { try { return WPP.conn.isAuthenticated() ? 'sim' : 'não'; } catch (e) { return '?'; } })());
      if (typeof fn !== 'function') return falha('a função de gerar código não existe nesta versão do WhatsApp Web (' + (window.__zapVersao || '?') + ')');
      setTimeout(function () { falha('o WhatsApp não respondeu em 25 s (a conexão com o servidor pode estar caindo; tente com os dados móveis ou sem VPN/DNS privado)'); }, 25000);
      // 0.7.42: o WhatsApp faz 3 coisas em fila (código do WhatsApp de nov/2026): (1) initializeAltDeviceLinking = grava a chave ADV no IndexedDB; (2) companionHello = conta de criptografia;
      // (3) sendCompanionHello = pedido ao servidor (stage=companion_hello). O relatório de 27/11 só tinha `get_country_code` (da tela do WhatsApp). Cada etapa agora tem o seu tempo no relatório.
      var F = WPP.whatsapp && WPP.whatsapp.functions, ini = F && F.initializeAltDeviceLinking;
      var gera = function () { Z.evento('codigo', 'etapa 2/3: gerar e enviar o código · ' + seg());
        fn.call(WPP.conn, String(num)).then(function (c) { if (feito) return; feito = true; Z.evento('codigo', 'gerado em ' + seg()); Z.codigo(String(c)); },
          function (e) { falha(String(e && (e.code || e.name || e.message) || e).slice(0, 120)); }); };
      if (typeof ini === 'function') { Z.evento('codigo', 'etapa 1/3: preparar o vínculo (IndexedDB) · ' + seg());
        ini.call(F).then(function () { Z.evento('codigo', 'etapa 1/3 ok em ' + seg()); gera(); }, function (e) { falha('etapa 1 (preparar o vínculo): ' + String(e && (e.code || e.name || e.message) || e).slice(0, 100)); }); }
      else gera();
    } catch (e) { falha(String(e && e.message || e).slice(0, 120)); }
  };
  window.__zapSair = function () { try { WPP.conn.logout(); } catch (e) { Z.erro('sair', String(e)); } };
  // 0.7.30: CURADOR de funções (o mesmo da extensão 1.62.11). A wa-js 4.7.1 chama Objeto.método() do WhatsApp (ex.: UserPrefs.getMeLidUserOrThrow) e o WhatsApp renomeia métodos a cada
  // versão (5 atualizações em 30 h em 18–19/11). ESPERADO = os pares que a wa-js chama. Para cada par ausente procura no mesmo objeto e nas funções do WhatsApp uma função cujo nome diga a
  // mesma coisa, CONFERE chamando (getter sem argumento) e instala o substituto. Roda a cada 3 s e antes de cada envio; o evento "curador" no relatório diz o que curou e o que não achou.
  var ESPERADO = ["ApiContact.getAlternateUserWid", "ApiContact.getCurrentLid", "Base64.encodeB64", "BlocklistStore.get", "BlocklistStore.getModelsArray", "BlocklistStore.on", "BotProfileStore.get", "BusinessProfileStore.fetchBizProfile", "CallStore.get", "CallStore.getModelsArray", "CartStore.findCart", "CartStore.get", "CatalogStore.findProduct", "CatalogStore.get", "ChatPresence.markComposing", "ChatPresence.markPaused", "ChatPresence.markRecording", "ChatStore.findFirst", "ChatStore.get", "ChatStore.getModelsArray", "ChatStore.on", "Cmd.archiveChat", "Cmd.closeChat", "Cmd.downgradeWebclient", "Cmd.on", "Cmd.once", "Cmd.openChatAt", "Cmd.openChatBottom", "Cmd.openChatFromUnread", "Cmd.refreshQR", "Cmd.sendDeleteMsgs", "Cmd.sendRevokeMsgs", "Cmd.sendStarMsgs", "Cmd.sendUnstarMsgs", "Cmd.setActiveFilter", "Cmd.upgradeToMDProd", "ComposeBoxActions.setTextContent", "Conn.on", "ConnGetters.getIsSMB", "ContactStore.find", "ContactStore.gadd", "ContactStore.get", "ContactStore.getModelsArray", "ErrorGuard.skipGuardGlobal", "GroupMetadataStore.find", "GroupMetadataStore.get", "LabelStore.addOrRemoveLabels", "LabelStore.findFirst", "LabelStore.get", "LabelStore.getModelsArray", "LabelStore.getNextAvailableColor", "Lid1X1MigrationUtils.isSyncdSessionMigrated", "Lid1X1MigrationUtils.shouldApplyNonMigratedMessagingRules", "LinkDeviceEvents.off", "LinkDeviceEvents.on", "LruMediaStore.get", "MediaBlobCache.get", "MediaGatingUtils.getUploadLimit", "MexClient.fetchQuery", "MsgInfoStore.find", "MsgKey.fromString", "MsgStore.get", "MsgStore.on", "NetworkStatus.on", "NewsletterStore.findFirst", "NewsletterStore.get", "NewsletterStore.getModelsArray", "OpaqueData.createFromBase64Jpeg", "OpaqueData.createFromData", "PinInChatStore.getByParentMsgKey", "PresenceStore.find", "PresenceStore.get", "PresenceStore.getModelsArray", "PresenceStore.on", "ProfilePicThumbStore.find", "ProfilePicThumbStore.update", "Socket.logout", "Socket.on", "Socket.poke", "StatusStore.find", "StatusV3Store.addStatusMessages", "StatusV3Store.find", "StatusV3Store.get", "StatusV3Store.getMyStatus", "StatusV3Store.handleUpdate", "StatusV3Store.off", "StatusV3Store.on", "Stream.markAvailable", "Stream.markUnavailable", "Stream.on", "Stream.trigger", "UserPrefs.getMaybeMeLidUser", "UserPrefs.getMaybeMePnUser", "UserPrefs.getMaybeMeUser", "UserPrefs.getMe", "UserPrefs.getMeLidUserOrThrow", "VCard.vcardFromContactModel", "WAWebVoipInit.initWAWebVoip", "Wid.isGroup", "Wid.isStatus", "Wid.isStatusV3", "WidFactory.createWid"];
  var SINON = { current: 'me', my: 'me', own: 'me', self: 'me', mine: 'me' }, RUIDO = { get: 1, maybe: 1, or: 1, 'throw': 1, enforce: 1, user: 1, is: 1, has: 1, the: 1, a: 1 };
  function tokensDe(n) { var o = {}, c = 0; String(n).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).forEach(function (t) { if (!t) return; t = SINON[t] || t; if (RUIDO[t] || o[t]) return; o[t] = 1; c++; }); o.__n = c; return o; }
  function ehLid(v) { return !!v && (v.server === 'lid' || /@lid$/.test(String(v._serialized || v))); }
  var curados = {}, curadorAviso = '';
  function compatLid() {
    try {
      var W = WPP.whatsapp; if (!W) return;
      var F = W.functions || {}, ausentes = [], novos = [];
      for (var q = 0; q < ESPERADO.length; q++) {
        var par = ESPERADO[q], pt = par.split('.'), obj = pt[0], met = pt[1], O = W[obj];
        if (!O || (typeof O !== 'object' && typeof O !== 'function')) continue;
        var existe = false; try { existe = typeof O[met] === 'function'; } catch (e) {}
        if (existe) continue;
        if (curados[par]) { try { O[met] = curados[par]; } catch (e) {} continue; }
        var alvo = tokensDe(met), getter = /^get/.test(met), cands = [], lug = [[O, 'objeto'], [F, 'funcoes']];
        if (!getter) { ausentes.push(par); continue; }   // 0.7.32: só getter dá para CONFERIR chamando; os outros só entram na lista (igual à extensão 1.64.0)
        for (var l = 0; l < lug.length; l++) { var o = lug[l][0], ks = []; try { ks = Object.keys(o); } catch (e) {}
          for (var k = 0; k < ks.length; k++) { var nome = ks[k]; if (nome === met && lug[l][1] === 'objeto') continue; var f; try { f = o[nome]; } catch (e) { continue; } if (typeof f !== 'function') continue;
            var t = tokensDe(nome), todos = true; for (var x in alvo) { if (x !== '__n' && !t[x]) { todos = false; break; } }
            if (!todos || t.__n - alvo.__n > 1 || (t.lid && !alvo.lid) || (t.pn && !alvo.pn)) continue;   // nunca troca número por LID
            var pref = (/throw/i.test(met) && /enforce|throw/i.test(nome)) || (!/throw/i.test(met) && !/enforce|throw/i.test(nome));
            cands.push({ k: nome, f: f, o: o, t: t.__n, pref: pref, lugar: lug[l][1] }); } }
        cands.sort(function (a, b) { return (b.pref - a.pref) || (a.t - b.t) || (a.lugar === 'objeto' ? -1 : 1); });
        var feito = false;
        for (var c = 0; c < cands.length && !feito; c++) {
          var cd = cands[c];
          if (cd.f.length !== 0) continue;   // 0.7.32: função com argumento não dá para conferir (getMe<-getIsMe quebrava o envio de contato: reading 'isLid')
          var v; try { v = cd.f.call(cd.o); } catch (e) { continue; } if (v === undefined || v === null) continue; if (alvo.lid && !ehLid(v)) continue; if (alvo.pn && ehLid(v)) continue;
          var w = (function (orig, oo, lanca) { return function () { var r = orig.apply(oo, arguments); if (lanca && (r === undefined || r === null)) throw new Error('sem valor'); return r; }; })(cd.f, cd.o, /throw/i.test(met));
          try { O[met] = w; } catch (e) {}
          if (typeof O[met] === 'function') { curados[par] = w; novos.push(par + '<-' + cd.lugar + '.' + cd.k); feito = true; }
        }
        if (!feito) ausentes.push(par + (cands.length ? ' (candidatas: ' + cands.slice(0, 3).map(function (z) { return z.k; }).join(',') + ')' : ''));
      }
      var resumo = (novos.length ? 'curou ' + novos.join('; ') : '') + (ausentes.length ? ' · sem substituto: ' + ausentes.slice(0, 6).join('; ') : '');
      if (resumo && resumo !== curadorAviso) { curadorAviso = resumo; Z.evento('curador', resumo.slice(0, 400)); }
    } catch (e) { /* sem o WhatsApp ainda */ }
  }
  setInterval(compatLid, 3000);
  // 0.7.35: INVENTÁRIO do WhatsApp Web, o mesmo que a extensão faz (mapa): chaves do servidor (AB props), os LIMITES que ele informa (chaves numéricas de limite) e as funções internas, comparados com a
  // leitura anterior (guardada no app: sobrevive às recargas e às atualizações do WhatsApp). O app só guarda e mostra: o texto vai para o relatório.
  var LIM = /limit|max_|_max|capping|quota|daily|per_day|threshold|ceiling/i;
  function inventario() {
    try {
      var ab = []; try { ab = WPP.conn.getABProps() || []; } catch (e) {}
      if (!ab.length) return;   // o WhatsApp ainda não mandou as chaves
      var ch = {}; ab.forEach(function (p) { var n = p.name || String(p.configCode), v = p.configValue !== undefined ? p.configValue : p.value; ch[n] = (v !== null && typeof v === 'object') ? JSON.stringify(v) : v; });
      var fn = []; try { var F = WPP.whatsapp.functions || {}; Object.keys(F).forEach(function (k) { try { if (typeof F[k] === 'function') fn.push(k); } catch (e) {} }); } catch (e) {} fn.sort();
      var ant = {}; try { ant = JSON.parse(Z.inventarioAnterior() || '{}') || {}; } catch (e) {}
      var antCh = ant.chaves || {}, antFn = ant.funcoes || [], mudou = [];
      if (ant.versao) {
        var novas = [], sumiram = [], viraram = [];
        Object.keys(ch).forEach(function (k) { if (!(k in antCh)) novas.push(k); else if (String(antCh[k]) !== String(ch[k])) viraram.push(k + ': ' + String(antCh[k]).slice(0, 30) + ' → ' + String(ch[k]).slice(0, 30)); });
        Object.keys(antCh).forEach(function (k) { if (!(k in ch)) sumiram.push(k); });
        var setFn = {}, setAnt = {}; fn.forEach(function (k) { setFn[k] = 1; }); antFn.forEach(function (k) { setAnt[k] = 1; });
        var fnNovas = fn.filter(function (k) { return !setAnt[k]; }), fnSumiram = antFn.filter(function (k) { return !setFn[k]; });
        mudou.push('MUDOU desde a leitura anterior (' + ant.versao + ' → ' + (window.__zapVersao || '?') + '): ' + novas.length + ' chaves novas, ' + sumiram.length + ' sumiram, ' + viraram.length + ' mudaram de valor, ' + fnNovas.length + ' funções novas, ' + fnSumiram.length + ' sumiram');
        if (novas.length) mudou.push('  chaves novas: ' + novas.slice(0, 40).join(', '));
        if (sumiram.length) mudou.push('  chaves que sumiram: ' + sumiram.slice(0, 40).join(', '));
        if (viraram.length) mudou.push('  mudaram: ' + viraram.slice(0, 40).join(' | '));
        if (fnNovas.length) mudou.push('  funções novas: ' + fnNovas.slice(0, 60).join(', '));
        if (fnSumiram.length) mudou.push('  funções que sumiram: ' + fnSumiram.slice(0, 60).join(', '));
        if (novas.length + sumiram.length + viraram.length + fnNovas.length + fnSumiram.length) Z.evento('mudou no WhatsApp', (novas.length + sumiram.length + viraram.length) + ' chaves e ' + (fnNovas.length + fnSumiram.length) + ' funções mudaram (veja INVENTÁRIO no relatório)');
      }
      var lims = Object.keys(ch).filter(function (k) { return typeof ch[k] === 'number' && LIM.test(k); }).sort().map(function (k) { return k + '=' + ch[k]; });
      var texto = 'INVENTÁRIO DO WHATSAPP WEB · ' + ab.length + ' chaves do servidor · ' + fn.length + ' funções · lido às ' + new Date().toTimeString().slice(0, 5) + '\n' + (mudou.length ? mudou.join('\n') + '\n' : 'Primeira leitura: nada para comparar ainda.\n') + 'LIMITES que o WhatsApp informa (' + lims.length + ' chaves numéricas de limite): ' + lims.join(' · ');
      Z.inventario(JSON.stringify({ versao: window.__zapVersao || '?', chaves: ch, funcoes: fn }), texto.slice(0, 30000));
    } catch (e) { Z.evento('inventario', 'erro: ' + String(e).slice(0, 80)); }
  }
  setTimeout(inventario, 25000); setInterval(inventario, 30 * 60000);
  // 0.7.37: FALSO "unknown_companion". Relatório 0.7.36 (18:06): logo depois de instalar a versão nova o WhatsApp Web mandou SOZINHO `remove-companion-device[reason=unknown_companion]` (22 s depois de abrir) e apagou o login
  // (IndexedDB 42 MB → 26 KB), apesar de os dados existirem ao iniciar (42 MB). Pelo código público do WhatsApp Web: `WAWebInitFromStorage` lê `getLastMobilePlatform()` em `userPrefsIdb.get`, que devolve NULL se as
  // preferências do IndexedDB ainda não terminaram de carregar ("called before init"); com null ele chama `Socket.logout(unknown_companion)`. Aqui, antes de deixar desconectar, espera o carregamento
  // (`userPrefsIdb.init()`) e confere de novo: se a plataforma existe, era corrida de carregamento (começo a frio, banco grande): NÃO desconecta e recarrega a página. Se não existe de verdade, deixa desconectar.
  var guardaLogout = { n: 0, desde: 0 };
  function guardarLogout() {
    try {
      var S = WPP.whatsapp && WPP.whatsapp.Socket; if (!S || S.__zapGuarda || typeof S.logout !== 'function') return;
      var orig = S.logout;
      S.logout = function (motivo) {
        var args = arguments, self = this;
        try {
          if (motivo === 'unknown_companion') {
            var agora = Date.now(); if (agora - guardaLogout.desde > 600000) { guardaLogout.desde = agora; guardaLogout.n = 0; }
            if (guardaLogout.n < 3) {
              guardaLogout.n++;
              var idb = null, mp = null; try { idb = WPP.loader.loadModule('WAWebUserPrefsIndexedDBStorage').userPrefsIdb; mp = WPP.loader.loadModule('WAWebMobilePlatformPersistence'); } catch (e) {}
              var jaCarregado = !!(idb && idb.loadedUserPrefs);
              Z.evento('login', 'o WhatsApp Web ia se desconectar sozinho (unknown_companion); preferências ' + (jaCarregado ? 'já carregadas' : 'ainda NÃO carregadas') + ': conferindo');
              var espera = new Promise(function (res) { setTimeout(res, 8000); });
              var carga = (idb && idb.init) ? Promise.race([Promise.resolve(idb.init()).catch(function () {}), espera]) : espera;
              return carga.then(function () {
                var plat = null; try { plat = mp && mp.getLastMobilePlatform(); } catch (e) {}
                if (plat) { Z.evento('login', 'FALSO ALARME: os dados do login existem (plataforma ' + String(plat).slice(0, 12) + '); não desconectei, recarregando a página'); setTimeout(function () { try { location.reload(); } catch (e) {} }, 300); return undefined; }
                Z.evento('login', 'os dados do login realmente não existem: deixei desconectar');
                return orig.apply(self, args);
              });
            }
          }
        } catch (e) {}
        return orig.apply(this, args);
      };
      S.__zapGuarda = true; Z.evento('login', 'guarda contra desconexão falsa instalada');
    } catch (e) {}
  }
  var tg = setInterval(function () { guardarLogout(); try { if (WPP.whatsapp.Socket.__zapGuarda) clearInterval(tg); } catch (e) {} }, 200);
  // 0.7.25 (opção "Lote da fila", TESTE): o WhatsApp Web esvazia a fila offline pedindo lotes que crescem aos poucos (web_offline_dynamic_batch_config: progressive, multiplicador 0.25).
  // Aqui o multiplicador sobe para 1.0. Precedente: a própria wa-js sobrescreve getABPropConfigValue (web_status_posting_enabled). Se o módulo não deixar trocar, só anota.
  function ajusteFila() {
    var on = false; try { on = !!Z.loteFila(); } catch (e) {}
    if (!on) return;
    try {
      var m = WPP.loader.loadModule('WAWebABProps'), f = m && m.getABPropConfigValue;
      if (typeof f !== 'function') { Z.evento('conectividade', 'lote da fila: módulo de configuração não achado'); return; }
      if (f.__zapLote) return;
      var antes = ''; try { antes = String(f.call(m, 'web_offline_dynamic_batch_config')); } catch (e) {}
      var w = function (k) { if (k === 'web_offline_dynamic_batch_config') return '{"version":"progressive","multiplier":1.0}'; return f.apply(this, arguments); };
      w.__zapLote = true;
      var ok = false;
      try { m.getABPropConfigValue = w; ok = m.getABPropConfigValue === w; } catch (e) {}
      if (!ok) { try { Object.defineProperty(m, 'getABPropConfigValue', { value: w, configurable: true, writable: true }); ok = m.getABPropConfigValue === w; } catch (e) {} }
      Z.evento('conectividade', 'lote da fila: ' + (ok ? 'ajuste aplicado (multiplicador 1.0; antes: ' + antes.slice(0, 80) + ')' : 'não consegui aplicar (antes: ' + antes.slice(0, 80) + ')'));
    } catch (e) { Z.evento('conectividade', 'lote da fila: erro ' + String(e).slice(0, 80)); }
  }
  function ligar() {
    ligou = true;
    ajusteFila();
    compatLid();
    // Ausente: o app não te deixa "online" e o celular continua recebendo as notificações.
    try { WPP.conn.setKeepAlive(true); } catch (e) {}
    // 0.7.24: teste de atraso (opção em Diagnóstico): sem esta chamada o WhatsApp Web aparece disponível. Sem a opção (ou sem a ponte), como sempre foi.
    var disponivel = false; try { disponivel = !!Z.presencaDisponivel(); } catch (e) {}
    if (!disponivel) { try { WPP.conn.markUnavailable(); } catch (e) {} }
    // Sonda da conexão com o servidor: o sinal só diz que a página está viva; isto diz se ela está ouvindo.
    try { WPP.on('conn.stream_mode_changed', function (m) { Z.rede('modo: ' + String(m)); }); } catch (e) {}
    try { WPP.on('conn.stream_info_changed', function (i) { Z.rede('estado: ' + String(i)); }); } catch (e) {}
    setTimeout(recuperar, 8000);   // espera o WhatsApp Web terminar de sincronizar
    WPP.on('chat.new_message', function (msg) {
      try { nova(msg); } catch (e) { Z.erro('new_message', String(e && e.message || e)); }
    });
  }
  // Ids e envios em andamento do próprio robô: para não achar que foi você ("você assumiu").
  var doRobo = {}, esperando = {};
  // Listas de códigos de mensagem: ao passar de 5000, recomeça (senão só cresceriam até a página recarregar).
  var tamanho = {};
  function marcar(lista, k) { if (!k) return; var n = lista === doRobo ? 'r' : 'v'; if ((tamanho[n] = (tamanho[n] || 0) + 1) > 5000) { for (var x in lista) delete lista[x]; tamanho[n] = 1; } lista[k] = 1; }
  function vou(chat) { var p = esperando[chat]; esperando[chat] = { n: (p && Date.now() - p.t < 30000 ? p.n : 0) + 1, t: Date.now() }; }
  function id(x) { return x && (x._serialized || String(x)); }
  // Só o código da mensagem: igual se o chat vier como número (@c.us) ou como @lid ("true_5511…@c.us_3EB0…" → "3EB0…").
  function chave(x) { return x && (x.id || String(x._serialized || x).split('_').pop()); }
  // Mensagem de pessoa (texto, mídia, contato…). Os avisos do sistema (e2e_notification, notification_template, ciphertext) não contam:
  // em 10/11 só eles chegavam por 25 min e enganavam a conferência do "surdo".
  var PESSOA = /^(chat|image|video|ptt|audio|document|sticker|location|vcard|multi_vcard)$/;
  var ultimoEvento = Date.now();   // último aviso de mensagem de pessoa (qualquer conversa: grupo, minha)
  // Sonda: avisos que chegaram mas foram descartados, e por quê (o "surdo" pode ser mensagem chegando atrasada ou como antiga).
  var descarte = { naoNova: 0, antiga: 0, atrasoMax: 0, sistema: 0, atrasadaEntregue: 0 };
  // Alguém deste WhatsApp (equipe, robô) mandou mensagem nessa conversa depois do horário t? (memória da conversa)
  function respondidaDepois(chat, t) {
    try {
      var c = WPP.chat.get(chat), mem = c && c.msgs && c.msgs.getModelsArray ? c.msgs.getModelsArray() : [];
      return mem.some(function (m) { return m && m.id && m.id.fromMe && m.t > t && PESSOA.test(String(m.type)); });
    } catch (e) { return true; }   // na dúvida, não responde
  }
  // Sonda do "surdo": a conexão com o servidor e se o WhatsApp Web tem conversas mais novas que o último aviso que chegou até nós.
  window.__zapSonda = function () {
    var r = { ultimoAviso: new Date(ultimoEvento).toTimeString().slice(0, 8), descartadas: descarte };
    try { r.online = WPP.conn.isOnline(); } catch (e) {}
    try { var s = WPP.conn.getStreamData(); r.conexao = s && (s.mode + '/' + s.info); } catch (e) {}
    try {
      var mx = 0, depois = 0;
      WPP.whatsapp.ChatStore.getModelsArray().forEach(function (c) { if (c.t > mx) mx = c.t; if (c.t * 1000 > ultimoEvento + 5000) depois++; });
      r.conversaMaisNova = mx ? new Date(mx * 1000).toTimeString().slice(0, 8) : '';
      r.conversasComMensagemSemAviso = depois;
    } catch (e) { r.erro = String(e && e.message || e); }
    return JSON.stringify(r);
  };
  // Aviso parado: o WhatsApp Web recebeu mensagens (a conversa andou) mas o aviso de mensagem nova não veio. Confere a cada minuto.
  // De 10 em 10 min, se houve mensagem de pessoa descartada, vai para o Diagnóstico (e zera).
  setInterval(function () {
    if (descarte.naoNova + descarte.antiga + descarte.atrasadaEntregue === 0) return;
    Z.evento('sonda', 'em 10 min: ' + descarte.naoNova + ' não-novas (sincronização) descartadas, ' + descarte.antiga +
      ' atrasadas (+5 min; maior atraso ' + descarte.atrasoMax + ' s) descartadas, ' + descarte.atrasadaEntregue +
      ' atrasadas entregues ao robô (Mensagens Perdidas); avisos do sistema: ' + descarte.sistema);
    descarte = { naoNova: 0, antiga: 0, atrasoMax: 0, sistema: 0, atrasadaEntregue: 0 };
  }, 600000);
  setInterval(function () {
    if (!ligou) return;
    try {
      var n = 0;
      WPP.whatsapp.ChatStore.getModelsArray().forEach(function (c) { if (c.t * 1000 > ultimoEvento + 90000) n++; });
      if (n >= 2) Z.parado(window.__zapSonda());
    } catch (e) {}
  }, 60000);
  function nova(msg) {
    if (!msg || !msg.id) return;
    var pessoa = PESSOA.test(String(msg.type));
    if (pessoa) ultimoEvento = Date.now(); else descarte.sistema++;
    // Ao conectar o WhatsApp sincroniza mensagens antigas: só valem as novas de verdade (até 5 min).
    if (!msg.isNewMsg) { if (pessoa) descarte.naoNova++; return; }
    var chat = id(msg.id.remote || msg.from);
    if (!chat || /status@broadcast|@newsletter|@broadcast/.test(chat)) return;
    var grupo = /@g\.us$/.test(chat);
    if (msg.t && msg.t * 1000 < Date.now() - 300000) {
      if (!pessoa) return;
      descarte.antiga++; descarte.atrasoMax = Math.max(descarte.atrasoMax, Math.round(Date.now() / 1000 - msg.t));
      try { Z.atrasada(); } catch (e) {}   // 0.7.22: o Web está entregando, só atrasado: o app não recarrega por isso
      // Chegou atrasada (o WhatsApp não conseguiu abrir na hora: "aguardando mensagem"). Com "Responder Mensagens Perdidas" ligado,
      // dentro do tempo escolhido e sem ninguém deste WhatsApp ter respondido depois dela, vai para o robô.
      // 0.7.17: aqui vale só o tempo da opção. O corte "até onde o app já ouviu" é a hora em que OUVIU a última mensagem, não a hora dela: com a fila
      // do WhatsApp Web atrasada, uma mensagem das 18:53 que só saiu às 19:02 era descartada como "já vista" sem nunca ter chegado ao robô (15/11).
      var desde = 0; try { desde = Z.perdidasDesde(); } catch (e) {}
      if (!grupo && !msg.id.fromMe && desde > 0 && msg.t * 1000 >= desde && !vistas[chave(msg.id)] && !respondidaDepois(chat, msg.t)) {
        descarte.antiga--; descarte.atrasadaEntregue++; paraApp(msg, chat, false, true);
      }
      return;
    }
    if (msg.id.fromMe) {
      var p = esperando[chat];
      if (doRobo[chave(msg.id)]) return;
      if (p && p.n > 0 && Date.now() - p.t < 30000) { p.n--; return; }   // a mensagem do robô chegou antes da confirmação do envio
      // Pode ser do robô com o chat em outro formato (@lid): espera a confirmação do envio antes de achar que foi você.
      // tipo e código da mensagem vão para a sonda: mostram se foi você, outro aparelho, mensagem automática ou aviso do sistema.
      // 0.6.13: com o WhatsApp lento a confirmação passa de 15 s; enquanto houver envio do robô sem terminar, espera (até 2 min).
      var vezes = 0;
      (function conferir() {
        setTimeout(function () {
          if (doRobo[chave(msg.id)]) return;
          if (enviando > 0 && ++vezes < 22) return conferir();
          Z.minha(chat, nomeDe(chat, msg, grupo), grupo, String(msg.type || '') + (msg.subtype ? '/' + msg.subtype : ''), String(chave(msg.id) || ''));
        }, vezes ? 5000 : 15000);
      })();
      return;
    }
    paraApp(msg, chat, grupo, false);
  }
  var vistas = {};   // mensagens já entregues ao app (para "Responder Mensagens Perdidas" não mandar de novo)
  function paraApp(msg, chat, grupo, recuperada) {
    marcar(vistas, chave(msg.id));
    var dados = {
      chat: chat, nome: nomeDe(chat, msg, grupo), fone: grupo ? '' : foneDe(chat), grupo: grupo, tipo: String(msg.type || ''), recuperada: recuperada, t: msg.t || 0,
      texto: String(msg.type === 'chat' ? (msg.body || '') : (msg.caption || ''))
    };
    if (grupo) try { var cg = WPP.chat.get(chat); dados.tituloGrupo = String((cg && (cg.formattedTitle || cg.name)) || ''); } catch (e) {}   // o app reconhece a notificação deste grupo pelo nome
    // "Ler Texto em Imagens" e "Entender Áudios e Imagens" (só se ligados no app): baixa o áudio ou a imagem e manda junto. Grupo e visualização única nunca.
    var quer = false;
    try { quer = !grupo && /^(ptt|audio|image)$/.test(dados.tipo) && !(msg.isViewOnce || msg.viewOnce) && Z.querMidia(dados.tipo); } catch (e) {}
    if (!quer) { Z.mensagem(JSON.stringify(dados)); return; }
    var semArquivo = function (e) { Z.evento('arquivo', 'não consegui baixar o áudio/imagem: ' + String(e && e.message || e).slice(0, 80)); Z.mensagem(JSON.stringify(dados)); };
    try {
      WPP.chat.downloadMedia(id(msg.id)).then(function (blob) {
        if (!blob || !blob.size || blob.size > 8e6) return semArquivo('vazio ou maior que 8 MB');
        var fr = new FileReader();
        fr.onload = function () { dados.midia = String(fr.result).split(',')[1] || ''; dados.mime = String(msg.mimetype || blob.type || ''); Z.mensagem(JSON.stringify(dados)); };
        fr.onerror = function () { semArquivo('leitura'); };
        fr.readAsDataURL(blob);
      }, semArquivo);
    } catch (e) { semArquivo(e); }
  }
  // "Responder Mensagens Perdidas": quando o WhatsApp Web volta (recarregou, caiu, ficou surdo), as mensagens que chegaram nesse tempo
  // vêm como antigas e o evento não avisa. Procura nas conversas com movimento nos últimos N minutos (N = a opção; 0 = desligado)
  // e entrega ao app só as que ficaram sem resposta: as que vêm depois da última mensagem deste WhatsApp.
  function recuperar() {
    var ms = 0; try { ms = Z.recuperarDesde(); } catch (e) {}
    if (!(ms > 0)) return;
    var desde = ms / 1000, min = Math.round((Date.now() - ms) / 60000), n = 0, conversas = 0;
    WPP.chat.list({ onlyUsers: true }).then(function (chats) {
      var fila = chats.filter(function (c) { return c && c.t >= desde; }).map(function (c) { return id(c.id); });
      function proxima() {
        var chat = fila.shift();
        if (!chat) { Z.evento('mensagens perdidas', n + ' mensagem(ns) de ' + conversas + ' conversa(s) entregues ao robô (últimos ' + min + ' min)'); return; }
        // getMessages parte da última RECEBIDA: a resposta enviada depois dela não vem. Por isso confere antes a última da memória.
        try {
          var c = WPP.chat.get(chat), mem = c && c.msgs && c.msgs.getModelsArray ? c.msgs.getModelsArray() : [];
          for (var k = mem.length - 1; k >= 0; k--) if (mem[k] && mem[k].id && PESSOA.test(String(mem[k].type))) { if (mem[k].id.fromMe) { proxima(); return; } break; }
        } catch (e) {}
        WPP.chat.getMessages(chat, { count: 20 }).then(function (msgs) {
          var pessoa = msgs.filter(function (m) { return m && m.id && PESSOA.test(String(m.type)); });
          var depois = [];
          for (var i = pessoa.length - 1; i >= 0 && !pessoa[i].id.fromMe; i--) depois.unshift(pessoa[i]);   // depois da última deste WhatsApp
          depois = depois.filter(function (m) { return m.t >= desde && !vistas[chave(m.id)]; });
          if (depois.length) conversas++;
          depois.forEach(function (m) { n++; paraApp(m, chat, false, true); });
        }, function () {}).then(proxima, proxima);
      }
      proxima();
    }, function (e) { Z.erro('recuperar', String(e && e.message || e)); });
  }
  // Conversa com código @lid (sem número): o telefone que o WhatsApp conhece, para "Contatos Ignorados" achar pelo número.
  function foneDe(chat) {
    if (!/@lid$/.test(chat)) return '';
    try {
      var F = WPP.whatsapp.functions, w = WPP.whatsapp.WidFactory.createWid(chat);
      var pn = (F.getPhoneNumber && F.getPhoneNumber(w)) || (F.getPnForLid && F.getPnForLid(w));
      if (!pn) { var c = WPP.chat.get(chat); pn = c && c.contact && c.contact.phoneNumber; }
      return pn ? String(pn._serialized || pn.user || pn).split('@')[0].replace(/\D/g, '') : '';
    } catch (e) { return ''; }
  }
  function nomeDe(chat, msg, grupo) {
    try {
      var c = WPP.chat.get(chat);
      if (grupo) return String(msg.notifyName || (c && c.formattedTitle) || 'grupo');
      var ct = c && c.contact;
      return String((ct && (ct.name || ct.pushname || ct.formattedName)) || msg.notifyName || ('+' + chat.split('@')[0]));
    } catch (e) { return String(msg.notifyName || chat.split('@')[0]); }
  }
  var enviando = 0;   // envios do robô ainda sem confirmação
  function envio(chat, p) {
    vou(chat); enviando++;
    p.then(function (r) { enviando--; if (r && r.id) marcar(doRobo, chave(r.id)); Z.enviado(chat, true, ''); },
      function (e) { enviando--; delete esperando[chat]; Z.enviado(chat, false, String(e && (e.message || e.code) || e)); });
  }
  // 0.7.26: "digitando…" por alguns segundos antes da resposta (opção Ritmo da Resposta)
  window.__zapDigitando = function (chat, ms) { try { WPP.chat.markIsComposing(chat, ms || 3000); } catch (e) {} };
  window.__zapEnviar = function (chat, texto) { compatLid(); envio(chat, WPP.chat.sendTextMessage(chat, texto)); };
  window.__zapEnviarContato = function (chat, numero, nome) { compatLid(); envio(chat, WPP.chat.sendVCardContactMessage(chat, { id: numero + '@c.us', name: nome })); };
  window.__zapEnviarLocal = function (chat, lat, lng, nome) { compatLid(); envio(chat, WPP.chat.sendLocationMessage(chat, { lat: lat, lng: lng, name: nome || undefined })); };
  // Anexo: o arquivo vem do app pela ponte; a mensagem de texto vai como legenda. tipo '' = foto/vídeo (pelo tipo do arquivo); voz = áudio como mensagem de voz.
  window.__zapEnviarArquivo = function (chat, arquivo, mime, nome, tipo, legenda, voz) { compatLid();
    var b64 = Z.arquivo(arquivo);
    if (!b64) { Z.enviado(chat, false, 'anexo não encontrado no app: ' + nome); return; }
    var t = tipo || (/^video\//.test(mime) ? 'video' : 'image');
    var op = { type: t, filename: nome, mimetype: mime };
    if (legenda) op.caption = legenda;
    if (t === 'audio') op.isPtt = !!voz;
    envio(chat, WPP.chat.sendFileMessage(chat, 'data:' + mime.split(';')[0].trim() + ';base64,' + b64, op));   // no endereço só o tipo; "codecs" vai em mimetype
  };
  sinal();
  setInterval(sinal, 30000);
  var t = setInterval(function () { if (pronto()) { clearInterval(t); sinal(); } }, 2000);
  setInterval(function () { if (pronto() && !ligou) sinal(); }, 5000); // tela de login: confere a cada 5 s (QR e login feito)
})();
//# sourceURL=zap/ponte.js
