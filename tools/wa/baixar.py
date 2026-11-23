#!/usr/bin/env python3
"""Baixa o código-fonte PÚBLICO do WhatsApp Web (os mesmos .js que o navegador recebe) e indexa por módulo, para LER o que a extensão não alcança
(corpo das funções assíncronas, tratamento de erro, limites). Uso:
  python3 tools/wa/baixar.py baixar PASTA        # baixa index + todos os .js do rsrcMap (~70 MB) e cria PASTA/mods.pkl
  python3 tools/wa/baixar.py ver PASTA NomeModulo # imprime o código do módulo (ex.: WAWebFetchPrekeysJob)
  python3 tools/wa/baixar.py achar PASTA texto    # lista os módulos que contêm o texto
  python3 tools/wa/baixar.py vigiar PASTA         # grava docs/wa-base.json: para cada função que a wa-js/ponte usa, em que módulo ela está e o "hash" do módulo (versão atual = referência)
  python3 tools/wa/baixar.py comparar PASTA       # compara a versão baixada com docs/wa-base.json: função que SUMIU, que MUDOU DE MÓDULO, módulo que mudou de texto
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
import hashlib, json
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BASE = RAIZ + '/docs/wa-base.json'
def nomes_usados():
    """Funções do WhatsApp que a wa-js (lib/wppconnect-wa.js) procura pelo NOME (exportModule) e as que a ponte chama (WPP.whatsapp.functions.x)."""
    t = open(RAIZ + '/lib/wppconnect-wa.js', errors='ignore').read()
    ns = set()
    for m in re.finditer(r'exportModule\)\(t,\{(.*?)\},', t):
        ns.update(re.findall(r'"([A-Za-z_][A-Za-z0-9_]{3,})"', m.group(1)))
    b = open(RAIZ + '/page/bridge.js', errors='ignore').read()
    ns.update(re.findall(r'(?:functions|F|FN)\??\.([A-Za-z_][A-Za-z0-9_]{3,})', b))
    m = re.search(r'ESPERADO_WAJS = \[(.*?)\];', b, re.S)   # pares Objeto.método que a wa-js chama (o curador da ponte)
    if m: ns.update(x.split('.')[1] for x in re.findall(r'"([A-Za-z]+\.[A-Za-z_][A-Za-z0-9_]*)"', m.group(1)))
    return ns
def mapa_exports(mods, nomes):
    """função -> {módulo: hash do texto}; só módulos que EXPORTAM a função (l.nome=…)."""
    por = {}
    pad = re.compile(r'[,;{}()]\s*[A-Za-z_$][\w$]?\.([A-Za-z_][A-Za-z0-9_]{3,})=')
    for mod, txt in mods.items():
        ex = set(pad.findall(txt[-6000:])) & nomes
        for f in ex: por.setdefault(f, {})[mod] = hashlib.sha1(txt.encode('utf8', 'ignore')).hexdigest()[:10]
    return por
def versao(d):
    m = re.search(r'"rev":(\d+)', open(d + '/index.html', errors='ignore').read()); return m.group(1) if m else '?'
def vigiar(d):
    mods = pickle.load(open(d + '/mods.pkl', 'rb')); nomes = nomes_usados(); por = mapa_exports(mods, nomes)
    json.dump({'versao': versao(d), 'modulos': len(mods), 'funcoes': por, 'semModulo': sorted(nomes - set(por))}, open(BASE, 'w'), indent=0, sort_keys=True)
    print(f'{len(nomes)} funções vigiadas, {len(por)} achadas em módulos, {len(nomes - set(por))} sem módulo (a wa-js as acha de outro jeito)')
def comparar(d):
    base = json.load(open(BASE)); mods = pickle.load(open(d + '/mods.pkl', 'rb')); por = mapa_exports(mods, set(base['funcoes']) | set(base['semModulo']))
    sumiu, moveu, mudou = [], [], 0
    for f, ms in base['funcoes'].items():
        novo = por.get(f, {})
        if not novo: sumiu.append(f)
        elif not (set(novo) & set(ms)): moveu.append(f'{f}: {sorted(ms)} -> {sorted(novo)}')
        else: mudou += sum(1 for m in ms if m in novo and novo[m] != ms[m])
    achou_agora = [f for f in base['semModulo'] if f in por]
    if base.get('modulos') and len(mods) < 0.8 * base['modulos']:
        print(f"ATENÇÃO: só {len(mods)} módulos baixados (a base tem {base['modulos']}): o WhatsApp serviu outra variante/menos arquivos (ex.: Business x comum). O resultado abaixo NÃO é confiável: 'SUMIRAM' pode ser só módulo que não veio.")
    print(f"base {base['versao']} -> nova {versao(d)}\nSUMIRAM ({len(sumiu)}): {sumiu}\nMUDARAM DE MÓDULO ({len(moveu)}):\n" + '\n'.join(moveu) + f"\nmódulos com texto diferente (informativo; o hash muda por qualquer ajuste): {mudou}\npassaram a ter módulo: {achou_agora}")
if __name__ == '__main__':
    a = sys.argv[1:]
    if len(a) >= 2 and a[0] == 'baixar': baixar(a[1])
    elif len(a) >= 3 and a[0] == 'ver': print(pickle.load(open(a[1] + '/mods.pkl', 'rb')).get(a[2], 'módulo não achado'))
    elif len(a) >= 3 and a[0] == 'achar': print('\n'.join(k for k, v in pickle.load(open(a[1] + '/mods.pkl', 'rb')).items() if a[2] in v)[:6000])
    elif len(a) >= 2 and a[0] == 'vigiar': vigiar(a[1])
    elif len(a) >= 2 and a[0] == 'comparar': comparar(a[1])
    else: print(__doc__)
