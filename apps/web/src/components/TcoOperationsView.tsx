import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Fuel,
  Gauge,
  RefreshCw,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  createFuelLogApi,
  createMaintenanceOrderApi,
  deleteFuelLogApi,
  fetchTcoOverviewApi,
  updateMaintenanceStatusApi,
  type ControlTowerDriver,
  type ControlTowerVehicle,
  type FuelLogItem,
  type MaintenanceOrderItem,
  type TcoOverviewResponse,
} from '../lib/apiClient';

interface TcoOperationsViewProps {
  authToken: string;
  vehicles: ControlTowerVehicle[];
  drivers: ControlTowerDriver[];
  onDataChanged: () => Promise<void> | void;
}

function formatBrlCents(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDateBr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('pt-BR');
}

export function TcoOperationsView({
  authToken,
  vehicles,
  drivers,
  onDataChanged,
}: TcoOperationsViewProps) {
  const [activeTab, setActiveTab] = useState<'tco' | 'fuel' | 'maint'>('tco');
  const [data, setData] = useState<TcoOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Fuel form
  const [fuelVehicleId, setFuelVehicleId] = useState('');
  const [fuelDriverId, setFuelDriverId] = useState('');
  const [fuelType, setFuelType] = useState<FuelLogItem['fuelType']>('DIESEL_S10');
  const [fuelOdometer, setFuelOdometer] = useState('');
  const [fuelLiters, setFuelLiters] = useState('');
  const [fuelCostReais, setFuelCostReais] = useState('');
  const [fuelStation, setFuelStation] = useState('');
  const [savingFuel, setSavingFuel] = useState(false);

  // Maintenance form
  const [maintVehicleId, setMaintVehicleId] = useState('');
  const [maintType, setMaintType] = useState<MaintenanceOrderItem['orderType']>('PREVENTIVA');
  const [maintDesc, setMaintDesc] = useState('');
  const [maintProvider, setMaintProvider] = useState('');
  const [maintOdometer, setMaintOdometer] = useState('');
  const [maintNextKm, setMaintNextKm] = useState('');
  const [maintCostReais, setMaintCostReais] = useState('');
  const [savingMaint, setSavingMaint] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchTcoOverviewApi(authToken);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar painel TCO.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!fuelVehicleId && vehicles.length > 0) setFuelVehicleId(vehicles[0].id);
    if (!maintVehicleId && vehicles.length > 0) setMaintVehicleId(vehicles[0].id);
  }, [vehicles, fuelVehicleId, maintVehicleId]);

  const handleSaveFuel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fuelVehicleId) return;
    setSavingFuel(true);
    setError('');
    setFeedback('');
    try {
      const liters = Number(fuelLiters.replace(',', '.'));
      const totalReais = Number(fuelCostReais.replace(',', '.'));
      await createFuelLogApi(authToken, {
        vehicleId: fuelVehicleId,
        driverId: fuelDriverId || null,
        odometerKm: Number(fuelOdometer),
        fuelType,
        liters,
        totalCostCents: Math.round(totalReais * 100),
        stationName: fuelStation.trim() || undefined,
      });
      setFuelOdometer('');
      setFuelLiters('');
      setFuelCostReais('');
      setFuelStation('');
      setFeedback('Abastecimento registrado com atualização de TCO e trilha WORM.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao salvar abastecimento.');
    } finally {
      setSavingFuel(false);
    }
  };

  const handleDeleteFuel = async (id: string) => {
    try {
      await deleteFuelLogApi(authToken, id);
      setFeedback('Abastecimento removido.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao excluir abastecimento.');
    }
  };

  const handleSaveMaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!maintVehicleId || !maintDesc.trim()) return;
    setSavingMaint(true);
    setError('');
    setFeedback('');
    try {
      const costReais = Number(maintCostReais.replace(',', '.')) || 0;
      await createMaintenanceOrderApi(authToken, {
        vehicleId: maintVehicleId,
        orderType: maintType,
        description: maintDesc.trim(),
        providerName: maintProvider.trim() || undefined,
        odometerKm: Number(maintOdometer) || 0,
        nextDueKm: maintNextKm ? Number(maintNextKm) : null,
        costCents: Math.round(costReais * 100),
      });
      setMaintDesc('');
      setMaintProvider('');
      setMaintOdometer('');
      setMaintNextKm('');
      setMaintCostReais('');
      setFeedback('Ordem de manutenção aberta com registro WORM.');
      await loadAll();
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao abrir ordem de manutenção.');
    } finally {
      setSavingMaint(false);
    }
  };

  const handleMaintStatus = async (id: string, status: MaintenanceOrderItem['status']) => {
    try {
      await updateMaintenanceStatusApi(authToken, id, { status });
      setFeedback(`Ordem de manutenção atualizada para ${status}.`);
      await loadAll();
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao atualizar status da OS.');
    }
  };

  const summary = data?.summary;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#033744]/80 border border-[#68ACBF]/35 text-[11px] font-data text-[#68ACBF] mb-2">
            <Gauge className="w-3.5 h-3.5" />
            TCO Real por Placa · Consumo km/L · Gatilho de Desmobilização
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            TCO, Abastecimentos &amp; Ordens de Manutenção
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="h-9 px-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] inline-flex items-center gap-2 self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar TCO
        </button>
      </div>

      {/* 3-Tab Navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('tco')}
          className={`px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 cursor-pointer ${
            activeTab === 'tco'
              ? 'bg-[#033744] text-[#FDFEFF] border border-[#68ACBF]/40'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Gauge className="w-3.5 h-3.5" />
          1. Painel TCO &amp; R$/km ({data?.byVehicle.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('fuel')}
          className={`px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 cursor-pointer ${
            activeTab === 'fuel'
              ? 'bg-[#033744] text-[#FDFEFF] border border-[#68ACBF]/40'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Fuel className="w-3.5 h-3.5" />
          2. Abastecimentos ({data?.fuelLogs.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('maint')}
          className={`px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 cursor-pointer ${
            activeTab === 'maint'
              ? 'bg-[#033744] text-[#FDFEFF] border border-[#68ACBF]/40'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Wrench className="w-3.5 h-3.5" />
          3. Ordens de Manutenção ({data?.maintenanceOrders.length ?? 0})
        </button>
      </div>

      {error && (
        <div className="rounded-xl px-4 py-3 bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)] text-xs text-[var(--status-critical)] flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {feedback && (
        <div className="rounded-xl px-4 py-3 bg-[var(--status-regular-bg)] border border-[var(--status-regular-border)] text-xs text-[var(--status-regular)] flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* TAB 1: TCO OVERVIEW */}
      {activeTab === 'tco' && summary && (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-4">
              <p className="font-data text-[10px] uppercase text-[var(--text-muted)]">TCO Total Frota</p>
              <p className="font-data text-xl font-bold text-[var(--text-primary)] mt-1">
                {formatBrlCents(summary.totalTcoCents)}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-1">
                Combustível + Manutenção + Multas
              </p>
            </div>
            <div className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-4">
              <p className="font-data text-[10px] uppercase text-[var(--text-muted)]">Combustível</p>
              <p className="font-data text-xl font-bold text-[#68ACBF] mt-1">
                {formatBrlCents(summary.totalFuelCents)}
              </p>
              <p className="font-data text-[11px] text-[var(--text-muted)] mt-1">
                {summary.totalLiters} L · {formatBrlCents(summary.avgPricePerLiterCents)}/L
              </p>
            </div>
            <div className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-4">
              <p className="font-data text-[10px] uppercase text-[var(--text-muted)]">Manutenção</p>
              <p className="font-data text-xl font-bold text-[var(--status-warning)] mt-1">
                {formatBrlCents(summary.totalMaintenanceCents)}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-1">
                {summary.openMaintenanceCount} OS aberta(s)
              </p>
            </div>
            <div className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-4">
              <p className="font-data text-[10px] uppercase text-[var(--text-muted)]">Média Frota</p>
              <p className="font-data text-xl font-bold text-[var(--status-regular)] mt-1">
                {summary.fleetAvgKmPerLiter ? `${summary.fleetAvgKmPerLiter} km/L` : '—'}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-1">
                {summary.sellTriggerCount} alerta(s) gatilho de venda
              </p>
            </div>
          </div>

          <section className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5">
            <h2 className="text-sm font-bold text-[var(--text-primary)] mb-4">
              Ranking TCO &amp; Custo Real R$/km por Placa
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] font-data text-[10px] uppercase text-[var(--text-muted)]">
                    <th className="py-2 pr-3">Placa</th>
                    <th className="py-2 pr-3">Km Rodado</th>
                    <th className="py-2 pr-3">Combustível</th>
                    <th className="py-2 pr-3">Manutenção</th>
                    <th className="py-2 pr-3">Multas</th>
                    <th className="py-2 pr-3">TCO Total</th>
                    <th className="py-2 pr-3">km/L</th>
                    <th className="py-2 text-right">Custo R$/km</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]/60">
                  {data.byVehicle.map((v) => (
                    <tr key={v.vehicleId}>
                      <td className="py-2.5 pr-3 font-data font-bold">
                        {v.plate}
                        <span className="block text-[10px] font-normal text-[var(--text-muted)]">
                          {v.modelName}
                        </span>
                        {v.sellTriggerAlert && (
                          <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-[var(--status-critical-bg)] text-[var(--status-critical)] text-[9px] font-bold">
                            GATILHO DE VENDA
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-data">
                        {v.kmDriven > 0 ? `${v.kmDriven.toLocaleString('pt-BR')} km` : '—'}
                      </td>
                      <td className="py-2.5 pr-3 font-data">{formatBrlCents(v.fuelCents)}</td>
                      <td className="py-2.5 pr-3 font-data">{formatBrlCents(v.maintenanceCents)}</td>
                      <td className="py-2.5 pr-3 font-data">{formatBrlCents(v.finesCents)}</td>
                      <td className="py-2.5 pr-3 font-data font-bold">
                        {formatBrlCents(v.totalTcoCents)}
                      </td>
                      <td className="py-2.5 pr-3 font-data text-[#68ACBF]">
                        {v.avgKmPerLiter ? `${v.avgKmPerLiter}` : '—'}
                      </td>
                      <td className="py-2.5 text-right font-data font-bold">
                        {v.costPerKmCents !== null ? `${formatBrlCents(v.costPerKmCents)}/km` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: FUEL LOGS */}
      {activeTab === 'fuel' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={(e) => void handleSaveFuel(e)}
            className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 flex flex-col gap-3.5"
          >
            <h2 className="text-sm font-bold text-[var(--text-primary)]">Registrar Abastecimento</h2>
            <select
              value={fuelVehicleId}
              onChange={(e) => setFuelVehicleId(e.target.value)}
              className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate} · {v.modelName}
                </option>
              ))}
            </select>
            <select
              value={fuelDriverId}
              onChange={(e) => setFuelDriverId(e.target.value)}
              className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            >
              <option value="">Motorista (opcional)</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              value={fuelType}
              onChange={(e) => setFuelType(e.target.value as FuelLogItem['fuelType'])}
              className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            >
              <option value="DIESEL_S10">Diesel S10</option>
              <option value="DIESEL_S500">Diesel S500</option>
              <option value="GASOLINA">Gasolina</option>
              <option value="ETANOL">Etanol</option>
              <option value="ARLA32">ARLA 32</option>
              <option value="GNV">GNV</option>
              <option value="ELETRICO">Elétrico (kWh)</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                required
                value={fuelOdometer}
                onChange={(e) => setFuelOdometer(e.target.value)}
                placeholder="Hodômetro (km)"
                className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
              <input
                type="text"
                required
                value={fuelLiters}
                onChange={(e) => setFuelLiters(e.target.value)}
                placeholder="Litros (ex: 65,5)"
                className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={fuelCostReais}
                onChange={(e) => setFuelCostReais(e.target.value)}
                placeholder="Valor Total (R$)"
                className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
              <input
                type="text"
                value={fuelStation}
                onChange={(e) => setFuelStation(e.target.value)}
                placeholder="Posto (opcional)"
                className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
            </div>
            <button
              type="submit"
              disabled={savingFuel}
              className="h-10 rounded-lg bg-[#047C94] hover:bg-[#0594B0] text-[#FDFEFF] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {savingFuel ? 'Salvando...' : 'Lançar Abastecimento'}
            </button>
          </form>

          <section className="lg:col-span-2 rounded-2xl glass-surface border border-[var(--border-subtle)] p-5">
            <h2 className="text-sm font-bold text-[var(--text-primary)] mb-3">
              Histórico de Abastecimentos
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] font-data text-[10px] uppercase text-[var(--text-muted)]">
                    <th className="py-2 pr-3">Data / Placa</th>
                    <th className="py-2 pr-3">Km / Combustível</th>
                    <th className="py-2 pr-3">Litros / R$/L</th>
                    <th className="py-2 pr-3">Total</th>
                    <th className="py-2 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]/60">
                  {(data?.fuelLogs ?? []).map((f) => (
                    <tr key={f.id}>
                      <td className="py-2.5 pr-3 font-data">
                        <strong>{f.plate}</strong>
                        <span className="block text-[10px] text-[var(--text-muted)]">
                          {formatDateBr(f.fueledAtIso)}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-data">
                        {f.odometerKm.toLocaleString('pt-BR')} km
                        <span className="block text-[10px] text-[var(--text-muted)]">
                          {f.fuelType}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-data">
                        {f.liters} L
                        <span className="block text-[10px] text-[#68ACBF]">
                          {formatBrlCents(f.pricePerLiterCents)}/L
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-data font-bold">
                        {formatBrlCents(f.totalCostCents)}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void handleDeleteFuel(f.id)}
                          className="p-1.5 rounded text-[var(--status-critical)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: MAINTENANCE ORDERS */}
      {activeTab === 'maint' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={(e) => void handleSaveMaint(e)}
            className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 flex flex-col gap-3.5"
          >
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Abrir Ordem de Manutenção (OS)
            </h2>
            <select
              value={maintVehicleId}
              onChange={(e) => setMaintVehicleId(e.target.value)}
              className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate} · {v.modelName}
                </option>
              ))}
            </select>
            <select
              value={maintType}
              onChange={(e) => setMaintType(e.target.value as MaintenanceOrderItem['orderType'])}
              className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            >
              <option value="PREVENTIVA">Preventiva / Revisão</option>
              <option value="CORRETIVA">Corretiva / Quebra</option>
              <option value="PNEUS">Pneus / Alinhamento</option>
              <option value="SINISTRO">Sinistro / Funilaria</option>
              <option value="DOCUMENTACAO">Documentação / Vistoria</option>
            </select>
            <input
              type="text"
              required
              value={maintDesc}
              onChange={(e) => setMaintDesc(e.target.value)}
              placeholder="Descrição do serviço"
              className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            />
            <input
              type="text"
              value={maintProvider}
              onChange={(e) => setMaintProvider(e.target.value)}
              placeholder="Oficina / Fornecedor"
              className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                value={maintOdometer}
                onChange={(e) => setMaintOdometer(e.target.value)}
                placeholder="Km atual"
                className="h-10 px-2.5 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
              <input
                type="number"
                value={maintNextKm}
                onChange={(e) => setMaintNextKm(e.target.value)}
                placeholder="Próx. km"
                className="h-10 px-2.5 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
              <input
                type="text"
                value={maintCostReais}
                onChange={(e) => setMaintCostReais(e.target.value)}
                placeholder="Custo R$"
                className="h-10 px-2.5 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
            </div>
            <button
              type="submit"
              disabled={savingMaint}
              className="h-10 rounded-lg bg-[#047C94] hover:bg-[#0594B0] text-[#FDFEFF] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {savingMaint ? 'Abrindo OS...' : 'Abrir Ordem de Manutenção'}
            </button>
          </form>

          <section className="lg:col-span-2 rounded-2xl glass-surface border border-[var(--border-subtle)] p-5">
            <h2 className="text-sm font-bold text-[var(--text-primary)] mb-3">
              Ordens de Manutenção
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] font-data text-[10px] uppercase text-[var(--text-muted)]">
                    <th className="py-2 pr-3">Placa / Tipo</th>
                    <th className="py-2 pr-3">Serviço / Oficina</th>
                    <th className="py-2 pr-3">Custo / Status</th>
                    <th className="py-2 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]/60">
                  {(data?.maintenanceOrders ?? []).map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 pr-3 font-data font-bold">
                        {m.plate}
                        <span className="block text-[10px] font-normal text-[#68ACBF]">
                          {m.orderType}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div>{m.description}</div>
                        <span className="text-[10px] text-[var(--text-muted)]">
                          {m.providerName || 'Oficina não informada'}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-data">
                        <strong>{formatBrlCents(m.costCents)}</strong>
                        <span className="block text-[10px] text-[var(--text-muted)]">
                          {m.status}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {m.status === 'OPEN' && (
                            <button
                              type="button"
                              onClick={() => void handleMaintStatus(m.id, 'IN_PROGRESS')}
                              className="px-2 py-1 rounded bg-[#033744] text-[#FDFEFF] text-[10px] cursor-pointer"
                            >
                              Iniciar
                            </button>
                          )}
                          {(m.status === 'OPEN' || m.status === 'IN_PROGRESS') && (
                            <button
                              type="button"
                              onClick={() => void handleMaintStatus(m.id, 'COMPLETED')}
                              className="px-2 py-1 rounded bg-[var(--status-regular)] text-black text-[10px] font-bold cursor-pointer"
                            >
                              Concluir
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
