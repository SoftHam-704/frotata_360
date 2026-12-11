import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CORPUS_DRAFT_PATH = path.resolve(
  __dirname,
  '../../../../docs/00-alinhamento-corpus/rascunho-corpus-frotas360-contexto.md',
);

export interface IrisPhaseAHealth {
  phase: 'A';
  mode: 'disk';
  corpusLoaded: boolean;
  toolsEnabled: 0;
  warning: string;
}

export type IrisPhaseACategory =
  | 'DATA_BOUNDARY_REFUSAL'
  | 'PRODUCT_BOUNDARY'
  | 'REGULATORY_KNOWLEDGE'
  | 'GENERAL_GUIDANCE';

export interface IrisPhaseAResponse {
  phase: 'A';
  mode: 'disk';
  category: IrisPhaseACategory;
  refusedDataGuess: boolean;
  suggestedView: 'control-tower' | 'driver-zero-app' | 'design-system';
  answer: string;
  sources: string[];
}

function loadLocalCorpusText(): string | null {
  try {
    if (fs.existsSync(CORPUS_DRAFT_PATH)) {
      return fs.readFileSync(CORPUS_DRAFT_PATH, 'utf8');
    }
  } catch {
    // Fallback controlado
  }
  return null;
}

export function getIrisPhaseAHealth(): IrisPhaseAHealth {
  const corpusLoaded = loadLocalCorpusText() !== null;
  return {
    phase: 'A',
    mode: 'disk',
    corpusLoaded,
    toolsEnabled: 0,
    warning:
      'Modo fallback de disco ativo ate emissao de chave Read-Only no Storin (PLY-006).',
  };
}

const LIVE_DATA_QUESTION_REGEX =
  /\b(quantas|quantos|quanto economizei|meu risco|minha frota|hoje|neste mes|este mes|esta semana|vencem|qual motorista|qual placa|maior custo|abertas agora|autos abertos|tenho abert|minhas multas)\b/i;

/**
 * IRIS Fase A — Conhecimento Puro (PLY-006 + CODEX-DA-IRIS):
 * - tools: [] (zero leitura de banco de dados na Fase A);
 * - Lei Zero: recusa inventar qualquer numero vivo da frota do cliente (risco R-14);
 * - Responde regras de negocio, compliance CONTRAN 2026 e fronteiras §7 a partir do contexto.md.
 */
export function askIrisPhaseA(params: {
  question: string;
  tenantId: string;
}): IrisPhaseAResponse {
  const q = params.question.trim();
  const lower = q
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  // 1. Guarda da Lei Zero / Fronteira Fase A (nunca inventar dados vivos da frota)
  if (LIVE_DATA_QUESTION_REGEX.test(lower)) {
    return {
      phase: 'A',
      mode: 'disk',
      category: 'DATA_BOUNDARY_REFUSAL',
      refusedDataGuess: true,
      suggestedView: 'control-tower',
      answer:
        'Ainda estou operando na Fase A (Conhecimento) e nao tenho acesso de leitura ao banco de dados da sua frota — por isso nao vou chutar nenhum numero. Voce encontra esses indicadores exatos na Torre de Controle 360° (KPIs de Economia Real Auditada, Fila de Urgencia, Compliance Documental e Ranking por Motorista/Placa). A leitura direta pela IRIS entra na Fase B apos War Game dedicado.',
      sources: ['PLY-006', 'CODEX-DA-IRIS'],
    };
  }

  // 2. Fronteiras §7 (o que o Frotas 360 NAO faz)
  if (/\b(nf-e|nfe|ct-e|cte|mdf-e|mdfe|sefaz|nota fiscal|emite nota|emissao fiscal)\b/i.test(lower)) {
    return {
      phase: 'A',
      mode: 'disk',
      category: 'PRODUCT_BOUNDARY',
      refusedDataGuess: false,
      suggestedView: 'control-tower',
      answer:
        'O SoftHam Frotas 360 nao emite NF-e, CT-e ou MDF-e nem transmite documentos a SEFAZ na Fase 1. A emissao fiscal da casa e feita pelo MeuDFe. Quando o cliente usa ambos, o Frotas 360 pode ler o motorista vinculado ao MDF-e do MeuDFe apenas para sugerir o condutor de uma infracao.',
      sources: ['rascunho-corpus-frotas360-contexto.md §7'],
    };
  }

  if (/\b(pneu|pneus|recapagem|tanque|diesel|abastecimento|margem de frete)\b/i.test(lower)) {
    return {
      phase: 'A',
      mode: 'disk',
      category: 'PRODUCT_BOUNDARY',
      refusedDataGuess: false,
      suggestedView: 'control-tower',
      answer:
        'Gestao de pneus por eixo, recapagem, estoque de tanque de diesel e margem de frete por viagem sao responsabilidades do TyresControl. O Frotas 360 foca em multas (e-Frotas/SNE/NIC) e compliance documental, conversando pelas arestas com o TyresControl para sugerir o motorista da viagem.',
      sources: ['rascunho-corpus-frotas360-contexto.md §7'],
    };
  }

  if (/\b(livro-caixa|dre|contabilidade|fluxo de caixa)\b/i.test(lower)) {
    return {
      phase: 'A',
      mode: 'disk',
      category: 'PRODUCT_BOUNDARY',
      refusedDataGuess: false,
      suggestedView: 'control-tower',
      answer:
        'O Frotas 360 nao e sistema financeiro/caixa (esse e o QuickCash) nem contabilidade (MasterCount). Ele entrega o extrato forense de economia auditada em multas e o ranking de custo de infracoes por motorista e placa.',
      sources: ['rascunho-corpus-frotas360-contexto.md §7'],
    };
  }

  if (/\b(pix em lote|pagamento em lote|app nativo|play store|app store)\b/i.test(lower)) {
    return {
      phase: 'A',
      mode: 'disk',
      category: 'PRODUCT_BOUNDARY',
      refusedDataGuess: false,
      suggestedView: 'driver-zero-app',
      answer:
        'Na Fase 1 nao ha pagamento bancario/PIX em lote nem aplicativo nativo em loja. Para eliminar friccao na estrada, o motorista resolve a indicacao de condutor e acessa o CRLV-e em 2 toques via link seguro WhatsApp/PWA (Zero-App), sem instalar nada nem decorar senha.',
      sources: ['rascunho-corpus-frotas360-contexto.md §7'],
    };
  }

  // 3. Conhecimento Regulatorio & Operacional (E2)
  if (/\b(sne|40%|desconto)\b/i.test(lower)) {
    return {
      phase: 'A',
      mode: 'disk',
      category: 'REGULATORY_KNOWLEDGE',
      refusedDataGuess: false,
      suggestedView: 'control-tower',
      answer:
        'O desconto de 40% do SNE (CTB arts. 282-A e 284) e um beneficio legal do governo para pagamento ate o vencimento com renuncia de recurso. Por transparencia radical, o Frotas 360 NAO atribui esse desconto padrao como ganho do software: ele separa a referencia legal SNE da Economia Real Auditada (apenas prazos criticos <= 7 dias resgatados apos alerta + multas NIC evitadas no prazo).',
      sources: ['rascunho-corpus-frotas360-contexto.md §2, §6'],
    };
  }

  if (/\b(nic|indicacao|condutor|zero-app|zero app|motorista)\b/i.test(lower)) {
    return {
      phase: 'A',
      mode: 'disk',
      category: 'REGULATORY_KNOWLEDGE',
      refusedDataGuess: false,
      suggestedView: 'driver-zero-app',
      answer:
        'A multa NIC (CTB art. 257 § 8º) vale 2x a multa original e e aplicada quando a empresa (PJ) nao indica o condutor real dentro do prazo; a multa original continua devida, entao a exposicao total (multa + NIC) e 3x a multa original. No Fluxo Zero-App do Frotas 360, o motorista recebe um link seguro no WhatsApp (salvo apenas como hash SHA-256 no banco), valido ate o prazo legal informado, confirma os ultimos 4 digitos do CPF e escolhe "Assumir Indicacao" ou "Contestar com Motivo"; o aceite grava IP, data/hora e hash do termo na trilha WORM.',
      sources: ['rascunho-corpus-frotas360-contexto.md §2, §6'],
    };
  }

  if (/\b(certificado|e-cnpj|ecnpj|a1|art\.?\s*30|vencido|cofre)\b/i.test(lower)) {
    return {
      phase: 'A',
      mode: 'disk',
      category: 'REGULATORY_KNOWLEDGE',
      refusedDataGuess: false,
      suggestedView: 'control-tower',
      answer:
        'Pelo Art. 30 da Resolucao CONTRAN nº 1.026/2026, um certificado digital e-CNPJ A1 vencido bloqueia imediatamente qualquer operacao externa no segundo exato da expiracao. O Cofre A1 do Frotas 360 cifra o binario e a senha em AES-256-GCM (Envelope Encryption), dispara alertas em 60, 30, 15, 7 e 1 dia e impede o uso antes mesmo de decifrar se estiver vencido.',
      sources: ['rascunho-corpus-frotas360-contexto.md §2, §6', 'ADR-005'],
    };
  }

  if (/\b(crlv|webhook|serpro|efrotas|e-frotas|1s|23h)\b/i.test(lower)) {
    return {
      phase: 'A',
      mode: 'disk',
      category: 'REGULATORY_KNOWLEDGE',
      refusedDataGuess: false,
      suggestedView: 'control-tower',
      answer:
        'O SERPRO e-Frotas exige resposta HTTP 200 em menos de 1 segundo nos webhooks (falhas so sao reenviadas as 23h). Por isso o Frotas 360 usa Transactional Inbox no PostgreSQL (idempotencia por external_event_id + worker FOR UPDATE SKIP LOCKED). O CRLV-e e exclusivamente digital pela Resolucao CONTRAN nº 1.027/2026 e fica disponivel no link PWA do motorista.',
      sources: ['rascunho-corpus-frotas360-contexto.md §2, §6', 'ADR-003 rev. 2'],
    };
  }

  return {
    phase: 'A',
    mode: 'disk',
    category: 'GENERAL_GUIDANCE',
    refusedDataGuess: false,
    suggestedView: 'control-tower',
    answer:
      'Sou a IRIS na Fase A (Conhecimento) do SoftHam Frotas 360. Posso explicar regras do SNE 40%, multa NIC, Fluxo Zero-App do motorista, bloqueio de e-CNPJ A1 (Art. 30), CRLV-e digital, webhooks SERPRO e fronteiras com MeuDFe e TyresControl. Para consultar numeros vivos da sua frota, use a Torre de Controle 360°.',
    sources: ['rascunho-corpus-frotas360-contexto.md'],
  };
}
