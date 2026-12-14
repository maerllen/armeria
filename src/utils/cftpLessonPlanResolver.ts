import {
  AcademyCourse,
  CftpCareer,
  CftpModuleScheduleRow,
  LessonPlan,
  TeacherSubject,
  Unit,
  User,
  getUserTeacherSubjects
} from '../types';

export type CftpCareerSigla = 'DL' | 'PC' | 'ML' | 'EP' | 'IP' | 'OIP';

export const CFTP_CAREER_SIGLAS: CftpCareerSigla[] = ['DL', 'PC', 'ML', 'EP', 'IP', 'OIP'];

function normalizeAsciiUpper(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

/**
 * Converte um nome de carreira (ou sigla) na sigla canônica de turma do CFTP.
 */
export function careerNameToSigla(raw?: string | null): CftpCareerSigla | null {
  const s = normalizeAsciiUpper(raw);
  if (!s) return null;
  if (s === 'OIP' || s.includes('OFICIAL INVESTIGADOR') || /^OIP(?:\b|\d|[-_\s])/.test(s)) return 'OIP';
  if (s === 'DL' || s.includes('DELEGADO') || /^DL(?:\b|\d|[-_\s])/.test(s)) return 'DL';
  if (s === 'PC' || s.includes('PERITO') || /^PC(?:\b|\d|[-_\s])/.test(s)) return 'PC';
  if (s === 'ML' || s.includes('MEDICO') || s.includes('LEGISTA') || /^ML(?:\b|\d|[-_\s])/.test(s)) return 'ML';
  if (s === 'EP' || s.includes('ESCRIVAO') || s.includes('ESCRIV') || /^EP(?:\b|\d|[-_\s])/.test(s)) return 'EP';
  if (s === 'IP' || s.includes('INVESTIGADOR') || /^IP(?:\b|\d|[-_\s])/.test(s)) return 'IP';
  return null;
}

/**
 * Converte sigla canônica na nomenclatura usada em CFTP_CAREERS_LIST.
 */
export function siglaToCftpCareerName(sigla: CftpCareerSigla): CftpCareer {
  switch (sigla) {
    case 'DL':
      return 'Delegado de Polícia';
    case 'PC':
      return 'Perito';
    case 'ML':
      return 'Médico Legista';
    case 'EP':
      return 'Escrivão de Polícia';
    case 'IP':
      return 'Investigador de Polícia';
    case 'OIP':
      return 'Oficial Investigador de Polícia';
  }
}

/**
 * Extrai a sigla da carreira a partir do código/nome da turma (ex.: "DL01", "PC 02", "DL Única", "OIP-03").
 */
export function extractCareerSiglaFromTurma(turmaRaw?: string | null): CftpCareerSigla | null {
  const s = normalizeAsciiUpper(turmaRaw);
  if (!s) return null;
  const compact = s.replace(/[^A-Z0-9\s-]/g, ' ').trim();
  if (/^OIP(?:\b|\d|[-_\s]|$)/.test(compact) || compact.includes('OFICIAL INVESTIGADOR')) return 'OIP';
  if (/^DL(?:\b|\d|[-_\s]|$)/.test(compact) || compact.includes('DELEGADO')) return 'DL';
  if (/^PC(?:\b|\d|[-_\s]|$)/.test(compact) || compact.includes('PERITO')) return 'PC';
  if (/^ML(?:\b|\d|[-_\s]|$)/.test(compact) || compact.includes('MEDICO') || compact.includes('LEGISTA')) return 'ML';
  if (/^EP(?:\b|\d|[-_\s]|$)/.test(compact) || compact.includes('ESCRIV')) return 'EP';
  if (/^IP(?:\b|\d|[-_\s]|$)/.test(compact) || compact.includes('INVESTIGADOR')) return 'IP';
  // Token secundário dentro do texto (ex.: "Turma DL01" ou "Turma PC-02")
  const tokens = compact.split(/[\s\-_/]+/).filter(Boolean);
  for (const tok of tokens) {
    if (/^OIP\d*$/.test(tok)) return 'OIP';
    if (/^DL\d*$/.test(tok)) return 'DL';
    if (/^PC\d*$/.test(tok)) return 'PC';
    if (/^ML\d*$/.test(tok)) return 'ML';
    if (/^EP\d*$/.test(tok)) return 'EP';
    if (/^IP\d*$/.test(tok)) return 'IP';
  }
  return null;
}

/**
 * Extrai todas as siglas de carreira cobertas por um Plano de Aula.
 */
export function extractPlanCareerSiglas(
  plan?: Pick<LessonPlan, 'career' | 'careers' | 'name'> | null
): CftpCareerSigla[] {
  if (!plan) return [];
  const found = new Set<CftpCareerSigla>();
  if (Array.isArray(plan.careers)) {
    for (const c of plan.careers) {
      const sig = careerNameToSigla(c);
      if (sig) found.add(sig);
    }
  }
  if (plan.career) {
    for (const part of String(plan.career).split(/[,;/]+/)) {
      const sig = careerNameToSigla(part);
      if (sig) found.add(sig);
    }
  }
  if (found.size === 0 && plan.name) {
    const nameNorm = normalizeAsciiUpper(plan.name);
    if (nameNorm.includes('OFICIAL INVESTIGADOR') || /\bOIP\b/.test(nameNorm)) found.add('OIP');
    if (nameNorm.includes('DELEGADO') || /\bDL\b/.test(nameNorm)) found.add('DL');
    if (nameNorm.includes('PERITO') || /\bPC\b/.test(nameNorm)) found.add('PC');
    if (nameNorm.includes('MEDICO') || nameNorm.includes('LEGISTA') || /\bML\b/.test(nameNorm)) found.add('ML');
    if (nameNorm.includes('ESCRIV') || /\bEP\b/.test(nameNorm)) found.add('EP');
    if ((nameNorm.includes('INVESTIGADOR') && !nameNorm.includes('OFICIAL INVESTIGADOR')) || /\bIP\b/.test(nameNorm)) {
      found.add('IP');
    }
  }
  return Array.from(found);
}

/**
 * Monta mapa { siglaCarreira -> planoAulaId } a partir de uma lista de planos selecionados.
 */
export function buildLessonPlansByCareerMap(plans: LessonPlan[]): Partial<Record<CftpCareerSigla, string>> {
  const map: Partial<Record<CftpCareerSigla, string>> = {};
  for (const plan of plans) {
    const siglas = extractPlanCareerSiglas(plan);
    for (const sig of siglas) {
      if (!map[sig]) {
        map[sig] = plan.id;
      }
    }
  }
  return map;
}

/**
 * Retorna todos os IDs de Planos de Aula vinculados a um curso CFTP (compatível com legado 1-plano e novo multi-plano).
 */
export function getCourseLinkedLessonPlanIds(
  course?: Pick<AcademyCourse, 'lessonPlanId' | 'lessonPlanIds' | 'lessonPlansByCareer'> | null
): string[] {
  if (!course) return [];
  const ids = new Set<string>();
  if (Array.isArray(course.lessonPlanIds)) {
    for (const id of course.lessonPlanIds) {
      const clean = String(id || '').trim();
      if (clean) ids.add(clean);
    }
  }
  if (course.lessonPlansByCareer && typeof course.lessonPlansByCareer === 'object') {
    for (const val of Object.values(course.lessonPlansByCareer)) {
      const clean = String(val || '').trim();
      if (clean) ids.add(clean);
    }
  }
  if (course.lessonPlanId) {
    const clean = String(course.lessonPlanId).trim();
    if (clean) ids.add(clean);
  }
  return Array.from(ids);
}

/**
 * Retorna os objetos LessonPlan vinculados a um curso CFTP.
 */
export function getCourseLinkedLessonPlans(
  course: Pick<AcademyCourse, 'lessonPlanId' | 'lessonPlanIds' | 'lessonPlansByCareer'> | null | undefined,
  allLessonPlans: LessonPlan[]
): LessonPlan[] {
  const ids = getCourseLinkedLessonPlanIds(course);
  if (ids.length === 0) return [];
  const byId = new Map(allLessonPlans.map((p) => [p.id, p]));
  return ids.map((id) => byId.get(id)).filter((p): p is LessonPlan => Boolean(p));
}

/**
 * Resolve qual Plano de Aula do CFTP corresponde à turma/carreira informada.
 * Prioriza:
 * 1) Mapeamento explícito course.lessonPlansByCareer[sigla]
 * 2) Plano entre course.lessonPlanIds cuja lista de carreiras contém a sigla da turma
 * 3) Fallback para o plano principal course.lessonPlanId (ou primeiro plano vinculado)
 */
export function resolveLessonPlanForCftpTurma(
  course: Pick<AcademyCourse, 'lessonPlanId' | 'lessonPlanIds' | 'lessonPlansByCareer'> | null | undefined,
  turmaOrCareerRaw: string | null | undefined,
  allLessonPlans: LessonPlan[]
): LessonPlan | null {
  if (!course || !Array.isArray(allLessonPlans) || allLessonPlans.length === 0) return null;
  const linkedPlans = getCourseLinkedLessonPlans(course, allLessonPlans);
  if (linkedPlans.length === 0) return null;
  if (linkedPlans.length === 1) return linkedPlans[0];

  const byId = new Map(linkedPlans.map((p) => [p.id, p]));
  const turmaSigla =
    extractCareerSiglaFromTurma(turmaOrCareerRaw) || careerNameToSigla(turmaOrCareerRaw);

  if (turmaSigla) {
    // 1. Mapeamento explícito por sigla da carreira
    const mappedId = course.lessonPlansByCareer?.[turmaSigla];
    if (mappedId && byId.has(mappedId)) {
      return byId.get(mappedId)!;
    }
    // 2. Busca entre planos vinculados cujo campo careers/career contempla a sigla
    const exactMatch = linkedPlans.find((p) => extractPlanCareerSiglas(p).includes(turmaSigla));
    if (exactMatch) return exactMatch;
    // Compatibilidade OIP <-> IP caso só um plano de Investigador tenha sido vinculado
    if (turmaSigla === 'OIP') {
      const ipFallback = linkedPlans.find((p) => extractPlanCareerSiglas(p).includes('IP'));
      if (ipFallback) return ipFallback;
    }
  }

  // 3. Fallback para plano principal
  if (course.lessonPlanId && byId.has(course.lessonPlanId)) {
    return byId.get(course.lessonPlanId)!;
  }
  return linkedPlans[0];
}

/**
 * Resolve a matéria (MEAF / TAP / DP) de uma unidade da Academia de Polícia.
 */
export function resolveUnitLinkedSubject(unit?: Unit | null, unitId?: string | null): TeacherSubject | null {
  const uid = String(unitId || unit?.id || '').trim().toLowerCase();
  const uname = normalizeAsciiUpper(unit?.name);
  if (
    uid === 'unit-acad-meaf' ||
    uid.includes('meaf') ||
    /\bMEAF\b/.test(uname) ||
    uname.includes('MANEJO E EMPREGO DE ARMAS') ||
    uname.includes('ARMAMENTO E TIRO')
  ) {
    return 'MEAF';
  }
  if (
    uid === 'unit-acad-tap' ||
    uid.includes('-tap') ||
    /\bTAP\b/.test(uname) ||
    uname.includes('TECNICAS DE ABORDAGEM') ||
    uname.includes('ABORDAGEM') ||
    uname.includes('ACOES POLICIAIS')
  ) {
    return 'TAP';
  }
  if (
    uid === 'unit-acad-dp' ||
    uid.includes('-dp') ||
    /\bDP\b/.test(uname) ||
    uname.includes('DEFESA PESSOAL')
  ) {
    return 'DP';
  }
  return null;
}

/**
 * Retorna todas as matérias (MEAF / TAP / DP) às quais o usuário logado está vinculado
 * (por lotação na unidade Acadepol, coordenação ou vínculo docente).
 */
export function getUserLinkedSubjects(
  user?: User | null,
  units: Unit[] = []
): TeacherSubject[] {
  if (!user) return [];
  const found = new Set<TeacherSubject>();
  const userUnit = units.find((u) => u.id === user.unitId);
  const unitSubj = resolveUnitLinkedSubject(userUnit, user.unitId);
  if (unitSubj) found.add(unitSubj);

  if (
    user.coordinatorSubject === 'MEAF' ||
    user.coordinatorSubject === 'TAP' ||
    user.coordinatorSubject === 'DP'
  ) {
    found.add(user.coordinatorSubject);
  }

  for (const s of getUserTeacherSubjects(user)) {
    found.add(s);
  }

  return Array.from(found);
}

/**
 * Verifica se uma linha do horário do módulo CFTP pertence à matéria informada (MEAF, TAP ou DP).
 */
export function scheduleRowMatchesSubject(
  row: Pick<CftpModuleScheduleRow, 'sigla' | 'disciplina'>,
  subject: TeacherSubject
): boolean {
  const sig = normalizeAsciiUpper(row.sigla);
  const disc = normalizeAsciiUpper(row.disciplina);
  if (subject === 'MEAF') {
    return (
      sig === 'MEAF' ||
      sig.includes('MEAF') ||
      disc.includes('MANEJO E EMPREGO DE ARMAS') ||
      disc.includes('ARMAS DE FOGO') ||
      /\bMEAF\b/.test(disc)
    );
  }
  if (subject === 'TAP') {
    return (
      sig === 'TAP' ||
      sig.includes('TAP') ||
      disc.includes('TECNICAS DE ABORDAGEM') ||
      disc.includes('ABORDAGEM POLICIAL') ||
      disc.includes('ACOES POLICIAIS') ||
      /\bTAP\b/.test(disc)
    );
  }
  if (subject === 'DP') {
    return (
      sig === 'DP' ||
      sig.includes('DEFESA PESSOAL') ||
      disc.includes('DEFESA PESSOAL') ||
      /\bDP\b/.test(disc)
    );
  }
  return sig === subject || disc.includes(subject);
}
