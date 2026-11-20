// AtendeZap — "Recado com música" (v1.59.0). Regras PURAS: o texto do Recado a partir da música, a decisão de quando mudar, a leitura da
// resposta da API do Spotify e o login (PKCE, sem senha nem segredo guardados). Sem DOM e sem rede: roda no service worker, no painel e nos testes (Node).
(() => {
  'use strict';
  const MAX = 50;   // shortcut: 50 é prudência nossa, sem fonte no WhatsApp (nenhuma chave do servidor informa o tamanho do Recado); trocar pelo valor real quando a sonda achar
  const MODELO = 'Estou ouvindo: {musica} — {artista}';
  const INTERVALOS = [1, 3, 5, 10, 15, 30];   // minutos entre uma mudança e outra (escolha do usuário; o padrão é 5; o WhatsApp não informa tempo mínimo)
  const CONSULTAS = [5, 10, 15, 20, 30, 60];  // segundos entre uma leitura do Spotify e outra (o padrão é 10)
  const VALIDADE = 3600;                   // o Recado some sozinho em 1 hora, então não fica "ouvindo" depois de o computador desligar

  const corta = (s, n) => (s.length <= n ? s : n <= 1 ? s.slice(0, n) : s.slice(0, n - 1).trimEnd() + '…');
  // Cabe em 50 letras: primeiro encurta o artista, depois a música. O modelo é do usuário: {musica} e {artista}.
  function texto(modelo, m, max = MAX) {
    const mod = String(modelo || MODELO), titulo = String(m?.titulo || '').trim(), artista = String(m?.artista || '').trim();
    const monta = (t, a) => mod.replace('{musica}', () => t).replace('{artista}', () => a).replace(/\s+/g, ' ').trim();
    let t = titulo, a = artista, s = monta(t, a);
    if (s.length <= max) return s;
    const fixo = monta('\u0001', '\u0002').length - 2;               // o resto do modelo (com os espaços em volta dos campos)
    const livre = Math.max(2, max - fixo), minimo = Math.max(1, Math.floor(livre / 3));
    if (t.length + a.length > livre) {                              // não cabe: quem é curto fica inteiro e o outro leva o que sobra
      if (t.length <= livre - minimo) a = corta(a, livre - t.length);
      else if (a.length <= livre - minimo) t = corta(t, livre - a.length);
      else { a = corta(a, minimo); t = corta(t, livre - a.length); }   // os dois longos: o artista leva um terço
    }
    s = monta(t, a);
    return s.length <= max ? s : corta(s, max);
  }

  // A resposta de GET /v1/me/player/currently-playing. 204 = nada tocando; anúncio e podcast não viram Recado.
  function lerAgora(status, j) {
    if (status === 204 || !j || typeof j !== 'object') return { tocando: false, motivo: 'nada tocando' };
    if (!j.is_playing) return { tocando: false, motivo: 'pausado' };
    if (j.currently_playing_type && j.currently_playing_type !== 'track') return { tocando: false, motivo: j.currently_playing_type === 'ad' ? 'anúncio' : 'não é música' };
    const it = j.item; if (!it?.name) return { tocando: false, motivo: 'sem dados da música' };
    return { tocando: true, id: String(it.id || it.uri || it.name), titulo: String(it.name), artista: (it.artists || []).map((a) => a?.name).filter(Boolean).join(', ') };
  }

  // Decide o que fazer a cada leitura. est = { id, texto, em, parou } guardado entre as leituras; cfg = { modelo, intervaloMin, aoParar: 'limpar'|'deixar' }.
  // Devolve { acao: 'escrever'|'limpar'|'nada', texto, est }. Nunca escreve o mesmo texto duas vezes nem antes do intervalo.
  function decidir(est, agora, cfg, lido) {
    const e = { id: '', texto: '', em: 0, parou: 0, visto: '', vistoEm: 0, ...(est || {}) }, gap = Math.max(1, Number(cfg?.intervaloMin) || 5) * 60000;
    if (lido?.tocando) {
      e.parou = 0;
      if (lido.id !== e.visto) { e.visto = lido.id; e.vistoEm = agora; }   // quando esta música apareceu pela primeira vez (para medir a demora)
      const t = texto(cfg?.modelo, lido);
      if (!t || (t === e.texto)) return { acao: 'nada', est: { ...e, id: lido.id } };
      if (agora - e.em < gap) return { acao: 'nada', espera: e.em + gap, est: e };   // espera: na próxima leitura ainda vale a música que estiver tocando
      return { acao: 'escrever', texto: t, demoraMs: agora - e.vistoEm, est: { ...e, id: lido.id, texto: t, em: agora } };
    }
    // não está tocando: só limpa depois de 2 minutos parado (pausar um instante não apaga o Recado) e se havia algo escrito por nós
    if (!e.parou) e.parou = agora;
    if (cfg?.aoParar === 'limpar' && e.texto && agora - e.parou >= 120000 && agora - e.em >= 60000) return { acao: 'limpar', est: { ...e, id: '', texto: '', em: agora } };
    return { acao: 'nada', est: e };
  }

  // ---- login do Spotify (PKCE): o painel guarda só o código do aplicativo (Client ID) e o refresh token; nenhuma senha, nenhum segredo ----
  const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const aleatorio = (n = 64) => b64url(crypto.getRandomValues(new Uint8Array(n))).slice(0, n);
  async function desafio(verificador) { return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador)))); }
  const urlAutorizar = ({ clienteId, redirect, desafio: d, estado }) => 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
    response_type: 'code', client_id: clienteId, redirect_uri: redirect, scope: 'user-read-currently-playing', code_challenge_method: 'S256', code_challenge: d, state: estado }).toString();
  const corpoToken = (p) => new URLSearchParams(p).toString();

  const api = { MAX, MODELO, INTERVALOS, CONSULTAS, VALIDADE, texto, lerAgora, decidir, aleatorio, desafio, urlAutorizar, corpoToken };
  if (typeof globalThis !== 'undefined') globalThis.AZSPOTIFY = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
