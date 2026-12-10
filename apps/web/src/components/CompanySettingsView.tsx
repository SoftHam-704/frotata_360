import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CarFront,
  CheckCircle2,
  FileKey2,
  Layers,
  MapPin,
  Save,
  ShieldCheck,
  Sliders,
  Truck,
  Upload,
} from 'lucide-react';
import {
  fetchCertificatesApi,
  fetchCompanySettingsApi,
  previewNicheChangeApi,
  revokeCertificateApi,
  updateCompanySettingsApi,
  uploadCertificateApi,
  type CertificateA1Item,
  type CompanyEstablishmentProfileApi,
  type CompanySettingsApiRecord,
  type MarketNicheId,
  type NicheSwitchPreviewApi,
  type RenaveIntegratorProvider,
} from '../lib/apiClient';
import { UF_LIST } from '../data/crudSeedData';
import {
  CrudField,
  CrudFormSection,
  CrudInput,
  CrudPasswordInput,
  CrudSelect,
  CrudSwitch,
  maskCnpj,
  maskCpf,
  maskWhatsapp,
} from './crud/CrudFormSection';

export type SettingsTab = 'empresa' | 'endereco' | 'certificado' | 'nicho' | 'parametros';

interface CompanySettingsViewProps {
  authToken: string;
  userRole: string;
  companyName: string;
  currentSettings: CompanySettingsApiRecord | null;
  onSettingsSaved: (saved: CompanySettingsApiRecord) => void;
  onOpenView?: (view: string) => void;
  initialTab?: SettingsTab;
  initialTabNonce?: number;
}

const TABS: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'empresa', label: 'Empresa', icon: Building2 },
  { id: 'endereco', label: 'Endereço e Contatos', icon: MapPin },
  { id: 'certificado', label: 'Certificado Digital', icon: FileKey2 },
  { id: 'nicho', label: 'Nicho de Mercado', icon: Layers },
  { id: 'parametros', label: 'Parâmetros do Nicho', icon: Sliders },
];

const NICHE_ICONS: Record<MarketNicheId, React.ComponentType<{ className?: string }>> = {
  REVENDA_USADOS: CarFront,
  CONCESSIONARIA: ShieldCheck,
  FROTA: Truck,
};

const NICHE_FALLBACK: Record<MarketNicheId, { label: string; description: string }> = {
  REVENDA_USADOS: {
    label: 'Revenda de Usados & Garagens',
    description: 'Pátio, margem real e escrituração RENAVE automática.',
  },
  CONCESSIONARIA: {
    label: 'Concessionária de Marca',
    description: 'Seminovos com controle de marcas representadas.',
  },
  FROTA: {
    label: 'Frota Própria & Transportadora',
    description: 'Torre 360°, multas SNE/NIC, escala e TCO.',
  },
};

const MODULE_LABELS: Record<string, string> = {
  GARAGE_SALES: 'Garagem & Vendas',
  GARAGE_RENAVE_DOCS: 'Documentação & RENAVE',
  FLEET_EXECUTIVE: 'Operação Executiva (Frota)',
  FLEET_CRUDS: 'Cadastros de Frota',
  FLEET_DEMOBILIZATION: 'Desmobilização',
  SYSTEM_COMPLIANCE: 'Sistema & Compliance',
};

const READINESS_TAB: Record<string, SettingsTab> = {
  CNAE_VALIDO: 'empresa',
  MARCAS_REPRESENTADAS: 'empresa',
  UF_DEFINIDA: 'endereco',
  CERTIFICADO_A1: 'certificado',
  INTEGRADORA_RENAVE: 'parametros',
  CREDENCIA_STATUS: 'parametros',
  WHATSAPP_CONECTADO: 'parametros',
  FROTA_MINIMA: 'parametros',
};

function maskCep(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

function csvToList(raw: string): string[] {
  return raw
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo do certificado.'));
    reader.readAsDataURL(file);
  });
}

function emptyProfile(): CompanyEstablishmentProfileApi {
  return {
    id: '',
    cnpj: '',
    legalName: '',
    tradeName: null,
    stateRegistration: null,
    stateRegistrationExempt: false,
    municipalRegistration: null,
    taxRegime: null,
    primaryCnae: null,
    secondaryCnaes: [],
    isIteBodybuilder: false,
    representedBrands: [],
    cep: null,
    addressStreet: null,
    addressNumber: null,
    addressComplement: null,
    addressDistrict: null,
    addressCity: null,
    addressIbgeCode: null,
    uf: null,
    ufPending: true,
    phone: null,
    whatsapp: null,
    emailGeneral: null,
    emailFiscal: null,
    legalRepName: null,
    legalRepCpf: null,
    legalRepRole: null,
    legalRepEmail: null,
    legalRepPhone: null,
    credenciaStatus: 'NAO_INICIADO',
    nfeIssuerProvider: 'NAO_CONFIGURADO',
    isPrimary: true,
  };
}

export function CompanySettingsView({
  authToken,
  userRole,
  companyName,
  currentSettings,
  onSettingsSaved,
  onOpenView,
  initialTab,
  initialTabNonce,
}: CompanySettingsViewProps) {
  const isAdmin = userRole.toUpperCase() === 'ADMIN';
  const [tab, setTab] = useState<SettingsTab>(initialTab ?? 'empresa');

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab, initialTabNonce]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [server, setServer] = useState<CompanySettingsApiRecord | null>(currentSettings);
  const [profile, setProfile] = useState<CompanyEstablishmentProfileApi>(
    currentSettings?.profile ?? emptyProfile(),
  );
  const [niches, setNiches] = useState<MarketNicheId[]>(currentSettings?.activeNiches ?? ['FROTA']);
  const [primaryNiche, setPrimaryNiche] = useState<MarketNicheId>(
    currentSettings?.primaryNiche ?? 'FROTA',
  );
  const [brandSubtitle, setBrandSubtitle] = useState(currentSettings?.brandSubtitle ?? '');
  const [provider, setProvider] = useState<RenaveIntegratorProvider>(
    currentSettings?.renaveIntegratorProvider ?? 'SERPRO_HOMOLOG',
  );
  const [showPrepCosts, setShowPrepCosts] = useState(currentSettings?.showDealerPrepCosts ?? true);
  const [secondaryCnaesText, setSecondaryCnaesText] = useState(
    (currentSettings?.profile?.secondaryCnaes ?? []).join(', '),
  );
  const [brandsText, setBrandsText] = useState(
    (currentSettings?.profile?.representedBrands ?? []).join(', '),
  );

  const [preview, setPreview] = useState<NicheSwitchPreviewApi | null>(null);
  const [previewError, setPreviewError] = useState('');

  const [certs, setCerts] = useState<CertificateA1Item[]>([]);
  const [certBusy, setCertBusy] = useState(false);
  const [certError, setCertError] = useState('');
  const [certFeedback, setCertFeedback] = useState('');
  const [certPass, setCertPass] = useState('');
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const hydrate = useCallback((s: CompanySettingsApiRecord) => {
    setServer(s);
    if (s.profile) {
      setProfile(s.profile);
      setSecondaryCnaesText((s.profile.secondaryCnaes ?? []).join(', '));
      setBrandsText((s.profile.representedBrands ?? []).join(', '));
    }
    setNiches(s.activeNiches ?? ['FROTA']);
    setPrimaryNiche(s.primaryNiche ?? 'FROTA');
    setBrandSubtitle(s.brandSubtitle);
    setProvider(s.renaveIntegratorProvider);
    setShowPrepCosts(s.showDealerPrepCosts);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchCompanySettingsApi(authToken)
      .then((s) => {
        if (active) hydrate(s);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Falha ao carregar configurações.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authToken, hydrate]);

  const loadCerts = useCallback(async () => {
    try {
      const res = await fetchCertificatesApi(authToken);
      setCerts(res.items);
    } catch {
      setCerts([]);
    }
  }, [authToken]);

  useEffect(() => {
    void loadCerts();
  }, [loadCerts]);

  // Prévia de impacto (D-21) sempre que a seleção de nichos diverge da salva
  const nichesKey = niches.join('|');
  const savedKey = (server?.activeNiches ?? []).join('|');
  useEffect(() => {
    if (!isAdmin || !server || nichesKey === savedKey) {
      setPreview(null);
      setPreviewError('');
      return;
    }
    let active = true;
    previewNicheChangeApi(authToken, { activeNiches: niches, primaryNiche })
      .then((p) => {
        if (active) {
          setPreview(p);
          setPreviewError('');
        }
      })
      .catch((err) => {
        if (active) setPreviewError(err instanceof Error ? err.message : 'Falha na prévia.');
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nichesKey, primaryNiche, isAdmin, authToken, savedKey, server]);

  const hasCommerce = niches.includes('REVENDA_USADOS') || niches.includes('CONCESSIONARIA');
  const hasFleet = niches.includes('FROTA');
  const catalog = server?.nichesCatalog;

  const setP = <K extends keyof CompanyEstablishmentProfileApi>(
    key: K,
    value: CompanyEstablishmentProfileApi[K],
  ) => {
    setProfile((p) => ({ ...p, [key]: value }));
    setFeedback('');
  };

  const toggleNiche = (id: MarketNicheId) => {
    if (!isAdmin) return;
    setNiches((prev) => {
      const next = prev.includes(id) ? prev.filter((n) => n !== id) : [...prev, id];
      if (next.length === 0) return prev;
      if (!next.includes(primaryNiche)) setPrimaryNiche(next[0]);
      return next;
    });
    setFeedback('');
  };

  const handleCepLookup = async (raw: string) => {
    const digits = raw.replace(/\D/g, '');
    if (digits.length !== 8) return;
    try {
      const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
      if (!res.ok) return;
      const d = (await res.json()) as {
        erro?: boolean;
        logradouro?: string;
        bairro?: string;
        localidade?: string;
        uf?: string;
        ibge?: string;
      };
      if (d.erro) return;
      // D-19: nunca sobrescreve campo já preenchido; nunca bloqueia
      setProfile((p) => ({
        ...p,
        addressStreet: p.addressStreet || d.logradouro || null,
        addressDistrict: p.addressDistrict || d.bairro || null,
        addressCity: p.addressCity || d.localidade || null,
        addressIbgeCode: p.addressIbgeCode || d.ibge || null,
        uf: p.uf || d.uf || null,
        ufPending: p.uf || d.uf ? false : p.ufPending,
      }));
    } catch {
      // consulta externa é opcional
    }
  };

  const handleSave = async () => {
    if (!isAdmin) {
      setError('Somente administradores podem alterar o cadastro da empresa.');
      return;
    }
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      const saved = await updateCompanySettingsApi(authToken, {
        activeNiches: niches,
        primaryNiche,
        brandSubtitle: brandSubtitle || undefined,
        renaveIntegratorProvider: provider,
        showDealerPrepCosts: showPrepCosts,
        profile: {
          legalName: profile.legalName,
          tradeName: profile.tradeName,
          stateRegistration: profile.stateRegistration,
          stateRegistrationExempt: profile.stateRegistrationExempt,
          municipalRegistration: profile.municipalRegistration,
          taxRegime: profile.taxRegime || null,
          primaryCnae: profile.primaryCnae,
          secondaryCnaes: csvToList(secondaryCnaesText),
          isIteBodybuilder: profile.isIteBodybuilder,
          representedBrands: csvToList(brandsText),
          cep: profile.cep,
          addressStreet: profile.addressStreet,
          addressNumber: profile.addressNumber,
          addressComplement: profile.addressComplement,
          addressDistrict: profile.addressDistrict,
          addressCity: profile.addressCity,
          addressIbgeCode: profile.addressIbgeCode,
          uf: profile.uf,
          ufPending: !profile.uf,
          phone: profile.phone,
          whatsapp: profile.whatsapp,
          emailGeneral: profile.emailGeneral,
          emailFiscal: profile.emailFiscal,
          legalRepName: profile.legalRepName,
          legalRepCpf: profile.legalRepCpf,
          legalRepRole: profile.legalRepRole,
          legalRepEmail: profile.legalRepEmail,
          legalRepPhone: profile.legalRepPhone,
          credenciaStatus: profile.credenciaStatus,
          nfeIssuerProvider: profile.nfeIssuerProvider,
        },
      });
      hydrate(saved);
      setFeedback('Cadastro salvo no SaveInCloud e registrado na Auditoria WORM.');
      onSettingsSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao salvar configurações.');
    } finally {
      setSaving(false);
    }
  };

  const handleCertUpload = async (file: File | undefined) => {
    if (!file || !isAdmin) return;
    if (!certPass.trim()) {
      setCertError('Informe a senha do certificado antes de enviar o arquivo.');
      return;
    }
    setCertBusy(true);
    setCertError('');
    setCertFeedback('');
    try {
      const pfxBase64 = await fileToBase64(file);
      await uploadCertificateApi(authToken, { pfxBase64, passphrase: certPass, fileName: file.name });
      setCertFeedback('Certificado e-CNPJ A1 enviado e armazenado no cofre criptografado.');
      await loadCerts();
      const fresh = await fetchCompanySettingsApi(authToken);
      hydrate(fresh);
    } catch (err) {
      setCertError(err instanceof Error ? err.message : 'Falha ao enviar certificado.');
    } finally {
      setCertPass('');
      if (fileRef.current) fileRef.current.value = '';
      setCertBusy(false);
    }
  };

  const handleCertRevoke = async (id: string) => {
    setCertBusy(true);
    setCertError('');
    try {
      await revokeCertificateApi(authToken, id);
      setConfirmRevokeId(null);
      setCertFeedback('Certificado revogado.');
      await loadCerts();
      const fresh = await fetchCompanySettingsApi(authToken);
      hydrate(fresh);
    } catch (err) {
      setCertError(err instanceof Error ? err.message : 'Falha ao revogar certificado.');
    } finally {
      setCertBusy(false);
    }
  };

  const readiness = server?.readiness;
  const pendingItems = useMemo(
    () => (readiness?.items ?? []).filter((i) => i.status !== 'ok'),
    [readiness],
  );
  const activeCert = certs.find((c) => c.status === 'ACTIVE') ?? null;
  const dis = !isAdmin;

  return (
    <div className="flex flex-col gap-4">
      {/* Cabeçalho + Barra de Prontidão */}
      <header className="rounded-[14px] glass-surface p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-data text-[10px] font-bold uppercase tracking-[0.12em] text-[#68ACBF]">
              Sistema · Configurações da Empresa
            </p>
            <h1 className="mt-1 text-[22px] font-bold tracking-tight text-[var(--text-primary)]">
              Cadastro da Empresa & Nicho de Mercado
            </h1>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Empresa ativa: <strong className="text-[var(--text-primary)]">{companyName}</strong>. O
              nicho define módulos, tela inicial, CNAE aceito e pré-requisitos.
            </p>
          </div>
          <button
            type="button"
            disabled={dis || saving || loading}
            onClick={() => void handleSave()}
            className="h-9 px-4 rounded-lg text-xs font-bold bg-[#047C94] hover:bg-[#058CA8] text-[#FDFEFF] border border-[#047C94] inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Salvando...' : 'Salvar Cadastro'}
          </button>
        </div>

        {readiness && (
          <div>
            <div className="flex items-center justify-between text-[11px] font-data">
              <span className="font-bold text-[var(--text-secondary)]">
                Prontidão do nicho: {readiness.readyCount}/{readiness.totalCount} itens
              </span>
              <span
                className={readiness.isReady ? 'text-emerald-400 font-bold' : 'text-amber-300 font-bold'}
              >
                {readiness.scorePct}%
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full rounded-full bg-[var(--border-subtle)] overflow-hidden">
              <div
                className={`h-full rounded-full ${readiness.isReady ? 'bg-emerald-500' : 'bg-[#047C94]'}`}
                style={{ width: `${readiness.scorePct}%` }}
              />
            </div>
            {pendingItems.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {pendingItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    title={item.reason}
                    onClick={() => setTab(READINESS_TAB[item.id] ?? 'empresa')}
                    className={`rounded-md border px-2 py-1 font-data text-[10px] font-bold cursor-pointer ${
                      item.status === 'missing'
                        ? 'border-red-500/35 bg-red-500/10 text-red-300'
                        : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </header>

      {!isAdmin && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400" />
          <span>
            Seu perfil é <strong>{userRole}</strong>. Esta tela está em modo leitura: somente{' '}
            <strong>ADMIN</strong> altera cadastro, certificado e nicho.
          </span>
        </div>
      )}
      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-800 dark:text-red-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-500 dark:text-red-400" />
          <span>{error}</span>
        </div>
      )}
      {feedback && (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Abas */}
      <div
        role="tablist"
        aria-label="Abas de Configurações da Empresa"
        className="flex items-center gap-6 overflow-x-auto border-b border-[var(--border-subtle)] px-1"
      >
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`relative py-3 text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                active ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#68ACBF]' : ''}`} />
              {t.label}
              {active && (
                <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#68ACBF] shadow-[0_0_10px_rgba(104,172,191,0.75)]" />
              )}
            </button>
          );
        })}
      </div>

      {loading && (
        <p className="text-xs font-data text-[var(--text-muted)]">Carregando cadastro da empresa...</p>
      )}

      {/* ABA 1 — EMPRESA */}
      {tab === 'empresa' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[14px]">
          <CrudFormSection title="Identificação" icon={<Building2 className="w-3.5 h-3.5" />}>
            <CrudField label="CNPJ (somente leitura)">
              <CrudInput mono disabled value={maskCnpj(profile.cnpj)} />
            </CrudField>
            <CrudField label="Razão Social" required>
              <CrudInput
                disabled={dis}
                value={profile.legalName}
                onChange={(e) => setP('legalName', e.target.value)}
              />
            </CrudField>
            <CrudField label="Nome Fantasia" span={2}>
              <CrudInput
                disabled={dis}
                value={profile.tradeName ?? ''}
                onChange={(e) => setP('tradeName', e.target.value || null)}
              />
            </CrudField>
            <CrudField label="Subtítulo do cabeçalho" span={2}>
              <CrudInput
                disabled={dis}
                value={brandSubtitle}
                onChange={(e) => setBrandSubtitle(e.target.value)}
              />
            </CrudField>
          </CrudFormSection>

          <CrudFormSection title="Dados Fiscais" icon={<ShieldCheck className="w-3.5 h-3.5" />}>
            <CrudField label="Inscrição Estadual">
              <CrudInput
                mono
                disabled={dis || profile.stateRegistrationExempt}
                value={profile.stateRegistrationExempt ? 'ISENTO' : (profile.stateRegistration ?? '')}
                onChange={(e) => setP('stateRegistration', e.target.value || null)}
              />
            </CrudField>
            <CrudField label="Isento de IE">
              <div className={dis ? 'pointer-events-none opacity-60' : ''}>
                <CrudSwitch
                  checked={profile.stateRegistrationExempt}
                  onChange={(v) => setP('stateRegistrationExempt', v)}
                  activeLabel="Isento"
                  inactiveLabel="Com inscrição"
                />
              </div>
            </CrudField>
            <CrudField label="Inscrição Municipal">
              <CrudInput
                mono
                disabled={dis}
                value={profile.municipalRegistration ?? ''}
                onChange={(e) => setP('municipalRegistration', e.target.value || null)}
              />
            </CrudField>
            <CrudField label="Regime Tributário">
              <CrudSelect
                disabled={dis}
                value={profile.taxRegime ?? ''}
                onChange={(e) => setP('taxRegime', e.target.value || null)}
              >
                <option value="">Não informado</option>
                <option value="SIMPLES_NACIONAL">Simples Nacional</option>
                <option value="LUCRO_PRESUMIDO">Lucro Presumido</option>
                <option value="LUCRO_REAL">Lucro Real</option>
                <option value="MEI">MEI</option>
                <option value="OUTRO">Outro</option>
              </CrudSelect>
            </CrudField>
          </CrudFormSection>

          {hasCommerce && (
            <CrudFormSection
              title="Atividade (CNAE) — Habilitação RENAVE"
              icon={<CarFront className="w-3.5 h-3.5" />}
            >
              <CrudField label="CNAE Principal" required span={2} hint="Ex.: 4511-1/02. O CNAE 7490-1/04 é vetado no RENAVE.">
                <CrudInput
                  mono
                  disabled={dis}
                  value={profile.primaryCnae ?? ''}
                  onChange={(e) => setP('primaryCnae', e.target.value || null)}
                  placeholder="4511-1/02"
                />
              </CrudField>
              <CrudField label="CNAEs Secundários" span={2} hint="Separe por vírgula. CNAE só secundário não habilita o RENAVE (salvo ITE).">
                <CrudInput
                  mono
                  disabled={dis}
                  value={secondaryCnaesText}
                  onChange={(e) => setSecondaryCnaesText(e.target.value)}
                />
              </CrudField>
              <CrudField label="Encarroçador / Transformador (ITE)" span={2}>
                <div className={dis ? 'pointer-events-none opacity-60' : ''}>
                  <CrudSwitch
                    checked={profile.isIteBodybuilder}
                    onChange={(v) => setP('isIteBodybuilder', v)}
                    activeLabel="Sim, sou ITE"
                    inactiveLabel="Não"
                  />
                </div>
              </CrudField>
              {niches.includes('CONCESSIONARIA') && (
                <CrudField label="Marca(s) Representada(s)" required span={2} hint="Separe por vírgula.">
                  <CrudInput
                    disabled={dis}
                    value={brandsText}
                    onChange={(e) => setBrandsText(e.target.value)}
                    placeholder="Toyota, Honda"
                  />
                </CrudField>
              )}
            </CrudFormSection>
          )}
        </div>
      )}

      {/* ABA 2 — ENDEREÇO E CONTATOS */}
      {tab === 'endereco' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[14px]">
          <CrudFormSection title="Endereço do Estabelecimento" icon={<MapPin className="w-3.5 h-3.5" />}>
            <CrudField label="CEP" hint="Preenche logradouro, bairro e cidade automaticamente (editável).">
              <CrudInput
                mono
                disabled={dis}
                value={maskCep(profile.cep ?? '')}
                onChange={(e) => {
                  const masked = maskCep(e.target.value);
                  setP('cep', masked || null);
                  if (masked.replace(/\D/g, '').length === 8) void handleCepLookup(masked);
                }}
                placeholder="00000-000"
              />
            </CrudField>
            <CrudField label="UF" required>
              <CrudSelect
                disabled={dis}
                value={profile.uf ?? ''}
                onChange={(e) => {
                  setP('uf', e.target.value || null);
                  setP('ufPending', !e.target.value);
                }}
              >
                <option value="">Selecione</option>
                {UF_LIST.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </CrudSelect>
            </CrudField>
            <CrudField label="Logradouro" span={2}>
              <CrudInput
                disabled={dis}
                value={profile.addressStreet ?? ''}
                onChange={(e) => setP('addressStreet', e.target.value || null)}
              />
            </CrudField>
            <CrudField label="Número">
              <CrudInput
                mono
                disabled={dis}
                value={profile.addressNumber ?? ''}
                onChange={(e) => setP('addressNumber', e.target.value || null)}
              />
            </CrudField>
            <CrudField label="Complemento">
              <CrudInput
                disabled={dis}
                value={profile.addressComplement ?? ''}
                onChange={(e) => setP('addressComplement', e.target.value || null)}
              />
            </CrudField>
            <CrudField label="Bairro">
              <CrudInput
                disabled={dis}
                value={profile.addressDistrict ?? ''}
                onChange={(e) => setP('addressDistrict', e.target.value || null)}
              />
            </CrudField>
            <CrudField label="Município">
              <CrudInput
                disabled={dis}
                value={profile.addressCity ?? ''}
                onChange={(e) => setP('addressCity', e.target.value || null)}
              />
            </CrudField>
          </CrudFormSection>

          <div className="flex flex-col gap-[14px]">
            <CrudFormSection title="Contatos da Empresa" icon={<Building2 className="w-3.5 h-3.5" />}>
              <CrudField label="Telefone">
                <CrudInput
                  mono
                  disabled={dis}
                  value={maskWhatsapp(profile.phone ?? '')}
                  onChange={(e) => setP('phone', maskWhatsapp(e.target.value) || null)}
                />
              </CrudField>
              <CrudField label="WhatsApp">
                <CrudInput
                  mono
                  disabled={dis}
                  value={maskWhatsapp(profile.whatsapp ?? '')}
                  onChange={(e) => setP('whatsapp', maskWhatsapp(e.target.value) || null)}
                />
              </CrudField>
              <CrudField label="E-mail geral">
                <CrudInput
                  type="email"
                  disabled={dis}
                  value={profile.emailGeneral ?? ''}
                  onChange={(e) => setP('emailGeneral', e.target.value || null)}
                />
              </CrudField>
              <CrudField label="E-mail fiscal">
                <CrudInput
                  type="email"
                  disabled={dis}
                  value={profile.emailFiscal ?? ''}
                  onChange={(e) => setP('emailFiscal', e.target.value || null)}
                />
              </CrudField>
            </CrudFormSection>

            <CrudFormSection title="Responsável Legal" icon={<ShieldCheck className="w-3.5 h-3.5" />}>
              <CrudField label="Nome" span={2}>
                <CrudInput
                  disabled={dis}
                  value={profile.legalRepName ?? ''}
                  onChange={(e) => setP('legalRepName', e.target.value || null)}
                />
              </CrudField>
              <CrudField label="CPF">
                <CrudInput
                  mono
                  disabled={dis}
                  value={maskCpf(profile.legalRepCpf ?? '')}
                  onChange={(e) => setP('legalRepCpf', maskCpf(e.target.value) || null)}
                />
              </CrudField>
              <CrudField label="Cargo">
                <CrudInput
                  disabled={dis}
                  value={profile.legalRepRole ?? ''}
                  onChange={(e) => setP('legalRepRole', e.target.value || null)}
                />
              </CrudField>
              <CrudField label="E-mail">
                <CrudInput
                  type="email"
                  disabled={dis}
                  value={profile.legalRepEmail ?? ''}
                  onChange={(e) => setP('legalRepEmail', e.target.value || null)}
                />
              </CrudField>
              <CrudField label="Telefone">
                <CrudInput
                  mono
                  disabled={dis}
                  value={maskWhatsapp(profile.legalRepPhone ?? '')}
                  onChange={(e) => setP('legalRepPhone', maskWhatsapp(e.target.value) || null)}
                />
              </CrudField>
            </CrudFormSection>
          </div>
        </div>
      )}

      {/* ABA 3 — CERTIFICADO DIGITAL */}
      {tab === 'certificado' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[14px]">
          <CrudFormSection title="Situação do e-CNPJ A1" icon={<FileKey2 className="w-3.5 h-3.5" />}>
            {activeCert ? (
              <div className="sm:col-span-2 space-y-2 text-xs">
                <p className="text-[var(--text-primary)]">
                  CNPJ do certificado:{' '}
                  <strong className="font-data">{maskCnpj(activeCert.subjectCnpj)}</strong>
                </p>
                <p className="text-[var(--text-secondary)]">
                  Validade: <strong>{new Date(activeCert.validToIso).toLocaleDateString('pt-BR')}</strong> ·{' '}
                  <strong
                    className={
                      activeCert.compliance.status === 'VALID'
                        ? 'text-emerald-400'
                        : activeCert.compliance.status === 'EXPIRING_SOON'
                          ? 'text-amber-300'
                          : 'text-red-400'
                    }
                  >
                    {activeCert.compliance.daysRemaining} dia(s) restantes
                  </strong>
                </p>
                {!activeCert.compliance.operationAllowed && (
                  <p className="text-red-300">
                    Certificado vencido: operações externas bloqueadas (Art. 30 Res. 1.026/2026).
                  </p>
                )}
                {isAdmin &&
                  (confirmRevokeId === activeCert.id ? (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={certBusy}
                        onClick={() => void handleCertRevoke(activeCert.id)}
                        className="h-8 px-3 rounded-lg border border-red-500/40 bg-red-500/15 text-red-300 text-xs font-bold cursor-pointer"
                      >
                        Confirmar revogação
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRevokeId(null)}
                        className="h-8 px-3 rounded-lg border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRevokeId(activeCert.id)}
                      className="h-8 px-3 rounded-lg border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] hover:text-red-300 cursor-pointer"
                    >
                      Revogar certificado
                    </button>
                  ))}
              </div>
            ) : (
              <p className="sm:col-span-2 text-xs text-amber-300">
                Nenhum certificado ativo. Sem e-CNPJ A1 válido, as operações externas ficam bloqueadas
                (Art. 30 da Res. CONTRAN 1.026/2026).
              </p>
            )}
          </CrudFormSection>

          <CrudFormSection title="Enviar novo certificado (.pfx / .p12)" icon={<Upload className="w-3.5 h-3.5" />}>
            {isAdmin ? (
              <>
                <CrudField label="Senha do certificado" span={2} hint="A senha não é armazenada no navegador nem registrada em log.">
                  <CrudPasswordInput
                    value={certPass}
                    onChange={(e) => setCertPass(e.target.value)}
                    autoComplete="off"
                  />
                </CrudField>
                <div className="sm:col-span-2">
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".pfx,.p12"
                    disabled={certBusy}
                    onChange={(e) => void handleCertUpload(e.target.files?.[0])}
                    className="block w-full text-xs text-[var(--text-secondary)] file:mr-3 file:rounded-lg file:border-0 file:bg-[#047C94] file:px-3 file:py-2 file:text-xs file:font-bold file:text-white"
                  />
                  <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                    O CNPJ do certificado precisa ser o mesmo do estabelecimento; divergência é recusada.
                  </p>
                </div>
              </>
            ) : (
              <p className="sm:col-span-2 text-xs text-[var(--text-muted)]">
                Somente administradores enviam ou revogam o certificado.
              </p>
            )}
            {certError && <p className="sm:col-span-2 text-xs text-red-300">{certError}</p>}
            {certFeedback && <p className="sm:col-span-2 text-xs text-emerald-300">{certFeedback}</p>}
          </CrudFormSection>
        </div>
      )}

      {/* ABA 4 — NICHO */}
      {tab === 'nicho' && (
        <div className="flex flex-col gap-[14px]">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            {(['REVENDA_USADOS', 'CONCESSIONARIA', 'FROTA'] as MarketNicheId[]).map((id) => {
              const Icon = NICHE_ICONS[id];
              const selected = niches.includes(id);
              const entry = catalog?.[id];
              return (
                <div
                  key={id}
                  className={`rounded-[14px] border p-4 transition ${
                    selected
                      ? 'border-[#2DD4BF] bg-[#0F2735]/60 ring-1 ring-[#2DD4BF]/40'
                      : 'border-[var(--border-subtle)] glass-surface'
                  }`}
                >
                  <button
                    type="button"
                    disabled={dis}
                    onClick={() => toggleNiche(id)}
                    className="flex w-full items-start gap-3 text-left cursor-pointer disabled:cursor-not-allowed"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#033744] text-[#68ACBF] shrink-0">
                      <Icon className="w-5 h-5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-[var(--text-primary)]">
                        {entry?.label ?? NICHE_FALLBACK[id].label}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">
                        {entry?.description ?? NICHE_FALLBACK[id].description}
                      </span>
                    </span>
                    <span
                      className={`ml-auto h-4 w-4 shrink-0 rounded border ${
                        selected ? 'bg-[#2DD4BF] border-[#2DD4BF]' : 'border-[var(--border-strong)]'
                      }`}
                    />
                  </button>
                  {selected && niches.length > 1 && (
                    <label className="mt-3 flex cursor-pointer items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                      <input
                        type="radio"
                        name="primary-niche"
                        disabled={dis}
                        checked={primaryNiche === id}
                        onChange={() => setPrimaryNiche(id)}
                        className="accent-[#2DD4BF]"
                      />
                      Nicho principal (define a tela inicial)
                    </label>
                  )}
                  {selected && entry?.zeroKmDisclaimer && (
                    <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                      {entry.zeroKmDisclaimer}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {isAdmin && preview && (
            <CrudFormSection title="O que muda ao salvar" icon={<Layers className="w-3.5 h-3.5" />}>
              <div className="sm:col-span-2 space-y-2 text-xs text-[var(--text-secondary)]">
                <p>
                  Perfil resultante: <strong>{preview.targetBusinessProfile}</strong> · tela inicial:{' '}
                  <strong>{preview.targetHomeView}</strong>
                </p>
                {preview.addedModules.length > 0 && (
                  <p className="text-emerald-300">
                    Módulos que aparecem: {preview.addedModules.map((m) => MODULE_LABELS[m] ?? m).join(', ')}
                  </p>
                )}
                {preview.removedModules.length > 0 && (
                  <p className="text-amber-300">
                    Módulos que somem do menu: {preview.removedModules.map((m) => MODULE_LABELS[m] ?? m).join(', ')}
                  </p>
                )}
                {(preview.hiddenRecords.garageVehicles > 0 ||
                  preview.hiddenRecords.fleetVehicles > 0 ||
                  preview.hiddenRecords.fleetFines > 0) && (
                  <p className="text-[var(--text-muted)]">
                    Registros ocultados (nunca apagados): {preview.hiddenRecords.garageVehicles} veículo(s) de
                    pátio, {preview.hiddenRecords.fleetVehicles} veículo(s) de frota,{' '}
                    {preview.hiddenRecords.fleetFines} multa(s).
                  </p>
                )}
                {preview.blocked && (
                  <p className="font-bold text-red-300">{preview.blockReason}</p>
                )}
              </div>
            </CrudFormSection>
          )}
          {previewError && <p className="text-xs text-red-300">{previewError}</p>}
        </div>
      )}

      {/* ABA 5 — PARÂMETROS DO NICHO */}
      {tab === 'parametros' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[14px]">
          {hasCommerce && (
            <CrudFormSection title="Comércio de Veículos · RENAVE" icon={<CarFront className="w-3.5 h-3.5" />}>
              <CrudField label="Integradora RENAVE indicada" span={2}>
                <CrudSelect
                  disabled={dis}
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as RenaveIntegratorProvider)}
                >
                  <option value="SERPRO_HOMOLOG">SERPRO Homologação</option>
                  <option value="DATASTOCK_TRILLIA">Datastock / Trillia</option>
                  <option value="B3">B3</option>
                  <option value="OUTRA">Outra integradora SENATRAN</option>
                </CrudSelect>
              </CrudField>
              <CrudField label="Situação no Credencia">
                <CrudSelect
                  disabled={dis}
                  value={profile.credenciaStatus}
                  onChange={(e) => setP('credenciaStatus', e.target.value)}
                >
                  <option value="NAO_INICIADO">Não iniciado</option>
                  <option value="EM_ANALISE">Em análise</option>
                  <option value="HABILITADO">Habilitado</option>
                  <option value="SUSPENSO">Suspenso</option>
                </CrudSelect>
              </CrudField>
              <CrudField label="Emissor de NF-e">
                <CrudSelect
                  disabled={dis}
                  value={profile.nfeIssuerProvider}
                  onChange={(e) => setP('nfeIssuerProvider', e.target.value)}
                >
                  <option value="NAO_CONFIGURADO">Não configurado</option>
                  <option value="MEUDFE">MeuDFe</option>
                  <option value="SEFAZ_PROPRIO">Sistema próprio / SEFAZ</option>
                  <option value="OUTRO">Outro</option>
                </CrudSelect>
              </CrudField>
              <CrudField label="Exibir custos de preparação" span={2}>
                <div className={dis ? 'pointer-events-none opacity-60' : ''}>
                  <CrudSwitch
                    checked={showPrepCosts}
                    onChange={setShowPrepCosts}
                    activeLabel="Exibir"
                    inactiveLabel="Ocultar"
                  />
                </div>
              </CrudField>
              {onOpenView && (
                <div className="sm:col-span-2">
                  <button
                    type="button"
                    onClick={() => onOpenView('dealer-renave-book')}
                    className="h-8 px-3 rounded-lg border border-[var(--border-subtle)] text-xs font-bold text-[#68ACBF] hover:bg-[var(--bg-surface-elevated)] cursor-pointer"
                  >
                    Abrir Taxas & Regras da UF
                  </button>
                </div>
              )}
              <p className="sm:col-span-2 text-[11px] text-[var(--text-muted)]">
                Os protocolos RENAVE exibidos hoje são de homologação (simulados). Nenhuma integração real
                com integradora está ativa nesta versão.
              </p>
            </CrudFormSection>
          )}

          {hasFleet && (
            <CrudFormSection title="Frota & Transportadora" icon={<Truck className="w-3.5 h-3.5" />}>
              <p className="sm:col-span-2 text-xs text-[var(--text-secondary)]">
                Regras de alerta e canal WhatsApp já possuem telas próprias.
              </p>
              {onOpenView && (
                <div className="sm:col-span-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenView('alert-engine')}
                    className="h-8 px-3 rounded-lg border border-[var(--border-subtle)] text-xs font-bold text-[#68ACBF] hover:bg-[var(--bg-surface-elevated)] cursor-pointer"
                  >
                    Robô de Alertas
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenView('whatsapp-channel')}
                    className="h-8 px-3 rounded-lg border border-[var(--border-subtle)] text-xs font-bold text-[#68ACBF] hover:bg-[var(--bg-surface-elevated)] cursor-pointer"
                  >
                    Canal WhatsApp
                  </button>
                </div>
              )}
            </CrudFormSection>
          )}
        </div>
      )}
    </div>
  );
}
