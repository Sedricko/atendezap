#!/usr/bin/env python3
"""Baixa o código-fonte PÚBLICO do WhatsApp Web (os mesmos .js que o navegador recebe) e indexa por módulo, para LER o que a extensão não alcança
(corpo das funções assíncronas, tratamento de erro, limites). Uso:
  python3 tools/wa/baixar.py baixar PASTA        # baixa index + todos os .js do rsrcMap (~70 MB) e cria PASTA/mods.pkl
  python3 tools/wa/baixar.py ver PASTA NomeModulo # imprime o código do módulo (ex.: WAWebFetchPrekeysJob)
  python3 tools/wa/baixar.py achar PASTA texto    # lista os módulos que contêm o texto
Nada disto vai para o repositório: PASTA fica fora dele (fora do git)."""
import glob, os, pickle, re, subprocess, sys
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
def curl(url, out):
    return subprocess.run(['curl', '-sS', '-m', '90', '-L', '-A', UA, '-H', 'Accept-Language: pt-BR,pt;q=0.9', '-H', 'Sec-Fetch-Dest: document', '-H', 'Sec-Fetch-Mode: navigate', '-o', out, url]).returncode
def baixar(d):
    os.makedirs(d + '/js', exist_ok=True)
    if curl('https://web.whatsapp.com/', d + '/index.html'): sys.exit('não consegui abrir web.whatsapp.com')
    h = open(d + '/index.html', errors='ignore').read()
    srcs = sorted(set(x.replace('\\/', '/') for x in re.findall(r'"type":"js","src":"(https:[^"]+)"', h)) | set(re.findall(r'https://static\.whatsapp\.net/rsrc\.php[^"\' ]*\.js', h)))
    print(len(srcs), 'arquivos')
    for i, u in enumerate(srcs): curl(u, f'{d}/js/{i}.js')
    mods = {}
    for f in sorted(glob.glob(d + '/js/*.js')):
        for p in re.split(r'(?=__d\("[A-Za-z0-9_.$-]+",\[)', open(f, errors='ignore').read()):
            m = re.match(r'__d\("([^"]+)"', p)
            if m: mods.setdefault(m.group(1), p)
    pickle.dump(mods, open(d + '/mods.pkl', 'wb')); print(len(mods), 'módulos')
if __name__ == '__main__':
    a = sys.argv[1:]
    if len(a) >= 2 and a[0] == 'baixar': baixar(a[1])
    elif len(a) >= 3 and a[0] == 'ver': print(pickle.load(open(a[1] + '/mods.pkl', 'rb')).get(a[2], 'módulo não achado'))
    elif len(a) >= 3 and a[0] == 'achar': print('\n'.join(k for k, v in pickle.load(open(a[1] + '/mods.pkl', 'rb')).items() if a[2] in v)[:6000])
    else: print(__doc__)
