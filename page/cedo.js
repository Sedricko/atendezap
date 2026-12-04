// v1.58.0 — SONDA DESDE A ABERTURA (Johon: "colocou o endereço, a extensão já tem que ir acompanhando tudo, até antes de o WhatsApp carregar;
// não podemos perder nenhuma informação indo para o servidor ou vindo dele; tudo tem que estar nos relatórios; depois filtramos").
// Roda ANTES de qualquer código do WhatsApp (document_start, mundo da página). Só observa: cada função original é chamada igual e devolve igual.
// Anota: marcos da abertura, todo pedido de internet (fetch/XHR) com o código e, no erro, o começo da resposta; cada conexão com o servidor
// (WebSocket: abriu, fechou, código, quantas mensagens e bytes em cada sentido — o conteúdo ali é cifrado); processos paralelos (workers);
// erros da página e arquivos que não carregaram. Telefones/ids viram apelido (#a1b2), valores de parâmetros e trechos longos nunca saem.
// A ponte (bridge.js) continua daqui: pedidos e respostas já abertos do protocolo, a função da extensão que causou cada um, e o pacote.
(() => {
  try { if (window.opener && window.opener.location.host === location.host) return; } catch { /* janela comum */ }
  if (window.__azCedo) return;
  let desligada = false, anterior = null;
  try { desligada = localStorage.getItem('az-sonda-servidor') === '0'; } catch { /* sem storage */ }
  try { anterior = JSON.parse(localStorage.getItem('az-sonda-antes') || 'null'); } catch { anterior = null; }
  // v1.68.0 MODO LEITURA (Johon: "colocar ela para ler e não mudar nada"): na tela de login ou com localStorage az-modo-leitura=1 (ou ?az=leitura / ?az=normal na barra) a extensão só anota marcos — não embrulha fetch, XHR, WebSocket nem Worker.
  let leitura = false;
  try { const q = new URLSearchParams(location.search).get('az'); if (q === 'leitura') localStorage.setItem('az-modo-leitura', '1'); if (q === 'normal') localStorage.removeItem('az-modo-leitura'); leitura = localStorage.getItem('az-modo-leitura') === '1' || /^\/login/.test(location.pathname); } catch { /* sem storage */ }
  window.__azLeitura = leitura;
  const C = (window.__azCedo = { desde: Date.now(), ligada: !desligada, ganchos: [], marcos: [], http: [], socket: [], workers: [], erros: [], anterior, aoHttp: null });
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

  // ---- v1.62.0 (Johon: "tudo que o servidor envia e recebe, qualquer formato, o máximo de informações") ----
  // Descreve QUALQUER valor sem o conteúdo: texto(n), bytes(n)#início, blob(n,tipo), formulário{chaves}, {chave: valor…}, lista(n)[…]. Números pequenos, sim/não e palavras curtas
  // (result, error…) ficam; texto livre, números longos e nomes nunca saem (mesma máscara do resto da sonda).
  const hex = (d) => { try { const u = d instanceof ArrayBuffer ? new Uint8Array(d, 0, Math.min(4, d.byteLength)) : new Uint8Array(d.buffer, d.byteOffset, Math.min(4, d.byteLength)); return [...u].map((b) => b.toString(16).padStart(2, '0')).join(''); } catch { return ''; } };
  const desc = (x, d = 0) => {
    try {
      if (x == null) return String(x);
      const t = typeof x;
      if (t === 'boolean') return x ? 'sim' : 'não';
      if (t === 'number') return Math.abs(x) < 100000 ? String(x) : 'número';
      if (t === 'string') {
        if (x.length > 1 && x.length < 30000 && /^\s*[[{]/.test(x)) { try { return 'json ' + desc(JSON.parse(x), d); } catch { /* não é json */ } }
        return x.length <= 24 && /^[A-Za-z_:.\-]+$/.test(x) ? x : `texto(${x.length})`;
      }
      if (t === 'function') return 'função';
      if (x instanceof ArrayBuffer || ArrayBuffer.isView(x)) return `bytes(${x.byteLength})#${hex(x)}`;
      if (typeof Blob === 'function' && x instanceof Blob) return `blob(${x.size}, ${limpa(x.type, 40)})`;
      if (typeof FormData === 'function' && x instanceof FormData) return 'formulário{' + [...new Set([...x.keys()])].slice(0, 20).map((k) => limpa(k, 30)).join(', ') + '}';
      if (typeof URLSearchParams === 'function' && x instanceof URLSearchParams) return 'parâmetros{' + [...new Set([...x.keys()])].slice(0, 20).map((k) => limpa(k, 30)).join(', ') + '}';
      if (d >= 5) return '…';
      if (Array.isArray(x)) return `lista(${x.length})` + (x.length ? '[' + x.slice(0, 3).map((v) => desc(v, d + 1)).join(', ') + (x.length > 3 ? ', …' : '') + ']' : '');
      const ks = Object.keys(x); return '{' + ks.slice(0, 30).map((k) => `${limpa(k, 30)}: ${desc(x[k], d + 1)}`).join(', ') + (ks.length > 30 ? `, …(+${ks.length - 30})` : '') + '}';
    } catch { return '?'; }
  };
  C.desc = desc;
  let seqT = 0, corposLidos = 0;
  const trafego = (C.trafego = []), quadros = (C.quadros = []), msgsWorker = (C.msgsWorker = []);   // pedidos de internet / quadros de WebSocket / mensagens de e para os processos paralelos
  const visto = {};   // v1.62.5: de cada formato de mensagem dos processos / quadros só as 12 primeiras são descritas (descrever custa CPU: o WhatsApp ficou mais lento no pacote de 18/11)
  const grava = (lista, max, o) => { if (!C.ligada) return null; o.seq = ++seqT; o.t = hora(); o.ms = Math.round(performance.now()); return poe(lista, o, max); };
  const tipoRapido = (d) => { try { return d == null ? 'nada' : typeof d === 'string' ? 'texto' : d.byteLength != null ? 'bytes' : String(d.type || d.cmd || d.__command || (Array.isArray(d) ? 'lista' : 'objeto')).slice(0, 30); } catch { return '?'; } };
  const gravaLeve = (lista, max, base, dado) => { if (!C.ligada) return; const k = base.d + base.via + tipoRapido(dado); visto[k] = (visto[k] || 0) + 1; if (visto[k] > 12) return; base.conteudo = desc(dado); grava(lista, max, base); };
  const nomes = (h) => { try { const r = []; if (h && typeof h.forEach === 'function') h.forEach((_, k) => r.push(limpa(k, 30))); else if (h && typeof h === 'object') for (const k of Object.keys(h)) r.push(limpa(k, 30)); return r.slice(0, 30); } catch { return []; } };
  marco('página começou a abrir');
  document.addEventListener('DOMContentLoaded', () => marco('estrutura da página pronta'));
  window.addEventListener('load', () => marco('página carregada'));
  window.addEventListener('online', () => marco('internet do computador: voltou'));
  window.addEventListener('offline', () => marco('internet do computador: caiu'));
  document.addEventListener('visibilitychange', () => marco(document.hidden ? 'aba foi para segundo plano' : 'aba voltou para a frente'));

  if (leitura) { C.ganchos.push('modo leitura: nada embrulhado'); return; }
  // ---- pedidos de internet ----
  const http = (via, met, url, status, ms, tamanho, disse) => {
    if (!C.ligada) return;
    try {
      const item = poe(C.http, { t: hora(), d: '⇄', via, pede: `${String(met || 'GET').toUpperCase()} ${endereco(url)}`, ms: Math.round(ms), volta: `${status}${tamanho ? ' · ' + tamanho + ' bytes' : ''}` }, 1000);
      if (disse) item.disse = limpa(disse);
      if (typeof C.aoHttp === 'function') C.aoHttp(item, status === 'opaca' || (status >= 200 && status < 400));
    } catch { /* só anotação */ }
  };
  const of = window.fetch;
  if (typeof of === 'function') {
    window.fetch = function (input, init) {
      const t0 = performance.now(), p = of.apply(this, arguments); let reg = null;
      try { reg = grava(trafego, 3000, { d: '⇄', via: 'fetch', pede: `${String(init?.method || input?.method || 'GET').toUpperCase()} ${endereco(typeof input === 'string' ? input : input?.url)}`, cabecalhos: nomes(init?.headers || input?.headers), corpo: init?.body != null ? desc(init.body) : '' }); } catch { /* só anotação */ }
      try { const url = typeof input === 'string' ? input : input?.url, met = init?.method || input?.method;
        // resposta "opaca" (pedido a outro site sem permissão de leitura: o navegador esconde o código e mostra 0) não é erro
        p.then((r) => { if (reg) { try { reg.ms2 = Math.round(performance.now() - t0); reg.status = r.type === 'opaque' ? 'opaca' : r.status; reg.tipo = limpa(r.headers?.get?.('content-type') || '', 60); reg.tamanho = r.headers?.get?.('content-length') || '';
            const tp = reg.tipo; if (corposLidos++ < 150 && r.status !== 0 && (/json|text|xml/.test(tp)) && +(reg.tamanho || 0) < 30000) r.clone().text().then((x) => { reg.corpoResp = desc(x); }, () => {}); else reg.corpoResp = `não lido (${reg.tamanho || '?'} bytes, ${tp || 'sem tipo'})`; } catch { /* só anotação */ } }
          const fim = (txt) => http('fetch', met, url, r.type === 'opaque' ? 'opaca' : r.status, performance.now() - t0, r.headers?.get?.('content-length') || '', txt);
          if (r.status >= 400) r.clone().text().then((x) => fim(x.slice(0, 600)), () => fim('')); else fim(''); },
        (e) => { if (reg) reg.erro = limpa(e?.message || e, 120); http('fetch', met, url, 'falhou', performance.now() - t0, '', e?.message || String(e)); }); } catch { /* só anotação */ }
      return p;
    };
    C.ganchos.push('rede.fetch');
  }
  const XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (met, url) { try { this.__azRede = { met, url }; } catch { /* só anotação */ } return XO.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (corpo) {
    try { const i = this.__azRede, t0 = performance.now();
      const reg = i ? grava(trafego, 3000, { d: '⇄', via: 'xhr', pede: `${String(i.met || 'GET').toUpperCase()} ${endereco(i.url)}`, corpo: corpo != null ? desc(corpo) : '' }) : null;
      if (reg) this.addEventListener('loadend', () => { try { reg.ms2 = Math.round(performance.now() - t0); reg.status = this.status || 'falhou'; reg.tipo = limpa(this.getResponseHeader?.('content-type') || '', 60); reg.tamanho = this.getResponseHeader?.('content-length') || ''; const rs = this.responseType; reg.corpoResp = (!rs || rs === 'text' || rs === 'json') && corposLidos++ < 150 ? desc(this.response) : `não lido (${rs || 'texto'})`; } catch { /* só anotação */ } });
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
        const para = reg.para;
        s.addEventListener('message', (e) => { reg.recebeu++; reg.recebeuBytes += tam(e.data); reg.ultimaChegada = hora(); gravaLeve(quadros, 1500, { d: '←', via: 'websocket', socket: para }, e.data); });
        const envia = s.send; s.send = function (d) { try { reg.enviou++; reg.enviouBytes += tam(d); reg.ultimoEnvio = hora(); gravaLeve(quadros, 1500, { d: '→', via: 'websocket', socket: para }, d); } catch { /* só anotação */ } return envia.apply(this, arguments); };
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
        const alvo = w.port || w, manda = alvo.postMessage, de = reg.de.split('?')[0].slice(0, 60); alvo.postMessage = function (m) { try { reg.enviou++; gravaLeve(msgsWorker, 1500, { d: '→', via: nome, processo: de }, m); } catch { /* só anotação */ } return manda.apply(this, arguments); };
        alvo.addEventListener('message', (e) => { reg.recebeu++; gravaLeve(msgsWorker, 1500, { d: '←', via: nome, processo: de }, e.data); }); w.addEventListener('error', (e) => { reg.erro = limpa(e?.message, 120); }); } catch { /* só anotação */ }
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
  // v1.68.20: vigia o "branco" (Johon: ao colar link novo o painel da conversa some). Se a conversa estava aberta (rodapé) e some por 3 s com a lista ainda na tela, anota nos marcos o que acabou de acontecer (últimos pedidos de internet e erros). Só leitura da tela.
  { let tinha = false, falta = 0, avisou = 0;
    setInterval(() => { try {
      const rodape = !!document.querySelector('#main footer, footer'), lista = !!document.querySelector('#pane-side');
      if (rodape) { tinha = true; falta = 0; return; }
      if (!tinha || !lista) return;
      if (++falta < 3 || Date.now() - avisou < 60000) return;
      avisou = Date.now(); tinha = false;
      marco('painel da conversa ficou em branco; últimos pedidos: ' + C.http.slice(-4).map((x) => x.pede + ' → ' + x.volta).join(' | '));
      for (const e of C.erros.slice(-3)) marco('erro antes do branco: ' + (e.o || ''));
    } catch { /* só anotação */ } }, 1000); C.ganchos.push('vigia.branco'); }
})();
