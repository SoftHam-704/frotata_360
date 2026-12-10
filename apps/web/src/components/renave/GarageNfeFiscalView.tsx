import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileCheck2,
  FileCode2,
  FileText,
  GitCompareArrows,
  Play,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import {
  fetchRenaveDealerOverviewApi,
  type CompanySettingsApiRecord,
  type RenaveDealerOverviewApi,
} from '../../lib/apiClient';
import { CrudField, CrudFormSection, CrudInput, CrudSelect } from '../crud/CrudFormSection';
import { MercosulPlate } from '../crud/MercosulPlate';
import { StatusPill } from '../crud/StatusPill';
import { PetrolAtmosphere, ReticleMark } from '../ui/PetrolAtmosphere';

type NfeSubTab = 'preview' | 'rules' | 'reconcile' | 'events';

type FiscalOpId =
  | 'COMPRA_PF_USADO'
  | 'VENDA_USADO_PROPRIO'
  | 'TROCA_SIMULTANEA'
  | 'CONSIGNACAO_ENTRADA'
  | 'CONSIGNACAO_VENDA'
  | 'DEVOLUCAO_VENDA';

interface FiscalOpMeta {
  id: FiscalOpId;
  label: string;
  direction: 'ENTRADA' | 'SAIDA' | 'DUPLA';
  natOp: string;
  finNFe: string;
  cfopInternal: string;
  cfopInterstate: string;
  cstNormal: string;
  csosnSimples: string;
  icmsBaseNote: string;
  renaveSequence: string;
  note: string;
}

const FISCAL_OPERATIONS: FiscalOpMeta[] = [
  {
    id: 'COMPRA_PF_USADO',
    label: 'Compra de Usado de Pessoa Física (NF-e Entrada)',
    direction: 'ENTRADA',
    natOp: 'Compra de veiculo usado para comercializacao',
    finNFe: '1 — NF-e Normal (Entrada emitida pela loja)',
    cfopInternal: '1.102',
    cfopInterstate: '2.102',
    cstNormal: '041 (Nao tributada / entrada PF)',
    csosnSimples: '400 (Nao tributada no Simples)',
    icmsBaseNote: 'Sem credito de ICMS; registra custo de aquisicao (Lei 9.716/98 e credito presumido IBS/CBS art. 171).',
    renaveSequence: 'NF-e Entrada autorizada -> Entrada RENAVE (Art. 15)',
    note: 'PF nao emite nota: a loja e emitente e o vendedor figura como remetente.',
  },
  {
    id: 'VENDA_USADO_PROPRIO',
    label: 'Venda de Usado do Estoque Próprio (NF-e Saída)',
    direction: 'SAIDA',
    natOp: 'Venda de veiculo usado adquirido de terceiros',
    finNFe: '1 — NF-e Normal (Saida)',
    cfopInternal: '5.102',
    cfopInterstate: '6.102',
    cstNormal: '020 (Com reducao de base estadual)',
    csosnSimples: '102 (Tributada Simples sem credito)',
    icmsBaseNote: 'Reducao de base ICMS parametrizada por UF pelo contador (Conv. ICM 15/81).',
    renaveSequence: 'NF-e Saida autorizada -> Saida RENAVE + ATPV-e (Art. 18)',
    note: 'Valor da NF-e precisa coincidir com a proposta e o registro RENAVE (Art. 29).',
  },
  {
    id: 'TROCA_SIMULTANEA',
    label: 'Troca de Veículo (Entrada + Saída separadas)',
    direction: 'DUPLA',
    natOp: 'Compra (1.102) + Venda (5.102) em notas distintas',
    finNFe: '1 — Duas NF-e distintas (nunca compensar valores)',
    cfopInternal: '1.102 + 5.102',
    cfopInterstate: '2.102 + 6.102',
    cstNormal: '041 (Entr.) / 020 (Saida)',
    csosnSimples: '400 (Entr.) / 102 (Saida)',
    icmsBaseNote: 'Cada veiculo tem sua propria NF-e, seu valor integral e seu registro RENAVE.',
    renaveSequence: 'NF-e Entrada + NF-e Saida -> 2 registros RENAVE vinculados',
    note: 'Nunca abater o valor do usado na nota da venda.',
  },
  {
    id: 'CONSIGNACAO_ENTRADA',
    label: 'Consignação — Entrada Simbólica (Art. 20)',
    direction: 'ENTRADA',
    natOp: 'Entrada de veiculo recebido em consignacao',
    finNFe: '1 — NF-e Normal (Entrada simbolica)',
    cfopInternal: '1.917',
    cfopInterstate: '2.917',
    cstNormal: '041 / Conforme UF',
    csosnSimples: '400 / Conforme UF',
    icmsBaseNote: 'Exige contrato eletronico de consignacao no RENAVE antes de anunciar.',
    renaveSequence: 'Contrato RENAVE -> NF-e Entrada 1.917 -> Estoque Consignado',
    note: 'Distinguir contrato por comissao (Anexo III) vs estimatorio (Anexo I) no Simples.',
  },
  {
    id: 'CONSIGNACAO_VENDA',
    label: 'Consignação — Venda ao Comprador Final',
    direction: 'SAIDA',
    natOp: 'Venda de veiculo recebido em consignacao',
    finNFe: '1 — NF-e Normal (Saida consignada)',
    cfopInternal: '5.115',
    cfopInterstate: '6.115',
    cstNormal: '020 / Conforme UF',
    csosnSimples: '102 / Comissao separada',
    icmsBaseNote: 'Propriedade transfere apos ATPV-e do consignante; comissao e receita distinta.',
    renaveSequence: 'NF-e 5.115 -> Saida Consignada RENAVE -> ATPV-e',
    note: 'Verificar regra estadual sobre devolucao simbolica (5.919) com o contador.',
  },
  {
    id: 'DEVOLUCAO_VENDA',
    label: 'Devolução de Venda (com NF-e Referenciada)',
    direction: 'ENTRADA',
    natOp: 'Devolucao de venda de veiculo usado',
    finNFe: '4 — NF-e de Devolucao (grupo NFref/refNFe obrigatorio)',
    cfopInternal: '1.202',
    cfopInterstate: '2.202',
    cstNormal: 'Espelho da NF-e original',
    csosnSimples: 'Espelho da NF-e original',
    icmsBaseNote: 'Referencia obrigatoria a chave de 44 digitos da NF-e de venda original.',
    renaveSequence: 'NF-e Devolucao -> Reentrada / Estorno coordenado no RENAVE',
    note: 'Fora do prazo de cancelamento, o caminho legal e devolucao documentada.',
  },
];

interface FiscalRuleRow {
  id: string;
  operation: string;
  ufPair: string;
  regime: string;
  cfop: string;
  cstCsosn: string;
  ibsCbs: string;
  approvedByAccountant: boolean;
}

const INITIAL_RULES: FiscalRuleRow[] = [
  {
    id: 'r1',
    operation: 'Compra Usado PF (Entrada)',
    ufPair: 'PE -> PE',
    regime: 'Simples Nacional',
    cfop: '1.102',
    cstCsosn: 'CSOSN 400',
    ibsCbs: 'Obrig. Simples 01/03/2027',
    approvedByAccountant: true,
  },
  {
    id: 'r2',
    operation: 'Venda Usado Estoque',
    ufPair: 'PE -> PE',
    regime: 'Simples Nacional',
    cfop: '5.102',
    cstCsosn: 'CSOSN 102',
    ibsCbs: 'Obrig. Simples 01/03/2027',
    approvedByAccountant: true,
  },
  {
    id: 'r3',
    operation: 'Venda Usado Estoque',
    ufPair: 'PE -> PE',
    regime: 'Lucro Presumido',
    cfop: '5.102',
    cstCsosn: 'CST 020 (Red. BC UF)',
    ibsCbs: 'IBS 0,1% + CBS 0,9% (2026)',
    approvedByAccountant: false,
  },
  {
    id: 'r4',
    operation: 'Venda Interestadual Usado',
    ufPair: 'PE -> Outras UFs',
    regime: 'Lucro Presumido',
    cfop: '6.102',
    cstCsosn: 'CST 020 + DIFAL check',
    ibsCbs: 'IBS 0,1% + CBS 0,9% (2026)',
    approvedByAccountant: false,
  },
  {
    id: 'r5',
    operation: 'Consignação (Entrada)',
    ufPair: 'PE -> PE',
    regime: 'Todos',
    cfop: '1.917',
    cstCsosn: 'CST 041 / CSOSN 400',
    ibsCbs: 'Conforme contrato Art. 20',
    approvedByAccountant: false,
  },
];

function fmtBrl(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return 'R$ 0,00';
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

interface GarageNfeFiscalViewProps {
  authToken: string;
  companySettings: CompanySettingsApiRecord | null;
  onNavigate?: (
    target: 'dealer-stock' | 'dealer-entry' | 'dealer-sale' | 'dealer-renave-book' | 'company-settings',
  ) => void;
}

export function GarageNfeFiscalView({
  authToken,
  companySettings,
  onNavigate,
}: GarageNfeFiscalViewProps) {
  const [subTab, setSubTab] = useState<NfeSubTab>('preview');
  const [data, setData] = useState<RenaveDealerOverviewApi | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [selectedOp, setSelectedOp] = useState<FiscalOpId>('VENDA_USADO_PROPRIO');
  const [simStep, setSimStep] = useState<number>(0);
  const [rules, setRules] = useState<FiscalRuleRow[]>(INITIAL_RULES);
  const [exportFeedback, setExportFeedback] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const ov = await fetchRenaveDealerOverviewApi(authToken);
      setData(ov);
      setSelectedVehicleId((prev) => prev || ov.vehicles[0]?.id || '');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const pilotUf = companySettings?.profile?.uf || data?.pilotUf || 'PE';
  const taxRegime = companySettings?.profile?.taxRegime || 'SIMPLES_NACIONAL';
  const nfeProvider = companySettings?.profile?.nfeIssuerProvider || 'NAO_CONFIGURADO';
  const vehicles = data?.vehicles ?? [];
  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedVehicleId) ?? vehicles[0] ?? null,
    [vehicles, selectedVehicleId],
  );
  const opMeta = useMemo(
    () => FISCAL_OPERATIONS.find((o) => o.id === selectedOp) ?? FISCAL_OPERATIONS[1],
    [selectedOp],
  );

  const certReady = Boolean(
    companySettings?.readiness?.items?.find((i) => i.id === 'CERTIFICADO_A1')?.status === 'ok',
  );
  const operationValueCents =
    selectedOp === 'COMPRA_PF_USADO'
      ? selectedVehicle?.purchaseValueCents ?? 0
      : selectedVehicle?.saleValueCents ?? selectedVehicle?.purchaseValueCents ?? 0;

  // Ano teste 2026 (LC 214/2025 arts. 343 e 346): 0,1% IBS + 0,9% CBS
  const ibsTestCents = Math.round(operationValueCents * 0.001);
  const cbsTestCents = Math.round(operationValueCents * 0.009);

  const checklist = [
    {
      label: 'Identificação única do veículo (Chassi + RENAVAM + Placa)',
      ok: Boolean(selectedVehicle?.vinChassi && selectedVehicle?.renavam && selectedVehicle?.plate),
      detail: selectedVehicle
        ? `${selectedVehicle.plate} · Chassi ${selectedVehicle.vinChassi}`
        : 'Selecione um veículo do pátio',
    },
    {
      label: 'Custo de aquisição registrado (Lei 9.716/98 & Crédito Presumido IBS/CBS)',
      ok: (selectedVehicle?.purchaseValueCents ?? 0) > 0,
      detail: selectedVehicle
        ? `Custo base: ${fmtBrl(selectedVehicle.purchaseValueCents)}`
        : 'Sem veículo selecionado',
    },
    {
      label: 'Certificado Digital e-CNPJ A1 ativo no Cofre (Art. 30)',
      ok: certReady,
      detail: certReady
        ? 'Certificado A1 válido para assinatura XML e RENAVE'
        : 'Pendente — envie o .pfx em Configurações -> Certificado Digital',
    },
    {
      label: `Matriz fiscal UF ${pilotUf} (${taxRegime}) aprovada pelo contador`,
      ok: rules.some((r) => r.approvedByAccountant),
      detail: 'CFOP e CST/CSOSN sempre resolvidos pelo motor de regras, nunca digitados pelo vendedor',
    },
  ];

  const reconcileStats = useMemo(() => {
    let ok4 = 0;
    let pending = 0;
    let waitingCrv = 0;
    for (const v of vehicles) {
      if (v.stockState === 'ESTOQUE_VINCULADO' || v.stockState === 'EM_AVALIACAO') {
        pending += 1;
      } else if (v.stockState === 'VENDIDO_AGUARDANDO_CRV') {
        waitingCrv += 1;
      } else {
        ok4 += 1;
      }
    }
    return { total: vehicles.length, ok4, pending, waitingCrv };
  }, [vehicles]);

  const handleExportAccountingCsv = () => {
    const header =
      'placa,chassi,renavam,modelo,situacao,compra_centavos,preparacao_centavos,venda_centavos,nfe_entrada,nfe_saida,protocolo_entrada_renave,protocolo_saida_renave';
    const rows = vehicles.map((v) =>
      [
        v.plate,
        v.vinChassi,
        v.renavam,
        `${v.brand} ${v.model}`,
        v.stockState,
        v.purchaseValueCents,
        v.prepCostCents,
        v.saleValueCents ?? '',
        v.nfeEntryKey ?? v.nfeEntryNumber ?? '',
        v.nfeExitKey ?? v.nfeExitNumber ?? '',
        v.renaveEntryProtocol ?? '',
        v.renaveExitProtocol ?? '',
      ]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(','),
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pacote-contabil-nfe-renave-${pilotUf.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setExportFeedback(`Pacote contábil CSV exportado (${vehicles.length} veículos do pátio).`);
  };

  return (
    <div className="flex flex-col gap-5 min-w-0">
      {/* Cabeçalho DS + Sub-abas */}
      <header className="relative rounded-2xl overflow-hidden bg-[#0C1114] border border-[#9CB9C1]/20 shadow-[0_18px_42px_-24px_rgba(1,1,1,0.88)]">
        <div className="absolute inset-0 softham-dot-matrix opacity-60 pointer-events-none" />
        <PetrolAtmosphere
          variant="hero"
          className="absolute inset-y-0 right-0 w-full lg:w-3/4 opacity-85"
        />
        <ReticleMark className="absolute top-3.5 right-4 hidden sm:block" />

        <div className="relative z-10 px-5 pt-5 pb-4 sm:px-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-data text-[10px] font-bold uppercase tracking-[0.12em] text-[#68ACBF]">
                Documentação · Fiscal NF-e Modelo 55
              </p>
              <span
                title="Rotinas preparadas em modo prévia/homologação. Emissão real à SEFAZ depende de credenciamento e provedor fiscal (MeuDFe/API)."
                className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 font-data text-[10px] font-bold text-amber-300"
              >
                NF-e 55 · Prévia / Homologação (Pronto p/ MeuDFe)
              </span>
            </div>
            <h1 className="mt-1 text-[22px] sm:text-[26px] font-bold tracking-[-0.02em] text-[#FDFEFF] leading-tight">
              Módulo Fiscal NF-e & Conciliação (UF {pilotUf})
            </h1>
            <p className="mt-1.5 text-xs text-[#9CB9C1]">
              Operação tipificada, motor de regras parametrizado pelo contador, grupos IBS/CBS (NT
              2025.002-RTC 1.60) e conciliação em 4 vias (Art. 29).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="h-9 px-3 rounded-lg text-xs font-medium bg-[#033744]/90 hover:bg-[#184C59] text-[#FDFEFF] border border-[#68ACBF]/25 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#68ACBF] ${loading ? 'animate-spin' : ''}`} />
              Atualizar Pátio
            </button>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('company-settings')}
                className="h-9 px-3.5 rounded-lg text-xs font-bold bg-[#047C94] hover:bg-[#058CA8] text-[#FDFEFF] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sliders className="w-3.5 h-3.5" />
                Provedor ({nfeProvider})
              </button>
            )}
          </div>
        </div>

        <div className="relative z-10 px-5 sm:px-6 border-t border-[#9CB9C1]/15 bg-[#0C1114]/75 backdrop-blur-md flex items-center gap-5 overflow-x-auto">
          {(
            [
              ['preview', 'Prévia NF-e 55 & Fluxo', FileCode2],
              ['rules', 'Motor de Regras Fiscais', Scale],
              ['reconcile', 'Conciliação 4 Vias (Art. 29)', GitCompareArrows],
              ['events', 'Eventos & Pacote Contábil', FileText],
            ] as Array<[NfeSubTab, string, React.ComponentType<{ className?: string }>]>
          ).map(([id, label, Icon]) => {
            const active = subTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`relative py-3 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  active ? 'text-[#FDFEFF]' : 'text-[#9CB9C1] hover:text-[#FDFEFF]'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#68ACBF]' : ''}`} />
                {label}
                {active && (
                  <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#68ACBF] shadow-[0_0_10px_rgba(104,172,191,0.75)]" />
                )}
              </button>
            );
          })}
        </div>
      </header>

      {/* ABA 1: PRÉVIA NF-e 55 & FLUXO */}
      {subTab === 'preview' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 min-w-0">
          <div className="xl:col-span-6 flex flex-col gap-4 min-w-0">
            <CrudFormSection
              title="1. Operação Tipificada & Veículo do Pátio"
              icon={<FileCheck2 className="w-3.5 h-3.5" />}
            >
              <CrudField label="Veículo no Pátio (SaveInCloud)" span={2}>
                <CrudSelect
                  value={selectedVehicle?.id ?? ''}
                  onChange={(e) => {
                    setSelectedVehicleId(e.target.value);
                    setSimStep(0);
                  }}
                >
                  {vehicles.length === 0 ? (
                    <option value="">Nenhum veículo cadastrado no pátio</option>
                  ) : (
                    vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.plate} — {v.brand} {v.model} ({v.yearFab}/{v.yearModel}) · {v.stockState}
                      </option>
                    ))
                  )}
                </CrudSelect>
              </CrudField>

              <CrudField label="Operação Fiscal Tipificada" span={2}>
                <CrudSelect
                  value={selectedOp}
                  onChange={(e) => {
                    setSelectedOp(e.target.value as FiscalOpId);
                    setSimStep(0);
                  }}
                >
                  {FISCAL_OPERATIONS.map((op) => (
                    <option key={op.id} value={op.id}>
                      {op.label}
                    </option>
                  ))}
                </CrudSelect>
              </CrudField>

              <CrudField label="CFOP Referência (Interna / Inter.)">
                <CrudInput
                  mono
                  disabled
                  value={`${opMeta.cfopInternal} / ${opMeta.cfopInterstate}`}
                />
              </CrudField>
              <CrudField label="Valor Base da Operação">
                <CrudInput mono disabled value={fmtBrl(operationValueCents)} />
              </CrudField>

              <div className="sm:col-span-2 rounded-xl border border-[#68ACBF]/25 bg-[#047C94]/10 p-3 text-xs text-[var(--text-secondary)]">
                <p className="font-bold text-[#68ACBF]">Sequência Oficial (NF-e → RENAVE):</p>
                <p className="mt-0.5">{opMeta.renaveSequence}</p>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">{opMeta.note}</p>
              </div>
            </CrudFormSection>

            <CrudFormSection
              title="2. Checklist Automático Pré-Transmissão"
              icon={<ShieldCheck className="w-3.5 h-3.5" />}
            >
              <div className="sm:col-span-2 space-y-2">
                {checklist.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-start justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--text-primary)]">{item.label}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">{item.detail}</p>
                    </div>
                    <StatusPill
                      tone={item.ok ? 'regular' : 'warning'}
                      label={item.ok ? 'OK' : 'Pendente'}
                    />
                  </div>
                ))}
              </div>
            </CrudFormSection>
          </div>

          <div className="xl:col-span-6 flex flex-col gap-4 min-w-0">
            <CrudFormSection
              title="3. Prévia Estruturada DANFE / XML 4.00 + IBS/CBS (2026)"
              icon={<FileCode2 className="w-3.5 h-3.5" />}
            >
              <div className="sm:col-span-2 space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-3">
                    <p className="font-data text-[10px] uppercase text-[var(--text-muted)]">
                      Natureza (natOp)
                    </p>
                    <p className="mt-0.5 font-semibold text-[var(--text-primary)]">{opMeta.natOp}</p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-3">
                    <p className="font-data text-[10px] uppercase text-[var(--text-muted)]">
                      Finalidade (finNFe)
                    </p>
                    <p className="mt-0.5 font-semibold text-[var(--text-primary)]">
                      {opMeta.finNFe}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/8 p-3.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-data text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                      Reforma Tributária · NT 2025.002-RTC v1.60 (Grupo IBSCBS)
                    </span>
                    <span className="font-data text-[10px] text-[var(--text-muted)]">
                      identProd = 01 (RENAVAM)
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1 font-data tabular-nums">
                    <div>
                      <p className="text-[10px] text-[var(--text-muted)]">IBS Teste (0,1%)</p>
                      <p className="font-bold text-[var(--text-primary)]">{fmtBrl(ibsTestCents)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[var(--text-muted)]">CBS Teste (0,9%)</p>
                      <p className="font-bold text-[var(--text-primary)]">{fmtBrl(cbsTestCents)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[var(--text-muted)]">RENAVAM (cIdentProd)</p>
                      <p className="font-bold text-[#68ACBF] truncate">
                        {selectedVehicle?.renavam || '—'}
                      </p>
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {opMeta.icmsBaseNote}
                  </p>
                </div>

                <div className="rounded-lg border border-[var(--border-subtle)] bg-[#0C1114]/90 p-3 font-data text-[11px] text-[#9CB9C1] overflow-x-auto">
                  <p className="text-[10px] uppercase text-[#68ACBF] mb-1">
                    Informações Complementares (infCpl) — Fonte Única
                  </p>
                  <p>
                    VEICULO USADO {selectedVehicle ? `${selectedVehicle.brand} ${selectedVehicle.model} ${selectedVehicle.yearFab}/${selectedVehicle.yearModel}` : '—'} | PLACA:{' '}
                    {selectedVehicle?.plate || '—'} | CHASSI: {selectedVehicle?.vinChassi || '—'} |
                    RENAVAM: {selectedVehicle?.renavam || '—'} | KM:{' '}
                    {selectedVehicle?.odometerKm?.toLocaleString('pt-BR') || '0'} | REGISTRO RENAVE
                    VINCULADO (ART. 29 RES. CONTRAN 1.026/2026).
                  </p>
                </div>

                {/* Máquina de Estados Simulada */}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-[var(--text-primary)]">
                      Máquina de Estados Fiscal (Prévia)
                    </p>
                    <button
                      type="button"
                      onClick={() => setSimStep((s) => (s >= 4 ? 1 : s + 1))}
                      className="h-8 px-3 rounded-lg bg-[#047C94] hover:bg-[#058CA8] text-[#FDFEFF] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      {simStep === 0
                        ? 'Simular Pré-validação & Fluxo (Homologação)'
                        : simStep < 4
                          ? 'Avançar Próximo Estado'
                          : 'Reiniciar Simulação'}
                    </button>
                  </div>
                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 font-data text-[10px]">
                    {[
                      '1. Rascunho',
                      '2. XSD 4.00 OK',
                      '3. Pronto MeuDFe',
                      '4. Fila RENAVE',
                    ].map((label, idx) => {
                      const done = simStep >= idx + 1;
                      return (
                        <div
                          key={label}
                          className={`rounded-lg border px-2.5 py-2 text-center font-bold transition ${
                            done
                              ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                              : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                          }`}
                        >
                          {label}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </CrudFormSection>
          </div>
        </div>
      )}

      {/* ABA 2: MOTOR DE REGRAS FISCAIS */}
      {subTab === 'rules' && (
        <div className="flex flex-col gap-4 min-w-0">
          <div className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Matriz de Regras Fiscais Versionada (UF {pilotUf})
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  CFOP e CST/CSOSN não ficam fixos no código: são parametrizados por UF, regime e
                  aprovados pelo contador da loja.
                </p>
              </div>
              <StatusPill tone="warning" label="Prévia · Parametrização Contábil" />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] font-data text-[10px] uppercase text-[var(--text-muted)]">
                    <th className="py-2.5 pr-3">Operação Tipificada</th>
                    <th className="py-2.5 px-3">UF</th>
                    <th className="py-2.5 px-3">Regime</th>
                    <th className="py-2.5 px-3">CFOP Ref.</th>
                    <th className="py-2.5 px-3">CST / CSOSN</th>
                    <th className="py-2.5 px-3">IBS / CBS</th>
                    <th className="py-2.5 pl-3 text-right">Aprovação Contador</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {rules.map((r) => (
                    <tr key={r.id} className="hover:bg-[var(--bg-surface-elevated)]/40">
                      <td className="py-2.5 pr-3 font-semibold text-[var(--text-primary)]">
                        {r.operation}
                      </td>
                      <td className="py-2.5 px-3 font-data">{r.ufPair}</td>
                      <td className="py-2.5 px-3">{r.regime}</td>
                      <td className="py-2.5 px-3 font-data font-bold text-[#68ACBF]">{r.cfop}</td>
                      <td className="py-2.5 px-3 font-data">{r.cstCsosn}</td>
                      <td className="py-2.5 px-3 text-[11px] text-[var(--text-muted)]">
                        {r.ibsCbs}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setRules((prev) =>
                              prev.map((item) =>
                                item.id === r.id
                                  ? { ...item, approvedByAccountant: !item.approvedByAccountant }
                                  : item,
                              ),
                            )
                          }
                          className="cursor-pointer"
                        >
                          <StatusPill
                            tone={r.approvedByAccountant ? 'regular' : 'warning'}
                            label={r.approvedByAccountant ? 'Aprovada ✓' : 'Aguard. Contador'}
                          />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl glass-surface border border-amber-500/35 bg-amber-500/8 p-4 text-xs">
              <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Lei nº 9.716/1998 × Simples Nacional
              </div>
              <p className="mt-1.5 text-[var(--text-secondary)]">
                A equiparação à consignação (tributação sobre a diferença) aplica-se ao Lucro
                Presumido/Real com NF-e de entrada comprovando o custo. No Simples Nacional, a venda
                própria tributa sobre a receita bruta (Anexo I), enquanto consignação por comissão
                segue Anexo III.
              </p>
            </div>
            <div className="rounded-xl glass-surface border border-[#68ACBF]/35 bg-[#047C94]/10 p-4 text-xs">
              <div className="flex items-center gap-2 font-bold text-[#047C94] dark:text-[#68ACBF]">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                Alerta Convênio ICMS 64/2006 (Ativo & Test-drive)
              </div>
              <p className="mt-1.5 text-[var(--text-secondary)]">
                Veículos de ativo imobilizado ou test-drive adquiridos direto da montadora e
                vendidos antes de 12 meses disparam alerta automático para conferência do contador
                antes da emissão.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ABA 3: CONCILIAÇÃO 4 VIAS */}
      {subTab === 'reconcile' && (
        <div className="flex flex-col gap-4 min-w-0">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'Total no Pátio', value: reconcileStats.total, cls: 'text-[var(--text-primary)]' },
              { label: 'Conciliados 4 Vias', value: reconcileStats.ok4, cls: 'text-emerald-400' },
              { label: 'Pendência Doc./Fiscal', value: reconcileStats.pending, cls: 'text-red-400' },
              { label: 'Aguard. Novo CRV', value: reconcileStats.waitingCrv, cls: 'text-amber-300' },
            ].map((k) => (
              <div
                key={k.label}
                className="rounded-xl glass-surface border border-[var(--border-subtle)] p-4"
              >
                <p className="font-data text-[10px] uppercase text-[var(--text-muted)]">{k.label}</p>
                <p className={`mt-1 font-data text-2xl font-bold tabular-nums ${k.cls}`}>
                  {String(k.value).padStart(2, '0')}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 overflow-hidden">
            <h2 className="text-sm font-bold text-[var(--text-primary)] mb-3">
              Cruzamento Pátio × Sistema × NF-e × RENAVE (Art. 29)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] font-data text-[10px] uppercase text-[var(--text-muted)]">
                    <th className="py-2.5 pr-3">Veículo</th>
                    <th className="py-2.5 px-3">NF-e Entrada</th>
                    <th className="py-2.5 px-3">NF-e Saída</th>
                    <th className="py-2.5 px-3">Protocolo RENAVE</th>
                    <th className="py-2.5 px-3">Status 4 Vias</th>
                    <th className="py-2.5 pl-3 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {vehicles.map((v) => {
                    const hasIssue =
                      v.stockState === 'ESTOQUE_VINCULADO' || v.stockState === 'EM_AVALIACAO';
                    return (
                      <tr key={v.id} className="hover:bg-[var(--bg-surface-elevated)]/40">
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-2.5">
                            <MercosulPlate plate={v.plate} />
                            <div className="min-w-0">
                              <p className="font-bold text-[var(--text-primary)] truncate">
                                {v.brand} {v.model}
                              </p>
                              <p className="font-data text-[10px] text-[var(--text-muted)]">
                                {fmtBrl(v.purchaseValueCents)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-data">
                          {v.nfeEntryNumber ? `#${v.nfeEntryNumber}` : 'Pendente'}
                        </td>
                        <td className="py-2.5 px-3 font-data">
                          {v.nfeExitNumber ? `#${v.nfeExitNumber}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 font-data text-[#68ACBF]">
                          {v.renaveExitProtocol || v.renaveEntryProtocol || 'Aguardando'}
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusPill
                            tone={hasIssue ? 'critical' : 'regular'}
                            label={hasIssue ? 'Divergência / Pend.' : 'Conciliado ✓'}
                          />
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate('dealer-stock')}
                              className="h-7 px-2.5 rounded-lg border border-[#68ACBF]/30 bg-[#033744]/80 hover:bg-[#047C94] text-[11px] font-bold text-[#FDFEFF] inline-flex items-center gap-1 cursor-pointer"
                            >
                              Abrir
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ABA 4: EVENTOS & PACOTE CONTÁBIL */}
      {subTab === 'events' && (
        <div className="flex flex-col gap-4 min-w-0">
          {exportFeedback && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>{exportFeedback}</span>
            </div>
          )}

          <div className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Exportação Contábil & SPED (Guarda Mínima 5 Anos)
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Relação consolidada veículo × chassi × chaves NF-e × protocolos RENAVE pronta para a
                contabilidade.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportAccountingCsv}
              className="h-9 px-4 rounded-lg bg-[#047C94] hover:bg-[#058CA8] text-[#FDFEFF] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar Pacote Contábil (CSV)
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                title: 'Cancelamento Coordenado',
                desc: 'Exige justificativa, verificação de prazo estadual e estorno prévio/coordenado do registro RENAVE.',
              },
              {
                title: 'Carta de Correção (CC-e)',
                desc: 'Somente dados acessórios; bloqueia alteração de valor, imposto, comprador ou chassi.',
              },
              {
                title: 'Inutilização de Numeração',
                desc: 'Controle rígido de sequência por série sem deixar buracos na numeração fiscal.',
              },
              {
                title: 'Manifestação do Destinatário',
                desc: 'Ciência, confirmação ou desconhecimento de notas emitidas contra o CNPJ da loja.',
              },
              {
                title: 'Devolução Referenciada (finNFe=4)',
                desc: 'Referencia obrigatoriamente a chave de 44 dígitos da NF-e original com reentrada no estoque.',
              },
            ].map((ev) => (
              <div
                key={ev.title}
                className="rounded-xl glass-surface border border-[var(--border-subtle)] p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <h3 className="text-xs font-bold text-[var(--text-primary)]">{ev.title}</h3>
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">{ev.desc}</p>
                </div>
                <div>
                  <StatusPill tone="neutral" label="Preparado p/ Provedor Fiscal" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
