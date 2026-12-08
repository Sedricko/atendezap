/* Sonda do servidor (0.7.11; a mesma da extensão AtendeZap, bloco "SONDA DO SERVIDOR" de page/bridge.js).
   O tráfego com o servidor é cifrado na rede, mas DENTRO da página o WhatsApp monta e lê os pedidos já abertos (nós com tag, atributos e filhos).
   Embrulha as funções de comunicação do próprio WhatsApp e anota cada pedido (→) e cada chegada (←) com a resposta e o tempo. O embrulho só observa:
   chama a original com os mesmos argumentos e devolve o que ela devolveu; erro da anotação é engolido.
   O que identifica pessoa não sai em claro: telefone, id de conversa e códigos longos viram apelido fixo (#a1b2); nome vira texto(n);
   conteúdo binário vira bytes(n); credenciais e valores longos viram segredo(n). De 30 em 30 s o resumo vai para o app (entra no Relatório). */
(function () {
  if (window.__zapSondaSrv) return; window.__zapSondaSrv = true;
  var Z = window.ZapAndroid, cedo = window.__zapCedo || null;
  if (!Z) return;
  var ligada = true; try { ligada = Z.sondaLigada(); } catch (e) {}
  if (!ligada) return;
  const srv = { ganchos: [], falhas: [], contagem: {}, ultimos: [], chegadas: [], erros: [], errosConta: {}, estranhas: {}, porOrigem: {} };   // ultimos = pedidos (→); chegadas = o que veio (←)
  const MODS_COM = ['WAComms', 'WADeprecatedSendIq', 'WAWebDeprecatedSendIqMainThread', 'WAWebCommsHandleLoggedInStanza', 'WAWebCommsHandleStanzaUtils', 'WAWebCommsHandleMessagingStanza', 'WAWebCommsProcessAck', 'WAParseIqResponse'];
  const ATR_VALOR = new Set(['xmlns', 'type', 'category', 'code', 'class', 'text', 'edit', 'mediatype', 'reason', 'error', 'action', 'context']);
  const limpo = (v) => String(v).replace(/\d{6,}/g, '#').slice(0, 30);
  const hora = () => new Date().toLocaleTimeString('pt-BR');
  // A forma de um valor qualquer, sem o conteúdo: texto(12), lista(3), {chaves}, sim/não…
  const forma = (v, d = 0) => {
    if (v == null) return 'nada';
    if (typeof v === 'boolean') return v ? 'sim' : 'não';
    if (typeof v === 'number') return 'número';
    if (typeof v === 'string') return `texto(${v.length})`;
    if (typeof v === 'function') return 'função';
    if (v instanceof Uint8Array || v instanceof ArrayBuffer) return `bytes(${v.byteLength})`;
    if (Array.isArray(v)) return `lista(${v.length})` + (v.length && d < 1 ? ' de ' + forma(v[0], d + 1) : '');
    try { const ks = Object.keys(v); return '{' + ks.slice(0, 8).map((k) => (d < 1 && typeof v[k] === 'boolean' ? `${limpo(k)}=${v[k] ? 'sim' : 'não'}` : limpo(k))).join(', ') + (ks.length > 8 ? ', …' : '') + '}'; } catch (e) { return 'objeto'; }
  };
  // A forma CURTA de um nó (para a contagem por tipo): tag[xmlns=…, type=…; outros: nomes] > filhos
  const nohCurto = (n, d = 0) => {
    if (!n || typeof n !== 'object' || typeof n.tag !== 'string') return null;
    const at = n.attrs && typeof n.attrs === 'object' ? Object.keys(n.attrs) : [];
    const claro = (k) => ATR_VALOR.has(k) && (k !== 'text' || n.tag === 'error');   // 0.7.14: "text" só sai em claro no nó de erro (é a fala do servidor); em text_status é o recado do contato
    const com = at.filter(claro).map((k) => `${k}=${limpo(n.attrs[k])}`), sem = at.filter((k) => !claro(k)).map(limpo);
    let s = limpo(n.tag) + (at.length ? '[' + com.concat(sem.length ? ['outros: ' + sem.slice(0, 6).join(' ')] : []).join(', ') + ']' : '');
    if (Array.isArray(n.content) && d < 2) {
      const cont = new Map(); for (const c of n.content.slice(0, 40)) { const f = nohCurto(c, d + 1) || forma(c, 1); cont.set(f, (cont.get(f) || 0) + 1); }
      s += ' > ' + [...cont].slice(0, 5).map(([f, q]) => (q > 1 ? `${q}× ` : '') + f).join(' + ');
    } else if (n.content != null && !Array.isArray(n.content)) s += ' > ' + forma(n.content, 1);
    return s;
  };
  const ATR_NOME = new Set(['notify', 'subject', 'name', 'verified_name', 'pushname', 'vname', 'display_name', 'short', 'description', 'body', 'title', 'text_status']);
  const ATR_SEGREDO = new Set(['auth', 'ip_token', 'token', 'hash', 'key', 'signature', 'password', 'pin', 'secret', 'cookie']);
  const apelidoDe = (s) => { let x = 0; for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0; return '#' + ((x >>> 0) % 65536).toString(16).padStart(4, '0'); };
  const valor = (k, v, tag) => {
    if (v != null && typeof v === 'object') v = v._serialized || (typeof v.toString === 'function' && v.toString !== Object.prototype.toString ? v.toString() : forma(v));
    const s = String(v);
    if (ATR_NOME.has(k) || (k === 'text' && tag !== 'error')) return `texto(${s.length})`;
    if (ATR_SEGREDO.has(k) || (s.length > 40 && !/\s/.test(s))) return `segredo(${s.length})`;
    if (k === 't' && /^\d{10}$/.test(s)) return new Date(+s * 1000).toLocaleTimeString('pt-BR');
    return s.replace(/[A-Za-z0-9]*\d{5,}[A-Za-z0-9]*/g, (m) => apelidoDe(m)).slice(0, 90);
  };
  // O nó COMPLETO: todos os níveis, todos os atributos com valor (já mascarado).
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
  const RX_ERRO = /type=error|\berror\[|[\[ ,]error=|stream:error|\bfailure\b|code=[45]\d\d|^erro:|overlimit|forbidden|not-authorized|not-acceptable|not-allowed|item-not-found|locked|blocklist|\bban|capp|restrict|timelock|bad-request|service-unavailable|resource-limit|conflict|gone\b/i;
  // O que o servidor disse de errado (erro, recusa, limite, bloqueio): guarda o pedido e a resposta inteira; conta por origem + código/texto.
  const srvErro = (item, texto) => {
    try {
      if (!RX_ERRO.test(texto)) return;
      const cod = (texto.match(/code=(\d{3})/) || [])[1] || '', txt = (texto.match(/text=([^,\]]+)/) || [])[1] || (texto.match(/^erro: (.{0,40})/) || [])[1] || '', ns = (item.pede.match(/xmlns=([^,\]]+)/) || [])[1] || item.pede.split(/[\[ ]/)[0];
      const k = `${item.origem || 'servidor'} · ${ns} · ${[cod, txt].filter(Boolean).join(' ') || 'erro'}`.slice(0, 160);
      if (k in srv.errosConta || Object.keys(srv.errosConta).length < 1000) srv.errosConta[k] = (srv.errosConta[k] || 0) + 1;
      if (srv.errosConta[k] > 10) return;   // o mesmo erro repetido: só conta
      srv.erros.unshift({ t: item.t, d: item.d, via: item.via, origem: item.origem || '', ms: item.ms, pede: item.pede.slice(0, 600), disse: texto.slice(0, 1200) }); if (srv.erros.length > 1000) srv.erros.length = 1000;
    } catch (e) { /* só anotação */ }
  };
  // Resposta que não é "deu certo" (iq result, ack, success) nem um erro conhecido: fica à parte, para aprender os termos novos.
  const srvEstranha = (v, item) => { try {
    const c = nohCurto(v); if (!c || RX_ERRO.test(item.volta) || /^(iq\[[^\]]*type=result|ack\b|success\b|receipt\b)/.test(c)) return;
    const k = `${(item.pede.split(/[\[ ]/)[0])} → ${c}`.slice(0, 200); if (k in srv.estranhas || Object.keys(srv.estranhas).length < 1000) srv.estranhas[k] = (srv.estranhas[k] || 0) + 1; } catch (e) { /* só anotação */ } };
  // De ONDE saiu o pedido: a pilha de chamadas diz se foi a ponte do app, a biblioteca wa-js sozinha ou o próprio WhatsApp (os arquivos do app levam nome: //# sourceURL).
  const origem = () => { try { const p = String(new Error().stack || ''); return /zap\/ponte\.js/.test(p) ? 'ponte' : /zap\/wa-js\.js/.test(p) ? 'wa-js' : 'WhatsApp'; } catch (e) { return '?'; } };
  // 0.7.22: linha do tempo da ENTREGA, por minuto: quantas mensagens/status/recibos chegaram, quantos marcados "offline" (o servidor esvaziando a fila do aparelho)
  // e o atraso máximo da mensagem (hora da chegada − hora dela). Vai para o app a cada 30 s e lá sobrevive às recargas da página.
  const tl = {}, tlEv = [];
  const dia = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const linhaTempo = (sig) => {
    const m = /^(message|status|receipt|ib)\[/.exec(sig); if (!m) return;
    const tag = m[1], at = sig.slice(0, sig.indexOf(']') + 1), hh = hora(), k = dia() + ' ' + hh.slice(0, 5);
    if (tag === 'ib') { if (/offline|peer_device_presence/.test(sig) && tlEv.length < 200) tlEv.push(hh + ' ' + sig.slice(0, 220)); return; }
    const b = tl[k] || (tl[k] = { m: 0, mo: 0, s: 0, so: 0, r: 0, ro: 0, d: 0 }), off = /\boffline\b/.test(at), f = tag === 'message' ? 'm' : tag === 'status' ? 's' : 'r';
    b[f]++; if (off) b[f + 'o']++;
    const t = /\bt=(\d\d):(\d\d):(\d\d)/.exec(at);
    if (t && f !== 'r') { const a = hh.split(':'); let d = (+a[0] * 3600 + +a[1] * 60 + +a[2]) - (+t[1] * 3600 + +t[2] * 60 + +t[3]); if (d < -43200) d += 86400; if (d > b.d) b.d = d; }
  };
  var ultimoLogin = '', ultimoLoginT = 0;
  const srvAnota = (dir, via, sig, curto) => {
    if (dir === '←') { try { linhaTempo(sig); } catch (e) { /* só anotação */ } }
    // 0.7.34: o que o SERVIDOR diz sobre a sessão (queda de login: stream:error conflict replaced = a sessão foi aberta em outro lugar; device_removed = aparelho removido no celular; failure = recusa; remoção de aparelho)
    // vai também para os EVENTOS do app, que sobrevivem às recargas (a sonda da página só guarda a última abertura). Só tags e códigos (ids já viram apelidos).
    if (dir === '←' && /stream:error|^failure|conflict|device_removed|\bremove\b|logout|type=devices/i.test(sig)) { const e = sig.slice(0, 220); if (e !== ultimoLogin || Date.now() - ultimoLoginT > 60000) { ultimoLogin = e; ultimoLoginT = Date.now(); try { Z.evento('login-servidor', e); } catch (x) { /* só anotação */ } } }
    const k = `${dir} ${via}: ${curto || sig}`.slice(0, 260);
    if (k in srv.contagem || Object.keys(srv.contagem).length < 1000) srv.contagem[k] = (srv.contagem[k] || 0) + 1;
    const item = { t: hora(), d: dir, via, pede: sig.slice(0, 2500) };
    if (dir === '→') { item.origem = origem(); srv.porOrigem[item.origem] = (srv.porOrigem[item.origem] || 0) + 1; }
    // A mesma coisa vista em duas camadas do WhatsApp no mesmo instante vira uma linha só; das chegadas, só as 10 primeiras de cada formato viram linha.
    const fila = dir === '→' ? srv.ultimos : srv.chegadas, ant = fila[0];
    if (ant && ant.pede === item.pede && Date.now() - (ant.ts || 0) < 80) { ant.via += ' + ' + via; return ant; }
    if (dir === '←') srvErro(item, item.pede);   // o que CHEGA já é a fala do servidor
    if (dir === '←' && srv.contagem[k] > 10) return item;
    item.ts = Date.now(); fila.unshift(item); if (fila.length > 1000) fila.length = 1000;
    return item;
  };
  const srvEmbrulha = (obj, k, rotulo, dir) => {
    let orig; try { orig = obj[k]; } catch (e) { return; }
    if (typeof orig !== 'function' || orig.__zapOrig || /^class\s/.test(Function.prototype.toString.call(orig))) return;
    const w = function (...a) {
      if (new.target) return Reflect.construct(orig, a, new.target);
      let item = null, t0 = 0;
      try { const semNo = '(' + a.map((x) => forma(x)).join(', ') + ')'; item = srvAnota(dir, rotulo, a.map((x) => noh(x)).find(Boolean) || semNo, a.map((x) => nohCurto(x)).find(Boolean) || semNo); t0 = performance.now(); } catch (e) { item = null; }
      const r = orig.apply(this, a);
      try {
        if (item && r && typeof r.then === 'function') r.then((v) => { try { item.ms = Math.round(performance.now() - t0); item.volta = (noh(v) || forma(v)).slice(0, 2500); if (dir === '→') { srvErro(item, item.volta); srvEstranha(v, item); } } catch (e) { /* só anotação */ } },
          (e) => { try { item.ms = Math.round(performance.now() - t0); item.volta = 'erro: ' + limpo(e && e.message || e); srvErro(item, item.volta); } catch (x) { /* só anotação */ } });
        else if (item && r !== undefined) { item.volta = (noh(r) || forma(r)).slice(0, 2500); if (dir === '→') srvErro(item, item.volta); }
      } catch (e) { /* só anotação */ }
      return r;
    };
    try {
      for (const p of Object.keys(orig)) w[p] = orig[p]; w.prototype = orig.prototype; w.__zapOrig = orig;
      obj[k] = w;
      if (obj[k] === w) srv.ganchos.push(rotulo); else srv.falhas.push(rotulo + ' (não aceita troca)');
    } catch (e) { srv.falhas.push(rotulo + ': ' + limpo(e && e.message || e)); }
  };
  const RX_COM = /send|cast|iq|stanza|handle|ack|query|ping/i;
  // Chamada várias vezes desde a abertura; cada vez embrulha o que ainda falta. Antes de o WhatsApp ficar pronto só toca em módulo que ELE já
  // carregou: carregar antes da hora mudaria a ordem de abertura dele.
  const instala = (antesDePronto) => {
    let mm = null; try { mm = WPP.loader.__debug().modulesMap || null; } catch (e) { mm = null; }
    srv.falhas = [];
    for (const id of MODS_COM) {
      if (antesDePronto && !(mm && mm[id] && mm[id].factoryFinished)) { srv.falhas.push(id + ' (ainda não carregado pelo WhatsApp)'); continue; }
      let m = null; try { m = WPP.loader.loadModule(id); } catch (e) { m = null; }
      if (!m || typeof m !== 'object') { srv.falhas.push(id + ' (módulo não existe nesta versão)'); continue; }
      const entrada = /Handle|ProcessAck|Parse/.test(id) ? '←' : '→';
      for (const k of Object.keys(m)) if (RX_COM.test(k)) srvEmbrulha(m, k, `${id.replace(/^WA(Web)?/, '')}.${k}`, entrada);
      if (typeof m.comms === 'function') {   // o objeto de comunicação (um só): os métodos ficam nele ou no protótipo
        let c = null; try { c = m.comms(); } catch (e) { c = null; }
        if (c && typeof c === 'object') { const nomes = new Set([...Object.keys(c), ...Object.getOwnPropertyNames(Object.getPrototypeOf(c) || {})]); for (const k of nomes) if (k !== 'constructor' && RX_COM.test(k)) srvEmbrulha(c, k, `comms.${k}`, '→'); }
        else srv.falhas.push('comms() ainda não disponível');
      }
    }
    srv.ganchos = [...new Set(srv.ganchos)];
  };
  const pronto = () => !!(window.WPP && (WPP.isFullReady || WPP.isReady));
  // Entra o mais cedo possível: tenta a cada 300 ms (até 3 min) e uma última vez com o WhatsApp pronto.
  { let n = 0; const t = setInterval(() => { try { if (pronto()) { clearInterval(t); instala(false); } else if (++n > 600) clearInterval(t); else if (window.WPP && WPP.loader && WPP.loader.loadModule) instala(true); } catch (e) { /* tenta de novo */ } }, 300); }

  // O resumo em texto que vai para o Relatório do app. Cada lista com teto, para caber: o mais importante (erros) primeiro.
  const linha = (i, max) => `${i.t} ${i.d || ''} ${i.via || ''}${i.origem ? ' (' + i.origem + ')' : ''}: ${String(i.pede || '').slice(0, max)}${i.volta != null ? ' ⇒ ' + String(i.volta).slice(0, max) : ''}${i.ms != null ? ' · ' + i.ms + ' ms' : ''}`;
  const conta = (o, n) => Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, q]) => `${q}× ${k}`);
  const bloco = (titulo, linhas) => (linhas.length ? [titulo].concat(linhas, ['']) : []);
  // 0.7.26: "chat restrito" (o app do WhatsApp Business 2.26 tem o recurso: a conversa só funciona no aparelho principal e os vinculados ficam restritos).
  // Conta, por NOME de campo do modelo da conversa (acp/restrict/advanced/privacy), quantas conversas têm o campo ligado. Nada de nomes nem ids.
  let rst = { t: 0, v: '' };
  const restritos = () => {
    if (Date.now() - rst.t < 300000) return rst.v;
    rst.t = Date.now();
    try {
      let l = []; try { l = WPP.whatsapp.ChatStore.getModelsArray(); } catch (e) { l = []; }
      if (!Array.isArray(l)) l = [];
      const c = {}, ex = new Set(); let n = 0;
      for (const ch of l.slice(0, 2000)) {
        n++; const nomes = new Set([...Object.keys(ch), ...Object.keys(ch.attributes || {}), ...Object.getOwnPropertyNames(Object.getPrototypeOf(ch) || {})]);
        for (const k of nomes) { if (!/acp|restrict|advancedchat|advanced_chat/i.test(k)) continue; ex.add(k); let v; try { v = ch[k]; } catch (e) { v = null; } if (v && typeof v !== 'function') c[k] = (c[k] || 0) + 1; }
      }
      rst.v = `CHATS RESTRITOS: ${n} conversas lidas · campos que existem: ${[...ex].slice(0, 12).join(', ') || 'nenhum'} · ligados: ${Object.entries(c).map(([k, q]) => k + '=' + q).join(', ') || 'nenhum'}`;
    } catch (e) { rst.v = 'CHATS RESTRITOS: não consegui ler (' + String(e).slice(0, 60) + ')'; }
    return rst.v;
  };
  const resumo = () => {
    const c = cedo || { marcos: [], http: [], socket: [], workers: [], erros: [], ganchos: [], pausa: { max: 0, agora: 0, lentas: 0 } };
    const p = c.pausa, pausaAgora = p.agora; p.agora = 0;
    const httpErro = c.http.filter((h) => h.erro);
    return [`SONDA DO SERVIDOR · página aberta às ${cedo ? new Date(cedo.desde).toLocaleTimeString('pt-BR') : '?'}${cedo ? '' : ' (sem a captura desde a abertura)'} · resumo das ${hora()} · ganchos: ${srv.ganchos.length + c.ganchos.length}` +
      (srv.falhas.length ? ` · falhas: ${srv.falhas.slice(0, 8).join('; ')}` : ''),
      restritos(),
      `Página ${document.hidden ? 'OCULTA para o navegador' : 'visível'} · temporizador de 1 s: maior pausa ${p.max} ms desde a abertura, ${pausaAgora} ms no último meio minuto, ${p.lentas} pausa(s) acima de 3 s`,
      `Pedidos por origem: ${conta(srv.porOrigem, 5).join(', ') || 'nenhum'} · pedidos de internet: ${c.http.length} (${httpErro.length} com erro) · erros da página: ${c.erros.length}`, '']
      .concat(bloco('CONEXÕES COM O SERVIDOR (mais nova por último):', c.socket.slice(-12).map((s) => `${s.t} ${s.para} · abriu ${s.abriu || 'não'} · fechou ${s.fechou || 'não'}${s.codigo != null ? ' (código ' + s.codigo + (s.limpa ? '' : ', de repente') + ')' : ''}${s.erro ? ' · erro ' + s.erro : ''} · enviou ${s.enviou} (${s.enviouBytes} bytes) · recebeu ${s.recebeu} (${s.recebeuBytes} bytes) · última chegada ${s.ultimaChegada || 'nenhuma'}`)),
        bloco('MARCOS DA PÁGINA (mais novo por último):', c.marcos.slice(-60).map((m) => `${m.t} (+${m.ms} ms) ${m.o}`)),
        bloco('PROCESSOS PARALELOS:', c.workers.slice(-6).map((w) => `${w.t} ${w.tipo} ${w.de} · enviou ${w.enviou} · recebeu ${w.recebeu}${w.erro ? ' · erro ' + w.erro : ''}`)),
        bloco('ERROS DA PÁGINA:', c.erros.slice(-20).map((e) => `${e.t} ${e.o}${e.onde ? ' @' + e.onde : ''}`)),
        bloco('ERROS, RECUSAS E LIMITES DO SERVIDOR, por tipo:', conta(srv.errosConta, 60)),
        bloco('PEDIDOS DE INTERNET COM ERRO:', httpErro.slice(-20).map((h) => `${h.t} ${h.pede} ⇒ ${h.volta}${h.disse ? ' — ' + h.disse.slice(0, 200) : ''}`)),
        bloco('RESPOSTAS NÃO RECONHECIDAS:', conta(srv.estranhas, 30)),
        bloco('CONTAGEM POR FORMATO (→ pedido, ← chegada):', conta(srv.contagem, 50)),
        bloco('ERROS DO SERVIDOR, completos (mais novo primeiro):', srv.erros.slice(0, 20).map((e) => `${e.t} ${e.d} ${e.via}${e.origem ? ' (' + e.origem + ')' : ''}: ${e.pede.slice(0, 300)} ⇒ ${e.disse.slice(0, 600)}`)),
        bloco('PEDIDOS AO SERVIDOR (mais novo primeiro):', srv.ultimos.slice(0, 60).map((i) => linha(i, 400))),
        bloco('CHEGADAS DO SERVIDOR (mais nova primeiro):', srv.chegadas.slice(0, 60).map((i) => linha(i, 400))))
      .join('\n').slice(0, 60000);   // teto: o Relatório é compartilhado como texto e o Android recusa texto grande demais
  };
  const manda = () => {
    try { Z.sondaServidor(String(cedo ? cedo.desde : 0), resumo()); } catch (e) { /* só anotação */ }
    // 0.7.40: pausas do JavaScript da página por MINUTO (pn = quantas passaram de 3 s, pm = a maior, em ms): relatório 0.7.39: 18 pausas em 37 min de dia contra 19 em 5 h de madrugada — a página
    // parece ficar sem CPU de dia, justo quando o Web entrega em lotes atrasados. Entra em `tl` mesmo no minuto sem mensagem.
    try { const ev = (cedo && cedo.pausaEv) || []; for (const [t, d] of ev) { const dt = new Date(t), k = dia() + ' ' + String(dt.getHours()).padStart(2, '0') + ':' + String(dt.getMinutes()).padStart(2, '0'), b = tl[k] || (tl[k] = { m: 0, mo: 0, s: 0, so: 0, r: 0, ro: 0, d: 0 }); b.pa = b.pa || {}; if (!b.pa[t]) { b.pa[t] = d; } }
      for (const k of Object.keys(tl)) { const b = tl[k]; if (b.pa) { const v = Object.values(b.pa); b.pn = v.length; b.pm = Math.max(...v); } } } catch (e) { /* só anotação */ }
    try { const ks = Object.keys(tl).sort().slice(-90), l = {}; for (const k of ks) { const { pa, ...b } = tl[k]; l[k] = b; } Z.entrega(JSON.stringify({ linha: l, eventos: tlEv.slice(-60) })); } catch (e) { /* só anotação */ }
  };
  setInterval(manda, 30000); window.addEventListener('pagehide', manda); setTimeout(manda, 5000);
})();
//# sourceURL=zap/sonda.js
