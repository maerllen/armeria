import { AcademyCourse, GestaoCursosRemessa, LessonPlan } from '../types';
import {
  getCourseLinkedLessonPlans,
  resolveLessonPlanForCftpTurma
} from './cftpLessonPlanResolver';

export interface CftpSlotDefinition {
  id: 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5';
  order: number;
  title: string;
  start: string;
  end: string;
  description: string; // e.g. "2º Horário - 10h às 11h40min"
}

export const CFTP_SLOT_DEFINITIONS: CftpSlotDefinition[] = [
  {
    id: 'slot1',
    order: 1,
    title: '1º Horário',
    start: '08:00',
    end: '09:40',
    description: '1º Horário - 08h às 09h40min'
  },
  {
    id: 'slot2',
    order: 2,
    title: '2º Horário',
    start: '10:00',
    end: '11:40',
    description: '2º Horário - 10h às 11h40min'
  },
  {
    id: 'slot3',
    order: 3,
    title: '3º Horário',
    start: '14:00',
    end: '15:40',
    description: '3º Horário - 14h às 15h40min'
  },
  {
    id: 'slot4',
    order: 4,
    title: '4º Horário',
    start: '16:00',
    end: '17:40',
    description: '4º Horário - 16h às 17h40min'
  },
  {
    id: 'slot5',
    order: 5,
    title: '5º Horário',
    start: '18:00',
    end: '19:40',
    description: '5º Horário - 18h às 19h40min'
  }
];

export function normCftpTurmaKey(raw?: string | null): string {
  const noAccent = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  const compact = noAccent.replace(/[\s\-_]+/g, '');
  if (!compact) return '';
  const m = compact.match(/^([A-Z]{1,6})0*(\d{1,3})([A-Z]*)$/);
  if (m) {
    const num = parseInt(m[2], 10);
    if (!isNaN(num) && num > 0) {
      return `${m[1]}${String(num).padStart(2, '0')}${m[3] || ''}`;
    }
  }
  return compact;
}

export function normPersonName(v?: string | null): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normText(v?: string | null): string {
  return normCftpTurmaKey(v);
}

/**
 * Retorna a data local atual no formato YYYY-MM-DD.
 */
export function getLocalTodayIso(nowMs?: number): string {
  const d = nowMs !== undefined ? new Date(nowMs) : new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Normaliza o código/sigla da matéria de uma aula ou plano de aula.
 * Garante distinção rigorosa entre MEAF, TAP, DP (Defesa Pessoal) e demais disciplinas
 * (evitando, por exemplo, que "Direito Penal" seja confundido com "DP").
 */
export function normalizeSubjectCode(
  rawSigla?: string | null,
  rawDisciplina?: string | null
): string {
  const clean = (v?: string | null) =>
    String(v || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const sig = clean(rawSigla);
  const disc = clean(rawDisciplina);

  if (
    sig === 'MEAF' ||
    /\bMEAF\b/.test(sig) ||
    disc === 'MEAF' ||
    disc.includes('MANEJO E EMPREGO DE ARMAS') ||
    disc.includes('ARMAMENTO E TIRO')
  ) {
    return 'MEAF';
  }

  if (
    sig === 'TAP' ||
    /\bTAP\b/.test(sig) ||
    disc === 'TAP' ||
    disc.includes('TECNICAS DE ACOES POLICIAIS') ||
    disc.includes('TECNICA DE ACOES POLICIAIS')
  ) {
    return 'TAP';
  }

  const isDireito =
    disc.includes('DIREITO PENAL') ||
    disc.includes('DIREITO PROCESSUAL') ||
    disc.includes('DIREITO PUBLICO') ||
    disc.includes('DIREITO PRIVADO');

  if (!isDireito && (sig === 'DP' || /\bDP\b/.test(sig) || disc === 'DP' || disc.includes('DEFESA PESSOAL'))) {
    return 'DP';
  }

  return sig || disc;
}

/**
 * Verifica se um Plano/Mapa de Aula pertence exclusivamente à matéria informada.
 */
export function doesLessonPlanMatchSubject(
  plan: LessonPlan | undefined | null,
  lessonSigla?: string | null,
  lessonDisciplina?: string | null
): boolean {
  if (!plan) return false;
  const planSubject = normalizeSubjectCode(plan.subject || 'MEAF');
  const targetSubject = normalizeSubjectCode(lessonSigla, lessonDisciplina);
  return Boolean(planSubject && targetSubject && planSubject === targetSubject);
}

/**
 * Resolve o Plano/Mapa de Aula aplicável a uma aula de determinada matéria em um curso.
 * Regra estrita: um plano de aula pertence EXCLUSIVAMENTE à sua matéria vinculada.
 * - Se o plano vinculado ao curso (course.lessonPlanId) for da mesma matéria, utiliza-o.
 * - Caso contrário, busca apenas planos de Formação daquela MESMA matéria compatíveis com o curso
 *   (carreira/ano). Se não existir plano da própria matéria, retorna undefined — jamais herda plano de outra matéria.
 */
export function resolveLessonPlanForCourseSubject(
  course: AcademyCourse | undefined | null,
  lessonPlans: LessonPlan[],
  lessonSigla?: string | null,
  lessonDisciplina?: string | null,
  turmaOrCareer?: string | null
): LessonPlan | undefined {
  if (!course || !Array.isArray(lessonPlans) || lessonPlans.length === 0) return undefined;
  const targetSubject = normalizeSubjectCode(lessonSigla, lessonDisciplina);
  if (!targetSubject) return undefined;

  // 1) Planos diretamente vinculados ao curso (suporta múltiplos planos separados por sigla da turma/carreira)
  const linkedPlans = getCourseLinkedLessonPlans(course, lessonPlans);
  const matchingSubjectLinked = linkedPlans.filter((p) =>
    doesLessonPlanMatchSubject(p, lessonSigla, lessonDisciplina)
  );
  if (matchingSubjectLinked.length > 0) {
    const resolvedByTurma = resolveLessonPlanForCftpTurma(
      course,
      turmaOrCareer || course.career,
      matchingSubjectLinked
    );
    if (resolvedByTurma) return resolvedByTurma;
    return matchingSubjectLinked[0];
  }

  // 2) Buscar plano exclusivo da mesma matéria (Formação) compatível com carreira/ano do curso
  const normCareer = (v?: string | null) =>
    String(v || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .trim();

  const courseCareer = normCareer(course.career);
  const courseYear =
    (course.startDate && /^\d{4}/.test(course.startDate) && course.startDate.slice(0, 4)) ||
    (course.endDate && /^\d{4}/.test(course.endDate) && course.endDate.slice(0, 4)) ||
    '';

  const sameSubjectPlans = lessonPlans.filter((p) => {
    const isFormacao = String(p.type || '').toLowerCase().includes('formação');
    if (!isFormacao) return false;
    return doesLessonPlanMatchSubject(p, lessonSigla, lessonDisciplina);
  });

  if (sameSubjectPlans.length === 0) return undefined;

  // Filtrar por compatibilidade de carreira se o curso possuir carreira informada
  const careerCompatible = sameSubjectPlans.filter((p) => {
    if (!courseCareer) return true;
    const planCareers = [
      ...(Array.isArray(p.careers) ? p.careers : []),
      ...(p.career ? String(p.career).split(',') : [])
    ]
      .map((c) => normCareer(c))
      .filter(Boolean);
    if (planCareers.length === 0) return true;
    return planCareers.some((pc) => pc === courseCareer || pc.includes(courseCareer) || courseCareer.includes(pc));
  });

  if (careerCompatible.length === 0) return undefined;

  // Preferir o plano cujo ano vigente coincide com o ano do curso (ou o mais recente)
  return careerCompatible.slice().sort((a, b) => {
    const aYear = String(a.year || a.effectiveDate || '').slice(0, 4);
    const bYear = String(b.year || b.effectiveDate || '').slice(0, 4);
    const aYearMatch = courseYear && aYear === courseYear ? 1 : 0;
    const bYearMatch = courseYear && bYear === courseYear ? 1 : 0;
    if (aYearMatch !== bYearMatch) return bYearMatch - aYearMatch;
    return bYear.localeCompare(aYear) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  })[0];
}

export function formatIsoToBrDate(raw?: string | null): string {
  if (!raw) return '';
  const s = String(raw).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[1]}/${br[2]}/${br[3]}`;
  return s;
}

export function normalizeDateToIso(raw?: string | null): string {
  if (!raw) return '';
  const s = String(raw).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return '';
}

export function formatHourHumanPt(raw?: string | null): string {
  if (!raw) return '';
  const clean = String(raw).trim();
  const m = clean.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return clean;
  const hh = m[1].padStart(2, '0');
  const mm = m[2];
  return mm === '00' ? `${hh}h` : `${hh}h${mm}min`;
}

export function resolveCftpSlotFromRaw(
  rawHora?: string | null,
  rawEnd?: string | null
): CftpSlotDefinition | null {
  const h = String(rawHora || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  if (!h) return null;

  if (h.includes('5o') || h.includes('5º') || h.includes('5°') || h.includes('5a') || h.includes('5ª') || h.startsWith('18:') || h.includes('18h') || h.startsWith('19:')) {
    return CFTP_SLOT_DEFINITIONS[4];
  }
  if (h.includes('4o') || h.includes('4º') || h.includes('4°') || h.includes('4a') || h.includes('4ª') || h.startsWith('16:') || h.includes('16h') || h.startsWith('17:')) {
    return CFTP_SLOT_DEFINITIONS[3];
  }
  if (h.includes('3o') || h.includes('3º') || h.includes('3°') || h.includes('3a') || h.includes('3ª') || h.startsWith('14:') || h.includes('14h') || h.startsWith('15:')) {
    return CFTP_SLOT_DEFINITIONS[2];
  }
  if (h.includes('2o') || h.includes('2º') || h.includes('2°') || h.includes('2a') || h.includes('2ª') || h.startsWith('10:') || h.includes('10h') || h.startsWith('11:')) {
    return CFTP_SLOT_DEFINITIONS[1];
  }
  if (h.includes('1o') || h.includes('1º') || h.includes('1°') || h.includes('1a') || h.includes('1ª') || h.startsWith('08:') || h.startsWith('8:') || h.includes('08h') || h.includes('8h') || h.startsWith('09:')) {
    return CFTP_SLOT_DEFINITIONS[0];
  }

  // Fallback for custom times
  if (rawEnd) {
    return {
      id: 'slot1',
      order: 1,
      title: 'Horário',
      start: String(rawHora).trim(),
      end: String(rawEnd).trim(),
      description: `${formatHourHumanPt(rawHora)} às ${formatHourHumanPt(rawEnd)}`
    };
  }
  return null;
}

/**
 * Formata data e horário de aula CFTP com descrição completa, no padrão:
 * "01/12/2026 2º Horário - 10h às 11h40min"
 */
export function formatCftpDateAndSlotDescription(
  dataAula?: string | null,
  horarioInicio?: string | null,
  horarioFim?: string | null
): string {
  const brDate = formatIsoToBrDate(dataAula);
  const slot = resolveCftpSlotFromRaw(horarioInicio, horarioFim);

  let slotText = '';
  if (slot) {
    // Se vier horário customizado diferente do padrão do slot, preserva a faixa real junto com o título do horário
    const startClean = String(horarioInicio || '').trim();
    const endClean = String(horarioFim || '').trim();
    if (startClean && endClean && (startClean !== slot.start || endClean !== slot.end)) {
      slotText = `${slot.title} - ${formatHourHumanPt(startClean)} às ${formatHourHumanPt(endClean)}`;
    } else {
      slotText = slot.description;
    }
  } else if (horarioInicio && horarioFim) {
    slotText = `${formatHourHumanPt(horarioInicio)} às ${formatHourHumanPt(horarioFim)}`;
  } else if (horarioInicio) {
    slotText = formatHourHumanPt(horarioInicio);
  }

  return [brDate, slotText].filter(Boolean).join(' ').trim();
}

/**
 * Tenta localizar data, horário e sala de uma aula na grade do curso (moduleSchedule)
 * quando a remessa não trouxe esses dados preenchidos.
 */
export function lookupCourseLessonSchedule(
  courses: AcademyCourse[],
  cursoId?: string | null,
  turmaCodigo?: string | null,
  numeroAula?: number | null,
  siglaDisciplina?: string | null
): { dataAula: string; horarioInicio: string; horarioFim: string; salaAula?: string } | null {
  if (!cursoId || !turmaCodigo || !numeroAula) return null;
  const course = courses.find((c) => c.id === cursoId);
  if (!course || !Array.isArray(course.moduleSchedule) || course.moduleSchedule.length === 0) {
    return null;
  }

  const targetTurma = normText(turmaCodigo);
  const targetSigla = siglaDisciplina ? normText(siglaDisciplina) : '';

  const rows = course.moduleSchedule
    .map((r) => {
      const iso = normalizeDateToIso(r.data);
      const slot = resolveCftpSlotFromRaw(r.horario) || CFTP_SLOT_DEFINITIONS[0];
      return {
        raw: r,
        iso,
        slot,
        turmaKey: normText(r.turma),
        siglaKey: normText(r.sigla)
      };
    })
    .filter((x) => x.iso && x.turmaKey === targetTurma)
    .sort((a, b) => a.iso.localeCompare(b.iso) || a.slot.order - b.slot.order);

  if (rows.length === 0) return null;

  // Filtrar estritamente pela sigla/matéria se informada — nunca herdar aulas de outra matéria
  const targetSubjCode = targetSigla ? normalizeSubjectCode(siglaDisciplina) : '';
  const filtered = targetSubjCode
    ? rows.filter((x) => normalizeSubjectCode(x.raw.sigla, x.raw.disciplina) === targetSubjCode)
    : rows;

  if (targetSubjCode && filtered.length === 0) return null;
  const pool = filtered;
  const targetNum = Number(numeroAula);
  const byEffective = pool.find((x) => Number(x.raw.aulaEfetivaNum || 0) === targetNum);
  const targetIdx = Math.max(0, targetNum - 1);
  const chosen = byEffective || pool[targetIdx] || pool[0];
  if (!chosen) return null;

  return {
    dataAula: chosen.iso,
    horarioInicio: chosen.slot.start,
    horarioFim: chosen.slot.end,
    salaAula: chosen.raw.sala ? String(chosen.raw.sala).trim() : undefined
  };
}

/**
 * Retorna a string completa de Data e Horário com Descrição para um recibo CFTP,
 * combinando dados da própria remessa ou inferindo da grade do curso se ausentes.
 */
export function resolveRemessaCftpScheduleLabel(
  remessa: GestaoCursosRemessa,
  courses: AcademyCourse[] = []
): {
  fullLabel: string;
  salaAula: string;
} {
  let dataAula = remessa.dataAula || '';
  let horarioInicio = remessa.horarioInicio || '';
  let horarioFim = remessa.horarioFim || '';
  let salaAula = remessa.salaAula || '';

  if ((!dataAula || !horarioInicio) && courses.length > 0) {
    const inferred = lookupCourseLessonSchedule(
      courses,
      remessa.cursoId,
      remessa.turmaCodigo,
      remessa.numeroAula,
      remessa.siglaDisciplina
    );
    if (inferred) {
      if (!dataAula) dataAula = inferred.dataAula;
      if (!horarioInicio) horarioInicio = inferred.horarioInicio;
      if (!horarioFim) horarioFim = inferred.horarioFim;
      if (!salaAula && inferred.salaAula) salaAula = inferred.salaAula;
    }
  }

  // Fallback para data da assinatura/criação caso a aula não esteja agendada no calendário
  if (!dataAula && (remessa.assinaturaRemetenteEm || remessa.createdAt)) {
    dataAula = normalizeDateToIso(remessa.assinaturaRemetenteEm || remessa.createdAt);
  }

  const fullLabel = formatCftpDateAndSlotDescription(dataAula, horarioInicio, horarioFim);
  return {
    fullLabel: fullLabel || 'Conforme grade CFTP',
    salaAula
  };
}

/**
 * Identifica se uma descrição de calibre/arma corresponde ao calibre 12 GA (espingarda).
 */
export function isCaliber12Gauge(raw?: string | null): boolean {
  const s = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
  if (!s) return false;
  return /(?:^|[^\d])\.?12(?:\s*(?:GA|GAUGE|CAL|CALIBRE))?(?:\b|[^\d])/.test(s);
}

/**
 * Calcula a quantidade sugerida de munições (+10%) para aulas do Curso de Formação:
 * - Calibre 12 GA: arredondamento em múltiplos de 25 (ex.: 323 -> 325).
 * - Demais calibres: arredondamento em múltiplos de 50 (ex.: 323 -> 350).
 * - Quando o valor base (+10%) for abaixo de 80 (< 80), arredonda para baixo
 *   seguindo a mesma lógica de múltiplos (mínimo de 1 passo quando houver previsão > 0).
 */
export function roundSuggestedCourseAmmo(
  predictedQty: number,
  caliberHints: Array<string | null | undefined> = []
): {
  rawWith10Pct: number;
  suggestedQty: number;
  step: 25 | 50;
  is12Ga: boolean;
} {
  const cleanPredicted = Math.max(0, Number(predictedQty || 0));
  const is12Ga = caliberHints.some((c) => isCaliber12Gauge(c));
  const step: 25 | 50 = is12Ga ? 25 : 50;

  if (cleanPredicted <= 0) {
    return { rawWith10Pct: 0, suggestedQty: 0, step, is12Ga };
  }

  // Evita imprecisão de ponto flutuante (ex.: 500 * 1.1 = 550.0000000000001)
  const rawWith10Pct = Math.ceil(Number((cleanPredicted * 1.1).toFixed(6)));

  let suggestedQty: number;
  if (rawWith10Pct < 80) {
    suggestedQty = Math.floor(rawWith10Pct / step) * step;
    if (suggestedQty < step) suggestedQty = step;
  } else {
    suggestedQty = Math.ceil(rawWith10Pct / step) * step;
  }

  return { rawWith10Pct, suggestedQty, step, is12Ga };
}

