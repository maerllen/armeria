export type UserRole = 'Geral' | 'Administrador' | 'Armeiro' | 'Policial' | 'Explosivista' | 'operador_canino';

export type ModuleType = 
  | 'meu-perfil' 
  | 'cautela-armas'
  | 'cautela-municoes'
  | 'cautela-materiais'
  | 'unidade' 
  | 'usuarios' 
  | 'cofre' 
  | 'municoes' 
  | 'armas' 
  | 'explosivos'
  | 'materiais'
  | 'movimentacoes' 
  | 'relatorio'
  | 'manual'
  | 'cursos'
  | 'ensino-continuado'
  | 'gerencia-cursos'
  | 'gestao-cursos'
  | 'iniciar-aula-mobile'
  | 'calendario'
  | 'certificados'
  | 'veterinario'
  | 'whatsapp'
  | 'qr-code'
  | 'permutas-aulas'
  | 'escala'
  | 'pop'
  | 'relatorio-plantao';

export type UserCargo = 
  | 'DELEGADO' 
  | 'PERITO' 
  | 'INVESTIGADOR' 
  | 'ESCRIVÃO'
  | 'Delegado' 
  | 'Investigador' 
  | 'Escrivão' 
  | 'Perito'
  | 'Médico Legista' 
  | 'Operador'
  | 'Explosivista'
  | 'Condutor de Cães'
  | 'Veterinário';

export type OcupacaoEstrategica =
  | 'Coordenador'
  | 'Subcoordenador'
  | 'Coordenador Administrativo'
  | 'Coordenador Operacional'
  | 'Coordenador de Coordenação'
  | 'Subcoordenador de Coordenação'
  | 'Inspetor'
  | 'Subinspetor'
  | 'Chefe de Departamento'
  | 'Inspetor de Departamento'
  | 'Divisionário'
  | 'Inspetor de Divisão'
  | 'Regional'
  | 'Inspetor da Regional'
  | 'Delegado Titular'
  | 'Chefe de Equipe'
  | '2º Chefe de Equipe';

export const OCUPACOES_ESTRATEGICAS_ALL: readonly OcupacaoEstrategica[] = [
  'Coordenador',
  'Subcoordenador',
  'Coordenador Administrativo',
  'Coordenador Operacional',
  'Coordenador de Coordenação',
  'Subcoordenador de Coordenação',
  'Inspetor',
  'Subinspetor',
  'Chefe de Departamento',
  'Inspetor de Departamento',
  'Divisionário',
  'Inspetor de Divisão',
  'Regional',
  'Inspetor da Regional',
  'Delegado Titular',
  'Chefe de Equipe',
  '2º Chefe de Equipe'
] as const;

export function isDelegadoCargo(cargo?: string | null): boolean {
  const norm = String(cargo || '').trim().toUpperCase();
  return norm === 'DELEGADO' || norm.includes('DELEGAD');
}

export function isInvestigadorOuEscrivaoCargo(cargo?: string | null): boolean {
  const norm = String(cargo || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  return norm.includes('INVESTIGADOR') || norm.includes('ESCRIV');
}

export function isInspetorOcupacao(ocupacao?: string | null): boolean {
  const clean = String(ocupacao || '').trim();
  return (
    clean === 'Inspetor' ||
    clean === 'Inspetor de Departamento' ||
    clean === 'Inspetor de Divisão' ||
    clean === 'Inspetor da Regional'
  );
}

export function isCoordenadorOuSubcoordenadorOcupacao(ocupacao?: string | null): boolean {
  const clean = String(ocupacao || '').trim();
  return (
    clean === 'Coordenador' ||
    clean === 'Subcoordenador' ||
    clean === 'Coordenador de Coordenação' ||
    clean === 'Subcoordenador de Coordenação'
  );
}

export function isChefeEquipeOcupacao(ocupacao?: string | null): boolean {
  const clean = String(ocupacao || '').trim();
  return clean === 'Chefe de Equipe' || clean === '2º Chefe de Equipe';
}

export function isSingularDeptOcupacao(ocupacao?: string | null): boolean {
  const clean = String(ocupacao || '').trim();
  return (
    clean === 'Coordenador' ||
    clean === 'Subcoordenador' ||
    clean === 'Coordenador Administrativo' ||
    clean === 'Coordenador Operacional' ||
    clean === 'Inspetor' ||
    clean === 'Chefe de Departamento' ||
    clean === 'Inspetor de Departamento'
  );
}

export function isSingularUnitOcupacao(ocupacao?: string | null): boolean {
  const clean = String(ocupacao || '').trim();
  return (
    clean === 'Coordenador de Coordenação' ||
    clean === 'Subcoordenador de Coordenação' ||
    clean === 'Divisionário' ||
    clean === 'Inspetor de Divisão' ||
    clean === 'Regional' ||
    clean === 'Inspetor da Regional' ||
    clean === 'Delegado Titular' ||
    clean === 'Subinspetor'
  );
}

export function getAllowedOcupacoesEstrategicas(
  deptStructure: DepartmentStructureType | string | null | undefined,
  cargo: string | null | undefined,
  nivelVinculo: UserOrgBindingLevel | string | null | undefined
): OcupacaoEstrategica[] {
  const struct = String(deptStructure || 'PADRAO').trim().toUpperCase();
  const level = String(nivelVinculo || 'UNIDADE').trim().toUpperCase();
  const isDel = isDelegadoCargo(cargo);
  const isInvOrEsc = isInvestigadorOuEscrivaoCargo(cargo);

  const base: OcupacaoEstrategica[] = [];

  if (struct === 'COORDENACAO') {
    if (level === 'SEDE_COORDENADORIA' || level === 'DEPARTAMENTO') {
      if (isDel) {
        base.push(
          'Coordenador',
          'Subcoordenador',
          'Coordenador Administrativo',
          'Coordenador Operacional'
        );
      } else {
        base.push('Coordenador Operacional', 'Inspetor');
      }
    } else if (level === 'COORDENACAO' || level === 'UNIDADE') {
      if (isDel) {
        base.push('Coordenador de Coordenação');
      } else {
        base.push(
          'Coordenador de Coordenação',
          'Subcoordenador de Coordenação',
          'Subinspetor'
        );
      }
    }
  } else if (struct === 'DIVISAO') {
    if (level === 'DEPARTAMENTO') {
      if (isDel) base.push('Chefe de Departamento');
      else if (isInvOrEsc) base.push('Inspetor de Departamento');
    } else if (level === 'DIVISAO') {
      if (isDel) base.push('Divisionário');
      else if (isInvOrEsc) base.push('Inspetor de Divisão');
    } else if (level === 'UNIDADE') {
      if (isDel) base.push('Delegado Titular');
      else if (isInvOrEsc) base.push('Subinspetor');
    }
  } else if (struct === 'REGIONAL') {
    if (level === 'DEPARTAMENTO') {
      if (isDel) base.push('Chefe de Departamento');
      else if (isInvOrEsc) base.push('Inspetor de Departamento');
    } else if (level === 'REGIONAL') {
      if (isDel) base.push('Regional');
      else if (isInvOrEsc) base.push('Inspetor da Regional');
    } else if (level === 'UNIDADE') {
      if (isDel) base.push('Delegado Titular');
      else if (isInvOrEsc) base.push('Subinspetor');
    }
  } else {
    // PADRAO (inclui Academia de Polícia e departamentos diretos)
    if (level === 'DEPARTAMENTO') {
      if (isDel) base.push('Chefe de Departamento');
      else if (isInvOrEsc) base.push('Inspetor de Departamento');
    } else if (level === 'UNIDADE') {
      if (isDel) base.push('Delegado Titular');
      else if (isInvOrEsc) base.push('Subinspetor');
    }
  }

  // Qualquer usuário lotado em equipes — de qualquer departamento, unidade,
  // regional, divisão ou coordenação — pode exercer Chefe de Equipe ou 2º Chefe de Equipe.
  if (!base.includes('Chefe de Equipe')) base.push('Chefe de Equipe');
  if (!base.includes('2º Chefe de Equipe')) base.push('2º Chefe de Equipe');

  return base;
}

export function sanitizeOcupacaoEstrategica(raw?: string | null): OcupacaoEstrategica | null {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  if (clean === 'Titular') return 'Delegado Titular';
  if (clean === '1º Chefe de Equipe') return 'Chefe de Equipe';
  if (clean === 'Sub Coordenador de Coordenação' || clean === 'Sub Coordenado de Coordenação') {
    return 'Subcoordenador de Coordenação';
  }
  if ((OCUPACOES_ESTRATEGICAS_ALL as readonly string[]).includes(clean)) {
    return clean as OcupacaoEstrategica;
  }
  return null;
}

export function validateOcupacaoEstrategica(
  ocupacao: string | null | undefined,
  deptStructure: DepartmentStructureType | string | null | undefined,
  cargo: string | null | undefined,
  nivelVinculo: UserOrgBindingLevel | string | null | undefined
): { valid: boolean; normalized: OcupacaoEstrategica | null; error?: string } {
  const raw = String(ocupacao || '').trim();
  if (!raw) return { valid: true, normalized: null };
  const normalized = sanitizeOcupacaoEstrategica(raw);
  if (!normalized) {
    return { valid: false, normalized: null, error: `Ocupação estratégica "${raw}" não reconhecida.` };
  }
  const allowed = getAllowedOcupacoesEstrategicas(deptStructure, cargo, nivelVinculo);
  if (!allowed.includes(normalized)) {
    const allowedText =
      allowed.length > 0
        ? `Opções válidas para este cargo/lotação: ${allowed.join(', ')}.`
        : 'Não há ocupações estratégicas permitidas para esta combinação de cargo, estrutura do departamento e nível de vínculo.';
    return {
      valid: false,
      normalized: null,
      error: `A ocupação estratégica "${normalized}" não é compatível com o cargo (${cargo || 'não informado'}) e o nível de vínculo (${nivelVinculo || 'UNIDADE'}) neste departamento. ${allowedText}`
    };
  }
  return { valid: true, normalized };
}

export function canUserGrantGerenciarPops(
  user?: Pick<User, 'role' | 'roles' | 'activeRole' | 'ocupacaoEstrategica'> | null
): boolean {
  if (!user) return false;
  const eff = user.activeRole || user.role;
  if (eff === 'Geral' || user.role === 'Geral' || (user.roles || []).includes('Geral')) return true;
  return isInspetorOcupacao(user.ocupacaoEstrategica);
}

export function canUserManagePops(
  user?: Pick<User, 'role' | 'roles' | 'activeRole' | 'ocupacaoEstrategica' | 'gerenciarPops'> | null
): boolean {
  if (!user) return false;
  if (canUserGrantGerenciarPops(user)) return true;
  return Boolean(user.gerenciarPops);
}

export function canUserGrantGerenciarPlantaoEscala(
  user?: Pick<User, 'role' | 'roles' | 'activeRole'> | null
): boolean {
  if (!user) return false;
  const eff = user.activeRole || user.role;
  const allRoles = [eff, user.role, ...(user.roles || [])].filter(Boolean) as string[];
  return (
    allRoles.includes('Geral') ||
    allRoles.includes('Administrador') ||
    allRoles.includes('Administrativo') ||
    allRoles.includes('Armeiro')
  );
}

export function canUserManagePlantaoEscala(
  user?: Pick<User, 'role' | 'roles' | 'activeRole' | 'gerenciarPlantaoEscala'> | null
): boolean {
  if (!user) return false;
  if (canUserGrantGerenciarPlantaoEscala(user)) return true;
  return Boolean(user.gerenciarPlantaoEscala);
}

export interface TeamUserSortContext {
  equipe?: Pick<EquipeUnidade, 'chefeEquipeId' | 'segundoChefeEquipeId'> | null;
  unit?: Pick<Unit, 'coordenadorId' | 'subcoordenadorId' | 'delegadoTitularId' | 'subinspetorId'> | null;
  department?: Pick<
    Department,
    | 'chefeDepartamentoId'
    | 'coordenadorId'
    | 'subcoordenadorId'
    | 'coordenadorAdministrativoId'
    | 'coordenadorOperacionalId'
    | 'inspetorId'
  > | null;
}

export function parseMaspNumeric(masp?: string | null): number {
  const digits = String(masp || '').replace(/\D/g, '');
  if (!digits) return Number.MAX_SAFE_INTEGER;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

function getOcupacaoHierarchyRank(ocupacao?: string | null): number {
  const norm = String(ocupacao || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[º°]/g, 'o')
    .replace(/\s+/g, ' ')
    .toLowerCase();
  if (!norm) return 100;

  if (norm === 'chefe de departamento' || norm === 'chefe do departamento') return 10;
  if (norm === 'coordenador') return 11;
  if (norm === 'coordenador de coordenacao') return 12;
  if (norm === 'subcoordenador' || norm === 'sub coordenador') return 20;
  if (
    norm === 'subcoordenador de coordenacao' ||
    norm === 'sub coordenador de coordenacao' ||
    norm === 'sub coordenado de coordenacao'
  ) {
    return 21;
  }
  if (norm === 'regional' || norm === 'divisionario') return 25;
  if (norm === 'delegado titular') return 28;
  if (norm === 'coordenador administrativo') return 30;
  if (norm === 'coordenador operacional' || norm === 'coordenador de operacoes') return 35;
  if (
    norm === 'inspetor de departamento' ||
    norm === 'inspetor do departamento' ||
    norm === 'inspetor'
  ) {
    return 40;
  }
  if (norm === 'inspetor da regional' || norm === 'inspetor de divisao') return 45;
  if (norm === 'subinspetor' || norm === 'sub inspetor') return 50;
  if (norm === 'chefe de equipe' || norm === '1o chefe de equipe') return 60;
  if (
    norm === '2o chefe de equipe' ||
    norm === '2 chefe de equipe' ||
    norm === 'segundo chefe de equipe'
  ) {
    return 70;
  }
  return 100;
}

export function getUserHierarchyOrderRank(
  user?: Pick<User, 'id' | 'ocupacaoEstrategica'> | null,
  ctx?: TeamUserSortContext
): number {
  if (!user) return 100;
  let rank = getOcupacaoHierarchyRank(user.ocupacaoEstrategica);
  const uid = user.id;

  if (uid && ctx?.department) {
    if (ctx.department.chefeDepartamentoId === uid) rank = Math.min(rank, 10);
    if (ctx.department.coordenadorId === uid) rank = Math.min(rank, 11);
    if (ctx.department.subcoordenadorId === uid) rank = Math.min(rank, 20);
    if (ctx.department.coordenadorAdministrativoId === uid) rank = Math.min(rank, 30);
    if (ctx.department.coordenadorOperacionalId === uid) rank = Math.min(rank, 35);
    if (ctx.department.inspetorId === uid) rank = Math.min(rank, 40);
  }
  if (uid && ctx?.unit) {
    if (ctx.unit.coordenadorId === uid) rank = Math.min(rank, 12);
    if (ctx.unit.subcoordenadorId === uid) rank = Math.min(rank, 21);
    if (ctx.unit.delegadoTitularId === uid) rank = Math.min(rank, 28);
    if (ctx.unit.subinspetorId === uid) rank = Math.min(rank, 50);
  }
  if (uid && ctx?.equipe) {
    if (ctx.equipe.chefeEquipeId === uid) rank = Math.min(rank, 60);
    if (ctx.equipe.segundoChefeEquipeId === uid) rank = Math.min(rank, 70);
  }

  return rank;
}

export function compareTeamUsersByHierarchyAndMasp(
  a: Pick<User, 'id' | 'name' | 'masp' | 'ocupacaoEstrategica'>,
  b: Pick<User, 'id' | 'name' | 'masp' | 'ocupacaoEstrategica'>,
  ctx?: TeamUserSortContext
): number {
  const rankA = getUserHierarchyOrderRank(a, ctx);
  const rankB = getUserHierarchyOrderRank(b, ctx);
  if (rankA !== rankB) return rankA - rankB;

  const maspA = parseMaspNumeric(a.masp);
  const maspB = parseMaspNumeric(b.masp);
  if (maspA !== maspB) return maspA - maspB;

  return String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR');
}

export type TeacherSubject = 'MEAF' | 'TAP' | 'DP';

export type TeacherLevel = '01' | '02' | '03';

export const TEACHER_LEVELS: readonly TeacherLevel[] = ['01', '02', '03'];

export function normalizeTeacherLevel(level?: string | null): TeacherLevel {
  const clean = String(level || '').trim().padStart(2, '0');
  if (clean === '01' || clean === '02' || clean === '03') {
    return clean;
  }
  return '03';
}

export function canTeacherLevelAssumePost(
  candidateLevel?: string | null,
  targetPost?: string | null
): boolean {
  const cand = Number(normalizeTeacherLevel(candidateLevel));
  const target = Number(normalizeTeacherLevel(targetPost));
  return cand <= target;
}

export function canTeacherReplacePost(
  candidateLevel?: string | null,
  targetPost?: string | null
): boolean {
  const cand = Number(normalizeTeacherLevel(candidateLevel));
  const target = Number(normalizeTeacherLevel(targetPost));
  if (cand === 1) return target >= 1 && target <= 4;
  if (cand === 2) return target >= 2 && target <= 4;
  if (cand === 3 || cand === 4) return target >= 3 && target <= 4;
  return cand <= target;
}

export const DEFAULT_HORAS_AULA_MES = 36;
export const DEFAULT_HORAS_AULA_ANO = 240;

export interface FolhaHourLimits {
  horasAulaMes: number;
  horasAulaAno: number;
  customizado: boolean;
}

const activeFolhaHourLimitsByYear = new Map<number, FolhaHourLimits>();

export function setActiveFolhaHourLimitsMap(
  parametros?: Array<{ ano: number; horasAulaMes?: number | null; horasAulaAno?: number | null }>,
  folhaConfigs?: Array<{ ano: number; horasAulaMes?: number | null; horasAulaAno?: number | null }>
): void {
  activeFolhaHourLimitsByYear.clear();
  if (Array.isArray(folhaConfigs)) {
    for (const cfg of folhaConfigs) {
      const y = Number(cfg?.ano || 0);
      if (!Number.isInteger(y) || y < 2000) continue;
      const m = Number(cfg?.horasAulaMes || 0);
      const a = Number(cfg?.horasAulaAno || 0);
      if (m >= 1 || a >= 1) {
        activeFolhaHourLimitsByYear.set(y, {
          horasAulaMes: m >= 1 ? Math.round(m) : DEFAULT_HORAS_AULA_MES,
          horasAulaAno: a >= 1 ? Math.round(a) : DEFAULT_HORAS_AULA_ANO,
          customizado: true
        });
      }
    }
  }
  if (Array.isArray(parametros)) {
    for (const p of parametros) {
      const y = Number(p?.ano || 0);
      if (!Number.isInteger(y) || y < 2000) continue;
      const m = Number(p?.horasAulaMes || 0);
      const a = Number(p?.horasAulaAno || 0);
      activeFolhaHourLimitsByYear.set(y, {
        horasAulaMes: m >= 1 ? Math.round(m) : DEFAULT_HORAS_AULA_MES,
        horasAulaAno: a >= 1 ? Math.round(a) : DEFAULT_HORAS_AULA_ANO,
        customizado: true
      });
    }
  }
}

export function getActiveFolhaHourLimits(ano?: number | string | null): FolhaHourLimits {
  const parsed =
    typeof ano === 'number'
      ? ano
      : typeof ano === 'string' && /^\d{4}/.test(ano.trim())
      ? Number(ano.trim().slice(0, 4))
      : new Date().getFullYear();
  const targetYear = Number.isInteger(parsed) && parsed >= 2000 ? parsed : new Date().getFullYear();
  const direct = activeFolhaHourLimitsByYear.get(targetYear);
  if (direct) return direct;
  return {
    horasAulaMes: DEFAULT_HORAS_AULA_MES,
    horasAulaAno: DEFAULT_HORAS_AULA_ANO,
    customizado: false
  };
}

export function getAnnualHourThresholds(annualLimit?: number): {
  greenMax: number;
  yellowMax: number;
  orangeMax: number;
  redMin: number;
  nearWarningMin: number;
} {
  const limit = Math.max(1, Math.round(annualLimit ?? getActiveFolhaHourLimits().horasAulaAno));
  if (limit === DEFAULT_HORAS_AULA_ANO) {
    return { greenMax: 190, yellowMax: 230, orangeMax: 239, redMin: 240, nearWarningMin: 220 };
  }
  const orangeMax = Math.max(0, limit - 1);
  const yellowMax = Math.max(0, Math.min(orangeMax, Math.round(limit * (230 / 240))));
  const greenMax = Math.max(0, Math.min(yellowMax, Math.round(limit * (190 / 240))));
  const nearWarningMin = Math.max(0, Math.min(orangeMax, Math.round(limit * (220 / 240))));
  return { greenMax, yellowMax, orangeMax, redMin: limit, nearWarningMin };
}

export function getMonthlyHourThresholds(monthlyLimit?: number): {
  greenMax: number;
  yellowMax: number;
  redMin: number;
} {
  const limit = Math.max(1, Math.round(monthlyLimit ?? getActiveFolhaHourLimits().horasAulaMes));
  if (limit === DEFAULT_HORAS_AULA_MES) {
    return { greenMax: 28, yellowMax: 35, redMin: 36 };
  }
  const yellowMax = Math.max(0, limit - 1);
  const greenMax = Math.max(0, Math.min(yellowMax, Math.round(limit * (28 / 36))));
  return { greenMax, yellowMax, redMin: limit };
}

export function getHourColorClass(hours: number, annualLimit?: number): string {
  const t = getAnnualHourThresholds(annualLimit);
  if (hours <= t.greenMax) return 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30';
  if (hours <= t.yellowMax) return 'text-amber-400 bg-amber-500/15 border-amber-500/30';
  if (hours <= t.orangeMax) return 'text-orange-400 bg-orange-500/15 border-orange-500/30';
  return 'text-rose-400 bg-rose-500/15 border-rose-500/30';
}

export function getAnnualHourColorClass(hours: number, annualLimit?: number): string {
  const t = getAnnualHourThresholds(annualLimit);
  if (hours <= t.greenMax) return 'text-emerald-400';
  if (hours <= t.yellowMax) return 'text-yellow-400';
  if (hours <= t.orangeMax) return 'text-orange-400';
  return 'text-red-400';
}

export function getMonthlyHourColorClass(hours: number, monthlyLimit?: number): string {
  const t = getMonthlyHourThresholds(monthlyLimit);
  if (hours <= t.greenMax) return 'text-emerald-400';
  if (hours <= t.yellowMax) return 'text-yellow-400';
  return 'text-red-400';
}

export function getAllowedPostsForTeacherLevel(level?: string | null): TeacherLevel[] {
  const norm = normalizeTeacherLevel(level);
  const num = Number(norm);
  return TEACHER_LEVELS.filter((p) => Number(p) >= num);
}

export interface UserCourse {
  courseId: string;
  completionDate: string; // YYYY-MM-DD or DD/MM/YYYY
}

export interface User {
  id: string;
  masp: string; // Cleaned numbers only, e.g., "1255748"
  password: string;
  name: string;
  cargo: UserCargo;
  phone: string;
  fotoUrl?: string | null;
  role: UserRole;
  roles?: UserRole[];
  activeRole?: UserRole;
  departmentId: string;
  unitId: string;
  nivelVinculo?: UserOrgBindingLevel;
  canMoveAmmunition: boolean;
  canMoveWeapons: boolean;
  hasSystemAccess: boolean;
  mustChangePassword: boolean;
  managementScope?: 'department' | 'unit';
  courses: UserCourse[];
  isTeacher?: boolean;
  teacherSubject?: TeacherSubject;
  teacherSubjects?: TeacherSubject[];
  teacherLevel?: TeacherLevel;
  professorSigla?: string;
  professor_sigla?: string;
  professorLotacao?: ProfessorLotacao;
  professorAtivoCftp?: boolean;
  professorAtivoItinerante?: boolean;
  professorAtivoCta?: boolean;
  professorDisponivelCftp?: boolean;
  professorDisponivelItinerante?: boolean;
  professorDisponivelCta?: boolean;
  prefiroNaoTrabalharCom?: string[];
  professorConfigPorMateria?: ProfessorSubjectConfigMap;
  horaAulaTotal?: number;
  isCourseCoordinator?: boolean;
  coordinatorSubject?: TeacherSubject;
  canManageFormacaoCourses?: boolean;
  canManageContinuadoCourses?: boolean;
  canCreateAcademyCourses?: boolean;
  canManageCanilAndAnimals?: boolean;
  canRegisterCanilMeds?: boolean;
  canAdministerCanilMeds?: boolean;
  canViewAllCanilReports?: boolean;
  catFuncao?: CatFuncaoUsuario;
  catAeronaveIds?: string[];
  catHabilitacoes?: CatHabilitacaoUsuario[];
  numeroOperador?: string; // 2 dígitos numéricos (Unidade COE)
  ocupacaoEstrategica?: OcupacaoEstrategica | null;
  gerenciarPops?: boolean;
  gerenciarPlantaoEscala?: boolean;
  createdAt: string;
}

export type ProfessorLotacao = 'RMBH' | 'Interior';
export type ProfessorModality = 'cftp' | 'itinerante' | 'cta';

export interface ProfessorSubjectConfig {
  ativoCftp?: boolean;
  ativoItinerante?: boolean;
  ativoCta?: boolean;
  disponivelCftp?: boolean;
  disponivelItinerante?: boolean;
  disponivelCta?: boolean;
  prefiroNaoTrabalharCom?: string[];
  horariosIndisponiveisCftp?: Record<string, string[]>;
  dispostoExcederHonorariosMensais?: boolean;
  dispostoExcederHonorariosAnuais?: boolean;
}

export type ProfessorSubjectConfigMap = Partial<Record<TeacherSubject, ProfessorSubjectConfig>>;

export function getUserTeacherSubjects(user?: Pick<User, 'teacherSubject' | 'teacherSubjects'> | null): TeacherSubject[] {
  if (!user) return [];
  const valid = new Set<TeacherSubject>();
  if (Array.isArray(user.teacherSubjects)) {
    for (const s of user.teacherSubjects) {
      const clean = String(s || '').trim().toUpperCase();
      if (clean === 'MEAF' || clean === 'TAP' || clean === 'DP') {
        valid.add(clean as TeacherSubject);
      }
    }
  }
  const primary = String(user.teacherSubject || '').trim().toUpperCase();
  if (primary === 'MEAF' || primary === 'TAP' || primary === 'DP') {
    valid.add(primary as TeacherSubject);
  }
  return Array.from(valid);
}

export function getProfessorSubjectConfig(
  user?: Pick<
    User,
    | 'professorConfigPorMateria'
    | 'professorAtivoCftp'
    | 'professorAtivoItinerante'
    | 'professorAtivoCta'
    | 'professorDisponivelCftp'
    | 'professorDisponivelItinerante'
    | 'professorDisponivelCta'
    | 'prefiroNaoTrabalharCom'
  > | null,
  subject?: TeacherSubject | string | null
): Required<ProfessorSubjectConfig> {
  const normSubj = String(subject || '').trim().toUpperCase() as TeacherSubject;
  const subCfg =
    normSubj && (normSubj === 'MEAF' || normSubj === 'TAP' || normSubj === 'DP')
      ? user?.professorConfigPorMateria?.[normSubj]
      : undefined;

  const fallbackAnyMonthly =
    subCfg?.dispostoExcederHonorariosMensais !== undefined
      ? Boolean(subCfg.dispostoExcederHonorariosMensais)
      : (['MEAF', 'TAP', 'DP'] as const).some(
          (s) => user?.professorConfigPorMateria?.[s]?.dispostoExcederHonorariosMensais === true
        );
  const fallbackAnyAnnual =
    subCfg?.dispostoExcederHonorariosAnuais !== undefined
      ? Boolean(subCfg.dispostoExcederHonorariosAnuais)
      : (['MEAF', 'TAP', 'DP'] as const).some(
          (s) => user?.professorConfigPorMateria?.[s]?.dispostoExcederHonorariosAnuais === true
        );

  return {
    ativoCftp: subCfg?.ativoCftp !== undefined ? Boolean(subCfg.ativoCftp) : user?.professorAtivoCftp !== false,
    ativoItinerante:
      subCfg?.ativoItinerante !== undefined ? Boolean(subCfg.ativoItinerante) : user?.professorAtivoItinerante !== false,
    ativoCta: subCfg?.ativoCta !== undefined ? Boolean(subCfg.ativoCta) : user?.professorAtivoCta !== false,
    disponivelCftp:
      subCfg?.disponivelCftp !== undefined ? Boolean(subCfg.disponivelCftp) : user?.professorDisponivelCftp !== false,
    disponivelItinerante:
      subCfg?.disponivelItinerante !== undefined
        ? Boolean(subCfg.disponivelItinerante)
        : user?.professorDisponivelItinerante !== false,
    disponivelCta:
      subCfg?.disponivelCta !== undefined ? Boolean(subCfg.disponivelCta) : user?.professorDisponivelCta !== false,
    prefiroNaoTrabalharCom: Array.isArray(subCfg?.prefiroNaoTrabalharCom)
      ? subCfg!.prefiroNaoTrabalharCom!
      : Array.isArray(user?.prefiroNaoTrabalharCom)
      ? user!.prefiroNaoTrabalharCom!
      : [],
    horariosIndisponiveisCftp:
      subCfg?.horariosIndisponiveisCftp &&
      typeof subCfg.horariosIndisponiveisCftp === 'object' &&
      !Array.isArray(subCfg.horariosIndisponiveisCftp)
        ? subCfg.horariosIndisponiveisCftp
        : {},
    dispostoExcederHonorariosMensais: fallbackAnyMonthly,
    dispostoExcederHonorariosAnuais: fallbackAnyAnnual
  };
}

export function isProfessorWillingToExceedMonthlyCap(
  user: User | null | undefined,
  subject?: TeacherSubject | string | null
): boolean {
  return Boolean(getProfessorSubjectConfig(user, subject).dispostoExcederHonorariosMensais);
}

export function isProfessorWillingToExceedAnnualCap(
  user: User | null | undefined,
  subject?: TeacherSubject | string | null
): boolean {
  return Boolean(getProfessorSubjectConfig(user, subject).dispostoExcederHonorariosAnuais);
}

export function isProfessorAvailableForSubject(
  user: User | null | undefined,
  subject: TeacherSubject | string | null | undefined,
  modality: ProfessorModality
): boolean {
  const cfg = getProfessorSubjectConfig(user, subject);
  if (modality === 'cftp') return cfg.disponivelCftp;
  if (modality === 'itinerante') return cfg.disponivelItinerante;
  return cfg.disponivelCta;
}

export function isProfessorAdminActiveForSubject(
  user: User | null | undefined,
  subject: TeacherSubject | string | null | undefined,
  modality: ProfessorModality
): boolean {
  const cfg = getProfessorSubjectConfig(user, subject);
  if (modality === 'cftp') return cfg.ativoCftp;
  if (modality === 'itinerante') return cfg.ativoItinerante;
  return cfg.ativoCta;
}

export function isProfessorEffectivelyActiveForSubject(
  user: User | null | undefined,
  subject: TeacherSubject | string | null | undefined,
  modality: ProfessorModality
): boolean {
  return (
    isProfessorAdminActiveForSubject(user, subject, modality) &&
    isProfessorAvailableForSubject(user, subject, modality)
  );
}

export function getProfessorInactiveReasonForSubject(
  user: User | null | undefined,
  subject: TeacherSubject | string | null | undefined,
  modality: ProfessorModality
): string | null {
  const modLabel = modality === 'cftp' ? 'CFTP' : modality === 'itinerante' ? 'Itinerante' : 'CTA';
  if (!isProfessorAvailableForSubject(user, subject, modality)) {
    return `Inativo (Indisponível p/ ${modLabel})`;
  }
  if (!isProfessorAdminActiveForSubject(user, subject, modality)) {
    return `Inativo em ${String(subject || modLabel).toUpperCase()} (Acadepol)`;
  }
  return null;
}

export function getProfessorPrefiroNaoTrabalharForSubject(
  user: User | null | undefined,
  subject: TeacherSubject | string | null | undefined
): string[] {
  return getProfessorSubjectConfig(user, subject).prefiroNaoTrabalharCom;
}

export function getProfessorHorariosIndisponiveisForCourse(
  user: User | null | undefined,
  subject: TeacherSubject | string | null | undefined,
  cursoId: string | null | undefined
): string[] {
  const map = getProfessorSubjectConfig(user, subject).horariosIndisponiveisCftp || {};
  const result = new Set<string>();
  const cid = String(cursoId || '').trim();
  if (cid && Array.isArray(map[cid])) {
    for (const s of map[cid]) {
      const clean = String(s || '').trim();
      if (clean) result.add(clean);
    }
  }
  if (Array.isArray(map['*'])) {
    for (const s of map['*']) {
      const clean = String(s || '').trim();
      if (clean) result.add(clean);
    }
  }
  return Array.from(result);
}

export type CatFuncaoUsuario = 'Piloto' | 'Copiloto' | 'Operador Aerotático';

export interface CatHabilitacaoUsuario {
  funcao: CatFuncaoUsuario;
  aeronaveIds: string[];
}

export const CAT_FUNCOES_USUARIO: readonly CatFuncaoUsuario[] = [
  'Piloto',
  'Copiloto',
  'Operador Aerotático'
];

export function getUserCatHabilitacoes(
  user?: Pick<User, 'catHabilitacoes' | 'catFuncao' | 'catAeronaveIds'> | null
): CatHabilitacaoUsuario[] {
  if (!user) return [];
  if (Array.isArray(user.catHabilitacoes) && user.catHabilitacoes.length > 0) {
    return user.catHabilitacoes
      .filter(h => h && h.funcao)
      .map(h => ({
        funcao: h.funcao,
        aeronaveIds: Array.isArray(h.aeronaveIds) ? Array.from(new Set(h.aeronaveIds.filter(Boolean))) : []
      }));
  }
  if (user.catFuncao) {
    return [
      {
        funcao: user.catFuncao,
        aeronaveIds: Array.isArray(user.catAeronaveIds)
          ? Array.from(new Set(user.catAeronaveIds.filter(Boolean)))
          : []
      }
    ];
  }
  return [];
}

export function userHasCatFuncaoForAeronave(
  user?: Pick<User, 'catHabilitacoes' | 'catFuncao' | 'catAeronaveIds'> | null,
  funcao?: CatFuncaoUsuario,
  aeronaveId?: string
): boolean {
  if (!user || !funcao) return false;
  const habs = getUserCatHabilitacoes(user);
  const match = habs.find(h => h.funcao === funcao);
  if (!match) return false;
  if (!aeronaveId) return true;
  return match.aeronaveIds.includes(aeronaveId);
}

export type SpecialUnitCanonicalKey = 'COC' | 'CAT' | 'CORE' | 'CAP' | 'COE';

function normalizeSpecialUnitText(value?: string | null): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function isCocUnitName(name?: string | null): boolean {
  const norm = normalizeSpecialUnitText(name);
  if (!norm) return false;
  return (
    norm === 'COC' ||
    /\bCOC\b/.test(norm) ||
    norm.includes('COORDENACAO COM CAES') ||
    norm.includes('OPERACOES COM CAES') ||
    norm.includes('COM CAES') ||
    norm.includes('CANIL')
  );
}

export function isCatUnitName(name?: string | null): boolean {
  const norm = normalizeSpecialUnitText(name);
  if (!norm) return false;
  return (
    norm === 'CAT' ||
    /\bCAT\b/.test(norm) ||
    norm.includes('COORDENACAO AEROTATICA') ||
    norm.includes('AEROTATICA')
  );
}

export function isCoreUnitName(name?: string | null): boolean {
  const norm = normalizeSpecialUnitText(name);
  if (!norm) return false;
  return (
    norm === 'CORE' ||
    /\bCORE\b/.test(norm) ||
    norm.includes('COORDENACAO DE RECURSOS ESPECIAIS') ||
    norm.includes('RECURSOS ESPECIAIS')
  );
}

export function isCapUnitName(name?: string | null): boolean {
  const norm = normalizeSpecialUnitText(name);
  if (!norm) return false;
  return (
    norm === 'CAP' ||
    /\bCAP\b/.test(norm) ||
    norm.includes('COORDENACAO DE APOIO POLICIAL') ||
    norm.includes('APOIO POLICIAL')
  );
}

export function isCoeDepartmentName(codeOrName?: string | null, name?: string | null): boolean {
  const check = (val?: string | null): boolean => {
    const norm = normalizeSpecialUnitText(val);
    if (!norm) return false;
    return (
      norm === 'COE' ||
      /\bCOE\b/.test(norm) ||
      norm.includes('COORDENACAO DE OPERACOES ESTRATEGICAS') ||
      norm.includes('OPERACOES ESTRATEGICAS') ||
      norm.includes('COORDENACAO DE OPERACOES ESPECIAIS') ||
      norm.includes('OPERACOES ESPECIAIS')
    );
  };
  return check(codeOrName) || check(name);
}

export function isCoeUnitName(name?: string | null): boolean {
  return isCoeDepartmentName(name) || isCoreUnitName(name);
}

export function getCanonicalSpecialUnitKey(
  name?: string | null,
  sigla?: string | null
): SpecialUnitCanonicalKey | null {
  const combined = `${name || ''} ${sigla || ''}`.trim();
  if (!combined) return null;
  if (isCocUnitName(combined)) return 'COC';
  if (isCatUnitName(combined)) return 'CAT';
  if (isCoreUnitName(combined)) return 'CORE';
  if (isCapUnitName(combined)) return 'CAP';
  if (isCoeDepartmentName(combined)) return 'COE';
  return null;
}

export function getEquivalentUnitIds(
  targetUnitId: string | null | undefined,
  allUnits: Array<Pick<Unit, 'id' | 'name' | 'sigla' | 'departmentId'>>
): Set<string> {
  const ids = new Set<string>();
  const cleanId = String(targetUnitId || '').trim();
  if (!cleanId) return ids;
  ids.add(cleanId);

  const targetUnit = allUnits.find(u => u.id === cleanId);
  if (!targetUnit) return ids;

  const targetKey = getCanonicalSpecialUnitKey(targetUnit.name, targetUnit.sigla);
  if (!targetKey || targetKey === 'COE') return ids;

  for (const u of allUnits) {
    if (!u.id || u.id === cleanId) continue;
    const uKey = getCanonicalSpecialUnitKey(u.name, u.sigla);
    if (uKey === targetKey) {
      ids.add(u.id);
    }
  }
  return ids;
}

export function matchesUnitOrAlias(
  recordUnitId: string | null | undefined,
  recordUnitName: string | null | undefined,
  targetUnitId: string | null | undefined,
  allUnits: Array<Pick<Unit, 'id' | 'name' | 'sigla' | 'departmentId'>>
): boolean {
  const cleanTarget = String(targetUnitId || '').trim();
  if (!cleanTarget) return true;
  const equivIds = getEquivalentUnitIds(cleanTarget, allUnits);
  const cleanRecId = String(recordUnitId || '').trim();
  if (cleanRecId && equivIds.has(cleanRecId)) return true;

  const targetUnit = allUnits.find(u => u.id === cleanTarget);
  const targetKey = targetUnit ? getCanonicalSpecialUnitKey(targetUnit.name, targetUnit.sigla) : null;
  if (!targetKey || targetKey === 'COE') return false;

  if (cleanRecId) {
    const recUnit = allUnits.find(u => u.id === cleanRecId);
    if (recUnit && getCanonicalSpecialUnitKey(recUnit.name, recUnit.sigla) === targetKey) {
      return true;
    }
  }
  if (recordUnitName && getCanonicalSpecialUnitKey(recordUnitName) === targetKey) {
    return true;
  }
  return false;
}

export function formatCoeLabelForReports(label?: string | null): string {
  const raw = String(label || '').trim();
  if (!raw) return raw;
  const norm = normalizeSpecialUnitText(raw);
  if (
    norm === 'COE' ||
    norm === 'DEPARTAMENTO COE' ||
    norm === 'COORDENACAO DE OPERACOES ESPECIAIS' ||
    norm === 'COORDENACAO DE OPERACOES ESPECIAIS (COE)' ||
    norm === 'COE - COORDENACAO DE OPERACOES ESPECIAIS'
  ) {
    return 'Coordenação de Operações Estratégicas';
  }
  return raw.replace(/\bCOE\b/gi, 'Coordenação de Operações Estratégicas');
}

export interface EquipeUnidadeMembro {
  id?: string;
  equipeId: string;
  unitId: string;
  userId: string;
  isExterno: boolean;
  userName?: string;
  userMasp?: string;
  userCargo?: string;
  userOriginUnitId?: string;
  userOriginUnitName?: string;
  numeroOperador?: string;
  createdAt?: string;
}

export type EquipeEscalaTipo = 'ESCALA_EQUIPES' | 'ESCALA_INDIVIDUAL';
export type EquipeTipoCadastro = 'EQUIPE' | 'SETOR';
export type EquipeTipoNome = 'FONETICO' | 'COMPLETO_ABREVIACAO';

export interface EquipeSubequipe {
  id: string;
  nome: string;
  abreviacao: string;
  membroUserIds: string[];
}

export interface EquipeUnidade {
  id: string;
  nome: string;
  tipo?: EquipeTipoCadastro;
  tipoNome?: EquipeTipoNome | null;
  setorPaiId?: string | null;
  setorPaiNome?: string;
  abreviacao?: string;
  concorreEscala?: boolean;
  escalaTipo?: EquipeEscalaTipo;
  subequipes?: EquipeSubequipe[];
  substitutoUserId?: string | null;
  unitId: string;
  departmentId?: string;
  ativa?: boolean;
  ordemExibicao?: number;
  criadoPorId?: string;
  criadoPorNome?: string;
  chefeEquipeId?: string | null;
  chefeEquipeNome?: string;
  segundoChefeEquipeId?: string | null;
  segundoChefeEquipeNome?: string;
  membros: EquipeUnidadeMembro[];
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Retorna o nome oficial de citação de uma Equipe/Setor.
 * Quando a equipe é configurada como "Nome completo com abreviação" (COMPLETO_ABREVIACAO),
 * sempre que ela for citada no sistema deve ser exibida pela sua abreviação.
 */
export function getEquipeCitationName(
  eq?: Pick<EquipeUnidade, 'nome' | 'abreviacao' | 'tipoNome'> | null
): string {
  if (!eq) return '';
  if (eq.tipoNome === 'COMPLETO_ABREVIACAO' && eq.abreviacao && eq.abreviacao.trim()) {
    return eq.abreviacao.trim();
  }
  return (eq.nome || '').trim();
}

export type FeriasTipo = 'REGULAMENTAR' | 'PREMIO';
export type FeriasStatusAprovacao = 'PREVISAO' | 'APROVADA';
export type FeriasOrigem = 'INDIVIDUAL' | 'COLETIVA';

export interface UsuarioFerias {
  id: string;
  userId: string;
  userName?: string;
  unitId?: string;
  departmentId?: string;
  tipo: FeriasTipo;
  anoReferencia: number;
  dataInicio: string; // YYYY-MM-DD (dia de saída)
  dataRetorno: string; // YYYY-MM-DD (dia de retorno)
  diasUteis: number; // usado para REGULAMENTAR (até 25/ano)
  diasCorridos: number; // usado para PREMIO (15 ou 30 corridos) ou total corrido
  observacao?: string;
  statusAprovacao?: FeriasStatusAprovacao;
  aprovadoPorId?: string;
  aprovadoPorNome?: string;
  aprovadoEm?: string;
  origem?: FeriasOrigem;
  loteColetivaId?: string;
  criadoPorId?: string;
  criadoPorNome?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface UsuarioFeriasColetivaRegistro {
  id: string;
  loteId: string;
  anoReferencia: number;
  unitId: string;
  departmentId?: string;
  userId?: string;
  feriasId?: string;
  masp: string;
  carreiraSigla: string;
  nomeUsuario: string;
  ordemPeriodo: number;
  dataInicio: string;
  dataRetorno: string;
  diasUteis: number;
  diasCorridos: number;
  arquivoOrigem?: string;
  importadoPorId?: string;
  importadoPorNome?: string;
  dataImportacao?: string;
}

export interface UsuarioAfastamento {
  id: string;
  userId: string;
  userName?: string;
  unitId?: string;
  departmentId?: string;
  dataInicio: string; // YYYY-MM-DD
  dataFim?: string | null; // YYYY-MM-DD ou null (indeterminado)
  motivo: string; // até 200 caracteres
  exibirNaEscala: boolean;
  podeParticiparPlantaoPatrimonial?: boolean;
  ativo: boolean;
  criadoPorId?: string;
  criadoPorNome?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PlantaoBinomio {
  id: string;
  userIds: [string, string];
}

export interface PlantaoGrupoLivre {
  id: string;
  nome?: string; // Nome da equipe fonética (ex: Alfa, Bravo, Charlie) quando modoExibicao === 'EQUIPES'
  userIds: string[]; // 1, 2, 3 ou mais usuários concorrendo juntos no mesmo plantão
}

export type PlantaoEscalaModoExibicao = 'USUARIOS' | 'EQUIPES';

export type PlantaoRemanejamentoOrigem = 'AUTO_DESIGNADO' | 'SUGERIDO_ACEITO' | 'MANUAL';

export interface PlantaoRemanejamentoFerias {
  id: string;
  feriasId: string;
  vacationUserId: string;
  targetCompetitorId: string;
  donorUserId: string;
  donorCompetitorId: string;
  dataInicio: string; // YYYY-MM-DD
  dataRetorno: string; // YYYY-MM-DD
  origem: PlantaoRemanejamentoOrigem;
  retornoConfirmado?: boolean;
  revertidoSemSubstituto?: boolean;
  motivo?: string;
}

export interface PlantaoEscalaConfig {
  id: string;
  unitId: string;
  unitName?: string;
  departmentId?: string;
  nome: string;
  tipoEscala: EquipeEscalaTipo;
  equipeUnicaId?: string | null;
  substitutoUserId?: string | null;
  binomios?: PlantaoBinomio[];
  modoExibicao?: PlantaoEscalaModoExibicao;
  gruposLivres?: PlantaoGrupoLivre[];
  nomesEscalaPorUsuario?: Record<string, string>;
  remanejamentosFerias?: PlantaoRemanejamentoFerias[];
  dataInicio: string; // YYYY-MM-DD
  horaInicioDiurno: string; // HH:mm (default 07:00)
  horaInicioNoturno: string; // HH:mm (default 19:00)
  competidorInicioId: string;
  ordemCompetidores: string[];
  criadoPorId?: string;
  criadoPorNome?: string;
  createdAt?: string;
  updatedAt?: string;
}

export const DEFAULT_SYSTEM_LOGO = '/assets/aistudio/Distintivo_da_Pol_cia_Civil_de_Minas_Gerais_15bab05c.png';

export type DepartmentStructureType = 'PADRAO' | 'REGIONAL' | 'DIVISAO' | 'COORDENACAO';
export type UnitOrgType = 'UNIDADE' | 'REGIONAL' | 'DIVISAO' | 'SEDE_COORDENADORIA' | 'COORDENACAO' | 'DEPARTAMENTO';
export type UserOrgBindingLevel = 'DEPARTAMENTO' | 'REGIONAL' | 'DIVISAO' | 'SEDE_COORDENADORIA' | 'COORDENACAO' | 'UNIDADE';

export const BRAZILIAN_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
  'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
  'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'
] as const;

export type TipoPlantao = 'PATRIMONIAL' | 'OPERACIONAL';

export function getTipoPlantaoLabel(tipo?: TipoPlantao | string | null): string {
  switch (String(tipo || '').toUpperCase()) {
    case 'PATRIMONIAL':
      return 'Patrimonial';
    case 'OPERACIONAL':
      return 'Operacional';
    default:
      return '';
  }
}

export interface Department {
  id: string;
  name: string;
  code: string;
  logoUrl?: string;
  cidade?: string;
  estado?: string;
  tipoEstrutura?: DepartmentStructureType;
  possuiAeronaves?: boolean;
  possuiCanil?: boolean;
  possuiPlantao?: boolean;
  tipoPlantao?: TipoPlantao | null;
  chefeDepartamentoId?: string | null;
  chefeDepartamentoNome?: string;
  coordenadorId?: string | null;
  coordenadorNome?: string;
  subcoordenadorId?: string | null;
  subcoordenadorNome?: string;
  coordenadorOperacionalId?: string | null;
  coordenadorOperacionalNome?: string;
  coordenadorAdministrativoId?: string | null;
  coordenadorAdministrativoNome?: string;
  inspetorId?: string | null;
  inspetorNome?: string;
  createdAt: string;
}

export interface Unit {
  id: string;
  name: string;
  departmentId: string;
  logoUrl?: string;
  tipoUnidade?: UnitOrgType;
  parentUnitId?: string | null;
  sigla?: string;
  endereco?: string;
  cidade?: string;
  estado?: string;
  lat?: number | null;
  lng?: number | null;
  possuiAeronaves?: boolean;
  possuiCanil?: boolean;
  possuiPlantao?: boolean;
  tipoPlantao?: TipoPlantao | null;
  ordemExibicao?: number;
  delegadoTitularId?: string | null;
  delegadoTitularNome?: string;
  subinspetorId?: string | null;
  subinspetorNome?: string;
  coordenadorId?: string | null;
  coordenadorNome?: string;
  subcoordenadorId?: string | null;
  subcoordenadorNome?: string;
  createdAt: string;
}

export function compareUnitsByDisplayOrder(
  a: Pick<Unit, 'name' | 'departmentId' | 'ordemExibicao'>,
  b: Pick<Unit, 'name' | 'departmentId' | 'ordemExibicao'>,
  departments?: Department[]
): number {
  if (departments && departments.length > 0 && a.departmentId !== b.departmentId) {
    const deptA = departments.find((d) => d.id === a.departmentId)?.name || '';
    const deptB = departments.find((d) => d.id === b.departmentId)?.name || '';
    const deptCmp = deptA.localeCompare(deptB, 'pt-BR');
    if (deptCmp !== 0) return deptCmp;
  }
  const rawA = Number(a.ordemExibicao ?? 0);
  const rawB = Number(b.ordemExibicao ?? 0);
  const ordA = rawA > 0 ? rawA : Number.MAX_SAFE_INTEGER;
  const ordB = rawB > 0 ? rawB : Number.MAX_SAFE_INTEGER;
  if (ordA !== ordB) return ordA - ordB;
  return (a.name || '').localeCompare(b.name || '', 'pt-BR');
}

export function getDeptStructureLabel(tipo?: DepartmentStructureType | string | null): string {
  switch (String(tipo || '').toUpperCase()) {
    case 'REGIONAL':
      return 'Regional';
    case 'DIVISAO':
      return 'Divisão';
    case 'COORDENACAO':
      return 'Coordenação';
    default:
      return 'Padrão';
  }
}

export function getUnitOrgTypeLabel(tipo?: UnitOrgType | string | null): string {
  switch (String(tipo || '').toUpperCase()) {
    case 'REGIONAL':
      return 'Regional';
    case 'DIVISAO':
      return 'Divisão';
    case 'SEDE_COORDENADORIA':
      return 'Sede da Coordenadoria';
    case 'COORDENACAO':
      return 'Coordenação';
    case 'DEPARTAMENTO':
      return 'Departamento';
    default:
      return 'Unidade';
  }
}

export function getUnitDisplayName(unit?: Unit | null): string {
  if (!unit) return '';
  const name = String(unit.name || '').trim();
  const sigla = String(unit.sigla || '').trim();
  if (!sigla) return name;
  if (name.toUpperCase() === sigla.toUpperCase()) return name;
  if (name.toUpperCase().includes(`(${sigla.toUpperCase()})`)) return name;
  return `${name} (${sigla})`;
}

/**
 * Determina se uma Regional, Divisão, Sede da Coordenadoria, Coordenação ou Unidade pode cadastrar aeronaves:
 * - Compatibilidade retroativa: unidade/coordenação CAT sempre permite.
 * - O Departamento / Coordenadoria / Academia de Polícia deve informar que possui unidade contendo aeronaves (possuiAeronaves = true).
 * - A própria unidade/estrutura deve estar marcada com possuiAeronaves = true.
 */
export function canOrgNodeHaveAircraft(unit?: Unit | null, department?: Department | null): boolean {
  if (!unit) return false;
  if (isCatUnitName(unit.name) || isCatUnitName(unit.sigla)) return true;
  if (!department?.possuiAeronaves) return false;
  return Boolean(unit.possuiAeronaves);
}

/**
 * Determina se uma Regional, Divisão, Sede da Coordenadoria, Coordenação ou Unidade possui Canil (módulo Canil + relatórios/aba Animais padrão COC):
 * - Compatibilidade retroativa: unidade/coordenação COC / Coordenação Com Cães sempre possui canil.
 * - O Departamento / Coordenadoria / Academia de Polícia deve informar que possui unidade contendo canil (possuiCanil = true).
 * - A própria unidade/estrutura deve estar marcada com possuiCanil = true.
 */
export function canOrgNodeHaveCanil(unit?: Unit | null, department?: Department | null): boolean {
  if (!unit) return false;
  if (isCocUnitName(unit.name) || isCocUnitName(unit.sigla)) return true;
  if (!department?.possuiCanil) return false;
  return Boolean(unit.possuiCanil);
}

/**
 * Verifica se o usuário possui privilégio explícito de sistema para acessar o módulo CANIL
 * (Geral, Operador Canino, privilégios diretos de Canil ou gestão departamental em departamento com canil).
 */
export function hasExplicitCanilSystemPrivilege(user?: User | null): boolean {
  if (!user) return false;
  const role = user.activeRole || user.role;
  const allRoles = new Set<string>([role, ...(user.roles || [])].filter(Boolean));
  if (allRoles.has('Geral') || allRoles.has('operador_canino')) return true;
  if (user.canManageCanilAndAnimals || user.canRegisterCanilMeds || user.canAdministerCanilMeds) {
    return true;
  }
  return false;
}

/**
 * Determina se uma unidade/estrutura possui plantão ativo configurado (Patrimonial ou Operacional).
 */
export function canOrgNodeHavePlantao(unit?: Unit | null): boolean {
  if (!unit || !unit.possuiPlantao) return false;
  return unit.tipoPlantao === 'PATRIMONIAL' || unit.tipoPlantao === 'OPERACIONAL';
}

/**
 * Verifica se o usuário possui vínculo departamental com ABRANGÊNCIA DE MOVIMENTAÇÃO E GESTÃO
 * abrangendo o departamento e todas as unidades vinculadas.
 */
function hasDepartmentWideCanilScope(user?: User | null, departmentId?: string | null): boolean {
  if (!user || !departmentId || !user.departmentId) return false;
  if (user.departmentId !== departmentId) return false;
  if (user.managementScope !== 'department') return false;
  const role = user.activeRole || user.role;
  const isDeptManagerRole =
    role === 'Administrador' || (role as string) === 'Administrativo' || role === 'Armeiro';
  return isDeptManagerRole || hasExplicitCanilSystemPrivilege(user);
}

/**
 * Determina se o usuário pode visualizar uma unidade com cães/canil específica.
 * Regras (estritas):
 * - Geral (acesso global do sistema);
 * - Usuário vinculado diretamente à unidade (user.unitId) ou membro/chefe de equipe nessa unidade (externalUnitIds);
 * - Usuário vinculado ao departamento com permissão de gestão/canil E ABRANGÊNCIA DE MOVIMENTAÇÃO E GESTÃO
 *   definida como departamento e todas as unidades vinculadas (managementScope === 'department').
 */
export function canUserSeeCanilUnit(
  user?: User | null,
  unit?: Unit | null,
  departments?: Department[],
  externalUnitIds?: Set<string>
): boolean {
  if (!user || !unit) return false;
  const dept = Array.isArray(departments)
    ? departments.find(d => d.id === unit.departmentId) || null
    : null;
  if (!canOrgNodeHaveCanil(unit, dept)) return true;

  const role = user.activeRole || user.role;
  if (role === 'Geral') return true;
  if (user.unitId && user.unitId === unit.id) return true;
  if (externalUnitIds && externalUnitIds.has(unit.id)) return true;
  if (hasDepartmentWideCanilScope(user, unit.departmentId)) return true;

  return false;
}

/**
 * Determina se o módulo CANIL ('veterinario') deve ficar visível para o usuário.
 */
export function canUserAccessCanil(
  user?: User | null,
  units?: Unit[],
  departments?: Department[],
  externalUnitIds?: Set<string>
): boolean {
  if (!user) return false;
  const role = user.activeRole || user.role;
  if (role === 'Geral') return true;

  const unitList = Array.isArray(units) ? units : [];
  const deptList = Array.isArray(departments) ? departments : [];
  const deptById = new Map(deptList.map(d => [d.id, d]));

  const ownUnit = unitList.find(u => u.id === user.unitId);
  if (ownUnit && canOrgNodeHaveCanil(ownUnit, deptById.get(ownUnit.departmentId) || null)) {
    return true;
  }

  if (externalUnitIds && externalUnitIds.size > 0) {
    for (const extId of externalUnitIds) {
      const extUnit = unitList.find(u => u.id === extId);
      if (extUnit && canOrgNodeHaveCanil(extUnit, deptById.get(extUnit.departmentId) || null)) {
        return true;
      }
    }
  }

  if (hasDepartmentWideCanilScope(user, user.departmentId)) {
    const userDept = deptById.get(user.departmentId || '');
    const deptHasCanilUnit = unitList.some(
      u => u.departmentId === user.departmentId && canOrgNodeHaveCanil(u, userDept || null)
    );
    if (deptHasCanilUnit || Boolean(userDept?.possuiCanil)) {
      return true;
    }
  }

  return false;
}

/**
 * Determina se o módulo 'relatorio-plantao' deve ficar visível para o usuário.
 * - Perfil Geral: sempre mantém acesso ao módulo (com seleção apenas de unidades com plantão).
 * - Demais usuários: somente se alguma unidade à qual estão vinculados possuir plantão
 *   configurado (Patrimonial ou Operacional) e for visível pelas regras de Canil.
 */
export function canUserAccessRelatorioPlantao(
  user?: User | null,
  units?: Unit[],
  departments?: Department[],
  externalUnitIds?: Set<string>
): boolean {
  if (!user) return false;
  const role = user.activeRole || user.role;
  if (role === 'Geral') return true;

  const unitList = Array.isArray(units) ? units : [];
  if (unitList.length === 0) return false;

  const isDeptScoped =
    role === 'Administrador' ||
    (role as string) === 'Administrativo' ||
    ((role === 'Armeiro' || role === 'Explosivista') && user.managementScope === 'department');

  const candidateIds = new Set<string>();
  if (isDeptScoped && user.departmentId) {
    for (const u of unitList) {
      if (u.departmentId === user.departmentId) candidateIds.add(u.id);
    }
  } else if (user.unitId) {
    candidateIds.add(user.unitId);
  }
  if (externalUnitIds && externalUnitIds.size > 0) {
    for (const extId of externalUnitIds) {
      if (extId) candidateIds.add(extId);
    }
  }

  for (const id of candidateIds) {
    const unit = unitList.find(u => u.id === id);
    if (!unit) continue;
    if (!canOrgNodeHavePlantao(unit)) continue;
    if (!canUserSeeCanilUnit(user, unit, departments, externalUnitIds)) continue;
    return true;
  }

  return false;
}

/**
 * Retorna a logo a ser exibida seguindo a hierarquia do sistema:
 * 1. Logo da Unidade (caso cadastrada)
 * 2. Logo da Regional/Divisão pai (caso exista)
 * 3. Logo do Departamento (caso a unidade não tenha logo)
 * 4. Logo Padrão (Distintivo PCMG, caso o departamento não tenha logo)
 */
export function getSystemLogo(
  unit?: Unit | null,
  department?: Department | null,
  parentUnit?: Unit | null
): string {
  if (unit?.logoUrl && unit.logoUrl.trim()) {
    return unit.logoUrl.trim();
  }
  if (parentUnit?.logoUrl && parentUnit.logoUrl.trim()) {
    return parentUnit.logoUrl.trim();
  }
  if (department?.logoUrl && department.logoUrl.trim()) {
    return department.logoUrl.trim();
  }
  return DEFAULT_SYSTEM_LOGO;
}

export interface AvailableWeaponType {
  id: string;
  name: string; // e.g. "Pistola", "Fuzil", "Espingarda"
  models: string[]; // e.g. ["PT100", "TS9", "G22"]
  createdAt?: string;
}

export interface Course {
  id: string;
  name: string; // e.g., "Operador de fuzil"
  allowedWeaponTypes?: string[]; // e.g., ["Pistola", "Fuzil"]
  allowedModels: string[]; // e.g., ["T4", "IA2"]
  allowedCalibers: string[]; // e.g., ["5,56x45mm"]
  shotsPerStudent?: number; // e.g., 50
  shotsPerWeaponType?: Record<string, number>; // e.g., { "Pistola": 50, "Fuzil": 100 }
  departmentId?: string;
  createdAt: string;
}

export type VaultSpaceType = 'ARMAS' | 'MUNIÇÕES' | 'EXPLOSIVOS' | 'MATERIAIS';

export interface VaultSpace {
  id: string;
  code: string; // e.g., "A1-G1", "C1-L1", "PAIOL-01", "MAT-01"
  type: VaultSpaceType;
  descricaoCurta?: string; // Descrição curta do material armazenado (para cofres de materiais)
  departmentId: string;
  unitId: string;
  createdAt: string;
}

export interface Caliber {
  id: string;
  name: string; // e.g., "5,56x45mm", ".40 S&W", "9x19mm"
  fabricante?: string; // Fabricante (ex: CBC, Magtech, Federal, etc.)
  tipo?: string; // Tipo de Munição (ex: Treino, Operacional, Expansiva)
  peso?: string; // Peso do Projétil (ex: 115 gr, 124 gr, 147 gr)
  createdAt: string;
}

export function formatCaliberDisplay(
  caliber?: {
    name?: string | null;
    caliberName?: string | null;
    tipo?: string | null;
    tipoMunicao?: string | null;
    peso?: string | null;
    pesoMunicao?: string | null;
  } | null
): string {
  if (!caliber) return '';
  const name = (caliber.name || caliber.caliberName || '').trim();
  const tipo = (caliber.tipo ?? caliber.tipoMunicao ?? '').trim();
  const peso = (caliber.peso ?? caliber.pesoMunicao ?? '').trim();

  const hasSegment = (base: string, seg: string): boolean => {
    if (!base || !seg) return false;
    const normBase = ` ${base.toLowerCase().replace(/\s+/g, ' ')} `;
    const normSeg = ` ${seg.toLowerCase().replace(/\s+/g, ' ')} `;
    return normBase.includes(normSeg);
  };

  const parts: string[] = [];
  if (name) parts.push(name);
  if (tipo && !hasSegment(name, tipo)) parts.push(tipo);
  if (peso && !hasSegment(name, peso) && !hasSegment(tipo, peso)) parts.push(peso);
  return parts.join(' ').trim();
}

export interface AmmunitionStock {
  id: string;
  caliberId: string;
  vaultSpaceId: string;
  unitId: string;
  departmentId: string;
  quantity: number;
  fabricante?: string;
  tipoMunicao?: string;
  pesoMunicao?: string;
  loteMunicao?: string;
  anoFabricacao?: number | string;
  destinacao?: string;
  additionalInfo?: string;
  observacao?: string;
  observacaoEstoqueMunicao?: string;
}

export type AmmoMovementType = 'Entrada' | 'Saída';

export interface AmmunitionMovement {
  id: string;
  type: AmmoMovementType;
  caliberId: string;
  quantity: number;
  vaultSpaceId: string;
  unitId: string;
  departmentId: string;
  recipientOrReason: string; // "Curso ou Teste" | "Treinamento" | "Substituição" | "Abastecimento do Cofre" | etc.
  fabricante?: string;
  tipoMunicao?: string;
  pesoMunicao?: string;
  loteMunicao?: string;
  anoFabricacao?: number | string;
  destinacao?: string;
  responsibleType?: 'SISTEMA' | 'FORA_DO_SISTEMA';
  responsibleUserId?: string;
  responsibleName?: string;
  responsibleMasp?: string;
  observation?: string;
  observacao?: string;
  observacaoEstoqueMunicao?: string;
  stockObservation?: string;
  returnedQuantity?: number;
  returnedAt?: string;
  returnedByUserName?: string;
  userId: string;
  userName: string;
  createdAt: string;
}

export type WeaponStatus = 'No Cofre' | 'Em Trânsito' | 'Pendente de Recibo' | 'EM MANUTENÇÃO' | 'Em Manutenção' | 'Manutenção' | 'Em Aula' | 'Acautelada' | 'Com o Policial' | 'Cautela Pendente';

export const WEAPON_ACCESSORY_OPTIONS = [
  'Bandoleira',
  'Reddot',
  'LPVO',
  'Holográfica',
  'Supressor',
  'Bipé'
] as const;

export type WeaponAccessoryType = typeof WEAPON_ACCESSORY_OPTIONS[number];

export interface Weapon {
  id: string;
  type: string; // Fuzil, Pistola, Submetralhadora, Espingarda
  serialNumber: string; // e.g. EKG-5486
  patrimonio?: string | null; // Máx. 12 caracteres, penúltimo caractere '-'
  detalhes?: string | null; // Máx. 200 caracteres
  possuiAcessorios?: boolean;
  acessorios?: WeaponAccessoryType[];
  manufacturer: string; // e.g. Taurus, Imbel
  model: string; // e.g. T4, PT92
  caliber: string; // e.g. 5,56x45mm
  magazineQuantity: number;
  departmentId: string;
  unitId: string;
  vaultSpaceId: string;
  status: WeaponStatus;
  lastMaintenanceDate?: string;
  lastMaintenanceResponsible?: string;
  maintenanceLocationType?: 'UNIDADE' | 'FORA_DA_UNIDADE';
  maintenanceLocation?: string;
  maintenanceReason?: string;
  maintenanceSentDate?: string;
  currentMovementId?: string;
  shotCount?: number; // Quantidade de disparos/tiros efetuados pela arma
  previousVaultSpaceId?: string; // Cofre onde a arma ficava antes de ir para manutenção
  locationNote?: string | null; // Observação de localização / cautela / em aula (turma e professores)
  createdAt: string;
}

export interface WeaponMaintenance {
  id: string;
  weaponId: string;
  serialNumber: string;
  type: 'Interna' | 'Externa';
  sentDate: string;
  sentArmorerId?: string;
  sentArmorerName: string;
  sentDescription: string;
  shotCountAtMaintenance: number;
  status: 'EM_ANDAMENTO' | 'CONCLUIDA';
  workshopName?: string;
  workshopCep?: string;
  workshopStreet?: string;
  workshopNumber?: string;
  workshopComplement?: string;
  workshopNeighborhood?: string;
  workshopCity?: string;
  workshopState?: string;
  workshopArmorerName?: string;
  workshopCredenciamentoPf?: string;
  returnDate?: string;
  returnArmorerId?: string;
  returnArmorerName?: string;
  returnServiceDescription?: string;
  originalVaultSpaceId?: string;
  createdAt: string;
}

export interface ExternalWorkshop {
  id: string;
  name: string;
  cep?: string;
  street?: string;
  number?: string;
  complement?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  phone?: string;
  contact?: string;
  responsibleArmorer?: string; // Nome do armeiro responsável
  credenciamentoPf?: string;   // Credenciamento da Polícia Federal (PF)
  createdAt?: string;
}

export interface WeaponShotRecord {
  id: string;
  weaponId: string;
  serialNumber: string;
  shotCount: number;
  reason: string;
  officerName: string;
  officerMasp?: string;
  totalShotsAfter: number;
  createdAt: string;
}

export interface WeaponCustodyMovement {
  id: string;
  weaponId: string;
  weaponName: string;
  weaponSerialNumber: string;
  custodyUserName: string;
  authorizerUserName: string;
  exitDate: string;
  returnDate?: string | null;
  shotsFired: number;
}

export type MovementStatus = 
  | 'Pendente Aprovação' 
  | 'Em Trânsito' 
  | 'Pendente Recibo' 
  | 'Concluído' 
  | 'Rejeitado';

export interface Movement {
  id: string;
  weaponId: string;
  weaponSerialNumber: string;
  weaponModel: string;
  weaponType: string;
  departmentId: string;
  unitId: string;
  requesterId: string;
  requesterName: string;
  requesterMasp: string;
  ammunitionCount: number;
  magazineCount: number;
  caliber: string;
  status: MovementStatus;
  
  // Withdrawal info
  withdrawalVaultSpaceId: string;
  approvedByUserId?: string;
  approvedByUserName?: string;
  approvalDate?: string;

  // Return info
  returnVaultSpaceId?: string;
  returningAmmunitionCount?: number;
  returningMagazineCount?: number;
  divergenceJustification?: string;
  
  // Confirmation info
  receiptConfirmedByUserId?: string;
  receiptConfirmedByUserName?: string;
  receiptDate?: string;

  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  userMasp: string;
  userRole: UserRole;
  module: 'Unidade' | 'Usuários' | 'Cofre' | 'Munições' | 'Armas' | 'Movimentações' | 'Perfil' | 'Login' | 'Cursos';
  action: 'Criar' | 'Editar' | 'Excluir' | 'Aprovar' | 'Solicitar' | 'Devolver' | 'Confirmar Recibo' | 'Login' | 'Alterar Senha' | 'Rejeitar';
  details: string;
  ipAddress: string;
}

// Academia de Policia Cursos & Movimentacao Interfaces
export type AcademyCourseType = 'Formação' | 'Ensino Continuado';
export type AcademyCareer = 'Delegado' | 'Médico Legista' | 'Perito' | 'Investigador' | 'Escrivão';

export type LessonEnvironment = 'SALA_DE_AULA' | 'ESTANDE';
export type LessonRangeActivityType = 'MANEJO' | 'TIRO';
export type LessonExamType = 'NENHUMA' | 'PROVA_TIRO' | 'RECUPERACAO';
export type LessonExamTimeRule = 'ABAIXO' | 'ACIMA';

export interface LessonExamShotSpec {
  numeroTiro: number;
  notaMinima: number;
  notaMaxima: number;
  tempoSegundos: number;
  tempoRegra: LessonExamTimeRule;
}

export interface CftpLessonWeapon {
  id: string;
  tipoArma: string;
  calibre: string;
  modelo: string;
  criadoPorId?: string | null;
  criadoPorNome?: string | null;
  createdAt?: string;
}

export type LessonContentClassification = 'TEORICA' | 'MANEJO' | 'TIRO';

export interface LessonPlanWeaponSpec {
  weaponId?: string;
  catalogId?: string;
  weaponType: string;
  weaponManufacturer?: string;
  weaponModel: string;
  caliberName: string;
  label: string;
  departmentId?: string;
  unitId?: string;
}

export interface LessonPlanItem {
  lessonNumber: number;
  name?: string;
  title?: string;
  environment?: LessonEnvironment;
  classification?: LessonContentClassification;
  rangeActivityType?: LessonRangeActivityType | null;
  weapons?: LessonPlanWeaponSpec[];
  weaponCatalogId?: string;
  weaponType?: string;
  weaponModel?: string;
  weaponUsed?: string;
  content?: string;
  description?: string;
  studentsCount?: number;
  shotsPerStudent: number;
  caliberId?: string;
  caliberName: string;
  instructorShots?: number;
  totalShots?: number;
  avaliacaoTipo?: LessonExamType | null;
  notaMaximaProva?: number | null;
  notaMinimaAprovacao?: number | null;
  provaQtdTiros?: number | null;
  provaTirosConfig?: LessonExamShotSpec[] | null;
}

export interface MeafWeaponCatalogItem {
  weaponId: string;
  tipoArma: string;
  fabricante: string;
  modelo: string;
  calibre: string;
  fullName: string;
  displayLabel: string;
  departmentId: string;
  departmentName: string;
  unitId: string;
  unitName: string;
  vaultQuantity: number;
}

export interface ScheduleWeaponMatchResult {
  mention: string;
  status: 'MATCHED' | 'AMBIGUOUS' | 'NOT_FOUND';
  selectedWeapon: MeafWeaponCatalogItem | null;
  candidates: Array<MeafWeaponCatalogItem & { score: number }>;
  reason: string;
}

export interface AiParsedScheduleLesson {
  lessonNumber: number;
  name: string;
  title: string;
  environment: LessonEnvironment;
  classification: LessonContentClassification;
  description: string;
  weaponMentions: string[];
  weaponMatches: ScheduleWeaponMatchResult[];
  shotsPerStudent: number | null;
  instructorShots: number | null;
  studentsCount: number | null;
  totalShots: number | null;
  rawTotalShotsMentioned: number | null;
  ammoIsTotalOnly: boolean;
  hasExplicitAmmoMention: boolean;
  aiNotes?: string;
}

export interface AiScheduleAnalysisResponse {
  pagesDetected: number;
  modelUsed: string;
  suggestedPlanName: string;
  suggestedYear: string;
  suggestedCareers: string[];
  suggestedStudentsCount: number | null;
  meafWeapons: MeafWeaponCatalogItem[];
  lessons: AiParsedScheduleLesson[];
}

export interface LessonPlan {
  id: string;
  name: string;
  subject?: 'MEAF' | 'TAP' | 'DP' | string;
  effectiveDate?: string; // AAAA (Ano Vigente) ou legado AAAA-MM-DD
  turmaCode?: string;
  career: AcademyCareer | string;
  careers?: string[];
  year: number;
  type: 'curso de formação' | 'curso ensino continuado';
  lessonCount: number;
  lessonsData: LessonPlanItem[];
  departmentId?: string;
  unitId?: string;
  createdById?: string;
  createdByName?: string;
  createdAt: string;
}

export interface AcademyLessonPlan {
  lessonNumber: number;
  title: string;
  materialsDescription: string;
  suggestedTeachersCount: number;
}

export const CFTP_CAREERS_LIST = [
  'Delegado de Polícia',
  'Perito',
  'Médico Legista',
  'Escrivão de Polícia',
  'Investigador de Polícia',
  'Oficial Investigador de Polícia'
] as const;

export type CftpCareer = typeof CFTP_CAREERS_LIST[number];

export type CftpAdequacaoStatus =
  | 'MANTIDA'
  | 'ANTECIPADA'
  | 'ADIADA'
  | 'REPROGRAMADA'
  | 'ALTERADA_MANUALMENTE'
  | 'CONFLITO_PENDENTE';

export type CftpAdequacaoModalidade = 'TIRO' | 'MANEJO';

export interface CftpModuleScheduleRow {
  id?: string;
  data: string;
  horario: string;
  turma: string;
  sigla: string;
  disciplina: string;
  sala: string;
  // Campos de adequação automática / manual do estande de tiro (MEAF)
  aulaOriginalNum?: number | null;
  aulaEfetivaNum?: number | null;
  atividadeOriginal?: string | null;
  modalidadeOriginal?: CftpAdequacaoModalidade | null;
  armamentoOriginal?: string | null;
  atividadeEfetiva?: string | null;
  modalidadeEfetiva?: CftpAdequacaoModalidade | null;
  armamentoEfetivo?: string | null;
  statusAdequacao?: CftpAdequacaoStatus;
  adequacaoManual?: boolean;
  aprovadoAdmin?: number; // 0 = pendente/automática, 1 = aprovada, -1 = rejeitada
  motivoAdequacao?: string | null;
  compensacaoRefData?: string | null;
  compensacaoRefHorario?: string | null;
  compensacaoRefAulaNum?: number | null;
  aulaConjunta?: boolean;
  aulaConjuntaGrupo?: string | null;
  aulaConjuntaMarcadoPorId?: string | null;
  aulaConjuntaMarcadoPorNome?: string | null;
  adequacaoOrigemCursoId?: string | null;
  moduloOrigemAula?: string | null;
  professoresEscalados?: Array<{
    posto: '01' | '02' | '03' | '04';
    id?: string;
    nome: string;
    sigla?: string;
    lotacao?: ProfessorLotacao;
  }>;
}

export interface CftpAdequacaoMovimentoResumo {
  turma: string;
  dataOriginal: string;
  horarioOriginal: string;
  aulaOriginalNum: number;
  atividadeOriginal: string;
  aulaSubstitutaNum: number;
  atividadeSubstituta: string;
  dataCompensacao: string;
  horarioCompensacao: string;
  status: CftpAdequacaoStatus;
}

export interface CftpAdequacaoConflitoPendente {
  turma: string;
  data: string;
  horario: string;
  aulaNum: number;
  atividade: string;
  motivo: string;
}

export interface CftpAdequacaoIaResumo {
  executadaEm: string;
  modelo: string;
  conflitosAntes: number;
  conflitosDepois: number;
  conflitosEliminados: number;
  rodadasIA: number;
  estrategiaResumo: string;
  diagnosticoConflitosRestantes?: string | null;
  recomendacoesAdministrativas?: string[];
  turmasReorganizadasIA: string[];
  cursosCoordenadosIA?: string[];
}

export interface CftpAdequacaoResumo {
  cursoId: string;
  qtdTurmas: number;
  qtdAulasMeaf: number;
  qtdAulasTiro: number;
  qtdConflitosIdentificados: number;
  qtdAdequacoesRealizadas: number;
  turmasModificadas: string[];
  aulasAntecipadasECompensadas: CftpAdequacaoMovimentoResumo[];
  conflitosNaoResolvidos: CftpAdequacaoConflitoPendente[];
  semConflitosEstande: boolean;
  integridadeValidada: boolean;
  cursosRelacionadosAjustados?: Array<{
    cursoId: string;
    cursoNome: string;
    situacaoCurso: 'EM_ANDAMENTO' | 'NAO_INICIADO';
    qtdAdequacoes: number;
    turmasModificadas: string[];
  }>;
  otimizacaoIA?: CftpAdequacaoIaResumo | null;
  executadoEm: string;
}

export interface CftpAdequacaoHistoricoItem {
  id: string;
  numeroRegistro: number;
  cursoId: string;
  turma: string;
  tipoOperacao:
    | 'AUTOMATICA'
    | 'OTIMIZACAO_IA'
    | 'MANUAL'
    | 'REVERSAO'
    | 'APROVACAO'
    | 'REJEICAO'
    | 'PRIORIDADE'
    | 'REPROCESSAMENTO'
    | 'ALERTA_CONFLITO';
  statusRegistro: 'APLICADA' | 'APROVADA' | 'REJEITADA' | 'REVERTIDA' | 'PENDENTE_ANALISE';
  aulaOriginalNum?: number | null;
  atividadeOriginal?: string | null;
  modalidadeOriginal?: string | null;
  armamentoOriginal?: string | null;
  dataOriginal?: string | null;
  horarioOriginal?: string | null;
  novaAulaNum?: number | null;
  novaAtividade?: string | null;
  novaModalidade?: string | null;
  novoArmamento?: string | null;
  dataAjustada?: string | null;
  horarioAjustado?: string | null;
  motivo: string;
  aulaCompensadaInfo?: string | null;
  dataCompensacao?: string | null;
  horarioCompensacao?: string | null;
  situacaoTexto?: string | null;
  escopoAdequacao?: string | null;
  cursoOrigemGatilhoId?: string | null;
  cursoOrigemGatilhoNome?: string | null;
  responsavelId?: string | null;
  responsavelNome?: string | null;
  justificativaManual?: string | null;
  dataHoraAdequacao: string;
}

export interface CftpAdequacaoDetalhesResponse {
  cursoId: string;
  cursoNome: string;
  cursoModulo?: string;
  cursoCodigo?: string;
  lessonPlanId?: string;
  lessonPlanName?: string;
  lessonPlanIds?: string[];
  lessonPlansByCareer?: Record<string, string>;
  canManageMeafAdmin: boolean;
  prioridadeTurmas: string[];
  turmasDisponiveis: string[];
  resumo: CftpAdequacaoResumo | null;
  programacaoAjustada: CftpModuleScheduleRow[];
  programacaoOriginal: CftpModuleScheduleRow[];
  historico: CftpAdequacaoHistoricoItem[];
}

export interface CftpPortariaProfessor {
  userId: string;
  nome: string;
  masp?: string;
  teacherLevel?: TeacherLevel;
  teacherSubject?: string;
}

export interface AcademyCourse {
  id: string;
  name: string;
  type: AcademyCourseType;
  career?: AcademyCareer | string;
  careers?: string[];
  code: string;
  // Formação specific:
  moduleNumber?: number;
  module?: string;
  startDate?: string;
  endDate?: string;
  departmentName?: string;
  departmentId?: string;
  moduleSchedule?: CftpModuleScheduleRow[];
  scheduleFileName?: string;
  lessonPlanId?: string;
  lessonPlanName?: string;
  lessonPlanIds?: string[];
  lessonPlansByCareer?: Record<string, string>;
  adequacaoResumo?: CftpAdequacaoResumo | null;
  portariaNome?: string | null;
  portariaProfessores?: CftpPortariaProfessor[];
  // Ensino Continuado specific:
  teachingDepartmentName?: string;
  teachingDepartmentId?: string;
  locationDepartmentName?: string;
  locationDepartmentId?: string;
  durationDays?: number;
  subject?: string;
  dates?: string[];
  unitId?: string;
  createdAt: string;
}

export interface EscalaAulaMudancaCftp {
  posto: '01' | '02' | '03' | '04';
  anteriorId?: string;
  anteriorNome?: string;
  anteriorSigla?: string;
  novoId: string;
  novoNome: string;
  novoSigla: string;
  motivo?: string;
}

export interface PeriodoProf01EquipeCftp {
  prof01Id: string;
  prof01Nome: string;
  prof01Sigla?: string;
  dataInicio: string; // YYYY-MM-DD
  dataFim: string; // YYYY-MM-DD
}

export interface PeriodoDisponibilidadeInterior {
  dataInicio: string; // YYYY-MM-DD
  dataFim: string; // YYYY-MM-DD
}

export interface DisponibilidadeProfessorInteriorCftp {
  id: string;
  cursoId: string;
  professorId: string;
  professorNome: string;
  professorSigla?: string;
  materia: TeacherSubject;
  periodos: PeriodoDisponibilidadeInterior[];
  criadoPorId?: string;
  criadoPorNome?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface EscalaAulaEquipeCftp {
  key: string;
  data: string; // YYYY-MM-DD
  horario: string;
  turma: string;
  sala?: string;
  disciplina?: string;
  horas: number; // default 2h/a
  prof01Id?: string;
  prof01Nome?: string;
  prof01Sigla?: string;
  prof02Id?: string;
  prof02Nome?: string;
  prof02Sigla?: string;
  prof03Id?: string;
  prof03Nome?: string;
  prof03Sigla?: string;
  prof04Id?: string;
  prof04Nome?: string;
  prof04Sigla?: string;
  aulaConjunta?: boolean;
  aulaConjuntaGrupo?: string;
  mudancas?: EscalaAulaMudancaCftp[];
}

export interface EquipeProfessoresCursoFormacao {
  id: string;
  cursoId: string;
  materia: TeacherSubject;
  cftp: string;
  apelidoEquipe: string;
  equipe01?: string;
  equipe02?: string;
  equipe03?: string;
  equipe04?: string;
  equipe05?: string;
  equipe06?: string;
  equipe01Id?: string;
  equipe02Id?: string;
  equipe03Id?: string;
  equipe04Id?: string;
  equipe05Id?: string;
  equipe06Id?: string;
  turmas?: string[];
  qtdProfessores?: number;
  periodosProf01?: PeriodoProf01EquipeCftp[];
  escalaAulas?: EscalaAulaEquipeCftp[];
  aulaConjunta?: boolean;
  aulaConjuntaSlots?: string[];
  aulaConjuntaMarcadoPorId?: string;
  aulaConjuntaMarcadoPorNome?: string;
  data1: string;
  data2: string;
  criadoPorId?: string;
  criadoPorNome?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CctCalendarioAula {
  id: string;
  cursoId?: string;
  cursoNome?: string;
  materia?: string;
  dataAula: string; // YYYY-MM-DD
  horario: string;
  slotKey?: string;
  turma?: string;
  localSala?: string;
  professorIds: string[];
  aulaConjunta?: boolean;
  aulaConjuntaGrupo?: string;
  marcadoPorId?: string;
  marcadoPorNome?: string;
  horas?: number;
  status?: 'AGENDADA' | 'REALIZADA' | 'CANCELADA';
  observacoes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface TurmaCftp {
  id: string;
  cursoId: string;
  cftp: string;
  turma: string;
  arquivoAlunosNome?: string;
  criadoPorId?: string;
  criadoPorNome?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AlunoTurmaCftp {
  id: string;
  turmaCftpId?: string;
  cursoId: string;
  cftp?: string;
  turma: string;
  nomeCompleto: string;
  masp?: string;
  criadoPorId?: string;
  criadoPorNome?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface DesignacaoEquipeTurmaCftp {
  id: string;
  cursoId: string;
  turmaCftpId?: string;
  turma: string;
  cftp: string;
  materia: TeacherSubject;
  equipeId: string;
  apelidoEquipe: string;
  primeiraAula: string;
  ultimaAula: string;
  primeiraAulaTurma?: string;
  ultimaAulaTurma?: string;
  equipe01?: string;
  equipe02?: string;
  equipe03?: string;
  equipe04?: string;
  equipe05?: string;
  equipe06?: string;
  criadoPorId?: string;
  criadoPorNome?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CourseFormacao {
  id: string;
  name: string;
  module: string;
  code: string;
  departmentName: string;
  departmentId?: string;
  startDate: string;
  endDate: string;
  createdAt?: string;
}

export interface CourseEnsinoContinuado {
  id: string;
  name: string;
  code: string;
  teachingDepartmentName: string;
  teachingDepartmentId?: string;
  locationDepartmentName: string;
  locationDepartmentId?: string;
  durationDays: number;
  subject: string;
  dates: string[];
  createdAt?: string;
}

export type CourseHabilitacao = Course;

export interface WeaponBox {
  id: string;
  name: string;
  description?: string;
  courseType?: AcademyCourseType;
  weaponCount?: number;
  weaponIds: string[];
  departmentId?: string;
  unitId?: string;
  createdAt: string;
}

export interface WeaponBoxReplacement {
  id: string;
  boxId: string;
  boxName?: string;
  oldWeaponId: string;
  oldWeaponDesc: string;
  newWeaponId: string;
  newWeaponDesc: string;
  reason: string;
  teacherName?: string;
  responsibleUserName: string;
  replacedByUserName?: string;
  replacedAt?: string;
  createdAt: string;
}

export interface AlunoTurma {
  id: string;
  turmaId?: string;
  turmaAluno: string;
  moduloAluno?: string;
  professorAluno?: string;
  instrutor1Aluno?: string;
  instrutor2Aluno?: string;
  instrutor3Aluno?: string;
  instrutor4Aluno?: string;
  maspAluno?: string;
  nomeAluno: string;
  situacaoAluno?: string;
  departamentoAluno?: string;
  createdAt?: string;
  updatedAt?: string;
  aulas?: AlunoAula[];
}

export interface AlunoAula {
  id: string;
  alunoId: string;
  aulaNomeAluno: string;
  aulaNumeroAluno?: number;
  aulaDataAluno?: string;
  aulaHoraAluno?: string;
  aulaConteudoAluno?: string;
  observacaoAluno?: string;
  notaAluno?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CourseClass {
  id: string;
  courseId: string;
  courseName: string;
  name?: string;
  subject: TeacherSubject;
  career: AcademyCareer;
  careerAbbreviation?: 'DL' | 'IP' | 'EP' | 'PC' | 'ML';
  turmaNumber?: string;
  code?: string;
  studentCount: number;
  teacherUserId?: string;
  teacherName?: string;
  teacherUserIds?: string[];
  lessonPlanId?: string;
  lessonPlanName?: string;
  plano_de_aula?: string;
  firstClassDate?: string;
  lastClassDate?: string;
  turmaCalendario?: string;
  departmentId?: string;
  unitId?: string;
  createdAt: string;
}

export interface CourseMovement {
  id: string;
  courseId?: string;
  courseName?: string;
  classId?: string;
  className?: string;
  turmaCode?: string;
  career?: string;
  subject?: string;
  lessonPlanId?: string;
  lessonPlanName?: string;
  lessonNumber?: number;
  teacherName: string;
  teacherUserId?: string;
  weaponBoxId?: string;
  weaponBoxName?: string;
  boxId?: string;
  boxName?: string;
  weaponIds?: string[];
  caliberId?: string;
  vaultSpaceId?: string;
  ammoStockId?: string;
  ammoCaliber?: string;
  ammoQuantity?: number;
  ammoSupplied?: number;
  studentCount?: number;
  shotsPerStudent?: number;
  instructorShots?: number;
  ammoUsed?: number;
  ammoReturned?: number;
  extraMagazinesCount?: number;
  status: 'Em Aula' | 'Finalizada' | 'Em Sala de Aula' | 'Devolvido';
  notes?: string;
  returnedMaterials?: string;
  issuedByUserId?: string;
  issuedByUserName: string;
  returnedByUserName?: string;
  issuedAt?: string;
  createdAt: string;
  returnedAt?: string;
}

export interface CalendarRecord {
  id: string;
  data_calendario: string; // YYYY-MM-DD
  horario_calendario: string; // e.g. "08:00 as 09:40", "10:00 as 11:40", "14:00 as 15:40", "16:00 as 16:40"
  turma_calendario: string;
  sigla_calendario: string;
  disciplina_calendario?: string;
  sala_calendario?: string;
  curso_calendario?: string;
  modulo_calendario?: string;
  ano_calendario?: number | string;
  numero_aula_calendario?: number | string;
  equipe_calendario?: string;
  observacao_calendario?: string;
  createdAt?: string;
}

export interface InstrutorItem {
  id?: string;
  rotulo?: string; // e.g. "Instrutor 02", "Instrutor 03", "Instrutor 04"
  instrutorNome: string;
  siglaInstrutor: string;
}

export interface ProfessorEquipe {
  id?: string;
  equipeId?: string;
  nome_professor?: string;
  sigla_professor?: string;
  titular?: 'Sim' | 'Não' | string;
  instrutor?: '1' | '2' | '3' | '4' | string;
  professorTitularId?: string;
  professorTitularNome?: string;
  siglaProfessor?: string;
  instrutorId?: string;
  instrutorNome?: string;
  siglaInstrutor?: string;
  tipoFuncao?: 'TITULAR' | 'INSTRUTOR';
}

export interface AuxiliarTabelaEquipeItem {
  id?: string;
  nome: string;
  sigla: string;
  tipo?: 'TITULAR' | 'INSTRUTOR';
}

export interface AuxiliarTabelaEquipe {
  id: string;
  equipe_id?: string;
  equipeId?: string;
  nome_da_equipe: string;
  turma_id?: string;
  turmaId?: string;
  codigo_turma: string;
  materia: string;
  professor_titular_id?: string;
  professor_titular_nome?: string;
  sigla_professor?: string;
  professores?: AuxiliarTabelaEquipeItem[];
  data_inicio: string; // YYYY-MM-DD
  data_fim: string; // YYYY-MM-DD
  observacao?: string;
  createdAt?: string;
}

export interface EquipeCalendario {
  id: string;
  nome_da_equipe: string;
  materia: string;
  tipo_curso: string;
  nome_do_curso: string;
  codigo_curso?: string;
  dates_curso?: string;
  modulo: string;
  ano?: string | number;
  data?: string;
  professor_titular_equipe?: string;
  sigla_professor?: string;
  instrutor_equipe?: string;
  sigla_instrutor?: string;
  instrutores?: InstrutorItem[];
  professores_equipe?: ProfessorEquipe[];
  createdAt?: string;
}

export interface Certificado {
  id: string;
  codigoAutenticacao: string;
  titulo: string;
  nomeAluno: string;
  cpfMasp?: string;
  descricao?: string;
  nomeArquivo: string;
  pdfBase64: string;
  pdfStampedBase64?: string;
  tamanhoBytes?: number;
  tipoMime?: string;
  dataEmissao?: string;
  criadoPorUsuarioId?: string;
  criadoPorNome?: string;
  status: 'Valido' | 'Revogado';
  createdAt: string;
  updatedAt?: string;
}

export interface WeaponTransferItem {
  weaponId: string;
  serialNumber: string;
  type: string;
  model: string;
  manufacturer: string;
  caliber: string;
  magazineQuantity: number;
  originVaultCode?: string;
}

export type WeaponTransferStatus = 'Pendente' | 'Recebido' | 'Cancelado';

export interface WeaponTransfer {
  id: string;
  protocolNumber?: string;
  transferDate: string;
  originDepartmentId: string;
  originDepartmentName: string;
  originUnitId: string;
  originUnitName: string;
  destinationDepartmentId: string;
  destinationDepartmentName: string;
  destinationUnitId: string;
  destinationUnitName: string;
  destinationArmorerId?: string;
  destinationArmorerName?: string;
  destinationArmorerMasp?: string;
  destinationVaultSpaceId?: string;
  destinationVaultSpaceCode?: string;
  transferredByUserId: string;
  transferredByUserName: string;
  transferredByUserMasp: string;
  transferredByUserRole: UserRole;
  receiverOrTransporterName: string;
  receiverOrTransporterMasp: string;
  receiverOrTransporterCargo?: string;
  reason: string;
  weapons: WeaponTransferItem[];
  totalWeapons: number;
  totalMagazines: number;
  observation?: string;
  status: WeaponTransferStatus;
  receivedAt?: string;
  receivedByUserId?: string;
  receivedByUserName?: string;
  receivedByUserMasp?: string;
  receivedByUserRole?: UserRole;
  createdAt: string;
}

export interface AmmoTransferItem {
  caliberId: string;
  caliberName: string;
  fabricante?: string;
  tipoMunicao?: string;
  pesoMunicao?: string;
  loteMunicao?: string;
  anoFabricacao?: number | string;
  destinacao?: string;
  quantity: number;
  originVaultSpaceId?: string;
  originVaultCode?: string;
}

export type AmmoTransferStatus = 'Pendente' | 'Recebido' | 'Cancelado';

export interface AmmoTransfer {
  id: string;
  protocolNumber?: string;
  transferDate: string;
  originDepartmentId: string;
  originDepartmentName: string;
  originUnitId: string;
  originUnitName: string;
  destinationDepartmentId: string;
  destinationDepartmentName: string;
  destinationUnitId: string;
  destinationUnitName: string;
  destinationArmorerId?: string;
  destinationArmorerName?: string;
  destinationArmorerMasp?: string;
  destinationVaultSpaceId?: string;
  destinationVaultSpaceCode?: string;
  transferredByUserId: string;
  transferredByUserName: string;
  transferredByUserMasp: string;
  transferredByUserRole: UserRole;
  receiverOrTransporterName: string;
  receiverOrTransporterMasp: string;
  receiverOrTransporterCargo?: string;
  reason: string;
  items: AmmoTransferItem[];
  totalQuantity: number;
  observation?: string;
  status: AmmoTransferStatus;
  receivedAt?: string;
  receivedByUserId?: string;
  receivedByUserName?: string;
  receivedByUserMasp?: string;
  receivedByUserRole?: UserRole;
  createdAt: string;
}

export interface ExplosivoTransfer {
  id: string;
  protocolNumber?: string;
  transferDate: string;
  originDepartmentId: string;
  originDepartmentName: string;
  originUnitId: string;
  originUnitName: string;
  destinationDepartmentId: string;
  destinationDepartmentName: string;
  destinationUnitId: string;
  destinationUnitName: string;
  destinationArmorerId?: string;
  destinationArmorerName?: string;
  destinationArmorerMasp?: string;
  destinationVaultSpaceId?: string;
  destinationVaultSpaceCode?: string;
  transferredByUserId: string;
  transferredByUserName: string;
  transferredByUserMasp: string;
  transferredByUserRole?: UserRole;
  receiverOrTransporterName: string;
  receiverOrTransporterMasp: string;
  receiverOrTransporterCargo?: string;
  reason: string;
  explosivoId: string;
  nomeExplosivo: string;
  tipoNome?: string;
  subtipoNome?: string;
  quantidade: number;
  unidadeMedida: string;
  lote?: string;
  originVaultCode?: string;
  observation?: string;
  status: 'Pendente' | 'Recebido' | 'Cancelado';
  receivedAt?: string;
  receivedByUserId?: string;
  receivedByUserName?: string;
  receivedByUserMasp?: string;
  createdAt: string;
}

export interface MaterialTransfer {
  id: string;
  protocolNumber?: string;
  transferDate: string;
  originDepartmentId: string;
  originDepartmentName: string;
  originUnitId: string;
  originUnitName: string;
  destinationDepartmentId: string;
  destinationDepartmentName: string;
  destinationUnitId: string;
  destinationUnitName: string;
  destinationArmorerId?: string;
  destinationArmorerName?: string;
  destinationArmorerMasp?: string;
  destinationVaultSpaceId?: string;
  destinationVaultSpaceCode?: string;
  transferredByUserId: string;
  transferredByUserName: string;
  transferredByUserMasp: string;
  transferredByUserRole?: UserRole;
  receiverOrTransporterName: string;
  receiverOrTransporterMasp: string;
  receiverOrTransporterCargo?: string;
  reason: string;
  materialId: string;
  nomeMaterial: string;
  tipoNome?: string;
  numeroSerie?: string;
  quantidade: number;
  originVaultCode?: string;
  observation?: string;
  status: 'Pendente' | 'Recebido' | 'Cancelado';
  receivedAt?: string;
  receivedByUserId?: string;
  receivedByUserName?: string;
  receivedByUserMasp?: string;
  createdAt: string;
}

// -------------------------------------------------------------------
// MÓDULO DE MATERIAIS
// -------------------------------------------------------------------
export interface TipoMaterial {
  id: string;
  nome: string;
  descricao?: string;
  categoria?: string;
  ehConsumivel?: boolean; // Se o material costuma ser consumido/descartável/que se perde
  createdAt: string;
}

export interface Material {
  id: string;
  tipoMaterialId: string;
  tipoMaterialNome: string;
  nome: string;
  quantidade: number;
  quantidadeDisponivel: number;
  quantidadeEmUso: number;
  quantidadeEmAula?: number;
  quantidadeConsumida: number;
  departamentoId: string;
  departamentoNome?: string;
  unidadeId: string;
  unidadeNome?: string;
  validade?: string | null; // YYYY-MM-DD ou null
  localGuarda: string; // Código do cofre de materiais / local
  vaultSpaceId?: string; // ID do cofre específico de materiais
  passivoDepositoPoliciais?: boolean; // SIM = true, NÃO = false (visível para cautelas de materiais)
  numeroSerie?: string; // Número de série ou patrimônio
  observacoes?: string;
  observacaoAula?: string | null; // Turma e professores quando em aula
  criadoPorUsuarioId?: string;
  criadoPorNome?: string;
  createdAt: string;
  updatedAt?: string;
}

export type DestinatarioMaterialTipo = 'interno' | 'externo';
export type CautelaMaterialStatus =
  | 'PENDENTE'
  | 'AUTORIZADA'
  | 'DEVOLUCAO_PENDENTE'
  | 'DEVOLVIDA'
  | 'CONSUMIDA'
  | 'RECUSADA'
  | 'Em Uso'
  | 'Devolvido'
  | 'Consumido'
  | 'Devolvido com Anomalia';

export interface CautelaMaterial {
  id: string;
  protocolo?: string;
  materialId: string;
  materialNome: string;
  tipoMaterialNome?: string;
  quantidade: number;
  tipoDestinatario: DestinatarioMaterialTipo;
  
  // Destinatário Interno (Policial do sistema)
  usuarioInternoId?: string;
  usuarioInternoNome?: string;
  usuarioInternoMasp?: string;
  usuarioInternoCargo?: string;
  
  // Destinatário Externo
  usuarioExternoNome?: string;
  usuarioExternoDocumento?: string; // CPF, RG ou Matrícula
  usuarioExternoOrgao?: string; // Instituição, Delegacia Externa, Polícia Militar, etc.
  usuarioExternoTelefone?: string;
  
  dataRetirada: string;
  dataPrevistaDevolucao?: string;
  dataDevolucao?: string;
  finalidade: string;
  status: CautelaMaterialStatus;
  
  // Consumo / Perda / Anomalias / Fluxo Armeiro x Policial
  foiConsumido?: boolean; // Material utilizado que se perdeu e não retornará mais
  relatoUsoAnomalias?: string; // Campo para comunicar uso ou anomalias
  vaultSpaceId?: string; // Cofre de origem
  destinationVaultSpaceId?: string; // Cofre de destino na devolução
  seraDevolvida?: boolean; // true = passiva de devolução; false = consumo
  returnedQuantity?: number; // Quantidade informada para devolução
  authorizedAt?: string;
  rejectionReason?: string;
  observacoes?: string;
  
  responsavelEntregaId: string;
  responsavelEntregaNome: string;
  responsavelEntregaMasp?: string;
  
  responsavelRecebimentoId?: string;
  responsavelRecebimentoNome?: string;
  responsavelRecebimentoMasp?: string;
  
  departamentoId: string;
  unidadeId: string;
  createdAt: string;
  updatedAt?: string;
}

// =================================================================
// MÓDULO DE EXPLOSIVOS
// =================================================================
export interface TipoExplosivo {
  id: string;
  nome: string;
  descricao?: string;
  createdAt?: string;
}

export interface SubtipoExplosivo {
  id: string;
  tipoId: string;
  tipoNome: string;
  nome: string;
  descricao?: string;
  createdAt?: string;
}

export interface FabricanteExplosivo {
  id: string;
  nome: string;
  pais?: string;
  descricao?: string;
  createdAt?: string;
}

export type ExplosivoStatus = 
  | 'Operacional' 
  | 'Instrução' 
  | 'Destruição' 
  | 'Disponível' 
  | 'Em Uso' 
  | 'Em Uso/Operação' 
  | 'Consumido / Detonado' 
  | 'Vencido' 
  | 'Em Quarentena' 
  | 'Quarentena/Perícia' 
  | 'Descartado';

export type TipoMovimentacaoExplosivo = 
  | 'Entrada' 
  | 'Saída'
  | 'Saída / Cautela' 
  | 'Consumo Operacional' 
  | 'Consumo/Treinamento'
  | 'Instrução / Treinamento' 
  | 'Destruição Técnica' 
  | 'Descarte/Destruição'
  | 'Transferência';

export interface Explosivo {
  id: string;
  nome: string;
  tipo: string;
  subtipo?: string;
  quantidade: number;
  unidadeMedida: string;
  lote: string;
  fabricante: string;
  dataFabricacao?: string;
  dataValidade?: string;
  classeRisco: string;
  localArmazenamento: string;
  cofreId?: string;
  vaultSpaceId?: string;
  status: ExplosivoStatus;
  departmentId: string;
  unitId: string;
  observacoes?: string;
  dataCriacao?: string;
  createdAt?: string;
}

export interface MovimentacaoExplosivo {
  id: string;
  explosivoId: string;
  nomeExplosivo?: string;
  explosivoNome?: string;
  tipoMovimentacao: TipoMovimentacaoExplosivo;
  quantidade: number;
  unidadeMedida: string;
  motivo: string;
  responsavelNome: string;
  responsavelMasp?: string;
  responsavelId?: string;
  localOrigemDestino?: string;
  cofreId?: string;
  localCofre?: string;
  dataMovimentacao: string;
  departmentId?: string;
  unitId?: string;
  observacoes?: string;
}

// =============================================================
// MATERIAL VETERINÁRIO & CANIL POLICIAL K9
// =============================================================

export interface CanilFisico {
  id: string;
  nome: string;
  identificacao?: string; // Ex: "Baia 01", "Box Alfa"
  capacidade: number; // Ex: 1 cão
  localizacao?: string; // Ex: "Sede DOE - Canil Central"
  departmentId?: string;
  unitId?: string;
  status: 'Ativo' | 'Em Manutenção' | 'Inativo';
  observacoes?: string;
  createdAt: string;
}

export type SexoCachorro = 'Macho' | 'Fêmea';
export type StatusCachorro = 
  | 'Ativo / Operacional' 
  | 'Em Treinamento' 
  | 'Tratamento Veterinário' 
  | 'Aposentado' 
  | 'Baixado / Óbito';

export interface Cachorro {
  id: string;
  nome: string;
  raca: string;
  sexo: SexoCachorro;
  dataNascimento?: string;
  microchip?: string;
  pelagem?: string;
  especialidade?: string; // Faro de Drogas, Detecção de Explosivos, Patrulha/Guarda, Busca e Resgate
  canilFisicoId?: string;
  canilFisicoNome?: string;
  canilFisicoIdentificacao?: string;
  status: StatusCachorro;
  tipoVinculo: 'SISTEMA' | 'EXTERNO';
  // Vínculo Interno 1 (Policial Operador Canino do Sistema)
  usuarioInternoId?: string;
  usuarioInternoNome?: string;
  usuarioInternoMasp?: string;
  usuarioInternoCargo?: string;
  // Vínculo Interno 2 (Segundo Condutor Opcional - Operador Canino do Sistema)
  usuarioInterno2Id?: string;
  usuarioInterno2Nome?: string;
  usuarioInterno2Masp?: string;
  usuarioInterno2Cargo?: string;
  // Vínculo Externo (Condutor/Responsável fora do sistema)
  responsavelExternoNome?: string;
  responsavelExternoDoc?: string;
  responsavelExternoTel?: string;
  responsavelExternoOrgao?: string;
  departmentId?: string;
  unitId?: string;
  fotoUrl?: string;
  observacoes?: string;
  anotacoesCondutor?: string;
  anotacoesCondutorUpdatedAt?: string;
  createdAt: string;
}

export type TipoProdutoVet = 'REMEDIO' | 'RACAO' | 'INSUMO' | 'OUTROS';
export type FormaFarmaceuticaVet = 'Comprimido' | 'Injeção' | 'Pomada' | 'Gotas / Líquido' | 'Spray' | 'Outro';
export type RegimeConsumoVet = 'Dose Única' | 'Consumo Diário' | 'Uso Tópico / Contínuo';

export interface ProdutoVeterinario {
  id: string;
  tipo: TipoProdutoVet;
  nome: string;
  categoria?: string;
  codigoBarras?: string;
  fabricante?: string;
  lote?: string;
  valorUnitario: number; // R$
  temValidade: boolean;
  dataValidade?: string;
  ehPerecivel: boolean;
  quantidadeEstoque: number;
  unidadeMedida: string; // Comprimidos, Frascos, Ampolas, Kg, Doses, etc.
  quantidadeMinima: number;
  localGuarda?: string; // Farmácia, Depósito, Geladeira
  // Específicos para tipo REMEDIO:
  formaFarmaceutica?: FormaFarmaceuticaVet;
  regimeConsumo?: RegimeConsumoVet;
  intervaloHoras?: number; // Ex: a cada 6, 8, 12, 24 horas
  dosagemPadrao?: string; // Ex: "1 comprimido (50mg)", "2.5 ml SC", "300g"
  departmentId?: string;
  unitId?: string;
  observacoes?: string;
  createdAt: string;
}

export type TipoMovimentacaoVet = 
  | 'ENTRADA' 
  | 'ADMINISTRACAO_CAO' 
  | 'BAIXA_CONSUMO' 
  | 'BAIXA_DESCARTE' 
  | 'TRANSFERENCIA';

export interface MovimentacaoVeterinaria {
  id: string;
  produtoId: string;
  produtoNome: string;
  tipoProduto: string;
  tipoMovimentacao: TipoMovimentacaoVet;
  quantidade: number;
  unidadeMedida: string;
  dataHora: string; // ISO ou DD/MM/AAAA HH:mm
  // Destinação ao cão (se aplicável):
  cachorroId?: string;
  cachorroNome?: string;
  cachorroRaca?: string;
  cachorroMicrochip?: string;
  condutorNome?: string;
  condutorMasp?: string;
  dosagemAplicada?: string;
  frequenciaAdministrada?: string;
  valorTotalItem: number; // quantidade * valorUnitario
  motivo?: string;
  responsavelAplicacaoId?: string;
  responsavelAplicacaoNome?: string;
  responsavelAplicacaoMasp?: string;
  departmentId?: string;
  unitId?: string;
  observacoes?: string;
  createdAt: string;
}

export type LocalTreinamentoCanil = 'Interno' | 'Externo';
export type ParticipacaoTreinamentoCanil = 'Sozinho' | 'Coletivo';

export interface ParticipanteTreinamentoCachorro {
  id: string;
  nome: string;
  raca?: string;
  microchip?: string;
}

export interface ParticipanteTreinamentoCanil {
  userId: string;
  name: string;
  masp: string;
  cargo?: string;
  signed: boolean;
  signedAt?: string;
  cachorros?: ParticipanteTreinamentoCachorro[];
}

export type TopicoTreinamentoCanilTipo = string;

export const TOPICOS_TREINAMENTO_CANIL: string[] = [
  'VEÍCULO',
  'ENTERRADA',
  'ALTO',
  'TEMPO',
  'INDICAÇÃO',
  'FECHADO',
  'FISICO',
  'PAREDE',
  'COLONIZAÇÃO',
  'MALAS',
  'POSIÇÕES',
  'CONDUÇÃO',
  'HAND TARGET',
  'SOLTAR',
  'FOCINHEIRA'
];

export interface TopicoTreinamentoCanilConfig {
  id: string;
  nome: string;
  ordem: number;
  criadoPorId?: string;
  criadoPorNome?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface HistoricoCondutorCachorro {
  id: string;
  cachorroId: string;
  slot: 1 | 2;
  condutorId?: string | null;
  condutorNome: string;
  condutorMasp?: string | null;
  condutorCargo?: string | null;
  dataInicio: string; // YYYY-MM-DD
  dataFim?: string | null; // YYYY-MM-DD or null (Atual)
  createdAt?: string;
}

export interface VacinaCachorro {
  id: string;
  cachorroId: string;
  nomeVacina: string;
  dataAplicacao: string; // YYYY-MM-DD
  proximaDose?: string | null; // YYYY-MM-DD
  lote?: string | null;
  veterinario?: string | null;
  observacoes?: string | null;
  registradoPorId?: string | null;
  registradoPorNome?: string | null;
  createdAt?: string;
}

export interface HistoricoMedicoCachorro {
  id: string;
  cachorroId: string;
  dataAtendimento: string; // YYYY-MM-DD
  tipoAtendimento: string;
  diagnostico?: string | null;
  conduta?: string | null;
  veterinario?: string | null;
  observacoes?: string | null;
  registradoPorId?: string | null;
  registradoPorNome?: string | null;
  createdAt?: string;
}

export interface DetalhesCompletosCachorro {
  historicoCondutores: HistoricoCondutorCachorro[];
  vacinas: VacinaCachorro[];
  historicoMedico: HistoricoMedicoCachorro[];
  medicamentos: MovimentacaoVeterinaria[];
}

export interface TopicoTreinamentoCanilItem {
  topico: TopicoTreinamentoCanilTipo;
  aplicarTodosK9: boolean;
  cachorros: ParticipanteTreinamentoCachorro[];
}

export type TipoArmaDisparoReal = 'Pistola' | 'Fuzil' | 'Submetralhadora' | 'Espingarda';

export const TIPOS_ARMA_DISPARO_REAL: TipoArmaDisparoReal[] = [
  'Pistola',
  'Fuzil',
  'Submetralhadora',
  'Espingarda'
];

export interface DisparoRealArmaItem {
  tipoArma: TipoArmaDisparoReal;
  quantidadeTiros: number;
}

export interface RelatorioTreinamentoCanil {
  id: string;
  dataTreinamento: string; // YYYY-MM-DD
  horaTreinamento?: string; // HH:mm
  condutorId: string;
  condutorNome: string;
  condutorMasp: string;
  condutorCargo?: string;
  cachorroId: string;
  cachorroNome: string;
  cachorroRaca?: string;
  cachorroMicrochip?: string;
  cachorros?: ParticipanteTreinamentoCachorro[];
  modalidadeLocal: LocalTreinamentoCanil;
  modalidadeParticipacao: ParticipacaoTreinamentoCanil;
  descricao: string; // Máximo 1000 caracteres
  participantes: ParticipanteTreinamentoCanil[]; // Até 15 participantes adicionais quando Coletivo
  topicosTreinamento?: TopicoTreinamentoCanilItem[];
  disparoReal?: boolean;
  disparosReais?: DisparoRealArmaItem[];
  condutorAssinado: boolean;
  condutorAssinadoEm?: string;
  departmentId?: string;
  unitId?: string;
  createdAt: string;
  updatedAt?: string;
}

export type SolicitacaoOperacaoCanil = 'CEPOLC' | 'SEI' | 'Outros';
export type TipoMaterialEncontradoCanil = 'Droga' | 'Arma' | 'Munição' | 'Explosivos';

export interface MaterialEncontradoOperacaoCanil {
  tipo: TipoMaterialEncontradoCanil;
  cachorros: ParticipanteTreinamentoCachorro[];
}

export interface OperadorOperacaoCanil {
  userId: string;
  name: string;
  masp: string;
  cargo?: string;
  isCreator?: boolean;
  cachorros: ParticipanteTreinamentoCachorro[];
}

export type PerfilViatura = 'Caracterizada' | 'Descaracterizada';

export interface ViaturaUnidade {
  id: string;
  placa: string; // Máscara AAA-XAXX
  descricao: string; // Marca e modelo da viatura
  perfil?: PerfilViatura; // Caracterizada | Descaracterizada
  ocupacaoMaxima: number; // Padrão 5
  departmentId?: string;
  unitId: string;
  criadoPorId?: string;
  criadoPorNome?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type TipoAeronave = 'AVIÃO' | 'HELICÓPTERO';

export interface AeronaveUnidade {
  id: string;
  tipo: TipoAeronave;
  prefixo: string; // Ex.: PT-PCG, PP-EIM
  descricao: string; // Descrição / modelo da aeronave
  departmentId?: string;
  unitId: string;
  criadoPorId?: string;
  criadoPorNome?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ViaturaOperacaoCanil {
  id: string;
  placa: string;
  descricao: string;
}

export interface RelatorioOperacaoCanil {
  id: string;
  dataOperacao: string; // YYYY-MM-DD
  horaOperacao: string; // HH:mm (padrão 06:00)
  estadoOperacao?: string; // UF (padrão MG)
  comarca: string; // Município/Comarca do estado selecionado
  solicitacaoTipo: SolicitacaoOperacaoCanil;
  solicitacaoOutrosDetalhes?: string;
  apoioOutroDepartamento?: boolean;
  departamentosApoio?: string[];
  materialEncontrado: boolean;
  materiaisEncontrados: MaterialEncontradoOperacaoCanil[];
  operadores: OperadorOperacaoCanil[];
  viaturas?: ViaturaOperacaoCanil[];
  detalhamento: string; // Máximo 1000 caracteres
  criadorId: string;
  criadorNome: string;
  criadorMasp: string;
  criadorCargo?: string;
  departmentId?: string;
  unitId?: string;
  popId?: string;
  popCodigo?: string;
  dataSaidaBase?: string; // YYYY-MM-DD
  horaSaidaBase?: string; // HH:mm
  dataTerminoOperacao?: string; // YYYY-MM-DD
  horaTerminoOperacao?: string; // HH:mm
  dataRetornoBase?: string; // YYYY-MM-DD
  horaRetornoBase?: string; // HH:mm
  retornoBaseAtualizadoEm?: string | null;
  retornoBaseAtualizadoPorId?: string | null;
  retornoBaseAtualizadoPorNome?: string | null;
  localEncerramento?: PopLocalEncerramento | null;
  localEncerramentoNaoListado?: boolean;
  localEncerramentoMotivoOutro?: string;
  localEncerramentoReds?: string[];
  horariosDiferentesPop?: boolean;
  motivoAlteracaoHorariosPop?: string;
  distanciaPercorridaKm?: number | null;
  distanciaSugeridaKm?: number | null;
  distanciaDetalhes?: OperacaoDistanciaTrecho[];
  tempoViagemIntegralMin?: number | null;
  horasDisponiveisOperacao?: string;
  createdAt: string;
  updatedAt?: string;
}

export type TituloTreinamentoPolicial = 'Operacional' | 'Tático' | 'Físico' | '3C';
export type LocalTreinamentoPolicial = 'Interno' | 'Externo';
export type ParticipacaoTreinamentoPolicial = 'Sozinho' | 'Coletivo';

export interface UnidadeParticipanteTreinamento {
  id: string;
  name: string;
}

export interface ParticipanteTreinamentoPolicial {
  userId: string;
  name: string;
  masp: string;
  cargo?: string;
  unitId?: string;
  unitName?: string;
  signed: boolean;
  signedAt?: string | null;
}

export interface RelatorioTreinamentoPolicial {
  id: string;
  dataTreinamento: string; // YYYY-MM-DD
  operadorId: string;
  operadorNome: string;
  operadorMasp: string;
  operadorCargo?: string;
  modalidadeLocal: LocalTreinamentoPolicial;
  tituloTreinamento: TituloTreinamentoPolicial;
  modalidadeParticipacao: ParticipacaoTreinamentoPolicial;
  participacaoOutrasUnidades: boolean;
  outrasUnidades: UnidadeParticipanteTreinamento[];
  participantes: ParticipanteTreinamentoPolicial[];
  disparoReal?: boolean;
  disparosReais?: DisparoRealArmaItem[];
  descricao: string; // Máximo 1000 caracteres
  operadorAssinado: boolean;
  operadorAssinadoEm?: string | null;
  departmentId?: string;
  unitId?: string;
  unitName?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface MunicipioOperacaoPolicial {
  uf: string;
  municipio: string;
}

export interface ViaturaOperacaoPolicialOperador {
  userId: string;
  name: string;
  masp: string;
  cargo?: string;
  unitId?: string;
  unitName?: string;
  numeroOperador?: string;
  isExterno?: boolean;
}

export interface ViaturaOperacaoPolicial {
  id: string;
  placa: string;
  descricao: string;
  ocupacaoMaxima?: number;
  operadores?: ViaturaOperacaoPolicialOperador[];
}

export interface EquipeEmpregadaIntegranteOperacao {
  userId: string;
  name: string;
  masp?: string;
  cargo?: string;
  numeroOperador?: string;
  substituidoDeUserId?: string;
  substituidoDeNome?: string;
  adicionadoManual?: boolean;
}

export interface EquipeEmpregadaOperacao {
  id: string;
  nome: string;
  unitId?: string;
  abreviacao?: string;
  integrantes?: EquipeEmpregadaIntegranteOperacao[];
  integrantesRemovidos?: Array<{ userId: string; name: string; masp?: string }>;
  alteradaNaOperacao?: boolean;
}

export interface OperadorOperacaoPolicial {
  userId: string;
  name: string;
  masp: string;
  cargo?: string;
  unitId?: string;
  unitName?: string;
  numeroOperador?: string;
  isCreator?: boolean;
  signed: boolean;
  signedAt?: string | null;
  autoSigned?: boolean;
}

export type AcionamentoViaOperacao = 'CEPOLC' | 'CHEFIA' | 'SEI' | 'OUTROS';
export type TipoAtendimentoOperacao =
  | 'Operacional'
  | 'Administrativo'
  | 'Operacional / Administrativo'
  | 'Operação prevista'
  | 'Operação extraordinária'
  | 'Emergencial'
  | string;

export type TipoAtendimentoCategoriaCore = 'Operacional' | 'Administrativo';

export type TipoAtendimentoOperacionalSub = 'Operação' | 'Escolta' | 'Explosivos';

export type TipoAtendimentoEscoltaSub =
  | 'Segurança de eventos oficiais'
  | 'Escolta de Dignitários'
  | 'Escolta de armamentos'
  | 'Escolta de presos'
  | 'Escolta de bens apreendidos'
  | 'Escolta de drogas apreendidas';

export type TipoAtendimentoExplosivosSub =
  | 'Transporte'
  | 'Destruição'
  | 'Destruição no local'
  | 'Arrecadação';

export type TipoAtendimentoAdministrativoSub =
  | 'Ações sociais'
  | 'Entrega de armas'
  | 'Entrega de viaturas'
  | 'ACADEPOL'
  | 'Apresentação e demonstração da CORE'
  | 'Inauguração de Unidades Policiais'
  | 'Palestras'
  | 'Seminários'
  | 'Participações de eventos de outros órgãos'
  | 'Velório'
  | 'Escolta para incineração de drogas';

export const TIPOS_ATENDIMENTO_CATEGORIAS_CORE: readonly TipoAtendimentoCategoriaCore[] = [
  'Operacional',
  'Administrativo'
] as const;

export const TIPOS_ATENDIMENTO_OPERACIONAL_OPCOES: readonly TipoAtendimentoOperacionalSub[] = [
  'Operação',
  'Escolta',
  'Explosivos'
] as const;

export const TIPOS_ATENDIMENTO_ESCOLTA_OPCOES: readonly TipoAtendimentoEscoltaSub[] = [
  'Segurança de eventos oficiais',
  'Escolta de Dignitários',
  'Escolta de armamentos',
  'Escolta de presos',
  'Escolta de bens apreendidos',
  'Escolta de drogas apreendidas'
] as const;

export const TIPOS_ATENDIMENTO_EXPLOSIVOS_OPCOES: readonly TipoAtendimentoExplosivosSub[] = [
  'Transporte',
  'Destruição',
  'Destruição no local',
  'Arrecadação'
] as const;

export const TIPOS_ATENDIMENTO_ADMINISTRATIVO_OPCOES: readonly TipoAtendimentoAdministrativoSub[] = [
  'Ações sociais',
  'Entrega de armas',
  'Entrega de viaturas',
  'ACADEPOL',
  'Apresentação e demonstração da CORE',
  'Inauguração de Unidades Policiais',
  'Palestras',
  'Seminários',
  'Participações de eventos de outros órgãos',
  'Velório',
  'Escolta para incineração de drogas'
] as const;

export interface TipoAtendimentoEstruturadoOperacao {
  categorias: TipoAtendimentoCategoriaCore[];
  operacionalOpcoes: TipoAtendimentoOperacionalSub[];
  escoltaOpcoes: TipoAtendimentoEscoltaSub[];
  explosivosOpcoes: TipoAtendimentoExplosivosSub[];
  administrativoOpcoes: TipoAtendimentoAdministrativoSub[];
}

export function formatTipoAtendimentoEstruturadoResumo(
  est?: TipoAtendimentoEstruturadoOperacao | null,
  fallback?: string
): string {
  if (!est || !Array.isArray(est.categorias) || est.categorias.length === 0) {
    return fallback || 'Operacional';
  }
  const parts: string[] = [];
  if (est.categorias.includes('Operacional')) {
    const opSubParts: string[] = [];
    for (const sub of est.operacionalOpcoes || []) {
      if (sub === 'Escolta' && (est.escoltaOpcoes || []).length > 0) {
        opSubParts.push(`Escolta (${est.escoltaOpcoes.join(', ')})`);
      } else if (sub === 'Explosivos' && (est.explosivosOpcoes || []).length > 0) {
        opSubParts.push(`Explosivos (${est.explosivosOpcoes.join(', ')})`);
      } else {
        opSubParts.push(sub);
      }
    }
    parts.push(opSubParts.length > 0 ? `Operacional: ${opSubParts.join('; ')}` : 'Operacional');
  }
  if (est.categorias.includes('Administrativo')) {
    const admList = est.administrativoOpcoes || [];
    parts.push(admList.length > 0 ? `Administrativo: ${admList.join(', ')}` : 'Administrativo');
  }
  return parts.join(' | ') || fallback || 'Operacional';
}

export type MaterialArrecadadoBusca = 'ARMA' | 'DROGA' | 'ELETRÔNICOS' | 'VEÍCULOS' | 'MENOR' | 'OUTROS';
export type TipoCriseOperacao = 'DISTÚRBIO' | 'SUICÍDIO' | 'OUTROS';

export type TipoArmaApreendidaBusca =
  | 'Pistola'
  | 'Revolver'
  | 'Espingarda'
  | 'Carabina'
  | 'Fuzil'
  | 'Metralhadora'
  | 'Artesanal';

export type TipoDrogaApreendidaBusca =
  | 'MACONHA'
  | 'COCAINA'
  | 'SINTÉTICA'
  | 'DESCONHECIDA';

export type UnidadeDrogaBusca = 'kg' | 't';

export type TipoVeiculoApreendidoBusca =
  | 'Carro'
  | 'Moto'
  | 'Caminhonete'
  | 'Embarcação';

export type AtuacaoSuicidioOperacao =
  | 'Negociador'
  | 'Arma de incapacitação'
  | 'Outros';

export interface ArmaApreendidaBuscaItem {
  tipo: TipoArmaApreendidaBusca;
  quantidade: number;
}

export interface DrogaApreendidaBuscaItem {
  tipo: TipoDrogaApreendidaBusca;
  quantidade: number;
  unidade: UnidadeDrogaBusca;
}

export interface VeiculoApreendidoBuscaItem {
  tipo: TipoVeiculoApreendidoBusca;
  quantidade: number;
}

export interface AeronaveNaoTripuladaOperacao {
  id: string;
  materialId: string;
  nome: string;
  tipoMaterialNome?: string;
  numeroSerie?: string;
  localGuarda?: string;
  pilotoId: string;
  pilotoNome: string;
  pilotoMasp: string;
  pilotoCargo?: string;
  pilotoUnitId?: string;
  pilotoUnitName?: string;
  pilotoExterno?: boolean;
}

export interface DetalheAdicionalOperacao {
  mandadoPrisao?: {
    ativo: boolean;
    foragidoPreso: boolean;
    quantidadeAlvos?: number;
    quantidadePresos?: number;
    foragidoNoLocalChegada?: boolean;
    quantidadeFugiram?: number;
    descricaoFuga?: string;
  };
  mandadoBusca?: {
    ativo: boolean;
    materialArrecadado: boolean;
    materiais: MaterialArrecadadoBusca[];
    armasArrecadadas?: ArmaApreendidaBuscaItem[];
    drogasArrecadadas?: DrogaApreendidaBuscaItem[];
    veiculosArrecadados?: VeiculoApreendidoBuscaItem[];
    outrosDetalhes?: string;
  };
  gerenciamentoCrise?: {
    ativo: boolean;
    tipo: TipoCriseOperacao;
    suicidioConsumado?: boolean;
    atuacaoAdotada?: AtuacaoSuicidioOperacao;
    atuacaoOutrosDescricao?: string;
    outrosDetalhes?: string;
  };
  aeronavesNaoTripuladas?: {
    ativo: boolean;
    itens: AeronaveNaoTripuladaOperacao[];
  };
}

export interface ArmaFogoUtilizadaOperacao {
  id: string;
  origem: 'ACERVO' | 'FORA_DO_ACERVO';
  weaponId?: string;
  marca: string;
  modelo: string;
  numeroSerie: string;
  calibre: string;
  quantidadeTiros: number;
}

export interface ArmaEletricaUtilizadaOperacao {
  key: string;
  materialId: string;
  tipo: string;
  nome: string;
  numeroSerie?: string;
  acautelado: boolean;
  cautelaId?: string;
  usuarioCautelaNome?: string;
  usuarioCautelaMasp?: string;
}

export interface RelatorioOperacaoPolicial {
  id: string;
  dataSaidaBase?: string; // YYYY-MM-DD (DATA DA SAÍDA DA BASE)
  dataOperacao: string; // YYYY-MM-DD (DATA DA OPERAÇÃO)
  horaSaidaBase: string; // HH:mm (HORA DA SAÍDA DA BASE)
  horaOperacao: string; // HH:mm (HORÁRIO DO BRIEFING)
  estadoOperacao: string; // UF padrão MG
  municipioOperacao: string;
  apenasUmMunicipio: boolean;
  outrosMunicipios: MunicipioOperacaoPolicial[];
  viaturas: ViaturaOperacaoPolicial[];
  operadores: OperadorOperacaoPolicial[];
  acionamentoVia: AcionamentoViaOperacao;
  acionamentoOutrosDescricao?: string;
  acionamentoObservacoes?: string; // Campo não obrigatório aberto para todas as opções de acionamento
  tipoAtendimento: TipoAtendimentoOperacao;
  tiposAtendimentoEstruturado?: TipoAtendimentoEstruturadoOperacao;
  departamentosApoio: string[];
  descricaoApoio?: string;
  descricaoEmergencia?: string;
  sinopse: string; // Máx 1000 caracteres
  reds?: string; // Até 25 caracteres (apenas números e traço -)
  equipesEmpregadas?: EquipeEmpregadaOperacao[];
  integrantesEmpregados?: EquipeEmpregadaIntegranteOperacao[];
  detalhesAdicionais: DetalheAdicionalOperacao;
  utilizouArmaFogoOuEletrica: boolean;
  utilizouArmaFogo: boolean;
  armasFogo: ArmaFogoUtilizadaOperacao[];
  utilizouArmaEletrica: boolean;
  armasEletricas: ArmaEletricaUtilizadaOperacao[];
  houveObito: boolean;
  quantidadeObitos?: number;
  mesmaSinopseObito?: boolean;
  sinopseObito?: string; // Máx 600 caracteres (sinopse única)
  sinopsesObitos?: string[]; // N sinopses quando mesmaSinopseObito === false
  // Campos opcionais preservados na importação de histórico CORE (XLSX/XML)
  origemImportacao?: string;
  importHash?: string;
  enderecoFato?: string;
  unidadeSolicitante?: string;
  generoHistorico?: string;
  tipoHistorico?: string;
  houveFlagrante?: boolean | null;
  utilizouDrone?: boolean | null;
  quantidadePresosHistorico?: number | null;
  emailRegistroHistorico?: string;
  dataHoraCarimboHistorico?: string;
  operadoresRawHistorico?: string;
  /** Flag em tempo de execução indicando que operadores históricos identificados pelo nº foram resgatados e aguardam persistência ao abrir */
  operadoresSincronizacaoPendente?: boolean;
  criadorId: string;
  criadorNome: string;
  criadorMasp: string;
  criadorCargo?: string;
  departmentId?: string;
  unitId?: string;
  unitName?: string;
  popId?: string;
  popCodigo?: string;
  dataTerminoOperacao?: string; // YYYY-MM-DD
  horaTerminoOperacao?: string; // HH:mm
  dataRetornoBase?: string; // YYYY-MM-DD
  horaRetornoBase?: string; // HH:mm
  retornoBaseAtualizadoEm?: string | null;
  retornoBaseAtualizadoPorId?: string | null;
  retornoBaseAtualizadoPorNome?: string | null;
  localEncerramento?: PopLocalEncerramento | null;
  localEncerramentoNaoListado?: boolean;
  localEncerramentoMotivoOutro?: string;
  localEncerramentoReds?: string[];
  horariosDiferentesPop?: boolean;
  motivoAlteracaoHorariosPop?: string;
  distanciaPercorridaKm?: number | null;
  distanciaSugeridaKm?: number | null;
  distanciaDetalhes?: OperacaoDistanciaTrecho[];
  tempoViagemIntegralMin?: number | null;
  horasDisponiveisOperacao?: string;
  createdAt: string;
  updatedAt?: string;
}

export type TipoVooCat =
  | 'APOIO OPERACIONAL'
  | 'APOIO EXTRAORDINÁRIO'
  | 'TRANSPORTE DE AUTORIDADES'
  | 'OUTROS TIPOS';

export type TipoOperacaoSoloCat =
  | 'Piloto de aeronave não tripulada'
  | 'Apoio logístico';

export type TipoCapturaLocalizacaoCat =
  | 'Pessoa(s)'
  | 'Veículo(s)'
  | 'Embarcação(ões)'
  | 'Cativeiro(s)'
  | 'Ponto(s)'
  | 'Outros';

export interface AeronaveOperacaoCat {
  aeronaveId: string;
  tipo: TipoAeronave;
  prefixo: string;
  descricao: string;
  pilotoId?: string;
  pilotoNome?: string;
  pilotoMasp?: string;
  pilotoCargo?: string;
  copilotoId?: string;
  copilotoNome?: string;
  copilotoMasp?: string;
  copilotoCargo?: string;
  horasVoo: string; // HH:mm
}

export interface ViaturaOperacaoCatOperador {
  userId: string;
  name: string;
  masp: string;
  cargo?: string;
}

export interface ViaturaOperacaoCat {
  id: string;
  placa: string;
  descricao: string;
  operadores: ViaturaOperacaoCatOperador[];
  tipoApoio: string;
}

export interface TripulanteOperacionalCat {
  userId: string;
  name: string;
  masp: string;
  cargo?: string;
  unitId?: string;
  unitName?: string;
  origem: 'CAT' | 'COE';
  desembarcou?: boolean;
}

export type OrigemPilotoDroneCat =
  | 'VIATURA'
  | 'CAT'
  | 'COE'
  | 'EXTERNO'
  | 'DESCONHECIDO';

export interface EquipeSoloOperacaoCat {
  id?: string;
  userId: string;
  name: string;
  masp: string;
  cargo?: string;
  operacaoSolo: TipoOperacaoSoloCat;
  apoioLogisticoDescricao?: string; // Máx 300 caracteres
  origemDrone?: OrigemPilotoDroneCat;
  viaturaPlaca?: string;
  unitId?: string;
  unitName?: string;
  desconhecido?: boolean;
}

export type TipoEmbarcadoExternoCat = 'SISTEMA' | 'FORA_SISTEMA' | 'CHEFIA_VIP';

export interface EmbarcadoExternoCat {
  id: string;
  tipoEmbarcado?: TipoEmbarcadoExternoCat;
  foraDoSistema: boolean;
  ehDaCoe: boolean;
  departmentId?: string;
  departmentName?: string;
  unitId?: string;
  unitName?: string;
  userId?: string;
  name: string;
  masp: string;
  cargo?: string;
}

export interface DisparoOperacaoCat {
  id: string;
  origem: 'ACERVO' | 'FORA_ACERVO';
  weaponId?: string;
  marca: string;
  modelo: string;
  calibre: string;
  numeroSerie: string;
  quantidadeTiros: number;
}

export interface CapturaLocalizacaoCatItem {
  tipo: TipoCapturaLocalizacaoCat;
  quantidade: number;
  detalhes?: string; // Máx 500 caracteres (para Ponto(s) e Outros)
}

export interface RelatorioOperacaoCat {
  id: string;
  comEmpregoAeronave: boolean;
  dataSaidaBase: string; // YYYY-MM-DD
  horarioSaidaBase?: string; // HH:mm
  dataOperacao: string; // YYYY-MM-DD
  horarioDecolagem: string; // HH:mm (Horário do Início da Operação)
  horarioVooOperacao: string; // HH:mm (Horário do Término da Operação)
  estadoOperacao: string; // UF padrão MG
  municipioOperacao: string;
  apenasUmMunicipio: boolean;
  outrosMunicipios: MunicipioOperacaoPolicial[];
  apoioOutroDepartamento?: boolean;
  departamentosApoio?: string[];
  aeronaves: AeronaveOperacaoCat[];
  horasTotaisVoo: string; // HH:mm somado
  viaturas: ViaturaOperacaoCat[];
  tipoVoo?: TipoVooCat;
  tipoVooOutrosDescricao?: string; // Máx 200 caracteres
  teveTripulanteOperacional: boolean;
  quantidadeTripulantesOperacionais: number;
  tripulantesOperacionais: TripulanteOperacionalCat[];
  teveTripulanteOutraUnidade: boolean;
  tripulantesOutraUnidade: TripulanteOperacionalCat[];
  teveEquipeSolo: boolean;
  equipeSolo: EquipeSoloOperacaoCat[];
  teveEmbarcadoExterno: boolean;
  embarcadosExternos: EmbarcadoExternoCat[];
  tripulantesDesembarcaram: boolean;
  participouCapturaLocalizacao: boolean;
  capturasLocalizacoes: CapturaLocalizacaoCatItem[];
  teveDisparosCat: boolean;
  disparosCat: DisparoOperacaoCat[];
  teveObito?: boolean;
  quantidadeObitos?: number;
  mesmoDetalhamentoObitos?: boolean;
  obitosDetalhamentos?: string[]; // Até 500 caracteres cada
  sinopseVoo: string; // Máx 1000 caracteres
  operadores: OperadorOperacaoPolicial[]; // Lista deduplicada para controle de assinaturas eletrônicas
  criadorId: string;
  criadorNome: string;
  criadorMasp: string;
  criadorCargo?: string;
  departmentId?: string;
  unitId?: string;
  unitName?: string;
  popId?: string;
  popCodigo?: string;
  dataTerminoOperacao?: string; // YYYY-MM-DD
  horaTerminoOperacao?: string; // HH:mm
  dataRetornoBase?: string; // YYYY-MM-DD
  horaRetornoBase?: string; // HH:mm
  retornoBaseAtualizadoEm?: string | null;
  retornoBaseAtualizadoPorId?: string | null;
  retornoBaseAtualizadoPorNome?: string | null;
  localEncerramento?: PopLocalEncerramento | null;
  localEncerramentoNaoListado?: boolean;
  localEncerramentoMotivoOutro?: string;
  localEncerramentoReds?: string[];
  horariosDiferentesPop?: boolean;
  motivoAlteracaoHorariosPop?: string;
  distanciaPercorridaKm?: number | null;
  distanciaSugeridaKm?: number | null;
  distanciaDetalhes?: OperacaoDistanciaTrecho[];
  tempoViagemIntegralMin?: number | null;
  horasDisponiveisOperacao?: string;
  createdAt: string;
  updatedAt?: string;
}

export type CautelaArmaStatus = 'PENDENTE' | 'AUTORIZADA' | 'DEVOLUCAO_PENDENTE' | 'DEVOLVIDA' | 'RECUSADA';
export type CautelaMunicaoStatus = 'PENDENTE' | 'AUTORIZADA' | 'DEVOLUCAO_PENDENTE' | 'DEVOLVIDA' | 'CONSUMIDA' | 'RECUSADA' | 'CONSOLIDADA';

export interface CautelaArmaAddedVaultAccessory {
  materialId: string;
  materialNome: string;
  tipoAcessorio?: string;
  vaultSpaceId?: string | null;
  localGuarda?: string | null;
  numeroSerie?: string | null;
  quantidade: number;
  devolvido?: boolean;
}

export interface CautelaArmaAccessoriesSnapshot {
  originaisArma: string[];
  mantidosArma: string[];
  retiradosArma: string[];
  adicionadosCofre: CautelaArmaAddedVaultAccessory[];
}

export interface CautelaArma {
  id: string;
  weaponId: string;
  weaponSerialNumber: string;
  weaponModel: string;
  weaponType?: string;
  weaponCaliber?: string;
  magazineQuantity: number;
  vaultSpaceId?: string; // Cofre de origem para onde a arma deve voltar
  departmentId?: string;
  unitId?: string;
  requesterId: string;
  requesterName: string;
  requesterMasp: string;
  requesterCargo?: string;
  requesterPhone?: string;
  isExternal?: boolean;
  externalDepartment?: string;
  externalUnit?: string;
  reason?: string;
  requestDate: string;
  status: CautelaArmaStatus;
  armorerId?: string;
  armorerName?: string;
  armorerMasp?: string;
  authorizedAt?: string;
  authorizationNotes?: string;
  linkedAmmoCautelaId?: string;
  ammoQuantity?: number;
  ammoDestinacao?: string;
  ammoFabricante?: string;
  ammoTipo?: string;
  ammoPeso?: string;
  ammoLote?: string;
  ammoCaliberName?: string;
  ammoSeraDevolvida?: boolean;
  acessoriosCautela?: CautelaArmaAccessoriesSnapshot | null;
  
  // Devolução
  returnDate?: string;
  returnArmorerId?: string;
  returnArmorerName?: string;
  returnArmorerMasp?: string;
  hadShots: boolean;
  shotsFired: number;
  isWorking: boolean;
  defectDescription?: string;
  hadMalfunction: boolean;
  malfunctionDescription?: string;
  returnedMagazinesCount: number;
  returnedAmmoQuantity?: number;
  returnObservations?: string;
  
  createdAt: string;
  updatedAt?: string;
}

export interface CautelaMunicao {
  id: string;
  caliberId?: string;
  caliberName: string;
  quantity: number;
  fabricante?: string;
  tipoMunicao?: string;
  pesoMunicao?: string;
  loteMunicao?: string;
  anoFabricacao?: number | string;
  destinacao?: string;
  vaultSpaceId?: string;
  departmentId?: string;
  unitId?: string;
  linkedWeaponCautelaId?: string;
  linkedWeaponSerialNumber?: string;
  linkedWeaponModel?: string;
  linkedWeaponType?: string;
  linkedWeaponStatus?: CautelaArmaStatus;
  linkedWeaponMagazineQty?: number;
  linkedWeaponVaultSpaceId?: string;
  linkedWeaponHadShots?: boolean;
  linkedWeaponShotsFired?: number;
  linkedWeaponConditions?: string;
  linkedWeaponDefectDesc?: string;
  linkedWeaponHadMalfunction?: boolean;
  linkedWeaponMalfunctionDesc?: string;
  linkedWeaponReturnedMags?: number;
  weaponId?: string;
  requesterId: string;
  requesterName: string;
  requesterMasp: string;
  requesterCargo?: string;
  reason: string;
  requestDate: string;
  status: CautelaMunicaoStatus;
  armorerId?: string;
  armorerName?: string;
  armorerMasp?: string;
  authorizedAt?: string;
  seraDevolvida: boolean;
  returnedQuantity?: number;
  returnedAt?: string;
  returnArmorerId?: string;
  returnArmorerName?: string;
  observations?: string;
  createdAt: string;
  updatedAt?: string;
}

export const isUserExplosivista = (user?: User | null): boolean => {
  if (!user) return false;
  const role = user.activeRole || user.role;
  return role === 'Explosivista' || (Boolean(user.cargo) && user.cargo.toLowerCase().includes('explosivista'));
};

export const isMeafUnitObj = (unit?: Pick<Unit, 'id' | 'name'> | null, unitId?: string | null): boolean => {
  const idClean = String(unit?.id || unitId || '').toLowerCase().trim();
  if (idClean === 'unit-acad-meaf') return true;
  const normName = String(unit?.name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
  if (!normName) return false;
  return normName === 'MEAF' || /\bMEAF\b/.test(normName) || normName.includes('MEAF');
};

export const canAccessGestaoCursos = (
  user?: User | null,
  units?: Unit[],
  departments?: Department[]
): boolean => {
  if (!user) return false;
  const role = String(user.activeRole || user.role || '');
  if (role === 'Administrador' || role === 'Administrativo' || role === 'Geral') return true;
  const userDept = Array.isArray(departments) ? departments.find(d => d.id === user.departmentId) : undefined;
  const isAcadepol = isAcadepolDepartmentObj(userDept, user.departmentId);
  if (role === 'Armeiro' && isAcadepol) return true;
  if (!user.isCourseCoordinator) return false;
  const userUnit = Array.isArray(units) ? units.find(u => u.id === user.unitId) : undefined;
  return isMeafUnitObj(userUnit, user.unitId);
};

export const isAcadepolDepartmentObj = (dept?: Department | null, departmentId?: string | null): boolean => {
  const normId = String(departmentId || dept?.id || '').trim().toUpperCase();
  if (normId === 'DEPT-ACAD' || normId.includes('ACADEPOL')) return true;
  if (!dept) return false;
  const normCode = String(dept.code || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
  if (normCode === 'ACADEPOL' || normCode.includes('ACADEPOL')) return true;
  const normName = String(dept.name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
  if (!normName) return false;
  return normName.includes('ACADEPOL') || normName.includes('ACADEMIA DE POLICIA');
};

export const canAccessQrCodeModule = (user?: User | null, departments?: Department[]): boolean => {
  if (!user) return false;
  const role = String(user.activeRole || user.role || '');
  if (role === 'Administrador' || role === 'Administrativo' || role === 'Geral') return true;
  const isAllowedRole =
    role === 'Armeiro' ||
    role === 'Administrador' ||
    role === 'Administrativo';
  if (!isAllowedRole) return false;
  const userDept = Array.isArray(departments)
    ? departments.find(d => d.id === user.departmentId)
    : undefined;
  return isAcadepolDepartmentObj(userDept, user.departmentId);
};

export const getAllowedModulesForUser = (
  user?: User | null,
  units?: Unit[],
  departments?: Department[],
  externalUnitIds?: Set<string>
): ModuleType[] => {
  if (!user) return ['meu-perfil'];

  const role = user.activeRole || user.role;
  const userDept = Array.isArray(departments) ? departments.find(d => d.id === user.departmentId) : undefined;
  const isAcadepolUser = isAcadepolDepartmentObj(userDept, user.departmentId);

  const appendCoordinatorModules = (modules: ModuleType[]): ModuleType[] => {
    const merged = [...modules];
    if (user.isCourseCoordinator) {
      const coordinatorModules: ModuleType[] = [
        'cursos',
        'calendario'
      ];
      for (const mod of coordinatorModules) {
        if (!merged.includes(mod)) {
          merged.push(mod);
        }
      }
      if (canAccessGestaoCursos(user, units, departments) && !merged.includes('gestao-cursos')) {
        merged.push('gestao-cursos');
      }
    }
    if ((role === 'Armeiro' || role === 'Administrador' || (role as string) === 'Administrativo') && isAcadepolUser) {
      const acadepolStaffModules: ModuleType[] = [
        'cursos',
        'gestao-cursos',
        'ensino-continuado',
        'gerencia-cursos',
        'calendario',
        'permutas-aulas'
      ];
      for (const mod of acadepolStaffModules) {
        if (!merged.includes(mod)) {
          merged.push(mod);
        }
      }
    }
    if (user.isTeacher) {
      if (!merged.includes('calendario')) {
        merged.push('calendario');
      }
      if (!merged.includes('permutas-aulas')) {
        merged.push('permutas-aulas');
      }
    }
    if (user.isCourseCoordinator && !merged.includes('permutas-aulas')) {
      merged.push('permutas-aulas');
    }
    const hasUnitCanilAccess = canUserAccessCanil(user, units, departments, externalUnitIds);
    if (hasUnitCanilAccess && !merged.includes('veterinario')) {
      const relIdx = merged.indexOf('relatorio');
      if (relIdx >= 0) {
        merged.splice(relIdx, 0, 'veterinario');
      } else {
        merged.push('veterinario');
      }
    } else if (!hasUnitCanilAccess) {
      const vetIdx = merged.indexOf('veterinario');
      if (vetIdx >= 0) merged.splice(vetIdx, 1);
    }
    const hasPlantaoAccess = canUserAccessRelatorioPlantao(user, units, departments, externalUnitIds);
    if (user.gerenciarPlantaoEscala && !merged.includes('usuarios')) {
      const insertIdx = merged.indexOf('pop');
      if (insertIdx >= 0) {
        merged.splice(insertIdx, 0, 'usuarios');
      } else {
        const manualIdx = merged.indexOf('manual');
        if (manualIdx >= 0) {
          merged.splice(manualIdx, 0, 'usuarios');
        } else {
          merged.push('usuarios');
        }
      }
    }
    if (user.gerenciarPlantaoEscala && hasPlantaoAccess && !merged.includes('relatorio-plantao')) {
      const relIdx = merged.indexOf('relatorio');
      if (relIdx >= 0) {
        merged.splice(relIdx, 0, 'relatorio-plantao');
      } else {
        merged.push('relatorio-plantao');
      }
    }
    if (!hasPlantaoAccess) {
      const plantaoIdx = merged.indexOf('relatorio-plantao');
      if (plantaoIdx >= 0) merged.splice(plantaoIdx, 1);
    }
    if (canAccessQrCodeModule(user, departments) && !merged.includes('qr-code')) {
      const manualIdx = merged.indexOf('manual');
      if (manualIdx >= 0) {
        merged.splice(manualIdx, 0, 'qr-code');
      } else {
        merged.push('qr-code');
      }
    }
    let finalModules = merged;
    if (
      role !== 'Geral' &&
      role !== 'Administrador' &&
      (role as string) !== 'Administrativo' &&
      !(role === 'Armeiro' && isAcadepolUser) &&
      user.isTeacher &&
      String(user.teacherSubject || '').trim()
    ) {
      finalModules = finalModules.filter(m => m !== 'cursos' && m !== 'gestao-cursos');
    }
    if (!user.canMoveWeapons) {
      finalModules = finalModules.filter(m => m !== 'cautela-armas');
    }
    if (!user.canMoveAmmunition) {
      finalModules = finalModules.filter(m => m !== 'cautela-municoes');
    }
    return finalModules;
  };

  // 1. Geral (acesso irrestrito a todos os módulos do sistema, respeitando permissão de movimentação de armas/munições)
  if (role === 'Geral') {
    let geralModules: ModuleType[] = [
      'meu-perfil',
      'cautela-armas',
      'cautela-municoes',
      'cautela-materiais',
      'explosivos',
      'armas',
      'municoes',
      'unidade',
      'usuarios',
      'cofre',
      'movimentacoes',
      'materiais',
      'iniciar-aula-mobile',
      'cursos',
      'gestao-cursos',
      'ensino-continuado',
      'gerencia-cursos',
      'calendario',
      'permutas-aulas',
      'certificados',
      'veterinario',
      'pop',
      'relatorio-plantao',
      'relatorio',
      'whatsapp',
      'qr-code',
      'manual'
    ];
    if (!user.canMoveWeapons) {
      geralModules = geralModules.filter(m => m !== 'cautela-armas');
    }
    if (!user.canMoveAmmunition) {
      geralModules = geralModules.filter(m => m !== 'cautela-municoes');
    }
    return geralModules;
  }

  // 2. Armeiro
  if (role === 'Armeiro') {
    return appendCoordinatorModules([
      'meu-perfil',
      'cautela-armas',
      'cautela-municoes',
      'cautela-materiais',
      'explosivos',
      'armas',
      'municoes',
      'unidade',
      'usuarios',
      'cofre',
      'movimentacoes',
      'materiais',
      'permutas-aulas',
      'pop',
      'relatorio-plantao',
      'relatorio',
      'manual'
    ]);
  }

  // 3. Administrador
  if (role === 'Administrador' || (role as string) === 'Administrativo') {
    return appendCoordinatorModules([
      'meu-perfil',
      'cautela-armas',
      'cautela-municoes',
      'cautela-materiais',
      'explosivos',
      'armas',
      'municoes',
      'unidade',
      'usuarios',
      'cofre',
      'movimentacoes',
      'materiais',
      'cursos',
      'ensino-continuado',
      'gerencia-cursos',
      'gestao-cursos',
      'iniciar-aula-mobile',
      'calendario',
      'certificados',
      'pop',
      'relatorio-plantao',
      'relatorio',
      'whatsapp',
      'qr-code',
      'permutas-aulas',
      'manual'
    ]);
  }

  // 4. Explosivista
  if (role === 'Explosivista') {
    return appendCoordinatorModules([
      'meu-perfil',
      'cautela-armas',
      'cautela-municoes',
      'cautela-materiais',
      'explosivos',
      'materiais',
      'unidade',
      'cofre',
      'pop',
      'relatorio-plantao',
      'relatorio',
      'manual'
    ]);
  }

  // 5. Operador Canino
  if (role === 'operador_canino') {
    return appendCoordinatorModules([
      'meu-perfil',
      'veterinario',
      'pop',
      'relatorio-plantao',
      'relatorio',
      'manual'
    ]);
  }

  // 6. Policial
  if (role === 'Policial') {
    const policeModules: ModuleType[] = [
      'meu-perfil',
      'cautela-armas',
      'cautela-municoes',
      'cautela-materiais',
      'pop',
      'relatorio-plantao',
      'relatorio',
      'manual'
    ];
    if (isUserExplosivista(user)) {
      policeModules.push('explosivos');
    }
    return appendCoordinatorModules(policeModules);
  }

  // Padrão de segurança
  return appendCoordinatorModules([
    'meu-perfil',
    'cautela-armas',
    'cautela-municoes',
    'cautela-materiais',
    'manual'
  ]);
};

// --- MÓDULO WHATSAPP (META WHATSAPP BUSINESS CLOUD API) ---
export type WhatsappAmbiente = 'TESTE' | 'PRODUCAO';
export type WhatsappTemplateCategoria = 'UTILITY' | 'AUTHENTICATION' | 'MARKETING';
export type WhatsappTemplateHeaderTipo = 'NONE' | 'TEXT' | 'IMAGE' | 'DOCUMENT' | 'VIDEO';
export type WhatsappDestinatarioTipo =
  | 'USUARIO_DESTINO'
  | 'RESPONSAVEL_UNIDADE'
  | 'ADMINISTRADORES'
  | 'NUMERO_FIXO';

export type WhatsappModoAtendimento = 'BOT_INTERNO' | 'MAKE' | 'AMBOS';

export interface WhatsappApiConfig {
  id: string;
  ambiente: WhatsappAmbiente;
  ativo: boolean;
  nomePerfilExibicao: string;
  numeroTelefoneExibicao: string;
  apiVersion: string;
  phoneNumberId: string;
  wabaId: string;
  metaAppId: string;
  hasAccessToken: boolean;
  accessTokenMasked: string;
  hasAppSecret: boolean;
  appSecretMasked: string;
  webhookVerifyToken: string;
  callbackUrlPublica: string;
  numeroTestePadrao: string;
  modoAtendimento: WhatsappModoAtendimento;
  makeWebhookAtivo: boolean;
  makeWebhookUrl: string;
  makeEncaminharStatus: boolean;
  hasMakeWebhookSecret: boolean;
  makeWebhookSecretMasked: string;
  hasMakeApiKey: boolean;
  makeApiKeyMasked: string;
  makeUltimoTesteStatus: 'CONECTADO' | 'ERRO' | 'NAO_TESTADO';
  makeUltimoTesteMensagem: string;
  makeUltimoTesteEm?: string | null;
  ultimoTesteStatus: 'CONECTADO' | 'ERRO' | 'NAO_TESTADO';
  ultimoTesteMensagem: string;
  ultimoTesteEm?: string | null;
  atualizadoPorNome?: string | null;
  updatedAt?: string | null;
}

export interface WhatsappTemplate {
  id: string;
  metaTemplateId?: string | null;
  nome: string;
  idioma: string;
  categoria: WhatsappTemplateCategoria;
  statusMeta: string;
  cabecalhoTipo: WhatsappTemplateHeaderTipo;
  cabecalhoTexto?: string | null;
  corpoTexto: string;
  rodapeTexto?: string | null;
  variaveisExemplo: string[];
  botoes?: Array<{ type: string; text: string; url?: string }>;
  origem: 'LOCAL' | 'META_SYNC';
  ativo: boolean;
  criadoPorNome?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface WhatsappRegraComunicacao {
  id: string;
  eventoSistema: string;
  nomeExibicao: string;
  descricao?: string | null;
  templateId?: string | null;
  templateNome?: string | null;
  destinatarioTipo: WhatsappDestinatarioTipo;
  numeroDestinoFixo?: string | null;
  mapeamentoVariaveis: string[];
  horarioInicio: string;
  horarioFim: string;
  respeitarSilencio: boolean;
  maxTentativas: number;
  ativo: boolean;
  atualizadoPorNome?: string | null;
  updatedAt?: string | null;
}

export interface WhatsappMensagemLog {
  id: string;
  direcao: 'SAIDA' | 'ENTRADA';
  telefoneDestino: string;
  telefoneOrigem?: string | null;
  usuarioDestinoId?: string | null;
  usuarioDestinoNome?: string | null;
  tipoMensagem: string;
  templateNome?: string | null;
  eventoSistema?: string | null;
  conteudoResumo?: string | null;
  metaMessageId?: string | null;
  statusEntrega: string;
  erroCodigo?: string | null;
  erroMensagem?: string | null;
  enviadoPorNome?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface WhatsappWebhookEvento {
  id: string;
  tipoEvento: string;
  assinaturaValida: boolean;
  wabaId?: string | null;
  phoneNumberId?: string | null;
  resumo?: string | null;
  payloadJson?: string | null;
  dataRecebimento?: string | null;
}

export interface WhatsappBotInteractiveButton {
  id: string;
  title: string;
}

export interface WhatsappBotListRow {
  id: string;
  title: string;
  description?: string;
}

export interface WhatsappBotReplyItem {
  kind: 'buttons' | 'list' | 'text' | 'document' | 'link';
  header?: string;
  body: string;
  footer?: string;
  buttons?: WhatsappBotInteractiveButton[];
  listButtonText?: string;
  listRows?: WhatsappBotListRow[];
  documentFilename?: string;
  documentCaption?: string;
  documentDownloadUrl?: string;
  actionUrl?: string;
  actionLabel?: string;
}

// =========================================================================
// MÓDULO RELATÓRIOS — ÍNDICES DE DESEMPENHO (FÍSICO E TÉCNICO / TÁTICO)
// =========================================================================

export type CategoriaDesempenho = 'FISICO' | 'TATICO';
export type TipoMarcaFisica = 'Execução' | 'Repetição' | 'Distância';
export type DificuldadeDesempenho = 'Fácil' | 'Médio' | 'Difícil' | 'Muito Difícil';
export type TipoArmaDesempenho = 'Fuzil' | 'Pistola' | 'Espingarda' | 'Submetralhadora';
export type ModoLancamentoDesempenho = 'INDIVIDUAL' | 'COLETIVO';
export type StatusGrupoDesempenho = 'ABERTO' | 'ENCERRADO';
export type TempoAprovacaoModo = 'MENOR_IGUAL' | 'MAIOR_IGUAL';
export type FatorDistribuicaoNota = 'MARCA' | 'TEMPO' | 'MARCA_TEMPO' | 'ACERTOS' | 'TIROS_TEMPO';
export type TipoFaixaDistribuicao = 'MARCA' | 'TEMPO';
export type ModoAvaliacaoDesempenho = 'PONTUACAO' | 'APTO_INAPTO';
export type ResultadoAptoInapto = 'APTO' | 'INAPTO';

export interface DesempenhoDistribuicaoFaixa {
  tipo?: TipoFaixaDistribuicao; // Usado em MARCA_TEMPO para combinar faixas de Tempo e Repetição/Marca no mesmo índice
  valor: number; // MARCA: unidade de medida; TEMPO: segundos; ACERTOS: qtd acertos; TIROS_TEMPO: qtd tiros/acertos
  tempoSegundos?: number | null; // Usado em TIROS_TEMPO (ex: 2 tiros em 1 segundo -> valor: 2, tempoSegundos: 1)
  pontos: number; // Pontuação/nota correspondente à faixa (em APTO_INAPTO: 1 = APTO, 0 = INAPTO)
  resultado?: ResultadoAptoInapto; // Usado quando modoAvaliacao === 'APTO_INAPTO'
}

export interface DesempenhoMarcador {
  id: string;
  categoria: CategoriaDesempenho;
  nome: string;
  modoAvaliacao?: ModoAvaliacaoDesempenho; // 'PONTUACAO' (padrão) ou 'APTO_INAPTO' (sem pontuação numérica, para FISICO)
  tipoMarca?: TipoMarcaFisica | null; // Obrigatório para FISICO: Execução, Repetição, Distância
  unidadeMedida?: string | null; // Ex: flexões, metros, execuções, pontos
  valorReferencia?: number | null; // Ex: 1000 (metros) — opcional
  usaTempo: boolean; // Para FISICO pode ser false (sem tempo min/max/aprovação)
  tempoMinSegundos?: number | null;
  tempoMaxSegundos?: number | null;
  tempoAprovacaoSegundos?: number | null;
  tempoAprovacaoModo?: TempoAprovacaoModo; // 'MENOR_IGUAL' (invertido: <= alvo) ou 'MAIOR_IGUAL' (normal: >= alvo)
  notaMinima: number;
  notaMaxima: number;
  notaAprovacao: number;
  usaDistribuicaoNota?: boolean; // Habilita cálculo automático de nota/aptidão por faixas/divisões
  fatorDistribuicao?: FatorDistribuicaoNota | null; // 'MARCA', 'TEMPO', 'MARCA_TEMPO', 'ACERTOS' ou 'TIROS_TEMPO'
  regrasDistribuicao?: DesempenhoDistribuicaoFaixa[];
  dificuldade: DificuldadeDesempenho | string;
  teveTiro: boolean; // Para TATICO
  tipoArma?: TipoArmaDesempenho | null;
  quantidadeTiros?: number | null; // Quantidade de tiros geral (ex: 30)
  quantidadeTirosPontuados?: number | null; // Quantidade dos tiros selecionados que serão pontuados na prova (ex: 10)
  descricao?: string | null; // Máx 200 linhas
  departmentId?: string | null;
  unitId?: string | null;
  criadorId: string;
  criadorNome: string;
  ativo: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface DesempenhoAtividade {
  id: string;
  categoria: CategoriaDesempenho;
  nome: string;
  dataAtividade: string; // YYYY-MM-DD
  horaAtividade: string; // HH:mm
  descricao: string; // Máx 500 caracteres
  marcadoresIds: string[];
  marcadores?: DesempenhoMarcador[];
  departmentId?: string | null;
  unitId?: string | null;
  criadorId: string;
  criadorNome: string;
  ativo: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface DesempenhoGrupoParticipante {
  usuarioId: string;
  usuarioNome: string;
  usuarioMasp?: string;
  usuarioCargo?: string;
  usuarioUnitId?: string | null;
  usuarioUnitName?: string | null;
}

export interface DesempenhoResultado {
  id: string;
  grupoId: string;
  grupoNome?: string;
  grupoStatus?: StatusGrupoDesempenho;
  atividadeId: string;
  atividadeNome?: string;
  marcadorId: string;
  usuarioId: string;
  usuarioNome: string;
  usuarioMasp?: string;
  usuarioUnitId?: string | null;
  usuarioUnitName?: string | null;
  categoria: CategoriaDesempenho;
  marcadorNome: string;
  tipoMarca?: TipoMarcaFisica | null;
  unidadeMedida?: string | null;
  dataAvaliacao: string; // YYYY-MM-DD
  horaAvaliacao?: string | null; // HH:mm
  valorMarca?: number | null; // Ex: 35 (flexões), 2400 (metros)
  tempoSegundos?: number | null; // Ex: 60 ou 1.50 (segundos, suporta frações para tiro tático)
  notaObtida: number; // Ex: 10
  notaMaxRef: number;
  notaMinRef?: number;
  notaAprovacaoRef: number;
  modoAvaliacaoRef?: ModoAvaliacaoDesempenho;
  tempoAprovacaoRef?: number | null;
  tempoAprovacaoModoRef?: TempoAprovacaoModo | null;
  aprovado: boolean;
  ausente?: boolean;
  ausenciaInformada?: boolean | null;
  teveTiro: boolean;
  tipoArma?: TipoArmaDesempenho | null;
  tirosEfetuados?: number | null;
  quantidadeTirosPontuadosRef?: number | null;
  acertosTiros?: number | null;
  taxaAcertoPorSegundo?: number | null;
  observacoes?: string | null;
  lancadoPorId?: string;
  lancadoPorNome?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type TrimestreDesempenho = 1 | 2 | 3 | 4;

export interface DesempenhoGrupo {
  id: string;
  atividadeId: string;
  atividadeNome: string;
  atividadeDescricao?: string;
  nomeGrupo: string;
  categoria: CategoriaDesempenho;
  modoLancamento: ModoLancamentoDesempenho;
  dataPrevista: string; // YYYY-MM-DD
  horaPrevista: string; // HH:mm
  trimestre?: TrimestreDesempenho | null;
  status: StatusGrupoDesempenho;
  encerradoEm?: string | null;
  encerradoPorId?: string | null;
  encerradoPorNome?: string | null;
  departmentId?: string | null;
  unitId?: string | null;
  criadorId: string;
  criadorNome: string;
  participantes: DesempenhoGrupoParticipante[];
  marcadores: DesempenhoMarcador[];
  resultados: DesempenhoResultado[];
  createdAt?: string;
  updatedAt?: string;
}

// =========================================================================
// MÓDULO GESTÃO DE CURSOS (MEAF — COORDENAÇÃO DE CURSOS)
// =========================================================================

export type GestaoCursosTipoCaixa = 'ARMAS' | 'MATERIAIS';
export type GestaoCursosStatusCaixa = 'No Cofre' | 'Aguardando Assinatura' | 'Em Aula';
export type GestaoCursosStatusRemessa =
  | 'AGUARDANDO_ASSINATURA_PROFESSOR'
  | 'EM_AULA'
  | 'AULA_INICIADA'
  | 'AULA_ENCERRADA'
  | 'AGUARDANDO_RECEBIMENTO_MEAF'
  | 'DEVOLVIDA'
  | 'CANCELADA';

export interface GestaoCursosCaixaItem {
  id: string;
  caixaId: string;
  tipoItem: 'ARMA' | 'MATERIAL';
  armaId?: string | null;
  materialId?: string | null;
  cofreOrigemId?: string | null;
  quantidade: number;
  descricaoSnapshot?: string | null;
  // Dados enriquecidos ao vivo do cofre/cadastro
  weaponType?: string;
  weaponManufacturer?: string;
  weaponModel?: string;
  weaponCaliber?: string;
  weaponSerialNumber?: string;
  weaponStatus?: string;
  materialNome?: string;
  materialTipoNome?: string;
  materialNumeroSerie?: string | null;
  materialLocalGuarda?: string;
  vaultCode?: string;
}

export interface GestaoCursosCaixa {
  id: string;
  nome: string;
  tipoCaixa: GestaoCursosTipoCaixa;
  tipoCurso: AcademyCourseType;
  descricao?: string | null;
  departmentId?: string | null;
  unitId: string;
  status: GestaoCursosStatusCaixa;
  remessaAtivaId?: string | null;
  turmaAtual?: string | null;
  professoresAtuais?: string | null;
  criadoPorId?: string | null;
  criadoPorNome?: string | null;
  createdAt?: string;
  updatedAt?: string;
  itens: GestaoCursosCaixaItem[];
}

export interface GestaoCursosRemessaItemSnapshot {
  tipoItem: 'ARMA' | 'MATERIAL';
  armaId?: string | null;
  materialId?: string | null;
  cofreOrigemId?: string | null;
  quantidade: number;
  // Campos de arma
  weaponType?: string;
  weaponManufacturer?: string;
  weaponModel?: string;
  weaponCaliber?: string;
  weaponSerialNumber?: string;
  // Campos de material
  materialNome?: string;
  materialTipoNome?: string;
  materialDescricaoCompleta?: string;
  descricaoSnapshot?: string;
  // Campos de pane / manutenção
  retiradaPane?: boolean;
  paneDefeito?: string;
  paneDescricao?: string;
  paneProfessor?: string;
  paneTirosAula?: number;
  caixaOrigemNome?: string;
}

export interface GestaoCursosRemessaCaixa {
  id: string;
  remessaId: string;
  caixaId: string;
  caixaNome: string;
  tipoCaixa: GestaoCursosTipoCaixa;
  itensSnapshot: GestaoCursosRemessaItemSnapshot[];
  devolvida: boolean;
  dataDevolucao?: string | null;
}

export interface GestaoCursosRemessaMunicao {
  id: string;
  remessaId: string;
  estoqueMunicaoId: string;
  cofreId: string;
  cofreCodigo?: string | null;
  calibreId: string;
  calibreNome: string;
  fabricante?: string | null;
  lote?: string | null;
  tipoMunicao?: string | null;
  quantidadePrevista: number;
  quantidadeEnviada: number;
  margem10Pct?: number;
  qtdArredondada?: number;
  margemExtraMeaf?: number;
  quantidadeUtilizada: number;
  quantidadeSobraDevolvida: number;
  debitadaCofre: boolean;
  cofreDevolucaoId?: string | null;
  dataDebito?: string | null;
  dataDevolucao?: string | null;
}

export type GestaoCursosTipoRecibo =
  | 'ARMAS_MATERIAIS'
  | 'MUNICOES'
  | 'SOBRA_MUNICOES'
  | 'PANE_MANUTENCAO'
  | 'COMPLETO';

export type GestaoCursosLocalEntrega = 'EM_MAOS' | 'COFRE_ESTANDE' | 'SETOR_MEAF';

export type GestaoCursosDefeitoTipo =
  | 'Ejeção'
  | 'Extração'
  | 'Percussão'
  | 'Parada de Cano'
  | 'Desconhecido'
  | 'Outros';

export type GestaoCursosStatusPane =
  | 'RETIRADA_CAIXA'
  | 'RECEBIDA_MEAF'
  | 'MANUTENCAO_CONCLUIDA';

export interface GestaoCursosPaneArma {
  id: string;
  remessaId: string;
  reciboPaneRemessaId?: string | null;
  caixaId?: string | null;
  caixaNome?: string | null;
  armaId: string;
  numeroSerieArma: string;
  tipoArma?: string | null;
  calibreArma?: string | null;
  fabricanteArma?: string | null;
  modeloArma?: string | null;
  defeitoTipo: GestaoCursosDefeitoTipo;
  defeitoDescricao?: string | null;
  tirosAulaPane: number;
  tirosAcumuladosTotal: number;
  professorRelatoId: string;
  professorRelatoNome: string;
  professorRelatoMasp?: string | null;
  statusPane: GestaoCursosStatusPane;
  recebidaMeafPorId?: string | null;
  recebidaMeafPorNome?: string | null;
  recebidaMeafEm?: string | null;
  manutencaoDescricao?: string | null;
  manutencaoConcluidaEm?: string | null;
  manutencaoIdFk?: string | null;
  cofreDestinoId?: string | null;
  createdAt: string;
}

export interface GestaoCursosRemessa {
  id: string;
  protocolo: string;
  tipoRecibo?: GestaoCursosTipoRecibo;
  tipoCurso: AcademyCourseType;
  cursoId?: string | null;
  cursoNome?: string | null;
  turmaId?: string | null;
  turmaCodigo: string;
  quantidadeAlunos: number;
  planoAulaId?: string | null;
  planoAulaNome?: string | null;
  numeroAula: number;
  tituloAula?: string | null;
  classificacaoAula?: LessonContentClassification | string | null;
  dataAula?: string | null; // YYYY-MM-DD
  horarioInicio?: string | null; // HH:mm
  horarioFim?: string | null; // HH:mm
  salaAula?: string | null;
  siglaDisciplina?: string | null;
  localEntrega?: GestaoCursosLocalEntrega;
  remessaOrigemId?: string | null;
  professorAnteriorNome?: string | null;
  professorAnteriorMasp?: string | null;
  tirosAcumuladosLinha?: number;
  tirosAulaAtual?: number;
  reciboPendente?: boolean;
  unitId: string;
  departmentId?: string | null;
  status: GestaoCursosStatusRemessa;
  remetenteUserId: string;
  remetenteNome: string;
  remetenteMasp: string;
  assinaturaRemetenteHash: string;
  assinaturaRemetenteEm: string;
  professorUserId: string;
  professorNome: string;
  professorMasp: string;
  professoresEquipeNomes?: string | null;
  professoresConfirmados?: string | null;
  assinaturaProfessorHash?: string | null;
  assinaturaProfessorEm?: string | null;
  aulaIniciadaEm?: string | null;
  aulaFechadaEm?: string | null;
  devolucaoAssinadaProfessorEm?: string | null;
  devolucaoAssinadaCofreEm?: string | null;
  devolvidoPorNome?: string | null;
  recebidoDevolucaoNome?: string | null;
  observacoes?: string | null;
  observacoesDevolucao?: string | null;
  createdAt: string;
  updatedAt?: string;
  caixas: GestaoCursosRemessaCaixa[];
  municoes: GestaoCursosRemessaMunicao[];
  panes?: GestaoCursosPaneArma[];
}

export type GestaoCursosNivelEstoque = 'VERMELHO' | 'AMARELO' | 'VERDE';

export interface GestaoCursosAlunoTiroResultado {
  numeroTiro: number;
  notaInformada: number | null;
  tempoStatus: LessonExamTimeRule;
  tempoValido: boolean;
  pontuacaoComputada: number;
}

export interface GestaoCursosAulaAlunoRegistro {
  id: string;
  sessaoId: string;
  aulaChave?: string;
  alunoId: string;
  alunoNome: string;
  alunoMasp?: string | null;
  presente: boolean;
  justificativaFalta?: string | null;
  notaProva?: number | null;
  aprovado?: boolean | null;
  tirosLancados?: GestaoCursosAlunoTiroResultado[] | null;
  observacao?: string | null;
  versao?: number;
  presencaPorUserId?: string | null;
  presencaPorNome?: string | null;
  notaPorUserId?: string | null;
  notaPorNome?: string | null;
  atualizadoPorUserId?: string | null;
  atualizadoPorNome?: string | null;
  atualizadoEm?: string | null;
  updatedAt?: string | null;
}

export interface GestaoCursosAulaSessao {
  id: string;
  aulaChave: string;
  cursoId?: string;
  cursoNome?: string | null;
  dataAula: string; // YYYY-MM-DD
  slotId?: string;
  horarioInicio?: string | null;
  horarioFim?: string | null;
  salaAula?: string | null;
  turmaId?: string | null;
  turmaCodigo: string;
  siglaDisciplina?: string;
  numeroAula: number;
  tituloAula?: string | null;
  tituloMapa?: string | null;
  avaliacaoTipo: LessonExamType;
  notaMaxima?: number | null;
  notaMinima?: number | null;
  provaTirosConfig?: LessonExamShotSpec[] | null;
  descricaoMapa?: string | null;
  status: 'ABERTA' | 'ENCERRADA';
  professoresConfirmados?: string | null;
  abertaPorUserId: string;
  abertaPorNome: string;
  abertaPorMasp?: string | null;
  abertaEm: string;
  encerradaEm?: string | null;
  encerradaPorUserId?: string | null;
  encerradaPorNome?: string | null;
  updatedAt?: string | null;
  alunos: GestaoCursosAulaAlunoRegistro[];
}

export type GestaoCursosPermutaStatus =
  | 'PENDENTE'
  | 'DEFERIDA'
  | 'INDEFERIDA'
  | 'DEVOLVIDA_CORRECAO';
export type GestaoCursosPermutaTipo = 'PERMUTA' | 'TROCA_AULA';
export type GestaoCursosPermutaTipoCurso = 'FORMACAO' | 'ITINERANTE';
export type GestaoCursosPermutaTipoDeferimento =
  | 'CIENTE_CHEFIA'
  | 'INTEMPESTIVIDADE_RECUSA'
  | 'TROCA_AULA';

export interface GestaoCursosPermuta {
  id: string;
  protocolo: string;
  tipo: GestaoCursosPermutaTipo;
  tipoCurso: GestaoCursosPermutaTipoCurso;
  status: GestaoCursosPermutaStatus;
  cursoId?: string | null;
  cursoNome?: string | null;
  cursoModulo?: string | null;
  cursoAno?: number | null;
  departamentoId?: string | null;
  departamentoNome?: string | null;
  turmaId?: string | null;
  turmaCodigo: string;
  siglaDisciplina?: string | null;
  disciplinaNome?: string | null;
  numeroAula: number;
  dataAula: string; // YYYY-MM-DD
  slotId?: string | null;
  horarioInicio?: string | null;
  horarioFim?: string | null;
  periodoAula?: string | null;
  salaAula?: string | null;
  aulaChave: string;
  solicitanteUserId?: string | null;
  solicitanteNome: string;
  solicitanteMasp?: string | null;
  postoSolicitante?: TeacherLevel | null;
  modoSubstituicao01?: 'SUBSTITUIR_01' | 'PROMOVER_02' | null;
  professor02PromovidoUserId?: string | null;
  professor02PromovidoNome?: string | null;
  substitutoUserId?: string | null;
  substitutoNome: string;
  substitutoMasp?: string | null;
  postoSubstituto?: TeacherLevel | null;
  motivo?: string | null;
  assinaturaSolicitanteHash?: string | null;
  assinaturaSolicitanteEm?: string | null;
  assinaturaSubstitutoHash?: string | null;
  assinaturaSubstitutoEm?: string | null;
  assinaturaMeafUserId?: string | null;
  assinaturaMeafNome?: string | null;
  assinaturaMeafMasp?: string | null;
  assinaturaMeafHash?: string | null;
  assinaturaMeafEm?: string | null;
  tipoDeferimento?: GestaoCursosPermutaTipoDeferimento | null;
  deferidaIntempestividade?: boolean;
  devolvidaPorUserId?: string | null;
  devolvidaPorNome?: string | null;
  devolvidaMotivo?: string | null;
  devolvidaEm?: string | null;
  corrigidaPorUserId?: string | null;
  corrigidaPorNome?: string | null;
  corrigidaEm?: string | null;
  excluidaPorUserId?: string | null;
  excluidaPorNome?: string | null;
  excluidaEm?: string | null;
  indeferidaPorUserId?: string | null;
  indeferidaPorNome?: string | null;
  indeferidaMotivo?: string | null;
  indeferidaEm?: string | null;
  criadoEm: string;
  atualizadoEm?: string | null;
}

export interface GestaoCursosHoraAula {
  id: string;
  professorId: string;
  professorNome: string;
  professorMasp?: string | null;
  materia: string;
  origem: 'CFTP' | 'ITINERANTE';
  descricaoAula?: string | null;
  turma?: string | null;
  dataAula: string;
  horario?: string | null;
  departamento?: string | null;
  cursoId?: string | null;
  cursoNome?: string | null;
  horas: number;
  anoFolha: number;
  mesFolha: number;
  criadoEm?: string | null;
}

export interface GestaoCursosFolhaConfig {
  id: string;
  ano: number;
  mes: number;
  diaFechamento: number;
  dataInicio: string;
  dataFim: string;
  horasAulaMes?: number;
  horasAulaAno?: number;
  criadoPorId?: string | null;
  criadoPorNome?: string | null;
  criadoPorMasp?: string | null;
  atualizadoPorId?: string | null;
  atualizadoPorNome?: string | null;
  atualizadoPorMasp?: string | null;
  criadoEm?: string | null;
  atualizadoEm?: string | null;
}

export interface GestaoCursosFolhaParametroAnual {
  id: string;
  ano: number;
  horasAulaMes: number;
  horasAulaAno: number;
  criadoPorId?: string | null;
  criadoPorNome?: string | null;
  criadoPorMasp?: string | null;
  atualizadoPorId?: string | null;
  atualizadoPorNome?: string | null;
  atualizadoPorMasp?: string | null;
  criadoEm?: string | null;
  atualizadoEm?: string | null;
}

export interface GestaoCursosFolhaConfigHistorico {
  id: string;
  folhaConfigId: string;
  ano: number;
  mes: number;
  operacao: 'CRIAR' | 'EDITAR' | 'ALTERAR_LIMITES';
  diaFechamentoAnterior?: number | null;
  dataInicioAnterior?: string | null;
  dataFimAnterior?: string | null;
  diaFechamentoNovo?: number | null;
  dataInicioNovo?: string | null;
  dataFimNovo?: string | null;
  horasAulaMesAnterior?: number | null;
  horasAulaAnoAnterior?: number | null;
  horasAulaMesNovo?: number | null;
  horasAulaAnoNovo?: number | null;
  atualizadoPorId?: string | null;
  atualizadoPorNome?: string | null;
  atualizadoPorMasp?: string | null;
  ipOrigem?: string | null;
  criadoEm: string;
}

// ============================================================================
// MÓDULO POP (PLANEJAMENTO OPERACIONAL POLICIAL — GERÊNCIA E APOIO)
// ============================================================================

export type PopTipo = 'GERENCIA' | 'APOIO';
export type PopStatus = 'ABERTO' | 'ENCERRADO';

export interface PopCidadeItem {
  uf: string;
  municipio: string;
}

export interface PopLocalPonto {
  id: string;
  nome: string;
  endereco: string;
  cidade?: string;
  uf?: string;
  lat?: number | null;
  lng?: number | null;
  rating?: number | null;
  userRatingCount?: number | null;
  telefone?: string;
  mapsUri?: string;
  directionsUri?: string;
  manual?: boolean;
  origem?: string;
}

export interface PopHospedagem extends PopLocalPonto {
  priceLevel?: string;
  precoEstimado?: string;
  precoInformado?: string;
  distanciaBriefingKm?: number | null;
  tempoBriefingMin?: number | null;
}

export type PopAerodromoTipo = 'AEROPORTO' | 'PISTA_POUSO' | 'HELIPORTO';

export interface PopAerodromo extends PopLocalPonto {
  tipo: PopAerodromoTipo;
}

export type PopHospitalReferencia = PopLocalPonto;
export type PopLocalAereo = PopLocalPonto & {
  tipo?: PopAerodromoTipo | string;
  observacao?: string;
};

export interface PopUnidadeApoio {
  departmentId: string;
  departmentName: string;
  departmentSigla?: string;
  unitId: string;
  unitName: string;
  unitSigla?: string;
  hasCanil?: boolean;
  hasAircraft?: boolean;
  distanciaBriefingKm?: number | null;
  tempoVooBriefingMin?: number | null;
  grupoHospedagemId?: string | null;
}

export interface PopDepartamentoApoio {
  departmentId: string;
  departmentName: string;
  departmentSigla?: string;
  grupoHospedagemId?: string | null;
}

export type PopPernoiteModo = 'UNICO' | 'POR_DEPARTAMENTO';

export interface PopGrupoHospedagem {
  id: string;
  nome: string;
  cidade: PopCidadeItem;
  hospedagens: PopHospedagem[];
  custoEstimadoDiaria?: number | null;
  quantidadeDiarias?: number | null;
  observacoes?: string;
}

export interface PopPernoiteDepartamento {
  departmentId: string;
  departmentName: string;
  departmentSigla?: string;
  grupoHospedagemId?: string | null;
  cidade?: PopCidadeItem;
  cidadesPernoite?: PopCidadeItem[];
  hospedagens: PopHospedagem[];
}

export type PopPontoTaticoAereoTipo =
  | 'POUSO_EMERGENCIA'
  | 'EMBARQUE_FERIDOS'
  | 'EXTRACAO_EMERGENCIA'
  | 'HOSPITAL_APOIO'
  | 'VETERINARIA_APOIO'
  | 'PERNOITE_AERONAVE'
  | 'PONTO_OPERACIONAL';

export interface PopPontoTaticoAereo {
  id: string;
  tipo: PopPontoTaticoAereoTipo;
  nome: string;
  endereco?: string;
  observacao?: string;
  lat: number;
  lng: number;
  criadoPorId?: string;
  criadoPorNome?: string;
  criadoEm?: string;
}

export interface PopAutoridadeResponsavel {
  userId: string;
  name: string;
  cargo: string;
  telefone: string;
  masp?: string;
  unitName?: string;
}

export interface PopGestorAuxiliar {
  userId: string;
  name: string;
  cargo?: string;
  telefone?: string;
  masp?: string;
  unitId?: string;
  unitName?: string;
  unitSigla?: string;
  departmentId?: string;
  departmentName?: string;
  departmentSigla?: string;
}

export type PopContatoLogisticaFuncao =
  | 'LOGISTICA_DEPARTAMENTO'
  | 'LOGISTICA_UNIDADE'
  | 'LOGISTICA_ALVO'
  | 'CHEFE_EQUIPE';

export interface PopContatoLogisticaApoio {
  id: string;
  funcao: PopContatoLogisticaFuncao;
  funcaoLabel?: string;
  userId: string;
  name: string;
  cargo: string;
  telefone: string;
  masp?: string;
  departmentId?: string;
  departmentName?: string;
  unitId?: string;
  unitName?: string;
  alvoId?: string;
  alvoLabel?: string;
}

export type PopAlvoGrauRisco = 'BAIXO' | 'MEDIO' | 'ALTO' | 'EXTREMO';
export type PopAlvoPrioridade = 'PESSOA' | 'IMOVEL';
export type PopAlvoArmaNivel = 'SUSPEITA' | 'CERTEZA';
export type PopAlvoApreensaoTipo = 'ELETRONICOS' | 'ARMAS' | 'INSTRUMENTOS_DIVERSOS';
export type PopAlvoTipoImovel =
  | 'CASA'
  | 'CASA_GEMINADA'
  | 'PREDIO'
  | 'COMERCIO'
  | 'SITIO_CHACARA'
  | 'OUTRO';

export interface PopAlvoVeiculo {
  id: string;
  placa?: string;
  modeloMarca?: string;
  marcaModelo?: string;
  cor?: string;
  observacao?: string;
  observacoes?: string;
}

export interface PopOperadorDrone {
  userId?: string;
  nome: string;
  cargo?: string;
  telefone?: string;
  unidadeSigla?: string;
  observacao?: string;
}

export interface PopAlvoInteligenciaTatica {
  possuiArma?: boolean;
  armaNivel?: PopAlvoArmaNivel | '';
  armaDescricao?: string;
  interesseApreensao?: PopAlvoApreensaoTipo[];
  apreensaoTipos?: PopAlvoApreensaoTipo[];
  apreensaoInstrumentosDescricao?: string;
  presencaCriancas?: boolean;
  presencaIdosos?: boolean;
  presencaPcd?: boolean;
  presencaAnimais?: boolean;
  animaisDescricao?: string;
  cercaEletrica?: boolean;
  portaoDificilAcesso?: boolean;
  possuiCercaEletrica?: boolean;
  possuiPortaoDificilAcesso?: boolean;
  observacoesVulneraveis?: string;
  vulnerabilidadesObs?: string;
  tipoImovel?: PopAlvoTipoImovel | '';
  andar?: string;
  acessoDiferenciado?: string;
  possuiRotasFuga?: boolean;
  rotasFugaDescricao?: string;
  precisaDrones?: boolean;
  operadorDrone?: PopOperadorDrone | null;
  precisaPerimetro?: boolean;
}

export type PopAlvoSituacao =
  | 'Mandado de busca sem prisão'
  | 'Mandado de busca com prisão'
  | 'Mandado de prisão sem busca'
  | 'Mandado de busca com apreensão de menor';

export type PopAlvoMandadoTipo =
  | 'COM_MANDADO_PRISAO'
  | 'SEM_MANDADO_PRISAO'
  | 'MANDADO_APREENSAO_MENOR';

export interface PopGeocodeCandidate {
  lat: number;
  lng: number;
  formattedAddress: string;
  road?: string;
  houseNumber?: string;
  suburb?: string;
  city?: string;
  state?: string;
  postcode?: string;
}

export interface PopDistanciaPonto {
  id: string;
  nome: string;
  cidade?: string;
  uf?: string;
  distanciaKm: number;
  tempoMin: number;
  source?: string;
}

export interface PopAlvoGuia {
  userId: string;
  name: string;
  masp?: string;
  cargo?: string;
  telefone?: string;
  externo?: boolean;
  orgaoExterno?: string;
  unitId?: string;
  unitName?: string;
  unitSigla?: string;
}

export interface PopAlvoPessoa {
  id: string;
  nome: string;
  cpf: string;
  grauRisco: PopAlvoGrauRisco;
  possuiMandadoBusca?: boolean;
  tipoMandado?: PopAlvoMandadoTipo;
  situacao?: PopAlvoSituacao;
  possuiArma?: boolean;
  armaNivel?: PopAlvoArmaNivel | '';
  armaDescricao?: string;
  fotosAlvo: string[];
}

export type PopAlvoEquipeOrigem = 'UNIDADE' | 'DEPARTAMENTO' | 'EXTERNO';

export interface PopAlvoEquipeMembro {
  userId: string;
  name: string;
  masp?: string;
  cargo?: string;
}

export interface PopAlvoEquipe {
  id: string;
  origem: PopAlvoEquipeOrigem;
  equipeUnidadeId?: string;
  equipeNome?: string;
  departmentId?: string;
  departmentName?: string;
  departmentSigla?: string;
  unitId?: string;
  unitName?: string;
  unitSigla?: string;
  quantidadePoliciais?: number | null;
  quantidadeCaes?: number | null;
  mesclarUnidades?: boolean;
  viaturas?: PopViaturaItem[];
  membros?: PopAlvoEquipeMembro[];
  equipeDesignadaEm?: string | null;
  equipeDesignadaPorId?: string | null;
  equipeDesignadaPorNome?: string | null;
  dataSaidaUnidade?: string | null;
  horaSaidaUnidade?: string | null;
  popApoioId?: string | null;
}

export interface PopDistanciaEntreAlvos {
  alvoAId: string;
  alvoBId: string;
  origemLabel?: string;
  destinoLabel?: string;
  distanciaKm: number;
  tempoMin?: number | null;
  tempoVooMin?: number | null;
}

export interface PopAlvoEnderecoItem {
  id: string;
  rotulo?: string;
  endereco: string;
  cidade?: string;
  uf?: string;
  lat?: number | null;
  lng?: number | null;
  possuiMandadoBusca?: boolean;
  solicitarApoioCanino?: boolean;
  informacoesComplementares?: string;
  guia?: PopAlvoGuia | null;
  fotosImovel?: string[];
  equipes: PopAlvoEquipe[];
  veiculos?: PopAlvoVeiculo[];
  inteligenciaTatica?: PopAlvoInteligenciaTatica;
  sigiloso?: boolean;
  distanciaBriefingKm?: number | null;
  tempoBriefingMin?: number | null;
  distanciasHospitais?: PopDistanciaPonto[];
  distanciasVeterinarias?: PopDistanciaPonto[];
}

export interface PopAlvoEndereco {
  id: string;
  prioridadeAlvo?: PopAlvoPrioridade;
  endereco: string;
  cidade?: string;
  uf?: string;
  lat?: number | null;
  lng?: number | null;
  possuiMandadoBusca?: boolean;
  solicitarApoioCanino?: boolean;
  informacoesComplementares?: string;
  guia?: PopAlvoGuia | null;
  fotosImovel: string[];
  pessoas: PopAlvoPessoa[];
  equipes: PopAlvoEquipe[];
  veiculos?: PopAlvoVeiculo[];
  inteligenciaTatica?: PopAlvoInteligenciaTatica;
  enderecosAdicionais?: PopAlvoEnderecoItem[];
  sigiloso?: boolean;
  desbloqueioEm?: string | null;
  quantidadeAlvosNoEndereco?: number;
  quantidadeEnderecos?: number;
  periculosidades?: PopAlvoGrauRisco[];
  distanciaBriefingKm?: number | null;
  tempoBriefingMin?: number | null;
  distanciasHospitais?: PopDistanciaPonto[];
  distanciasVeterinarias?: PopDistanciaPonto[];
  distanciaReferenciaKm?: number | null;
  tempoVooAproximadoMin?: number | null;
}

export type PopOrigemDemanda =
  | 'Ofício'
  | 'SEI'
  | 'CEPOLC'
  | 'Chefia'
  | 'Autoridades'
  | 'Outros';

export type PopTipoDemanda =
  | 'Mandado de busca'
  | 'Cumprimento de mandado de prisão'
  | 'Operação presença'
  | 'Solenidade'
  | 'Escolta de autoridades'
  | 'Escolta de materiais';

export type PopEscoltaMaterialSubtipo =
  | 'Destruição'
  | 'Transferência de cautela'
  | 'Distribuição em unidade';

export interface PopEquipeParticipante {
  id: string;
  equipeUnidadeId?: string;
  nome: string;
  membros: PopAlvoEquipeMembro[];
}

export interface PopViaturaItem {
  id: string;
  placa: string;
  descricao: string;
}

export interface PopAeronaveItem {
  id: string;
  tipo: string;
  prefixo: string;
  descricao: string;
}

export type PopLocalEncerramentoTipo =
  | 'Com conduzidos'
  | 'Sem conduzidos'
  | 'Com material'
  | 'Sem material'
  | 'Com menores'
  | 'Todos'
  | 'Somente REDS';

export const POP_LOCAL_ENCERRAMENTO_TIPOS: PopLocalEncerramentoTipo[] = [
  'Com conduzidos',
  'Sem conduzidos',
  'Com material',
  'Sem material',
  'Com menores',
  'Todos',
  'Somente REDS'
];

export interface PopLocalEncerramento {
  id: string;
  nome: string;
  endereco: string;
  cidade?: string;
  uf?: string;
  lat?: number | null;
  lng?: number | null;
  descricaoTipo?: PopLocalEncerramentoTipo;
  tipoDescricao?: PopLocalEncerramentoTipo;
  tiposDescricao?: PopLocalEncerramentoTipo[];
  observacao?: string;
}

export interface PopContatoLogistica {
  userId: string;
  name: string;
  cargo: string;
  telefone: string;
  masp?: string;
  unitName?: string;
}

export interface OperacaoDistanciaTrecho {
  origem: string;
  destino: string;
  distanciaKm: number;
  tempoMin?: number | null;
  source?: 'routes' | 'estimate' | string;
}

export interface PopOperacional {
  id: string;
  tipoPop: PopTipo;
  isPadrao: boolean;
  tituloPop?: string;
  codigoUnico?: string | null;
  anoReferencia: number;
  mesReferencia: number;
  sequencialAno?: number | null;
  status: PopStatus;
  popReferenciaId?: string | null;
  popReferenciaCodigo?: string | null;
  unidadeCriadoraId: string;
  unidadeCriadoraNome: string;
  departamentoCriadorId?: string;
  departamentoCriadorNome?: string;
  criadorId: string;
  criadorNome: string;
  criadorMasp: string;
  criadorCargo?: string;
  autoridadeResponsavel?: PopAutoridadeResponsavel | null;
  autoridadeSigilosa?: boolean;
  autoridadeDesbloqueioEm?: string | null;
  gestoresAuxiliares?: PopGestorAuxiliar[];
  dataBriefing?: string;
  horaBriefing?: string;
  cidadeBriefing?: string;
  estadoBriefing?: string;
  enderecoBriefing?: string;
  briefingNaPropriaUnidade?: boolean;
  briefingLat?: number | null;
  briefingLng?: number | null;
  dataSaidaUnidade?: string;
  horaSaidaUnidade?: string;
  cidadeOperacaoDesconhecida?: boolean;
  cidadesOperacao: PopCidadeItem[];
  departamentosOperacao: string[];
  pernoiteModo?: PopPernoiteModo;
  gruposHospedagem?: PopGrupoHospedagem[];
  pernoitePorDepartamento?: PopPernoiteDepartamento[];
  cidadesPernoite: PopCidadeItem[];
  hospedagens: PopHospedagem[];
  empregoCanino?: boolean;
  apoioAerotatico?: boolean;
  liberarCoordenadasAereo24h?: boolean;
  hospitais: PopLocalPonto[];
  hospitaisSigilosos?: boolean;
  clinicasVeterinarias: PopLocalPonto[];
  aeroportosHeliportos: PopAerodromo[];
  pernoiteAeronave?: PopLocalPonto[];
  cidadeSugestaoPernoiteAereo?: PopCidadeItem | null;
  pontosTaticosAereo?: PopPontoTaticoAereo[];
  locaisEncerramento?: PopLocalEncerramento[];
  locaisEncerramentoSigilosos?: boolean;
  localEncerramentoSelecionadoId?: string | null;
  contatoLogistica?: PopContatoLogistica | null;
  contatosLogisticaApoio?: PopContatoLogisticaApoio[];
  preveApoio: boolean;
  apoioMesmoDepartamento: boolean;
  apoioOutrosDepartamentos: boolean;
  unidadesApoio: PopUnidadeApoio[];
  departamentosApoio: PopDepartamentoApoio[];
  alvos: PopAlvoEndereco[];
  origemDemanda?: PopOrigemDemanda | '';
  origemDemandaDescricao?: string;
  tipoDemanda?: PopTipoDemanda | string;
  tiposDemanda?: PopTipoDemanda[];
  escoltaMaterialSubtipo?: PopEscoltaMaterialSubtipo | '';
  equipesUnidade: PopEquipeParticipante[];
  viaturas: PopViaturaItem[];
  aeronaves: PopAeronaveItem[];
  informacoesComplementares?: string;
  observacoes?: string;
  operacaoConcluida?: boolean;
  apoiosAbertosCount?: number;
  relatorioOperacaoId?: string | null;
  relatorioOperacaoTipo?: 'POLICIAL' | 'CAT' | 'CANIL' | null;
  encerradoEm?: string | null;
  encerradoPorId?: string | null;
  encerradoPorNome?: string | null;
  sinopseEncerramento?: string | null;
  resumoEncerramento?: PopResumoEncerramento | null;
  // Metadados dinâmicos calculados pelo servidor por visualizador
  alvosSigilosos?: boolean;
  desbloqueioSigiloEm?: string | null;
  desbloqueioAereoEm?: string | null;
  cidadesOperacaoSigilosas?: boolean;
  distanciasEntreAlvos?: PopDistanciaEntreAlvos[];
  tempoVooBaseBriefingMin?: number | null;
  distanciaBaseBriefingKm?: number | null;
  aerotaticoDesbloqueioEm?: string | null;
  aerotaticoMotivoDesbloqueio?: string | null;
  viewerIsAerotatico?: boolean;
  viewerIsCanil?: boolean;
  viewerIsFullPowerManager?: boolean;
  viewerCanViewDeptConsolidated?: boolean;
  gerenciaCriadoraUnidadeId?: string | null;
  viewerCanEditFull?: boolean;
  viewerCanCreateApoio?: boolean;
  viewerCanDesignateUnitTeam?: boolean;
  viewerCanClosePop?: boolean;
  supportTeamAlreadyDesignated?: boolean;
  unidadeDestinoId?: string;
  createdPops?: PopOperacional[];
  createdAt: string;
  updatedAt?: string;
}

export interface PopConsolidadoDepartamentoResponse {
  gerenciaPop: PopOperacional;
  scope: 'ALL_DEPARTMENTS' | 'DEPARTMENT';
  departmentId?: string | null;
  departmentName?: string | null;
  apoiosPorUnidade: Array<{
    unitId: string;
    unitName: string;
    departmentId: string;
    departmentName: string;
    pops: PopOperacional[];
  }>;
  totalApoios: number;
  totalApoiosAbertos: number;
  totalApoiosEncerrados: number;
}

export type PopEncerramentoMaterialCategoria =
  | 'ARMA_FOGO'
  | 'MUNICAO'
  | 'DROGA'
  | 'VEICULO'
  | 'ELETRONICO'
  | 'DINHEIRO'
  | 'DOCUMENTO'
  | 'OUTRO';

export interface PopEncerramentoPreso {
  id: string;
  nome: string;
  cpf?: string;
  tipoPrisao?: 'MANDADO' | 'FLAGRANTE' | 'MENOR_APREENDIDO' | 'OUTRO';
  alvoLabel?: string;
  observacao?: string;
}

export interface PopEncerramentoMaterialApreendido {
  id: string;
  categoria: PopEncerramentoMaterialCategoria;
  descricao: string;
  quantidade: number;
  unidadeMedida?: string;
  alvoLabel?: string;
}

export interface PopEncerramentoAlvoResultado {
  alvoId: string;
  label: string;
  endereco?: string;
  cidade?: string;
  cumprido: boolean;
  presosNoAlvo?: number;
  materiaisNoAlvo?: string;
  observacao?: string;
}

export interface PopEncerramentoUnidadeLogistica {
  unidadeNome: string;
  popTipo: 'GERENCIA' | 'APOIO';
  distanciaKm: number;
  tempoVooMin?: number;
  policiais: number;
  viaturas: number;
  aeronaves: number;
  animais: number;
  relatorioId?: string | null;
  relatorioTipo?: string | null;
}

export interface PopEncerramentoHospedagemResumo {
  grupoOuLocal: string;
  cidade?: string;
  diariaUnitaria: number;
  diarias: number;
  policiaisHospedados: number;
  subtotal: number;
}

export interface PopResumoEncerramento {
  sinopse: string;
  totalPresos: number;
  presosDetalhes: PopEncerramentoPreso[];
  materiaisApreendidos: PopEncerramentoMaterialApreendido[];
  totalPoliciais: number;
  totalViaturas: number;
  totalAeronaves: number;
  totalAnimais: number;
  tempoVooTotalMin: number;
  distanciaTotalKm: number;
  distanciasPorUnidade: PopEncerramentoUnidadeLogistica[];
  gastoHospedagem: number;
  gastoAlimentacao: number;
  gastoCombustivel: number;
  gastoVoo: number;
  outrosGastos: number;
  custoTotalEstimado: number;
  hospedagensResumo?: PopEncerramentoHospedagemResumo[];
  valorDiariaAlimentacaoRef?: number;
  alvosResultados: PopEncerramentoAlvoResultado[];
  totalAlvosPrevistos: number;
  totalAlvosCumpridos: number;
  taxaSucessoPercent: number;
  relatoriosVinculadosCount: number;
  popsApoioEncerradosCount: number;
  geradoEm: string;
}

export interface PopEncerramentoPreviewResponse {
  pop: PopOperacional;
  canClose: boolean;
  pendingSupportCount: number;
  pendingSupportUnits: string[];
  resumoSugerido: PopResumoEncerramento;
}

// --- MÓDULO RELATÓRIO DE PLANTÃO ---
export type RelatorioPlantaoTurno = 'DIURNO' | 'NOTURNO';

export type RelatorioPlantaoIntegranteStatus =
  | 'PRESENTE'
  | 'FERIAS'
  | 'AUSENTE'
  | 'SUBSTITUIDO'
  | 'AFASTADO';

export type RelatorioPlantaoSinopseModo = 'UNICA' | 'POR_TOPICO';

export type RelatorioPlantaoChefeMotivo = 'TITULAR' | 'SEGUNDO_CHEFE' | 'MENOR_MASP';

export const TOPICOS_RELATORIO_PLANTAO = [
  'Cumprimentos de MP',
  'Condução de policial civil',
  'Apoio à policial civil',
  'Apoio em operações policial / MBA',
  'Escolta ou apoio em escolta de autoridade',
  'Averiguação de informações',
  'Representação em velórios',
  'Visita gratidão',
  'Prisão em flagrante',
  'Apreensão ou recuperação de produtos de crime',
  'Transporte de presos',
  'Apoio a unidade policial',
  'Representação em eventos'
] as const;

export interface RelatorioPlantaoIntegrante {
  userId: string;
  name: string;
  scaleDisplayName?: string | null;
  masp: string;
  cargo?: string;
  ocupacaoEstrategica?: string | null;
  isChefeOriginal?: boolean;
  isSegundoChefeOriginal?: boolean;
  isExtra?: boolean;
  status: RelatorioPlantaoIntegranteStatus;
  observacao?: string;
  substitutoUserId?: string | null;
  substitutoUserName?: string | null;
  substitutoUserMasp?: string | null;
  substitutoScaleDisplayName?: string | null;
  feriasTipo?: FeriasTipo | null;
  feriasPeriodo?: string | null;
}

export interface RelatorioPlantaoEquipeApoio {
  id: string;
  equipeId?: string | null;
  equipeNome: string;
  equipeAbreviacao?: string;
  integrantes: RelatorioPlantaoIntegrante[];
}

export interface RelatorioPlantaoViaturaItem {
  viaturaId: string;
  placa: string;
  descricao: string;
  perfil?: PerfilViatura;
  empregada?: boolean;
  teveAlteracao: boolean;
  alteracaoDescricao: string;
  unitId?: string;
  unitName?: string;
  sobVigia?: boolean;
}

export interface RelatorioPlantaoTopicoItem {
  id: string;
  unitId: string;
  titulo: string;
  ordem: number;
}

export interface RelatorioPlantaoImportWarning {
  campo: string;
  nivel: 'AVISO' | 'ERRO';
  mensagem: string;
}

export type RelatorioPlantaoOrigem =
  | 'MANUAL'
  | 'IMPORTACAO'
  | 'TRANSCRICAO'
  | 'IMPORTACAO_LOTE'
  | 'TRANSCRICAO_LOTE';

export interface RelatorioPlantaoImagem {
  id: string;
  nome: string;
  dataUrl: string;
  legenda?: string;
}

export type RelatorioPlantaoEscalaEspecialTipo = 'REFORCO_CARNAVAL' | 'OUTROS';

export interface RelatorioPlantaoEscalaEspecialIntegrante {
  userId: string;
  name: string;
  masp: string;
  cargo: string;
}

export interface RelatorioPlantaoEscalaEspecialEquipe {
  id: string;
  nomeEquipe: string;
  integrantes: RelatorioPlantaoEscalaEspecialIntegrante[];
}

export interface RelatorioPlantaoEscalaEspecial {
  ativo: boolean;
  tipo: RelatorioPlantaoEscalaEspecialTipo;
  outrosDescricao?: string;
  equipes: RelatorioPlantaoEscalaEspecialEquipe[];
}

const normalizeEspecialCargo = (cargo?: string | null): string =>
  String(cargo || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();

const parseEspecialMaspNum = (masp?: string | null): number => {
  const digits = String(masp || '').replace(/\D/g, '');
  if (!digits) return Number.MAX_SAFE_INTEGER;
  const num = Number(digits);
  return Number.isFinite(num) ? num : Number.MAX_SAFE_INTEGER;
};

/**
 * Classifica integrantes de Escala Especial:
 * 1) DELEGADO primeiro (do menor para o maior MASP)
 * 2) Demais cargos agrupados por cargo, sempre do menor para o maior MASP dentro do mesmo cargo
 */
export function sortEscalaEspecialIntegrantes(
  list: RelatorioPlantaoEscalaEspecialIntegrante[]
): RelatorioPlantaoEscalaEspecialIntegrante[] {
  return [...(list || [])].sort((a, b) => {
    const cargoA = normalizeEspecialCargo(a.cargo);
    const cargoB = normalizeEspecialCargo(b.cargo);
    const isDelA = cargoA.includes('DELEGADO') ? 0 : 1;
    const isDelB = cargoB.includes('DELEGADO') ? 0 : 1;
    if (isDelA !== isDelB) return isDelA - isDelB;
    if (cargoA !== cargoB) {
      if (!cargoA) return 1;
      if (!cargoB) return -1;
      return cargoA.localeCompare(cargoB, 'pt-BR');
    }
    const maspDiff = parseEspecialMaspNum(a.masp) - parseEspecialMaspNum(b.masp);
    if (maspDiff !== 0) return maspDiff;
    return String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR');
  });
}

export function getEscalaEspecialTipoLabel(escalaEspecial?: RelatorioPlantaoEscalaEspecial | null): string {
  if (!escalaEspecial) return '';
  if (escalaEspecial.tipo === 'OUTROS') {
    const desc = String(escalaEspecial.outrosDescricao || '').trim();
    return desc || 'Outros';
  }
  return 'Reforço de Carnaval';
}

export function formatEscalaEspecialSinopseText(escalaEspecial?: RelatorioPlantaoEscalaEspecial | null): string {
  if (!escalaEspecial || !escalaEspecial.ativo || !Array.isArray(escalaEspecial.equipes) || escalaEspecial.equipes.length === 0) {
    return '';
  }
  const tipoLabel = getEscalaEspecialTipoLabel(escalaEspecial);
  const lines = escalaEspecial.equipes
    .filter((eq) => eq && String(eq.nomeEquipe || '').trim() && Array.isArray(eq.integrantes) && eq.integrantes.length > 0)
    .map((eq) => {
      const sorted = sortEscalaEspecialIntegrantes(eq.integrantes);
      const membrosStr = sorted
        .map((m) => {
          const cargoStr = String(m.cargo || 'Policial').trim();
          const maspStr = String(m.masp || '').trim() || 'S/MASP';
          const nomeStr = String(m.name || '').trim();
          return `${cargoStr}, MASP ${maspStr} - ${nomeStr}`;
        })
        .join('; ');
      return `Contando com o apoio da equipe ${String(eq.nomeEquipe).trim()} (${tipoLabel}), com seus integrantes: ${membrosStr}.`;
    });
  return lines.join('\n');
}

export interface RelatorioPlantaoRecord {
  id: string;
  unitId: string;
  departmentId?: string;
  regionalId?: string;
  ano: number;
  numeroSequencial: number;
  comunicacaoNumero: string;
  dataPlantao: string; // YYYY-MM-DD
  turno: RelatorioPlantaoTurno;
  horaInicio: string; // HH:mm
  horaFim: string; // HH:mm
  equipeId?: string | null;
  equipeNome: string;
  equipeAbreviacao?: string;
  teveAlteracaoEquipe: boolean;
  chefeEfetivoId?: string | null;
  chefeEfetivoNome?: string | null;
  chefeEfetivoMasp?: string | null;
  chefeEfetivoMotivo?: RelatorioPlantaoChefeMotivo | string | null;
  integrantes: RelatorioPlantaoIntegrante[];
  participacaoExcepcionalEquipe?: boolean;
  equipesApoio?: RelatorioPlantaoEquipeApoio[];
  escalaEspecial?: RelatorioPlantaoEscalaEspecial | null;
  viaturasEmpregadasOuAlteracoes?: boolean;
  viaturas: RelatorioPlantaoViaturaItem[];
  topicos: string[];
  sinopseModo: RelatorioPlantaoSinopseModo;
  sinopseGeral: string;
  sinopsesPorTopico: Record<string, string>;
  imagensSinopse?: RelatorioPlantaoImagem[];
  status: 'RASCUNHO' | 'ENCERRADO';
  isLocked: boolean;
  encerradoEm?: string | null;
  editavelAte?: string | null;
  deletavelAte?: string | null;
  canDeleteWithin2h?: boolean;
  origemRegistro?: RelatorioPlantaoOrigem | string;
  loteImportacaoId?: string | null;
  importadoEm?: string | null;
  autoEncerrarEm?: string | null;
  avisosImportacao?: RelatorioPlantaoImportWarning[];
  cientePorId?: string | null;
  cientePorNome?: string | null;
  cientePorMasp?: string | null;
  cienteEquipeNome?: string | null;
  cienteEm?: string | null;
  criadoPorId: string;
  criadoPorNome: string;
  atualizadoPorId?: string;
  atualizadoPorNome?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RelatorioPlantaoReserva {
  id: string;
  unitId: string;
  ano: number;
  dataPlantao: string;
  turno: RelatorioPlantaoTurno;
  numeroSequencial: number;
  comunicacaoNumero: string;
  prazoLimite: string;
  expirada: boolean;
  createdAt?: string;
}

export interface RelatorioPlantaoConfig {
  unitId: string;
  ano: number;
  numeroInicial: number;
  hasReports: boolean;
}

export interface RelatorioPlantaoNumeroPreview {
  existingReport: RelatorioPlantaoRecord | null;
  ano: number;
  numeroSequencial: number;
  comunicacaoNumero: string;
  isFromReservation: boolean;
  pendingReservationsToCreate: Array<{
    dataPlantao: string;
    turno: RelatorioPlantaoTurno;
    numeroSequencial: number;
    comunicacaoNumero: string;
    prazoLimiteIso: string;
  }>;
}





