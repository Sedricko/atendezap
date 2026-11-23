// v1.68.1: página da extensão (processo próprio): baixa os registros mesmo com a aba do WhatsApp travada. Não fala com o WhatsApp.
(async () => {
  const m = document.getElementById('m');
  try {
    const J = (o) => JSON.stringify(o, null, 1), d = new Date(), g = await chrome.storage.local.get(['gravador', 'abasLog', 'logBg']);
    const ent = [{ nome: 'LEIAME.txt', dados: 'Registros guardados pela extensão, baixados fora da página do WhatsApp (funciona com ela travada). gravador.json = vida da sessão; abas.json = diário das abas do WhatsApp; erros-navegador.json = erros do navegador. Sem mensagens, contatos ou chaves.' },
      { nome: 'base.json', dados: J({ atendezap: chrome.runtime.getManifest().version, quando: d.toLocaleString('pt-BR'), navegador: navigator.userAgent }) },
      { nome: 'gravador.json', dados: J(g.gravador || []) }, { nome: 'abas.json', dados: J(g.abasLog || []) }, { nome: 'erros-navegador.json', dados: J(g.logBg || []) }].map((x) => ({ ...x, data: d }));
    const z = AZZIP.montar(ent), a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(z.partes, { type: 'application/zip' }));
    a.download = `atendezap-registros-${d.toISOString().slice(0, 16).replace(/[T:]/g, '-')}.zip`; document.body.append(a); a.click();
    m.textContent = 'Pronto: o .zip foi baixado. Envie ao Claude e pode fechar esta aba.';
  } catch (e) { m.textContent = 'Não consegui: ' + e.message; }
})();
