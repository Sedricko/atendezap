/**
 * Zap Responder — entrega as regras da planilha ao app (coluna A = palavra-chave, coluna B = resposta).
 * Projeto SEPARADO (script.google.com → Novo projeto): não mexe no script que gera a planilha.
 * Só lê. Protegido por código secreto (rode zrCriarCodigo uma vez).
 */
const ZR_VERSAO = '1.1.0';
const ZR_PLANILHA = 'COLE_AQUI_O_ID_DA_PLANILHA';   // "Cargas disponiveis"
const ZR_ABA = 'Página1';
const ZR_CIDADES = 'Ref_Cidades';   // coluna A: "Cidade (UF)" — para reconhecer rota que não está na lista

function doGet(e) {
  const codigo = PropertiesService.getScriptProperties().getProperty('ZR_CODIGO');
  if (!codigo || !e || !e.parameter || e.parameter.codigo !== codigo) return zrJson_({ ok: false, erro: 'código inválido' });
  const plan = SpreadsheetApp.openById(ZR_PLANILHA), aba = plan.getSheetByName(ZR_ABA);
  if (!aba) return zrJson_({ ok: false, erro: 'aba não encontrada: ' + ZR_ABA });
  const r = { ok: true, versao: ZR_VERSAO, regras: zrRegras_(aba.getLastRow() ? aba.getRange(1, 1, aba.getLastRow(), 2).getDisplayValues() : []) };
  // As cidades mudam quase nunca: só vão quando o app pede (uma vez por dia), para não baixar 100 KB a cada 5 minutos.
  const ref = e.parameter.cidades === '1' && plan.getSheetByName(ZR_CIDADES);
  if (ref && ref.getLastRow()) r.cidades = ref.getRange(1, 1, ref.getLastRow(), 1).getDisplayValues().map(function (l) { return String(l[0]).trim(); })
    .filter(function (c) { return /\([A-Z]{2}\)$/.test(c); });
  return zrJson_(r);
}

/** Linhas com palavra-chave (A) e resposta (B); linha sem resposta (ex.: status e resumo no topo) fica de fora. */
function zrRegras_(valores) {
  const regras = [];
  valores.forEach(function (l, i) {
    const chave = String(l[0] || '').trim(), resposta = String(l[1] || '').trim();
    if (chave && resposta) regras.push({ linha: i + 1, chave: chave, resposta: resposta });
  });
  return regras;
}

function zrJson_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/** Rode UMA vez pelo editor (▶ Executar): cria o código secreto e mostra em "Registro de execução". */
function zrCriarCodigo() {
  const c = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  PropertiesService.getScriptProperties().setProperty('ZR_CODIGO', c);
  Logger.log('Código do Zap Responder: ' + c);
}
