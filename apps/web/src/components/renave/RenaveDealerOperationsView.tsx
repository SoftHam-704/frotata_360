import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpenCheck,
  CarFront,
  CheckCircle2,
  Download,
  FileCheck2,
  ListChecks,
  Plus,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import {
  confirmRenaveNewCrvApi,
  createRenaveStockVehicleApi,
  fetchRenaveDealerOverviewApi,
  fetchRenaveElectronicBookApi,
  flagRenaveLinkedStockApi,
  runRenaveAptitudeApi,
  submitRenaveEntryApi,
  submitRenaveSaleExitApi,
  updateRenaveUfFeesApi,
  upsertRenaveDealerPersonApi,
  type RenaveDealerOverviewApi,
} from '../../lib/apiClient';

interface RenaveDealerOperationsViewProps {
  authToken: string;
}

type DealerTab = 'stock' | 'entry' | 'sale' | 'people' | 'queue' | 'book';

function fmtBrl(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '—';
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function RenaveDealerOperationsView({ authToken }: RenaveDealerOperationsViewProps) {
  const [tab, setTab] = useState<DealerTab>('stock');
  const [data, setData] = useState<RenaveDealerOverviewApi | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Form: New Vehicle in Evaluation
  const [vinChassi, setVinChassi] = useState('');
  const [plate, setPlate] = useState('');
  const [renavam, setRenavam] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [yearFab, setYearFab] = useState('2023');
  const [yearModel, setYearModel] = useState('2024');
  const [color, setColor] = useState('Prata');
  const [odometerKm, setOdometerKm] = useState('32000');
  const [crvNumber, setCrvNumber] = useState('');
  const [crvSecurityCode, setCrvSecurityCode] = useState('');
  const [vehUf, setVehUf] = useState('PE');

  // Form: Guided Entry (Art. 15 / Art. 16)
  const [entryVehicleId, setEntryVehicleId] = useState('');
  const [entryMode, setEntryMode] = useState<'USADO_TERCEIRO' | 'VEICULO_PROPRIO'>('USADO_TERCEIRO');
  const [sellerPersonId, setSellerPersonId] = useState('');
  const [purchaseReais, setPurchaseReais] = useState('85000');
  const [prepReais, setPrepReais] = useState('1500');
  const [nfeEntryNumber, setNfeEntryNumber] = useState('');
  const [nfeEntryKey, setNfeEntryKey] = useState('');

  // Form: Guided Sale Exit (Art. 18)
  const [saleVehicleId, setSaleVehicleId] = useState('');
  const [buyerPersonId, setBuyerPersonId] = useState('');
  const [saleReais, setSaleReais] = useState('98000');
  const [nfeExitNumber, setNfeExitNumber] = useState('');
  const [nfeExitKey, setNfeExitKey] = useState('');

  // Form: Person (PF / PJ)
  const [personType, setPersonType] = useState<'PF' | 'PJ'>('PF');
  const [personDoc, setPersonDoc] = useState('');
  const [personName, setPersonName] = useState('');
  const [personPhone, setPersonPhone] = useState('');
  const [personEmail, setPersonEmail] = useState('');
  const [personCity, setPersonCity] = useState('Recife');
  const [personUf, setPersonUf] = useState('PE');

  // Form: UF Fee Config
  const [feeSerproReais, setFeeSerproReais] = useState('');
  const [feeIntegReais, setFeeIntegReais] = useState('');
  const [feeDetranReais, setFeeDetranReais] = useState('');
  const [feeSource, setFeeSource] = useState('');
  const [feeVerifiedAt, setFeeVerifiedAt] = useState('');
  const [feeNotes, setFeeNotes] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const ov = await fetchRenaveDealerOverviewApi(authToken);
      setData(ov);
      setVehUf(ov.pilotUf || 'PE');
      setFeeSerproReais(
        ov.ufFeeConfig.serproOpFeeCents !== null
          ? (ov.ufFeeConfig.serproOpFeeCents / 100).toFixed(2)
          : '',
      );
      setFeeIntegReais(
        ov.ufFeeConfig.integratorFeeCents !== null
          ? (ov.ufFeeConfig.integratorFeeCents / 100).toFixed(2)
          : '',
      );
      setFeeDetranReais(
        ov.ufFeeConfig.detranTransferFeeCents !== null
          ? (ov.ufFeeConfig.detranTransferFeeCents / 100).toFixed(2)
          : '',
      );
      setFeeSource(ov.ufFeeConfig.sourceReference ?? '');
      setFeeVerifiedAt(ov.ufFeeConfig.verifiedAt ?? '');
      setFeeNotes(ov.ufFeeConfig.localNotes ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar operação RENAVE.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (fn: () => Promise<string>) => {
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const msg = await fn();
      setFeedback(msg);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao executar operação.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportBook = async (format: 'json' | 'csv') => {
    await runAction(async () => {
      const book = await fetchRenaveElectronicBookApi(authToken);
      const entries = (book.entries as Array<Record<string, unknown>>) ?? [];
      let content = JSON.stringify(book, null, 2);
      let mime = 'application/json';
      let ext = 'json';
      if (format === 'csv') {
        const header = 'data,operacao,titulo,status,protocolo,chassi,placa,nfe_numero,nfe_chave,valor_centavos,operador';
        const rows = entries.map((e) =>
          [
            e.occurredAt,
            e.operationType,
            e.legalTitle ?? '',
            e.status,
            e.protocolId ?? '',
            e.vinChassi ?? '',
            e.plate ?? '',
            e.nfeNumber ?? '',
            e.nfeKey ?? '',
            e.valueCents ?? 0,
            e.operatorUserId ?? '',
          ]
            .map((c) => `"${String(c).replace(/"/g, '""')}"`)
            .join(','),
        );
        content = [header, ...rows].join('\n');
        mime = 'text/csv;charset=utf-8';
        ext = 'csv';
      }
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `livro-eletronico-renave-art330.${ext}`;
      a.click();
      URL.revokeObjectURL(url);
      return `Livro Eletrônico Art. 330 exportado em ${ext.toUpperCase()} (${entries.length} registros).`;
    });
  };

  const tabs: Array<{ id: DealerTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'stock', label: `1. Estoque & Ficha (${data?.vehicles.length ?? 0})`, icon: CarFront },
    { id: 'entry', label: '2. Entrada Guiada (Art. 15/16)', icon: Plus },
    { id: 'sale', label: '3. Venda & Saída (Art. 18)', icon: FileCheck2 },
    { id: 'people', label: `4. Pessoas (${data?.people.length ?? 0})`, icon: Users },
    { id: 'queue', label: `5. Fila RENAVE (${data?.operations.length ?? 0})`, icon: ListChecks },
    { id: 'book', label: '6. Livro Art. 330 & Taxas UF', icon: BookOpenCheck },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Operação RENAVE — Estoque, Entradas, Vendas & Livro Eletrônico (UF {data?.pilotUf ?? 'PE'})
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Máquina de estados com fila idempotente, consulta de aptidão (Art. 11 §2º) e fonte única para RENAVE + NF-e + ATPV-e.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-[#0D1626] dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-[#0F2735] text-[#2DD4BF] border border-[#2DD4BF]/45'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0D1626] dark:text-slate-300'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="flex items-center gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}
      {feedback && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{feedback}</span>
        </div>
      )}

      {tab === 'stock' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1626] lg:col-span-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Cadastrar Veículo em Avaliação (Chassi + CRV)
            </h2>
            <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
              <input value={vinChassi} onChange={(e) => setVinChassi(e.target.value)} placeholder="Chassi 17 chars (VIN)*" className="col-span-2 rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 font-mono text-white" />
              <input value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="Placa (ABC1D23)*" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 font-mono text-white" />
              <input value={renavam} onChange={(e) => setRenavam(e.target.value)} placeholder="RENAVAM*" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 font-mono text-white" />
              <input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Marca (ex.: Toyota)*" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
              <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="Modelo (ex.: Corolla)*" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
              <input value={yearFab} onChange={(e) => setYearFab(e.target.value)} placeholder="Ano Fab" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
              <input value={yearModel} onChange={(e) => setYearModel(e.target.value)} placeholder="Ano Mod" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
              <input value={color} onChange={(e) => setColor(e.target.value)} placeholder="Cor" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
              <input value={odometerKm} onChange={(e) => setOdometerKm(e.target.value)} placeholder="Km" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
              <input value={crvNumber} onChange={(e) => setCrvNumber(e.target.value)} placeholder="Nº CRV" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 font-mono text-white" />
              <input value={crvSecurityCode} onChange={(e) => setCrvSecurityCode(e.target.value)} placeholder="Cód. Segurança CRV" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 font-mono text-white" />
              <input value={vehUf} onChange={(e) => setVehUf(e.target.value)} placeholder="UF (PE)" className="col-span-2 rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 font-mono text-white" />
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(async () => {
                    const created = await createRenaveStockVehicleApi(authToken, {
                      vinChassi,
                      plate,
                      renavam,
                      brand,
                      model,
                      yearFab: Number(yearFab),
                      yearModel: Number(yearModel),
                      color,
                      odometerKm: Number(odometerKm),
                      crvNumber,
                      crvSecurityCode,
                      uf: vehUf,
                    });
                    setVinChassi('');
                    setPlate('');
                    setRenavam('');
                    return `Veículo ${created.plate} (${created.vinChassi}) cadastrado em EM_AVALIACAO.`;
                  })
                }
                className="col-span-2 mt-1 cursor-pointer rounded-xl bg-gradient-to-r from-[#0EA5E9] to-[#2DD4BF] py-2.5 text-xs font-bold text-[#06121F]"
              >
                Cadastrar Veículo em Avaliação
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1626] lg:col-span-8">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Estoque & Máquina de Estados RENAVE ({data?.vehicles.length ?? 0})
            </h2>
            <div className="mt-3 space-y-2.5">
              {(data?.vehicles ?? []).length === 0 && (
                <p className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
                  Nenhum veículo cadastrado ainda. Cadastre o primeiro ao lado para rodar a Consulta de Aptidão e Entrada RENAVE.
                </p>
              )}
              {(data?.vehicles ?? []).map((v) => (
                <div key={v.id} className="rounded-xl border border-slate-800 bg-[#080E1A] p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-[#2DD4BF]">{v.plate}</span>
                      <span className="mx-2 text-slate-500">·</span>
                      <span className="font-semibold text-white">{v.brand} {v.model} ({v.yearFab}/{v.yearModel})</span>
                      <span className="ml-2 font-mono text-[11px] text-slate-400">Chassi {v.vinChassi} · UF {v.uf}</span>
                    </div>
                    <span className="rounded-full border border-[#2DD4BF]/35 bg-[#2DD4BF]/10 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#2DD4BF]">
                      {v.stockState}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span>
                      Aptidão: <strong className="text-slate-200">{v.aptitudeStatus}</strong> · Compra: {fmtBrl(v.purchaseValueCents)} · Venda: {fmtBrl(v.saleValueCents)}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(v.stockState === 'EM_AVALIACAO' || v.stockState === 'APTIDAO_CONSULTADA') && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(async () => {
                              await runRenaveAptitudeApi(authToken, v.id, { hasOpenDebts: false, hasActiveGravame: false });
                              return `Aptidão limpa (APTO) registrada para ${v.plate}.`;
                            })
                          }
                          className="cursor-pointer rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 font-semibold text-emerald-300"
                        >
                          Consultar Aptidão (Limpa)
                        </button>
                      )}
                      {v.aptitudeStatus === 'APTO' && v.stockState !== 'EM_ESTOQUE' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEntryVehicleId(v.id);
                            setTab('entry');
                          }}
                          className="cursor-pointer rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 font-semibold text-sky-300"
                        >
                          Dar Entrada →
                        </button>
                      )}
                      {v.stockState === 'EM_ESTOQUE' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setSaleVehicleId(v.id);
                              setTab('sale');
                            }}
                            className="cursor-pointer rounded-lg border border-[#2DD4BF]/40 bg-[#2DD4BF]/10 px-2.5 py-1 font-semibold text-[#2DD4BF]"
                          >
                            Vender / Saída →
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(async () => {
                                await flagRenaveLinkedStockApi(authToken, v.id, 'Restrição/débito detectado após entrada.');
                                return `Veículo ${v.plate} marcado como ESTOQUE_VINCULADO (venda bloqueada).`;
                              })
                            }
                            className="cursor-pointer rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1 font-semibold text-red-300"
                          >
                            Sinalizar Vinculado
                          </button>
                        </>
                      )}
                      {v.stockState === 'VENDIDO_AGUARDANDO_CRV' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(async () => {
                              await confirmRenaveNewCrvApi(authToken, v.id);
                              return `Novo CRV confirmado (Art. 18 §4º) — ${v.plate} BAIXADO.`;
                            })
                          }
                          className="cursor-pointer rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 font-semibold text-emerald-300"
                        >
                          Confirmar Novo CRV (Art. 18 §4º)
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'entry' && (
        <div className="rounded-2xl border border-slate-800 bg-[#0D1626] p-5 text-xs space-y-4">
          <h2 className="text-sm font-bold text-white">Entrada Guiada no Estoque RENAVE (Art. 15 Usado / Art. 16 Próprio)</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <select value={entryVehicleId} onChange={(e) => setEntryVehicleId(e.target.value)} className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white">
              <option value="">Selecione o veículo (APTO)...</option>
              {(data?.vehicles ?? []).map((v) => (
                <option key={v.id} value={v.id}>{v.plate} · {v.brand} {v.model} ({v.aptitudeStatus})</option>
              ))}
            </select>
            <select value={entryMode} onChange={(e) => setEntryMode(e.target.value as 'USADO_TERCEIRO' | 'VEICULO_PROPRIO')} className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white">
              <option value="USADO_TERCEIRO">Compra de Usado de Terceiro (Art. 15 — exige NF-e 44d)</option>
              <option value="VEICULO_PROPRIO">Entrada de Veículo Próprio (Art. 16 — sem NF-e de compra)</option>
            </select>
            {entryMode === 'USADO_TERCEIRO' && (
              <>
                <select value={sellerPersonId} onChange={(e) => setSellerPersonId(e.target.value)} className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white">
                  <option value="">Selecione o Vendedor (aba Pessoas)...</option>
                  {(data?.people ?? []).map((p) => (
                    <option key={p.id} value={p.id}>{p.fullName} ({p.document})</option>
                  ))}
                </select>
                <input value={nfeEntryNumber} onChange={(e) => setNfeEntryNumber(e.target.value)} placeholder="Número NF-e de Compra*" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
                <input value={nfeEntryKey} onChange={(e) => setNfeEntryKey(e.target.value)} placeholder="Chave de Acesso NF-e (44 dígitos · modelo 55)*" className="sm:col-span-2 rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 font-mono text-white" />
              </>
            )}
            <input value={purchaseReais} onChange={(e) => setPurchaseReais(e.target.value)} placeholder="Valor de Compra / Estoque (R$)" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
            <input value={prepReais} onChange={(e) => setPrepReais(e.target.value)} placeholder="Custos de Preparação (R$)" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
          </div>
          <button
            type="button"
            disabled={busy || !entryVehicleId}
            onClick={() =>
              void runAction(async () => {
                const res = await submitRenaveEntryApi(authToken, entryVehicleId, {
                  entryMode,
                  sellerPersonId: entryMode === 'USADO_TERCEIRO' ? sellerPersonId : null,
                  purchaseValueCents: Math.round(Number(purchaseReais || 0) * 100),
                  prepCostCents: Math.round(Number(prepReais || 0) * 100),
                  nfeEntryNumber: entryMode === 'USADO_TERCEIRO' ? nfeEntryNumber : null,
                  nfeEntryKey: entryMode === 'USADO_TERCEIRO' ? nfeEntryKey : null,
                });
                return `Entrada confirmada! Protocolo ${res.operation.protocolId} · Código Estoque ${res.vehicle.renaveStockCode}.`;
              })
            }
            className="cursor-pointer rounded-xl bg-gradient-to-r from-[#0EA5E9] to-[#2DD4BF] px-5 py-2.5 text-xs font-bold text-[#06121F] disabled:opacity-50"
          >
            Enviar Entrada para Fila RENAVE
          </button>
        </div>
      )}

      {tab === 'sale' && (
        <div className="rounded-2xl border border-slate-800 bg-[#0D1626] p-5 text-xs space-y-4">
          <h2 className="text-sm font-bold text-white">Venda Guiada & Saída de Estoque (Art. 18 — Fonte Única)</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <select value={saleVehicleId} onChange={(e) => setSaleVehicleId(e.target.value)} className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white">
              <option value="">Selecione veículo EM_ESTOQUE...</option>
              {(data?.vehicles ?? []).filter((v) => v.stockState === 'EM_ESTOQUE').map((v) => (
                <option key={v.id} value={v.id}>{v.plate} · {v.brand} {v.model}</option>
              ))}
            </select>
            <select value={buyerPersonId} onChange={(e) => setBuyerPersonId(e.target.value)} className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white">
              <option value="">Selecione o Comprador...</option>
              {(data?.people ?? []).map((p) => (
                <option key={p.id} value={p.id}>{p.fullName} ({p.document})</option>
              ))}
            </select>
            <input value={saleReais} onChange={(e) => setSaleReais(e.target.value)} placeholder="Valor da Venda (R$)*" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
            <input value={nfeExitNumber} onChange={(e) => setNfeExitNumber(e.target.value)} placeholder="Número NF-e de Saída*" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
            <input value={nfeExitKey} onChange={(e) => setNfeExitKey(e.target.value)} placeholder="Chave NF-e de Saída (44 dígitos · modelo 55)*" className="sm:col-span-2 rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 font-mono text-white" />
          </div>
          <button
            type="button"
            disabled={busy || !saleVehicleId || !buyerPersonId}
            onClick={() =>
              void runAction(async () => {
                const res = await submitRenaveSaleExitApi(authToken, saleVehicleId, {
                  buyerPersonId,
                  saleValueCents: Math.round(Number(saleReais || 0) * 100),
                  nfeExitNumber,
                  nfeExitKey,
                });
                return `Saída registrada (${res.operation.protocolId})! Estado: VENDIDO_AGUARDANDO_CRV (transferência definitiva no DETRAN).`;
              })
            }
            className="cursor-pointer rounded-xl bg-gradient-to-r from-[#0EA5E9] to-[#2DD4BF] px-5 py-2.5 text-xs font-bold text-[#06121F] disabled:opacity-50"
          >
            Registrar Saída / Venda no RENAVE
          </button>
        </div>
      )}

      {tab === 'people' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 text-xs">
          <div className="rounded-2xl border border-slate-800 bg-[#0D1626] p-5 lg:col-span-5 space-y-2.5">
            <h2 className="text-sm font-bold text-white">Cadastrar Vendedor / Comprador</h2>
            <select value={personType} onChange={(e) => setPersonType(e.target.value as 'PF' | 'PJ')} className="w-full rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white">
              <option value="PF">Pessoa Física (CPF)</option>
              <option value="PJ">Pessoa Jurídica (CNPJ)</option>
            </select>
            <input value={personDoc} onChange={(e) => setPersonDoc(e.target.value)} placeholder={personType === 'PF' ? 'CPF (11 dígitos)*' : 'CNPJ (14 dígitos)*'} className="w-full rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 font-mono text-white" />
            <input value={personName} onChange={(e) => setPersonName(e.target.value)} placeholder="Nome completo / Razão social*" className="w-full rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
            <input value={personPhone} onChange={(e) => setPersonPhone(e.target.value)} placeholder="WhatsApp / Telefone" className="w-full rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
            <input value={personEmail} onChange={(e) => setPersonEmail(e.target.value)} placeholder="E-mail (para ATPV-e / assinatura)" className="w-full rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
            <div className="grid grid-cols-3 gap-2">
              <input value={personCity} onChange={(e) => setPersonCity(e.target.value)} placeholder="Cidade" className="col-span-2 rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
              <input value={personUf} onChange={(e) => setPersonUf(e.target.value)} placeholder="UF" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 font-mono text-white" />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(async () => {
                  const saved = await upsertRenaveDealerPersonApi(authToken, {
                    personType,
                    document: personDoc,
                    fullName: personName,
                    phone: personPhone,
                    email: personEmail,
                    city: personCity,
                    uf: personUf,
                    roleTags: ['VENDEDOR', 'COMPRADOR'],
                  });
                  setPersonDoc('');
                  setPersonName('');
                  return `Pessoa ${saved.fullName} salva com sucesso.`;
                })
              }
              className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-[#0EA5E9] to-[#2DD4BF] py-2.5 font-bold text-[#06121F]"
            >
              Salvar Pessoa
            </button>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-[#0D1626] p-5 lg:col-span-7 space-y-2">
            <h2 className="text-sm font-bold text-white">Pessoas Cadastradas ({data?.people.length ?? 0})</h2>
            {(data?.people ?? []).map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#080E1A] px-3.5 py-2.5">
                <div>
                  <p className="font-semibold text-white">{p.fullName}</p>
                  <p className="font-mono text-[11px] text-slate-400">{p.personType} · {p.document} · {p.city ?? '—'}/{p.uf ?? '—'}</p>
                </div>
                <span className="text-[11px] text-[#2DD4BF]">{p.email ?? p.phone ?? '—'}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'queue' && (
        <div className="rounded-2xl border border-slate-800 bg-[#0D1626] p-5 text-xs space-y-2.5">
          <h2 className="text-sm font-bold text-white">Central de Operações RENAVE (Fila Idempotente & Críticas)</h2>
          {(data?.operations ?? []).map((op) => (
            <div key={op.id} className="rounded-xl border border-slate-800 bg-[#080E1A] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-bold text-white">{op.operationType} · {op.protocolId ?? 'SEM PROTOCOLO'}</span>
                <span className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold ${op.status === 'CONFIRMADA' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'}`}>
                  {op.status} (HTTP {op.httpStatus ?? '—'})
                </span>
              </div>
              <p className="mt-1 font-mono text-[11px] text-slate-400">
                Idempotency: {op.idempotencyKey} · Valor: {fmtBrl(op.operationValueCents)} · NF-e: {op.nfeNumber ?? '—'}
              </p>
              {op.errorMessageUser && (
                <p className="mt-1 text-red-300">{op.errorMessageUser}</p>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'book' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 text-xs">
          <div className="rounded-2xl border border-slate-800 bg-[#0D1626] p-5 lg:col-span-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">Livro Eletrônico Art. 330 CTB & Conciliação</h2>
              <div className="flex gap-2">
                <button type="button" onClick={() => void handleExportBook('csv')} className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#2DD4BF]/40 bg-[#2DD4BF]/10 px-2.5 py-1 font-semibold text-[#2DD4BF]">
                  <Download className="h-3.5 w-3.5" /> CSV
                </button>
                <button type="button" onClick={() => void handleExportBook('json')} className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 font-semibold text-sky-300">
                  <Download className="h-3.5 w-3.5" /> JSON
                </button>
              </div>
            </div>
            {(data?.divergences ?? []).length === 0 ? (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-200">
                Nenhuma divergência detectada entre Estoque, NF-e (SPED) e RENAVE.
              </div>
            ) : (
              (data?.divergences ?? []).map((d, idx) => (
                <div key={idx} className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-amber-200">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div>
                    <p className="font-bold">{d.plate} · {d.code}</p>
                    <p className="text-[11px]">{d.message}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0D1626] p-5 lg:col-span-6 space-y-2.5">
            <h2 className="text-sm font-bold text-white">
              Taxas & Regras Locais — UF {data?.pilotUf ?? 'PE'} (Configurável · Sem Valor Hardcoded)
            </h2>
            <div className="grid grid-cols-3 gap-2">
              <input value={feeSerproReais} onChange={(e) => setFeeSerproReais(e.target.value)} placeholder="SERPRO (R$)" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
              <input value={feeIntegReais} onChange={(e) => setFeeIntegReais(e.target.value)} placeholder="Integradora (R$)" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
              <input value={feeDetranReais} onChange={(e) => setFeeDetranReais(e.target.value)} placeholder="DETRAN (R$)" className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
            </div>
            <input value={feeSource} onChange={(e) => setFeeSource(e.target.value)} placeholder="Fonte oficial (ex.: Loja SERPRO / DETRAN-PE)" className="w-full rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
            <input type="date" value={feeVerifiedAt} onChange={(e) => setFeeVerifiedAt(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
            <textarea value={feeNotes} onChange={(e) => setFeeNotes(e.target.value)} rows={2} placeholder="Observações estaduais (vistoria, prazos locais)" className="w-full rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-white" />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(async () => {
                  await updateRenaveUfFeesApi(authToken, {
                    uf: data?.pilotUf || 'PE',
                    serproOpFeeCents: feeSerproReais ? Math.round(Number(feeSerproReais) * 100) : null,
                    integratorFeeCents: feeIntegReais ? Math.round(Number(feeIntegReais) * 100) : null,
                    detranTransferFeeCents: feeDetranReais ? Math.round(Number(feeDetranReais) * 100) : null,
                    requiresLocalInspection: false,
                    localNotes: feeNotes || null,
                    sourceReference: feeSource || null,
                    verifiedAt: feeVerifiedAt || null,
                  });
                  return `Tabela de taxas da UF ${data?.pilotUf || 'PE'} salva com fonte e data de conferência.`;
                })
              }
              className="cursor-pointer rounded-xl bg-gradient-to-r from-[#0EA5E9] to-[#2DD4BF] px-4 py-2 font-bold text-[#06121F]"
            >
              Salvar Tabela de Taxas da UF
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
