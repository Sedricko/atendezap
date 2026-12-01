#!/bin/bash
cd "$(dirname "$0")"; export WA_DIR=${WA_DIR:-/tmp/wasessao}
rm -f $WA_DIR/out.json; cp "$WA_DIR/$1" $WA_DIR/cmd.js
for i in $(seq 1 $(( ${2:-120} / 3 ))); do sleep 3; [ -f $WA_DIR/out.json ] && break; done
python3 -I -c "
import json
try:
    d=json.load(open('$WA_DIR/out.json')); print(json.dumps(d.get('r') if d.get('ok') else d,ensure_ascii=False))
except Exception as e: print('sem resultado',e)"
