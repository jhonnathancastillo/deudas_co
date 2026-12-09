/**
 * Lógica financiera: deudas, cuotas variables por mes, cálculo diario dinámico
 * sobre días hábiles colombianos y simulador de pago recomendado.
 */
(function (global) {
  'use strict';

  const Cal = global.ColombiaCalendar;

  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function formatCOP(value) {
    const num = Math.round(Number(value) || 0);
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0
    }).format(num);
  }

  function createInitialState(todayStr) {
    const baseMonth = Cal.getMonthKey(todayStr);
    const decKey = '2026-12';
    const janKey = '2027-01';
    const febKey = '2027-02';

    const debts = [
      {
        id: 'debt_dia_8',
        name: 'Deuda Día 8',
        paymentDay: 8,
        totalDebt: 970000,
        remainingDebt: 970000,
        months: 12,
        minInstallment: 98365,
        monthlyOverrides: {},
        paidMonths: {},
        paidMonthAmounts: {},
        active: true,
        notes: 'Cuota fija mensual'
      },
      {
        id: 'debt_dia_9',
        name: 'Deuda Día 9',
        paymentDay: 9,
        totalDebt: 942009,
        remainingDebt: 942009,
        months: 8,
        minInstallment: 132962,
        monthlyOverrides: {},
        paidMonths: {},
        paidMonthAmounts: {},
        active: true,
        notes: 'Cuota fija mensual'
      },
      {
        id: 'debt_dia_11',
        name: 'Deuda Día 11',
        paymentDay: 11,
        totalDebt: 1222139,
        remainingDebt: 1222139,
        months: 18,
        minInstallment: 87568,
        monthlyOverrides: {},
        paidMonths: {},
        paidMonthAmounts: {},
        active: true,
        notes: 'Plazo largo (18 meses)'
      },
      {
        id: 'debt_dia_18',
        name: 'Deuda Día 18',
        paymentDay: 18,
        totalDebt: 804815,
        remainingDebt: 804815,
        months: 6,
        minInstallment: 124835,
        monthlyOverrides: {
          [decKey]: 170436,
          [janKey]: 135035,
          [febKey]: 124835
        },
        paidMonths: {},
        paidMonthAmounts: {},
        active: true,
        notes: 'Cuota variable según el mes'
      },
      {
        id: 'debt_dia_27',
        name: 'Deuda Día 27',
        paymentDay: 27,
        totalDebt: 1847658,
        remainingDebt: 1847658,
        months: 16,
        minInstallment: 145782,
        monthlyOverrides: {},
        paidMonths: {},
        paidMonthAmounts: {},
        active: true,
        notes: 'Cuota fija mensual'
      }
    ];

    return {
      version: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      theme: 'light',
      settings: {
        recommendedStrategy: 'snowball',
        recommendedExtraPct: 25,
        customExtraMonthly: 0,
        includeWeekendsAndHolidays: false,
        lastViewedMonth: baseMonth
      },
      debts,
      payments: [],
      history: [
        {
          id: uid('hist'),
          timestamp: new Date().toISOString(),
          date: todayStr,
          action: 'Inicio',
          detail: 'Se cargaron las 5 deudas iniciales en el sistema',
          amount: null
        }
      ]
    };
  }

  function normalizeState(raw, todayStr) {
    if (!raw || !Array.isArray(raw.debts)) {
      return createInitialState(todayStr);
    }
    return {
      version: 1,
      createdAt: raw.createdAt || new Date().toISOString(),
      updatedAt: raw.updatedAt || new Date().toISOString(),
      theme: raw.theme === 'dark' ? 'dark' : 'light',
      settings: {
        recommendedStrategy: raw.settings?.recommendedStrategy === 'avalanche' ? 'avalanche' : 'snowball',
        recommendedExtraPct: Number(raw.settings?.recommendedExtraPct ?? 25),
        customExtraMonthly: Number(raw.settings?.customExtraMonthly ?? 0),
        includeWeekendsAndHolidays: Boolean(raw.settings?.includeWeekendsAndHolidays),
        lastViewedMonth: raw.settings?.lastViewedMonth || Cal.getMonthKey(todayStr)
      },
      debts: raw.debts.map((d) => ({
        id: d.id || uid('debt'),
        name: d.name || `Deuda Día ${d.paymentDay || 1}`,
        paymentDay: Math.min(31, Math.max(1, Number(d.paymentDay) || 1)),
        totalDebt: Math.max(0, Number(d.totalDebt) || 0),
        remainingDebt: Math.max(0, Number(d.remainingDebt != null ? d.remainingDebt : d.totalDebt) || 0),
        months: Math.max(1, Number(d.months) || 1),
        minInstallment: Math.max(0, Number(d.minInstallment) || 0),
        monthlyOverrides: d.monthlyOverrides && typeof d.monthlyOverrides === 'object' ? { ...d.monthlyOverrides } : {},
        paidMonths: d.paidMonths && typeof d.paidMonths === 'object' ? { ...d.paidMonths } : {},
        paidMonthAmounts: d.paidMonthAmounts && typeof d.paidMonthAmounts === 'object' ? { ...d.paidMonthAmounts } : {},
        active: d.active !== false,
        notes: d.notes || ''
      })),
      payments: Array.isArray(raw.payments) ? raw.payments : [],
      history: Array.isArray(raw.history) ? raw.history : []
    };
  }

  function getDebtInstallmentForMonth(debt, monthKey, allowPaidZero = false) {
    if (!debt.active) return 0;
    const isPaid = Boolean(debt.paidMonths && debt.paidMonths[monthKey]);
    if (debt.remainingDebt <= 0 && !(allowPaidZero && isPaid)) return 0;
    if (debt.monthlyOverrides && debt.monthlyOverrides[monthKey] != null) {
      return Math.max(0, Number(debt.monthlyOverrides[monthKey]) || 0);
    }
    return Math.max(0, Number(debt.minInstallment) || 0);
  }

  function hasVariableOverride(debt, monthKey) {
    return Boolean(debt.monthlyOverrides && debt.monthlyOverrides[monthKey] != null);
  }

  function toggleDebtPaidForMonth(state, debt, monthKey) {
    debt.paidMonths = debt.paidMonths || {};
    debt.paidMonthAmounts = debt.paidMonthAmounts || {};
    const wasPaid = Boolean(debt.paidMonths[monthKey]);

    if (wasPaid) {
      const restore = Number(debt.paidMonthAmounts[monthKey] || 0);
      debt.remainingDebt += restore;
      debt.paidMonths[monthKey] = false;
      delete debt.paidMonthAmounts[monthKey];
      return { marked: false, amountDelta: restore, installment: getDebtInstallmentForMonth(debt, monthKey, true) };
    }

    const inst = getDebtInstallmentForMonth(debt, monthKey, true);
    const directPaid = (state.payments || [])
      .filter((p) => p.date.startsWith(monthKey) && p.debtId === debt.id && p.countsTowardMonthlyPool !== false)
      .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
    const toSubtract = Math.max(0, Math.min(debt.remainingDebt, inst - directPaid));

    debt.remainingDebt = Math.max(0, debt.remainingDebt - toSubtract);
    debt.paidMonths[monthKey] = true;
    debt.paidMonthAmounts[monthKey] = toSubtract;
    return { marked: true, amountDelta: toSubtract, installment: inst };
  }

  function calculateMonthSummary(state, monthKey, todayStr) {
    const [year, month] = monthKey.split('-').map(Number);
    const currentMonthKey = Cal.getMonthKey(todayStr);
    const includeWeekendsAndHolidays = Boolean(state.settings?.includeWeekendsAndHolidays);

    const activeDebts = state.debts.filter(
      (d) => d.active && (d.remainingDebt > 0 || Boolean(d.paidMonths && d.paidMonths[monthKey]))
    );
    const monthDebts = activeDebts.map((d) => {
      const installment = getDebtInstallmentForMonth(d, monthKey, true);
      const due = Cal.getEffectiveDueDateForMonth(year, month, d.paymentDay);
      const isMarkedPaid = Boolean(d.paidMonths && d.paidMonths[monthKey]);
      return {
        debt: d,
        installment,
        nominalDueDate: due.nominal,
        effectiveDueDate: due.effective,
        dueShifted: due.shifted,
        isMarkedPaid
      };
    }).sort((a, b) => a.debt.paymentDay - b.debt.paymentDay);

    const monthTarget = monthDebts.reduce((acc, item) => acc + item.installment, 0);

    const monthPayments = state.payments.filter((p) => p.date.startsWith(monthKey));
    const poolPayments = monthPayments.filter((p) => p.countsTowardMonthlyPool !== false);

    // Abonos directos por deuda y abonos generales al fondo mensual
    const directPaidByDebt = new Map();
    let generalPoolPaid = 0;
    for (const p of poolPayments) {
      const amt = Number(p.amount) || 0;
      if (p.debtId) {
        directPaidByDebt.set(p.debtId, (directPaidByDebt.get(p.debtId) || 0) + amt);
      } else {
        generalPoolPaid += amt;
      }
    }

    let pendingByDebt = 0;
    for (const item of monthDebts) {
      if (item.isMarkedPaid) continue;
      const directPaid = directPaidByDebt.get(item.debt.id) || 0;
      pendingByDebt += Math.max(0, item.installment - directPaid);
    }

    const remainingMonthTarget = Math.max(0, pendingByDebt - generalPoolPaid);
    const coveredInMonth = Math.max(0, monthTarget - remainingMonthTarget);
    const paidInMonth = poolPayments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);

    const businessDays = Cal.getMonthCountedDays(year, month, includeWeekendsAndHolidays);
    const countedDaysSet = new Set(businessDays);
    const loggedBusinessDays = new Set(
      poolPayments
        .filter((p) => countedDaysSet.has(p.date))
        .map((p) => p.date)
    );

    const todayPayments = monthPayments.filter((p) => p.date === todayStr);
    const paidToday = todayPayments
      .filter((p) => p.countsTowardMonthlyPool !== false)
      .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);

    let remainingBusinessDays = [];
    if (monthKey === currentMonthKey) {
      remainingBusinessDays = businessDays.filter(
        (d) => d >= todayStr && !loggedBusinessDays.has(d)
      );
    } else if (monthKey > currentMonthKey) {
      remainingBusinessDays = businessDays.slice();
    } else {
      remainingBusinessDays = [];
    }

    const totalBusinessDaysCount = businessDays.length;
    const baseDailyQuota = totalBusinessDaysCount > 0
      ? Math.ceil(monthTarget / totalBusinessDaysCount)
      : monthTarget;

    const remainingDaysCount = remainingBusinessDays.length;
    const dynamicDailyQuota = remainingMonthTarget <= 0
      ? 0
      : Math.ceil(remainingMonthTarget / Math.max(1, remainingDaysCount));

    const completionPct = monthTarget > 0
      ? Math.min(100, Math.round((coveredInMonth / monthTarget) * 100))
      : 100;

    const nextUnpaidItem = monthDebts.find((item) => !item.isMarkedPaid && item.installment > 0) || null;

    return {
      monthKey,
      year,
      month,
      includeWeekendsAndHolidays,
      monthDebts,
      monthTarget,
      paidInMonth,
      coveredInMonth,
      remainingMonthTarget,
      completionPct,
      businessDays,
      totalBusinessDaysCount,
      loggedBusinessDays,
      remainingBusinessDays,
      remainingDaysCount,
      baseDailyQuota,
      dynamicDailyQuota,
      paidToday,
      todayLogged: paidToday > 0,
      nextUnpaidItem,
      holidays: Cal.getMonthHolidaysList(year, month)
    };
  }

  // Estima la tasa mensual implícita de una deuda usando bisección sobre P = C*(1-(1+r)^-n)/r
  function estimateMonthlyRate(principal, installment, months) {
    if (principal <= 0 || installment <= 0 || months <= 0) return 0;
    if (installment * months <= principal) return 0;

    let low = 0.00001;
    let high = 0.25;
    for (let i = 0; i < 40; i++) {
      const mid = (low + high) / 2;
      const pv = installment * (1 - Math.pow(1 + mid, -months)) / mid;
      if (pv > principal) {
        low = mid;
      } else {
        high = mid;
      }
    }
    return (low + high) / 2;
  }

  function simulateSchedule(debts, baseMonthKey, extraMonthlyBudget, strategy) {
    const items = debts
      .filter((d) => d.active && d.remainingDebt > 0)
      .map((d) => ({
        id: d.id,
        name: d.name,
        balance: d.remainingDebt,
        rate: estimateMonthlyRate(d.totalDebt || d.remainingDebt, d.minInstallment, d.months),
        minInstallment: d.minInstallment,
        monthlyOverrides: d.monthlyOverrides || {},
        paidOffMonth: null
      }));

    if (items.length === 0) {
      return { months: 0, totalPaid: 0, totalInterest: 0, milestones: [] };
    }

    const initialTotal = items.reduce((s, d) => s + d.balance, 0);
    let totalPaid = 0;
    let monthIndex = 0;
    const maxMonths = 120;

    // Presupuesto mensual total inicial de cuotas mínimas (para efecto bola de nieve cuando se liquida una deuda)
    const initialMonthlyMins = items.reduce(
      (s, d) => s + (d.monthlyOverrides[baseMonthKey] ?? d.minInstallment),
      0
    );
    const targetMonthlyBudget = initialMonthlyMins + Math.max(0, extraMonthlyBudget);

    while (items.some((d) => d.balance > 0.5) && monthIndex < maxMonths) {
      const mKey = Cal.shiftMonthKey(baseMonthKey, monthIndex);
      monthIndex++;

      // 1. Generar intereses del mes
      for (const d of items) {
        if (d.balance <= 0) continue;
        d.balance += d.balance * d.rate;
      }

      // 2. Pagar cuotas mínimas del mes
      let spentThisMonth = 0;
      for (const d of items) {
        if (d.balance <= 0) continue;
        const quota = d.monthlyOverrides[mKey] != null ? d.monthlyOverrides[mKey] : d.minInstallment;
        const pay = Math.min(d.balance, Math.max(0, quota));
        d.balance -= pay;
        spentThisMonth += pay;
        totalPaid += pay;
        if (d.balance <= 0.5) {
          d.balance = 0;
          if (!d.paidOffMonth) d.paidOffMonth = monthIndex;
        }
      }

      // 3. Aplicar excedente (extra + cuotas liberadas de deudas ya pagadas)
      let extraPool = Math.max(0, targetMonthlyBudget - spentThisMonth);
      if (extraPool > 0) {
        const remaining = items.filter((d) => d.balance > 0);
        if (strategy === 'avalanche') {
          remaining.sort((a, b) => b.rate - a.rate || a.balance - b.balance);
        } else {
          remaining.sort((a, b) => a.balance - b.balance || b.rate - a.rate);
        }
        for (const d of remaining) {
          if (extraPool <= 0) break;
          const pay = Math.min(d.balance, extraPool);
          d.balance -= pay;
          extraPool -= pay;
          totalPaid += pay;
          if (d.balance <= 0.5) {
            d.balance = 0;
            if (!d.paidOffMonth) d.paidOffMonth = monthIndex;
          }
        }
      }
    }

    const milestones = items
      .slice()
      .sort((a, b) => (a.paidOffMonth || 999) - (b.paidOffMonth || 999))
      .map((d) => ({
        id: d.id,
        name: d.name,
        paidOffMonth: d.paidOffMonth || monthIndex,
        hasOverrides: Object.keys(d.monthlyOverrides || {}).length > 0,
        estimatedRatePct: Math.round(d.rate * 1000) / 10
      }));

    return {
      months: monthIndex,
      totalPaid: Math.round(totalPaid),
      totalInterest: Math.max(0, Math.round(totalPaid - initialTotal)),
      milestones
    };
  }

  function calculateRecommendedPlan(state, monthSummary) {
    const activeDebts = state.debts.filter((d) => d.active && d.remainingDebt > 0);
    const totalRemainingDebt = activeDebts.reduce((s, d) => s + d.remainingDebt, 0);

    const strategy = state.settings.recommendedStrategy || 'snowball';
    const extraPct = Number(state.settings.recommendedExtraPct ?? 25);
    const customExtra = Number(state.settings.customExtraMonthly ?? 0);

    const monthlyMinimum = monthSummary.monthTarget;
    const extraMonthly = extraPct === -1
      ? Math.max(0, customExtra)
      : Math.round(monthlyMinimum * (extraPct / 100));

    const baseline = simulateSchedule(activeDebts, monthSummary.monthKey, 0, strategy);
    const accelerated = simulateSchedule(activeDebts, monthSummary.monthKey, extraMonthly, strategy);

    const businessDaysCount = Math.max(1, monthSummary.totalBusinessDaysCount);
    const remainingDaysCount = Math.max(1, monthSummary.remainingDaysCount || monthSummary.totalBusinessDaysCount);

    const extraDailyBase = Math.ceil(extraMonthly / businessDaysCount);
    const extraDailyRemaining = Math.ceil(extraMonthly / remainingDaysCount);

    const recommendedDailyQuota = monthSummary.dynamicDailyQuota > 0
      ? monthSummary.dynamicDailyQuota + extraDailyRemaining
      : Math.ceil((monthlyMinimum + extraMonthly) / businessDaysCount);

    const priorityDebt = activeDebts.slice().sort((a, b) => {
      if (strategy === 'avalanche') {
        const ra = estimateMonthlyRate(a.totalDebt || a.remainingDebt, a.minInstallment, a.months);
        const rb = estimateMonthlyRate(b.totalDebt || b.remainingDebt, b.minInstallment, b.months);
        return rb - ra || a.remainingDebt - b.remainingDebt;
      }
      return a.remainingDebt - b.remainingDebt;
    })[0] || null;

    return {
      strategy,
      extraPct,
      totalRemainingDebt,
      monthlyMinimum,
      extraMonthly,
      recommendedMonthlyTotal: monthlyMinimum + extraMonthly,
      extraDailyBase,
      extraDailyRemaining,
      recommendedDailyQuota,
      baselineMonths: baseline.months,
      recommendedMonths: accelerated.months,
      monthsSaved: Math.max(0, baseline.months - accelerated.months),
      baselineInterest: baseline.totalInterest,
      recommendedInterest: accelerated.totalInterest,
      interestSaved: Math.max(0, baseline.totalInterest - accelerated.totalInterest),
      milestones: accelerated.milestones,
      priorityDebt
    };
  }

  function addHistoryEntry(state, dateStr, action, detail, amount) {
    state.history.unshift({
      id: uid('hist'),
      timestamp: new Date().toISOString(),
      date: dateStr,
      action,
      detail,
      amount: amount != null ? Number(amount) : null
    });
    if (state.history.length > 400) {
      state.history.length = 400;
    }
  }

  global.DeudasFinance = {
    uid,
    formatCOP,
    createInitialState,
    normalizeState,
    getDebtInstallmentForMonth,
    hasVariableOverride,
    toggleDebtPaidForMonth,
    calculateMonthSummary,
    calculateRecommendedPlan,
    estimateMonthlyRate,
    addHistoryEntry
  };
})(window);
