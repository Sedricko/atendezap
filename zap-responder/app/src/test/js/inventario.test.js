// Confere o inventário do WhatsApp Web (chaves, limites, funções e o que mudou) fora do celular: node app/src/test/js/inventario.test.js
const vm=require('vm'),fs=require('fs');
const src=fs.readFileSync(__dirname + '/../../main/assets/ponte.js','utf8');
let saved='', texto='', eventos=[];
const Z=new Proxy({ inventarioAnterior:()=>saved, inventario:(a,t)=>{saved=a;texto=t;}, evento:(o,m)=>eventos.push(o+': '+m), sondaLigada:()=>true, presencaDisponivel:()=>false, loteFila:()=>false, estado(){}, recuperarDesde:()=>0 },{get:(t,k)=>k in t?t[k]:(()=>0)});
function mk(ab,fns,ver){return {ZapAndroid:Z,__zapVersao:ver,WPP:{conn:{getABProps:()=>ab,isAuthenticated:()=>true},whatsapp:{functions:fns,UserPrefs:{}}},setTimeout:(f)=>{try{f()}catch(e){console.log('ERRO',e.message)}},setInterval:()=>0,addEventListener(){},document:{},console,location:{host:'x'},navigator:{},Date,Object,JSON,String,Array,Math,RegExp}}
function roda(ab,fns,ver){const w=mk(ab,fns,ver);w.window=w;try{vm.runInNewContext(src,w)}catch(e){console.log('load err',e.message)}}
roda([{name:'group_size_limit',configValue:1500},{name:'a_flag',configValue:true}],{getMe(){},foo(){}},'2.3000.1');
console.log('1ª:',texto.split('\n').slice(0,3).join(' | '));
roda([{name:'group_size_limit',configValue:1024},{name:'b_flag',configValue:true},{name:'status_max_x',configValue:30}],{foo(){},bar(){}},'2.3000.2');
console.log('2ª:\n'+texto); console.log(eventos);
const assert = require('assert');
assert(/group_size_limit: 1500 → 1024/.test(texto) && /funções novas: bar/.test(texto) && /chaves novas: b_flag, status_max_x/.test(texto) && eventos.length === 1, 'inventário não comparou');
console.log('inventario ok');
