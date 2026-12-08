// Confere o "Gerar código" (0.7.41): sucesso, recusa, função ausente e página muda (25 s) — node app/src/test/js/codigo.test.js
const vm = require('vm'), fs = require('fs'), assert = require('assert');
const src = fs.readFileSync(__dirname + '/../../main/assets/ponte.js', 'utf8');
function cenario(gen) {
  const log = { codigo: [], erro: [], evento: [], codigoErro: [] }; const timers = [];
  const Z = new Proxy({ evento: (o, m) => log.evento.push(o + ': ' + m), codigo: (c) => log.codigo.push(c), erro: (o, m) => log.erro.push(o + ': ' + m), codigoErro: (m) => log.codigoErro.push(m),
    sondaLigada: () => true, presencaDisponivel: () => false, loteFila: () => false, estado() {}, inventarioAnterior: () => '' }, { get: (t, k) => (k in t ? t[k] : () => 0) });
  const conn = { getABProps: () => [], isAuthenticated: () => false }; if (gen) conn.genLinkDeviceCodeForPhoneNumber = gen;
  const w = { ZapAndroid: Z, WPP: { conn, whatsapp: { functions: { initializeAltDeviceLinking: () => Promise.resolve() }, UserPrefs: {} }, loader: {}, isReady: true },
    setTimeout: (f, t) => { if (t === 25000) timers.push(f); return 1; }, setInterval: () => 1, clearInterval() {}, clearTimeout() {}, addEventListener() {}, document: {}, console, location: { host: 'x' }, Date, Promise, String, Math };
  w.window = w; vm.runInNewContext(src, w);
  return { w, log, dispara: () => timers.forEach((f) => f()) };
}
(async () => {
  let c = cenario(() => Promise.resolve('ABCD1234')); c.w.__zapCodigo('5511999999999'); await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(c.log.codigo, ['ABCD1234']); assert(c.log.evento.some((e) => /etapa 1\/3 ok/.test(e)), 'etapas aparecem no relatório'); assert(c.log.evento.some((e) => /gerado/.test(e))); assert.equal(c.log.codigoErro.length, 0);
  c = cenario(() => Promise.reject({ code: 'rate_limit' })); c.w.__zapCodigo('5511999999999'); await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(c.log.codigo, ['']); assert(/rate_limit/.test(c.log.codigoErro[0]));
  c = cenario(null); c.w.__zapCodigo('5511999999999');
  assert(/não existe/.test(c.log.codigoErro[0]), 'função ausente deve avisar na tela');
  c = cenario(() => new Promise(() => {})); c.w.__zapCodigo('5511999999999'); assert.equal(c.log.codigoErro.length, 0); c.dispara();
  assert(/25 s/.test(c.log.codigoErro[0]), 'página muda deve avisar em 25 s'); c.dispara(); assert.equal(c.log.codigoErro.length, 1, 'não avisa duas vezes');
  console.log('codigo ok');
})();
