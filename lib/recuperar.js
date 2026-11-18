// AtendeZap — "Recuperar mensagens apagadas" (v1.38). Regras PURAS (sem DOM, sem rede, sem armazenamento): o que guardar, o que ignorar, como montar o registro,
// quando esquecer. Roda no painel (mundo isolado) e nos testes (Node). A cópia é feita pela ponte no instante em que o WhatsApp avisa que a mensagem vai ser apagada.
(() => {
  'use strict';
  // tipos que não têm conteúdo para recuperar (avisos do sistema, chamadas, o próprio "apagada")
  const SEM_CONTEUDO = /^(e2e_notification|notification|notification_template|gp2|protocol|revoked|call_log|ciphertext|broadcast_notification|template_button_reply)$/;
  const ROTULO = { chat: '', image: '[foto]', video: '[vídeo]', ptt: '[áudio]', audio: '[áudio]', document: '[documento]', sticker: '[figurinha]', location: '[localização]', vcard: '[contato]', multi_vcard: '[contatos]', poll_creation: '[enquete]', ptv: '[vídeo]' };
  const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
  const b64ok = (s) => B64.test(s) && s.length % 4 === 0;   // base64 de tamanho inválido o navegador recusa (imagem quebrada): melhor não guardar
  // o WhatsApp informa 'audio/ogg; codecs=opus': só o tipo base interessa (e o que vier depois do ';' é descartado)
  const mimeBase = (m) => String(m == null ? '' : m).split(';')[0].trim().toLowerCase();
  const trecho = (t, n = 1500) => String(t == null ? '' : t).replace(/[ \t]+\n/g, '\n').trim().slice(0, n);
  const num = (v, min, max, pad) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : pad; };
  // v1.61.0: prazos por tipo. Status vale o mesmo que no WhatsApp (24 h); vídeo e áudio (a mídia mais pesada) duram poucas horas; o resto, os "dias" escolhidos.
  const PESADA = /^(video|ptt|audio)$/, MIDIAS = /^(image|video|ptt|audio|document|sticker)$/, HORAS_STATUS = 24, HORAS_PESADA = [1, 8, 24, 72];
  const cfgPadrao = () => ({ ligado: false, aceitou: false, dias: 7, grupos: true, midia: false, maxMB: 3, avisar: false, horasMidia: 8, tetoMB: 300, antecipar: false, aceitouAntecipar: false, tipos: ['image', 'audio', 'document', 'sticker'], inline: true });
  const TIPOS_ANTES = ['image', 'video', 'audio', 'document', 'sticker', 'status'];   // o que a "mídia ao chegar" pode guardar (padrão sem vídeo e sem status: são 70% do peso)
  const normalizarCfg = (c) => { const p = cfgPadrao(), o = c || {}; return { ligado: o.ligado === true, aceitou: o.aceitou === true, dias: num(o.dias, 1, 30, p.dias), grupos: o.grupos !== false, midia: o.midia === true, maxMB: num(o.maxMB, 1, 16, p.maxMB), avisar: o.avisar === true, horasMidia: HORAS_PESADA.includes(Number(o.horasMidia)) ? Number(o.horasMidia) : p.horasMidia, tetoMB: num(o.tetoMB, 50, 10000, p.tetoMB), antecipar: o.antecipar === true, aceitouAntecipar: o.aceitouAntecipar === true, tipos: Array.isArray(o.tipos) ? TIPOS_ANTES.filter((t) => o.tipos.includes(t)) : p.tipos, inline: o.inline !== false }; };   // v1.55.2: o aviso na tela nasce DESLIGADO (pedido do Johon)
  // Por que NÃO guardar ('' = guardar).
  const pular = (snap, ev, cfg) => {
    if (!cfg || !cfg.ligado) return 'desligado';
    if (ev && ev.fromMe) return 'fui eu que apaguei';
    if (!snap || !snap.id) return 'sem identificação';
    if (snap.viewOnce) return 'visualização única: não se guarda';
    if (snap.grupo && cfg.grupos === false) return 'grupo (desligado nas opções)';
    if (snap.existe && SEM_CONTEUDO.test(snap.tipo || '')) return 'aviso do sistema';
    return '';
  };
  // snap = o que a ponte leu da mensagem original (antes de o WhatsApp apagá-la); ev = { fromMe, tipo }. Devolve o registro a guardar (ou null).
  const montarRegistro = (snap, ev, cfg, agora = Date.now()) => {
    if (pular(snap, ev, cfg)) return null;
    const tipo = String(snap.tipo || (snap.existe ? 'chat' : '')), thumb = String(snap.thumb || '');
    return {
      id: String(snap.id).slice(0, 120), chatId: String(snap.chatId || '').slice(0, 80), chatNome: trecho(snap.chatNome, 80), grupo: !!snap.grupo, deNome: trecho(snap.deNome || snap.chatNome, 80),
      tipo, rotulo: ROTULO[tipo] != null ? ROTULO[tipo] : (tipo ? `[${tipo}]` : ''), texto: trecho(snap.texto), thumb: b64ok(thumb) && thumb.length <= 60000 ? thumb : '',
      mime: /^((image|audio|video)\/[\w.+-]+|application\/pdf)$/.test(mimeBase(snap.mime)) ? mimeBase(snap.mime) : '',   // só tipos conhecidos (campo informativo)
      nome: trecho(snap.nome, 120), dur: num(snap.dur, 0, 36000, 0),
      status: /status@broadcast/.test(String(snap.chatId || '')), enviadaEm: snap.t ? Math.round(Number(snap.t) * 1000) : 0, apagadaEm: agora, por: ev && ev.tipo === 'admin_revoke' ? 'admin' : 'remetente', indisponivel: !snap.existe, midia: null,
    };
  };
  // anexa o arquivo recuperado (base64) ao registro, só se for de um tipo conhecido e do tamanho permitido. Imagem, áudio e vídeo tocam no painel; o resto (documento…) só baixa.
  const MIME_OK = /^(image|audio|video|application|text)\/[\w.+-]+$/;
  const nomeSeguro = (n) => String(n == null ? '' : n).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 120);
  const anexarMidia = (rec, m, maxMB = 3, agora = Date.now()) => {
    if (!rec || !m || !MIME_OK.test(mimeBase(m.mime)) || !b64ok(String(m.b64 || ''))) return rec;
    const bytes = Math.floor(String(m.b64).length * 3 / 4); if (bytes > num(maxMB, 1, 16, 3) * 1e6) return rec;
    return { ...rec, midia: { mime: mimeBase(m.mime), b64: String(m.b64), bytes, nome: nomeSeguro(m.nome || rec.nome) }, midiaEm: agora, midiaRemovida: false };
  };
  // O que fazer com cada registro: '' (fica), 'soltar' (some só o arquivo pesado, o aviso fica) ou 'apagar' (some tudo).
  const expirar = (r, cfg, agora = Date.now()) => {
    const idade = agora - (r.apagadaEm || 0);
    if (r.status) return idade > HORAS_STATUS * 36e5 ? 'apagar' : '';
    if (idade > num(cfg && cfg.dias, 1, 30, 7) * 864e5) return 'apagar';
    const horas = HORAS_PESADA.includes(Number(cfg && cfg.horasMidia)) ? Number(cfg.horasMidia) : 8;
    if (r.midia && PESADA.test(r.tipo || '') && agora - (r.midiaEm || r.apagadaEm || 0) > horas * 36e5) return 'soltar';
    return '';
  };
  const soltar = (r) => { const { midia, ...resto } = r; return { ...resto, midia: null, midiaRemovida: true }; };
  // aplica expirar() à lista: devolve o que manter, os ids a apagar e os registros que perderam só o arquivo
  const purgar = (lista, cfg, agora = Date.now()) => {
    const manter = [], removidos = [], soltos = [];
    for (const r of lista || []) {
      const a = expirar(r, cfg, agora);
      if (a === 'apagar') removidos.push(r.id); else if (a === 'soltar') { const n = soltar(r); manter.push(n); soltos.push(n); } else manter.push(r);
    }
    return { manter, removidos, soltos };
  };
  // Reserva da mídia guardada ao chegar ("pre"): item = { id, tipo, status, em, bytes }. Vence pelo mesmo prazo por tipo e, se passar do teto, sai a mais antiga primeiro.
  const purgarPre = (lista, cfg, agora = Date.now()) => {
    const horas = HORAS_PESADA.includes(Number(cfg && cfg.horasMidia)) ? Number(cfg.horasMidia) : 8, teto = num(cfg && cfg.tetoMB, 50, 10000, 300) * 1e6, dias = num(cfg && cfg.dias, 1, 30, 7);
    const vence = (x) => agora - (x.em || 0) > (x.status ? HORAS_STATUS * 36e5 : PESADA.test(x.tipo || '') ? horas * 36e5 : dias * 864e5);
    const fora = [], vivos = [];
    for (const x of lista || []) (vence(x) ? fora : vivos).push(x);
    vivos.sort((a, b) => (a.em || 0) - (b.em || 0));
    let total = vivos.reduce((t, x) => t + (x.bytes || 0), 0);
    while (total > teto && vivos.length) { const x = vivos.shift(); total -= x.bytes || 0; fora.push(x); }
    return fora.map((x) => x.id);
  };
  // Teto geral (arquivos das apagadas + reserva): passou do limite, sai primeiro o mais antigo, seja da reserva ou de uma apagada (que perde só o arquivo).
  const tetoGeral = (recs, pres, cfg) => {
    const teto = num(cfg && cfg.tetoMB, 50, 10000, 300) * 1e6, itens = [];
    for (const x of pres || []) itens.push({ k: 'pre', id: x.id, em: x.em || 0, b: x.bytes || 0 });
    for (const r of recs || []) if (r.midia) itens.push({ k: 'rec', id: r.id, em: r.midiaEm || r.apagadaEm || 0, b: r.midia.bytes || 0 });
    let total = itens.reduce((t, x) => t + x.b, 0); const pre = [], soltar = [];
    for (const it of itens.sort((a, b) => a.em - b.em)) { if (total <= teto) break; total -= it.b; (it.k === 'pre' ? pre : soltar).push(it.id); }
    return { pre, soltar };
  };
  // quanto espaço isso ocupa (para a tela e para o pacote: só contagens e tamanhos, nunca o conteúdo)
  const espaco = (recs, pres) => {
    const por = {}, soma = (t, b) => { por[t] = (por[t] || 0) + b; };
    let bytesRec = 0, comArquivo = 0, bytesPre = 0;
    for (const r of recs || []) if (r.midia) { const b = r.midia.bytes || 0; bytesRec += b; comArquivo++; soma(r.status ? 'status' : r.tipo || 'outro', b); }
    for (const x of pres || []) { bytesPre += x.bytes || 0; soma(x.status ? 'status' : x.tipo || 'outro', x.bytes || 0); }
    return { mensagens: (recs || []).length, comArquivo, bytesRec, antecipados: (pres || []).length, bytesPre, total: bytesRec + bytesPre, porTipo: por };
  };
  // só contagens (para o relatório: nunca o conteúdo)
  const resumo = (lista) => { const l = lista || []; return { n: l.length, comMidia: l.filter((r) => r.midia).length, grupos: l.filter((r) => r.grupo).length, status: l.filter((r) => r.status).length, semConteudo: l.filter((r) => r.indisponivel).length, arquivoRemovido: l.filter((r) => r.midiaRemovida).length }; };
  globalThis.AZREC = { TIPOS_ANTES, cfgPadrao, normalizarCfg, pular, montarRegistro, anexarMidia, expirar, soltar, purgar, purgarPre, tetoGeral, espaco, resumo, trecho, PESADA, MIDIAS, HORAS_STATUS, HORAS_PESADA };
})();
