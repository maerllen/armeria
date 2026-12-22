import { EquipeSubequipe, EquipeUnidade, User } from '../types';

export interface PlantaoCompetitorMember {
  userId: string;
  name: string;
  masp?: string;
  cargo?: string;
  isChefe?: boolean;
  isSegundoChefe?: boolean;
  isExterno?: boolean;
  originUnitName?: string;
}

export interface PlantaoCompetitor {
  id: string;
  tipo: 'EQUIPE' | 'SUBEQUIPE' | 'USUARIO';
  nome: string;
  abreviacao: string;
  colorIndex: number;
  chefeNome?: string;
  segundoChefeNome?: string;
  membros: PlantaoCompetitorMember[];
}

export interface PlantaoCalendarDay {
  dateStr: string; // YYYY-MM-DD
  dayOfMonth: number;
  dayOfWeek: number; // 0 (Dom) .. 6 (Sab)
  isCurrentMonth: boolean;
  isBeforeStart: boolean;
  dayOffset: number;
  diurno: PlantaoCompetitor | null;
  noturno: PlantaoCompetitor | null;
}

export interface PlantaoCompetitorMonthlyStats {
  competitorId: string;
  diurnos: number;
  noturnos: number;
  totalPlantoes: number;
  totalHoras: number;
  datasDiurno: number[];
  datasNoturno: number[];
}

export interface PlantaoMonthScheduleResult {
  year: number;
  month: number; // 1..12
  monthLabel: string;
  cycleLengthDays: number;
  longRestHours: number;
  hasVacantSlots: boolean;
  weeks: PlantaoCalendarDay[][];
  daysInMonth: PlantaoCalendarDay[];
  statsByCompetitorId: Map<string, PlantaoCompetitorMonthlyStats>;
}

export const PLANTAO_COLOR_PALETTE = [
  {
    name: 'amber',
    bgClass: 'bg-amber-500/20',
    borderClass: 'border-amber-500/50',
    textClass: 'text-amber-200',
    badgeClass: 'bg-amber-500 text-slate-950',
    printBg: '#fef3c7',
    printBorder: '#d97706',
    printText: '#92400e'
  },
  {
    name: 'cyan',
    bgClass: 'bg-cyan-500/20',
    borderClass: 'border-cyan-500/50',
    textClass: 'text-cyan-200',
    badgeClass: 'bg-cyan-500 text-slate-950',
    printBg: '#cffafe',
    printBorder: '#0891b2',
    printText: '#155e75'
  },
  {
    name: 'emerald',
    bgClass: 'bg-emerald-500/20',
    borderClass: 'border-emerald-500/50',
    textClass: 'text-emerald-200',
    badgeClass: 'bg-emerald-500 text-slate-950',
    printBg: '#d1fae5',
    printBorder: '#059669',
    printText: '#065f46'
  },
  {
    name: 'violet',
    bgClass: 'bg-violet-500/20',
    borderClass: 'border-violet-500/50',
    textClass: 'text-violet-200',
    badgeClass: 'bg-violet-500 text-white',
    printBg: '#ede9fe',
    printBorder: '#7c3aed',
    printText: '#5b21b6'
  },
  {
    name: 'rose',
    bgClass: 'bg-rose-500/20',
    borderClass: 'border-rose-500/50',
    textClass: 'text-rose-200',
    badgeClass: 'bg-rose-500 text-white',
    printBg: '#ffe4e6',
    printBorder: '#e11d48',
    printText: '#9f1239'
  },
  {
    name: 'sky',
    bgClass: 'bg-sky-500/20',
    borderClass: 'border-sky-500/50',
    textClass: 'text-sky-200',
    badgeClass: 'bg-sky-500 text-slate-950',
    printBg: '#e0f2fe',
    printBorder: '#0284c7',
    printText: '#075985'
  },
  {
    name: 'orange',
    bgClass: 'bg-orange-500/20',
    borderClass: 'border-orange-500/50',
    textClass: 'text-orange-200',
    badgeClass: 'bg-orange-500 text-slate-950',
    printBg: '#ffedd5',
    printBorder: '#ea580c',
    printText: '#9a3412'
  },
  {
    name: 'teal',
    bgClass: 'bg-teal-500/20',
    borderClass: 'border-teal-500/50',
    textClass: 'text-teal-200',
    badgeClass: 'bg-teal-500 text-slate-950',
    printBg: '#ccfbf1',
    printBorder: '#0d9488',
    printText: '#115e59'
  }
];

const PT_MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro'
];

const PT_NAME_CONNECTORS = new Set(['de', 'da', 'do', 'dos', 'das', 'e', 'del', 'di']);

const normalizeCompare = (val: string): string =>
  String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

const capitalizeWord = (word: string): string => {
  const clean = String(word || '').trim();
  if (!clean) return '';
  return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
};

/**
 * Sugere uma abreviação curta para uma equipe quando o usuário ainda não digitou uma.
 * Ex.: "Equipe A" -> "A", "Equipe Bravo" -> "B", "Plantão Alfa" -> "ALFA" / "A".
 */
export function suggestEquipeAbreviacao(nome: string): string {
  const clean = String(nome || '').trim();
  if (!clean) return '';
  const tokens = clean
    .split(/\s+/)
    .map((t) => t.replace(/[^A-Za-zÀ-ÿ0-9]/g, ''))
    .filter(Boolean);
  if (tokens.length === 0) return '';
  const firstNorm = normalizeCompare(tokens[0]);
  if (
    tokens.length >= 2 &&
    (firstNorm === 'equipe' || firstNorm === 'plantao' || firstNorm === 'turma' || firstNorm === 'grupo' || firstNorm === 'subequipe')
  ) {
    const second = tokens[1];
    if (second.length <= 4) return second.toUpperCase();
    return second.slice(0, 1).toUpperCase();
  }
  if (tokens[0].length <= 4) return tokens[0].toUpperCase();
  return tokens
    .slice(0, 3)
    .map((t) => t.charAt(0).toUpperCase())
    .join('');
}

/**
 * Formata nomes para escala individual (até 5 usuários):
 * - Exibe apenas o primeiro nome (ex.: "Carlos").
 * - Se houver nomes repetidos (ex.: "Bruno Rocha" e "Bruno Teixeira"): abrevia o segundo nome ("Bruno R.", "Bruno T.").
 * - Se ainda houver colisão na 1ª letra do segundo nome (ex.: "Bruno Teixeira" e "Bruno Tavares"):
 *   adiciona a segunda letra ("Bruno Te", "Bruno Ta"), escalando o número de letras até ficarem únicos.
 */
export function formatDisambiguatedFirstNames(
  users: Array<{ id: string; name: string }>
): Map<string, string> {
  const result = new Map<string, string>();

  type ParsedUser = {
    id: string;
    firstDisplay: string;
    firstKey: string;
    secondaryTokens: string[];
  };

  const parsed: ParsedUser[] = users.map((u) => {
    const rawTokens = String(u.name || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const firstRaw = rawTokens[0] || 'Policial';
    const rest = rawTokens.slice(1);
    const meaningfulRest = rest.filter((t) => !PT_NAME_CONNECTORS.has(normalizeCompare(t)));
    const secondaryTokens = meaningfulRest.length > 0 ? meaningfulRest : rest;
    return {
      id: u.id,
      firstDisplay: capitalizeWord(firstRaw),
      firstKey: normalizeCompare(firstRaw),
      secondaryTokens
    };
  });

  // Group by first name (accent & case-insensitive)
  const groups = new Map<string, ParsedUser[]>();
  for (const p of parsed) {
    const list = groups.get(p.firstKey) || [];
    list.push(p);
    groups.set(p.firstKey, list);
  }

  for (const group of groups.values()) {
    if (group.length === 1) {
      result.set(group[0].id, group[0].firstDisplay);
      continue;
    }

    // Multiple users share the same first name:
    // Start with prefixLen = 1 on the first meaningful surname token.
    // Whenever a subgroup still collides, escalate prefixLen = 2, 3, ... for the colliding members!
    const prefixLengths = new Map<string, number>();
    for (const p of group) prefixLengths.set(p.id, 1);

    const buildLabel = (p: ParsedUser, len: number): string => {
      const surname = p.secondaryTokens[0] || '';
      if (!surname) return p.firstDisplay;
      const safeLen = Math.min(len, surname.length);
      const slice = surname.slice(0, safeLen);
      const formattedSlice =
        safeLen === 1
          ? `${slice.toUpperCase()}.`
          : slice.charAt(0).toUpperCase() + slice.slice(1).toLowerCase();
      return `${p.firstDisplay} ${formattedSlice}`;
    };

    const maxSurnameLen = Math.max(
      1,
      ...group.map((p) => (p.secondaryTokens[0] || '').length)
    );

    for (let iteration = 0; iteration <= maxSurnameLen + 2; iteration++) {
      const byLabelKey = new Map<string, ParsedUser[]>();
      for (const p of group) {
        const lbl = buildLabel(p, prefixLengths.get(p.id) || 1);
        const key = normalizeCompare(lbl);
        const bucket = byLabelKey.get(key) || [];
        bucket.push(p);
        byLabelKey.set(key, bucket);
      }

      let anyEscalated = false;
      for (const bucket of byLabelKey.values()) {
        if (bucket.length <= 1) continue;
        for (const p of bucket) {
          const curLen = prefixLengths.get(p.id) || 1;
          const maxLen = (p.secondaryTokens[0] || '').length;
          if (curLen < maxLen) {
            prefixLengths.set(p.id, curLen + 1);
            anyEscalated = true;
          }
        }
      }
      if (!anyEscalated) break;
    }

    // Final fallback if two people have identical first + second name: append initial of 3rd surname or index
    const finalBuckets = new Map<string, ParsedUser[]>();
    for (const p of group) {
      const lbl = buildLabel(p, prefixLengths.get(p.id) || 1);
      const key = normalizeCompare(lbl);
      const bucket = finalBuckets.get(key) || [];
      bucket.push(p);
      finalBuckets.set(key, bucket);
    }

    for (const bucket of finalBuckets.values()) {
      if (bucket.length === 1) {
        const p = bucket[0];
        result.set(p.id, buildLabel(p, prefixLengths.get(p.id) || 1));
      } else {
        bucket.forEach((p, idx) => {
          const base = buildLabel(p, prefixLengths.get(p.id) || 1);
          const third = p.secondaryTokens[1];
          if (third) {
            result.set(p.id, `${base} ${third.charAt(0).toUpperCase()}.`);
          } else {
            result.set(p.id, `${base} (${idx + 1})`);
          }
        });
      }
    }
  }

  return result;
}

/**
 * Converte uma data YYYY-MM-DD em timestamp UTC (meia-noite) para aritmética exata de dias sem efeito de fuso/horário de verão.
 */
function parseDateUtcMs(dateStr: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return Date.UTC(y, mo - 1, d);
}

export function diffDaysDateStr(dateStrA: string, dateStrB: string): number {
  const msA = parseDateUtcMs(dateStrA);
  const msB = parseDateUtcMs(dateStrB);
  if (msA === null || msB === null) return 0;
  return Math.round((msA - msB) / 86400000);
}

export function formatDateStr(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatDateBr(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!m) return dateStr || '';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

const posMod = (n: number, m: number): number => ((n % m) + m) % m;

/**
 * Constrói a lista de competidores para uma escala:
 * - Modo ESCALA_EQUIPES: cada equipe marcada com concorreEscala && escalaTipo !== 'ESCALA_INDIVIDUAL'
 * - Modo ESCALA_INDIVIDUAL:
 *   - Se a equipe possuir subequipes válidas (obrigatório quando > 5 integrantes, opcional se <= 5): cada subequipe compete
 *   - Caso contrário (<= 5 integrantes): cada usuário compete individualmente com primeiro nome desambiguado
 */
export function buildPlantaoCompetitors(params: {
  tipoEscala: 'ESCALA_EQUIPES' | 'ESCALA_INDIVIDUAL';
  equipes: EquipeUnidade[];
  equipeUnicaId?: string | null;
  allUsersById: Map<string, User>;
  ordemCompetidores?: string[];
}): PlantaoCompetitor[] {
  const { tipoEscala, equipes, equipeUnicaId, allUsersById, ordemCompetidores } = params;
  let raw: PlantaoCompetitor[] = [];

  if (tipoEscala === 'ESCALA_EQUIPES') {
    const eligible = equipes.filter(
      (eq) => Boolean(eq.concorreEscala) && (eq.escalaTipo || 'ESCALA_EQUIPES') === 'ESCALA_EQUIPES'
    );
    raw = eligible.map((eq, idx) => {
      const abrev = (eq.abreviacao || '').trim() || suggestEquipeAbreviacao(eq.nome) || eq.nome.slice(0, 3).toUpperCase();
      const membros: PlantaoCompetitorMember[] = (eq.membros || []).map((m) => {
        const u = allUsersById.get(m.userId);
        return {
          userId: m.userId,
          name: m.userName || u?.name || 'Policial',
          masp: m.userMasp || u?.masp || '',
          cargo: m.userCargo || u?.cargo || '',
          isChefe: Boolean(eq.chefeEquipeId && eq.chefeEquipeId === m.userId),
          isSegundoChefe: Boolean(eq.segundoChefeEquipeId && eq.segundoChefeEquipeId === m.userId),
          isExterno: Boolean(m.isExterno),
          originUnitName: m.userOriginUnitName
        };
      });
      return {
        id: eq.id,
        tipo: 'EQUIPE',
        nome: eq.nome,
        abreviacao: abrev,
        colorIndex: idx % PLANTAO_COLOR_PALETTE.length,
        chefeNome: eq.chefeEquipeNome || undefined,
        segundoChefeNome: eq.segundoChefeEquipeNome || undefined,
        membros
      };
    });
  } else {
    const targetEq = equipes.find((eq) => eq.id === equipeUnicaId);
    if (!targetEq) return [];

    const membersMap = new Map<string, PlantaoCompetitorMember>();
    for (const m of targetEq.membros || []) {
      const u = allUsersById.get(m.userId);
      membersMap.set(m.userId, {
        userId: m.userId,
        name: m.userName || u?.name || 'Policial',
        masp: m.userMasp || u?.masp || '',
        cargo: m.userCargo || u?.cargo || '',
        isChefe: Boolean(targetEq.chefeEquipeId && targetEq.chefeEquipeId === m.userId),
        isSegundoChefe: Boolean(targetEq.segundoChefeEquipeId && targetEq.segundoChefeEquipeId === m.userId),
        isExterno: Boolean(m.isExterno),
        originUnitName: m.userOriginUnitName
      });
    }

    const validSubequipes: EquipeSubequipe[] = (targetEq.subequipes || []).filter(
      (sub) => sub && sub.id && (sub.membroUserIds || []).length > 0
    );

    if (validSubequipes.length > 0 || membersMap.size > 5) {
      raw = validSubequipes.map((sub, idx) => {
        const subMembers = (sub.membroUserIds || [])
          .map((uid) => membersMap.get(uid))
          .filter((m): m is PlantaoCompetitorMember => Boolean(m));
        const abrev =
          (sub.abreviacao || '').trim() ||
          suggestEquipeAbreviacao(sub.nome) ||
          `S${idx + 1}`;
        return {
          id: sub.id,
          tipo: 'SUBEQUIPE',
          nome: sub.nome || `Subequipe ${idx + 1}`,
          abreviacao: abrev,
          colorIndex: idx % PLANTAO_COLOR_PALETTE.length,
          membros: subMembers
        };
      });
    } else {
      const memberList = Array.from(membersMap.values()).sort((a, b) =>
        a.name.localeCompare(b.name, 'pt-BR')
      );
      const shortNames = formatDisambiguatedFirstNames(
        memberList.map((m) => ({ id: m.userId, name: m.name }))
      );
      raw = memberList.map((m, idx) => ({
        id: m.userId,
        tipo: 'USUARIO',
        nome: m.name,
        abreviacao: shortNames.get(m.userId) || m.name.split(/\s+/)[0] || m.name,
        colorIndex: idx % PLANTAO_COLOR_PALETTE.length,
        membros: [m]
      }));
    }
  }

  // Apply custom rotation order if provided
  if (ordemCompetidores && ordemCompetidores.length > 0) {
    const orderIndex = new Map<string, number>();
    ordemCompetidores.forEach((id, i) => orderIndex.set(id, i));
    raw.sort((a, b) => {
      const ia = orderIndex.has(a.id) ? orderIndex.get(a.id)! : 9999;
      const ib = orderIndex.has(b.id) ? orderIndex.get(b.id)! : 9999;
      if (ia !== ib) return ia - ib;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
  }

  return raw.map((c, idx) => ({
    ...c,
    colorIndex: idx % PLANTAO_COLOR_PALETTE.length
  }));
}

/**
 * Gera o calendário mensal de plantões na regra:
 * 12h de trabalho -> 24h de descanso -> 12h de trabalho -> 72h de descanso (ciclo padrão de 5 dias = 120h).
 *
 * Exemplo validado:
 * - Equipes [A, B, C, D, E], início em 01/12/2026 com Equipe B (07h–19h):
 *   - 01/12/2026 Diurno (07h–19h): B | Noturno (19h–07h): A
 *   - 02/12/2026 Diurno (07h–19h): C | Noturno (19h–07h): B (até 07h de 03/12)
 *   - 03/12/2026 Diurno (07h–19h): D | Noturno (19h–07h): C
 *   - 04/12/2026 Diurno (07h–19h): E | Noturno (19h–07h): D
 *   - 05/12/2026 Diurno (07h–19h): A | Noturno (19h–07h): E
 *   - 06/12/2026 Diurno (07h–19h): B | Noturno (19h–07h): A
 */
export function generatePlantaoCalendarMonth(params: {
  year: number;
  month: number; // 1..12
  startDate: string; // YYYY-MM-DD
  startCompetitorId: string;
  competitors: PlantaoCompetitor[];
}): PlantaoMonthScheduleResult {
  const { year, month, startDate, startCompetitorId, competitors } = params;
  const count = competitors.length;
  // Standard 12x24 / 12x72 cycle is 5 days. If >5 competitors exist, cycle expands to N days (rest = (N-2)*24h).
  const cycleLengthDays = count > 5 ? count : 5;
  const longRestHours = (cycleLengthDays - 2) * 24;

  // Rotate competitors so startCompetitorId is at index 0
  let rotated: PlantaoCompetitor[] = [...competitors];
  if (count > 0) {
    const startIdx = competitors.findIndex((c) => c.id === startCompetitorId);
    if (startIdx > 0) {
      rotated = [...competitors.slice(startIdx), ...competitors.slice(0, startIdx)];
    }
  }

  const statsByCompetitorId = new Map<string, PlantaoCompetitorMonthlyStats>();
  for (const c of competitors) {
    statsByCompetitorId.set(c.id, {
      competitorId: c.id,
      diurnos: 0,
      noturnos: 0,
      totalPlantoes: 0,
      totalHoras: 0,
      datasDiurno: [],
      datasNoturno: []
    });
  }

  const daysTotal = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0=Dom .. 6=Sab
  const daysInMonth: PlantaoCalendarDay[] = [];
  let hasVacantSlots = false;

  const computeDay = (y: number, m: number, d: number, isCurrentMonth: boolean): PlantaoCalendarDay => {
    const dateStr = formatDateStr(y, m, d);
    const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const dayOffset = diffDaysDateStr(dateStr, startDate);
    const isBeforeStart = dayOffset < 0;

    let diurno: PlantaoCompetitor | null = null;
    let noturno: PlantaoCompetitor | null = null;

    if (!isBeforeStart && count > 0) {
      const diurnoIdx = posMod(dayOffset, cycleLengthDays);
      const noturnoIdx = posMod(dayOffset - 1, cycleLengthDays);
      diurno = diurnoIdx < rotated.length ? rotated[diurnoIdx] : null;
      noturno = noturnoIdx < rotated.length ? rotated[noturnoIdx] : null;

      if (isCurrentMonth) {
        if (!diurno || !noturno) hasVacantSlots = true;
        if (diurno) {
          const st = statsByCompetitorId.get(diurno.id);
          if (st) {
            st.diurnos += 1;
            st.totalPlantoes += 1;
            st.totalHoras += 12;
            st.datasDiurno.push(d);
          }
        }
        if (noturno) {
          const st = statsByCompetitorId.get(noturno.id);
          if (st) {
            st.noturnos += 1;
            st.totalPlantoes += 1;
            st.totalHoras += 12;
            st.datasNoturno.push(d);
          }
        }
      }
    }

    return {
      dateStr,
      dayOfMonth: d,
      dayOfWeek,
      isCurrentMonth,
      isBeforeStart,
      dayOffset,
      diurno,
      noturno
    };
  };

  // Build calendar cells including leading/trailing padding days for complete Sunday..Saturday weeks
  const allCells: PlantaoCalendarDay[] = [];

  if (firstDow > 0) {
    const prevMonthDate = new Date(Date.UTC(year, month - 1, 0));
    const prevYear = prevMonthDate.getUTCFullYear();
    const prevMonth = prevMonthDate.getUTCMonth() + 1;
    const prevDaysCount = prevMonthDate.getUTCDate();
    for (let i = firstDow - 1; i >= 0; i--) {
      allCells.push(computeDay(prevYear, prevMonth, prevDaysCount - i, false));
    }
  }

  for (let d = 1; d <= daysTotal; d++) {
    const dayObj = computeDay(year, month, d, true);
    daysInMonth.push(dayObj);
    allCells.push(dayObj);
  }

  const remainder = allCells.length % 7;
  if (remainder > 0) {
    const nextMonthDate = new Date(Date.UTC(year, month, 1));
    const nextYear = nextMonthDate.getUTCFullYear();
    const nextMonth = nextMonthDate.getUTCMonth() + 1;
    for (let d = 1; d <= 7 - remainder; d++) {
      allCells.push(computeDay(nextYear, nextMonth, d, false));
    }
  }

  const weeks: PlantaoCalendarDay[][] = [];
  for (let i = 0; i < allCells.length; i += 7) {
    weeks.push(allCells.slice(i, i + 7));
  }

  return {
    year,
    month,
    monthLabel: `${PT_MONTH_NAMES[month - 1] || ''} / ${year}`,
    cycleLengthDays,
    longRestHours,
    hasVacantSlots,
    weeks,
    daysInMonth,
    statsByCompetitorId
  };
}

const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * Imprime a escala mensal (calendário + tabela detalhada de equipes e integrantes abaixo)
 * utilizando iframe oculto (compatível com iFrame, sem window.open).
 */
export function printPlantaoEscala(params: {
  titulo: string;
  unidadeNome: string;
  departamentoNome?: string;
  tipoEscalaLabel: string;
  dataInicio: string;
  horaDiurno: string;
  horaNoturno: string;
  competidorInicioLabel: string;
  schedule: PlantaoMonthScheduleResult;
  competitors: PlantaoCompetitor[];
  geradoPorNome?: string;
}): void {
  const {
    titulo,
    unidadeNome,
    departamentoNome,
    tipoEscalaLabel,
    dataInicio,
    horaDiurno,
    horaNoturno,
    competidorInicioLabel,
    schedule,
    competitors,
    geradoPorNome
  } = params;

  const weekdayHeaders = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

  const calendarRowsHtml = schedule.weeks
    .map((week) => {
      const cells = week
        .map((day) => {
          if (!day.isCurrentMonth) {
            return `<td class="cell-muted"><div class="day-num muted">${day.dayOfMonth}</div></td>`;
          }
          if (day.isBeforeStart) {
            return `
              <td class="cell-before">
                <div class="day-num">${day.dayOfMonth}</div>
                <div class="before-lbl">Antes do início</div>
              </td>
            `;
          }
          const dColor = day.diurno ? PLANTAO_COLOR_PALETTE[day.diurno.colorIndex % PLANTAO_COLOR_PALETTE.length] : null;
          const nColor = day.noturno ? PLANTAO_COLOR_PALETTE[day.noturno.colorIndex % PLANTAO_COLOR_PALETTE.length] : null;

          const diurnoHtml = day.diurno && dColor
            ? `<div class="shift-row" style="background:${dColor.printBg};border-color:${dColor.printBorder};color:${dColor.printText};">
                 <span class="shift-tag">D (${escapeHtml(horaDiurno)})</span>
                 <strong class="shift-abrev">${escapeHtml(day.diurno.abreviacao)}</strong>
               </div>`
            : `<div class="shift-row shift-vago"><span class="shift-tag">D</span><span>Vago</span></div>`;

          const noturnoHtml = day.noturno && nColor
            ? `<div class="shift-row" style="background:${nColor.printBg};border-color:${nColor.printBorder};color:${nColor.printText};">
                 <span class="shift-tag">N (${escapeHtml(horaNoturno)})</span>
                 <strong class="shift-abrev">${escapeHtml(day.noturno.abreviacao)}</strong>
               </div>`
            : `<div class="shift-row shift-vago"><span class="shift-tag">N</span><span>Vago</span></div>`;

          return `
            <td class="cell-day ${day.dayOfWeek === 0 || day.dayOfWeek === 6 ? 'cell-weekend' : ''}">
              <div class="day-num">${day.dayOfMonth}</div>
              ${diurnoHtml}
              ${noturnoHtml}
            </td>
          `;
        })
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');

  const teamsRowsHtml = competitors
    .map((c) => {
      const pal = PLANTAO_COLOR_PALETTE[c.colorIndex % PLANTAO_COLOR_PALETTE.length];
      const st = schedule.statsByCompetitorId.get(c.id);
      const membrosHtml =
        c.membros.length > 0
          ? c.membros
              .map((m) => {
                const roleSuffix = m.isChefe
                  ? ' <strong>[Chefe]</strong>'
                  : m.isSegundoChefe
                  ? ' <strong>[2º Chefe]</strong>'
                  : '';
                const maspPart = m.masp ? ` — MASP ${escapeHtml(m.masp)}` : '';
                const cargoPart = m.cargo ? ` (${escapeHtml(m.cargo)})` : '';
                return `<div class="member-line">• ${escapeHtml(m.name)}${roleSuffix}${cargoPart}${maspPart}</div>`;
              })
              .join('')
          : '<span class="muted">Sem integrantes cadastrados</span>';

      return `
        <tr>
          <td style="text-align:center;">
            <span class="abrev-pill" style="background:${pal.printBg};border:1px solid ${pal.printBorder};color:${pal.printText};">
              ${escapeHtml(c.abreviacao)}
            </span>
          </td>
          <td>
            <strong>${escapeHtml(c.nome)}</strong>
            ${c.chefeNome ? `<div class="sub-meta">Chefe: ${escapeHtml(c.chefeNome)}</div>` : ''}
            ${c.segundoChefeNome ? `<div class="sub-meta">2º Chefe: ${escapeHtml(c.segundoChefeNome)}</div>` : ''}
          </td>
          <td>${membrosHtml}</td>
          <td style="text-align:center;font-family:monospace;">
            <div><strong>${st?.totalPlantoes || 0}</strong> plantões (${st?.totalHoras || 0}h)</div>
            <div class="sub-meta">${st?.diurnos || 0}D / ${st?.noturnos || 0}N</div>
          </td>
        </tr>
      `;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(titulo)} — ${escapeHtml(schedule.monthLabel)}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Arial, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 0;
      font-size: 11px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .header {
      border-bottom: 2px solid #0f172a;
      padding-bottom: 8px;
      margin-bottom: 10px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
    }
    .title { font-size: 16px; font-weight: 800; margin: 0; text-transform: uppercase; }
    .subtitle { font-size: 11px; color: #334155; margin-top: 2px; }
    .meta-box { text-align: right; font-size: 10px; color: #334155; line-height: 1.45; }
    .regime-bar {
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 6px 10px;
      margin-bottom: 10px;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 10px;
    }
    table.cal {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      margin-bottom: 14px;
    }
    table.cal th {
      background: #0f172a;
      color: #ffffff;
      font-size: 10px;
      text-transform: uppercase;
      padding: 5px 4px;
      border: 1px solid #0f172a;
    }
    table.cal td {
      border: 1px solid #cbd5e1;
      vertical-align: top;
      padding: 4px;
      height: 62px;
    }
    .cell-muted { background: #f8fafc; }
    .cell-weekend { background: #f8fafc; }
    .cell-before { background: #f8fafc; color: #94a3b8; }
    .day-num { font-size: 11px; font-weight: 800; margin-bottom: 3px; color: #0f172a; }
    .day-num.muted { color: #cbd5e1; }
    .before-lbl { font-size: 9px; font-style: italic; color: #94a3b8; }
    .shift-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      padding: 2px 5px;
      margin-bottom: 3px;
      font-size: 10px;
    }
    .shift-tag { font-size: 8.5px; opacity: 0.85; font-family: monospace; }
    .shift-abrev { font-size: 10.5px; font-weight: 800; }
    .shift-vago { background: #f1f5f9; color: #64748b; border-style: dashed; }
    .section-title {
      font-size: 12px;
      font-weight: 800;
      text-transform: uppercase;
      margin: 12px 0 6px 0;
      padding-bottom: 3px;
      border-bottom: 1.5px solid #334155;
      page-break-after: avoid;
    }
    table.teams {
      width: 100%;
      border-collapse: collapse;
      font-size: 10px;
    }
    table.teams th {
      background: #1e293b;
      color: #ffffff;
      text-align: left;
      padding: 5px 7px;
      border: 1px solid #1e293b;
      font-size: 9.5px;
      text-transform: uppercase;
    }
    table.teams td {
      border: 1px solid #cbd5e1;
      padding: 5px 7px;
      vertical-align: top;
    }
    table.teams tr { page-break-inside: avoid; }
    .abrev-pill {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 4px;
      font-weight: 800;
      font-size: 11px;
    }
    .member-line { line-height: 1.4; }
    .sub-meta { font-size: 9px; color: #475569; margin-top: 2px; }
    .muted { color: #64748b; font-style: italic; }
    .footer {
      margin-top: 12px;
      font-size: 9px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
      border-top: 1px solid #cbd5e1;
      padding-top: 6px;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="title">${escapeHtml(titulo)} — ${escapeHtml(schedule.monthLabel)}</h1>
      <div class="subtitle">
        <strong>Unidade:</strong> ${escapeHtml(unidadeNome)}
        ${departamentoNome ? ` &nbsp;|&nbsp; <strong>Departamento:</strong> ${escapeHtml(departamentoNome)}` : ''}
      </div>
    </div>
    <div class="meta-box">
      <div><strong>Modalidade:</strong> ${escapeHtml(tipoEscalaLabel)}</div>
      <div><strong>Início da Escala:</strong> ${escapeHtml(formatDateBr(dataInicio))} (${escapeHtml(competidorInicioLabel)})</div>
    </div>
  </div>

  <div class="regime-bar">
    <span><strong>Regime:</strong> 12h trabalho • 24h descanso • 12h trabalho • ${schedule.longRestHours}h descanso</span>
    <span><strong>Diurno (D):</strong> ${escapeHtml(horaDiurno)} às ${escapeHtml(horaNoturno)} &nbsp;|&nbsp; <strong>Noturno (N):</strong> ${escapeHtml(horaNoturno)} às ${escapeHtml(horaDiurno)}</span>
  </div>

  <table class="cal">
    <thead>
      <tr>
        ${weekdayHeaders.map((w) => `<th>${w}</th>`).join('')}
      </tr>
    </thead>
    <tbody>
      ${calendarRowsHtml}
    </tbody>
  </table>

  <div class="section-title">Relação de Equipes / Plantonistas e Integrantes</div>
  <table class="teams">
    <thead>
      <tr>
        <th style="width: 11%; text-align:center;">Sigla / Nome</th>
        <th style="width: 24%;">Equipe / Plantonista</th>
        <th style="width: 50%;">Integrantes</th>
        <th style="width: 15%; text-align:center;">Plantões no Mês</th>
      </tr>
    </thead>
    <tbody>
      ${teamsRowsHtml}
    </tbody>
  </table>

  <div class="footer">
    <span>Emitido em ${escapeHtml(new Date().toLocaleString('pt-BR'))}${geradoPorNome ? ` por ${escapeHtml(geradoPorNome)}` : ''}</span>
    <span>Escala de Plantões — Polícia Civil de Minas Gerais</span>
  </div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!frameDoc || !iframe.contentWindow) {
    iframe.remove();
    return;
  }

  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        iframe.remove();
      }, 1500);
    }
  };

  window.setTimeout(triggerPrint, 250);
}
