// v1.68.1: página da extensão (processo próprio): baixa os registros mesmo com a aba do WhatsApp travada. Não fala com o WhatsApp.
(async () => {
  const m = document.getElementById('m');
  try {
    const CH = ['gravador', 'abasLog', 'logBg', 'sondaSep', 'logErros', 'diagEstado', 'desempHist', 'riscoDia', 'monitorBase', 'sondaBase', 'mapaBase', 'exploraBase', 'diagUltimo', 'versaoLog', 'VERSOES', 'INV_HIST', 'LAB_TESTES', 'ponteDia', 'envioUlt'];   // só chaves de registro/diagnóstico: nunca IA, planilha, convites, Spotify
    const J = (o) => JSON.stringify(o, (k, v) => (typeof v === 'string' ? v.replace(/\d{6,}/g, '#') : v), 1), d = new Date(), g = await chrome.storage.local.get(CH);
    const ent = [{ nome: 'LEIAME.txt', dados: 'Todos os registros que a extensão guarda (fora da página do WhatsApp; funciona com ela travada). sonda-separada.json = batida a cada minuto na aba (pingMs / SEM RESPOSTA). Números longos viram #. Sem mensagens, contatos, chaves, convites ou planilha.' },
      { nome: 'base.json', dados: J({ atendezap: chrome.runtime.getManifest().version, quando: d.toLocaleString('pt-BR'), navegador: navigator.userAgent }) }]
      .concat(CH.filter((k) => g[k] !== undefined).map((k) => ({ nome: (k === 'sondaSep' ? 'sonda-separada' : k) + '.json', dados: J(g[k]) }))).map((x) => ({ ...x, data: d }));
    const z = AZZIP.montar(ent), a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(z.partes, { type: 'application/zip' }));
    a.download = `atendezap-registros-${d.toISOString().slice(0, 16).replace(/[T:]/g, '-')}.zip`; document.body.append(a); a.click();
    m.textContent = 'Pronto: o .zip foi baixado. Envie ao Claude e pode fechar esta aba.';
  } catch (e) { m.textContent = 'Não consegui: ' + e.message; }
})();
