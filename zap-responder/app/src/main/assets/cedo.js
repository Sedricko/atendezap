/* Sonda desde a abertura (0.7.11; a mesma da extensão AtendeZap, page/cedo.js). Roda ANTES de qualquer código do WhatsApp Web. Só observa:
   cada função original é chamada igual e devolve igual. Anota marcos da abertura, todo pedido de internet (fetch/XHR) com o código, cada conexão
   com o servidor (WebSocket: abriu, fechou, código, mensagens e bytes; o conteúdo ali é cifrado), processos paralelos e erros da página.
   Telefones/ids viram apelido (#a1b2); valores de parâmetros e trechos longos nunca saem. A sonda.js continua daqui. */
(() => {
  if (window.__zapCedo) return;
  let desligada = false;
  try { desligada = !window.ZapAndroid.sondaLigada(); } catch { /* sem a ponte: fica ligada */ }
  const C = (window.__zapCedo = { desde: Date.now(), ligada: !desligada, ganchos: [], marcos: [], http: [], socket: [], workers: [], erros: [] });
  if (desligada) return;
  const hora = () => new Date().toLocaleTimeString('pt-BR');
  const poe = (lista, item, max) => { lista.push(item); if (lista.length > max) lista.shift(); return item; };
  const apelido = (s) => { let x = 0; for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0; return '#' + ((x >>> 0) % 65536).toString(16).padStart(4, '0'); };
  // texto que veio de fora: números longos viram apelido, pedaços muito longos sem espaço (chaves) viram segredo(n)
  const limpa = (v, max = 300) => String(v == null ? '' : v).replace(/\S{41,}/g, (m) => `segredo(${m.length})`).replace(/[A-Za-z0-9]*\d{5,}[A-Za-z0-9]*/g, (m) => apelido(m)).replace(/\s+/g, ' ').slice(0, max);
  C.limpa = limpa;
  const endereco = (u) => { try { const x = new URL(String(u), location.href);
    const cam = x.pathname.split('/').map((p) => (p.length > 16 || /\d{5,}/.test(p) ? '#' : p)).join('/').slice(0, 120), qs = [...new Set([...x.searchParams.keys()])].slice(0, 10).map((k) => limpa(k, 30));
    return (x.protocol === 'blob:' ? 'blob:' : x.host) + (x.protocol === 'blob:' ? '' : cam) + (qs.length ? '?{' + qs.join(', ') + '}' : ''); } catch { return 'endereço'; } };
  const marco = (C.marco = (o) => { if (C.ligada) poe(C.marcos, { t: hora(), ms: Math.round(performance.now()), o: limpa(o, 160) }, 1000); });
  const tam = (d) => { try { return typeof d === 'string' ? d.length : d?.byteLength ?? d?.size ?? 0; } catch { return 0; } };

  marco('página começou a abrir' + (document.hidden ? ' (OCULTA para o navegador)' : ' (visível)'));
  // 0.7.15: página oculta tem os temporizadores freados pelo navegador (1 por segundo, depois 1 por minuto) e o WhatsApp processa as mensagens atrasado.
  // Mede a maior pausa entre duas batidas de 1 s: perto de 1000 ms = normal; vários segundos = freada.
  C.pausa = { max: 0, agora: 0, lentas: 0 }; let batida = performance.now();
  setInterval(() => { const n = performance.now(), d = Math.round(n - batida); batida = n; if (d > C.pausa.max) C.pausa.max = d; if (d > C.pausa.agora) C.pausa.agora = d; if (d > 3000) { C.pausa.lentas++; (C.pausaEv = C.pausaEv || []).push([Date.now(), d]); if (C.pausaEv.length > 500) C.pausaEv.shift(); } }, 1000);   // 0.7.40: cada pausa do JS acima de 3 s (hora e duração), para cruzar com a entrega do Web
  document.addEventListener('DOMContentLoaded', () => marco('estrutura da página pronta'));
  window.addEventListener('load', () => marco('página carregada'));
  window.addEventListener('online', () => marco('internet do celular: voltou'));
  window.addEventListener('offline', () => marco('internet do celular: caiu'));
  document.addEventListener('visibilitychange', () => marco(document.hidden ? 'página foi para segundo plano' : 'página voltou para a frente'));

  // ---- pedidos de internet ----
  const http = (via, met, url, status, ms, tamanho, disse) => {
    if (!C.ligada) return;
    try {
      const item = poe(C.http, { t: hora(), d: '⇄', via, pede: `${String(met || 'GET').toUpperCase()} ${endereco(url)}`, ms: Math.round(ms), volta: `${status}${tamanho ? ' · ' + tamanho + ' bytes' : ''}` }, 1000);
      if (disse) item.disse = limpa(disse);
      if (!(status === 'opaca' || (status >= 200 && status < 400))) item.erro = true;
    } catch { /* só anotação */ }
  };
  const of = window.fetch;
  if (typeof of === 'function') {
    window.fetch = function (input, init) {
      const t0 = performance.now(), p = of.apply(this, arguments);
      try { const url = typeof input === 'string' ? input : input?.url, met = init?.method || input?.method;
        // resposta "opaca" (pedido a outro site sem permissão de leitura: o navegador esconde o código e mostra 0) não é erro
        p.then((r) => { const fim = (txt) => http('fetch', met, url, r.type === 'opaque' ? 'opaca' : r.status, performance.now() - t0, r.headers?.get?.('content-length') || '', txt);
          if (r.status >= 400) r.clone().text().then((x) => fim(x.slice(0, 600)), () => fim('')); else fim(''); },
        (e) => http('fetch', met, url, 'falhou', performance.now() - t0, '', e?.message || String(e))); } catch { /* só anotação */ }
      return p;
    };
    C.ganchos.push('rede.fetch');
  }
  const XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (met, url) { try { this.__zapRede = { met, url }; } catch { /* só anotação */ } return XO.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    try { const i = this.__zapRede, t0 = performance.now();
      if (i) this.addEventListener('loadend', () => { let txt = ''; try { if (this.status >= 400 && (!this.responseType || this.responseType === 'text')) txt = String(this.responseText || '').slice(0, 600); } catch { txt = ''; }
        http('xhr', i.met, i.url, this.status || 'falhou', performance.now() - t0, this.getResponseHeader?.('content-length') || '', txt); }); } catch { /* só anotação */ }
    return XS.apply(this, arguments);
  };
  C.ganchos.push('rede.xhr');

  // ---- conexões com o servidor (WebSocket): só contagem e tamanho; o conteúdo é cifrado ----
  const WS = window.WebSocket;
  if (typeof WS === 'function') {
    const Az = function (url, prot) {
      const s = prot === undefined ? new WS(url) : new WS(url, prot);
      try {
        const reg = poe(C.socket, { t: hora(), para: endereco(url), abriu: '', fechou: '', enviou: 0, enviouBytes: 0, recebeu: 0, recebeuBytes: 0 }, 1000);
        marco('conexão com o servidor: pedindo (' + reg.para + ')');
        s.addEventListener('open', () => { reg.abriu = hora(); marco('conexão com o servidor: aberta'); });
        s.addEventListener('close', (e) => { reg.fechou = hora(); reg.codigo = e.code; reg.motivo = limpa(e.reason, 60); reg.limpa = e.wasClean; marco(`conexão com o servidor: fechada (código ${e.code}${e.wasClean ? '' : ', de repente'})`); });
        s.addEventListener('error', () => { reg.erro = hora(); marco('conexão com o servidor: erro'); });
        s.addEventListener('message', (e) => { reg.recebeu++; reg.recebeuBytes += tam(e.data); reg.ultimaChegada = hora(); });
        const envia = s.send; s.send = function (d) { try { reg.enviou++; reg.enviouBytes += tam(d); reg.ultimoEnvio = hora(); } catch { /* só anotação */ } return envia.apply(this, arguments); };
      } catch { /* só anotação */ }
      return s;
    };
    Az.prototype = WS.prototype; for (const k of ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED']) Az[k] = WS[k];
    window.WebSocket = Az; C.ganchos.push('rede.websocket');
  }

  // ---- processos paralelos (o que roda neles a sonda da página não vê: aqui fica ao menos o registro de que existem e quanto conversam) ----
  for (const nome of ['Worker', 'SharedWorker']) {
    const W = window[nome]; if (typeof W !== 'function') continue;
    const Az = function (url, op) {
      const w = op === undefined ? new W(url) : new W(url, op);
      try { const reg = poe(C.workers, { t: hora(), tipo: nome, de: endereco(url), enviou: 0, recebeu: 0 }, 1000); marco(`processo paralelo criado (${nome}: ${reg.de.split('?')[0].split('/').slice(1, 3).join('/') || reg.de.slice(0, 30)})`);   // curto: o caminho inteiro passava de 40 letras e virava "segredo(60)"
        const alvo = w.port || w, manda = alvo.postMessage; alvo.postMessage = function () { reg.enviou++; return manda.apply(this, arguments); };
        alvo.addEventListener('message', () => { reg.recebeu++; }); w.addEventListener('error', (e) => { reg.erro = limpa(e?.message, 120); }); } catch { /* só anotação */ }
      return w;
    };
    Az.prototype = W.prototype; window[nome] = Az; C.ganchos.push('rede.' + nome.toLowerCase());
  }

  // ---- erros da página e arquivos que não carregaram ----
  window.addEventListener('error', (e) => {
    if (!C.ligada) return;
    try { const el = e.target && e.target !== window ? e.target : null;
      poe(C.erros, el ? { t: hora(), o: `não carregou: ${String(el.tagName || '').toLowerCase()} ${endereco(el.src || el.href || '')}` } : { t: hora(), o: 'erro: ' + limpa(e.message, 200), onde: endereco(e.filename || '') + ':' + (e.lineno || 0) }, 1000); } catch { /* só anotação */ }
  }, true);
  window.addEventListener('unhandledrejection', (e) => { if (C.ligada) try { poe(C.erros, { t: hora(), o: 'promessa recusada: ' + limpa(e.reason?.message || e.reason, 200) }, 1000); } catch { /* só anotação */ } });
})();
//# sourceURL=zap/cedo.js
