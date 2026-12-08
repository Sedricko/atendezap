// Confere a guarda contra "unknown_companion" falso fora do celular: node app/src/test/js/guarda.test.js
const vm = require('vm'), fs = require('fs'), assert = require('assert');
const src = fs.readFileSync(__dirname + '/../../main/assets/ponte.js', 'utf8');
function cenario(plataformaDepoisDoInit) {
  const eventos = []; let orig = 0, reload = 0;
  const idb = { loadedUserPrefs: null, init() { return Promise.resolve().then(() => { this.loadedUserPrefs = {}; }); } };
  const Socket = { logout() { orig++; return Promise.resolve(); } };
  const Z = new Proxy({ evento: (o, m) => eventos.push(o + ': ' + m), sondaLigada: () => true, presencaDisponivel: () => false, loteFila: () => false, estado() {}, inventarioAnterior: () => '' }, { get: (t, k) => (k in t ? t[k] : () => 0) });
  const w = { ZapAndroid: Z, WPP: { conn: { getABProps: () => [], isAuthenticated: () => true }, whatsapp: { Socket, functions: {}, UserPrefs: {} }, loader: { loadModule: (id) => id === 'WAWebUserPrefsIndexedDBStorage' ? { userPrefsIdb: idb } : { getLastMobilePlatform: () => (idb.loadedUserPrefs && plataformaDepoisDoInit ? 'android' : null) } } },
    setTimeout: (f, t) => (t >= 8000 ? 0 : setTimeout(f, 0)), setInterval: (f) => { f(); return 1; }, clearInterval() {}, addEventListener() {}, document: {}, console, location: { host: 'x', reload: () => reload++ }, navigator: {}, Date, Object, JSON, String, Array, Math, RegExp, Promise };
  w.window = w; vm.runInNewContext(src, w);
  return { Socket, eventos, count: () => ({ orig, reload }) };
}
(async () => {
  let c = cenario(true); await c.Socket.logout('unknown_companion'); await new Promise((r) => setTimeout(r, 20));
  assert.deepStrictEqual(c.count(), { orig: 0, reload: 1 }, 'falso alarme deveria recarregar e não desconectar'); assert(c.eventos.some((e) => /FALSO ALARME/.test(e)));
  c = cenario(false); await c.Socket.logout('unknown_companion'); await new Promise((r) => setTimeout(r, 20));
  assert.deepStrictEqual(c.count(), { orig: 1, reload: 0 }, 'sem dados de verdade deveria desconectar');
  c = cenario(true); await c.Socket.logout('user_initiated');
  assert.deepStrictEqual(c.count(), { orig: 1, reload: 0 }, 'outro motivo passa direto');
  console.log('guarda ok');
})();
