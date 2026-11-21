// AtendeZap — guarda contra a desconexão FALSA do WhatsApp Web (`Socket.logout('unknown_companion')`).
// Pelo código público do WhatsApp Web (WAWebInitFromStorage): no boot ele lê getLastMobilePlatform() = userPrefsIdb.get(...), que devolve NULL enquanto as preferências do IndexedDB ainda
// não carregaram ("called before init"); com null chama Socket.logout('unknown_companion'), que manda `remove-companion-device` e APAGA o login. Aqui, antes de deixar desconectar por esse motivo,
// espera `userPrefsIdb.init()` (até 8 s) e confere de novo: se a plataforma existe, era corrida de carregamento: NÃO desconecta e recarrega a página (no máx. 3× em 10 min).
// Todo logout (qualquer motivo) vai para o registro (`evento`) com o motivo, para a gente saber por que o login caiu. Mesma lógica do app (assets/ponte.js).
(function (g) {
  'use strict';
  function instalar(Socket, ctx) {
    if (!Socket || Socket.__azGuarda || typeof Socket.logout !== 'function') return false;
    const orig = Socket.logout, estado = { n: 0, desde: 0 };
    Socket.logout = function (motivo) {
      const args = arguments, self = this;
      try { ctx.evento(`logout pedido (motivo: ${String(motivo).slice(0, 40)}) · ${String(new Error().stack || '').split('\n').slice(2, 5).map((l) => l.trim().replace(/https?:\/\/\S+\//g, '').slice(0, 90)).join(' | ')}`); } catch { /* só anotação */ }
      try {
        if (motivo === 'unknown_companion') {
          const agora = Date.now(); if (agora - estado.desde > 600000) { estado.desde = agora; estado.n = 0; }
          if (estado.n < 3) {
            estado.n++;
            let idb = null, mp = null; try { idb = ctx.modulo('WAWebUserPrefsIndexedDBStorage').userPrefsIdb; mp = ctx.modulo('WAWebMobilePlatformPersistence'); } catch { /* sem os módulos */ }
            ctx.evento('o WhatsApp Web ia se desconectar sozinho (unknown_companion); preferências ' + (idb && idb.loadedUserPrefs ? 'já carregadas' : 'ainda NÃO carregadas') + ': conferindo');
            const espera = new Promise((res) => setTimeout(res, 8000));
            const carga = idb && idb.init ? Promise.race([Promise.resolve(idb.init()).catch(() => {}), espera]) : espera;
            return carga.then(() => {
              let plat = null; try { plat = mp && mp.getLastMobilePlatform(); } catch { /* sem leitura */ }
              if (plat) { ctx.evento('FALSO ALARME: os dados do login existem (plataforma ' + String(plat).slice(0, 12) + '); não desconectei, recarregando a página'); setTimeout(() => { try { ctx.recarregar(); } catch { /* sem recarga */ } }, 300); return undefined; }
              ctx.evento('os dados do login realmente não existem: deixei desconectar');
              return orig.apply(self, args);
            });
          }
        }
      } catch { /* na dúvida, o WhatsApp faz o que ia fazer */ }
      return orig.apply(this, args);
    };
    Socket.__azGuarda = true; ctx.evento('guarda contra desconexão falsa instalada');
    return true;
  }
  g.AZGUARDA = { instalar };
})(typeof window !== 'undefined' ? window : globalThis);
