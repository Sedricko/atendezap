// AtendeZap — Risco de banimento (v1.50; v1.63.0 sem números inventados): conta o que a EXTENSÃO enviou hoje (informação) e só ALERTA com sinais que o PRÓPRIO WhatsApp dá:
// teto de contatos novos barrado, aviso do teto e bloqueio temporário para contatar pessoas novas (lidos do sistema dele). As faixas de "cautela" que existiam (150/300 conversas, 30/60 status…)
// eram palpite nosso e foram REMOVIDAS: o WhatsApp não informa limite de quantidade para isso (Johon: sem prova de limite, sem aviso).
// Só avisa: nunca bloqueia. Guarda só contagens e "impressões digitais" (hash) dos destinos, nunca número nem mensagem.
(() => {
  const R = {};
  R.NOMES = { destinos: 'conversas diferentes que receberam mensagem', mensagens: 'mensagens enviadas pelo AtendeZap', porMinuto: 'pico de mensagens num minuto', iniciadas: 'conversas novas iniciadas', status: 'status publicados' };
  const ENVIO = new Set(['sendText', 'sendFile', 'sendContact', 'sendEspecial']);
  const dia = (agora) => { const d = new Date(agora); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
  R.vazio = (agora) => ({ dia: dia(agora), mensagens: 0, destinos: [], porMinuto: 0, minuto: 0, noMinuto: 0, iniciadas: 0, status: 0 });
  // Um envio que passou pela ponte. h = hash do destino (o painel calcula). Muda de dia = zera.
  R.registrar = (est, metodo, h, agora) => {
    let e = est && est.dia === dia(agora) ? { ...est, destinos: [...(est.destinos || [])] } : R.vazio(agora);
    if (metodo === 'sendStatus') { e.status++; return e; }
    if (metodo === 'startChat') { e.iniciadas++; return e; }
    if (!ENVIO.has(metodo)) return e;
    e.mensagens++;
    if (h && !e.destinos.includes(h)) e.destinos.push(h);
    const m = Math.floor(agora / 60000);
    e.noMinuto = e.minuto === m ? e.noMinuto + 1 : 1; e.minuto = m; e.porMinuto = Math.max(e.porMinuto, e.noMinuto);
    return e;
  };
  R.valores = (e) => ({ destinos: (e?.destinos || []).length, mensagens: e?.mensagens || 0, porMinuto: e?.porMinuto || 0, iniciadas: e?.iniciadas || 0, status: e?.status || 0 });
  // sinais = { barrado, avisado, bloqueadoNovos } (do WhatsApp); true (forma antiga) = barrado. nivel: 'verde' | 'amarelo' | 'vermelho'.
  R.avaliar = (e, agora, sinais = {}) => {
    const v = R.valores(e && e.dia === dia(agora) ? e : null), s = sinais === true ? { barrado: true } : sinais || {}, motivos = [];
    if (s.bloqueadoNovos) motivos.push({ k: 'bloqueio', nivel: 'vermelho' });
    if (s.barrado) motivos.push({ k: 'teto', nivel: 'vermelho' });
    if (s.avisado && !s.barrado) motivos.push({ k: 'aviso', nivel: 'amarelo' });
    return { nivel: motivos.some((m) => m.nivel === 'vermelho') ? 'vermelho' : motivos.length ? 'amarelo' : 'verde', motivos, valores: v };
  };
  // Antes do "Enviar para vários": o dia continua como está (o WhatsApp não diz quantas mensagens cabem); só repete os sinais dele.
  R.previsao = (e, n, msgs, agora, sinais = {}) => R.avaliar(e, agora, sinais);
  globalThis.AZRISCO = R;
})();
