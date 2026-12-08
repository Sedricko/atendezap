// Confere a sonda do servidor fora do celular: node app/src/test/js/sonda.test.js
// Página de mentira com um módulo de comunicação; a sonda tem de embrulhar, mascarar telefone/nome/segredo e mandar o resumo ao app.
const fs = require('fs'), assert = require('assert'), dir = __dirname + '/../../main/assets/';
let resumo = '', desde = '';
const ouv = {}, win = { ZapAndroid: { sondaLigada: () => true, sondaServidor: (d, t) => { desde = d; resumo = t; } }, addEventListener: (n, f) => { ouv[n] = f; }, location: { href: 'https://web.whatsapp.com/', host: 'web.whatsapp.com' } };
global.window = win; global.document = { addEventListener() {}, hidden: false }; global.location = win.location; global.performance = { now: () => Date.now() };
global.XMLHttpRequest = function () {}; XMLHttpRequest.prototype = { open() {}, send() {} };
const mod = { sendSmaxStanza: async (n) => ({ tag: 'iq', attrs: { type: 'error' }, content: [{ tag: 'error', attrs: { code: '406', text: 'not-acceptable' } }] }) };
win.WPP = global.WPP = { isReady: true, loader: { loadModule: (id) => (id === 'WAComms' ? mod : null), __debug: () => ({ modulesMap: {} }) } };
const timers = []; global.setInterval = (f) => { timers.push(f); return timers.length; }; global.clearInterval = () => {}; global.setTimeout = (f) => timers.push(f);
for (const k of Object.keys(win)) global[k] = win[k];
new Function(fs.readFileSync(dir + 'cedo.js', 'utf8'))(); global.__zapCedo = win.__zapCedo;
new Function(fs.readFileSync(dir + 'sonda.js', 'utf8'))();
(async () => {
  timers.slice().forEach((f) => f());   // uma volta de cada temporizador: o instalador vê o WhatsApp pronto e embrulha
  assert(mod.sendSmaxStanza.__zapOrig, 'não embrulhou');
  const r = await mod.sendSmaxStanza({ tag: 'iq', attrs: { to: '5562999990000@c.us', xmlns: 'encrypt', notify: 'Fulano de Tal', token: 'abc' }, content: [{ tag: 'text_status', attrs: { text: 'Recado Pessoal' } }, { tag: 'key', attrs: {}, content: new Uint8Array(32) }] });
  assert.equal(r.tag, 'iq', 'o embrulho mudou a resposta');
  await new Promise((f) => setImmediate(f));
  ouv.pagehide();
  assert(/^\d+$/.test(desde) && resumo.startsWith('SONDA DO SERVIDOR'), 'não mandou o resumo');
  assert(resumo.includes('temporizador de 1 s'), 'faltou a medição dos temporizadores');
  assert(resumo.includes('code=406') && resumo.includes('encrypt'), 'o erro do servidor não apareceu');
  assert(!resumo.includes('5562999990000') && !resumo.includes('Fulano') && !resumo.includes('token=abc') && !resumo.includes('Recado') && resumo.includes('text=not-acceptable'), 'vazou telefone, nome ou segredo');
  console.log('sonda ok (' + resumo.length + ' letras)');
})();
