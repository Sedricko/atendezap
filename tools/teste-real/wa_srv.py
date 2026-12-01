# Navegador do WhatsApp Web mantido aberto. Comandos: JS em wasessao/cmd.js -> resposta em wasessao/out.json; qr.png a cada 3 s.
import asyncio, os, json
from playwright.async_api import async_playwright
UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
D=os.environ.get('WA_DIR','/tmp/wasessao')
EXT=os.environ.get('EXT','/home/user/atendezap')
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(D+'/perfil', headless=False, user_agent=UA, viewport={'width':1100,'height':760}, locale='pt-BR',
            args=['--no-sandbox','--headless=new','--disable-extensions-except='+EXT,'--load-extension='+EXT])
        pg = ctx.pages[0] if ctx.pages else await ctx.new_page()
        await pg.goto('https://web.whatsapp.com/', wait_until='domcontentloaded', timeout=60000)
        n=0
        while True:
            await asyncio.sleep(1); n+=1
            if os.path.exists(D+'/cmd.js'):
                js=open(D+'/cmd.js').read(); os.remove(D+'/cmd.js')
                try: r=await asyncio.wait_for(pg.evaluate(js), 70); out={'ok':True,'r':r}
                except Exception as e: out={'ok':False,'erro':type(e).__name__+' '+str(e)[:500]}
                open(D+'/out.json','w').write(json.dumps(out,ensure_ascii=False,default=str))
            if n%3==0:
                try: await pg.locator('canvas').first.screenshot(path=D+'/qr.png', timeout=2000)
                except Exception: pass
            if os.path.exists(D+'/parar'): break
        await ctx.close()
asyncio.run(main())
