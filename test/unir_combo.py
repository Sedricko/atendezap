# Confere o combo (respostas que chamam outras) e o "Unir com outra…" (v1.67.0): python3 -I test/unir_combo.py   (usa a página falsa e a wa-js simulada do smoke.py)
import asyncio, sys, tempfile, os, re, json
sys.argv = ['x', tempfile.mkdtemp()]
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'smoke.py')).read()
exec(src[:src.index('async def main():')])
EXT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(tempfile.mkdtemp(), headless=True, channel='chromium', args=[f'--disable-extensions-except={EXT}', f'--load-extension={EXT}'], viewport={'width': 1400, 'height': 860})
        await ctx.route('https://web.whatsapp.com/**', lambda r: r.fulfill(status=200, content_type='text/html', body=FAKE))
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker')
        await sw.evaluate("""chrome.storage.local.set({ acessoExigir: false, respostasRapidas: [
           {id:'r2', atalho:'rastreio', titulo:'Numero do rastreio', categoriaId:'c2', acoes:[{id:'b',tipo:'texto',texto:'Seu rastreio'}]},
           {id:'r4', atalho:'doc', titulo:'Documento', categoriaId:'c2', acoes:[{id:'d',tipo:'texto',texto:'Segue o documento'}]},
           {id:'r9', atalho:'combo', titulo:'COMBO ANTIGO', categoriaId:'c3', acoes:[{id:'x1',tipo:'resposta',respostaId:'r2'},{id:'x2',tipo:'espera',segundos:1},{id:'x3',tipo:'resposta',respostaId:'r4'},{id:'x4',tipo:'resposta',respostaId:'APAGADA'}]}],
          categorias: [{id:'c2', nome:'Rastreamento', cor:'#3b82f6'},{id:'c3', nome:'Combo', cor:'#ef4444'}], assinatura: {ativo:false} })""")
        page = await ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await page.goto('https://web.whatsapp.com/'); await page.wait_for_timeout(1200); await page.evaluate(STUB); await page.wait_for_timeout(2500)
        await page.locator('#az-panel .handle').click(); await page.wait_for_timeout(800)
        # 1) combo antigo: roda as duas respostas e AVISA da apagada
        await page.evaluate("window.__log.length = 0")
        await page.locator('#az-panel .ir:has-text("COMBO ANTIGO") .ib.send').first.click(); await page.wait_for_timeout(5500)
        log1 = await page.evaluate("window.__log.filter(x => x[0] === 'text').map(x => x[1])")
        aviso = await page.evaluate("[...document.querySelector('#az-panel').shadowRoot.querySelectorAll('.toast')].map(t => t.innerText).join('|')")
        # 2) prévia (olho) mostra o NOME da resposta chamada e o aviso da apagada
        await page.locator('#az-panel .ir:has-text("COMBO ANTIGO") .ib[title="Visualizar"]').first.click(); await page.wait_for_timeout(300)
        previa = await page.evaluate("document.querySelector('#az-panel').shadowRoot.querySelector('.iprev')?.innerText || ''")
        # 3) Unir com outra…
        await page.locator('#az-panel .ir:has-text("Numero do rastreio") .ib[title="Opções"]').first.click(); await page.wait_for_timeout(200)
        await page.locator('#az-panel .imenu button:has-text("Unir com outra")').first.click(); await page.wait_for_timeout(300)
        await page.locator('#az-panel .pedplano select').first.select_option(label='Documento')
        await page.locator('#az-panel .pedplano button:has-text("Unir")').first.click(); await page.wait_for_timeout(1200)
        novo = await sw.evaluate("chrome.storage.local.get('respostasRapidas').then(d => d.respostasRapidas.filter(r => r.titulo === 'Numero do rastreio + Documento'))")
        await page.evaluate("window.__log.length = 0")
        await page.locator('#az-panel .ir:has-text("Numero do rastreio + Documento") .ib.send').first.click(); await page.wait_for_timeout(5000)
        log2 = await page.evaluate("window.__log.filter(x => x[0] === 'text').map(x => x[1])")
        r = {'combo_antigo_manda_as_duas': log1 == ['Seu rastreio', 'Segue o documento'], 'avisa_resposta_apagada': 'apagada' in aviso, 'previa_mostra_nomes': 'Executa: Numero do rastreio' in previa and 'resposta apagada' in previa,
             'unir_criou': len(novo) == 1 and [a['tipo'] for a in novo[0]['acoes']] == ['resposta', 'espera', 'resposta'] and [a.get('respostaId') for a in novo[0]['acoes'] if a['tipo'] == 'resposta'] == ['r2', 'r4'], 'unir_roda': log2 == ['Seu rastreio', 'Segue o documento'], 'sem_erro': errs == []}
        print(json.dumps(r, ensure_ascii=False, indent=1)); print(errs, log1, log2, aviso[:120])
        sys.exit(0 if all(r.values()) else 1)
asyncio.run(main())
