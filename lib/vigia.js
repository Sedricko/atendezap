// AtendeZap — Vigia permanente (v1.69.0): compara duas "fotos" da conta/WhatsApp/extensão e diz o que mudou para pior. Regras puras (testadas em test/util.test.js).
// Foto = { wa, capped, warned, status, uso (0-100|null), timelock, telas (ids de telas de restrição carregadas), falhasPronto (ciclos seguidos sem o WhatsApp pronto), errosMudou (erros "WhatsApp mudou" no ciclo), saudeBad, saudeWarn }.
(() => {
  const V = {};
  V.NIVEL = { grave: 3, atencao: 2, info: 1 };
  V.GRAVE_TELA = /TempBan|AccountBan(?!ner)|Banned|Terminated|SuspendedOrTerminated/;
  const ev = (n, k, o) => ({ n, k, o });
  V.comparar = (a, b) => {
    const r = [];
    if (!a || !b) return r;   // sem foto anterior: só vira base
    if (a.wa && b.wa && a.wa !== b.wa) r.push(ev('atencao', 'versao', `O WhatsApp atualizou (${a.wa} → ${b.wa}). A extensão vai se retestar sozinha.`));
    if (!a.capped && b.capped) r.push(ev('grave', 'teto', 'O WhatsApp diz que você está BARRADO pelo limite de conversas novas. Pare de contatar pessoas novas.'));
    if (a.capped && !b.capped) r.push(ev('info', 'teto', 'O limite de conversas novas foi liberado.'));
    if (!a.warned && b.warned) r.push(ev('grave', 'aviso', 'O WhatsApp AVISOU que você está perto do limite de conversas novas. Reduza o contato com pessoas novas.'));
    if (a.status !== b.status && b.status && b.status !== 'NONE') r.push(ev('atencao', 'status', `O status do limite mudou: ${a.status || '—'} → ${b.status}.`));
    for (const f of [50, 80, 95]) if ((a.uso ?? 0) < f && (b.uso ?? 0) >= f) r.push(ev(f >= 80 ? 'grave' : 'atencao', 'uso', `O uso do limite de conversas novas passou de ${f}% (${Math.round(b.uso)}%).`));
    if (!a.timelock && b.timelock) r.push(ev('grave', 'timelock', 'O WhatsApp BLOQUEOU temporariamente o contato com pessoas novas nesta conta.'));
    if (a.timelock && !b.timelock) r.push(ev('info', 'timelock', 'O bloqueio temporário de contato com pessoas novas acabou.'));
    if (a.wa === b.wa) for (const t of (b.telas || []).filter((x) => !(a.telas || []).includes(x)))
      r.push(ev((V.GRAVE_TELA.test(t) && !/Group|Community/.test(t)) ? 'grave' : 'atencao', 'tela', `O WhatsApp carregou uma tela de restrição: ${t}. Pode ser só preparação do programa; confira o Diagnóstico › Limites.`));
    if ((a.falhasPronto || 0) < 2 && (b.falhasPronto || 0) >= 2) r.push(ev('grave', 'pronto', 'O WhatsApp não está respondendo à extensão (pode ter caído o login ou o WhatsApp mudou). Confira se a conversa carrega.'));
    if ((a.falhasPronto || 0) >= 2 && !(b.falhasPronto || 0)) r.push(ev('info', 'pronto', 'O WhatsApp voltou a responder.'));
    if ((b.saudeBad || 0) > (a.saudeBad || 0)) r.push(ev('grave', 'saude', `Mais funções da extensão pararam de funcionar (${a.saudeBad || 0} → ${b.saudeBad}). Veja Diagnóstico › Saúde.`));
    else if ((b.saudeWarn || 0) > (a.saudeWarn || 0) + 1) r.push(ev('atencao', 'saude', `Mais avisos na saúde da extensão (${a.saudeWarn || 0} → ${b.saudeWarn}).`));
    if ((b.errosMudou || 0) >= 3) r.push(ev('atencao', 'erros', `${b.errosMudou} erros de "função do WhatsApp mudou ou sumiu" no último minuto.`));
    return r;
  };
  // Não repete o mesmo aviso (mesmo tipo e texto) por 30 min; guarda no máximo `max` registros, os mais novos primeiro.
  V.registrar = (log, novos, agora, max = 200) => {
    const saida = [...(log || [])], gravados = [];
    for (const e of novos || []) {
      if (saida.some((x) => x.k === e.k && x.o === e.o && agora - x.ts < 30 * 60000)) continue;
      const item = { ts: agora, ...e }; saida.unshift(item); gravados.push(item);
    }
    return { log: saida.slice(0, max), gravados };
  };
  V.pior = (evs) => (evs || []).reduce((m, e) => Math.max(m, V.NIVEL[e.n] || 0), 0);
  globalThis.AZVIGIA = V;
})();
