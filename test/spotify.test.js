// node test/spotify.test.js — regras puras do "Recado com música" (lib/spotify.js)
const assert = require('assert'), S = require('../lib/spotify.js');
// texto: cabe sempre em 50 letras e respeita o modelo
assert.equal(S.texto(null, { titulo: 'Whoopty', artista: 'Robert Cristian' }), 'Estou ouvindo: Whoopty — Robert Cristian');
const longo = S.texto(null, { titulo: 'Don\'t tell your dreams x LOVIXX & STOSLIV x 2026 TikTok Virals', artista: 'STOSLIV, LOVIXX, Afrohouse city' });
assert(longo.length <= 50 && longo.startsWith('Estou ouvindo: ') && longo.includes('…'), longo);
assert.equal(S.texto('🎧 {musica}', { titulo: 'A', artista: 'B' }), '🎧 A');
assert(S.texto('{musica} {artista}'.repeat(1), { titulo: 'x'.repeat(80), artista: 'y'.repeat(80) }).length <= 50);
// o artista usa o espaço que sobra quando o título é curto (23/11: "Redlight — Swedish Ho…" cortava à toa)
assert.equal(S.texto(null, { titulo: 'Redlight', artista: 'Swedish House Mafia, Sting, Anyma' }), 'Estou ouvindo: Redlight — Swedish House Mafia, St…');
assert.equal(S.texto(null, { titulo: 'x'.repeat(60), artista: 'Lithe' }), 'Estou ouvindo: ' + 'x'.repeat(26) + '… — Lithe');   // o artista curto fica inteiro
// lerAgora: só música tocando vira Recado
assert.deepEqual(S.lerAgora(204, null), { tocando: false, motivo: 'nada tocando' });
assert.equal(S.lerAgora(200, { is_playing: false, item: { name: 'a' } }).motivo, 'pausado');
assert.equal(S.lerAgora(200, { is_playing: true, currently_playing_type: 'ad', item: { name: 'a' } }).motivo, 'anúncio');
assert.equal(S.lerAgora(200, { is_playing: true, currently_playing_type: 'episode', item: { name: 'a' } }).motivo, 'não é música');
const ok = S.lerAgora(200, { is_playing: true, currently_playing_type: 'track', item: { id: 'i1', name: 'Whoopty', artists: [{ name: 'Robert Cristian' }, { name: 'X' }] } });
assert.deepEqual(ok, { tocando: true, id: 'i1', titulo: 'Whoopty', artista: 'Robert Cristian, X' });
// decidir: intervalo, mesma música, pausa e limpeza
const cfg = { intervaloMin: 5, aoParar: 'limpar' }, MIN = 60000; let t = 1e9, est = null, r;
r = S.decidir(est, t, cfg, ok); assert.equal(r.acao, 'escrever'); est = r.est;
r = S.decidir(est, t + 20e3, cfg, ok); assert.equal(r.acao, 'nada', 'mesma música não repete');
const outra = { ...ok, id: 'i2', titulo: 'Outra' };
r = S.decidir(est, t + 2 * MIN, cfg, outra); assert.equal(r.acao, 'nada', 'antes do intervalo espera'); assert.equal(r.espera, t + 5 * MIN, 'diz quando muda'); est = r.est;
r = S.decidir(est, t + 5 * MIN + 1, cfg, outra); assert.equal(r.acao, 'escrever'); assert(r.texto.includes('Outra')); assert.equal(r.demoraMs, 3 * MIN + 1, 'mede desde que a música apareceu'); est = r.est;
const parado = { tocando: false, motivo: 'pausado' };
r = S.decidir(est, t + 6 * MIN, cfg, parado); assert.equal(r.acao, 'nada', 'pausar um instante não apaga'); est = r.est;
r = S.decidir(est, t + 6 * MIN + 121e3, cfg, parado); assert.equal(r.acao, 'limpar'); est = r.est;
r = S.decidir(est, t + 9 * MIN, cfg, parado); assert.equal(r.acao, 'nada', 'já limpou');
r = S.decidir({ id: 'a', texto: 'x', em: t, parou: t - 5 * MIN }, t + MIN, { intervaloMin: 5, aoParar: 'deixar' }, parado); assert.equal(r.acao, 'nada', 'deixar: não limpa');
// login: desafio PKCE (exemplo do RFC 7636)
(async () => {
  assert.equal(await S.desafio('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  assert.equal(S.aleatorio(64).length, 64);
  const u = new URL(S.urlAutorizar({ clienteId: 'abc', redirect: 'https://x.chromiumapp.org/', desafio: 'd', estado: 's' }));
  assert.equal(u.host, 'accounts.spotify.com'); assert.equal(u.searchParams.get('scope'), 'user-read-currently-playing');
  console.log('recado com música (spotify.js): todos os casos ok');
})();
