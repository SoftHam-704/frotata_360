import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CarFront,
  CheckCircle2,
  Layers,
  Save,
  ShieldCheck,
  Sliders,
  Truck,
} from 'lucide-react';
import {
  fetchCompanySettingsApi,
  updateCompanySettingsApi,
  type BusinessProfile,
  type CompanySettingsApiRecord,
  type RenaveIntegratorProvider,
} from '../lib/apiClient';

interface CompanySettingsViewProps {
  authToken: string;
  userRole: string;
  companyName: string;
  currentSettings: CompanySettingsApiRecord | null;
  onSettingsSaved: (saved: CompanySettingsApiRecord) => void;
}

const PROFILE_CARDS: Array<{
  id: BusinessProfile;
  title: string;
  badge: string;
  description: string;
  highlights: string[];
  defaultSubtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'FROTA',
    title: 'Transportadora & Frota Circulante',
    badge: 'Perfil Atual · Intacto',
    description:
      'Operação completa de frota ativa na rua: Torre 360°, Fila 72h NIC/SNE, Zero-App do Motorista, Escala, TCO R$/km e Desmobilização.',
    highlights: [
      'Boot direto na Torre de Controle 360°',
      'Fila de urgência 72h NIC + SNE 40%',
      'Escala Motorista ↔ Veículo e TCO R$/km',
    ],
    defaultSubtitle: 'Gestão de Frotas & Compliance CONTRAN',
    icon: Truck,
  },
  {
    id: 'GARAGEM_RENAVE',
    title: 'Garagem de Veículos & Concessionária (RENAVE)',
    badge: 'Novo Módulo · Res. 1.026/2026',
    description:
      'Experiência 100% dedicada a lojas de usados, seminovos e concessionárias: RENAVE 27 UFs, Estoque, Consignação, Venda/ATPV-e e Cofre A1.',
    highlights: [
      'Boot direto no módulo RENAVE da Loja',
      'Validação de CNAE Principal e Mapa 27 UFs',
      'Cofre e-CNPJ A1 + Auditoria WORM 5 anos',
    ],
    defaultSubtitle: 'RENAVE · Garagens de Veículos & Concessionárias',
    icon: CarFront,
  },
  {
    id: 'HIBRIDO',
    title: 'Grupo Híbrido (Frota + Loja de Seminovos)',
    badge: 'Dual-Profile Completo',
    description:
      'Para grupos frotistas ou locadoras que operam frota ativa na rua e possuem CNPJ/loja própria de revenda de seminovos no RENAVE.',
    highlights: [
      'Todos os módulos de Frota + Garagem RENAVE ativos',
      'Integração natural entre TCO e venda RENAVE',
      'Isolamento total por CNPJ com RLS+FORCE',
    ],
    defaultSubtitle: 'Frotas 360° & Loja de Seminovos RENAVE',
    icon: Layers,
  },
];

const CNAE_PRESETS = [
  { code: '4511-1/02', label: '4511-1/02 · Comércio varejista de automóveis usados (RENAVE)' },
  { code: '4511-1/03', label: '4511-1/03 · Comércio atacadista de automóveis novos/usados (RENAVE)' },
  { code: '4512-9/02', label: '4512-9/02 · Comércio sob consignação de veículos (RENAVE)' },
  { code: '4511-1/04', label: '4511-1/04 · Comércio de caminhões novos e usados (RENAVE)' },
  { code: '4541-2/04', label: '4541-2/04 · Comércio de motocicletas usadas (RENAVE)' },
];

const UF_LIST = [
  'AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT',
  'PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO',
];

export function CompanySettingsView({
  authToken,
  userRole,
  companyName,
  currentSettings,
  onSettingsSaved,
}: CompanySettingsViewProps) {
  const isAdmin = userRole.toUpperCase() === 'ADMIN';
  const [loading, setLoading] = useState(!currentSettings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [businessProfile, setBusinessProfile] = useState<BusinessProfile>(
    currentSettings?.businessProfile ?? 'FROTA',
  );
  const [brandSubtitle, setBrandSubtitle] = useState(
    currentSettings?.brandSubtitle ?? 'Gestão de Frotas & Compliance CONTRAN',
  );
  const [dealerCnaePrincipal, setDealerCnaePrincipal] = useState(
    currentSettings?.dealerCnaePrincipal ?? '4511-1/02',
  );
  const [dealerUf, setDealerUf] = useState(currentSettings?.dealerUf ?? 'PE');
  const [renaveIntegratorProvider, setRenaveIntegratorProvider] =
    useState<RenaveIntegratorProvider>(
      currentSettings?.renaveIntegratorProvider ?? 'SERPRO_HOMOLOG',
    );
  const [showDealerPrepCosts, setShowDealerPrepCosts] = useState(
    currentSettings?.showDealerPrepCosts ?? true,
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchCompanySettingsApi(authToken)
      .then((s) => {
        if (!active) return;
        setBusinessProfile(s.businessProfile);
        setBrandSubtitle(s.brandSubtitle);
        setDealerCnaePrincipal(s.dealerCnaePrincipal ?? '4511-1/02');
        setDealerUf(s.dealerUf ?? 'PE');
        setRenaveIntegratorProvider(s.renaveIntegratorProvider);
        setShowDealerPrepCosts(s.showDealerPrepCosts);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Falha ao carregar configurações.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authToken]);

  const cnaeDigits = dealerCnaePrincipal.replace(/\D/g, '');
  const isBlockedCnae =
    (businessProfile === 'GARAGEM_RENAVE' || businessProfile === 'HIBRIDO') &&
    cnaeDigits === '7490104';

  const handleSelectProfile = (next: BusinessProfile) => {
    setBusinessProfile(next);
    const card = PROFILE_CARDS.find((c) => c.id === next);
    if (card) {
      setBrandSubtitle(card.defaultSubtitle);
    }
    setError('');
    setFeedback('');
  };

  const handleSave = async () => {
    if (!isAdmin) {
      setError('Somente administradores podem alterar o ramo de atividade da empresa.');
      return;
    }
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      const saved = await updateCompanySettingsApi(authToken, {
        businessProfile,
        brandSubtitle,
        dealerCnaePrincipal:
          businessProfile === 'FROTA' ? null : dealerCnaePrincipal.trim() || null,
        dealerUf: businessProfile === 'FROTA' ? null : dealerUf || null,
        renaveIntegratorProvider,
        showDealerPrepCosts,
      });
      setFeedback(
        `Ramo "${saved.businessProfile}" salvo no SaveInCloud e registrado na Auditoria WORM. Aplicando no boot...`,
      );
      onSettingsSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao salvar configurações.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#68ACBF]/35 bg-[#68ACBF]/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#68ACBF]">
            <Sliders className="h-3.5 w-3.5" />
            Seletor de Boot · Multi-Segmento RLS+FORCE
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Configurações da Empresa & Ramo de Atividade
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Empresa ativa: <strong className="text-slate-800 dark:text-slate-200">{companyName}</strong>.
            A escolha abaixo define quais módulos e qual tela inicial sobem automaticamente no boot do sistema.
          </p>
        </div>

        <button
          type="button"
          disabled={!isAdmin || saving || loading || isBlockedCnae}
          onClick={() => void handleSave()}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#0EA5E9] to-[#2DD4BF] px-5 py-2.5 text-sm font-bold text-[#06121F] shadow-lg shadow-[#2DD4BF]/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Salvando...' : 'Salvar & Aplicar no Boot'}
        </button>
      </div>

      {!isAdmin && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            Seu perfil atual é <strong>{userRole}</strong>. Apenas usuários <strong>ADMIN</strong> podem alterar o ramo de atividade da empresa.
          </span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {PROFILE_CARDS.map((card) => {
          const Icon = card.icon;
          const selected = businessProfile === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => handleSelectProfile(card.id)}
              className={`group flex cursor-pointer flex-col rounded-2xl border p-5 text-left transition ${
                selected
                  ? 'border-[#2DD4BF] bg-[#0F2735]/80 shadow-lg shadow-[#2DD4BF]/10 ring-1 ring-[#2DD4BF]/50'
                  : 'border-slate-200 bg-white hover:border-[#68ACBF]/50 dark:border-slate-800 dark:bg-[#0D1626] dark:hover:border-[#68ACBF]/45'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl ${
                    selected
                      ? 'bg-[#2DD4BF]/20 text-[#2DD4BF]'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    selected
                      ? 'bg-[#2DD4BF]/20 text-[#2DD4BF]'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {card.badge}
                </span>
              </div>

              <h2 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
                {card.title}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {card.description}
              </p>

              <ul className="mt-4 space-y-1.5 border-t border-slate-200/70 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                {card.highlights.map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#2DD4BF]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1626] lg:col-span-6">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Building2 className="h-4 w-4 text-[#68ACBF]" />
            Identidade no Boot do Sistema
          </div>
          <div className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Subtítulo exibido no cabeçalho
              </label>
              <input
                type="text"
                value={brandSubtitle}
                onChange={(e) => setBrandSubtitle(e.target.value)}
                disabled={!isAdmin}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#2DD4BF] dark:border-slate-700 dark:bg-[#080E1A] dark:text-white"
              />
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#080E1A] dark:text-slate-400">
              <strong className="text-slate-800 dark:text-slate-200">Proteção de dados:</strong> trocar o ramo de atividade apenas altera o menu e a tela de boot do seu CNPJ. Nenhum registro existente no banco SaveInCloud é apagado.
            </div>
          </div>
        </div>

        {(businessProfile === 'GARAGEM_RENAVE' || businessProfile === 'HIBRIDO') && (
          <div className="rounded-2xl border border-[#2DD4BF]/30 bg-white p-5 dark:bg-[#0D1626] lg:col-span-6">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <CarFront className="h-4 w-4 text-[#2DD4BF]" />
              Parâmetros RENAVE da Loja (Res. CONTRAN 1.026/2026)
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  CNAE Principal no Cartão CNPJ (Obrigatório no RENAVE)
                </label>
                <select
                  value={
                    CNAE_PRESETS.some((p) => p.code === dealerCnaePrincipal)
                      ? dealerCnaePrincipal
                      : 'CUSTOM'
                  }
                  onChange={(e) => {
                    if (e.target.value !== 'CUSTOM') setDealerCnaePrincipal(e.target.value);
                  }}
                  disabled={!isAdmin}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#2DD4BF] dark:border-slate-700 dark:bg-[#080E1A] dark:text-white"
                >
                  {CNAE_PRESETS.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.label}
                    </option>
                  ))}
                  <option value="CUSTOM">Outro CNAE (digitar abaixo)</option>
                </select>
                <input
                  type="text"
                  value={dealerCnaePrincipal}
                  onChange={(e) => setDealerCnaePrincipal(e.target.value)}
                  disabled={!isAdmin}
                  placeholder="Ex.: 4511-1/02"
                  className="mt-2 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm font-mono text-slate-900 outline-none focus:border-[#2DD4BF] dark:border-slate-700 dark:bg-[#080E1A] dark:text-white"
                />
                {isBlockedCnae && (
                  <p className="mt-1.5 text-xs font-semibold text-red-400">
                    Atenção: o CNAE 7490-1/04 é vetado pela SENATRAN no RENAVE. Use 4511-1/02 ou 4512-9/02.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  UF da Loja
                </label>
                <select
                  value={dealerUf}
                  onChange={(e) => setDealerUf(e.target.value)}
                  disabled={!isAdmin}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#2DD4BF] dark:border-slate-700 dark:bg-[#080E1A] dark:text-white"
                >
                  {UF_LIST.map((uf) => (
                    <option key={uf} value={uf}>
                      {uf}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Integradora RENAVE Parceira
                </label>
                <select
                  value={renaveIntegratorProvider}
                  onChange={(e) =>
                    setRenaveIntegratorProvider(e.target.value as RenaveIntegratorProvider)
                  }
                  disabled={!isAdmin}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#2DD4BF] dark:border-slate-700 dark:bg-[#080E1A] dark:text-white"
                >
                  <option value="SERPRO_HOMOLOG">SERPRO Homologação (Gratuito)</option>
                  <option value="DATASTOCK_TRILLIA">Datastock / Trillia</option>
                  <option value="B3">B3 (Integradora Autorizada)</option>
                  <option value="OUTRA">Outra Integradora SENATRAN</option>
                </select>
              </div>

              <label className="sm:col-span-2 flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-[#080E1A] dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={showDealerPrepCosts}
                  onChange={(e) => setShowDealerPrepCosts(e.target.checked)}
                  disabled={!isAdmin}
                  className="h-4 w-4 accent-[#2DD4BF]"
                />
                <span>
                  Exibir custos de preparação do veículo e multas em consignados para cálculo de margem líquida
                </span>
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
