const state = {
  token: localStorage.getItem('frotas360_token') || '',
  user: null,
  drivers: [],
  vehicles: [],
  legalEntities: [],
  activeView: 'dashboard',
};

const VIEW_META = {
  dashboard: ['Torre de Controle', 'Visão consolidada de compliance, multas e risco financeiro.'],
  fines: ['Multas, SNE 40% & NIC', 'Gestão em tempo real de autuações e prevenção de multa NIC.'],
  fleet: ['Frota & Condutores', 'Cadastro de placas Mercosul, RENAVAM, CRLV-e e validade de CNH.'],
  demobilization: ['Desmobilização RENAVE / ATPV-e', 'Roteamento automático por UF, CNAE, gravame e e-CNPJ.'],
  audit: ['Auditoria WORM (5 Anos)', 'Trilha encadeada em SHA-256 pronta para auditoria SENATRAN e LGPD.'],
};

function formatBrl(cents) {
  return (Number(cents || 0) / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg, isError = false) {
  const el = document.getElementById('toast-bar');
  el.textContent = msg;
  el.classList.toggle('error', isError);
  el.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add('hidden'), 4500);
}

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && state.token) {
      logout();
    }
    throw new Error(data.error || `Erro HTTP ${res.status}`);
  }
  return data;
}

function logout() {
  state.token = '';
  state.user = null;
  localStorage.removeItem('frotas360_token');
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('login-view').classList.remove('hidden');
}

function switchView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  document.querySelectorAll('.view').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `view-${viewName}`);
  });
  const [title, sub] = VIEW_META[viewName] || ['SoftHam Frotas 360', ''];
  document.getElementById('page-title').textContent = title;
  document.getElementById('page-subtitle').textContent = sub;
  loadAllData().catch((err) => showToast(err.message, true));
}

async function loadAllData() {
  const [summary, vehiclesRes, driversRes, finesRes, entitiesRes, demobRes, auditRes] =
    await Promise.all([
      api('/api/v1/dashboard/summary'),
      api('/api/v1/vehicles'),
      api('/api/v1/drivers'),
      api('/api/v1/fines'),
      api('/api/v1/legal-entities'),
      api('/api/v1/demobilization/cases'),
      api('/api/v1/audit/events'),
    ]);

  state.vehicles = vehiclesRes.items;
  state.drivers = driversRes.items;
  state.legalEntities = entitiesRes.items;

  renderDashboard(summary);
  renderFines(finesRes.items, finesRes.auditedSavings);
  renderFleet(vehiclesRes.items, driversRes.items);
  renderDemobilization(demobRes.items, demobRes.ufCapabilities);
  renderAudit(auditRes.items);
}

function renderDashboard(s) {
  document.getElementById('tenant-label').textContent = s.tenantName;
  const wormBadge = document.getElementById('worm-badge');
  wormBadge.textContent = s.audit.valid
    ? `WORM SHA-256 íntegro (${s.audit.checkedCount} eventos)`
    : 'ALERTA: Cadeia WORM comprometida';
  wormBadge.className = `pill ${s.audit.valid ? 'pill-ok' : 'pill-danger'}`;

  document.getElementById('kpi-grid').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Frota Monitorada</div>
      <div class="kpi-value">${s.fleet.totalVehicles}</div>
      <div class="kpi-sub">${s.fleet.activeVehicles} ativos • ${s.fleet.crlvPendingCount} CRLV-e pendente(s)</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Multas em Aberto</div>
      <div class="kpi-value">${s.fines.openCount}</div>
      <div class="kpi-sub">${s.fines.pendingNominationCount} sem condutor indicado (risco NIC)</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Risco Monitorado (SNE Crítico + NIC)</div>
      <div class="kpi-value">${formatBrl(s.financial.totalMonitoredRiskExposureCents)}</div>
      <div class="kpi-sub">Total em aberto: ${formatBrl(s.financial.totalOpenFinesCents)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Economia Auditada Real</div>
      <div class="kpi-value">${formatBrl(s.financial.measuredAvoidedCostCents)}</div>
      <div class="kpi-sub">ROI medido: ${s.financial.measuredRoiMultiple}x • CNHs em alerta: ${s.drivers.cnhExpiringOrExpiredCount}</div>
    </div>
  `;

  document.getElementById('financial-breakdown').innerHTML = `
    <div class="metric-row"><span>Referência legal SNE 40% (benefício do governo)</span><strong>${formatBrl(s.financial.governmentSneDiscountReferenceCents)}</strong></div>
    <div class="metric-row"><span>Desconto SNE em janela crítica (≤ 7 dias)</span><strong>${formatBrl(s.financial.sneDeadlineRiskProtectedCents)}</strong></div>
    <div class="metric-row"><span>Exposição de multa NIC (condutor pendente)</span><strong>${formatBrl(s.financial.nicPenaltyExposureCents)}</strong></div>
    <div class="metric-row"><span>Economia comprovada em eventos auditados</span><strong>${formatBrl(s.financial.measuredAvoidedCostCents)}</strong></div>
    <div class="metric-row"><span>Assinatura mensal estimada (piso R$ 299)</span><strong>${formatBrl(s.financial.estimatedMonthlySubscriptionCents)}</strong></div>
  `;
}

function renderFines(fines, savings) {
  const driverOptions = state.drivers
    .map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)}</option>`)
    .join('');

  document.getElementById('fines-tbody').innerHTML = fines
    .map((f) => {
      const statusPill =
        f.status === 'PAID_SNE'
          ? '<span class="pill pill-ok">Paga com SNE 40%</span>'
          : f.status === 'PAID_FULL'
            ? '<span class="pill pill-info">Paga Integral</span>'
            : f.status === 'DRIVER_NOMINATED'
              ? '<span class="pill pill-info">Condutor Indicado</span>'
              : '<span class="pill pill-danger">Aberta</span>';

      const sneText =
        f.daysToSneDeadline >= 0
          ? `${f.daysToSneDeadline} dia(s) (${formatBrl(f.sneDiscount40Cents)})`
          : 'Prazo expirado';

      const driverCell = f.driverIdentificationPending
        ? `<span class="pill pill-danger">Pendente (${f.daysToDriverIdDeadline}d)</span>`
        : escapeHtml(f.nominatedDriverName || 'Indicado');

      const actions = [];
      if (f.driverIdentificationPending) {
        actions.push(`
          <div class="inline-actions">
            <select id="drv-sel-${escapeHtml(f.id)}">${driverOptions}</select>
            <button class="btn btn-secondary btn-sm" onclick="nominateDriver('${escapeHtml(f.id)}')">Indicar Condutor</button>
          </div>
        `);
      }
      if (f.status === 'OPEN' || f.status === 'DRIVER_NOMINATED') {
        actions.push(
          `<button class="btn btn-primary btn-sm" onclick="payFineSne('${escapeHtml(f.id)}')">Liquidar SNE</button>`,
        );
      }

      return `
        <tr>
          <td><strong>${escapeHtml(f.plate)}</strong><div class="muted small mono">${escapeHtml(f.aitNumber)}</div></td>
          <td>${escapeHtml(f.issuingAgency)}<div class="muted small">${escapeHtml(f.description)}</div></td>
          <td><strong>${formatBrl(f.originalAmountCents)}</strong></td>
          <td>${sneText}</td>
          <td>${driverCell}</td>
          <td>${statusPill}</td>
          <td><div class="inline-actions">${actions.join('') || '—'}</div></td>
        </tr>
      `;
    })
    .join('');

  document.getElementById('savings-tbody').innerHTML =
    savings.length === 0
      ? '<tr><td colspan="4" class="muted">Nenhum evento auditado ainda. Indique um condutor no prazo ou liquide uma multa em janela crítica de SNE.</td></tr>'
      : savings
          .map(
            (ev) => `
        <tr>
          <td class="mono">${escapeHtml(ev.recordedAtIso.slice(0, 19).replace('T', ' '))}</td>
          <td><span class="pill pill-ok">${escapeHtml(ev.type)}</span></td>
          <td><strong>${formatBrl(ev.avoidedCostCents)}</strong></td>
          <td>${escapeHtml(ev.reason)}</td>
        </tr>`,
          )
          .join('');
}

function renderFleet(vehicles, drivers) {
  document.getElementById('vehicles-tbody').innerHTML = vehicles
    .map(
      (v) => `
    <tr>
      <td><strong class="mono">${escapeHtml(v.plate)}</strong></td>
      <td>${escapeHtml(v.brandModel)} <span class="muted">(${v.year})</span></td>
      <td>${escapeHtml(v.uf)}</td>
      <td class="mono">${escapeHtml(v.renavam)}</td>
      <td>${v.crlvValid ? '<span class="pill pill-ok">Válido</span>' : '<span class="pill pill-danger">Pendente</span>'}</td>
      <td>${v.hasActiveGravame ? '<span class="pill pill-warn">Gravame Ativo</span>' : '<span class="pill pill-ok">Livre</span>'}</td>
      <td>${escapeHtml(v.status)}</td>
    </tr>`,
    )
    .join('');

  document.getElementById('drivers-tbody').innerHTML = drivers
    .map((d) => {
      const cls =
        d.cnhStatus === 'VALIDA'
          ? 'pill-ok'
          : d.cnhStatus === 'VENCENDO_30D'
            ? 'pill-warn'
            : 'pill-danger';
      return `
        <tr>
          <td><strong>${escapeHtml(d.name)}</strong></td>
          <td class="mono">${escapeHtml(d.cpf)}</td>
          <td class="mono">${escapeHtml(d.cnhNumber)} (${escapeHtml(d.cnhCategory)})</td>
          <td>${escapeHtml(d.cnhExpiresAtIso.slice(0, 10))}</td>
          <td><span class="pill ${cls}">${escapeHtml(d.cnhStatus)} (${d.cnhDaysRemaining}d)</span></td>
        </tr>`;
    })
    .join('');
}

function renderDemobilization(cases, ufCapabilities) {
  const ufSelect = document.getElementById('sim-uf');
  if (ufSelect.options.length === 0 && ufCapabilities) {
    Object.values(ufCapabilities).forEach((cap) => {
      const opt = document.createElement('option');
      opt.value = cap.uf;
      opt.textContent = `${cap.uf} — ${cap.stateName} (${cap.renaveUsedStatus})`;
      if (cap.uf === 'SP') opt.selected = true;
      ufSelect.appendChild(opt);
    });
  }

  document.getElementById('case-vehicle-select').innerHTML = state.vehicles
    .map(
      (v) =>
        `<option value="${escapeHtml(v.id)}">${escapeHtml(v.plate)} — ${escapeHtml(v.brandModel)} (${v.uf}${v.hasActiveGravame ? ', GRAVAME' : ''})</option>`,
    )
    .join('');

  document.getElementById('case-entity-select').innerHTML = state.legalEntities
    .map(
      (e) =>
        `<option value="${escapeHtml(e.id)}">${escapeHtml(e.legalName)} (CNAE ${escapeHtml(e.primaryCnae)})</option>`,
    )
    .join('');

  document.getElementById('demob-cases-tbody').innerHTML =
    cases.length === 0
      ? '<tr><td colspan="6" class="muted">Nenhum processo aberto ainda. Use o formulário acima para gerar um caso auditado.</td></tr>'
      : cases
          .map(
            (c) => `
        <tr>
          <td class="mono"><strong>${escapeHtml(c.plate)}</strong></td>
          <td>${escapeHtml(c.vehicleUf)}</td>
          <td class="mono">${escapeHtml(c.sellerCnpj)} / ${escapeHtml(c.sellerPrimaryCnae)}</td>
          <td><span class="pill ${c.recommendedTrack === 'RENAVE_PARTNER' ? 'pill-ok' : 'pill-info'}">${escapeHtml(c.recommendedTrack)}</span></td>
          <td>${c.dispensesPhysicalEntryInspection ? 'Sim (Res. 1.032/2026)' : 'Não'}</td>
          <td>${escapeHtml(c.reason)}</td>
        </tr>`,
          )
          .join('');
}

function renderAudit(events) {
  document.getElementById('audit-tbody').innerHTML = events
    .map(
      (ev) => `
    <tr>
      <td class="mono">${escapeHtml(ev.occurredAtIso.slice(0, 19).replace('T', ' '))}</td>
      <td><strong>${escapeHtml(ev.action)}</strong></td>
      <td>${escapeHtml(ev.entityType)} <span class="muted mono">${escapeHtml(ev.entityId)}</span></td>
      <td class="mono">${escapeHtml(ev.actorUserId)}</td>
      <td class="mono">${escapeHtml(ev.eventHash.slice(0, 22))}…</td>
    </tr>`,
    )
    .join('');
}

window.nominateDriver = async function (fineId) {
  const select = document.getElementById(`drv-sel-${fineId}`);
  if (!select || !select.value) return;
  try {
    const res = await api(`/api/v1/fines/${fineId}/nominate-driver`, {
      method: 'POST',
      body: JSON.stringify({ driverId: select.value }),
    });
    const extra = res.savingsRecorded
      ? ` Economia auditada: ${formatBrl(res.savingsRecorded.avoidedCostCents)} (NIC evitada).`
      : '';
    showToast(`Condutor indicado com sucesso.${extra}`);
    await loadAllData();
  } catch (err) {
    showToast(err.message, true);
  }
};

window.payFineSne = async function (fineId) {
  try {
    const res = await api(`/api/v1/fines/${fineId}/pay-sne`, { method: 'POST', body: '{}' });
    const extra = res.savingsRecorded
      ? ` Economia auditada em janela crítica: ${formatBrl(res.savingsRecorded.avoidedCostCents)}.`
      : ' Liquidada com desconto legal do SNE.';
    showToast(`Multa liquidada (${formatBrl(res.fine.paidAmountCents)}).${extra}`);
    await loadAllData();
  } catch (err) {
    showToast(err.message, true);
  }
};

async function triggerSimulatedWebhook() {
  const targetVehicle = state.vehicles[0];
  if (!targetVehicle) {
    showToast('Cadastre ao menos um veículo primeiro.', true);
    return;
  }
  const randomSuffix = Math.floor(100000 + Math.random() * 899999);
  try {
    const res = await api('/api/v1/webhooks/efrotas', {
      method: 'POST',
      body: JSON.stringify({
        eventId: `evt_sim_${Date.now()}`,
        plate: targetVehicle.plate,
        aitNumber: `PRF-2026-${randomSuffix}`,
        issuingAgency: 'PRF - Push SERPRO e-Frotas',
        infractionCode: '746-30',
        description: 'Excesso de velocidade entre 20% e 50% (simulação push e-Frotas)',
        originalAmountCents: 19523,
        sneDeadlineDays: 4,
        driverIdDeadlineDays: 6,
      }),
    });
    showToast(`Push e-Frotas ingerido (HTTP 202) para placa ${res.plate} — Multa ${res.fineId}.`);
    await loadAllData();
  } catch (err) {
    showToast(err.message, true);
  }
}

async function initSession() {
  if (!state.token) return;
  try {
    state.user = await api('/api/v1/auth/me');
    document.getElementById('user-label').textContent = `${state.user.name} (${state.user.role})`;
    document.getElementById('login-view').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');
    await loadAllData();
  } catch {
    logout();
  }
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('login-error');
  errEl.classList.add('hidden');
  try {
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    const res = await api('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    state.token = res.accessToken;
    localStorage.setItem('frotas360_token', state.token);
    await initSession();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
});

document.getElementById('logout-btn').addEventListener('click', logout);
document.getElementById('refresh-btn').addEventListener('click', () => loadAllData());
document.getElementById('simulate-webhook-btn').addEventListener('click', triggerSimulatedWebhook);
document.getElementById('simulate-webhook-btn-2').addEventListener('click', triggerSimulatedWebhook);

document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => switchView(btn.dataset.view));
});
document.querySelectorAll('[data-jump]').forEach((btn) => {
  btn.addEventListener('click', () => switchView(btn.dataset.jump));
});

document.getElementById('vehicle-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    await api('/api/v1/vehicles', {
      method: 'POST',
      body: JSON.stringify({
        plate: fd.get('plate'),
        renavam: fd.get('renavam'),
        brandModel: fd.get('brandModel'),
        uf: String(fd.get('uf') || '').toUpperCase(),
        year: Number(fd.get('year')),
        odometerKm: Number(fd.get('odometerKm') || 0),
        hasActiveGravame: fd.get('hasActiveGravame') === 'on',
      }),
    });
    e.target.reset();
    showToast('Veículo cadastrado e auditado na cadeia WORM.');
    await loadAllData();
  } catch (err) {
    showToast(err.message, true);
  }
});

document.getElementById('driver-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    await api('/api/v1/drivers', {
      method: 'POST',
      body: JSON.stringify({
        name: fd.get('name'),
        cpf: fd.get('cpf'),
        cnhNumber: fd.get('cnhNumber'),
        cnhCategory: fd.get('cnhCategory'),
        cnhExpiresAtIso: fd.get('cnhExpiresAtIso'),
        phone: fd.get('phone'),
      }),
    });
    e.target.reset();
    showToast('Condutor cadastrado com monitoramento automático de CNH.');
    await loadAllData();
  } catch (err) {
    showToast(err.message, true);
  }
});

document.getElementById('demob-sim-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const secRaw = String(fd.get('sellerSecondaryCnaes') || '').trim();
  const resultEl = document.getElementById('demob-sim-result');
  try {
    const res = await api('/api/v1/demobilization/simulate', {
      method: 'POST',
      body: JSON.stringify({
        vehicleUf: fd.get('vehicleUf'),
        sellerPrimaryCnae: fd.get('sellerPrimaryCnae'),
        sellerSecondaryCnaes: secRaw ? secRaw.split(',').map((s) => s.trim()) : [],
        isIteBodybuilder: fd.get('isIteBodybuilder') === 'on',
        hasActiveFinancingGravame: fd.get('hasActiveFinancingGravame') === 'on',
        isCertificateExpired: fd.get('isCertificateExpired') === 'on',
      }),
    });
    resultEl.innerHTML = `
      <strong>Trilha recomendada:</strong> ${escapeHtml(res.track)}<br/>
      <strong>Motivo:</strong> ${escapeHtml(res.reason)}<br/>
      <strong>Dispensa vistoria física de entrada (Res. 1.032/2026):</strong> ${res.dispensesPhysicalEntryInspection ? 'Sim' : 'Não'}<br/>
      <strong>Prazo geral de notificação de venda:</strong> ${res.saleNotificationDeadlineDays} dias (confirmar Detran local)
    `;
    resultEl.classList.remove('hidden');
  } catch (err) {
    resultEl.innerHTML = `<span class="pill pill-danger">BLOQUEIO REGULATÓRIO</span> ${escapeHtml(err.message)}`;
    resultEl.classList.remove('hidden');
  }
});

document.getElementById('demob-case-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    const created = await api('/api/v1/demobilization/cases', {
      method: 'POST',
      body: JSON.stringify({
        vehicleId: fd.get('vehicleId'),
        sellerLegalEntityId: fd.get('sellerLegalEntityId'),
      }),
    });
    showToast(`Processo aberto para ${created.plate} na trilha ${created.recommendedTrack}.`);
    await loadAllData();
  } catch (err) {
    showToast(err.message, true);
  }
});

document.getElementById('verify-worm-btn').addEventListener('click', async () => {
  const el = document.getElementById('worm-verify-result');
  try {
    const res = await api('/api/v1/audit/verify');
    el.innerHTML = res.valid
      ? `<span class="pill pill-ok">ÍNTEGRO</span> Todos os ${res.checkedCount} eventos verificados sem quebra na cadeia SHA-256.`
      : `<span class="pill pill-danger">ADULTERAÇÃO DETECTADA</span> Quebra no evento ${escapeHtml(res.brokenAtId)}.`;
    el.classList.remove('hidden');
  } catch (err) {
    showToast(err.message, true);
  }
});

initSession();
