import React, { useState } from 'react';
import { Check, Copy, Download, Search, Send, ShieldCheck } from 'lucide-react';
import {
  allCoreColorTokens,
  softHamTokens,
  tokensTsSnippet,
} from '../design-system/tokens';
import {
  Button,
  Input,
  KpiCard,
  MercosulPlate,
  StatusBadge,
} from './ui/Primitives';
import { PetrolAtmosphere, ReticleMark } from './ui/PetrolAtmosphere';
import {
  SOFTHAM_LOGO_SVG_EXPORT,
  SoftHamEmblem,
} from './ui/SoftHamBrandMark';

interface DesignSystemShowcaseProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

export function DesignSystemShowcase({
  theme,
  onToggleTheme,
}: DesignSystemShowcaseProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [sampleInput, setSampleInput] = useState('RJT4E82');
  const [sampleSearch, setSampleSearch] = useState('');
  const [codeTab, setCodeTab] = useState<'css' | 'ts'>('css');

  const cssVariablesSnippet = `:root {
  --bg-canvas: #F2F6F7;
  --bg-surface: #FDFEFF;
  --brand-deep-petrol: #033744;
  --brand-cyan-teal: #047C94;
  --brand-luminous-cyan: #68ACBF;
  --text-primary: #0C1114;
  --text-muted: #5F7A83;
  --border-subtle: rgba(3, 55, 68, 0.12);
  --status-regular: #0F8A5F;
  --status-warning: #D97706;
  --status-critical: #DC2626;
}

.dark {
  --bg-canvas: #010101;
  --bg-surface: #0C1114;
  --brand-deep-petrol: #033744;
  --brand-cyan-teal: #047C94;
  --brand-luminous-cyan: #68ACBF;
  --text-primary: #FDFEFF;
  --text-muted: #78959D;
  --border-subtle: rgba(156, 185, 193, 0.18);
  --status-regular: #10B981;
  --status-warning: #F59E0B;
  --status-critical: #EF4444;
}`;

  const denseTableRows = [
    {
      plate: 'RJT4E82',
      ait: 'PRF-2026-8841209',
      cnpj: '14.892.310/0001-42',
      sne: 'R$ 117,14',
      nicRisk: 'R$ 585,69',
      deadline: '03h 42m 18s',
      tone: 'critical' as const,
      status: 'NIC Iminente',
    },
    {
      plate: 'FQA9C15',
      ait: 'DER-SP-2026-441092',
      cnpj: '14.892.310/0001-42',
      sne: 'R$ 880,41',
      nicRisk: 'R$ 5.869,40',
      deadline: '09h 15m 44s',
      tone: 'accent' as const,
      status: 'Link Enviado',
    },
    {
      plate: 'KLM5D64',
      ait: 'ARTESP-2026-712840',
      cnpj: '14.892.310/0001-42',
      sne: 'R$ 78,10',
      nicRisk: 'R$ 0,00',
      deadline: 'Protocolado',
      tone: 'regular' as const,
      status: 'SNE Resgatado',
    },
  ];

  const copyValue = (key: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  return (
    <div className="flex flex-col gap-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Design System & Paleta Oficial — SoftHam Frotas 360
          </h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Estética Obsidian + Deep Petrol + Cyan Teal + Pure White · Filosofia "Less Noise, More Impact" ·{' '}
            <span className="font-data text-[var(--text-secondary)]">packages/ui/src/tokens.ts</span>
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={onToggleTheme}>
          Alternar para {theme === 'dark' ? 'Light Mode' : 'Executive Dark Mode'}
        </Button>
      </div>

      {/* Dark Obsidian Brand Board Signature Strip (Inspired by Approved Visual Direction) */}
      <section
        aria-label="Manifesto visual SoftHam Frotas 360"
        className="grid grid-cols-1 lg:grid-cols-12 gap-3.5"
      >
        {/* Left: Obsidian Manifesto + Petrol Silk Atmosphere */}
        <div className="lg:col-span-6 relative rounded-2xl overflow-hidden bg-[#0C1114] border border-[#9CB9C1]/20 p-6 flex flex-col justify-between min-h-[188px] shadow-[0_18px_42px_-24px_rgba(1,1,1,0.9)]">
          <div className="absolute inset-0 softham-dot-matrix opacity-70 pointer-events-none" />
          <PetrolAtmosphere variant="hero" className="absolute inset-0 opacity-95" />
          <div className="relative z-10 flex items-center justify-between">
            <span className="font-data text-[11px] tracking-wider text-[#9CB9C1]">
              SOFTHAM FROTAS 360 · BRAND SYSTEM
            </span>
            <ReticleMark />
          </div>
          <div className="relative z-10 mt-6">
            <p className="text-2xl sm:text-[28px] font-bold tracking-tight text-[#FDFEFF] leading-[1.1]">
              Less Noise.
              <br />
              <span className="text-[#68ACBF]">More Impact.</span>
            </p>
            <p className="mt-2 text-xs text-[#9CB9C1] max-w-md">
              Superfícies Obsidian translúcidas, precisão tabular em reais e zero poluição visual para decisões executivas de frota.
            </p>
          </div>
        </div>

        {/* Center: Orbital Dot Sphere + Brand Color Dots */}
        <div className="lg:col-span-3 relative rounded-2xl overflow-hidden bg-[#0C1114] border border-[#9CB9C1]/20 p-5 flex flex-col justify-between min-h-[188px]">
          <PetrolAtmosphere variant="orbit" className="absolute inset-0" />
          <div className="relative z-10 flex items-center justify-between">
            <span className="font-data text-[10px] tracking-wider text-[#78959D]">
              BRAND COLORS
            </span>
            <ReticleMark className="w-3 h-3" />
          </div>
          <div className="relative z-10 flex items-center gap-3 mt-auto pt-6">
            {[
              { hex: '#033744', label: 'Deep Petrol' },
              { hex: '#047C94', label: 'Cyan Teal' },
              { hex: '#FDFEFF', label: 'Pure White' },
            ].map((dot) => (
              <button
                key={dot.hex}
                type="button"
                title={`${dot.label} (${dot.hex})`}
                onClick={() => copyValue(`dot-${dot.hex}`, dot.hex)}
                className="w-10 h-10 rounded-full border border-[#9CB9C1]/35 transition-transform hover:scale-110 cursor-pointer shadow-[0_4px_14px_rgba(0,0,0,0.45)]"
                style={{ backgroundColor: dot.hex }}
                aria-label={`Copiar ${dot.label} ${dot.hex}`}
              />
            ))}
          </div>
        </div>

        {/* Right: Typography Specimen Card (Dark Obsidian) */}
        <div className="lg:col-span-3 relative rounded-2xl overflow-hidden bg-[#0C1114] border border-[#9CB9C1]/20 p-5 flex flex-col justify-between min-h-[188px]">
          <div className="flex items-center justify-between">
            <span className="font-data text-[10px] tracking-wider text-[#78959D]">
              TYPOGRAPHY
            </span>
            <span className="font-data text-[10px] text-[#68ACBF]">500 / 700</span>
          </div>
          <div className="flex items-end justify-between gap-3 mt-auto">
            <span className="text-5xl font-bold tracking-tight text-[#FDFEFF] leading-none">
              Aa
            </span>
            <div className="text-right">
              <p className="text-sm font-bold text-[#FDFEFF]">Satoshi</p>
              <p className="text-[11px] text-[#9CB9C1]">Medium · Bold</p>
              <p className="font-data text-[10px] text-[#68ACBF] mt-0.5">
                + JetBrains Mono
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Official Logo & Brand Mark Showcase (Sculpted S-360 Orbital Ribbon) */}
      <section aria-label="Logotipo oficial SoftHam Frotas 360" className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              00. Logotipo Oficial — Elo Orbital S-360°
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Monograma escultórico contínuo unindo o "S" de SoftHam à órbita 360° de proteção de frota.
            </p>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              const blob = new Blob([SOFTHAM_LOGO_SVG_EXPORT], {
                type: 'image/svg+xml;charset=utf-8',
              });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'softham-frotas-360-logo.svg';
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              URL.revokeObjectURL(url);
            }}
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Baixar Logo SVG
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
          {/* Primary Horizontal Lockup on Deep Obsidian */}
          <div className="md:col-span-6 relative rounded-2xl overflow-hidden bg-[#0C1114] border border-[#9CB9C1]/20 p-6 flex items-center justify-center min-h-[168px]">
            <div className="absolute inset-0 softham-dot-matrix opacity-55 pointer-events-none" />
            <div className="relative z-10 flex items-center gap-4">
              <SoftHamEmblem size={64} variant="sculpted" />
              <div className="flex flex-col leading-none">
                <span className="text-3xl font-bold tracking-[-0.03em] text-[#FDFEFF]">
                  SoftHam
                </span>
                <span className="mt-1.5 font-data text-xs font-bold tracking-[0.24em] text-[#68ACBF]">
                  FROTAS 360°
                </span>
              </div>
            </div>
            <span className="absolute bottom-3 left-4 font-data text-[10px] text-[#78959D]">
              ASSINATURA PRINCIPAL · DARK OBSIDIAN
            </span>
          </div>

          {/* Wireframe Orbital Emblem over Petrol Silk */}
          <div className="md:col-span-3 relative rounded-2xl overflow-hidden bg-[#0C1114] border border-[#9CB9C1]/20 p-6 flex items-center justify-center min-h-[168px]">
            <PetrolAtmosphere variant="card" className="absolute inset-0 opacity-95" />
            <SoftHamEmblem
              size={72}
              variant="wireframe"
              className="relative z-10 drop-shadow-[0_0_20px_rgba(104,172,191,0.38)]"
            />
            <span className="absolute bottom-3 left-4 font-data text-[10px] text-[#9CB9C1]">
              WIREFRAME ORBITAL
            </span>
          </div>

          {/* Official App Icon Tile (Mist Teal -> Petrol Mid with Obsidian Squircle) */}
          <div className="md:col-span-3 relative rounded-2xl overflow-hidden bg-softham-tile border border-[#9CB9C1]/25 p-6 flex items-center justify-center min-h-[168px]">
            <div className="w-[82px] h-[82px] rounded-[22px] bg-[#0C1114] border border-[#9CB9C1]/25 shadow-[0_18px_36px_-10px_rgba(1,1,1,0.75),inset_0_1px_0_rgba(253,254,255,0.12)] flex items-center justify-center">
              <SoftHamEmblem size={54} variant="sculpted" />
            </div>
            <span className="absolute bottom-3 left-4 font-data text-[10px] text-[#FDFEFF]/85">
              APP ICON · PWA
            </span>
          </div>
        </div>
      </section>

      {/* Section 1: Core Palette Swatches */}
      <section className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              01. Paleta Oficial & CSS Variables (Dark + Light)
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Clique em qualquer token para copiar o código HEX exato.
            </p>
          </div>
          <span className="font-data text-xs text-[var(--text-muted)]">
            10 tokens base · 3 semânticos CONTRAN
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {allCoreColorTokens.map((swatch) => {
            const isCopied = copiedKey === swatch.token;
            const needsDarkBorder = swatch.hex === '#FDFEFF' || swatch.hex === '#010101';
            return (
              <button
                key={swatch.token}
                type="button"
                onClick={() => copyValue(swatch.token, swatch.hex)}
                className="text-left rounded-xl glass-surface hover:border-[var(--border-strong)] overflow-hidden transition-colors cursor-pointer group flex flex-col"
              >
                <div
                  className={`h-20 w-full flex items-end justify-between p-2.5 ${
                    needsDarkBorder ? 'border-b border-[var(--border-subtle)]' : ''
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                >
                  <span
                    className={`font-data text-[11px] font-bold px-1.5 py-0.5 rounded ${
                      swatch.hex === '#FDFEFF' ||
                      swatch.hex === '#9CB9C1' ||
                      swatch.hex === '#74A7AA' ||
                      swatch.hex === '#68ACBF'
                        ? 'bg-[#0C1114]/80 text-[#FDFEFF]'
                        : 'bg-[#010101]/55 text-[#FDFEFF]'
                    }`}
                  >
                    {swatch.hex}
                  </span>
                  <span className="p-1 rounded bg-[#010101]/45 text-[#FDFEFF] opacity-0 group-hover:opacity-100 transition-opacity">
                    {isCopied ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </span>
                </div>
                <div className="p-3 flex-1 flex flex-col gap-1">
                  <p className="text-xs font-bold text-[var(--text-primary)]">
                    {swatch.name}
                  </p>
                  <p className="font-data text-[11px] text-[#047C94] dark:text-[#68ACBF]">
                    {swatch.token}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] leading-snug mt-0.5">
                    {swatch.role}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* CONTRAN Semantic Colors + Official Gradients */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 mt-1">
          {/* Semantic Compliance */}
          <div className="lg:col-span-7 rounded-xl glass-surface p-5 flex flex-col gap-3.5">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Cores Semânticas de Compliance CONTRAN
            </h3>
            <div className="divide-y divide-[var(--border-subtle)]">
              {Object.values(softHamTokens.semantic).map((sem) => (
                <div
                  key={sem.cssVar}
                  className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-xs font-bold text-[var(--text-primary)]">
                      {sem.name}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">{sem.usage}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => copyValue(`${sem.cssVar}-dark`, sem.darkHex)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] font-data text-[11px] text-[var(--text-primary)] cursor-pointer hover:border-[var(--border-strong)]"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: sem.darkHex }}
                      />
                      Dark {sem.darkHex}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyValue(`${sem.cssVar}-light`, sem.lightHex)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] font-data text-[11px] text-[var(--text-primary)] cursor-pointer hover:border-[var(--border-strong)]"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: sem.lightHex }}
                      />
                      Light {sem.lightHex}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Official Gradients */}
          <div className="lg:col-span-5 rounded-xl glass-surface p-5 flex flex-col gap-3.5">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Gradientes Oficiais
            </h3>
            <div className="grid grid-cols-1 gap-3 flex-1">
              <div className="rounded-xl bg-softham-hero p-4 text-[#FDFEFF] border border-[#68ACBF]/30 flex flex-col justify-between min-h-[96px]">
                <span className="text-xs font-bold">Hero / Destaque</span>
                <span className="font-data text-[11px] text-[#9CB9C1]">
                  135deg · #0C1114 → #033744 → #047C94
                </span>
              </div>
              <div className="rounded-xl bg-softham-tile p-4 text-[#FDFEFF] border border-[#9CB9C1]/30 flex flex-col justify-between min-h-[96px]">
                <span className="text-xs font-bold">Tile / Banner Atmosférico</span>
                <span className="font-data text-[11px] text-[#FDFEFF]/85">
                  180deg · #74A7AA → #184C59
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Typography Scale & Tabular Discipline */}
      <section className="rounded-xl glass-surface p-5 flex flex-col gap-5">
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            02. Escala Tipográfica — Satoshi + JetBrains Mono
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Satoshi (500 / 700) para interface e títulos; JetBrains Mono com{' '}
            <span className="font-data">tabular-nums</span> obrigatório para placas, CNPJs, valores em R$ e prazos.
          </p>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          <div className="py-3.5 flex flex-col md:flex-row md:items-baseline justify-between gap-2">
            <span className="font-data text-xs text-[var(--text-muted)] w-44 shrink-0">
              Display / Satoshi 700 · 32px
            </span>
            <p className="text-[32px] font-bold tracking-tight text-[var(--text-primary)] leading-tight flex-1">
              Torre de Controle 360°
            </p>
          </div>
          <div className="py-3.5 flex flex-col md:flex-row md:items-baseline justify-between gap-2">
            <span className="font-data text-xs text-[var(--text-muted)] w-44 shrink-0">
              KPI Value / Mono 700 · 26px
            </span>
            <p className="font-data text-[26px] font-bold text-[var(--status-regular)] leading-none flex-1">
              R$ 152.920,40
            </p>
          </div>
          <div className="py-3.5 flex flex-col md:flex-row md:items-baseline justify-between gap-2">
            <span className="font-data text-xs text-[var(--text-muted)] w-44 shrink-0">
              Section Heading / Satoshi 700 · 16px
            </span>
            <p className="text-base font-bold text-[var(--text-primary)] flex-1">
              Fila de Urgência 72h — Prevenção de Multa NIC
            </p>
          </div>
          <div className="py-3.5 flex flex-col md:flex-row md:items-baseline justify-between gap-2">
            <span className="font-data text-xs text-[var(--text-muted)] w-44 shrink-0">
              Body UI / Satoshi 500 · 14px
            </span>
            <p className="text-sm font-medium text-[var(--text-secondary)] flex-1">
              Dispare o link oficial no WhatsApp do condutor sem necessidade de senha ou instalação de aplicativo.
            </p>
          </div>
          <div className="py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <span className="font-data text-xs text-[var(--text-muted)] w-44 shrink-0">
              Technical Data / Mono Tabular
            </span>
            <div className="flex flex-wrap items-center gap-4 flex-1">
              <MercosulPlate plate="RJT4E82" size="sm" />
              <span className="font-data text-xs text-[var(--text-primary)]">
                CNPJ 14.892.310/0001-42
              </span>
              <span className="font-data text-xs font-bold text-[var(--status-critical)]">
                03h 42m 18s
              </span>
              <span className="font-data text-xs text-[var(--text-secondary)]">
                AIT PRF-2026-8841209
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Buttons, Badges & Inputs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 rounded-xl glass-surface p-5 flex flex-col gap-5">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              03. Botões & Pill Badges CONTRAN
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              CTA primário em Cyan Teal (#047C94), secundário em Deep Petrol (#033744) e badges semânticos com ícone + rótulo.
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <p className="text-xs font-medium text-[var(--text-muted)]">Hierarquia de Botões</p>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="primary">
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                Primário (#047C94)
              </Button>
              <Button variant="secondary">Secundário (#033744)</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger">Crítico</Button>
              <Button variant="primary" disabled>
                Desabilitado
              </Button>
            </div>
          </div>

          <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-col gap-3">
            <p className="text-xs font-medium text-[var(--text-muted)]">
              Pill Badges Semânticos (Ícone + Texto — Acessibilidade WCAG AA)
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="regular" label="SNE 40% Resgatado" />
              <StatusBadge tone="warning" label="Prazo NIC ≤ 72h" />
              <StatusBadge tone="critical" label="CRLV-e Vencido" />
              <StatusBadge tone="accent" label="Link WhatsApp Enviado" />
              <StatusBadge tone="neutral" label="e-CNPJ A1 · 47 dias" />
            </div>
          </div>
        </section>

        <section className="lg:col-span-6 rounded-xl glass-surface p-5 flex flex-col gap-4">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              04. Inputs & Campos de Validação
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Bordas sutis em Soft Ice Mist (#9CB9C1 · 16%) e anel de foco Cyan Teal.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Placa Mercosul"
              value={sampleInput}
              onChange={(e) => setSampleInput(e.target.value.toUpperCase())}
              hint="Formato padrão Mercosul (AAA0A00)"
              className="font-data uppercase"
            />
            <Input
              label="Busca rápida"
              value={sampleSearch}
              onChange={(e) => setSampleSearch(e.target.value)}
              placeholder="AIT, placa ou motorista..."
              leftIcon={<Search className="w-4 h-4" />}
            />
          </div>

          <Input
            label="Validação de e-CNPJ A1 (Exemplo de Estado Crítico)"
            defaultValue="14.892.310/0001-00"
            error="Dígito verificador divergente na base SERPRO SENATRAN."
            className="font-data"
          />
        </section>
      </div>

      {/* Section 4: KPI Cards + Dense Table Specimen + tokens.ts */}
      <section className="flex flex-col gap-4">
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            05. Cards KPI, Tabela Densa & Exportação de Tokens
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Anatomia oficial de métricas executivas e arquivo de tokens pronto para o monorepo.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <KpiCard
            title="Economia Auditada SNE 40%"
            value="R$ 94.280,40"
            subtitle="Validado via SERPRO e-Frotas"
            detailLine="184 autos quitados com desconto máximo"
            accentTone="regular"
          />
          <KpiCard
            title="Exposição NIC Evitada"
            value="R$ 58.640,00"
            subtitle="Taxa de indicação no prazo: 94,2%"
            detailLine="Zero autuações Art. 257 §8º no trimestre"
            accentTone="accent"
          />
          <KpiCard
            title="Validade e-CNPJ A1"
            value="47 dias"
            subtitle="Procuração SENATRAN regular"
            detailLine="Renovação automática agendada para 30d"
            accentTone="warning"
            rightVisual={<ShieldCheck className="w-5 h-5 text-[var(--status-regular)]" />}
          />
        </div>

        {/* Dense Data Table Specimen */}
        <div className="rounded-xl glass-surface overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--text-primary)]">
              Tabela Densa — Alinhamento Tabular (JetBrains Mono)
            </span>
            <span className="font-data text-[11px] text-[var(--text-muted)]">
              altura de linha 44px · tabular-nums
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-muted)]">
                  <th className="py-2.5 px-5">Placa</th>
                  <th className="py-2.5 px-4">Auto (AIT)</th>
                  <th className="py-2.5 px-4">CNPJ</th>
                  <th className="py-2.5 px-4 text-right">SNE 40%</th>
                  <th className="py-2.5 px-4 text-right">Risco NIC</th>
                  <th className="py-2.5 px-4 text-right">Prazo</th>
                  <th className="py-2.5 px-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                {denseTableRows.map((row) => (
                  <tr
                    key={row.ait}
                    className="h-11 hover:bg-[var(--bg-surface-hover)]/60 transition-colors"
                  >
                    <td className="py-2 px-5 font-data font-bold text-[var(--text-primary)]">
                      {row.plate}
                    </td>
                    <td className="py-2 px-4 font-data text-[var(--text-secondary)]">
                      {row.ait}
                    </td>
                    <td className="py-2 px-4 font-data text-[var(--text-muted)]">
                      {row.cnpj}
                    </td>
                    <td className="py-2 px-4 text-right font-data text-[var(--status-regular)] font-medium">
                      {row.sne}
                    </td>
                    <td className="py-2 px-4 text-right font-data font-bold text-[var(--text-primary)]">
                      {row.nicRisk}
                    </td>
                    <td className="py-2 px-4 text-right font-data text-[var(--text-secondary)]">
                      {row.deadline}
                    </td>
                    <td className="py-2 px-5 text-right">
                      <StatusBadge tone={row.tone} label={row.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* CSS Variables & tokens.ts Exporter */}
        <div className="rounded-xl glass-surface overflow-hidden">
          <div className="px-5 py-3 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface-elevated)]">
              <button
                type="button"
                onClick={() => setCodeTab('css')}
                className={`px-3 py-1 rounded-md font-data text-xs font-medium cursor-pointer transition-colors ${
                  codeTab === 'css'
                    ? 'bg-[#047C94] text-[#FDFEFF]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                CSS Variables (Dark + Light)
              </button>
              <button
                type="button"
                onClick={() => setCodeTab('ts')}
                className={`px-3 py-1 rounded-md font-data text-xs font-medium cursor-pointer transition-colors ${
                  codeTab === 'ts'
                    ? 'bg-[#047C94] text-[#FDFEFF]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                packages/ui/src/tokens.ts
              </button>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                copyValue(
                  codeTab === 'css' ? 'tokens-css' : 'tokens-ts',
                  codeTab === 'css' ? cssVariablesSnippet : tokensTsSnippet
                )
              }
            >
              {copiedKey === (codeTab === 'css' ? 'tokens-css' : 'tokens-ts') ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Copiado
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copiar {codeTab === 'css' ? 'CSS' : 'TypeScript'}
                </>
              )}
            </Button>
          </div>
          <pre className="p-5 overflow-x-auto text-xs font-data leading-relaxed text-[var(--text-secondary)] bg-[var(--bg-surface-elevated)]/60">
            <code>{codeTab === 'css' ? cssVariablesSnippet : tokensTsSnippet}</code>
          </pre>
        </div>
      </section>
    </div>
  );
}
