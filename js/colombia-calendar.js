/**
 * Calendario laboral y de festivos de Colombia (Ley 51 de 1983 - Ley Emiliani).
 * Excluye sábados, domingos y los 18 festivos oficiales de Colombia para cualquier año.
 */
(function (global) {
  'use strict';

  const holidayCache = new Map();

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatDateKey(year, month, day) {
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }

  function parseDateKey(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return { year: y, month: m, day: d };
  }

  // Crea fecha usando mediodía UTC para evitar cualquier desfase de zona horaria
  function toUtcNoon(year, month, day) {
    return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  }

  function addDays(dateStr, deltaDays) {
    const { year, month, day } = parseDateKey(dateStr);
    const dt = toUtcNoon(year, month, day);
    dt.setUTCDate(dt.getUTCDate() + deltaDays);
    return formatDateKey(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }

  function getDayOfWeek(dateStr) {
    const { year, month, day } = parseDateKey(dateStr);
    // 0 = Domingo, 1 = Lunes, ..., 6 = Sábado
    return toUtcNoon(year, month, day).getUTCDay();
  }

  function getDaysInMonth(year, month) {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
  }

  function getColombiaTodayStr() {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Bogota',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).formatToParts(new Date());
      const map = {};
      for (const p of parts) map[p.type] = p.value;
      return `${map.year}-${map.month}-${map.day}`;
    } catch (_) {
      const now = new Date();
      return formatDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
    }
  }

  function getMonthKey(dateStr) {
    return dateStr.slice(0, 7);
  }

  function shiftMonthKey(monthKey, deltaMonths) {
    const [y, m] = monthKey.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 15, 12, 0, 0));
    return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}`;
  }

  // Algoritmo gregoriano (Meeus/Jones/Butcher) para Domingo de Pascua
  function getEasterSunday(year) {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return formatDateKey(year, month, day);
  }

  // Ley Emiliani: si no cae lunes, se traslada al lunes siguiente
  function moveToNextMonday(dateStr) {
    const dow = getDayOfWeek(dateStr);
    if (dow === 1) return dateStr;
    const offset = dow === 0 ? 1 : 8 - dow;
    return addDays(dateStr, offset);
  }

  function getColombianHolidays(year) {
    if (holidayCache.has(year)) return holidayCache.get(year);

    const map = new Map();
    const put = (dateStr, name) => {
      if (!map.has(dateStr)) map.set(dateStr, name);
    };

    // 1. Festivos fijos
    put(formatDateKey(year, 1, 1), 'Año Nuevo');
    put(formatDateKey(year, 5, 1), 'Día del Trabajo');
    put(formatDateKey(year, 7, 20), 'Día de la Independencia');
    put(formatDateKey(year, 8, 7), 'Batalla de Boyacá');
    put(formatDateKey(year, 12, 8), 'Inmaculada Concepción');
    put(formatDateKey(year, 12, 25), 'Navidad');

    // 2. Festivos Ley Emiliani (lunes siguiente)
    put(moveToNextMonday(formatDateKey(year, 1, 6)), 'Día de los Reyes Magos');
    put(moveToNextMonday(formatDateKey(year, 3, 19)), 'Día de San José');
    put(moveToNextMonday(formatDateKey(year, 6, 29)), 'San Pedro y San Pablo');
    put(moveToNextMonday(formatDateKey(year, 8, 15)), 'Asunción de la Virgen');
    put(moveToNextMonday(formatDateKey(year, 10, 12)), 'Día de la Raza');
    put(moveToNextMonday(formatDateKey(year, 11, 1)), 'Todos los Santos');
    put(moveToNextMonday(formatDateKey(year, 11, 11)), 'Independencia de Cartagena');

    // 3. Festivos vinculados a Semana Santa
    const easter = getEasterSunday(year);
    put(addDays(easter, -3), 'Jueves Santo');
    put(addDays(easter, -2), 'Viernes Santo');
    put(addDays(easter, 43), 'Ascensión del Señor');
    put(addDays(easter, 64), 'Corpus Christi');
    put(addDays(easter, 71), 'Sagrado Corazón de Jesús');

    holidayCache.set(year, map);
    return map;
  }

  function getHolidayName(dateStr) {
    const { year } = parseDateKey(dateStr);
    return getColombianHolidays(year).get(dateStr) || null;
  }

  function getDayStatus(dateStr) {
    const dow = getDayOfWeek(dateStr);
    const isWeekend = dow === 0 || dow === 6;
    const holidayName = getHolidayName(dateStr);
    const isBusinessDay = !isWeekend && !holidayName;

    let reason = 'Día hábil';
    if (holidayName && isWeekend) {
      reason = `${dow === 0 ? 'Domingo' : 'Sábado'} · Festivo: ${holidayName}`;
    } else if (holidayName) {
      reason = `Festivo: ${holidayName}`;
    } else if (dow === 6) {
      reason = 'Sábado (no hábil)';
    } else if (dow === 0) {
      reason = 'Domingo (no hábil)';
    }

    return {
      dateStr,
      dayOfWeek: dow,
      isWeekend,
      holidayName,
      isBusinessDay,
      reason
    };
  }

  function getMonthBusinessDays(year, month) {
    const totalDays = getDaysInMonth(year, month);
    const list = [];
    for (let d = 1; d <= totalDays; d++) {
      const key = formatDateKey(year, month, d);
      if (getDayStatus(key).isBusinessDay) list.push(key);
    }
    return list;
  }

  function getMonthCountedDays(year, month, includeWeekendsAndHolidays) {
    if (!includeWeekendsAndHolidays) return getMonthBusinessDays(year, month);
    const totalDays = getDaysInMonth(year, month);
    const list = [];
    for (let d = 1; d <= totalDays; d++) {
      list.push(formatDateKey(year, month, d));
    }
    return list;
  }

  function getMonthHolidaysList(year, month) {
    const holidays = getColombianHolidays(year);
    const prefix = `${year}-${pad2(month)}-`;
    const list = [];
    for (const [dateStr, name] of holidays.entries()) {
      if (dateStr.startsWith(prefix)) {
        list.push({ dateStr, name, day: parseDateKey(dateStr).day });
      }
    }
    list.sort((a, b) => a.day - b.day);
    return list;
  }

  function getRemainingBusinessDays(year, month, fromDateStr, completedDateSet) {
    const all = getMonthBusinessDays(year, month);
    return all.filter((d) => d >= fromDateStr && !(completedDateSet && completedDateSet.has(d)));
  }

  function getEffectiveDueDateForMonth(year, month, paymentDay) {
    const clampedDay = Math.min(Math.max(1, Number(paymentDay) || 1), getDaysInMonth(year, month));
    const nominal = formatDateKey(year, month, clampedDay);
    let cursor = nominal;
    for (let i = 0; i < 10; i++) {
      if (getDayStatus(cursor).isBusinessDay) {
        return { nominal, effective: cursor, shifted: cursor !== nominal };
      }
      cursor = addDays(cursor, 1);
    }
    return { nominal, effective: nominal, shifted: false };
  }

  const WEEKDAYS_ES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const MONTHS_ES = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
  ];

  function formatSpanishDate(dateStr) {
    const { year, month, day } = parseDateKey(dateStr);
    const dow = getDayOfWeek(dateStr);
    return `${WEEKDAYS_ES[dow]}, ${day} de ${MONTHS_ES[month - 1]} de ${year}`;
  }

  function formatShortDate(dateStr) {
    const { month, day } = parseDateKey(dateStr);
    return `${day} ${MONTHS_ES[month - 1].slice(0, 3)}`;
  }

  function formatMonthYear(monthKey) {
    const [y, m] = monthKey.split('-').map(Number);
    return `${MONTHS_ES[m - 1]} ${y}`;
  }

  global.ColombiaCalendar = {
    pad2,
    formatDateKey,
    parseDateKey,
    addDays,
    getDayOfWeek,
    getDaysInMonth,
    getColombiaTodayStr,
    getMonthKey,
    shiftMonthKey,
    getEasterSunday,
    getColombianHolidays,
    getHolidayName,
    getDayStatus,
    getMonthBusinessDays,
    getMonthCountedDays,
    getMonthHolidaysList,
    getRemainingBusinessDays,
    getEffectiveDueDateForMonth,
    formatSpanishDate,
    formatShortDate,
    formatMonthYear,
    MONTHS_ES
  };
})(window);
