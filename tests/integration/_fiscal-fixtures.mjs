import { buildFiscalAccessKey } from '../../packages/shared-domain/src/fiscal-access-key.ts';

/** Fixtures SINTETICAS de documentos fiscais (chaves com DV valido geradas por helper). Nao e teste. */
export const STORE = '12345678000195';
export const OTHER = '98765432000110';
export const CHASSIS = '9BWZZZ377VT004251';
export const key = (model, number, issuer = STORE) => buildFiscalAccessKey({ issuerDocument: issuer, model, number });
const prot = (tag, chTag, k, cStat = 100) => `<${tag}><infProt><${chTag}>${k}</${chTag}><nProt>135260000123456</nProt><cStat>${cStat}</cStat></infProt></${tag}>`;

export function nfeXml(k, { emit = STORE, dest = OTHER, tpNF = 1, nNF, vNF = '50000.00', withProt = true, cStat = 100, chassis = CHASSIS } = {}) {
  const n = nNF ?? Number(k.slice(25, 34));
  return `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe${k}" versao="4.00">
<ide><mod>55</mod><serie>1</serie><nNF>${n}</nNF><dhEmi>2026-12-01T10:00:00-03:00</dhEmi><tpNF>${tpNF}</tpNF></ide>
<emit><CNPJ>${emit}</CNPJ><xNome>Emitente SA</xNome></emit><dest><CNPJ>${dest}</CNPJ><xNome>Destino LTDA</xNome></dest>
<det nItem="1"><prod><xProd>Veiculo</xProd><qCom>1.0000</qCom><vProd>${vNF}</vProd>${chassis ? `<veicProd><chassi>${chassis}</chassi></veicProd>` : ''}</prod></det>
<total><ICMSTot><vNF>${vNF}</vNF></ICMSTot></total></infNFe></NFe>${withProt ? prot('protNFe', 'chNFe', k, cStat) : ''}</nfeProc>`;
}
export function cteXml(k, { emit = STORE, rem = OTHER, dest = '11222333000181', toma = '0', vTPrest = '1234.56', nfes = [], withProt = true } = {}) {
  const n = Number(k.slice(25, 34));
  return `<?xml version="1.0"?><cteProc xmlns="http://www.portalfiscal.inf.br/cte" versao="3.00"><CTe><infCte Id="CTe${k}" versao="3.00">
<ide><mod>57</mod><serie>1</serie><nCT>${n}</nCT><dhEmi>2026-12-02T08:30:00-03:00</dhEmi><UFIni>PE</UFIni><UFFim>SP</UFFim><toma3><toma>${toma}</toma></toma3></ide>
<emit><CNPJ>${emit}</CNPJ><xNome>Transportadora SA</xNome></emit><rem><CNPJ>${rem}</CNPJ><xNome>Remetente</xNome></rem><dest><CNPJ>${dest}</CNPJ><xNome>Destinatario</xNome></dest>
<vPrest><vTPrest>${vTPrest}</vTPrest></vPrest>
<infCTeNorm><infDoc>${nfes.map((c) => `<infNFe><chave>${c}</chave></infNFe>`).join('')}</infDoc></infCTeNorm></infCte></CTe>${withProt ? prot('protCTe', 'chCTe', k) : ''}</cteProc>`;
}
export function mdfeXml(k, { emit = STORE, ctes = [], nfes = [], placa = 'ABC1D23' } = {}) {
  const n = Number(k.slice(25, 34));
  return `<?xml version="1.0"?><mdfeProc xmlns="http://www.portalfiscal.inf.br/mdfe" versao="3.00"><MDFe><infMDFe Id="MDFe${k}" versao="3.00">
<ide><mod>58</mod><serie>1</serie><nMDF>${n}</nMDF><dhEmi>2026-12-03T06:00:00-03:00</dhEmi><UFIni>PE</UFIni><UFFim>BA</UFFim></ide>
<emit><CNPJ>${emit}</CNPJ><xNome>Transportadora SA</xNome></emit>
<infModal><rodo><veicTracao><placa>${placa}</placa></veicTracao></rodo></infModal>
<infDoc><infMunDescarga><cMunDescarga>2927408</cMunDescarga>${ctes.map((c) => `<infCTe><chCTe>${c}</chCTe></infCTe>`).join('')}${nfes.map((c) => `<infNFe><chNFe>${c}</chNFe></infNFe>`).join('')}</infMunDescarga></infDoc>
</infMDFe></MDFe>${prot('protMDFe', 'chMDFe', k)}</mdfeProc>`;
}

