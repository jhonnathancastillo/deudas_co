/**
 * Controlador principal de Deudas CO.
 * UI móvil intuitiva, animaciones ligeras y guardado automático en cada acción.
 */
(function (global) {
  'use strict';

  const Cal = global.ColombiaCalendar;
  const Store = global.DeudasStorage;
  const Fin = global.DeudasFinance;

  let state = null;
  let activeTab = 'hoy';
  let todayStr = Cal.getColombiaTodayStr();
  let calMonthKey = Cal.getMonthKey(todayStr);
  let selectedCalDate = todayStr;
  let toastTimer = null;
  let deferredInstallPrompt = null;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
  }

  async function persistAndRefresh(toastMsg) {
    const res = await Store.saveState(state);
    const statusEl = $('#saveStatusText');
    if (statusEl) {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      statusEl.textContent = res.ok ? `Guardado ✓ ${hh}:${mm}` : 'Error al guardar';
      statusEl.classList.add('saved-flash');
      setTimeout(() => statusEl.classList.remove('saved-flash'), 1200);
    }
    renderAll();
    if (toastMsg) showToast(toastMsg);
  }

  function applyTheme(theme) {
    const t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    const icon = $('#themeIcon');
    if (icon) icon.textContent = t === 'dark' ? '☀️' : '🌙';
  }

  // --- Bottom Sheet Modal ---
  function openSheet(title, bodyHtml, onBind) {
    $('#sheetTitle').textContent = title;
    const body = $('#sheetBody');
    body.innerHTML = bodyHtml;
    const backdrop = $('#sheetBackdrop');
    backdrop.hidden = false;
    if (typeof onBind === 'function') onBind(body);
  }

  function closeSheet() {
    const backdrop = $('#sheetBackdrop');
    backdrop.hidden = true;
    $('#sheetBody').innerHTML = '';
  }

  // --- Render Principal ---
  function renderAll() {
    todayStr = Cal.getColombiaTodayStr();
    const currentMonthKey = Cal.getMonthKey(todayStr);
    const currentSummary = Fin.calculateMonthSummary(state, currentMonthKey, todayStr);
    const plan = Fin.calculateRecommendedPlan(state, currentSummary);

    renderHoyView(currentSummary, plan);
    renderDeudasView(currentSummary);
    renderCalendarioView();
    renderPlanView(currentSummary, plan);
  }

  // --- VISTA 1: HOY ---
  function renderHoyView(summary, plan) {
    const container = $('#view-hoy');
    const dayInfo = Cal.getDayStatus(todayStr);
    const isCountedDay = summary.includeWeekendsAndHolidays || dayInfo.isBusinessDay;
    const todayIndex = summary.businessDays.indexOf(todayStr);
    const dayLabelPrefix = summary.includeWeekendsAndHolidays ? 'Día activo' : 'Día hábil';
    const dayBadge = isCountedDay
      ? `${dayLabelPrefix} ${todayIndex + 1} de ${summary.totalBusinessDaysCount}`
      : dayInfo.reason;

    const todayPayments = state.payments.filter((p) => p.date === todayStr);
    const totalRemainingDebt = state.debts
      .filter((d) => d.active)
      .reduce((s, d) => s + d.remainingDebt, 0);

    const daysWord = summary.includeWeekendsAndHolidays ? 'días' : 'días hábiles';
    let heroTitle = 'Cuota mínima para hoy';
    let heroAmount = summary.dynamicDailyQuota;
    let heroExplain = '';

    if (!isCountedDay) {
      heroTitle = 'Hoy no es día hábil';
      heroAmount = 0;
      heroExplain = `${dayInfo.reason}. Este día no cuenta en el cálculo diario; próximo día hábil estimado: ${Fin.formatCOP(summary.dynamicDailyQuota)}.`;
    } else if (summary.remainingMonthTarget <= 0) {
      heroTitle = '¡Meta del mes cubierta!';
      heroAmount = 0;
      heroExplain = `Ya cubriste los ${Fin.formatCOP(summary.monthTarget)} de este mes. Cualquier abono extra acelera tu salida.`;
    } else if (summary.todayLogged) {
      heroTitle = `Abonado hoy: ${Fin.formatCOP(summary.paidToday)}`;
      heroAmount = summary.dynamicDailyQuota;
      heroExplain = summary.remainingDaysCount > 0
        ? `Recálculo automático: quedan ${Fin.formatCOP(summary.remainingMonthTarget)} en ${summary.remainingDaysCount} ${daysWord} (${Fin.formatCOP(summary.dynamicDailyQuota)}/día).`
        : `Último día del mes: aún faltan ${Fin.formatCOP(summary.remainingMonthTarget)} para completar las cuotas.`;
    } else {
      heroExplain = `Faltan ${Fin.formatCOP(summary.remainingMonthTarget)} ÷ ${Math.max(1, summary.remainingDaysCount)} ${daysWord} restantes (meta base del mes: ${Fin.formatCOP(summary.baseDailyQuota)}/día).`;
    }

    const ctaLabel = summary.todayLogged
      ? '+ Agregar / editar abono de hoy'
      : (isCountedDay ? '✓ Anotar abono de hoy' : '+ Hacer abono voluntario hoy');

    const debtRowsHtml = summary.monthDebts.length === 0
      ? '<div class="empty-state">No tienes deudas activas registradas.</div>'
      : summary.monthDebts.map(({ debt, installment, effectiveDueDate, dueShifted, isMarkedPaid }) => {
          const isVar = Fin.hasVariableOverride(debt, summary.monthKey);
          const dueDayNum = Cal.parseDateKey(effectiveDueDate).day;
          let statusBadge = '';
          if (isMarkedPaid) {
            statusBadge = '<span class="badge badge-success">Cubierta ✓</span>';
          } else if (effectiveDueDate < todayStr) {
            statusBadge = '<span class="badge badge-danger">Vencía día ' + dueDayNum + '</span>';
          } else if (effectiveDueDate === todayStr) {
            statusBadge = '<span class="badge badge-warning">Vence hoy</span>';
          } else {
            statusBadge = `<span class="badge badge-neutral">Día ${debt.paymentDay}${dueShifted ? ' → ' + dueDayNum : ''}</span>`;
          }

          return `
            <div class="debt-compact-row">
              <div style="min-width:0;flex:1;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong style="font-size:0.9rem;">${escapeHtml(debt.name)}</strong>
                  ${statusBadge}
                  ${isVar ? '<span class="badge badge-accent">Variable</span>' : ''}
                </div>
                <div class="small-text muted">
                  Saldo: ${Fin.formatCOP(debt.remainingDebt)} · Cuota: <strong>${Fin.formatCOP(installment)}</strong>
                </div>
              </div>
              <button class="btn btn-soft btn-sm" type="button" data-action="toggle-paid-month" data-id="${escapeHtml(debt.id)}" data-month="${summary.monthKey}">
                ${isMarkedPaid ? 'Desmarcar' : 'Marcar'}
              </button>
            </div>
          `;
        }).join('');

    const todayLogsHtml = todayPayments.length === 0
      ? ''
      : `
        <div class="card">
          <div class="section-header" style="margin-top:0;margin-bottom:4px;">
            <h3 class="section-title">Movimientos de hoy</h3>
            <span class="badge badge-success">${todayPayments.length} registro(s)</span>
          </div>
          ${todayPayments.map((p) => {
            const debtName = p.debtId ? (state.debts.find((d) => d.id === p.debtId)?.name || 'Deuda') : 'Abono del día';
            return `
              <div class="log-item">
                <div style="min-width:0;">
                  <strong style="font-size:0.88rem;">${escapeHtml(debtName)}</strong>
                  <div class="small-text muted">${escapeHtml(p.note || (p.countsTowardMonthlyPool === false ? 'Marca de cuota sin sumar al fondo' : 'Abono registrado'))}</div>
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                  <strong>${Fin.formatCOP(p.amount)}</strong>
                  <button class="icon-btn small" type="button" data-action="edit-payment" data-id="${escapeHtml(p.id)}" title="Editar">✎</button>
                  <button class="icon-btn small" type="button" data-action="delete-payment" data-id="${escapeHtml(p.id)}" title="Eliminar">🗑</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;

    container.innerHTML = `
      <div class="card hero-card">
        <div class="hero-kicker">
          <span>${escapeHtml(Cal.formatSpanishDate(todayStr))}</span>
          <span class="badge badge-glass">${escapeHtml(dayBadge)}</span>
        </div>
        <div class="small-text" style="opacity:0.9;font-weight:600;">${escapeHtml(heroTitle)}</div>
        <div class="hero-amount">${isCountedDay ? Fin.formatCOP(heroAmount) : (summary.todayLogged ? Fin.formatCOP(summary.paidToday) : 'Descanso')}</div>
        <p class="hero-explain">${escapeHtml(heroExplain)}</p>

        <div class="hero-subbox">
          <div>
            <small>Recomendado para salir más rápido</small>
            <strong>${Fin.formatCOP(plan.recommendedDailyQuota)} / ${summary.includeWeekendsAndHolidays ? 'día' : 'día hábil'}</strong>
          </div>
          <span class="badge badge-glass">-${plan.monthsSaved} meses</span>
        </div>

        <div style="margin-bottom:12px;">
          <div style="display:flex;justify-content:space-between;font-size:0.76rem;margin-bottom:5px;">
            <span>Progreso ${escapeHtml(Cal.formatMonthYear(summary.monthKey))}</span>
            <strong>${Fin.formatCOP(summary.coveredInMonth)} / ${Fin.formatCOP(summary.monthTarget)} (${summary.completionPct}%)</strong>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${summary.completionPct}%"></div>
          </div>
        </div>

        <button class="btn btn-white btn-full" type="button" data-action="open-payment-modal" data-date="${todayStr}">
          ${escapeHtml(ctaLabel)}
        </button>
      </div>

      <button class="toggle-pill-btn ${summary.includeWeekendsAndHolidays ? 'active' : ''}" type="button" data-action="toggle-weekends-holidays">
        <span>${summary.includeWeekendsAndHolidays ? '📅 Fines de semana y festivos: HABILITADOS' : '📅 Habilitar fines de semana y festivos'}</span>
        <span class="switch-track" aria-hidden="true"><span class="switch-thumb"></span></span>
      </button>

      <div class="kpi-grid-3">
        <div class="kpi-box">
          <span class="kpi-label">Falta del mes</span>
          <span class="kpi-value">${Fin.formatCOP(summary.remainingMonthTarget)}</span>
        </div>
        <div class="kpi-box">
          <span class="kpi-label">${summary.includeWeekendsAndHolidays ? 'Días rest.' : 'Hábiles rest.'}</span>
          <span class="kpi-value">${summary.remainingDaysCount} días</span>
        </div>
        <div class="kpi-box">
          <span class="kpi-label">Deuda total</span>
          <span class="kpi-value">${Fin.formatCOP(totalRemainingDebt)}</span>
        </div>
      </div>

      ${summary.nextUnpaidItem ? `
        <div class="card" style="padding:10px 12px;display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <div class="small-text">
            <span class="muted">Siguiente cuota pendiente:</span><br>
            <strong>${escapeHtml(summary.nextUnpaidItem.debt.name)}</strong> (Día ${summary.nextUnpaidItem.debt.paymentDay})
          </div>
          <span class="badge badge-primary">${Fin.formatCOP(summary.nextUnpaidItem.installment)}</span>
        </div>
      ` : ''}

      ${todayLogsHtml}

      <div class="section-header">
        <h3 class="section-title">Cuotas de ${escapeHtml(Cal.formatMonthYear(summary.monthKey))}</h3>
        <button class="btn btn-soft btn-sm" type="button" data-action="go-tab" data-tab="deudas">Editar deudas</button>
      </div>
      <div class="debt-list">
        ${debtRowsHtml}
      </div>
    `;
  }

  // --- VISTA 2: DEUDAS ---
  function renderDeudasView(summary) {
    const container = $('#view-deudas');
    const activeDebts = state.debts.filter((d) => d.active);
    const totalRemaining = activeDebts.reduce((s, d) => s + d.remainingDebt, 0);

    const cardsHtml = state.debts.length === 0
      ? '<div class="card empty-state">Aún no tienes deudas. Toca "+ Nueva deuda" para agregar una.</div>'
      : state.debts
          .slice()
          .sort((a, b) => Number(b.active) - Number(a.active) || a.paymentDay - b.paymentDay)
          .map((d) => {
            const monthInst = Fin.getDebtInstallmentForMonth(d, summary.monthKey, true);
            const paidPct = d.totalDebt > 0
              ? Math.min(100, Math.max(0, Math.round(((d.totalDebt - d.remainingDebt) / d.totalDebt) * 100)))
              : 0;
            const overridesEntries = Object.entries(d.monthlyOverrides || {}).sort((a, b) => a[0].localeCompare(b[0]));
            const overridesHtml = overridesEntries.length === 0
              ? ''
              : `<div style="display:flex;gap:5px;flex-wrap:wrap;">
                  ${overridesEntries.map(([mk, val]) => `<span class="badge badge-accent">${escapeHtml(Cal.formatMonthYear(mk))}: ${Fin.formatCOP(val)}</span>`).join('')}
                </div>`;

            const isPaidThisMonth = Boolean(d.paidMonths && d.paidMonths[summary.monthKey]);

            return `
              <div class="card debt-card" style="${d.active ? '' : 'opacity:0.6;'}">
                <div class="debt-top">
                  <div class="debt-day-pill">
                    <span>Día</span>
                    ${d.paymentDay}
                  </div>
                  <div class="debt-meta">
                    <h3 class="debt-name">
                      ${escapeHtml(d.name)}
                      ${!d.active ? '<span class="badge badge-neutral">Pausada</span>' : ''}
                      ${isPaidThisMonth ? '<span class="badge badge-success">Mes pagado ✓</span>' : ''}
                    </h3>
                    <div class="debt-sub">
                      Plazo: ${d.months} meses · Base: ${Fin.formatCOP(d.minInstallment)}
                    </div>
                  </div>
                  <div class="debt-amount-col">
                    <div class="debt-cuota">${Fin.formatCOP(monthInst)}</div>
                    <div class="debt-cuota-label">Cuota ${escapeHtml(Cal.MONTHS_ES[summary.month - 1].slice(0, 3))}</div>
                  </div>
                </div>

                <div>
                  <div style="display:flex;justify-content:space-between;font-size:0.76rem;margin-bottom:4px;">
                    <span class="muted">Saldo restante: <strong>${Fin.formatCOP(d.remainingDebt)}</strong></span>
                    <span class="muted">Total inicial: ${Fin.formatCOP(d.totalDebt)} (${paidPct}%)</span>
                  </div>
                  <div class="progress-track">
                    <div class="progress-fill" style="width:${paidPct}%"></div>
                  </div>
                </div>

                ${overridesHtml}

                <div class="btn-row">
                  <button class="btn btn-primary btn-sm" type="button" data-action="pay-debt" data-id="${escapeHtml(d.id)}">
                    Abonar
                  </button>
                  <button class="btn ${isPaidThisMonth ? 'btn-outline' : 'btn-soft'} btn-sm" type="button" data-action="toggle-paid-month" data-id="${escapeHtml(d.id)}" data-month="${summary.monthKey}">
                    ${isPaidThisMonth ? 'Desmarcar mes' : 'Marcar mes'}
                  </button>
                  <button class="btn btn-soft btn-sm" type="button" data-action="edit-debt" data-id="${escapeHtml(d.id)}">
                    Editar
                  </button>
                </div>
              </div>
            `;
          }).join('');

    container.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-box">
          <span class="kpi-label">Saldo total activo</span>
          <span class="kpi-value">${Fin.formatCOP(totalRemaining)}</span>
        </div>
        <div class="kpi-box">
          <span class="kpi-label">Cuotas ${escapeHtml(Cal.formatMonthYear(summary.monthKey))}</span>
          <span class="kpi-value">${Fin.formatCOP(summary.monthTarget)}</span>
        </div>
      </div>

      <div class="section-header">
        <h3 class="section-title">Tus deudas (${state.debts.length})</h3>
        <button class="btn btn-primary btn-sm" type="button" data-action="new-debt">+ Nueva deuda</button>
      </div>

      <div class="debt-list">
        ${cardsHtml}
      </div>
    `;
  }

  // --- VISTA 3: CALENDARIO COLOMBIANO ---
  function renderCalendarioView() {
    const container = $('#view-calendario');
    const summary = Fin.calculateMonthSummary(state, calMonthKey, todayStr);
    const { year, month } = summary;
    const totalDays = Cal.getDaysInMonth(year, month);

    // Lunes = 0 ... Domingo = 6
    const firstDow = Cal.getDayOfWeek(Cal.formatDateKey(year, month, 1));
    const leadingEmpty = firstDow === 0 ? 6 : firstDow - 1;

    const paymentsByDate = new Map();
    for (const p of state.payments) {
      if (!p.date.startsWith(calMonthKey)) continue;
      const arr = paymentsByDate.get(p.date) || [];
      arr.push(p);
      paymentsByDate.set(p.date, arr);
    }

    const dueByDay = new Map();
    for (const item of summary.monthDebts) {
      const clampedDay = Math.min(item.debt.paymentDay, totalDays);
      const arr = dueByDay.get(clampedDay) || [];
      arr.push(item);
      dueByDay.set(clampedDay, arr);
    }

    let cellsHtml = '';
    for (let i = 0; i < leadingEmpty; i++) {
      cellsHtml += '<div class="cal-cell empty"></div>';
    }

    for (let d = 1; d <= totalDays; d++) {
      const dateKey = Cal.formatDateKey(year, month, d);
      const dayInfo = Cal.getDayStatus(dateKey);
      const dayPayments = paymentsByDate.get(dateKey) || [];
      const hasPoolPayment = dayPayments.some((p) => p.countsTowardMonthlyPool !== false);
      const dueItems = dueByDay.get(d) || [];

      const classes = ['cal-cell'];
      if (dayInfo.holidayName) classes.push('holiday');
      else if (dayInfo.isWeekend) classes.push('weekend');
      if (hasPoolPayment) classes.push('paid');
      if (dateKey === todayStr) classes.push('today');
      if (dateKey === selectedCalDate) classes.push('selected');

      const dots = [];
      if (hasPoolPayment) dots.push('<span class="cal-dot paid"></span>');
      if (dueItems.length > 0) dots.push('<span class="cal-dot due"></span>');
      if (dayInfo.holidayName) dots.push('<span class="cal-dot holiday"></span>');

      cellsHtml += `
        <button class="${classes.join(' ')}" type="button" data-action="select-cal-date" data-date="${dateKey}" aria-label="${escapeHtml(Cal.formatSpanishDate(dateKey))}">
          <span>${d}</span>
          <div class="cal-dots">${dots.join('')}</div>
        </button>
      `;
    }

    // Asegurar que selectedCalDate pertenece al mes visible
    if (!selectedCalDate.startsWith(calMonthKey)) {
      selectedCalDate = calMonthKey === Cal.getMonthKey(todayStr) ? todayStr : Cal.formatDateKey(year, month, 1);
    }

    const selStatus = Cal.getDayStatus(selectedCalDate);
    const selDayNum = Cal.parseDateKey(selectedCalDate).day;
    const selDue = dueByDay.get(selDayNum) || [];
    const selPayments = paymentsByDate.get(selectedCalDate) || [];

    const holidaysHtml = summary.holidays.length === 0
      ? '<span class="small-text muted">No hay festivos nacionales en este mes.</span>'
      : summary.holidays.map((h) => `<span class="badge badge-warning">${h.day} · ${escapeHtml(h.name)}</span>`).join(' ');

    container.innerHTML = `
      <div class="card">
        <div class="cal-header">
          <button class="icon-btn small" type="button" data-action="cal-prev" aria-label="Mes anterior">‹</button>
          <div style="text-align:center;">
            <h3 class="cal-month-title">${escapeHtml(Cal.formatMonthYear(calMonthKey))}</h3>
            <span class="small-text muted">${summary.totalBusinessDaysCount} ${summary.includeWeekendsAndHolidays ? 'días activos' : 'días hábiles'} · Base ${Fin.formatCOP(summary.baseDailyQuota)}/día</span>
          </div>
          <button class="icon-btn small" type="button" data-action="cal-next" aria-label="Mes siguiente">›</button>
        </div>

        <div class="cal-weekdays">
          <span>Lun</span><span>Mar</span><span>Mié</span><span>Jue</span><span>Vie</span><span>Sáb</span><span>Dom</span>
        </div>

        <div class="cal-grid">
          ${cellsHtml}
        </div>

        <div class="cal-legend">
          <span class="legend-item"><span class="legend-swatch" style="background:var(--success-soft);border:1px solid var(--success)"></span>Abonado</span>
          <span class="legend-item"><span class="legend-swatch" style="background:var(--warning-soft);border:1px solid var(--warning)"></span>Festivo CO</span>
          <span class="legend-item"><span class="legend-swatch" style="background:var(--accent)"></span>Día de pago</span>
        </div>
      </div>

      <button class="toggle-pill-btn ${summary.includeWeekendsAndHolidays ? 'active' : ''}" type="button" data-action="toggle-weekends-holidays">
        <span>${summary.includeWeekendsAndHolidays ? '📅 Fines de semana y festivos: HABILITADOS' : '📅 Habilitar fines de semana y festivos'}</span>
        <span class="switch-track" aria-hidden="true"><span class="switch-thumb"></span></span>
      </button>

      <div class="card">
        <div class="section-header" style="margin-top:0;margin-bottom:6px;">
          <div>
            <strong style="font-size:0.94rem;">${escapeHtml(Cal.formatSpanishDate(selectedCalDate))}</strong>
            <div class="small-text muted">${escapeHtml(selStatus.reason)}</div>
          </div>
          <button class="btn btn-primary btn-sm" type="button" data-action="open-payment-modal" data-date="${selectedCalDate}">
            + Abonar
          </button>
        </div>

        ${selDue.length > 0 ? `
          <div style="margin:8px 0;display:flex;flex-direction:column;gap:5px;">
            ${selDue.map((item) => `
              <div class="badge badge-accent" style="justify-content:space-between;width:100%;padding:6px 10px;border-radius:10px;">
                <span>Vence: ${escapeHtml(item.debt.name)}</span>
                <strong>${Fin.formatCOP(item.installment)}</strong>
              </div>
            `).join('')}
          </div>
        ` : ''}

        ${selPayments.length === 0
          ? '<div class="small-text muted" style="padding:6px 0;">Sin abonos registrados este día.</div>'
          : selPayments.map((p) => {
              const debtName = p.debtId ? (state.debts.find((d) => d.id === p.debtId)?.name || 'Deuda') : 'Abono del día';
              return `
                <div class="log-item">
                  <div>
                    <strong style="font-size:0.86rem;">${escapeHtml(debtName)}</strong>
                    <div class="small-text muted">${escapeHtml(p.note || 'Registrado')}</div>
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;">
                    <strong>${Fin.formatCOP(p.amount)}</strong>
                    <button class="icon-btn small" type="button" data-action="edit-payment" data-id="${escapeHtml(p.id)}">✎</button>
                    <button class="icon-btn small" type="button" data-action="delete-payment" data-id="${escapeHtml(p.id)}">🗑</button>
                  </div>
                </div>
              `;
            }).join('')}
      </div>

      <div class="card">
        <h3 class="section-title" style="margin-bottom:8px;">Festivos de Colombia en ${escapeHtml(Cal.MONTHS_ES[month - 1])}</h3>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${holidaysHtml}
        </div>
      </div>
    `;
  }

  // --- VISTA 4: PLAN RECOMENDADO + BITÁCORA + DATOS ---
  function renderPlanView(summary, plan) {
    const container = $('#view-plan');
    const strategy = state.settings.recommendedStrategy;
    const extraPct = Number(state.settings.recommendedExtraPct);

    const milestonesHtml = plan.milestones.length === 0
      ? '<div class="small-text muted">No hay deudas activas para simular.</div>'
      : plan.milestones.map((m, idx) => `
          <div class="log-item">
            <div>
              <strong>${idx + 1}. ${escapeHtml(m.name)}</strong>
              <div class="small-text muted">${m.hasOverrides && m.estimatedRatePct === 0 ? 'Cuota variable mensual' : `Tasa est. ~${m.estimatedRatePct}%/mes`}</div>
            </div>
            <span class="badge badge-primary">Liquidada en ${m.paidOffMonth} mes(es)</span>
          </div>
        `).join('');

    const recentHistory = state.history.slice(0, 18);
    const historyHtml = recentHistory.length === 0
      ? '<div class="small-text muted">Sin movimientos registrados aún.</div>'
      : recentHistory.map((h) => `
          <div class="log-item">
            <div style="min-width:0;flex:1;">
              <strong style="font-size:0.84rem;">${escapeHtml(h.action)}</strong>
              <div class="small-text muted">${escapeHtml(h.detail)}</div>
              <div class="small-text muted">${escapeHtml(h.date)}</div>
            </div>
            ${h.amount != null ? `<strong>${Fin.formatCOP(h.amount)}</strong>` : ''}
          </div>
        `).join('');

    container.innerHTML = `
      <div class="card">
        <div class="section-header" style="margin-top:0;margin-bottom:8px;">
          <h3 class="section-title">Plan recomendado (salir rápido)</h3>
          <span class="badge badge-success">Ahorras ${plan.monthsSaved} meses</span>
        </div>
        <p class="small-text muted" style="margin:0 0 10px;">
          Además de cubrir tus cuotas mínimas, destinar un extra diario recorta plazos e intereses usando el efecto cascada cuando terminas cada deuda.
        </p>

        <div class="segmented" style="margin-bottom:8px;">
          <button class="seg-btn ${strategy === 'snowball' ? 'active' : ''}" type="button" data-action="set-strategy" data-val="snowball">
            Bola de nieve (menor saldo)
          </button>
          <button class="seg-btn ${strategy === 'avalanche' ? 'active' : ''}" type="button" data-action="set-strategy" data-val="avalanche">
            Avalancha (mayor tasa)
          </button>
        </div>

        <div class="segmented cols-4" style="margin-bottom:12px;">
          <button class="seg-btn ${extraPct === 15 ? 'active' : ''}" type="button" data-action="set-extra-pct" data-val="15">+15%</button>
          <button class="seg-btn ${extraPct === 25 ? 'active' : ''}" type="button" data-action="set-extra-pct" data-val="25">+25% Rec.</button>
          <button class="seg-btn ${extraPct === 40 ? 'active' : ''}" type="button" data-action="set-extra-pct" data-val="40">+40%</button>
          <button class="seg-btn ${extraPct === -1 ? 'active' : ''}" type="button" data-action="set-extra-custom">Fijo</button>
        </div>

        <div class="kpi-grid" style="margin-bottom:10px;">
          <div class="kpi-box" style="background:var(--surface-2);">
            <span class="kpi-label">Mínimo diario hoy</span>
            <span class="kpi-value">${Fin.formatCOP(summary.dynamicDailyQuota)}</span>
            <span class="small-text muted">${Fin.formatCOP(plan.monthlyMinimum)}/mes</span>
          </div>
          <div class="kpi-box" style="background:var(--primary-soft);border-color:var(--primary);">
            <span class="kpi-label" style="color:var(--primary);">Recomendado diario</span>
            <span class="kpi-value" style="color:var(--primary);">${Fin.formatCOP(plan.recommendedDailyQuota)}</span>
            <span class="small-text" style="color:var(--primary);">+${Fin.formatCOP(plan.extraDailyRemaining)}/día</span>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-box">
            <span class="kpi-label">Plazo total estimado</span>
            <span class="kpi-value">${plan.baselineMonths} → ${plan.recommendedMonths} meses</span>
          </div>
          <div class="kpi-box">
            <span class="kpi-label">Ahorro est. intereses</span>
            <span class="kpi-value" style="color:var(--success);">${Fin.formatCOP(plan.interestSaved)}</span>
          </div>
        </div>

        ${plan.priorityDebt ? `
          <div class="divider"></div>
          <div class="small-text">
            <strong>Siguiente deuda recomendada a atacar:</strong> ${escapeHtml(plan.priorityDebt.name)} (saldo ${Fin.formatCOP(plan.priorityDebt.remainingDebt)}).
          </div>
        ` : ''}
      </div>

      <div class="card">
        <h3 class="section-title" style="margin-bottom:4px;">Orden proyectado de liquidación</h3>
        ${milestonesHtml}
      </div>

      <div class="card">
        <div class="section-header" style="margin-top:0;margin-bottom:6px;">
          <h3 class="section-title">Instalar en tu dispositivo</h3>
          <span class="badge badge-accent">PWA</span>
        </div>
        <p class="small-text muted" style="margin:0 0 10px;">
          Instala Deudas CO en la pantalla de inicio de tu celular para abrirla como aplicación y usarla sin internet.
        </p>
        <button class="btn btn-primary btn-sm btn-full" type="button" data-action="install-pwa">
          ${deferredInstallPrompt ? '📲 Instalar aplicación ahora' : '📲 Cómo instalar en Android / iPhone'}
        </button>
      </div>

      <div class="card">
        <div class="section-header" style="margin-top:0;margin-bottom:6px;">
          <h3 class="section-title">Respaldo y almacenamiento</h3>
          <span class="badge badge-success">Local ✓</span>
        </div>
        <p class="small-text muted" style="margin:0 0 10px;">
          Tus datos se guardan automáticamente en tu dispositivo (IndexedDB + copia local). Descarga un respaldo si cambias de teléfono.
        </p>
        <div class="btn-row" style="margin-bottom:8px;">
          <button class="btn btn-primary btn-sm" type="button" data-action="export-json">Exportar JSON</button>
          <button class="btn btn-soft btn-sm" type="button" data-action="import-json">Importar JSON</button>
          <button class="btn btn-soft btn-sm" type="button" data-action="export-csv">Exportar CSV</button>
        </div>
        <input type="file" id="importFileInput" accept=".json,application/json" hidden>
        <button class="btn btn-danger btn-sm btn-full" type="button" data-action="reset-initial">
          Restablecer las 5 deudas iniciales
        </button>
      </div>

      <div class="card">
        <h3 class="section-title" style="margin-bottom:4px;">Bitácora de procesos (${state.history.length})</h3>
        ${historyHtml}
      </div>
    `;
  }

  // --- MODALES / FORMULARIOS ---
  function openPaymentModal({ dateStr, paymentId = null, presetDebtId = '' }) {
    const existing = paymentId ? state.payments.find((p) => p.id === paymentId) : null;
    const targetDate = existing ? existing.date : (dateStr || todayStr);
    const summary = Fin.calculateMonthSummary(state, Cal.getMonthKey(targetDate), todayStr);
    const plan = Fin.calculateRecommendedPlan(state, summary);

    const defaultAmount = existing
      ? existing.amount
      : (presetDebtId
          ? Fin.getDebtInstallmentForMonth(state.debts.find((d) => d.id === presetDebtId) || {}, summary.monthKey)
          : (summary.dynamicDailyQuota || summary.baseDailyQuota));

    const debtOptions = [
      `<option value="">Abono general del día (fondo del mes)</option>`,
      ...state.debts.map((d) => `<option value="${escapeHtml(d.id)}" ${(existing?.debtId || presetDebtId) === d.id ? 'selected' : ''}>${escapeHtml(d.name)} (Saldo: ${Fin.formatCOP(d.remainingDebt)})</option>`)
    ].join('');

    const html = `
      <form class="form-stack" id="paymentForm">
        <div class="field">
          <label for="payDate">Fecha del abono</label>
          <input id="payDate" type="date" value="${escapeHtml(targetDate)}" required>
        </div>

        <div class="field">
          <label for="payAmount">Valor abonado (COP)</label>
          <input id="payAmount" type="number" inputmode="numeric" min="1" step="1" value="${Math.round(defaultAmount || 0)}" required>
          <div class="btn-row" style="margin-top:6px;">
            <button type="button" class="btn btn-soft btn-sm" data-quick-amt="${summary.dynamicDailyQuota || summary.baseDailyQuota}">Mínimo (${Fin.formatCOP(summary.dynamicDailyQuota || summary.baseDailyQuota)})</button>
            <button type="button" class="btn btn-soft btn-sm" data-quick-amt="${plan.recommendedDailyQuota}">Recomendado (${Fin.formatCOP(plan.recommendedDailyQuota)})</button>
          </div>
        </div>

        <div class="field">
          <label for="payDebt">Aplicar a</label>
          <select id="payDebt">${debtOptions}</select>
        </div>

        <label class="checkbox-row">
          <input id="payCountPool" type="checkbox" ${existing && existing.countsTowardMonthlyPool === false ? '' : 'checked'}>
          <span>Contar en el progreso diario/mensual (recalcula la cuota del día)</span>
        </label>

        <label class="checkbox-row" id="markMonthRow" style="${(existing?.debtId || presetDebtId) ? '' : 'display:none;'}">
          <input id="payMarkMonth" type="checkbox" ${presetDebtId ? 'checked' : ''}>
          <span>Marcar la cuota de este mes de la deuda como pagada</span>
        </label>

        <div class="field">
          <label for="payNote">Nota opcional</label>
          <input id="payNote" type="text" maxlength="120" placeholder="Ej: Transferencia Nequi, abono extra..." value="${escapeHtml(existing?.note || '')}">
        </div>

        <button class="btn btn-primary btn-full" type="submit">${existing ? 'Guardar cambios' : 'Guardar abono'}</button>
      </form>
    `;

    openSheet(existing ? 'Editar abono' : 'Registrar abono', html, (body) => {
      $$('[data-quick-amt]', body).forEach((btn) => {
        btn.addEventListener('click', () => {
          $('#payAmount', body).value = btn.getAttribute('data-quick-amt');
        });
      });

      const debtSelect = $('#payDebt', body);
      const markMonthRow = $('#markMonthRow', body);
      debtSelect.addEventListener('change', () => {
        markMonthRow.style.display = debtSelect.value ? 'flex' : 'none';
      });

      $('#paymentForm', body).addEventListener('submit', async (e) => {
        e.preventDefault();
        const date = $('#payDate', body).value || todayStr;
        const amount = Math.round(Number($('#payAmount', body).value) || 0);
        const debtId = $('#payDebt', body).value || null;
        const countsTowardMonthlyPool = $('#payCountPool', body).checked;
        const markMonth = debtId && $('#payMarkMonth', body).checked;
        const note = $('#payNote', body).value.trim();

        if (amount <= 0) {
          showToast('Ingresa un valor mayor a 0');
          return;
        }

        if (existing) {
          // Revertir impacto previo si estaba ligado a una deuda
          if (existing.debtId) {
            const oldDebt = state.debts.find((d) => d.id === existing.debtId);
            if (oldDebt) oldDebt.remainingDebt += existing.amount;
          }
          existing.date = date;
          existing.amount = amount;
          existing.debtId = debtId;
          existing.countsTowardMonthlyPool = countsTowardMonthlyPool;
          existing.note = note;
          if (debtId) {
            const newDebt = state.debts.find((d) => d.id === debtId);
            if (newDebt) {
              newDebt.remainingDebt = Math.max(0, newDebt.remainingDebt - amount);
              if (markMonth) {
                const mk = Cal.getMonthKey(date);
                newDebt.paidMonths = newDebt.paidMonths || {};
                newDebt.paidMonthAmounts = newDebt.paidMonthAmounts || {};
                newDebt.paidMonths[mk] = true;
                newDebt.paidMonthAmounts[mk] = 0;
              }
            }
          }
          Fin.addHistoryEntry(state, date, 'Abono editado', note || `Actualizado a ${Fin.formatCOP(amount)}`, amount);
        } else {
          state.payments.push({
            id: Fin.uid('pay'),
            date,
            amount,
            debtId,
            countsTowardMonthlyPool,
            kind: debtId ? 'debt_payment' : 'daily_abono',
            note,
            createdAt: new Date().toISOString()
          });
          let detail = note || 'Abono diario al fondo del mes';
          if (debtId) {
            const targetDebt = state.debts.find((d) => d.id === debtId);
            if (targetDebt) {
              targetDebt.remainingDebt = Math.max(0, targetDebt.remainingDebt - amount);
              detail = `Abono a ${targetDebt.name}${note ? ': ' + note : ''}`;
              if (markMonth) {
                const mk = Cal.getMonthKey(date);
                targetDebt.paidMonths = targetDebt.paidMonths || {};
                targetDebt.paidMonthAmounts = targetDebt.paidMonthAmounts || {};
                targetDebt.paidMonths[mk] = true;
                targetDebt.paidMonthAmounts[mk] = 0;
              }
            }
          }
          Fin.addHistoryEntry(state, date, 'Abono registrado', detail, amount);
        }

        closeSheet();
        await persistAndRefresh('Abono guardado ✓');
      });
    });
  }

  function openDebtModal(debtId = null) {
    const existing = debtId ? state.debts.find((d) => d.id === debtId) : null;
    const overrides = existing ? Object.entries(existing.monthlyOverrides || {}).sort((a, b) => a[0].localeCompare(b[0])) : [];

    const renderOverrideItem = (monthKey, val) => `
      <div class="override-row">
        <input type="month" class="ov-month" value="${escapeHtml(monthKey)}" required>
        <input type="number" class="ov-amount" inputmode="numeric" min="0" step="1" value="${Math.round(val || 0)}" placeholder="Valor cuota" required>
        <button type="button" class="icon-btn small ov-remove" title="Quitar">✕</button>
      </div>
    `;

    const html = `
      <form class="form-stack" id="debtForm">
        <div class="field">
          <label for="debtName">Nombre de la deuda</label>
          <input id="debtName" type="text" maxlength="60" placeholder="Ej: Tarjeta Nu / Deuda Día 8" value="${escapeHtml(existing?.name || '')}" required>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="debtDay">Día de pago del mes</label>
            <input id="debtDay" type="number" min="1" max="31" value="${existing?.paymentDay || 15}" required>
          </div>
          <div class="field">
            <label for="debtMonths">Plazo (meses)</label>
            <input id="debtMonths" type="number" min="1" max="120" value="${existing?.months || 12}" required>
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="debtTotal">Deuda total inicial</label>
            <input id="debtTotal" type="number" inputmode="numeric" min="0" step="1" value="${Math.round(existing?.totalDebt ?? 0)}" required>
          </div>
          <div class="field">
            <label for="debtRemaining">Saldo actual restante</label>
            <input id="debtRemaining" type="number" inputmode="numeric" min="0" step="1" value="${Math.round(existing?.remainingDebt ?? 0)}" required>
          </div>
        </div>

        <div class="field">
          <label for="debtMin">Valor mínimo de la cuota (base)</label>
          <input id="debtMin" type="number" inputmode="numeric" min="0" step="1" value="${Math.round(existing?.minInstallment ?? 0)}" required>
        </div>

        <div class="field">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <label>Cuotas variables por mes (opcional)</label>
            <button type="button" class="btn btn-soft btn-sm" id="addOverrideBtn">+ Mes variable</button>
          </div>
          <div id="overridesList" class="form-stack" style="gap:7px;">
            ${overrides.map(([mk, val]) => renderOverrideItem(mk, val)).join('')}
          </div>
        </div>

        <label class="checkbox-row">
          <input id="debtActive" type="checkbox" ${!existing || existing.active ? 'checked' : ''}>
          <span>Deuda activa (incluir en cálculo diario)</span>
        </label>

        <div class="btn-row">
          ${existing ? `<button type="button" class="btn btn-danger" id="deleteDebtBtn">Eliminar</button>` : ''}
          <button type="submit" class="btn btn-primary" style="flex:2;">${existing ? 'Guardar cambios' : 'Crear deuda'}</button>
        </div>
      </form>
    `;

    openSheet(existing ? `Editar: ${existing.name}` : 'Nueva deuda', html, (body) => {
      const ovList = $('#overridesList', body);
      const bindRemove = (row) => {
        $('.ov-remove', row).addEventListener('click', () => row.remove());
      };
      $$('.override-row', ovList).forEach(bindRemove);

      $('#addOverrideBtn', body).addEventListener('click', () => {
        const wrapper = document.createElement('div');
        wrapper.innerHTML = renderOverrideItem(Cal.getMonthKey(todayStr), Number($('#debtMin', body).value) || 0);
        const row = wrapper.firstElementChild;
        bindRemove(row);
        ovList.appendChild(row);
      });

      const totalInput = $('#debtTotal', body);
      const remInput = $('#debtRemaining', body);
      if (!existing) {
        totalInput.addEventListener('input', () => {
          remInput.value = totalInput.value;
        });
      }

      const delBtn = $('#deleteDebtBtn', body);
      if (delBtn && existing) {
        delBtn.addEventListener('click', async () => {
          if (!confirm(`¿Eliminar "${existing.name}"?`)) return;
          state.debts = state.debts.filter((d) => d.id !== existing.id);
          Fin.addHistoryEntry(state, todayStr, 'Deuda eliminada', `Se eliminó ${existing.name}`, null);
          closeSheet();
          await persistAndRefresh('Deuda eliminada');
        });
      }

      $('#debtForm', body).addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = $('#debtName', body).value.trim();
        const paymentDay = Math.min(31, Math.max(1, Number($('#debtDay', body).value) || 1));
        const months = Math.max(1, Number($('#debtMonths', body).value) || 1);
        const totalDebt = Math.max(0, Math.round(Number($('#debtTotal', body).value) || 0));
        const remainingDebt = Math.max(0, Math.round(Number($('#debtRemaining', body).value) || 0));
        const minInstallment = Math.max(0, Math.round(Number($('#debtMin', body).value) || 0));
        const active = $('#debtActive', body).checked;

        const monthlyOverrides = {};
        $$('.override-row', ovList).forEach((row) => {
          const mk = $('.ov-month', row).value;
          const amt = Math.max(0, Math.round(Number($('.ov-amount', row).value) || 0));
          if (mk) monthlyOverrides[mk] = amt;
        });

        if (existing) {
          existing.name = name;
          existing.paymentDay = paymentDay;
          existing.months = months;
          existing.totalDebt = totalDebt;
          existing.remainingDebt = remainingDebt;
          existing.minInstallment = minInstallment;
          existing.monthlyOverrides = monthlyOverrides;
          existing.active = active;
          Fin.addHistoryEntry(state, todayStr, 'Deuda editada', `${name} · Saldo ${Fin.formatCOP(remainingDebt)}`, minInstallment);
        } else {
          state.debts.push({
            id: Fin.uid('debt'),
            name,
            paymentDay,
            totalDebt,
            remainingDebt,
            months,
            minInstallment,
            monthlyOverrides,
            paidMonths: {},
            active,
            notes: ''
          });
          Fin.addHistoryEntry(state, todayStr, 'Deuda creada', `${name} (Día ${paymentDay}, ${months} meses)`, totalDebt);
        }

        closeSheet();
        await persistAndRefresh('Deuda guardada ✓');
      });
    });
  }

  // --- Navegación y Eventos ---
  function switchTab(tab) {
    activeTab = tab;
    $$('.view').forEach((v) => v.classList.remove('active'));
    const targetView = $(`#view-${tab}`);
    if (targetView) targetView.classList.add('active');

    $$('.nav-item').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-tab') === tab);
    });
  }

  function setupGlobalEvents() {
    $$('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    });

    $('#themeToggleBtn').addEventListener('click', async () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      applyTheme(state.theme);
      await Store.saveState(state);
    });

    $('#sheetCloseBtn').addEventListener('click', closeSheet);
    $('#sheetBackdrop').addEventListener('click', (e) => {
      if (e.target === $('#sheetBackdrop')) closeSheet();
    });

    // Delegación de eventos en toda la vista principal
    $('#mainContent').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-action');

      if (action === 'go-tab') {
        switchTab(btn.getAttribute('data-tab'));
      } else if (action === 'open-payment-modal') {
        openPaymentModal({ dateStr: btn.getAttribute('data-date') || todayStr });
      } else if (action === 'edit-payment') {
        openPaymentModal({ paymentId: btn.getAttribute('data-id') });
      } else if (action === 'delete-payment') {
        const id = btn.getAttribute('data-id');
        const p = state.payments.find((x) => x.id === id);
        if (!p) return;
        if (!confirm(`¿Eliminar registro de ${Fin.formatCOP(p.amount)}?`)) return;
        if (p.debtId) {
          const d = state.debts.find((x) => x.id === p.debtId);
          if (d) d.remainingDebt += p.amount;
        }
        state.payments = state.payments.filter((x) => x.id !== id);
        Fin.addHistoryEntry(state, p.date, 'Abono eliminado', `Se eliminó registro del ${p.date}`, p.amount);
        await persistAndRefresh('Registro eliminado');
      } else if (action === 'toggle-paid-month') {
        const debt = state.debts.find((d) => d.id === btn.getAttribute('data-id'));
        const mk = btn.getAttribute('data-month');
        if (!debt) return;
        const result = Fin.toggleDebtPaidForMonth(state, debt, mk);
        Fin.addHistoryEntry(
          state,
          todayStr,
          result.marked ? 'Cuota marcada y descontada' : 'Cuota desmarcada',
          `${debt.name} (${Cal.formatMonthYear(mk)}) · Saldo actual: ${Fin.formatCOP(debt.remainingDebt)}`,
          result.amountDelta || result.installment
        );
        await persistAndRefresh(
          result.marked
            ? `Cuota cubierta · Saldo descontado (-${Fin.formatCOP(result.amountDelta)})`
            : 'Cuota desmarcada y saldo restaurado'
        );
      } else if (action === 'toggle-weekends-holidays') {
        state.settings.includeWeekendsAndHolidays = !state.settings.includeWeekendsAndHolidays;
        const enabled = state.settings.includeWeekendsAndHolidays;
        Fin.addHistoryEntry(
          state,
          todayStr,
          'Calendario actualizado',
          enabled ? 'Fines de semana y festivos habilitados en el cálculo diario' : 'Solo días hábiles de Colombia en el cálculo diario',
          null
        );
        await persistAndRefresh(enabled ? 'Fines de semana y festivos habilitados ✓' : 'Solo días hábiles activos ✓');
      } else if (action === 'install-pwa') {
        if (deferredInstallPrompt) {
          deferredInstallPrompt.prompt();
          const choice = await deferredInstallPrompt.userChoice.catch(() => null);
          deferredInstallPrompt = null;
          if (choice && choice.outcome === 'accepted') {
            showToast('Instalando Deudas CO ✓');
          }
          renderAll();
        } else {
          openSheet('Instalar en tu dispositivo', `
            <div class="form-stack">
              <p class="small-text" style="margin:0;">
                <strong>En Android (Chrome / Edge):</strong><br>
                Toca el menú <strong>⋮</strong> arriba a la derecha y selecciona <strong>"Instalar aplicación"</strong> o <strong>"Agregar a la pantalla principal"</strong>.
              </p>
              <p class="small-text" style="margin:0;">
                <strong>En iPhone / iPad (Safari):</strong><br>
                Toca el botón <strong>Compartir</strong> (cuadro con flecha hacia arriba) y luego <strong>"Agregar a inicio"</strong>.
              </p>
              <button class="btn btn-primary btn-full" type="button" id="closeInstallGuideBtn">Entendido</button>
            </div>
          `, (body) => {
            $('#closeInstallGuideBtn', body).addEventListener('click', closeSheet);
          });
        }
      } else if (action === 'new-debt') {
        openDebtModal(null);
      } else if (action === 'edit-debt') {
        openDebtModal(btn.getAttribute('data-id'));
      } else if (action === 'pay-debt') {
        openPaymentModal({ dateStr: todayStr, presetDebtId: btn.getAttribute('data-id') });
      } else if (action === 'cal-prev') {
        calMonthKey = Cal.shiftMonthKey(calMonthKey, -1);
        selectedCalDate = `${calMonthKey}-01`;
        renderCalendarioView();
      } else if (action === 'cal-next') {
        calMonthKey = Cal.shiftMonthKey(calMonthKey, 1);
        selectedCalDate = `${calMonthKey}-01`;
        renderCalendarioView();
      } else if (action === 'select-cal-date') {
        selectedCalDate = btn.getAttribute('data-date');
        renderCalendarioView();
      } else if (action === 'set-strategy') {
        state.settings.recommendedStrategy = btn.getAttribute('data-val');
        await persistAndRefresh();
      } else if (action === 'set-extra-pct') {
        state.settings.recommendedExtraPct = Number(btn.getAttribute('data-val'));
        await persistAndRefresh();
      } else if (action === 'set-extra-custom') {
        const val = prompt('¿Cuánto extra mensual (COP) deseas abonar adicional a las cuotas mínimas?', String(state.settings.customExtraMonthly || 150000));
        if (val === null) return;
        const num = Math.max(0, Math.round(Number(val) || 0));
        state.settings.recommendedExtraPct = -1;
        state.settings.customExtraMonthly = num;
        await persistAndRefresh('Meta personalizada actualizada');
      } else if (action === 'export-json') {
        Store.exportBackupJson(state, todayStr);
        showToast('Respaldo JSON descargado ✓');
      } else if (action === 'export-csv') {
        Store.exportLogsCsv(state, todayStr);
        showToast('Historial CSV descargado ✓');
      } else if (action === 'import-json') {
        const input = $('#importFileInput');
        if (input) input.click();
      } else if (action === 'reset-initial') {
        if (!confirm('¿Restablecer las 5 deudas iniciales y borrar el historial actual?')) return;
        state = Fin.createInitialState(todayStr);
        await persistAndRefresh('Datos iniciales restablecidos');
      }
    });

    // Importación JSON delegada
    $('#mainContent').addEventListener('change', async (e) => {
      if (e.target && e.target.id === 'importFileInput') {
        const file = e.target.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          const parsed = JSON.parse(text);
          state = Fin.normalizeState(parsed, todayStr);
          applyTheme(state.theme);
          Fin.addHistoryEntry(state, todayStr, 'Respaldo restaurado', `Importado desde ${file.name}`, null);
          await persistAndRefresh('Respaldo restaurado ✓');
        } catch (_) {
          showToast('Archivo JSON inválido');
        }
      }
    });
  }

  async function init() {
    const loaded = await Store.loadState();
    state = Fin.normalizeState(loaded, todayStr);
    if (!loaded) {
      await Store.saveState(state);
    }
    Store.requestPersistence();
    applyTheme(state.theme);
    setupGlobalEvents();
    renderAll();

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    global.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      renderAll();
    });
    global.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      showToast('Deudas CO instalada en tu dispositivo ✓');
      renderAll();
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
