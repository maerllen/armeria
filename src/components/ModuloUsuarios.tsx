import React, { useState, useRef, useMemo, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { User, UserRole, UserCargo, TeacherLevel, ProfessorLotacao, normalizeTeacherLevel, getAllowedPostsForTeacherLevel, getUserTeacherSubjects, getProfessorSubjectConfig, getAnnualHourColorClass, CatFuncaoUsuario, CatHabilitacaoUsuario, CAT_FUNCOES_USUARIO, getUserCatHabilitacoes, isCatUnitName, isCoreUnitName, EquipeUnidade, EquipeEscalaTipo, EquipeTipoCadastro, EquipeTipoNome, EquipeSubequipe, getEquipeCitationName, UsuarioFerias, UsuarioAfastamento, Department, Unit, Course, UserCourse, UserOrgBindingLevel, canOrgNodeHaveAircraft, canOrgNodeHaveCanil, canOrgNodeHavePlantao, getUnitOrgTypeLabel, getUnitDisplayName, isAcadepolDepartmentObj, compareUnitsByDisplayOrder, OcupacaoEstrategica, getAllowedOcupacoesEstrategicas, canUserGrantGerenciarPops, canUserGrantGerenciarPlantaoEscala, compareTeamUsersByHierarchyAndMasp } from '../types';
import { formatMasp, formatPhone, cleanMasp, cleanPhone, isCourseExpired, formatDisplayDate } from '../utils/masks';
import { storage } from '../services/storage';
import { buildStandardDocumentFilename, printDocumentInPage, escapeHtmlText } from '../utils/printHelper';
import { getSafeProfilePhotoUrl } from '../utils/profilePhoto';
import { Users, User as UserIcon, Plus, Edit2, Trash2, GraduationCap, AlertCircle, Check, Shield, Search, Calendar, AlertTriangle, KeyRound, Building, Building2, ChevronRight, ArrowLeft, ArrowUp, ArrowDown, Filter, Lock, FileSpreadsheet, Upload, Download, X, Plane, Printer, UserPlus, Save, Unlink, MapPin, Sun } from 'lucide-react';
import { ConfirmDeleteModal } from './ModalConfirmarExclusao';
import { TopLayerAlert } from './TopLayerAlert';
import { GerenciaPlantoesPanel } from './GerenciaPlantoesPanel';
import { ModalFeriasAfastamentoUsuario } from './ModalFeriasAfastamentoUsuario';
import { PainelFeriasUnidade } from './PainelFeriasUnidade';
import { PHONETIC_ALPHABET, formatDisambiguatedFirstNames, getPhoneticTeamName, suggestEquipeAbreviacao } from '../utils/plantaoSchedule';

const ACTIVE_TEACHER_LEVELS: Array<'01' | '02' | '03'> = ['01', '02', '03'];

interface ParsedExcelUserRow {
  rowIndex: number;
  name: string;
  masp: string;
  cargo: string;
  rawUnitName: string;
  matchedUnitId: string;
  matchedUnitName: string;
  alreadyRegistered: boolean;
  existingSystemName?: string;
}

interface ExcelImportResult {
  importedCount: number;
  alreadyRegisteredCount: number;
  alreadyRegisteredUsers: Array<{
    name: string;
    existingName: string;
    masp: string;
    cargo: string;
    unitName: string;
  }>;
}

type CatHabilitacoesMap = Record<CatFuncaoUsuario, { enabled: boolean; aeronaveIds: string[] }>;

const createEmptyCatHabilitacoesMap = (): CatHabilitacoesMap => ({
  'Piloto': { enabled: false, aeronaveIds: [] },
  'Copiloto': { enabled: false, aeronaveIds: [] },
  'Operador Aerotático': { enabled: false, aeronaveIds: [] }
});

const buildCatHabilitacoesMapFromUser = (usr?: User | null): CatHabilitacoesMap => {
  const map = createEmptyCatHabilitacoesMap();
  for (const hab of getUserCatHabilitacoes(usr)) {
    if (map[hab.funcao]) {
      map[hab.funcao] = {
        enabled: true,
        aeronaveIds: [...hab.aeronaveIds]
      };
    }
  }
  return map;
};

const getCatFuncaoDisplayLabel = (funcao: CatFuncaoUsuario): string => {
  if (funcao === 'Operador Aerotático') return 'Tripulante (Operador Aerotático)';
  return funcao;
};

const getCatFuncaoShortLabel = (funcao: CatFuncaoUsuario): string => {
  if (funcao === 'Operador Aerotático') return 'Tripulante';
  return funcao;
};

interface UserModuleProps {
  currentUser: User;
  users: User[];
  departments: Department[];
  units: Unit[];
  courses: Course[];
  onRefresh: () => void;
}

export const UserModule: React.FC<UserModuleProps> = ({
  currentUser,
  users,
  departments,
  units,
  courses,
  onRefresh
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [unitSearchTerm, setUnitSearchTerm] = useState('');
  const [unitDeptFilter, setUnitDeptFilter] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [cargoFilter, setCargoFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [accessFilter, setAccessFilter] = useState<'todos' | 'sim' | 'nao'>('todos');
  const [equipeFilter, setEquipeFilter] = useState<string>('');
  const [showUserModal, setShowUserModal] = useState(false);
  const [showCourseManagementModal, setShowCourseManagementModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);

  // Gerência de Plantões view state
  const [showGerenciaPlantoes, setShowGerenciaPlantoes] = useState(false);

  // Férias & Afastamentos modal & badges state
  const [feriasAfastModalUser, setFeriasAfastModalUser] = useState<User | null>(null);
  const [feriasAfastInitialTab, setFeriasAfastInitialTab] = useState<'FERIAS' | 'AFASTAMENTO'>('FERIAS');
  const [showUnitFeriasTab, setShowUnitFeriasTab] = useState(false);
  const [unitFeriasList, setUnitFeriasList] = useState<UsuarioFerias[]>([]);
  const [unitAfastamentosList, setUnitAfastamentosList] = useState<UsuarioAfastamento[]>([]);
  const [feriasAfastRefreshTick, setFeriasAfastRefreshTick] = useState(0);
  // Campos diretos de Afastamento dentro do modal de Usuário
  const [userModalAfastado, setUserModalAfastado] = useState(false);
  const [userModalAfastMotivo, setUserModalAfastMotivo] = useState('');
  const [userModalAfastPodePatrimonial, setUserModalAfastPodePatrimonial] = useState(false);
  const [userModalAfastActiveId, setUserModalAfastActiveId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const isRealUnit =
      Boolean(selectedUnitId) &&
      selectedUnitId !== '__SEM_UNIDADE__' &&
      selectedUnitId !== '__PROFESSORES_MATERIA__' &&
      !String(selectedUnitId).startsWith('__DEPT__:');
    if (!isRealUnit || !selectedUnitId) {
      setUnitFeriasList([]);
      setUnitAfastamentosList([]);
      return;
    }
    Promise.all([
      storage.getUsuariosFerias({ unitId: selectedUnitId }),
      storage.getUsuariosAfastamentos({ unitId: selectedUnitId })
    ]).then(([fList, aList]) => {
      if (cancelled) return;
      setUnitFeriasList(fList);
      setUnitAfastamentosList(aList);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedUnitId, feriasAfastRefreshTick]);

  // Equipes da Unidade modal states
  const [showEquipeModal, setShowEquipeModal] = useState(false);
  const [editingEquipe, setEditingEquipe] = useState<EquipeUnidade | null>(null);
  const [equipeNomeInput, setEquipeNomeInput] = useState('');
  const [equipeTipoInput, setEquipeTipoInput] = useState<EquipeTipoCadastro>('EQUIPE');
  const [equipeTipoNomeInput, setEquipeTipoNomeInput] = useState<EquipeTipoNome>('COMPLETO_ABREVIACAO');
  const [equipeSetorPaiId, setEquipeSetorPaiId] = useState('');
  const [equipeAbreviacaoInput, setEquipeAbreviacaoInput] = useState('');
  const [equipeConcorreEscala, setEquipeConcorreEscala] = useState(false);
  const [equipeEscalaTipo, setEquipeEscalaTipo] = useState<EquipeEscalaTipo>('ESCALA_EQUIPES');
  const [equipeSubequipes, setEquipeSubequipes] = useState<EquipeSubequipe[]>([]);
  const [equipeSubstitutoUserId, setEquipeSubstitutoUserId] = useState('');
  const [equipeMembroIds, setEquipeMembroIds] = useState<string[]>([]);
  const [equipeChefeId, setEquipeChefeId] = useState('');
  const [equipeSegundoChefeId, setEquipeSegundoChefeId] = useState('');
  const [equipeInternalSearch, setEquipeInternalSearch] = useState('');
  const [equipeExternalSearch, setEquipeExternalSearch] = useState('');
  const [savingEquipe, setSavingEquipe] = useState(false);
  const [reorderingEquipes, setReorderingEquipes] = useState(false);
  const [equipeModalError, setEquipeModalError] = useState('');
  // Equipes criadas diretamente dentro do modal de Setor
  const [setorChildEquipesDraft, setSetorChildEquipesDraft] = useState<
    Array<{
      tempId: string;
      tipoNome: EquipeTipoNome;
      nome: string;
      abreviacao: string;
      concorreEscala: boolean;
      escalaTipo: EquipeEscalaTipo;
    }>
  >([]);

  const handleSelectUnit = (targetUnitId: string) => {
    setSelectedUnitId(targetUnitId);
    setSearchTerm('');
    setCargoFilter('');
    setRoleFilter('');
    setAccessFilter('todos');
    setEquipeFilter('');
    setShowUnitFeriasTab(false);
    setShowGerenciaPlantoes(false);
  };
  const [maspRaw, setMaspRaw] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [cargo, setCargo] = useState<UserCargo>('INVESTIGADOR');
  const [numeroOperador, setNumeroOperador] = useState('');
  const [role, setRole] = useState<UserRole>('Policial');
  const [selectedRoles, setSelectedRoles] = useState<UserRole[]>(['Policial']);
  const [deptId, setDeptId] = useState('');
  const [unitId, setUnitId] = useState('');
  const [nivelVinculo, setNivelVinculo] = useState<UserOrgBindingLevel>('UNIDADE');
  const [selectedSubdivisionId, setSelectedSubdivisionId] = useState('');
  const [canMoveAmmo, setCanMoveAmmo] = useState(false);
  const [canMoveWeapons, setCanMoveWeapons] = useState(false);
  const [hasSystemAccess, setHasSystemAccess] = useState(true);
  const [managementScope, setManagementScope] = useState<'department' | 'unit'>('unit');
  const [ocupacaoEstrategica, setOcupacaoEstrategica] = useState<OcupacaoEstrategica | ''>('');
  const [gerenciarPops, setGerenciarPops] = useState(false);
  const [gerenciarPlantaoEscala, setGerenciarPlantaoEscala] = useState(false);
  const [userCourses, setUserCourses] = useState<UserCourse[]>([]);

  // Teacher & Academy Coordinator states
  const [isTeacher, setIsTeacher] = useState(false);
  const [teacherSubject, setTeacherSubject] = useState<'MEAF' | 'TAP' | 'DP'>('MEAF');
  const [teacherSubjects, setTeacherSubjects] = useState<Array<'MEAF' | 'TAP' | 'DP'>>(['MEAF']);
  const [teacherLevel, setTeacherLevel] = useState<TeacherLevel>('03');
  const [professorSigla, setProfessorSigla] = useState('');
  const [professorLotacao, setProfessorLotacao] = useState<ProfessorLotacao>('RMBH');
  const [teacherGroupSubjectFilter, setTeacherGroupSubjectFilter] = useState<'MEAF' | 'TAP' | 'DP'>('MEAF');
  const [teacherGroupSearch, setTeacherGroupSearch] = useState('');
  const [teacherGroupLevelFilter, setTeacherGroupLevelFilter] = useState<'' | '01' | '02' | '03'>('');
  const [savingTeacherLevelId, setSavingTeacherLevelId] = useState<string | null>(null);
  const [editingSiglaMap, setEditingSiglaMap] = useState<Record<string, string>>({});
  const [includeHoursOnPrint, setIncludeHoursOnPrint] = useState(true);
  const [unlinkProfTarget, setUnlinkProfTarget] = useState<User | null>(null);
  const [unlinkingProf, setUnlinkingProf] = useState(false);

  // Modal "Novo Professor" (busca por MASP na Acadepol)
  const [showAddProfessorModal, setShowAddProfessorModal] = useState(false);
  const [addProfMasp, setAddProfMasp] = useState('');
  const [addProfSearching, setAddProfSearching] = useState(false);
  const [addProfFoundUser, setAddProfFoundUser] = useState<{
    id: string;
    name: string;
    masp: string;
    cargo: string;
    departmentName?: string;
    unitName?: string;
    isTeacher?: boolean;
    teacherSubjects?: Array<'MEAF' | 'TAP' | 'DP'>;
    teacherLevel?: string;
    professorSigla?: string;
    professorLotacao?: ProfessorLotacao;
  } | null>(null);
  const [addProfLevel, setAddProfLevel] = useState<'01' | '02' | '03'>('03');
  const [addProfSigla, setAddProfSigla] = useState('');
  const [addProfLotacao, setAddProfLotacao] = useState<ProfessorLotacao>('RMBH');
  const [addProfSaving, setAddProfSaving] = useState(false);
  const [addProfError, setAddProfError] = useState('');
  const [isCourseCoordinator, setIsCourseCoordinator] = useState(false);
  const [coordinatorSubject, setCoordinatorSubject] = useState<'MEAF' | 'TAP' | 'DP'>('MEAF');
  const [canManageFormacaoCourses, setCanManageFormacaoCourses] = useState(false);
  const [canManageContinuadoCourses, setCanManageContinuadoCourses] = useState(false);
  const [canCreateAcademyCourses, setCanCreateAcademyCourses] = useState(false);
  const [canManageCanilAndAnimals, setCanManageCanilAndAnimals] = useState(false);
  const [canRegisterCanilMeds, setCanRegisterCanilMeds] = useState(false);
  const [canAdministerCanilMeds, setCanAdministerCanilMeds] = useState(false);
  const [canViewAllCanilReports, setCanViewAllCanilReports] = useState(false);
  const [catHabilitacoesMap, setCatHabilitacoesMap] = useState<CatHabilitacoesMap>(createEmptyCatHabilitacoesMap);
  const [showPromoteTeacherModal, setShowPromoteTeacherModal] = useState(false);
  const [existingMaspUser, setExistingMaspUser] = useState<User | null>(null);
  const [promoteSubject, setPromoteSubject] = useState<'MEAF' | 'TAP' | 'DP'>('MEAF');
  const [unlinkTargetUser, setUnlinkTargetUser] = useState<User | null>(null);
  const [unlinkingUser, setUnlinkingUser] = useState(false);
  const [maspLookupResult, setMaspLookupResult] = useState<{
    id: string;
    masp: string;
    name: string;
    cargo: string;
    departmentId: string;
    unitId: string;
    unitName: string;
    departmentName: string;
    isUnlinked: boolean;
  } | null>(null);
  const [maspLookupLoading, setMaspLookupLoading] = useState(false);
  const [linkingUnlinkedUser, setLinkingUnlinkedUser] = useState(false);

  // Course Management Form states
  const [showCourseAddForm, setShowCourseAddForm] = useState(false);
  const [newCourseName, setNewCourseName] = useState('');
  const [selectedModels, setSelectedModels] = useState<string[]>([]);
  const [selectedCalibers, setSelectedCalibers] = useState<string[]>([]);

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [deleteTargetUser, setDeleteTargetUser] = useState<{ type: 'user' | 'course' | 'equipe'; id: string; name: string } | null>(null);

  // Excel Import states
  const [showExcelImportModal, setShowExcelImportModal] = useState(false);
  const [excelFileName, setExcelFileName] = useState('');
  const [excelRows, setExcelRows] = useState<ParsedExcelUserRow[]>([]);
  const [excelModalError, setExcelModalError] = useState('');
  const [isImportingExcel, setIsImportingExcel] = useState(false);
  const [excelImportResult, setExcelImportResult] = useState<ExcelImportResult | null>(null);
  const excelFileInputRef = useRef<HTMLInputElement | null>(null);

  // Todos os perfis que o usuário logado possui
  const currentUserRoles: UserRole[] = (currentUser.roles && currentUser.roles.length > 0)
    ? currentUser.roles
    : [currentUser.role];

  const isGeral = currentUserRoles.includes('Geral') || currentUser.role === 'Geral';
  const isExplosivista = currentUserRoles.includes('Explosivista') || currentUser.role === 'Explosivista';
  const isAdministrador = currentUserRoles.includes('Administrador') || currentUser.role === 'Administrador';
  const isArmeiro = currentUserRoles.includes('Armeiro') || currentUser.role === 'Armeiro';
  const hasGerenciarPlantaoEscalaPerm = Boolean(currentUser.gerenciarPlantaoEscala);
  const isPlantaoEscalaOnlyManager =
    !isGeral && !isAdministrador && !isArmeiro && !isExplosivista && hasGerenciarPlantaoEscalaPerm;
  const isRestrictedRegistrar = (isExplosivista || isAdministrador) && !isGeral && !isArmeiro;
  const isAdminOrArmeiro = isAdministrador || isArmeiro;
  const isPolicial = currentUserRoles.length === 1 && currentUserRoles[0] === 'Policial';
  const canEditUsersInUnit = !isPolicial || hasGerenciarPlantaoEscalaPerm;
  const canCreateOrImportUsers = !isPolicial && !isPlantaoEscalaOnlyManager;

  const allTeacherGroupUnits = useMemo(() => storage.getAllUnits(), [units, users]);
  const allTeacherGroupDepts = useMemo(() => storage.getAllDepartments(), [departments, users]);

  const currentUserUnitObj = useMemo(
    () => units.find((u) => u.id === currentUser.unitId) || allTeacherGroupUnits.find((u) => u.id === currentUser.unitId) || null,
    [units, allTeacherGroupUnits, currentUser.unitId]
  );

  const currentUserDeptObj = useMemo(
    () =>
      departments.find((d) => d.id === currentUser.departmentId) ||
      allTeacherGroupDepts.find((d) => d.id === (currentUser.departmentId || currentUserUnitObj?.departmentId)) ||
      null,
    [departments, allTeacherGroupDepts, currentUser.departmentId, currentUserUnitObj]
  );

  const isMeafUnit = useMemo(() => {
    const uid = String(currentUser.unitId || '').trim().toLowerCase();
    if (uid === 'unit-acad-meaf' || uid.includes('meaf')) return true;
    const uname = String(currentUserUnitObj?.name || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();
    return /\bMEAF\b/.test(uname) || uname.includes('MANEJO E EMPREGO DE ARMAS') || uname.includes('ARMAMENTO E TIRO');
  }, [currentUser.unitId, currentUserUnitObj]);

  const isAcademiaDept = useMemo(() => {
    const did = String(currentUser.departmentId || currentUserUnitObj?.departmentId || '').trim().toLowerCase();
    if (did === 'dept-acad' || did.includes('acad')) return true;
    const dname = String(currentUserDeptObj?.name || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();
    if (dname.includes('ACADEMIA') || dname.includes('ACADEPOL')) return true;
    const uid = String(currentUser.unitId || '').trim().toLowerCase();
    if (uid.startsWith('unit-acad') || uid.includes('acadepol')) return true;
    const uname = String(currentUserUnitObj?.name || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();
    return isMeafUnit || uname.includes('ACADEMIA') || uname.includes('ACADEPOL');
  }, [currentUser.departmentId, currentUser.unitId, currentUserDeptObj, currentUserUnitObj, isMeafUnit]);

  // Qualquer usuário vinculado a uma unidade da Academia de Polícia (ou Geral) pode visualizar e gerenciar os professores da matéria vinculada
  const canEditTeacherLevel = isGeral || isAcademiaDept;

  const linkedUserSubject: 'MEAF' | 'TAP' | 'DP' | null = useMemo(() => {
    if (isMeafUnit) return 'MEAF';
    const uname = String(currentUserUnitObj?.name || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();
    if (/\bTAP\b/.test(uname) || uname.includes('ABORDAGEM') || uname.includes('ACOES POLICIAIS')) return 'TAP';
    if (/\bDP\b/.test(uname) || uname.includes('DEFESA PESSOAL')) return 'DP';
    if (currentUser.coordinatorSubject === 'MEAF' || currentUser.coordinatorSubject === 'TAP' || currentUser.coordinatorSubject === 'DP') {
      return currentUser.coordinatorSubject;
    }
    if (currentUser.teacherSubject === 'MEAF' || currentUser.teacherSubject === 'TAP' || currentUser.teacherSubject === 'DP') {
      return currentUser.teacherSubject;
    }
    if (isAcademiaDept) return 'MEAF';
    return null;
  }, [currentUser.teacherSubject, currentUser.coordinatorSubject, isMeafUnit, currentUserUnitObj, isAcademiaDept]);

  const showSubjectTeachersGroup = isGeral || (isAcademiaDept && Boolean(linkedUserSubject));
  const activeSubjectGroupCode: 'MEAF' | 'TAP' | 'DP' = isGeral
    ? teacherGroupSubjectFilter
    : (linkedUserSubject || 'MEAF');

  const horasAulaRecords = useMemo(() => storage.getGestaoCursosHorasAula(), [users]);
  const todayIso = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  const professorTaughtHoursMap = useMemo(() => {
    const map = new Map<string, number>();
    const currentYear = new Date().getFullYear();
    for (const r of horasAulaRecords) {
      if (r.dataAula && r.dataAula > todayIso) continue;
      if (r.anoFolha && r.anoFolha !== currentYear) continue;
      const prev = map.get(r.professorId) || 0;
      map.set(r.professorId, prev + Number(r.horas || 0));
    }
    return map;
  }, [horasAulaRecords, todayIso]);

  const getProfessorTaughtHours = (prof: User): number => {
    const fromTable = professorTaughtHoursMap.get(prof.id);
    if (fromTable !== undefined) return fromTable;
    return Number(prof.horaAulaTotal || 0);
  };

  const allSubjectTeachers = useMemo(() => {
    const allProfs = storage.getProfessorUsersUnscoped();
    return allProfs
      .filter((u) => u.isTeacher && getUserTeacherSubjects(u).includes(activeSubjectGroupCode))
      .sort((a, b) => {
        const lvlCmp = Number(normalizeTeacherLevel(a.teacherLevel)) - Number(normalizeTeacherLevel(b.teacherLevel));
        if (lvlCmp !== 0) return lvlCmp;
        return (a.name || '').localeCompare(b.name || '', 'pt-BR');
      });
  }, [users, activeSubjectGroupCode]);

  const filteredSubjectTeachers = useMemo(() => {
    const term = teacherGroupSearch.trim().toLowerCase();
    return allSubjectTeachers.filter((u) => {
      const normalizedLvl = normalizeTeacherLevel(u.teacherLevel);
      if (teacherGroupLevelFilter && normalizedLvl !== teacherGroupLevelFilter) {
        return false;
      }
      if (!term) return true;
      const uUnit = allTeacherGroupUnits.find((un) => un.id === u.unitId);
      const uDept = allTeacherGroupDepts.find((dp) => dp.id === (u.departmentId || uUnit?.departmentId));
      const termDigits = term.replace(/\D/g, '');
      return (
        (u.name || '').toLowerCase().includes(term) ||
        (u.masp || '').toLowerCase().includes(term) ||
        formatMasp(u.masp).toLowerCase().includes(term) ||
        (termDigits.length >= 2 && cleanMasp(u.masp).includes(termDigits)) ||
        (u.professorSigla || '').toLowerCase().includes(term) ||
        (u.professorLotacao || '').toLowerCase().includes(term) ||
        (uUnit?.name || '').toLowerCase().includes(term) ||
        (uDept?.name || '').toLowerCase().includes(term)
      );
    });
  }, [allSubjectTeachers, teacherGroupSearch, teacherGroupLevelFilter, allTeacherGroupUnits, allTeacherGroupDepts]);

  const handleQuickUpdateTeacherLevel = async (targetUser: User, nextLevel: '01' | '02' | '03') => {
    if (!canEditTeacherLevel) return;
    const cur = normalizeTeacherLevel(targetUser.teacherLevel);
    if (cur === nextLevel) return;
    setErrorMsg('');
    setSuccessMsg('');
    setSavingTeacherLevelId(targetUser.id);
    try {
      const res = await storage.updateProfessorAcadepolConfig(targetUser.id, { teacherLevel: nextLevel });
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao atualizar a numérica do professor.');
      } else {
        setSuccessMsg(`Numérica do professor ${targetUser.name} atualizada para ${nextLevel}.`);
        onRefresh();
      }
    } finally {
      setSavingTeacherLevelId(null);
    }
  };

  const handleUpdateProfAcadepolField = async (
    targetUser: User,
    payload: {
      subject?: 'MEAF' | 'TAP' | 'DP';
      professorSigla?: string;
      professorLotacao?: ProfessorLotacao;
      professorAtivoCftp?: boolean;
      professorAtivoItinerante?: boolean;
      professorAtivoCta?: boolean;
    },
    successLabel: string
  ) => {
    if (!canEditTeacherLevel) return;
    setErrorMsg('');
    setSuccessMsg('');
    setSavingTeacherLevelId(targetUser.id);
    try {
      const res = await storage.updateProfessorAcadepolConfig(targetUser.id, {
        subject: activeSubjectGroupCode,
        ...payload
      });
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao atualizar dados do professor.');
      } else {
        setSuccessMsg(successLabel);
        if (payload.professorSigla !== undefined) {
          setEditingSiglaMap((prev) => {
            const next = { ...prev };
            delete next[targetUser.id];
            return next;
          });
        }
        onRefresh();
      }
    } finally {
      setSavingTeacherLevelId(null);
    }
  };

  const handleConfirmUnlinkProfessorSubject = async () => {
    if (!unlinkProfTarget || !canEditTeacherLevel) return;
    setErrorMsg('');
    setSuccessMsg('');
    setUnlinkingProf(true);
    try {
      const res = await storage.unlinkProfessorFromSubject(unlinkProfTarget.id, activeSubjectGroupCode);
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao desvincular professor da matéria.');
      } else {
        const remaining = res.remainingSubjects || [];
        if (res.isTeacher === false || remaining.length === 0) {
          setSuccessMsg(
            `${unlinkProfTarget.name} foi desvinculado(a) de ${activeSubjectGroupCode} e deixou de ser professor(a) na Academia de Polícia por não possuir outras matérias vinculadas.`
          );
        } else {
          setSuccessMsg(
            `${unlinkProfTarget.name} foi desvinculado(a) da matéria ${activeSubjectGroupCode}. Permanece vinculado(a) em: ${remaining.join(', ')}.`
          );
        }
        setUnlinkProfTarget(null);
        onRefresh();
      }
    } finally {
      setUnlinkingProf(false);
    }
  };

  const handleSearchAddProfessorMasp = async () => {
    setAddProfError('');
    setAddProfFoundUser(null);
    const cleaned = cleanMasp(addProfMasp);
    if (!cleaned) {
      setAddProfError('Informe o número do MASP para buscar.');
      return;
    }
    setAddProfSearching(true);
    try {
      const res = await storage.searchUserByMasp(cleaned);
      if (!res.success || !res.user) {
        setAddProfError(res.error || 'Usuário não encontrado na base com este MASP.');
      } else {
        setAddProfFoundUser(res.user);
        setAddProfSigla(res.user.professorSigla || '');
        setAddProfLotacao(res.user.professorLotacao === 'Interior' ? 'Interior' : 'RMBH');
        const existingLvl = String(res.user.teacherLevel || '03').padStart(2, '0');
        setAddProfLevel(existingLvl === '01' || existingLvl === '02' ? existingLvl : '03');
      }
    } finally {
      setAddProfSearching(false);
    }
  };

  const handleConfirmAddProfessor = async () => {
    if (!addProfFoundUser) return;
    const cleanSigla = addProfSigla.trim().toUpperCase();
    if (!cleanSigla) {
      setAddProfError('Informe a sigla do novo professor.');
      return;
    }
    setAddProfError('');
    setAddProfSaving(true);
    try {
      const res = await storage.addAcadepolProfessorByMasp({
        masp: addProfFoundUser.masp,
        subject: activeSubjectGroupCode,
        teacherLevel: addProfLevel,
        professorSigla: cleanSigla,
        professorLotacao: addProfLotacao
      });
      if (!res.success) {
        setAddProfError(res.error || 'Erro ao vincular professor.');
      } else {
        setShowAddProfessorModal(false);
        setAddProfMasp('');
        setAddProfFoundUser(null);
        setAddProfSigla('');
        setAddProfLotacao('RMBH');
        setAddProfLevel('03');
        setSuccessMsg(
          `Professor ${addProfFoundUser.name} vinculado à matéria ${activeSubjectGroupCode} (${addProfLevel} • ${cleanSigla} • Lotação: ${addProfLotacao}) com status inicial INATIVO em CFTP e Itinerante.`
        );
        onRefresh();
      }
    } finally {
      setAddProfSaving(false);
    }
  };

  const handlePrintProfessorsList = () => {
    const printDateStr = new Date().toLocaleDateString('pt-BR');
    const rowsHtml = filteredSubjectTeachers
      .map((prof, idx) => {
        const pUnit = allTeacherGroupUnits.find((un) => un.id === prof.unitId);
        const pDept = allTeacherGroupDepts.find((dp) => dp.id === (prof.departmentId || pUnit?.departmentId));
        const lotacaoUnidade = [pUnit?.name, pDept?.name].filter(Boolean).join(' / ') || 'Não informada';
        const lotacaoProf = prof.professorLotacao || 'Não informada';
        const subjs = getUserTeacherSubjects(prof).join(', ') || activeSubjectGroupCode;
        const lvl = normalizeTeacherLevel(prof.teacherLevel);
        const hours = getProfessorTaughtHours(prof);
        return `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>${escapeHtmlText(subjs)}</td>
            <td><strong>${escapeHtmlText(prof.name)}</strong></td>
            <td style="font-family:monospace;text-align:center;">${escapeHtmlText(formatMasp(prof.masp))}</td>
            <td style="text-align:center;font-weight:700;">${escapeHtmlText(lotacaoProf)}</td>
            <td>${escapeHtmlText(lotacaoUnidade)}</td>
            <td style="font-family:monospace;text-align:center;font-weight:700;">${escapeHtmlText(prof.professorSigla || '-')}</td>
            <td style="font-family:monospace;text-align:center;font-weight:700;">${escapeHtmlText(lvl)}</td>
            ${includeHoursOnPrint ? `<td style="font-family:monospace;text-align:center;font-weight:700;">${hours} h/a</td>` : ''}
          </tr>
        `;
      })
      .join('');

    const title = `Relação de Professores ${activeSubjectGroupCode}`;
    const html = `
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="UTF-8" />
        <title>${escapeHtmlText(title)}</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; color: #111827; margin: 24px; font-size: 11px; }
          h1 { font-size: 16px; margin: 0 0 4px 0; text-transform: uppercase; }
          .meta { font-size: 11px; color: #4b5563; margin-bottom: 14px; }
          table { width: 100%; border-collapse: collapse; margin-top: 8px; }
          th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
          th { background: #0f172a; color: #ffffff; font-size: 10px; text-transform: uppercase; }
          tr:nth-child(even) { background: #f8fafc; }
          @media print { body { margin: 12mm; } }
        </style>
      </head>
      <body>
        <h1>${escapeHtmlText(title)} — ACADEPOL / PCMG</h1>
        <div class="meta">
          Emitido em: <strong>${escapeHtmlText(printDateStr)}</strong> • Total listado: <strong>${filteredSubjectTeachers.length}</strong> professor(es)
          ${includeHoursOnPrint ? ' • Com horas-aula ministradas até a data de emissão' : ' • Sem exibição de horas-aula'}
        </div>
        <table>
          <thead>
            <tr>
              <th style="text-align:center;width:32px;">#</th>
              <th>Matéria</th>
              <th>Nome Completo</th>
              <th style="text-align:center;">MASP</th>
              <th style="text-align:center;">Lotação</th>
              <th>Unidade / Departamento</th>
              <th style="text-align:center;">Sigla</th>
              <th style="text-align:center;">Numérica</th>
              ${includeHoursOnPrint ? '<th style="text-align:center;">Horas-Aula</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="${includeHoursOnPrint ? 9 : 8}" style="text-align:center;padding:16px;">Nenhum professor listado.</td></tr>`}
          </tbody>
        </table>
      </body>
      </html>
    `;
    printDocumentInPage(html, title);
  };

  // Privilégio de manuseio com armas e munições
  const currentUserCanHandleWeapons = isGeral || currentUser.role === 'Armeiro' || Boolean(currentUser.canMoveWeapons);
  const currentUserCanHandleAmmo = isGeral || currentUser.role === 'Armeiro' || Boolean(currentUser.canMoveAmmunition);
  const canGrantWeaponAmmoHandling = !isRestrictedRegistrar && currentUserCanHandleWeapons && currentUserCanHandleAmmo;

  // Somente Geral ou Armeiro/Administrador lotado na Academia de Polícia vê a opção "Professor da Academia?" no cadastro/edição
  const canManageTeachers = isGeral || (isAdminOrArmeiro && isAcademiaDept);

  // Regras estritas de visibilidade e atribuição para Coordenação e Gestão de Cursos
  const canAssignCourseCoordinator = isGeral || Boolean(currentUser.isCourseCoordinator);
  const canAssignManageFormacao = isGeral || Boolean(currentUser.canManageFormacaoCourses);
  const canAssignManageContinuado = isGeral || Boolean(currentUser.canManageContinuadoCourses);
  const canAssignCreateCourses = isGeral || Boolean(currentUser.canCreateAcademyCourses);
  const hasAnyAcademyPermissionUI =
    canAssignCourseCoordinator ||
    canAssignManageFormacao ||
    canAssignManageContinuado ||
    canAssignCreateCourses;

  // Available models from registered weapons & defaults
  const availableModels = Array.from(
    new Set([...storage.getAllWeaponsForAdmin({ role: 'Geral' } as User).map(w => w.model), 'T4', 'IA2', 'PT92', 'Glock G22', 'TH40', 'CBC 586-P'])
  );

  // Available calibers from catalog
  const availableCalibers = storage.getCalibers().map(c => c.name);

  const cargosList: UserCargo[] = [
    'DELEGADO',
    'PERITO',
    'INVESTIGADOR',
    'ESCRIVÃO'
  ];

  // Hierarquia organizacional no formulário (Departamento -> Regional/Divisão/Coordenação -> Unidade)
  const formTargetDeptId = isRestrictedRegistrar ? currentUser.departmentId : (deptId || currentUser.departmentId);
  const formTargetDept = departments.find(d => d.id === formTargetDeptId);
  const availableUnitsForForm = units.filter(u => u.departmentId === formTargetDeptId);
  const formDeptSedeNode = availableUnitsForForm.find(u => u.tipoUnidade === 'DEPARTAMENTO');
  const formDeptStructure = formTargetDept && isAcadepolDepartmentObj(formTargetDept)
    ? 'PADRAO'
    : (formTargetDept?.tipoEstrutura || 'PADRAO');
  const formRegionais = availableUnitsForForm.filter(u => u.tipoUnidade === 'REGIONAL');
  const formDivisoes = availableUnitsForForm.filter(u => u.tipoUnidade === 'DIVISAO');
  const formSedesCoordenadoria = availableUnitsForForm.filter(u => u.tipoUnidade === 'SEDE_COORDENADORIA');
  const formCoordenacoes = availableUnitsForForm.filter(u => u.tipoUnidade === 'COORDENACAO');
  const formAllRegularUnits = availableUnitsForForm.filter(u => !u.tipoUnidade || u.tipoUnidade === 'UNIDADE');
  const formSubdivisions = formDeptStructure === 'REGIONAL' ? formRegionais : formDeptStructure === 'DIVISAO' ? formDivisoes : [];
  const formFilteredChildUnits = (formDeptStructure === 'REGIONAL' || formDeptStructure === 'DIVISAO')
    ? (selectedSubdivisionId
        ? formAllRegularUnits.filter(u => u.parentUnitId === selectedSubdivisionId)
        : formAllRegularUnits)
    : formAllRegularUnits;

  const allowedBindingLevelsForForm: Array<{ value: UserOrgBindingLevel; label: string }> = useMemo(() => {
    if (formDeptStructure === 'COORDENACAO') {
      const opts: Array<{ value: UserOrgBindingLevel; label: string }> = [
        { value: 'SEDE_COORDENADORIA', label: 'Sede da Coordenadoria' },
        { value: 'COORDENACAO', label: 'Coordenação / Coordenadoria' }
      ];
      if (formAllRegularUnits.length > 0) {
        opts.push({ value: 'UNIDADE', label: 'Unidade' });
      }
      return opts;
    }
    const opts: Array<{ value: UserOrgBindingLevel; label: string }> = [
      { value: 'DEPARTAMENTO', label: 'Departamento (Lotação Direta)' }
    ];
    if (formDeptStructure === 'REGIONAL') {
      opts.push({ value: 'REGIONAL', label: 'Regional' });
      opts.push({ value: 'UNIDADE', label: 'Unidade (vinculada à Regional)' });
    } else if (formDeptStructure === 'DIVISAO') {
      opts.push({ value: 'DIVISAO', label: 'Divisão' });
      opts.push({ value: 'UNIDADE', label: 'Unidade (vinculada à Divisão)' });
    } else {
      opts.push({ value: 'UNIDADE', label: 'Unidade' });
    }
    return opts;
  }, [formDeptStructure, formAllRegularUnits.length]);

  const formEffectiveUnitId = isRestrictedRegistrar
    ? currentUser.unitId
    : nivelVinculo === 'DEPARTAMENTO'
    ? (formDeptSedeNode?.id || '')
    : (unitId || '');
  const formEffectiveUnit = units.find(u => u.id === formEffectiveUnitId);
  const isFormUnitCat = canOrgNodeHaveAircraft(formEffectiveUnit, formTargetDept);
  const isFormUnitCanil = canOrgNodeHaveCanil(formEffectiveUnit, formTargetDept);
  const isFormUnitCore = isCoreUnitName(formEffectiveUnit?.name) || isCoreUnitName(formEffectiveUnit?.sigla);

  // Regra de autorização hierárquica:
  // O usuário cadastrador libera apenas perfis que possui, exceto Policial (sempre permitido) e
  // Operador Canino quando Administrador ou Armeiro cadastra/edita usuário em unidade com Canil.
  const canGrantRole = (roleToGrant: UserRole): boolean => {
    if (roleToGrant === 'Policial') return true;
    if (isGeral) return true;
    if (roleToGrant === 'Geral') return false;
    if (roleToGrant === 'operador_canino' && (isAdministrador || isArmeiro) && isFormUnitCanil) {
      return true;
    }
    return currentUserRoles.includes(roleToGrant);
  };

  const allSystemRoles: UserRole[] = isGeral
    ? ['Geral', 'Administrador', 'Armeiro', 'Policial', 'Explosivista', 'operador_canino']
    : ['Administrador', 'Armeiro', 'Policial', 'Explosivista', 'operador_canino'];

  // Para novos usuários: mostra apenas os perfis que o usuário pode conceder.
  // Para edição: inclui também perfis preexistentes do policial para preservação visual.
  const rolesList: UserRole[] = allSystemRoles.filter(r =>
    canGrantRole(r) || (editingUser && (editingUser.roles?.includes(r) || editingUser.role === r))
  );
  const allAeronaves = storage.getAeronaves();
  const allEquipesUnidade = storage.getEquipesUnidade();
  const allSystemUsersUnfiltered = useMemo(() => {
    const raw = storage.getAllUsersUnfiltered();
    return raw && raw.length > 0 ? raw : users;
  }, [users]);
  const allSystemUnitsUnfiltered = useMemo(() => {
    const raw = storage.getAllUnits();
    return raw && raw.length > 0 ? raw : units;
  }, [units]);
  const canManageUnitTeams = isGeral || isAdministrador || isArmeiro || hasGerenciarPlantaoEscalaPerm;
  const catUnitAeronaves = isFormUnitCat && formEffectiveUnitId
    ? allAeronaves.filter(a => a.unitId === formEffectiveUnitId)
    : [];

  const toggleCatFuncaoEnabled = (funcao: CatFuncaoUsuario) => {
    setCatHabilitacoesMap(prev => {
      const cur = prev[funcao];
      return {
        ...prev,
        [funcao]: cur.enabled
          ? { enabled: false, aeronaveIds: [] }
          : { enabled: true, aeronaveIds: [...cur.aeronaveIds] }
      };
    });
  };

  const toggleCatAeronaveForFuncao = (funcao: CatFuncaoUsuario, aeronaveId: string) => {
    setCatHabilitacoesMap(prev => {
      const cur = prev[funcao];
      const has = cur.aeronaveIds.includes(aeronaveId);
      return {
        ...prev,
        [funcao]: {
          enabled: true,
          aeronaveIds: has
            ? cur.aeronaveIds.filter(id => id !== aeronaveId)
            : [...cur.aeronaveIds, aeronaveId]
        }
      };
    });
  };

  const addCatAeronaveForFuncao = (funcao: CatFuncaoUsuario, aeronaveId: string) => {
    if (!aeronaveId) return;
    setCatHabilitacoesMap(prev => {
      const cur = prev[funcao];
      if (cur.aeronaveIds.includes(aeronaveId)) return prev;
      return {
        ...prev,
        [funcao]: {
          enabled: true,
          aeronaveIds: [...cur.aeronaveIds, aeronaveId]
        }
      };
    });
  };

  const setAllCatAeronavesForFuncao = (funcao: CatFuncaoUsuario, ids: string[]) => {
    setCatHabilitacoesMap(prev => ({
      ...prev,
      [funcao]: {
        enabled: true,
        aeronaveIds: Array.from(new Set(ids))
      }
    }));
  };

  const pruneCatHabilitacoesByUnit = (
    nextUnitId: string,
    nextUnitObj?: Unit | null,
    nextDeptObj?: Department | null
  ) => {
    const resolvedUnit = nextUnitObj ?? (nextUnitId ? units.find(u => u.id === nextUnitId) || null : null);
    const resolvedDept = nextDeptObj ?? (resolvedUnit ? departments.find(d => d.id === resolvedUnit.departmentId) || null : null);
    if (!canOrgNodeHaveAircraft(resolvedUnit, resolvedDept)) {
      setCatHabilitacoesMap(createEmptyCatHabilitacoesMap());
      return;
    }
    const validIds = new Set(
      allAeronaves.filter(a => a.unitId === nextUnitId).map(a => a.id)
    );
    setCatHabilitacoesMap(prev => {
      const next = createEmptyCatHabilitacoesMap();
      for (const f of CAT_FUNCOES_USUARIO) {
        next[f] = {
          enabled: prev[f].enabled,
          aeronaveIds: prev[f].aeronaveIds.filter(id => validIds.has(id))
        };
      }
      return next;
    });
  };

  // Open User Modal
  const handleOpenUserModal = (usr?: User) => {
    setErrorMsg('');
    setMaspLookupResult(null);
    setMaspLookupLoading(false);
    if (usr) {
      setEditingUser(usr);
      const todayIsoModal = new Date().toISOString().slice(0, 10);
      const existingAfast = unitAfastamentosList.find(
        (a) =>
          a.userId === usr.id &&
          a.ativo &&
          a.dataInicio <= todayIsoModal &&
          (!a.dataFim || todayIsoModal <= a.dataFim)
      );
      setUserModalAfastado(Boolean(existingAfast));
      setUserModalAfastMotivo(existingAfast?.motivo || '');
      setUserModalAfastPodePatrimonial(existingAfast?.podeParticiparPlantaoPatrimonial === true);
      setUserModalAfastActiveId(existingAfast?.id || null);
      setMaspRaw(usr.masp);
      setName(usr.name);
      setPhone(usr.phone);
      const rawCargo = (usr.cargo || '').toUpperCase().trim();
      const validCargos: UserCargo[] = ['DELEGADO', 'PERITO', 'INVESTIGADOR', 'ESCRIVÃO'];
      if (validCargos.includes(rawCargo as UserCargo)) {
        setCargo(rawCargo as UserCargo);
      } else {
        setCargo('INVESTIGADOR');
      }
      setNumeroOperador((usr.numeroOperador || '').replace(/\D/g, '').slice(0, 2));
      setRole(usr.role);
      const userRoles = usr.roles && usr.roles.length > 0 ? usr.roles : [usr.role];
      setSelectedRoles(userRoles);
      const resolvedDeptId = isRestrictedRegistrar ? currentUser.departmentId : usr.departmentId;
      const resolvedDeptObj = departments.find(d => d.id === resolvedDeptId);
      const resolvedDeptStruct = resolvedDeptObj && isAcadepolDepartmentObj(resolvedDeptObj)
        ? 'PADRAO'
        : (resolvedDeptObj?.tipoEstrutura || 'PADRAO');
      const resolvedUnitId = isRestrictedRegistrar ? currentUser.unitId : usr.unitId;
      const resolvedUnitObj = units.find(u => u.id === resolvedUnitId);
      const resolvedSedeCoord = resolvedDeptStruct === 'COORDENACAO'
        ? units.find(u => u.departmentId === resolvedDeptId && u.tipoUnidade === 'SEDE_COORDENADORIA')
        : undefined;
      setDeptId(resolvedDeptId);
      if (!resolvedUnitId || resolvedUnitObj?.tipoUnidade === 'DEPARTAMENTO' || usr.nivelVinculo === 'DEPARTAMENTO') {
        if (resolvedDeptStruct === 'COORDENACAO') {
          setNivelVinculo('SEDE_COORDENADORIA');
          setUnitId(resolvedSedeCoord?.id || resolvedUnitId || '');
          setSelectedSubdivisionId(resolvedSedeCoord?.id || '');
        } else {
          setUnitId(resolvedUnitId);
          setNivelVinculo('DEPARTAMENTO');
          setSelectedSubdivisionId('');
        }
      } else if (resolvedUnitObj?.tipoUnidade === 'REGIONAL') {
        setUnitId(resolvedUnitId);
        setNivelVinculo('REGIONAL');
        setSelectedSubdivisionId(resolvedUnitObj.id);
      } else if (resolvedUnitObj?.tipoUnidade === 'DIVISAO') {
        setUnitId(resolvedUnitId);
        setNivelVinculo('DIVISAO');
        setSelectedSubdivisionId(resolvedUnitObj.id);
      } else if (resolvedUnitObj?.tipoUnidade === 'SEDE_COORDENADORIA') {
        setUnitId(resolvedUnitId);
        setNivelVinculo('SEDE_COORDENADORIA');
        setSelectedSubdivisionId(resolvedUnitObj.id);
      } else if (resolvedUnitObj?.tipoUnidade === 'COORDENACAO') {
        setUnitId(resolvedUnitId);
        setNivelVinculo('COORDENACAO');
        setSelectedSubdivisionId(resolvedUnitObj.parentUnitId || '');
      } else {
        setUnitId(resolvedUnitId);
        setNivelVinculo(usr.nivelVinculo || 'UNIDADE');
        setSelectedSubdivisionId(resolvedUnitObj?.parentUnitId || '');
      }
      setCanMoveAmmo(isRestrictedRegistrar ? false : usr.canMoveAmmunition);
      setCanMoveWeapons(isRestrictedRegistrar ? false : usr.canMoveWeapons);
      setHasSystemAccess(usr.hasSystemAccess);
      setManagementScope(usr.managementScope || 'unit');
      setOcupacaoEstrategica(usr.ocupacaoEstrategica || '');
      setGerenciarPops(Boolean(usr.gerenciarPops));
      setGerenciarPlantaoEscala(Boolean(usr.gerenciarPlantaoEscala));
      setUserCourses(usr.courses || []);
      setIsTeacher(Boolean(usr.isTeacher));
      const existingSubjs = getUserTeacherSubjects(usr);
      setTeacherSubjects(existingSubjs.length > 0 ? existingSubjs : ['MEAF']);
      setTeacherSubject(existingSubjs[0] || usr.teacherSubject || 'MEAF');
      const normLvl = normalizeTeacherLevel(usr.teacherLevel);
      setTeacherLevel(normLvl);
      setProfessorSigla(usr.professorSigla || '');
      setProfessorLotacao(usr.professorLotacao === 'Interior' ? 'Interior' : 'RMBH');
      setIsCourseCoordinator(Boolean(usr.isCourseCoordinator));
      setCoordinatorSubject(usr.coordinatorSubject || 'MEAF');
      setCanManageFormacaoCourses(Boolean(usr.canManageFormacaoCourses));
      setCanManageContinuadoCourses(Boolean(usr.canManageContinuadoCourses));
      setCanCreateAcademyCourses(Boolean(usr.canCreateAcademyCourses));
      setCanManageCanilAndAnimals(Boolean(usr.canManageCanilAndAnimals));
      setCanRegisterCanilMeds(Boolean(usr.canRegisterCanilMeds));
      setCanAdministerCanilMeds(Boolean(usr.canAdministerCanilMeds));
      setCanViewAllCanilReports(Boolean(usr.canViewAllCanilReports));
      setCatHabilitacoesMap(buildCatHabilitacoesMapFromUser(usr));
    } else {
      setEditingUser(null);
      setMaspRaw('');
      setName('');
      setPhone('');
      setCargo('INVESTIGADOR');
      setNumeroOperador('');
      setRole('Policial');
      setSelectedRoles(['Policial']);
      const isDeptCardSelected = Boolean(selectedUnitId && selectedUnitId.startsWith('__DEPT__:'));
      const deptCardId = isDeptCardSelected && selectedUnitId ? selectedUnitId.replace('__DEPT__:', '') : '';
      const activeSelectedUnit =
        selectedUnitId && selectedUnitId !== '__SEM_UNIDADE__' && !isDeptCardSelected
          ? units.find(u => u.id === selectedUnitId)
          : undefined;
      const initialDept = isRestrictedRegistrar
        ? currentUser.departmentId
        : isDeptCardSelected
        ? deptCardId
        : activeSelectedUnit
        ? activeSelectedUnit.departmentId
        : (isGeral ? (departments[0]?.id || '') : currentUser.departmentId);
      setDeptId(initialDept);
      const initialDeptObj = departments.find(d => d.id === initialDept);
      const initialDeptStruct = initialDeptObj && isAcadepolDepartmentObj(initialDeptObj)
        ? 'PADRAO'
        : (initialDeptObj?.tipoEstrutura || 'PADRAO');
      const initialUnits = units.filter(u => u.departmentId === initialDept);

      if (isRestrictedRegistrar) {
        setUnitId(currentUser.unitId);
        const curUnitObj = units.find(u => u.id === currentUser.unitId);
        setNivelVinculo(currentUser.nivelVinculo || curUnitObj?.tipoUnidade || 'UNIDADE');
        setSelectedSubdivisionId(curUnitObj?.parentUnitId || '');
      } else if (isDeptCardSelected) {
        if (initialDeptStruct === 'COORDENACAO') {
          const sedeCoord = initialUnits.find(u => u.tipoUnidade === 'SEDE_COORDENADORIA');
          setNivelVinculo('SEDE_COORDENADORIA');
          setUnitId(sedeCoord?.id || '');
          setSelectedSubdivisionId(sedeCoord?.id || '');
        } else {
          const sede = initialUnits.find(u => u.tipoUnidade === 'DEPARTAMENTO');
          setNivelVinculo('DEPARTAMENTO');
          setUnitId(sede?.id || '');
          setSelectedSubdivisionId('');
        }
      } else if (activeSelectedUnit) {
        setUnitId(activeSelectedUnit.id);
        setNivelVinculo(activeSelectedUnit.tipoUnidade || 'UNIDADE');
        setSelectedSubdivisionId(activeSelectedUnit.parentUnitId || '');
      } else if (initialDeptStruct === 'COORDENACAO') {
        const firstCoord = initialUnits.find(u => u.tipoUnidade === 'COORDENACAO');
        const firstSedeCoord = initialUnits.find(u => u.tipoUnidade === 'SEDE_COORDENADORIA');
        if (firstCoord) {
          setNivelVinculo('COORDENACAO');
          setUnitId(firstCoord.id);
          setSelectedSubdivisionId(firstCoord.parentUnitId || '');
        } else if (firstSedeCoord) {
          setNivelVinculo('SEDE_COORDENADORIA');
          setUnitId(firstSedeCoord.id);
          setSelectedSubdivisionId(firstSedeCoord.id);
        } else {
          setNivelVinculo('SEDE_COORDENADORIA');
          setUnitId('');
          setSelectedSubdivisionId('');
        }
      } else if (initialDeptStruct === 'REGIONAL' || initialDeptStruct === 'DIVISAO') {
        const firstSub = initialUnits.find(u => u.tipoUnidade === initialDeptStruct);
        const firstChild = firstSub ? initialUnits.find(u => u.parentUnitId === firstSub.id) : initialUnits.find(u => !u.tipoUnidade || u.tipoUnidade === 'UNIDADE');
        if (firstChild) {
          setNivelVinculo('UNIDADE');
          setSelectedSubdivisionId(firstChild.parentUnitId || firstSub?.id || '');
          setUnitId(firstChild.id);
        } else if (firstSub) {
          setNivelVinculo(initialDeptStruct);
          setSelectedSubdivisionId(firstSub.id);
          setUnitId(firstSub.id);
        } else {
          setNivelVinculo('DEPARTAMENTO');
          setSelectedSubdivisionId('');
          setUnitId('');
        }
      } else {
        const firstUnit = initialUnits.find(u => !u.tipoUnidade || u.tipoUnidade === 'UNIDADE') || initialUnits[0];
        setNivelVinculo(firstUnit ? (firstUnit.tipoUnidade || 'UNIDADE') : 'DEPARTAMENTO');
        setUnitId(firstUnit?.id || '');
        setSelectedSubdivisionId('');
      }
      setCanMoveAmmo(false);
      setCanMoveWeapons(false);
      setHasSystemAccess(true);
      setUserModalAfastado(false);
      setUserModalAfastMotivo('');
      setUserModalAfastPodePatrimonial(false);
      setUserModalAfastActiveId(null);
      setManagementScope('unit');
      setOcupacaoEstrategica('');
      setGerenciarPops(false);
      setGerenciarPlantaoEscala(false);
      setUserCourses([]);
      setIsTeacher(false);
      setTeacherSubject('MEAF');
      setTeacherSubjects(['MEAF']);
      setTeacherLevel('03');
      setProfessorSigla('');
      setProfessorLotacao('RMBH');
      setIsCourseCoordinator(false);
      setCoordinatorSubject('MEAF');
      setCanManageFormacaoCourses(false);
      setCanManageContinuadoCourses(false);
      setCanCreateAcademyCourses(false);
      setCanManageCanilAndAnimals(false);
      setCanRegisterCanilMeds(false);
      setCanAdministerCanilMeds(false);
      setCanViewAllCanilReports(false);
      setCatHabilitacoesMap(createEmptyCatHabilitacoesMap());
    }
    setShowUserModal(true);
  };

  const canEditOtherUserMasp = isGeral && Boolean(editingUser) && editingUser?.id !== currentUser.id;

  const resolveLookupExistingMasp = async (cleanDigits: string) => {
    const serverFound = await storage.lookupUserByMasp(cleanDigits);
    if (serverFound) {
      const deptFallback =
        serverFound.departmentName ||
        storage.getAllDepartments().find(d => d.id === serverFound.departmentId)?.name ||
        departments.find(d => d.id === serverFound.departmentId)?.name ||
        '';
      const unitFallbackObj =
        allSystemUnitsUnfiltered.find(un => un.id === serverFound.unitId) ||
        units.find(un => un.id === serverFound.unitId);
      const unitFallback = serverFound.unitName || (unitFallbackObj ? getUnitDisplayName(unitFallbackObj) : '');
      return {
        ...serverFound,
        departmentName: deptFallback,
        unitName: unitFallback,
        isUnlinked: Boolean(serverFound.isUnlinked ?? (!serverFound.unitId && !serverFound.departmentId))
      };
    }

    const localFound =
      allSystemUsersUnfiltered.find(u => cleanMasp(u.masp) === cleanDigits) ||
      users.find(u => cleanMasp(u.masp) === cleanDigits);
    if (!localFound) return null;

    const unitObj =
      allSystemUnitsUnfiltered.find(un => un.id === localFound.unitId) ||
      units.find(un => un.id === localFound.unitId);
    const deptIdResolved = localFound.departmentId || unitObj?.departmentId || '';
    const deptObj =
      storage.getAllDepartments().find(d => d.id === deptIdResolved) ||
      departments.find(d => d.id === deptIdResolved);
    return {
      id: localFound.id,
      masp: formatMasp(localFound.masp),
      name: localFound.name,
      cargo: localFound.cargo,
      departmentId: deptIdResolved,
      unitId: localFound.unitId || '',
      unitName: unitObj ? getUnitDisplayName(unitObj) : '',
      departmentName: deptObj?.name || '',
      isUnlinked: !String(localFound.unitId || '').trim() && !String(localFound.departmentId || '').trim()
    };
  };

  // MASP blur check
  const handleMaspBlur = async () => {
    const clean = cleanMasp(maspRaw);
    if (!clean) {
      setMaspLookupResult(null);
      return;
    }

    if (editingUser) {
      if (!canEditOtherUserMasp) return;
      if (clean === cleanMasp(editingUser.masp)) return;
      const duplicate =
        allSystemUsersUnfiltered.find(u => cleanMasp(u.masp) === clean && u.id !== editingUser.id) ||
        users.find(u => cleanMasp(u.masp) === clean && u.id !== editingUser.id);
      if (duplicate) {
        setErrorMsg(`Já existe outro policial cadastrado (${duplicate.name}) com o MASP ${formatMasp(clean)}.`);
      }
      return;
    }

    setMaspLookupLoading(true);
    setErrorMsg('');
    try {
      const existing = await resolveLookupExistingMasp(clean);
      if (!existing) {
        setMaspLookupResult(null);
        return;
      }
      setMaspLookupResult(existing);

      if (!existing.isUnlinked) {
        const deptLabel = existing.departmentName || 'Não informado';
        const unitLabel = existing.unitName || 'Sede do Departamento';
        setErrorMsg(
          `O policial ${existing.name} (MASP: ${formatMasp(existing.masp)}) já está cadastrado no sistema — Departamento: ${deptLabel} | Unidade: ${unitLabel}.`
        );
        if (canManageTeachers) {
          const localUserMatch =
            allSystemUsersUnfiltered.find(u => u.id === existing.id) ||
            users.find(u => u.id === existing.id);
          if (localUserMatch) {
            setExistingMaspUser(localUserMatch);
            setPromoteSubject('MEAF');
            setShowPromoteTeacherModal(true);
          }
        }
      }
    } finally {
      setMaspLookupLoading(false);
    }
  };

  const handleConfirmIncludeUnlinkedUser = async () => {
    if (!maspLookupResult || !maspLookupResult.isUnlinked) return;
    const targetUnitId =
      unitId && unitId !== '__SEM_UNIDADE__'
        ? unitId
        : selectedUnitId && selectedUnitId !== '__SEM_UNIDADE__'
          ? selectedUnitId
          : currentUser.unitId || '';
    const targetDeptId =
      deptId ||
      selectedUnitObj?.departmentId ||
      currentUser.departmentId ||
      '';

    if (!targetUnitId && !targetDeptId) {
      setErrorMsg('Selecione uma unidade válida para incluir este policial.');
      return;
    }

    setLinkingUnlinkedUser(true);
    setErrorMsg('');
    try {
      const res = await storage.linkUserToUnit(maspLookupResult.id, {
        unitId: targetUnitId,
        departmentId: targetDeptId
      });
      setSuccessMsg(
        `O policial ${maspLookupResult.name} (MASP: ${formatMasp(maspLookupResult.masp)}) foi incluído na unidade ${res.unitName || selectedUnitObj?.name || 'selecionada'} com sucesso!`
      );
      setMaspLookupResult(null);
      setShowUserModal(false);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao incluir policial na unidade.');
    } finally {
      setLinkingUnlinkedUser(false);
    }
  };

  const handleConfirmUnlinkUser = async () => {
    if (!unlinkTargetUser) return;
    setUnlinkingUser(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await storage.unlinkUserFromUnit(unlinkTargetUser.id);
      setSuccessMsg(
        `O policial ${unlinkTargetUser.name} (MASP: ${formatMasp(unlinkTargetUser.masp)}) foi desvinculado da unidade e permanece no banco de dados sem unidade vinculada.`
      );
      setUnlinkTargetUser(null);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao desvincular usuário.');
    } finally {
      setUnlinkingUser(false);
    }
  };

  const handleConfirmPromoteTeacher = async () => {
    if (!existingMaspUser) return;
    try {
      await storage.updateUser(existingMaspUser.id, {
        isTeacher: true,
        teacherSubject: promoteSubject
      });

      setSuccessMsg(`O policial ${existingMaspUser.name} (MASP: ${formatMasp(existingMaspUser.masp)}) foi tornado Professor da disciplina ${promoteSubject}!`);
      setShowPromoteTeacherModal(false);
      setShowUserModal(false);
      setExistingMaspUser(null);
      setMaspLookupResult(null);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao promover policial para professor.');
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const cleanMaspInput = cleanMasp(maspRaw);
    if (!cleanMaspInput) {
      setErrorMsg('Informe o MASP contendo apenas números.');
      return;
    }
    if (!editingUser) {
      const existingCheck =
        maspLookupResult && cleanMasp(maspLookupResult.masp) === cleanMaspInput
          ? maspLookupResult
          : await resolveLookupExistingMasp(cleanMaspInput);
      if (existingCheck) {
        setMaspLookupResult(existingCheck);
        if (existingCheck.isUnlinked) {
          setErrorMsg(
            `O policial ${existingCheck.name} (MASP: ${formatMasp(existingCheck.masp)}) já está cadastrado sem unidade. Clique em "Sim, incluir nessa unidade" acima para vinculá-lo.`
          );
        } else {
          setErrorMsg(
            `O policial ${existingCheck.name} (MASP: ${formatMasp(existingCheck.masp)}) já está cadastrado no sistema — Departamento: ${existingCheck.departmentName || 'Não informado'} | Unidade: ${existingCheck.unitName || 'Sede do Departamento'}.`
          );
        }
        return;
      }
    }
    if (editingUser && canEditOtherUserMasp && cleanMaspInput !== cleanMasp(editingUser.masp)) {
      const duplicate = users.find(u => cleanMasp(u.masp) === cleanMaspInput && u.id !== editingUser.id);
      if (duplicate) {
        setErrorMsg(`Já existe outro policial cadastrado (${duplicate.name}) com o MASP ${formatMasp(cleanMaspInput)}.`);
        return;
      }
    }

    if (selectedRoles.length === 0) {
      setErrorMsg('Selecione ao menos um perfil de acesso para o policial.');
      return;
    }

    if (!editingUser && selectedRoles.includes('Geral') && !isGeral) {
      setErrorMsg('Apenas administradores com perfil Geral podem conceder o perfil Geral.');
      return;
    }

    // Validação estrita: O usuário só pode liberar acesso aos perfis que ele próprio possui
    for (const r of selectedRoles) {
      if (!canGrantRole(r)) {
        const wasAlreadyAssigned = editingUser && (editingUser.roles?.includes(r) || editingUser.role === r);
        if (!wasAlreadyAssigned) {
          const label = r === 'operador_canino' ? 'Operador Canino' : r;
          setErrorMsg(`Você não possui a permissão de "${label}" e não pode liberá-la para outros usuários.`);
          return;
        }
      }
    }

    const primaryRole = selectedRoles[0] || 'Policial';

    try {
      const targetDeptId = isRestrictedRegistrar ? currentUser.departmentId : (deptId || currentUser.departmentId);
      const targetDeptObj = departments.find(d => d.id === targetDeptId);
      const targetDeptStruct = targetDeptObj && isAcadepolDepartmentObj(targetDeptObj)
        ? 'PADRAO'
        : (targetDeptObj?.tipoEstrutura || 'PADRAO');
      const targetDeptSedeNode = units.find(u => u.departmentId === targetDeptId && u.tipoUnidade === 'DEPARTAMENTO');
      const targetDeptSedeCoord = units.find(u => u.departmentId === targetDeptId && u.tipoUnidade === 'SEDE_COORDENADORIA');

      let targetNivelVinculo: UserOrgBindingLevel = isRestrictedRegistrar
        ? (currentUser.nivelVinculo || (units.find(u => u.id === currentUser.unitId)?.tipoUnidade || 'UNIDADE'))
        : nivelVinculo;

      let targetUnitId = isRestrictedRegistrar
        ? currentUser.unitId
        : targetNivelVinculo === 'DEPARTAMENTO'
        ? (targetDeptSedeNode?.id || '')
        : unitId;

      if (!isRestrictedRegistrar && targetDeptStruct === 'COORDENACAO' && targetNivelVinculo === 'DEPARTAMENTO') {
        targetNivelVinculo = 'SEDE_COORDENADORIA';
        targetUnitId = targetDeptSedeCoord?.id || targetUnitId;
      }

      if (!isRestrictedRegistrar && targetNivelVinculo !== 'DEPARTAMENTO' && !targetUnitId) {
        setErrorMsg(`Selecione a ${getUnitOrgTypeLabel(targetNivelVinculo)} para vincular o policial.`);
        return;
      }

      const finalCanMoveAmmo = isRestrictedRegistrar ? false : canMoveAmmo;
      const finalCanMoveWeapons = isRestrictedRegistrar ? false : canMoveWeapons;
      const finalManagementScope = managementScope || 'unit';

      const finalIsCoordinator = canAssignCourseCoordinator
        ? isCourseCoordinator
        : Boolean(editingUser?.isCourseCoordinator);
      const finalCoordinatorSubject = finalIsCoordinator
        ? (canAssignCourseCoordinator ? coordinatorSubject : editingUser?.coordinatorSubject)
        : undefined;
      const finalCanManageFormacao = canAssignManageFormacao
        ? canManageFormacaoCourses
        : Boolean(editingUser?.canManageFormacaoCourses);
      const finalCanManageContinuado = canAssignManageContinuado
        ? canManageContinuadoCourses
        : Boolean(editingUser?.canManageContinuadoCourses);
      const finalCanCreateCourses = canAssignCreateCourses
        ? canCreateAcademyCourses
        : Boolean(editingUser?.canCreateAcademyCourses);

      const targetUnitObj = units.find(u => u.id === targetUnitId);
      const targetUnitIsCat = canOrgNodeHaveAircraft(targetUnitObj, targetDeptObj);
      const validCatAeronaveIdSet = new Set(
        storage
          .getAeronaves()
          .filter(a => a.unitId === targetUnitId)
          .map(a => a.id)
      );
      const finalCatHabilitacoes: CatHabilitacaoUsuario[] = [];
      if (targetUnitIsCat) {
        for (const funcao of CAT_FUNCOES_USUARIO) {
          const entry = catHabilitacoesMap[funcao];
          if (!entry?.enabled) continue;
          const filteredIds: string[] = Array.from(
            new Set<string>(entry.aeronaveIds.filter(aid => validCatAeronaveIdSet.has(aid)))
          );
          if (validCatAeronaveIdSet.size > 0 && filteredIds.length === 0) {
            setErrorMsg(
              `Selecione ao menos uma aeronave para a função "${getCatFuncaoDisplayLabel(funcao)}" ou desmarque essa função.`
            );
            return;
          }
          finalCatHabilitacoes.push({
            funcao,
            aeronaveIds: filteredIds
          });
        }
      }
      const finalCatFuncao: CatFuncaoUsuario | undefined = finalCatHabilitacoes[0]?.funcao;
      const finalCatAeronaveIds: string[] = Array.from(
        new Set(finalCatHabilitacoes.flatMap(h => h.aeronaveIds))
      );

      const targetUnitIsCore = isCoreUnitName(targetUnitObj?.name) || isCoreUnitName(targetUnitObj?.sigla);
      const cleanNumOp = targetUnitIsCore ? numeroOperador.replace(/\D/g, '').slice(0, 2) : (editingUser?.numeroOperador || '');

      const allowedOcupacoesForSave = getAllowedOcupacoesEstrategicas(targetDeptStruct, cargo, targetNivelVinculo);
      const finalOcupacaoEstrategica: OcupacaoEstrategica | null =
        ocupacaoEstrategica && allowedOcupacoesForSave.includes(ocupacaoEstrategica)
          ? ocupacaoEstrategica
          : null;
      const canGrantPopPerm = canUserGrantGerenciarPops(currentUser);
      const finalGerenciarPops = canGrantPopPerm ? gerenciarPops : Boolean(editingUser?.gerenciarPops);
      const canGrantPlantaoPerm = canUserGrantGerenciarPlantaoEscala(currentUser);
      const finalGerenciarPlantaoEscala = canGrantPlantaoPerm
        ? gerenciarPlantaoEscala
        : Boolean(editingUser?.gerenciarPlantaoEscala);

      if (userModalAfastado && !userModalAfastMotivo.trim()) {
        setErrorMsg('Informe o motivo do afastamento das funções (até 200 caracteres).');
        return;
      }

      let savedUserId = editingUser?.id || '';
      if (editingUser) {
        await storage.updateUser(editingUser.id, {
          masp: canEditOtherUserMasp ? formatMasp(cleanMaspInput) : formatMasp(editingUser.masp),
          name: name.trim(),
          phone: cleanPhone(phone),
          cargo,
          numeroOperador: cleanNumOp || undefined,
          role: isPlantaoEscalaOnlyManager ? editingUser.role : primaryRole,
          roles: isPlantaoEscalaOnlyManager ? editingUser.roles : selectedRoles,
          departmentId: isPlantaoEscalaOnlyManager ? editingUser.departmentId : targetDeptId,
          unitId: isPlantaoEscalaOnlyManager ? editingUser.unitId : targetUnitId,
          nivelVinculo: isPlantaoEscalaOnlyManager ? editingUser.nivelVinculo : targetNivelVinculo,
          ocupacaoEstrategica: finalOcupacaoEstrategica,
          gerenciarPops: finalGerenciarPops,
          gerenciarPlantaoEscala: finalGerenciarPlantaoEscala,
          canMoveAmmunition: isPlantaoEscalaOnlyManager ? editingUser.canMoveAmmunition : finalCanMoveAmmo,
          canMoveWeapons: isPlantaoEscalaOnlyManager ? editingUser.canMoveWeapons : finalCanMoveWeapons,
          hasSystemAccess: isPlantaoEscalaOnlyManager ? editingUser.hasSystemAccess : hasSystemAccess,
          managementScope: isPlantaoEscalaOnlyManager ? editingUser.managementScope : finalManagementScope,
          courses: userCourses,
          isTeacher: canManageTeachers ? isTeacher : editingUser.isTeacher,
          teacherSubject: canManageTeachers ? (isTeacher ? (teacherSubjects[0] || teacherSubject) : undefined) : editingUser.teacherSubject,
          teacherSubjects: canManageTeachers ? (isTeacher ? teacherSubjects : []) : editingUser.teacherSubjects,
          teacherLevel: canManageTeachers && isTeacher && canEditTeacherLevel ? teacherLevel : undefined,
          professorSigla: canManageTeachers ? (professorSigla.trim() || undefined) : editingUser.professorSigla,
          professorLotacao: canManageTeachers ? (isTeacher ? professorLotacao : undefined) : editingUser.professorLotacao,
          isCourseCoordinator: finalIsCoordinator,
          coordinatorSubject: finalCoordinatorSubject,
          canManageFormacaoCourses: finalCanManageFormacao,
          canManageContinuadoCourses: finalCanManageContinuado,
          canCreateAcademyCourses: finalCanCreateCourses,
          canManageCanilAndAnimals: selectedRoles.includes('operador_canino') ? canManageCanilAndAnimals : false,
          canRegisterCanilMeds: selectedRoles.includes('operador_canino') ? canRegisterCanilMeds : false,
          canAdministerCanilMeds: selectedRoles.includes('operador_canino') ? canAdministerCanilMeds : false,
          canViewAllCanilReports: selectedRoles.includes('operador_canino') ? canViewAllCanilReports : false,
          catFuncao: finalCatFuncao,
          catAeronaveIds: finalCatAeronaveIds,
          catHabilitacoes: finalCatHabilitacoes
        });
        setSuccessMsg('Policial atualizado com sucesso.');
      } else {
        const added = await storage.addUser({
          name: name.trim(),
          masp: formatMasp(cleanMaspInput),
          phone: cleanPhone(phone),
          cargo,
          numeroOperador: cleanNumOp || undefined,
          role: primaryRole,
          roles: selectedRoles,
          departmentId: targetDeptId,
          unitId: targetUnitId,
          nivelVinculo: targetNivelVinculo,
          ocupacaoEstrategica: finalOcupacaoEstrategica,
          gerenciarPops: finalGerenciarPops,
          gerenciarPlantaoEscala: finalGerenciarPlantaoEscala,
          canMoveAmmunition: finalCanMoveAmmo,
          canMoveWeapons: finalCanMoveWeapons,
          hasSystemAccess,
          managementScope: finalManagementScope,
          courses: userCourses,
          isTeacher: canManageTeachers ? isTeacher : false,
          teacherSubject: canManageTeachers && isTeacher ? (teacherSubjects[0] || teacherSubject) : undefined,
          teacherSubjects: canManageTeachers && isTeacher ? teacherSubjects : undefined,
          teacherLevel: canManageTeachers && isTeacher ? (canEditTeacherLevel ? teacherLevel : '03') : undefined,
          professorSigla: canManageTeachers ? (professorSigla.trim() || undefined) : undefined,
          professorLotacao: canManageTeachers && isTeacher ? professorLotacao : undefined,
          isCourseCoordinator: finalIsCoordinator,
          coordinatorSubject: finalCoordinatorSubject,
          canManageFormacaoCourses: finalCanManageFormacao,
          canManageContinuadoCourses: finalCanManageContinuado,
          canCreateAcademyCourses: finalCanCreateCourses,
          canManageCanilAndAnimals: selectedRoles.includes('operador_canino') ? canManageCanilAndAnimals : false,
          canRegisterCanilMeds: selectedRoles.includes('operador_canino') ? canRegisterCanilMeds : false,
          canAdministerCanilMeds: selectedRoles.includes('operador_canino') ? canAdministerCanilMeds : false,
          canViewAllCanilReports: selectedRoles.includes('operador_canino') ? canViewAllCanilReports : false,
          catFuncao: finalCatFuncao,
          catAeronaveIds: finalCatAeronaveIds,
          catHabilitacoes: finalCatHabilitacoes
        });
        savedUserId = added?.id || '';
        setSuccessMsg('Novo policial cadastrado com sucesso. A senha inicial será o número do MASP.');
      }

      // Sincroniza status de afastamento das funções se alterado no modal do usuário
      if (savedUserId && canEditUsersInUnit) {
        const todayIsoSave = new Date().toISOString().slice(0, 10);
        if (userModalAfastado) {
          if (userModalAfastActiveId) {
            await storage.updateUsuarioAfastamento(userModalAfastActiveId, {
              motivo: userModalAfastMotivo.trim().slice(0, 200),
              podeParticiparPlantaoPatrimonial: userModalAfastPodePatrimonial,
              ativo: true
            });
          } else {
            await storage.saveUsuarioAfastamento({
              userId: savedUserId,
              dataInicio: todayIsoSave,
              dataFim: null,
              motivo: userModalAfastMotivo.trim().slice(0, 200),
              exibirNaEscala: true,
              podeParticiparPlantaoPatrimonial: userModalAfastPodePatrimonial
            });
          }
          setFeriasAfastRefreshTick((t) => t + 1);
        } else if (userModalAfastActiveId) {
          await storage.updateUsuarioAfastamento(userModalAfastActiveId, {
            ativo: false,
            dataFim: todayIsoSave
          });
          setFeriasAfastRefreshTick((t) => t + 1);
        }
      }

      setShowUserModal(false);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao salvar policial.');
    }
  };

  const handleDeleteUser = (usr: User) => {
    setDeleteTargetUser({ type: 'user', id: usr.id, name: `o policial ${usr.name} (MASP: ${formatMasp(usr.masp)})` });
  };

  const canResetPassword = isGeral || isAdministrador || isArmeiro;

  const handleResetPassword = async () => {
    if (!editingUser) return;
    if (window.confirm(`Confirma o reset de senha de ${editingUser.name} (MASP: ${formatMasp(editingUser.masp)}) para o número do MASP?`)) {
      try {
        setErrorMsg('');
        setSuccessMsg('');
        await storage.resetUserPassword(editingUser.id);
        setSuccessMsg(`Senha do policial ${editingUser.name} resetada com sucesso para o MASP. No próximo login, o usuário deverá alterar sua senha.`);
      } catch (err: any) {
        setErrorMsg(err.message || 'Erro ao resetar senha do policial.');
      }
    }
  };

  const confirmExecuteDeleteUser = async () => {
    if (!deleteTargetUser) return;
    setErrorMsg('');
    setSuccessMsg('');
    try {
      if (deleteTargetUser.type === 'user') {
        await storage.deleteUser(deleteTargetUser.id);
        setSuccessMsg(`Policial excluído com sucesso.`);
      } else if (deleteTargetUser.type === 'equipe') {
        const res = await storage.deleteEquipeUnidade(deleteTargetUser.id);
        if (!res.success) {
          setErrorMsg(res.error || 'Erro ao excluir equipe.');
          return;
        }
        setSuccessMsg(`Equipe excluída com sucesso.`);
      } else {
        await storage.deleteCourse(deleteTargetUser.id);
        setSuccessMsg(`Curso excluído com sucesso.`);
      }
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao realizar exclusão.');
    } finally {
      setDeleteTargetUser(null);
    }
  };

  // Add/remove course for user
  const handleAddCourseToUser = (courseId: string) => {
    if (!courseId) return;
    if (userCourses.some(uc => uc.courseId === courseId)) return;

    setUserCourses([
      ...userCourses,
      { courseId, completionDate: new Date().toISOString().split('T')[0] }
    ]);
  };

  const handleUpdateCourseDate = (courseId: string, newDate: string) => {
    setUserCourses(
      userCourses.map(uc => (uc.courseId === courseId ? { ...uc, completionDate: newDate } : uc))
    );
  };

  const handleRemoveCourseFromUser = (courseId: string) => {
    setUserCourses(userCourses.filter(uc => uc.courseId !== courseId));
  };

  // Create Course Handler
  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCourseName.trim()) return;
    if (selectedModels.length === 0 || selectedCalibers.length === 0) {
      setErrorMsg('Selecione ao menos um modelo e um calibre abrangido pelo curso.');
      return;
    }

    try {
      await storage.addCourse({
        name: newCourseName.trim(),
        allowedModels: selectedModels,
        allowedCalibers: selectedCalibers,
        departmentId: currentUser.departmentId
      });
      setNewCourseName('');
      setSelectedModels([]);
      setSelectedCalibers([]);
      setShowCourseAddForm(false);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao criar curso');
    }
  };

  // --- EXCEL IMPORT HELPERS ---
  const allSystemUnits = storage.getAllUnits();
  const allowedUnitsForExcel = isGeral
    ? allSystemUnits
    : allSystemUnits.filter(u => u.departmentId === currentUser.departmentId);

  const normalizeStr = (val: string) =>
    String(val || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .trim()
      .replace(/\s+/g, ' ');

  const normalizeAlphaNum = (val: string) =>
    normalizeStr(val).replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

  const resolveExcelUnit = (rawUnit: string): Unit | undefined => {
    const target = normalizeStr(rawUnit);
    if (!target) {
      if (currentUser.unitId) {
        return allowedUnitsForExcel.find(u => u.id === currentUser.unitId) || allSystemUnits.find(u => u.id === currentUser.unitId);
      }
      return undefined;
    }
    const exact = allowedUnitsForExcel.find(u => normalizeStr(u.name) === target);
    if (exact) return exact;

    const targetClean = normalizeAlphaNum(target);
    const cleanMatch = allowedUnitsForExcel.find(u => normalizeAlphaNum(u.name) === targetClean);
    if (cleanMatch) return cleanMatch;

    const tokenMatch = allowedUnitsForExcel.find(u => {
      const tokens = normalizeStr(u.name).split(/[-–—/()]/).map(t => t.trim()).filter(Boolean);
      return tokens.includes(target) || tokens.some(t => normalizeAlphaNum(t) === targetClean);
    });
    if (tokenMatch) return tokenMatch;

    const partial = allowedUnitsForExcel.filter(u => {
      const uClean = normalizeAlphaNum(u.name);
      return uClean.includes(targetClean) || targetClean.includes(uClean);
    });
    if (partial.length === 1) return partial[0];

    return undefined;
  };

  const normalizeExcelCargo = (rawCargo: string): string => {
    const c = normalizeStr(rawCargo);
    if (!c) return 'INVESTIGADOR';
    if (c.includes('DELEGAD') || c === 'DPC') return 'DELEGADO';
    if (c.includes('ESCRIV') || c === 'EPC') return 'ESCRIVÃO';
    if (c.includes('PERIT')) return 'PERITO';
    if (c.includes('INVESTIGAD') || c === 'IPC' || c === 'INV') return 'INVESTIGADOR';
    if (c.includes('MEDICO') || c.includes('LEGISTA')) return 'Médico Legista';
    if (c.includes('EXPLOSIV')) return 'Explosivista';
    if (c.includes('VETERINAR')) return 'Veterinário';
    if (c.includes('CAES') || c.includes('CANIN')) return 'Condutor de Cães';
    if (c.includes('OPERADOR')) return 'Operador';
    return rawCargo.trim().toUpperCase();
  };

  const handleOpenExcelImportModal = () => {
    setShowUserModal(false);
    setExcelFileName('');
    setExcelRows([]);
    setExcelModalError('');
    setExcelImportResult(null);
    setShowExcelImportModal(true);
  };

  const handleDownloadExcelTemplate = () => {
    const sampleUnitName =
      allowedUnitsForExcel.find(u => u.id === currentUser.unitId)?.name ||
      allowedUnitsForExcel[0]?.name ||
      'COE';
    const wsData = [
      ['NOME', 'MASP', 'CARGO', 'UNIDADE'],
      ['JOÃO DA SILVA', '12345678', 'INVESTIGADOR', sampleUnitName]
    ];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    ws['!cols'] = [{ wch: 32 }, { wch: 16 }, { wch: 20 }, { wch: 28 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Usuários');
    XLSX.writeFile(
      wb,
      buildStandardDocumentFilename(
        'Modelo Importação de Usuários (Usuários)',
        sampleUnitName,
        currentUser.name,
        'xlsx'
      )
    );
  };

  const handleExcelFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setExcelModalError('');
    setExcelImportResult(null);
    setExcelFileName(file.name);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result;
        if (!buffer) {
          setExcelModalError('Não foi possível ler o arquivo selecionado.');
          return;
        }

        const workbook = XLSX.read(buffer, { type: 'array' });
        if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
          setExcelModalError('A planilha anexada não possui abas válidas.');
          return;
        }

        // Prioriza aba com nome "usuários" / "usuarios", caso exista; senão usa a primeira aba não vazia
        const preferredSheetName =
          workbook.SheetNames.find(sn => normalizeStr(sn).includes('USUARIO')) ||
          workbook.SheetNames[0];

        const worksheet = workbook.Sheets[preferredSheetName];
        const rawMatrix: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

        if (!rawMatrix || rawMatrix.length === 0) {
          setExcelModalError('A tabela Excel anexada está vazia.');
          return;
        }

        // Localiza a linha de cabeçalho contendo NOME e MASP nas primeiras 10 linhas
        let headerRowIdx = -1;
        let colIdxNome = -1;
        let colIdxMasp = -1;
        let colIdxCargo = -1;
        let colIdxUnidade = -1;

        for (let r = 0; r < Math.min(rawMatrix.length, 10); r++) {
          const rowCells = (rawMatrix[r] || []).map(cell => normalizeStr(String(cell ?? '')));
          const nIdx = rowCells.findIndex(c => c === 'NOME' || c === 'NOME COMPLETO' || c === 'POLICIAL' || c === 'USUARIO' || c === 'NOME DO USUARIO' || c.startsWith('NOME'));
          const mIdx = rowCells.findIndex(c => c === 'MASP' || c.includes('MASP') || c === 'MATRICULA');
          if (nIdx !== -1 && mIdx !== -1) {
            headerRowIdx = r;
            colIdxNome = nIdx;
            colIdxMasp = mIdx;
            colIdxCargo = rowCells.findIndex(c => c === 'CARGO' || c.includes('CARGO') || c === 'CARREIRA' || c === 'FUNCAO');
            colIdxUnidade = rowCells.findIndex(c => c === 'UNIDADE' || c.includes('UNIDADE') || c === 'LOTACAO' || c === 'DELEGACIA' || c === 'SETOR');
            break;
          }
        }

        if (headerRowIdx === -1 || colIdxNome === -1 || colIdxMasp === -1) {
          setExcelModalError('Cabeçalho inválido. Certifique-se de que a tabela contenha as colunas NOME, MASP, CARGO e UNIDADE.');
          setExcelRows([]);
          return;
        }

        const allExistingUsers = storage.getAllUsersForLookup();
        const existingMaspMap = new Map<string, User>();
        for (const u of allExistingUsers) {
          const d = cleanMasp(u.masp);
          if (d) existingMaspMap.set(d, u);
          const rawD = (u.masp || '').replace(/\D/g, '');
          if (rawD) existingMaspMap.set(rawD, u);
        }

        const seenMaspsInSheet = new Map<string, string>();
        const parsedRows: ParsedExcelUserRow[] = [];

        for (let r = headerRowIdx + 1; r < rawMatrix.length; r++) {
          const row = rawMatrix[r] || [];
          const rawName = String(row[colIdxNome] ?? '').trim();
          const rawMaspCell = String(row[colIdxMasp] ?? '').trim();
          const cleanedMaspVal = cleanMasp(rawMaspCell);

          // Ignora linhas totalmente em branco
          if (!rawName && !cleanedMaspVal) continue;
          if (!rawName || !cleanedMaspVal) continue;

          const rawCargo = colIdxCargo !== -1 ? String(row[colIdxCargo] ?? '').trim() : '';
          const rawUnit = colIdxUnidade !== -1 ? String(row[colIdxUnidade] ?? '').trim() : '';
          const normalizedCargo = normalizeExcelCargo(rawCargo);
          const matchedUnit = resolveExcelUnit(rawUnit);

          const existingUser = existingMaspMap.get(cleanedMaspVal);
          const duplicateInSheetName = seenMaspsInSheet.get(cleanedMaspVal);
          const isAlready = Boolean(existingUser || duplicateInSheetName);

          if (!isAlready) {
            seenMaspsInSheet.set(cleanedMaspVal, rawName);
          }

          parsedRows.push({
            rowIndex: r + 1,
            name: rawName,
            masp: cleanedMaspVal,
            cargo: normalizedCargo,
            rawUnitName: rawUnit,
            matchedUnitId: matchedUnit?.id || '',
            matchedUnitName: matchedUnit?.name || '',
            alreadyRegistered: isAlready,
            existingSystemName: existingUser?.name || duplicateInSheetName
          });
        }

        if (parsedRows.length === 0) {
          setExcelModalError('Nenhum registro com NOME e MASP válidos foi encontrado na tabela.');
          setExcelRows([]);
          return;
        }

        setExcelRows(parsedRows);
      } catch (err: any) {
        setExcelModalError(err.message || 'Erro ao processar o arquivo Excel.');
        setExcelRows([]);
      } finally {
        if (excelFileInputRef.current) {
          excelFileInputRef.current.value = '';
        }
      }
    };

    reader.readAsArrayBuffer(file);
  };

  const handleChangeRowUnit = (rowIndex: number, rawUnitName: string, newUnitId: string) => {
    const selectedUnit = allowedUnitsForExcel.find(u => u.id === newUnitId);
    const normRaw = normalizeStr(rawUnitName);
    setExcelRows(prev =>
      prev.map(row => {
        if (row.rowIndex === rowIndex || (normRaw && normalizeStr(row.rawUnitName) === normRaw && !row.matchedUnitId)) {
          return {
            ...row,
            matchedUnitId: selectedUnit?.id || '',
            matchedUnitName: selectedUnit?.name || ''
          };
        }
        return row;
      })
    );
  };

  const handleConfirmExcelImport = async () => {
    if (excelRows.length === 0) return;
    setExcelModalError('');

    const missingUnitRows = excelRows.filter(r => !r.alreadyRegistered && !r.matchedUnitId);
    if (missingUnitRows.length > 0) {
      setExcelModalError(
        `Existem ${missingUnitRows.length} novo(s) usuário(s) cuja unidade da planilha não foi localizada automaticamente. Selecione a unidade correspondente na tabela abaixo antes de gravar.`
      );
      return;
    }

    setIsImportingExcel(true);
    try {
      const payload = excelRows.map(r => ({
        name: r.name,
        masp: r.masp,
        cargo: r.cargo,
        unitName: r.matchedUnitName || r.rawUnitName,
        unitId: r.matchedUnitId || undefined
      }));

      const result = await storage.importUsersFromExcel(payload);
      setExcelImportResult({
        importedCount: result.importedCount,
        alreadyRegisteredCount: result.alreadyRegisteredCount,
        alreadyRegisteredUsers: result.alreadyRegisteredUsers || []
      });

      if (result.importedCount > 0) {
        setSuccessMsg(`${result.importedCount} usuário(s) cadastrado(s) via Excel com sucesso.`);
      }
      onRefresh();
    } catch (err: any) {
      setExcelModalError(err.message || 'Erro ao gravar usuários da planilha.');
    } finally {
      setIsImportingExcel(false);
    }
  };

  // Unidades visíveis ordenadas pela ordem definida em Departamentos e Unidades
  const visibleDepts = useMemo(
    () => (isGeral ? departments : departments.filter(d => d.id === currentUser.departmentId)),
    [departments, isGeral, currentUser.departmentId]
  );

  const visibleUnits = useMemo(() => {
    if (isPlantaoEscalaOnlyManager) {
      return units.filter(u => u.id === currentUser.unitId);
    }
    const allowedDeptIds = new Set(visibleDepts.map(d => d.id));
    const list = units.filter(u => isGeral || allowedDeptIds.has(u.departmentId) || u.id === currentUser.unitId);
    return [...list].sort((a, b) => compareUnitsByDisplayOrder(a, b, departments));
  }, [units, visibleDepts, isGeral, isPlantaoEscalaOnlyManager, currentUser.unitId, departments]);

  const visibleUnitIdsSet = useMemo(() => new Set(visibleUnits.map(u => u.id)), [visibleUnits]);

  const visibleDeptIdsSet = useMemo(() => new Set(visibleDepts.map(d => d.id)), [visibleDepts]);

  const sedeCoordByDeptId = useMemo(() => {
    const map = new Map<string, Unit>();
    for (const u of visibleUnits) {
      if (u.tipoUnidade === 'SEDE_COORDENADORIA' && !map.has(u.departmentId)) {
        map.set(u.departmentId, u);
      }
    }
    return map;
  }, [visibleUnits]);

  const usersCountByUnit = useMemo(() => {
    const map = new Map<string, { total: number; activeAccess: number }>();
    for (const u of users) {
      let key = '__SEM_UNIDADE__';
      if (u.unitId && visibleUnitIdsSet.has(u.unitId)) {
        key = u.unitId;
      } else if (u.departmentId && visibleDeptIdsSet.has(u.departmentId) && (!u.unitId || u.nivelVinculo === 'DEPARTAMENTO' || u.nivelVinculo === 'SEDE_COORDENADORIA')) {
        const sedeCoord = sedeCoordByDeptId.get(u.departmentId);
        key = sedeCoord ? sedeCoord.id : `__DEPT__:${u.departmentId}`;
      }
      const curr = map.get(key) || { total: 0, activeAccess: 0 };
      curr.total += 1;
      if (u.hasSystemAccess) curr.activeAccess += 1;
      map.set(key, curr);
    }
    return map;
  }, [users, visibleUnitIdsSet, visibleDeptIdsSet, sedeCoordByDeptId]);

  const deptDirectCards = useMemo(() => {
    const uTerm = unitSearchTerm.trim().toLowerCase();
    return visibleDepts
      .filter(d => {
        const stats = usersCountByUnit.get(`__DEPT__:${d.id}`);
        if (!stats || stats.total === 0) return false;
        if (unitDeptFilter && d.id !== unitDeptFilter) return false;
        if (!uTerm) return true;
        return (
          (d.name || '').toLowerCase().includes(uTerm) ||
          (d.code || '').toLowerCase().includes(uTerm)
        );
      })
      .map(d => ({
        key: `__DEPT__:${d.id}`,
        dept: d,
        stats: usersCountByUnit.get(`__DEPT__:${d.id}`) || { total: 0, activeAccess: 0 }
      }));
  }, [visibleDepts, usersCountByUnit, unitDeptFilter, unitSearchTerm]);

  const filteredUnitsList = useMemo(() => {
    const uTerm = unitSearchTerm.trim().toLowerCase();
    return visibleUnits.filter(u => {
      if (unitDeptFilter && u.departmentId !== unitDeptFilter) return false;
      if (!uTerm) return true;
      const dept = departments.find(d => d.id === u.departmentId);
      const parent = u.parentUnitId ? units.find(p => p.id === u.parentUnitId) : undefined;
      return (
        (u.name || '').toLowerCase().includes(uTerm) ||
        (u.sigla || '').toLowerCase().includes(uTerm) ||
        (parent?.name || '').toLowerCase().includes(uTerm) ||
        (parent?.sigla || '').toLowerCase().includes(uTerm) ||
        (dept?.name || '').toLowerCase().includes(uTerm) ||
        (dept?.code || '').toLowerCase().includes(uTerm)
      );
    });
  }, [visibleUnits, unitSearchTerm, unitDeptFilter, departments, units]);

  const unassignedCount = usersCountByUnit.get('__SEM_UNIDADE__')?.total || 0;

  const selectedDeptDirectObj = useMemo(() => {
    if (!selectedUnitId || !selectedUnitId.startsWith('__DEPT__:')) return null;
    const dId = selectedUnitId.replace('__DEPT__:', '');
    return departments.find(d => d.id === dId) || null;
  }, [selectedUnitId, departments]);

  const selectedUnitObj = useMemo(
    () => (selectedUnitId && selectedUnitId !== '__SEM_UNIDADE__' && !selectedUnitId.startsWith('__DEPT__:') ? visibleUnits.find(u => u.id === selectedUnitId) || null : null),
    [selectedUnitId, visibleUnits]
  );

  const selectedUnitHasPlantao = useMemo(
    () => canOrgNodeHavePlantao(selectedUnitObj),
    [selectedUnitObj]
  );

  useEffect(() => {
    if (isPlantaoEscalaOnlyManager && !selectedUnitId && currentUser.unitId) {
      setSelectedUnitId(currentUser.unitId);
    }
  }, [isPlantaoEscalaOnlyManager, selectedUnitId, currentUser.unitId]);

  useEffect(() => {
    if (showGerenciaPlantoes && selectedUnitObj && !selectedUnitHasPlantao) {
      setShowGerenciaPlantoes(false);
    }
  }, [showGerenciaPlantoes, selectedUnitObj, selectedUnitHasPlantao]);

  const selectedUnitDeptObj = useMemo(
    () => (selectedDeptDirectObj || (selectedUnitObj ? departments.find(d => d.id === selectedUnitObj.departmentId) || null : null)),
    [selectedDeptDirectObj, selectedUnitObj, departments]
  );

  const unitEquipes = useMemo(() => {
    if (!selectedUnitId || selectedUnitId === '__SEM_UNIDADE__' || selectedUnitId === '__PROFESSORES_MATERIA__' || selectedUnitId.startsWith('__DEPT__:')) return [];
    const baseUnitEquipes = allEquipesUnidade
      .filter(eq => eq.unitId === selectedUnitId)
      .sort((a, b) => {
        const ordA = Number(a.ordemExibicao ?? 0);
        const ordB = Number(b.ordemExibicao ?? 0);
        if (ordA !== ordB) return ordA - ordB;
        return a.nome.localeCompare(b.nome, 'pt-BR');
      });

    if (!isPlantaoEscalaOnlyManager) return baseUnitEquipes;

    const plantaoSetorIds = new Set<string>();
    for (const eq of baseUnitEquipes) {
      if (Boolean(eq.concorreEscala) && eq.setorPaiId) {
        plantaoSetorIds.add(eq.setorPaiId);
      }
    }
    return baseUnitEquipes.filter(
      eq => Boolean(eq.concorreEscala) || (eq.tipo === 'SETOR' && plantaoSetorIds.has(eq.id))
    );
  }, [allEquipesUnidade, selectedUnitId, isPlantaoEscalaOnlyManager]);

  const plantaoScopedUserIdsSet = useMemo(() => {
    if (!isPlantaoEscalaOnlyManager) return null;
    const ids = new Set<string>();
    for (const eq of unitEquipes) {
      if (eq.chefeEquipeId) ids.add(eq.chefeEquipeId);
      if (eq.segundoChefeEquipeId) ids.add(eq.segundoChefeEquipeId);
      if (eq.substitutoUserId) ids.add(eq.substitutoUserId);
      for (const m of eq.membros || []) {
        if (m.userId) ids.add(m.userId);
      }
    }
    return ids;
  }, [isPlantaoEscalaOnlyManager, unitEquipes]);

  const allUsersInSelectedUnitRaw = useMemo(() => {
    if (!selectedUnitId) return [];
    if (selectedUnitId === '__SEM_UNIDADE__') {
      return users.filter(u => {
        if (u.unitId && visibleUnitIdsSet.has(u.unitId)) return false;
        if (u.departmentId && visibleDeptIdsSet.has(u.departmentId) && (!u.unitId || u.nivelVinculo === 'DEPARTAMENTO' || u.nivelVinculo === 'SEDE_COORDENADORIA')) return false;
        return true;
      });
    }
    if (selectedUnitId.startsWith('__DEPT__:')) {
      const dId = selectedUnitId.replace('__DEPT__:', '');
      return users.filter(u => u.departmentId === dId && (!u.unitId || !visibleUnitIdsSet.has(u.unitId)));
    }
    const selObj = visibleUnits.find(v => v.id === selectedUnitId);
    const isCanonicalSedeCoord =
      selObj?.tipoUnidade === 'SEDE_COORDENADORIA' &&
      sedeCoordByDeptId.get(selObj.departmentId)?.id === selectedUnitId;
    return users.filter(u => {
      if (u.unitId === selectedUnitId) return true;
      if (
        isCanonicalSedeCoord &&
        selObj &&
        u.departmentId === selObj.departmentId &&
        (!u.unitId || !visibleUnitIdsSet.has(u.unitId)) &&
        (!u.unitId || u.nivelVinculo === 'DEPARTAMENTO' || u.nivelVinculo === 'SEDE_COORDENADORIA')
      ) {
        return true;
      }
      return false;
    });
  }, [selectedUnitId, users, visibleUnitIdsSet, visibleDeptIdsSet, visibleUnits, sedeCoordByDeptId]);

  const usersInSelectedUnit = useMemo(() => {
    if (!isPlantaoEscalaOnlyManager || !plantaoScopedUserIdsSet) return allUsersInSelectedUnitRaw;
    return allUsersInSelectedUnitRaw.filter(
      u => u.role !== 'Geral' && !(u.roles || []).includes('Geral') && plantaoScopedUserIdsSet.has(u.id)
    );
  }, [allUsersInSelectedUnitRaw, isPlantaoEscalaOnlyManager, plantaoScopedUserIdsSet]);

  const availableCargoFilterOptions = useMemo(() => {
    const set = new Set<string>(cargosList);
    for (const u of usersInSelectedUnit) {
      if (u.cargo && u.cargo.trim()) {
        set.add(u.cargo.trim().toUpperCase());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [usersInSelectedUnit]);

  const userMatchesUnitFilters = (u: User) => {
    const term = searchTerm.toLowerCase().trim();
    if (term) {
      const maspFmt = formatMasp(u.masp).toLowerCase();
      const termDigits = term.replace(/\D/g, '');
      const matchesText =
        u.name.toLowerCase().includes(term) ||
        u.masp.toLowerCase().includes(term) ||
        maspFmt.includes(term) ||
        (termDigits.length >= 2 && cleanMasp(u.masp).includes(termDigits)) ||
        (u.cargo || '').toLowerCase().includes(term) ||
        (u.numeroOperador || '').toLowerCase().includes(term);
      if (!matchesText) return false;
    }

    if (cargoFilter) {
      if ((u.cargo || '').trim().toUpperCase() !== cargoFilter.trim().toUpperCase()) {
        return false;
      }
    }

    if (roleFilter) {
      const uRoles = u.roles && u.roles.length > 0 ? u.roles : [u.role];
      if (!uRoles.includes(roleFilter as UserRole)) return false;
    }

    if (accessFilter === 'sim' && !u.hasSystemAccess) return false;
    if (accessFilter === 'nao' && u.hasSystemAccess) return false;

    return true;
  };

  const filteredUnitUsers = useMemo(() => {
    return usersInSelectedUnit
      .filter(userMatchesUnitFilters)
      .sort((a, b) =>
        compareTeamUsersByHierarchyAndMasp(a, b, {
          unit: selectedUnitObj,
          department: selectedUnitDeptObj
        })
      );
  }, [usersInSelectedUnit, searchTerm, cargoFilter, roleFilter, accessFilter, selectedUnitObj, selectedUnitDeptObj]);

  const allUsersByIdMap = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of allSystemUsersUnfiltered) map.set(u.id, u);
    for (const u of users) map.set(u.id, u);
    return map;
  }, [allSystemUsersUnfiltered, users]);

  const unitUsersAssignedToAnyEquipeIds = useMemo(() => {
    const set = new Set<string>();
    for (const eq of unitEquipes) {
      for (const m of eq.membros || []) {
        set.add(m.userId);
      }
    }
    return set;
  }, [unitEquipes]);

  const usersWithoutEquipeFiltered = useMemo(() => {
    return filteredUnitUsers.filter(u => !unitUsersAssignedToAnyEquipeIds.has(u.id));
  }, [filteredUnitUsers, unitUsersAssignedToAnyEquipeIds]);

  const handleOpenEquipeModal = (equipe?: EquipeUnidade, presetSetorPaiId?: string) => {
    setEquipeModalError('');
    setEquipeInternalSearch('');
    setEquipeExternalSearch('');
    setSetorChildEquipesDraft([]);
    if (equipe) {
      setEditingEquipe(equipe);
      setEquipeNomeInput(equipe.nome);
      setEquipeTipoInput(equipe.tipo === 'SETOR' ? 'SETOR' : 'EQUIPE');
      const inferredTipoNome: EquipeTipoNome =
        equipe.tipoNome === 'FONETICO'
          ? 'FONETICO'
          : equipe.tipoNome === 'COMPLETO_ABREVIACAO'
          ? 'COMPLETO_ABREVIACAO'
          : PHONETIC_ALPHABET.some((p) => p.toLowerCase() === equipe.nome.trim().toLowerCase())
          ? 'FONETICO'
          : 'COMPLETO_ABREVIACAO';
      setEquipeTipoNomeInput(inferredTipoNome);
      setEquipeSetorPaiId(equipe.tipo === 'SETOR' ? '' : (equipe.setorPaiId || ''));
      setEquipeAbreviacaoInput(equipe.abreviacao || '');
      setEquipeConcorreEscala(selectedUnitHasPlantao ? Boolean(equipe.concorreEscala) : false);
      setEquipeEscalaTipo(equipe.escalaTipo === 'ESCALA_INDIVIDUAL' ? 'ESCALA_INDIVIDUAL' : 'ESCALA_EQUIPES');
      setEquipeSubequipes(
        Array.isArray(equipe.subequipes)
          ? equipe.subequipes.map((s) => ({
              id: s.id,
              nome: s.nome,
              abreviacao: s.abreviacao,
              membroUserIds: Array.isArray(s.membroUserIds) ? [...s.membroUserIds] : []
            }))
          : []
      );
      setEquipeSubstitutoUserId(equipe.substitutoUserId || '');
      setEquipeMembroIds((equipe.membros || []).map(m => m.userId));
      setEquipeChefeId(equipe.chefeEquipeId || '');
      setEquipeSegundoChefeId(equipe.segundoChefeEquipeId || '');
    } else {
      setEditingEquipe(null);
      setEquipeNomeInput('');
      setEquipeTipoInput('EQUIPE');
      setEquipeTipoNomeInput(presetSetorPaiId ? 'FONETICO' : 'COMPLETO_ABREVIACAO');
      setEquipeSetorPaiId(presetSetorPaiId || '');
      if (presetSetorPaiId) {
        const existingInSetor = unitEquipes.filter(
          (item) => item.tipo !== 'SETOR' && item.setorPaiId === presetSetorPaiId
        );
        const usedNames = new Set(existingInSetor.map((item) => item.nome.trim().toLowerCase()));
        let nextPhonetic = getPhoneticTeamName(existingInSetor.length);
        for (let i = 0; i < PHONETIC_ALPHABET.length; i++) {
          if (!usedNames.has(PHONETIC_ALPHABET[i].toLowerCase())) {
            nextPhonetic = PHONETIC_ALPHABET[i];
            break;
          }
        }
        setEquipeNomeInput(nextPhonetic);
        setEquipeAbreviacaoInput(nextPhonetic.toUpperCase().slice(0, 16));
      } else {
        setEquipeAbreviacaoInput('');
      }
      setEquipeConcorreEscala(selectedUnitHasPlantao && isPlantaoEscalaOnlyManager ? true : false);
      setEquipeEscalaTipo('ESCALA_EQUIPES');
      setEquipeSubequipes([]);
      setEquipeSubstitutoUserId('');
      setEquipeMembroIds([]);
      setEquipeChefeId('');
      setEquipeSegundoChefeId('');
    }
    setShowEquipeModal(true);
  };

  const handleAddSetorChildEquipeDraft = () => {
    const existingChildren = editingEquipe
      ? unitEquipes.filter((item) => item.tipo !== 'SETOR' && item.setorPaiId === editingEquipe.id)
      : [];
    const usedNames = new Set([
      ...existingChildren.map((c) => c.nome.trim().toLowerCase()),
      ...setorChildEquipesDraft.map((d) => d.nome.trim().toLowerCase())
    ]);
    let nextPhonetic = getPhoneticTeamName(existingChildren.length + setorChildEquipesDraft.length);
    for (let i = 0; i < PHONETIC_ALPHABET.length; i++) {
      if (!usedNames.has(PHONETIC_ALPHABET[i].toLowerCase())) {
        nextPhonetic = PHONETIC_ALPHABET[i];
        break;
      }
    }
    setSetorChildEquipesDraft((prev) => [
      ...prev,
      {
        tempId: `draft-eq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tipoNome: 'FONETICO',
        nome: nextPhonetic,
        abreviacao: nextPhonetic.toUpperCase().slice(0, 16),
        concorreEscala: false,
        escalaTipo: 'ESCALA_EQUIPES'
      }
    ]);
  };

  const handleToggleEquipeMembro = (uid: string) => {
    setEquipeMembroIds(prev => {
      const next = prev.includes(uid) ? prev.filter(id => id !== uid) : [...prev, uid];
      if (!next.includes(uid)) {
        setEquipeSubequipes(subs =>
          subs.map(s => ({
            ...s,
            membroUserIds: s.membroUserIds.filter(mId => mId !== uid)
          }))
        );
      }
      return next;
    });
  };

  const getMergedEquipeModalMembers = () =>
    Array.from(
      new Set([
        ...equipeMembroIds,
        ...(equipeChefeId ? [equipeChefeId] : []),
        ...(equipeSegundoChefeId ? [equipeSegundoChefeId] : [])
      ])
    );

  const handleAutoGenerateSubequipes = (groupSize: number) => {
    const merged = getMergedEquipeModalMembers();
    const sorted = [...merged].sort((a, b) => {
      const ua = allUsersByIdMap.get(a);
      const ub = allUsersByIdMap.get(b);
      if (!ua || !ub) return (ua?.name || '').localeCompare(ub?.name || '', 'pt-BR');
      return compareTeamUsersByHierarchyAndMasp(ua, ub, {
        equipe: {
          chefeEquipeId: equipeChefeId || null,
          segundoChefeEquipeId: equipeSegundoChefeId || null
        },
        unit: selectedUnitObj,
        department: selectedUnitDeptObj
      });
    });
    const basePrefix = (equipeAbreviacaoInput.trim() || suggestEquipeAbreviacao(equipeNomeInput) || 'S').slice(0, 4);
    const nextSubs: EquipeSubequipe[] = [];
    for (let i = 0; i < sorted.length; i += groupSize) {
      const idx = nextSubs.length + 1;
      nextSubs.push({
        id: `sub-${Date.now()}-${idx}`,
        nome: `Subequipe ${idx}`,
        abreviacao: `${basePrefix}${idx}`,
        membroUserIds: sorted.slice(i, i + groupSize)
      });
    }
    setEquipeSubequipes(nextSubs);
  };

  const handleAddSubequipe = () => {
    const idx = equipeSubequipes.length + 1;
    const basePrefix = (equipeAbreviacaoInput.trim() || suggestEquipeAbreviacao(equipeNomeInput) || 'S').slice(0, 4);
    setEquipeSubequipes(prev => [
      ...prev,
      {
        id: `sub-${Date.now()}-${idx}`,
        nome: `Subequipe ${idx}`,
        abreviacao: `${basePrefix}${idx}`,
        membroUserIds: []
      }
    ]);
  };

  const handleToggleSubequipeMember = (subId: string, uid: string) => {
    setEquipeSubequipes(prev =>
      prev.map(sub => {
        if (sub.id === subId) {
          const exists = sub.membroUserIds.includes(uid);
          return {
            ...sub,
            membroUserIds: exists
              ? sub.membroUserIds.filter(m => m !== uid)
              : [...sub.membroUserIds, uid]
          };
        }
        // Remove from other subequipes to guarantee each member belongs to at most 1 subequipe
        return {
          ...sub,
          membroUserIds: sub.membroUserIds.filter(m => m !== uid)
        };
      })
    );
  };

  const handleSaveEquipeModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setEquipeModalError('');
    if (!selectedUnitId || selectedUnitId === '__SEM_UNIDADE__' || selectedUnitId === '__PROFESSORES_MATERIA__') return;
    const cleanNome = equipeNomeInput.trim();
    if (!cleanNome) {
      setEquipeModalError('Informe o nome da equipe.');
      return;
    }
    if (equipeChefeId && equipeSegundoChefeId && equipeChefeId === equipeSegundoChefeId) {
      setEquipeModalError('O Chefe de Equipe e o 2º Chefe de Equipe devem ser policiais diferentes.');
      return;
    }

    const effectiveConcorreEscala = selectedUnitHasPlantao ? equipeConcorreEscala : false;

    const cleanAbreviacao = (
      equipeTipoInput === 'EQUIPE' && equipeTipoNomeInput === 'FONETICO'
        ? (equipeAbreviacaoInput.trim() || cleanNome).toUpperCase().slice(0, 16)
        : (equipeAbreviacaoInput.trim() || (effectiveConcorreEscala ? suggestEquipeAbreviacao(cleanNome) : '')).toUpperCase().slice(0, 20)
    );
    if (equipeTipoInput === 'EQUIPE' && equipeTipoNomeInput === 'COMPLETO_ABREVIACAO' && !equipeAbreviacaoInput.trim()) {
      setEquipeModalError('Informe a abreviação da equipe quando escolher "Nome completo com abreviação".');
      return;
    }
    if (effectiveConcorreEscala && equipeEscalaTipo === 'ESCALA_EQUIPES' && !cleanAbreviacao) {
      setEquipeModalError('Informe a abreviação da equipe (1 ou mais letras) para exibição na escala de plantão.');
      return;
    }

    // Validar equipes aninhadas criadas dentro do Setor
    if (equipeTipoInput === 'SETOR' && setorChildEquipesDraft.length > 0) {
      const seenDraftNames = new Set<string>();
      for (const draft of setorChildEquipesDraft) {
        const dName = draft.nome.trim();
        if (!dName) {
          setEquipeModalError('Preencha o nome de todas as equipes adicionadas dentro deste setor.');
          return;
        }
        const key = dName.toLowerCase();
        if (seenDraftNames.has(key)) {
          setEquipeModalError(`Existem duas equipes com o mesmo nome ("${dName}") sendo criadas neste setor.`);
          return;
        }
        seenDraftNames.add(key);
        if (draft.tipoNome === 'COMPLETO_ABREVIACAO' && !draft.abreviacao.trim()) {
          setEquipeModalError(`Informe a abreviação da equipe "${dName}" (obrigatória para Nome completo com abreviação).`);
          return;
        }
      }
    }

    const mergedMembros = getMergedEquipeModalMembers();
    const validMemberSet = new Set(mergedMembros);
    const cleanedSubequipes =
      effectiveConcorreEscala && equipeEscalaTipo === 'ESCALA_INDIVIDUAL'
        ? equipeSubequipes
            .map((sub) => ({
              id: sub.id,
              nome: sub.nome.trim(),
              abreviacao: sub.abreviacao.trim().toUpperCase().slice(0, 16),
              membroUserIds: sub.membroUserIds.filter((uid) => validMemberSet.has(uid))
            }))
            .filter((sub) => Boolean(sub.nome) || sub.membroUserIds.length > 0)
        : [];

    const isPatrimonialSelectedUnit = selectedUnitObj?.tipoPlantao === 'PATRIMONIAL';

    if (effectiveConcorreEscala && equipeEscalaTipo === 'ESCALA_INDIVIDUAL') {
      if (mergedMembros.length === 0) {
        setEquipeModalError('Selecione ao menos 1 integrante na equipe para gerar a escala interna.');
        return;
      }
      if (!isPatrimonialSelectedUnit && mergedMembros.length > 6) {
        if (cleanedSubequipes.length < 2) {
          setEquipeModalError('Equipes com mais de 6 integrantes em escala própria devem definir pelo menos 2 subequipes (duplas, trios, quartetos ou grupos).');
          return;
        }
        for (const sub of cleanedSubequipes) {
          if (!sub.nome || !sub.abreviacao) {
            setEquipeModalError('Todas as subequipes devem ter Nome e Abreviação preenchidos.');
            return;
          }
          if (sub.membroUserIds.length === 0) {
            setEquipeModalError(`A subequipe "${sub.nome}" deve possuir ao menos 1 integrante.`);
            return;
          }
        }
      } else if (cleanedSubequipes.length > 0) {
        for (const sub of cleanedSubequipes) {
          if (!sub.nome || !sub.abreviacao || sub.membroUserIds.length === 0) {
            setEquipeModalError('Cada subequipe criada precisa de Nome, Abreviação e ao menos 1 integrante.');
            return;
          }
        }
      }
    }

    const effectiveSubstitutoId =
      !isPatrimonialSelectedUnit &&
      effectiveConcorreEscala &&
      equipeEscalaTipo === 'ESCALA_INDIVIDUAL' &&
      mergedMembros.length === 6 &&
      cleanedSubequipes.length === 0 &&
      equipeSubstitutoUserId &&
      validMemberSet.has(equipeSubstitutoUserId)
        ? equipeSubstitutoUserId
        : null;

    setSavingEquipe(true);
    const effectiveSetorPaiId = equipeTipoInput === 'EQUIPE' ? (equipeSetorPaiId || null) : null;
    const effectiveTipoNome: EquipeTipoNome | null = equipeTipoInput === 'EQUIPE' ? equipeTipoNomeInput : null;
    const cadastroLabel = equipeTipoInput === 'SETOR' ? 'Setor' : 'Equipe';
    try {
      const res = editingEquipe
        ? await storage.updateEquipeUnidade(editingEquipe.id, {
            nome: cleanNome,
            tipo: equipeTipoInput,
            tipoNome: effectiveTipoNome,
            setorPaiId: effectiveSetorPaiId,
            abreviacao: cleanAbreviacao,
            concorreEscala: effectiveConcorreEscala,
            escalaTipo: equipeEscalaTipo,
            subequipes: cleanedSubequipes,
            substitutoUserId: effectiveSubstitutoId,
            membroUserIds: mergedMembros,
            chefeEquipeId: equipeChefeId || null,
            segundoChefeEquipeId: equipeSegundoChefeId || null
          })
        : await storage.saveEquipeUnidade({
            nome: cleanNome,
            tipo: equipeTipoInput,
            tipoNome: effectiveTipoNome,
            setorPaiId: effectiveSetorPaiId,
            abreviacao: cleanAbreviacao,
            concorreEscala: effectiveConcorreEscala,
            escalaTipo: equipeEscalaTipo,
            subequipes: cleanedSubequipes,
            substitutoUserId: effectiveSubstitutoId,
            unitId: selectedUnitId,
            departmentId: selectedUnitObj?.departmentId || currentUser.departmentId,
            membroUserIds: mergedMembros,
            chefeEquipeId: equipeChefeId || null,
            segundoChefeEquipeId: equipeSegundoChefeId || null
          });
      if (!res.success) {
        setEquipeModalError(res.error || `Erro ao salvar ${cadastroLabel.toLowerCase()}.`);
        return;
      }

      // Criar equipes vinculadas diretamente dentro do Setor recém-salvo
      let createdChildCount = 0;
      const childErrors: string[] = [];
      const savedSetorId = editingEquipe?.id || res.data?.id || '';
      if (equipeTipoInput === 'SETOR' && savedSetorId && setorChildEquipesDraft.length > 0) {
        for (const draft of setorChildEquipesDraft) {
          const childName = draft.nome.trim();
          const childAbrev =
            draft.tipoNome === 'COMPLETO_ABREVIACAO'
              ? draft.abreviacao.trim().toUpperCase().slice(0, 20)
              : (draft.abreviacao.trim() || childName).toUpperCase().slice(0, 16);
          const childRes = await storage.saveEquipeUnidade({
            nome: childName,
            tipo: 'EQUIPE',
            tipoNome: draft.tipoNome,
            setorPaiId: savedSetorId,
            abreviacao: childAbrev,
            concorreEscala: selectedUnitHasPlantao ? draft.concorreEscala : false,
            escalaTipo: draft.escalaTipo,
            subequipes: [],
            substitutoUserId: null,
            unitId: selectedUnitId,
            departmentId: selectedUnitObj?.departmentId || currentUser.departmentId,
            membroUserIds: [],
            chefeEquipeId: null,
            segundoChefeEquipeId: null
          });
          if (childRes.success) {
            createdChildCount++;
          } else {
            childErrors.push(`${childName}: ${childRes.error || 'erro ao criar'}`);
          }
        }
      }

      if (childErrors.length > 0) {
        setEquipeModalError(
          `O setor foi salvo, mas houve erro ao criar equipe(s) vinculada(s): ${childErrors.join('; ')}`
        );
        onRefresh();
        return;
      }

      setShowEquipeModal(false);
      setSetorChildEquipesDraft([]);
      const extraMsg =
        createdChildCount > 0 ? ` (${createdChildCount} equipe(s) criada(s) dentro do setor)` : '';
      setSuccessMsg(
        editingEquipe
          ? `${cadastroLabel} "${cleanNome}" atualizado(a) com sucesso${extraMsg}.`
          : `${cadastroLabel} "${cleanNome}" criado(a) com sucesso${extraMsg}.`
      );
      onRefresh();
    } catch (err: any) {
      setEquipeModalError(err.message || `Erro ao salvar ${cadastroLabel.toLowerCase()}.`);
    } finally {
      setSavingEquipe(false);
    }
  };

  const handleMoveEquipeOrder = async (equipeId: string, targetIndex: number) => {
    if (!selectedUnitId || reorderingEquipes || unitEquipes.length < 2) return;
    const currentIndex = unitEquipes.findIndex(e => e.id === equipeId);
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= unitEquipes.length || currentIndex === targetIndex) {
      return;
    }
    const reordered = [...unitEquipes];
    const [moved] = reordered.splice(currentIndex, 1);
    reordered.splice(targetIndex, 0, moved);
    const orderedIds = reordered.map(e => e.id);

    setReorderingEquipes(true);
    setErrorMsg('');
    try {
      const res = await storage.reorderEquipesUnidade(selectedUnitId, orderedIds);
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao salvar a ordem de exibição das equipes.');
        return;
      }
      setSuccessMsg('Ordem de exibição das equipes atualizada.');
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao reordenar equipes.');
    } finally {
      setReorderingEquipes(false);
    }
  };

  const hasActiveUnitFilters = Boolean(searchTerm.trim() || cargoFilter || roleFilter || accessFilter !== 'todos' || equipeFilter);

  return (
    <div className="space-y-6">
      
      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center space-x-3">
          <div className="p-3 bg-amber-500/10 border border-amber-500/30 text-amber-400 rounded-xl">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-100">
              {selectedUnitId === '__PROFESSORES_MATERIA__'
                ? `Professores — ${activeSubjectGroupCode}`
                : selectedDeptDirectObj
                ? `Policiais Cadastrados — ${selectedDeptDirectObj.name} (Departamento)`
                : selectedUnitId
                ? `Policiais Cadastrados — ${selectedUnitObj ? getUnitDisplayName(selectedUnitObj) : 'Sem Unidade Vinculada'}`
                : 'Gestão de Usuários por Lotação'}
            </h1>
            <p className="text-xs text-slate-400">
              {selectedUnitId === '__PROFESSORES_MATERIA__'
                ? `Todos os usuários do sistema vinculados como professores da matéria ${activeSubjectGroupCode} e suas numéricas (01, 02, 03, 04).`
                : selectedUnitId
                ? 'Filtre os policiais cadastrados nesta unidade por cargo, perfil de acesso e situação de acesso.'
                : 'Escolha uma unidade abaixo ou acesse o grupo de professores da sua matéria.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {showGerenciaPlantoes && (
            <button
              type="button"
              onClick={() => setShowGerenciaPlantoes(false)}
              className="font-bold text-xs px-4 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5 border bg-cyan-500 text-slate-950 border-cyan-400"
              title="Voltar para a gestão de usuários"
            >
              <Calendar className="w-4 h-4" />
              <span>Voltar para Usuários</span>
            </button>
          )}

          {/* Attach Excel Users Button & New User Button */}
          {canCreateOrImportUsers && !showGerenciaPlantoes && (
            <>
              <button
                type="button"
                onClick={handleOpenExcelImportModal}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5"
                title="Anexar tabela do Excel (usuários) com NOME, MASP, CARGO e UNIDADE"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Anexar Excel (Usuários)</span>
              </button>
              <button
                onClick={() => handleOpenUserModal()}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-4 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Novo Policial</span>
              </button>
            </>
          )}
        </div>
      </div>

      <TopLayerAlert type="success" message={successMsg} onClose={() => setSuccessMsg('')} />
      <TopLayerAlert type="error" message={errorMsg} onClose={() => setErrorMsg('')} />

      {/* VISÃO: GERÊNCIA DE PLANTÕES */}
      {showGerenciaPlantoes ? (
        <GerenciaPlantoesPanel
          currentUser={currentUser}
          units={visibleUnits}
          departments={departments}
          allEquipesUnidade={allEquipesUnidade}
          allUsersById={allUsersByIdMap}
          initialUnitId={
            selectedUnitId &&
            selectedUnitId !== '__SEM_UNIDADE__' &&
            selectedUnitId !== '__PROFESSORES_MATERIA__' &&
            !selectedUnitId.startsWith('__DEPT__:')
              ? selectedUnitId
              : null
          }
          canManage={canManageUnitTeams}
          onBack={() => setShowGerenciaPlantoes(false)}
        />
      ) : !selectedUnitId ? (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 absolute left-3 top-3 text-slate-500" />
                <input
                  type="text"
                  value={unitSearchTerm}
                  onChange={(e) => setUnitSearchTerm(e.target.value)}
                  placeholder="Filtrar unidade por nome ou departamento..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              {visibleDepts.length > 1 && (
                <select
                  value={unitDeptFilter}
                  onChange={(e) => setUnitDeptFilter(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                >
                  <option value="">Todos os Departamentos</option>
                  {visibleDepts.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.code ? `${d.code} — ${d.name}` : d.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <span className="text-xs text-slate-400 font-medium">
              <strong className="text-amber-400">{filteredUnitsList.length}</strong> unidade(s) disponíve{filteredUnitsList.length === 1 ? 'l' : 'is'}
            </span>
          </div>

          {filteredUnitsList.length === 0 && unassignedCount === 0 && !showSubjectTeachersGroup ? (
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-10 text-center space-y-2">
              <Building2 className="w-10 h-10 text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-300">
                Nenhuma unidade encontrada para o filtro informado.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {showSubjectTeachersGroup && (
                <button
                  type="button"
                  onClick={() => {
                    if (linkedUserSubject && !isGeral) {
                      setTeacherGroupSubjectFilter(linkedUserSubject);
                    }
                    setTeacherGroupSearch('');
                    setTeacherGroupLevelFilter('');
                    handleSelectUnit('__PROFESSORES_MATERIA__');
                  }}
                  className="group text-left bg-gradient-to-br from-amber-950/40 via-slate-900 to-slate-900 hover:from-amber-950/60 border border-amber-500/40 hover:border-amber-400 rounded-2xl p-5 shadow-sm transition flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5 w-full">
                    <div className="flex items-start justify-between gap-2">
                      <div className="p-2.5 bg-amber-500/20 text-amber-300 rounded-xl border border-amber-500/40 group-hover:bg-amber-500/30 transition">
                        <GraduationCap className="w-5 h-5" />
                      </div>
                      <span className="text-[10px] font-mono font-black uppercase bg-amber-500/15 text-amber-300 px-2 py-0.5 rounded border border-amber-500/30">
                        Grupo Docente • {activeSubjectGroupCode}
                      </span>
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-amber-200 group-hover:text-amber-100 transition">
                        Professores {activeSubjectGroupCode}
                      </h2>
                      <p className="text-[11px] text-slate-300 mt-0.5">
                        Todos os professores do sistema vinculados à matéria {activeSubjectGroupCode}, sigla, numérica (01, 02, 03), disponibilidade e status CFTP/Itinerante
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-amber-500/20 w-full">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-amber-500/30 text-amber-300 font-bold font-mono">
                        {allSubjectTeachers.length} {allSubjectTeachers.length === 1 ? 'Professor' : 'Professores'}
                      </span>
                      {canEditTeacherLevel && (
                        <span className="text-[10px] text-emerald-300 font-semibold">
                          Gestão Acadepol (01–03)
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-bold text-amber-300 group-hover:text-amber-200 flex items-center gap-1 transition">
                      <span>Abrir</span>
                      <ChevronRight className="w-4 h-4" />
                    </span>
                  </div>
                </button>
              )}

              {deptDirectCards.map(({ key, dept, stats }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectUnit(key)}
                  className="group text-left bg-slate-900 hover:bg-slate-800/90 border border-amber-500/30 hover:border-amber-400 rounded-2xl p-5 shadow-sm transition flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5 w-full">
                    <div className="flex items-start justify-between gap-2">
                      <div className="p-2.5 bg-amber-500/15 text-amber-400 rounded-xl border border-amber-500/30">
                        <Building className="w-5 h-5" />
                      </div>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        Departamento
                      </span>
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-100 group-hover:text-amber-300 transition">
                        {dept.name}
                      </h2>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Lotação direta no departamento ({dept.code || 'Sede'})
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-slate-800/80 w-full">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-amber-400 font-bold font-mono">
                        {stats.total} {stats.total === 1 ? 'Cadastrado' : 'Cadastrados'}
                      </span>
                      {stats.total > 0 && (
                        <span className="text-[11px] text-slate-400">
                          ({stats.activeAccess} ativo{stats.activeAccess === 1 ? '' : 's'})
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-bold text-slate-400 group-hover:text-amber-400 flex items-center gap-1 transition">
                      <span>Abrir</span>
                      <ChevronRight className="w-4 h-4" />
                    </span>
                  </div>
                </button>
              ))}

              {filteredUnitsList.map((u) => {
                const dept = departments.find(d => d.id === u.departmentId);
                const parentNode = u.parentUnitId ? units.find(p => p.id === u.parentUnitId) : undefined;
                const stats = usersCountByUnit.get(u.id) || { total: 0, activeAccess: 0 };
                const isOwnUnit = u.id === currentUser.unitId;
                const nodeTypeLabel = getUnitOrgTypeLabel(u.tipoUnidade);

                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => handleSelectUnit(u.id)}
                    className="group text-left bg-slate-900 hover:bg-slate-800/90 border border-slate-800 hover:border-amber-500/50 rounded-2xl p-5 shadow-sm transition flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5 w-full">
                      <div className="flex items-start justify-between gap-2">
                        <div className="p-2.5 bg-amber-500/10 text-amber-400 rounded-xl border border-amber-500/20 group-hover:bg-amber-500/20 transition">
                          <Building2 className="w-5 h-5" />
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                            {nodeTypeLabel}
                          </span>
                          {isOwnUnit && (
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              Sua Lotação
                            </span>
                          )}
                          {dept && (
                            <span className="text-[10px] font-mono font-bold bg-slate-950 text-amber-400 px-2 py-0.5 rounded border border-slate-800">
                              {dept.code || dept.name}
                            </span>
                          )}
                        </div>
                      </div>

                      <div>
                        <h2 className="text-base font-bold text-slate-100 group-hover:text-amber-300 transition">
                          {getUnitDisplayName(u)}
                        </h2>
                        {parentNode && (
                          <p className="text-[11px] text-cyan-400/90 mt-0.5 line-clamp-1">
                            {getUnitOrgTypeLabel(parentNode.tipoUnidade)}: {getUnitDisplayName(parentNode)}
                          </p>
                        )}
                        {dept && (
                          <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                            {dept.name}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-slate-800/80 w-full">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-amber-400 font-bold font-mono">
                          {stats.total} {stats.total === 1 ? 'Cadastrado' : 'Cadastrados'}
                        </span>
                        {stats.total > 0 && (
                          <span className="text-[11px] text-slate-400">
                            ({stats.activeAccess} ativo{stats.activeAccess === 1 ? '' : 's'})
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-bold text-slate-400 group-hover:text-amber-400 flex items-center gap-1 transition">
                        <span>Abrir</span>
                        <ChevronRight className="w-4 h-4" />
                      </span>
                    </div>
                  </button>
                );
              })}

              {unassignedCount > 0 && !unitSearchTerm.trim() && !unitDeptFilter && (
                <button
                  type="button"
                  onClick={() => handleSelectUnit('__SEM_UNIDADE__')}
                  className="group text-left bg-slate-900 hover:bg-slate-800/90 border border-slate-800 hover:border-amber-500/50 rounded-2xl p-5 shadow-sm transition flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5 w-full">
                    <div className="flex items-start justify-between gap-2">
                      <div className="p-2.5 bg-slate-800 text-slate-400 rounded-xl border border-slate-700">
                        <Building className="w-5 h-5" />
                      </div>
                      <span className="text-[10px] font-mono font-bold bg-slate-950 text-slate-400 px-2 py-0.5 rounded border border-slate-800">
                        SEM VÍNCULO
                      </span>
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-100 group-hover:text-amber-300 transition">
                        Sem Unidade Vinculada
                      </h2>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Cadastros sem unidade associada no escopo atual
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-slate-800/80 w-full">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-amber-400 font-bold font-mono text-xs">
                      {unassignedCount} {unassignedCount === 1 ? 'Cadastrado' : 'Cadastrados'}
                    </span>
                    <span className="text-xs font-bold text-slate-400 group-hover:text-amber-400 flex items-center gap-1 transition">
                      <span>Abrir</span>
                      <ChevronRight className="w-4 h-4" />
                    </span>
                  </div>
                </button>
              )}
            </div>
          )}
        </div>
      ) : selectedUnitId === '__PROFESSORES_MATERIA__' ? (
        /* GRUPO ESPECIAL: PROFESSORES DA MATÉRIA VINCULADA (TODOS OS USUÁRIOS DO SISTEMA) */
        <div className="space-y-4">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setSelectedUnitId(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center space-x-1.5 transition"
              >
                <ArrowLeft className="w-4 h-4 text-amber-400" />
                <span>Voltar para Unidades</span>
              </button>

              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-amber-500/15 text-amber-300 rounded-lg border border-amber-500/30">
                  <GraduationCap className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-100">
                    Professores {activeSubjectGroupCode} (Todo o Sistema)
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Total na matéria: <strong className="text-amber-300">{allSubjectTeachers.length}</strong> professor(es) • Padrão inicial: <strong className="text-slate-200">03</strong>
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isGeral && (
                <div className="flex items-center gap-1">
                  {(['MEAF', 'TAP', 'DP'] as const).map((subj) => (
                    <button
                      key={subj}
                      type="button"
                      onClick={() => setTeacherGroupSubjectFilter(subj)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                        activeSubjectGroupCode === subj
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      {subj}
                    </button>
                  ))}
                </div>
              )}

              {canEditTeacherLevel && (
                <button
                  type="button"
                  onClick={() => {
                    setAddProfMasp('');
                    setAddProfFoundUser(null);
                    setAddProfSigla('');
                    setAddProfLevel('03');
                    setAddProfError('');
                    setShowAddProfessorModal(true);
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow transition"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Novo Professor</span>
                </button>
              )}

              <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1">
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeHoursOnPrint}
                    onChange={(e) => setIncludeHoursOnPrint(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-900 text-amber-500 focus:ring-amber-500"
                  />
                  <span>Com h/a</span>
                </label>
                <button
                  type="button"
                  onClick={handlePrintProfessorsList}
                  className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir Relação</span>
                </button>
              </div>
            </div>
          </div>

          {/* Legenda da Hierarquia Numérica (sem 04) */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
              <span className="font-bold text-amber-300 uppercase tracking-wider">Regra Numérica:</span>
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono font-bold">
                01 → assume 01, 02, 03, 04
              </span>
              <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 font-mono font-bold">
                02 → assume 02, 03, 04
              </span>
              <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 font-mono font-bold">
                03 → assume 03 e 04
              </span>
            </div>
            <span className="text-[11px] text-slate-400">
              Todo professor pode assumir posto 04 • Ativação CFTP/Itinerante exclusiva da Acadepol.
            </span>
          </div>

          {/* Filtros do Grupo de Professores */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-500" />
              <input
                type="text"
                value={teacherGroupSearch}
                onChange={(e) => setTeacherGroupSearch(e.target.value)}
                placeholder="Buscar professor por nome, MASP, sigla ou unidade..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>
            <select
              value={teacherGroupLevelFilter}
              onChange={(e) => setTeacherGroupLevelFilter(e.target.value as '' | '01' | '02' | '03')}
              className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
            >
              <option value="">Todas as Numéricas</option>
              {ACTIVE_TEACHER_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  Professor {lvl}
                </option>
              ))}
            </select>
          </div>

          {/* Tabela de Professores da Matéria */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            {filteredSubjectTeachers.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <GraduationCap className="w-10 h-10 text-slate-600 mx-auto" />
                <p className="text-sm font-semibold text-slate-300">
                  Nenhum professor vinculado à matéria {activeSubjectGroupCode} encontrado.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                    <tr>
                      <th className="py-3 px-3">Professor / Matéria</th>
                      <th className="py-3 px-3">MASP / Unidade</th>
                      <th className="py-3 px-3 text-center">Lotação</th>
                      <th className="py-3 px-3">Sigla</th>
                      <th className="py-3 px-3 text-center">Disp. Professor ({activeSubjectGroupCode})</th>
                      <th className="py-3 px-3 text-center">Status {activeSubjectGroupCode} (CFTP / Itin. / CTA)</th>
                      <th className="py-3 px-3 text-center">Horas-Aula</th>
                      <th className="py-3 px-3 text-right">Numérica / Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {filteredSubjectTeachers.map((prof) => {
                      const pUnit = allTeacherGroupUnits.find((un) => un.id === prof.unitId);
                      const pDept = allTeacherGroupDepts.find((dp) => dp.id === (prof.departmentId || pUnit?.departmentId));
                      const currentLvl: '01' | '02' | '03' = normalizeTeacherLevel(prof.teacherLevel);
                      const isSavingThis = savingTeacherLevelId === prof.id;
                      const profSubjs = getUserTeacherSubjects(prof);
                      const draftSigla = editingSiglaMap[prof.id] !== undefined ? editingSiglaMap[prof.id] : (prof.professorSigla || '');
                      const siglaChanged = editingSiglaMap[prof.id] !== undefined && editingSiglaMap[prof.id].trim().toUpperCase() !== (prof.professorSigla || '').trim().toUpperCase();
                      const subjCfg = getProfessorSubjectConfig(prof, activeSubjectGroupCode);
                      const dispCftp = subjCfg.disponivelCftp;
                      const dispItin = subjCfg.disponivelItinerante;
                      const dispCta = subjCfg.disponivelCta;
                      const ativoCftp = subjCfg.ativoCftp;
                      const ativoItin = subjCfg.ativoItinerante;
                      const ativoCta = subjCfg.ativoCta;
                      const effCftp = ativoCftp && dispCftp;
                      const effItin = ativoItin && dispItin;
                      const effCta = ativoCta && dispCta;
                      const taughtHours = getProfessorTaughtHours(prof);
                      const hourColorCls = getAnnualHourColorClass(taughtHours);
                      const currentLotacao: ProfessorLotacao | '' = prof.professorLotacao === 'RMBH' || prof.professorLotacao === 'Interior' ? prof.professorLotacao : '';

                      return (
                        <tr key={prof.id} className="hover:bg-slate-800/40 transition">
                          <td className="py-3 px-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-slate-100">{prof.name}</span>
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                  currentLotacao === 'RMBH'
                                    ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                                    : currentLotacao === 'Interior'
                                    ? 'bg-violet-500/15 text-violet-300 border-violet-500/40'
                                    : 'bg-slate-800 text-slate-400 border-slate-700'
                                }`}
                              >
                                <MapPin className="w-2.5 h-2.5" />
                                Lotação: {currentLotacao || 'Não informada'}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1 mt-0.5">
                              {(profSubjs.length > 0 ? profSubjs : [activeSubjectGroupCode]).map((s) => (
                                <span key={s} className="text-[10px] font-mono font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 px-1.5 py-0.5 rounded">
                                  {s}
                                </span>
                              ))}
                              <span className="text-[10px] text-slate-400">{prof.cargo}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-mono text-slate-200">{formatMasp(prof.masp)}</div>
                            <div className="text-[11px] text-slate-300 truncate max-w-[200px]" title={pUnit?.name || ''}>
                              {pUnit?.name || 'Sem unidade'}
                            </div>
                            {pDept && <div className="text-[10px] text-slate-500 truncate max-w-[200px]">{pDept.name}</div>}
                          </td>
                          <td className="py-3 px-3 text-center">
                            {canEditTeacherLevel ? (
                              <div className="inline-flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
                                {(['RMBH', 'Interior'] as ProfessorLotacao[]).map((loc) => {
                                  const active = currentLotacao === loc;
                                  return (
                                    <button
                                      key={loc}
                                      type="button"
                                      disabled={isSavingThis}
                                      onClick={() => {
                                        if (active) return;
                                        handleUpdateProfAcadepolField(
                                          prof,
                                          { professorLotacao: loc },
                                          `Lotação do professor ${prof.name} atualizada para ${loc}.`
                                        );
                                      }}
                                      className={`px-2 py-1 rounded-lg text-[10px] font-bold transition ${
                                        active
                                          ? loc === 'RMBH'
                                            ? 'bg-sky-500 text-slate-950 shadow'
                                            : 'bg-violet-500 text-slate-950 shadow'
                                          : 'text-slate-400 hover:text-white hover:bg-slate-800'
                                      } disabled:opacity-50`}
                                      title={`Definir lotação de ${prof.name} como ${loc}`}
                                    >
                                      {loc}
                                    </button>
                                  );
                                })}
                              </div>
                            ) : (
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                                  currentLotacao === 'RMBH'
                                    ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                                    : currentLotacao === 'Interior'
                                    ? 'bg-violet-500/15 text-violet-300 border-violet-500/40'
                                    : 'bg-slate-800 text-slate-400 border-slate-700'
                                }`}
                              >
                                {currentLotacao || 'Não informada'}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            {canEditTeacherLevel ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  value={draftSigla}
                                  onChange={(e) => setEditingSiglaMap((prev) => ({ ...prev, [prof.id]: e.target.value.toUpperCase() }))}
                                  placeholder="SIGLA"
                                  maxLength={32}
                                  className="w-24 bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-lg px-2 py-1 text-[11px] font-mono font-bold text-slate-100 uppercase"
                                />
                                {siglaChanged && (
                                  <button
                                    type="button"
                                    disabled={isSavingThis}
                                    onClick={() =>
                                      handleUpdateProfAcadepolField(
                                        prof,
                                        { professorSigla: draftSigla.trim().toUpperCase() },
                                        `Sigla do professor ${prof.name} salva (${draftSigla.trim().toUpperCase() || 'vazia'}).`
                                      )
                                    }
                                    className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition disabled:opacity-50"
                                    title="Salvar sigla"
                                  >
                                    <Save className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] font-mono font-bold text-slate-300">
                                {prof.professorSigla || '—'}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <div className="flex flex-col items-center gap-1">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${dispCftp ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30' : 'bg-rose-500/10 text-rose-300 border-rose-500/30'}`}>
                                CFTP: {dispCftp ? 'Sim' : 'Não'}
                              </span>
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${dispItin ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30' : 'bg-rose-500/10 text-rose-300 border-rose-500/30'}`}>
                                Itin.: {dispItin ? 'Sim' : 'Não'}
                              </span>
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${dispCta ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30' : 'bg-rose-500/10 text-rose-300 border-rose-500/30'}`}>
                                CTA: {dispCta ? 'Sim' : 'Não'}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <div className="flex flex-col items-center gap-1">
                              <button
                                type="button"
                                disabled={!canEditTeacherLevel || isSavingThis}
                                onClick={() =>
                                  handleUpdateProfAcadepolField(
                                    prof,
                                    { subject: activeSubjectGroupCode, professorAtivoCftp: !ativoCftp },
                                    `${prof.name} (${activeSubjectGroupCode}): status CFTP alterado para ${!ativoCftp ? 'ATIVO' : 'INATIVO'}.`
                                  )
                                }
                                className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold border transition disabled:opacity-60 ${
                                  effCftp
                                    ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/50 hover:bg-emerald-600/30'
                                    : !dispCftp
                                    ? 'bg-rose-950/50 text-rose-300 border-rose-500/40 hover:bg-rose-950/70'
                                    : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700'
                                }`}
                                title={`Alternar Ativo/Inativo em CFTP na matéria ${activeSubjectGroupCode}`}
                              >
                                CFTP: {effCftp ? 'Ativo' : !dispCftp ? 'Inativo (Indisp.)' : 'Inativo'}
                              </button>
                              <button
                                type="button"
                                disabled={!canEditTeacherLevel || isSavingThis}
                                onClick={() =>
                                  handleUpdateProfAcadepolField(
                                    prof,
                                    { subject: activeSubjectGroupCode, professorAtivoItinerante: !ativoItin },
                                    `${prof.name} (${activeSubjectGroupCode}): status Itinerante alterado para ${!ativoItin ? 'ATIVO' : 'INATIVO'}.`
                                  )
                                }
                                className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold border transition disabled:opacity-60 ${
                                  effItin
                                    ? 'bg-sky-600/20 text-sky-300 border-sky-500/50 hover:bg-sky-600/30'
                                    : !dispItin
                                    ? 'bg-rose-950/50 text-rose-300 border-rose-500/40 hover:bg-rose-950/70'
                                    : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700'
                                }`}
                                title={`Alternar Ativo/Inativo em Itinerante na matéria ${activeSubjectGroupCode}`}
                              >
                                Itin.: {effItin ? 'Ativo' : !dispItin ? 'Inativo (Indisp.)' : 'Inativo'}
                              </button>
                              <button
                                type="button"
                                disabled={!canEditTeacherLevel || isSavingThis}
                                onClick={() =>
                                  handleUpdateProfAcadepolField(
                                    prof,
                                    { subject: activeSubjectGroupCode, professorAtivoCta: !ativoCta },
                                    `${prof.name} (${activeSubjectGroupCode}): status CTA alterado para ${!ativoCta ? 'ATIVO' : 'INATIVO'}.`
                                  )
                                }
                                className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold border transition disabled:opacity-60 ${
                                  effCta
                                    ? 'bg-amber-600/20 text-amber-300 border-amber-500/50 hover:bg-amber-600/30'
                                    : !dispCta
                                    ? 'bg-rose-950/50 text-rose-300 border-rose-500/40 hover:bg-rose-950/70'
                                    : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700'
                                }`}
                                title={`Alternar Ativo/Inativo em CTA na matéria ${activeSubjectGroupCode}`}
                              >
                                CTA: {effCta ? 'Ativo' : !dispCta ? 'Inativo (Indisp.)' : 'Inativo'}
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 font-mono text-xs font-black ${hourColorCls}`}
                              title="Total de horas-aula já ministradas até a data de hoje no ano da folha"
                            >
                              {taughtHours} h/a
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <div className="flex flex-col items-end gap-1.5">
                              {canEditTeacherLevel ? (
                                <div className="inline-flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
                                  {ACTIVE_TEACHER_LEVELS.map((lvl) => {
                                    const active = currentLvl === lvl;
                                    return (
                                      <button
                                        key={lvl}
                                        type="button"
                                        disabled={isSavingThis}
                                        onClick={() => handleQuickUpdateTeacherLevel(prof, lvl)}
                                        className={`px-2.5 py-1 rounded-lg font-mono text-xs font-black transition ${
                                          active
                                            ? lvl === '01'
                                              ? 'bg-emerald-500 text-slate-950 shadow'
                                              : lvl === '02'
                                              ? 'bg-sky-500 text-slate-950 shadow'
                                              : 'bg-amber-500 text-slate-950 shadow'
                                            : 'text-slate-400 hover:text-white hover:bg-slate-800'
                                        } disabled:opacity-50`}
                                        title={`Definir ${prof.name} como Professor ${lvl}`}
                                      >
                                        {lvl}
                                      </button>
                                    );
                                  })}
                                </div>
                              ) : (
                                <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 font-mono text-xs font-black text-amber-300">
                                  Professor {currentLvl}
                                </span>
                              )}
                              {canEditTeacherLevel && (
                                <button
                                  type="button"
                                  disabled={isSavingThis}
                                  onClick={() => setUnlinkProfTarget(prof)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-950/50 hover:bg-rose-900/70 text-rose-300 border border-rose-500/40 text-[10px] font-bold transition disabled:opacity-50"
                                  title={`Desvincular ${prof.name} da matéria ${activeSubjectGroupCode}`}
                                >
                                  <Unlink className="w-3 h-3" />
                                  <span>Desvincular</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ETAPA 2: CADASTRADOS DA UNIDADE SELECIONADA + FILTROS (CARGO, PERFIL E ACESSO) */
        <div className="space-y-4">
          {/* Barra de Navegação da Unidade Selecionada */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setSelectedUnitId(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center space-x-1.5 transition"
              >
                <ArrowLeft className="w-4 h-4 text-amber-400" />
                <span>Voltar para Unidades</span>
              </button>

              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-amber-500/10 text-amber-400 rounded-lg border border-amber-500/20">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm sm:text-base font-bold text-slate-100">
                      {selectedDeptDirectObj
                        ? `${selectedDeptDirectObj.name} (Lotação Direta)`
                        : selectedUnitObj
                        ? getUnitDisplayName(selectedUnitObj)
                        : 'Sem Unidade Vinculada'}
                    </h2>
                    {selectedUnitObj && (
                      <span className="text-[10px] font-bold uppercase bg-slate-800 text-slate-200 px-2 py-0.5 rounded border border-slate-700">
                        {getUnitOrgTypeLabel(selectedUnitObj.tipoUnidade)}
                      </span>
                    )}
                    {selectedUnitDeptObj && (
                      <span className="text-[10px] font-mono font-bold bg-amber-500/10 text-amber-400 px-2 py-0.5 rounded border border-amber-500/20">
                        {selectedUnitDeptObj.code || selectedUnitDeptObj.name}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Total nesta lotação: <strong className="text-slate-200">{usersInSelectedUnit.length}</strong> policial(is)
                    {hasActiveUnitFilters && (
                      <> • Exibindo <strong className="text-amber-400">{filteredUnitUsers.length}</strong> com os filtros aplicados</>
                    )}
                  </p>
                  {selectedUnitObj &&
                    (selectedUnitObj.delegadoTitularNome ||
                      selectedUnitObj.coordenadorNome ||
                      selectedUnitObj.subcoordenadorNome ||
                      selectedUnitObj.subinspetorNome) && (
                      <p className="text-[11px] text-slate-400 mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                        {selectedUnitObj.delegadoTitularNome && (
                          <span>
                            Delegado Titular: <strong className="text-slate-200">{selectedUnitObj.delegadoTitularNome}</strong>
                          </span>
                        )}
                        {selectedUnitObj.coordenadorNome && (
                          <span>
                            Coordenador: <strong className="text-slate-200">{selectedUnitObj.coordenadorNome}</strong>
                          </span>
                        )}
                        {selectedUnitObj.subcoordenadorNome && (
                          <span>
                            Subcoordenador: <strong className="text-slate-200">{selectedUnitObj.subcoordenadorNome}</strong>
                          </span>
                        )}
                        {selectedUnitObj.subinspetorNome && (
                          <span>
                            Subinspetor: <strong className="text-slate-200">{selectedUnitObj.subinspetorNome}</strong>
                          </span>
                        )}
                      </p>
                    )}
                </div>
              </div>
            </div>

            {(visibleUnits.length > 1 || deptDirectCards.length > 0) && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400 font-semibold whitespace-nowrap">Trocar Lotação:</span>
                <select
                  value={selectedUnitId}
                  onChange={(e) => handleSelectUnit(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                >
                  {deptDirectCards.map(({ key, dept, stats }) => (
                    <option key={key} value={key}>
                      [Depto] {dept.name} ({stats.total})
                    </option>
                  ))}
                  {visibleUnits.map(u => (
                    <option key={u.id} value={u.id}>
                      [{getUnitOrgTypeLabel(u.tipoUnidade)}] {getUnitDisplayName(u)} ({usersCountByUnit.get(u.id)?.total || 0})
                    </option>
                  ))}
                  {unassignedCount > 0 && (
                    <option value="__SEM_UNIDADE__">Sem Unidade Vinculada ({unassignedCount})</option>
                  )}
                </select>
              </div>
            )}
          </div>

          {/* Painel de Equipes e Setores da Unidade (após selecionar uma unidade válida) */}
          {selectedUnitId && selectedUnitId !== '__SEM_UNIDADE__' && !selectedUnitId.startsWith('__DEPT__:') && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-bold text-cyan-400 uppercase tracking-wider flex items-center space-x-2">
                    <Shield className="w-4 h-4" />
                    <span>Equipes e Setores da Unidade ({unitEquipes.length})</span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Crie equipes ou setores na unidade (um setor pode conter uma ou mais equipes) e associe policiais desta unidade ou externos.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedUnitHasPlantao && (
                    <button
                      type="button"
                      onClick={() => setShowGerenciaPlantoes(true)}
                      className="bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-bold text-xs px-3.5 py-2 rounded-xl transition flex items-center space-x-1.5"
                      title="Abrir Gerência de Plantões (12x24 / 12x72) desta unidade"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Gerência de Plantões</span>
                    </button>
                  )}
                  {canManageUnitTeams && (
                    <button
                      type="button"
                      onClick={() => handleOpenEquipeModal()}
                      className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs px-3.5 py-2 rounded-xl shadow transition flex items-center space-x-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Nova Equipe</span>
                    </button>
                  )}
                  {selectedUnitObj && (
                    <button
                      type="button"
                      onClick={() => setShowUnitFeriasTab((v) => !v)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition shadow-sm ${
                        showUnitFeriasTab
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-950 hover:bg-slate-800 text-amber-300 border-amber-500/40'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      <span>{showUnitFeriasTab ? 'Ocultar Férias' : `Férias (${unitFeriasList.length})`}</span>
                    </button>
                  )}
                </div>
              </div>

              {unitEquipes.length === 0 ? (
                <div className="text-xs text-slate-500 italic bg-slate-950/50 border border-slate-800/80 rounded-xl px-3.5 py-3">
                  Nenhuma equipe ou setor cadastrado nesta unidade ainda.
                  {canManageUnitTeams ? ' Clique em "Nova Equipe" para criar uma equipe ou setor e organizar os policiais.' : ''}
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {unitEquipes.map((eq, eqIdx) => {
                    const extCount = (eq.membros || []).filter(m => m.isExterno).length;
                    const isActiveFilter = equipeFilter === eq.id;
                    const isSetor = eq.tipo === 'SETOR';
                    const childEquipesCount = isSetor
                      ? unitEquipes.filter((sub) => sub.tipo !== 'SETOR' && sub.setorPaiId === eq.id).length
                      : 0;
                    const parentSetorName = !isSetor && eq.setorPaiId
                      ? (eq.setorPaiNome || unitEquipes.find((s) => s.id === eq.setorPaiId)?.nome || '')
                      : '';
                    return (
                      <div
                        key={eq.id}
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs transition ${
                          isActiveFilter
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                            : isSetor
                            ? 'bg-slate-950 border-violet-500/40 text-slate-200'
                            : 'bg-slate-950 border-slate-800 text-slate-200'
                        }`}
                      >
                        {canManageUnitTeams && unitEquipes.length > 1 && (
                          <select
                            aria-label={`Ordem de exibição da equipe ${eq.nome}`}
                            value={eqIdx}
                            disabled={reorderingEquipes}
                            onChange={(e) => handleMoveEquipeOrder(eq.id, Number(e.target.value))}
                            title="Escolher ordem de exibição"
                            className="bg-slate-900 border border-slate-700 text-cyan-300 font-mono font-bold text-[10px] rounded-md px-1.5 py-0.5 focus:outline-none focus:border-cyan-400 disabled:opacity-50"
                          >
                            {unitEquipes.map((_, posIdx) => (
                              <option key={posIdx} value={posIdx}>
                                {posIdx + 1}º
                              </option>
                            ))}
                          </select>
                        )}
                        <button
                          type="button"
                          onClick={() => setEquipeFilter(prev => (prev === eq.id ? '' : eq.id))}
                          className="flex items-center gap-1.5 font-bold hover:text-cyan-300 transition"
                          title={`Clique para filtrar por ${isSetor ? 'este setor' : 'esta equipe'}`}
                        >
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider border ${
                              isSetor
                                ? 'bg-violet-600/25 border-violet-500/60 text-violet-100'
                                : 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300'
                            }`}
                          >
                            {isSetor ? 'Setor' : 'Equipe'}
                          </span>
                          {eq.abreviacao && eq.tipoNome !== 'COMPLETO_ABREVIACAO' && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 font-mono text-[10px] font-black">
                              {eq.abreviacao}
                            </span>
                          )}
                          <span title={eq.tipoNome === 'COMPLETO_ABREVIACAO' ? `${eq.nome} (citada por abreviação)` : eq.nome}>
                            {getEquipeCitationName(eq)}
                          </span>
                          {parentSetorName && (
                            <span className="px-1.5 py-0.5 rounded bg-violet-600/20 border border-violet-500/50 text-violet-200 text-[10px] font-semibold">
                              Setor: {parentSetorName}
                            </span>
                          )}
                          {isSetor && childEquipesCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-violet-600/20 border border-violet-500/50 text-violet-200 text-[10px] font-semibold">
                              {childEquipesCount} eq.
                            </span>
                          )}
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-800 text-slate-300 font-mono">
                            {(eq.membros || []).length}
                          </span>
                          {eq.concorreEscala && (
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-semibold">
                              {eq.escalaTipo === 'ESCALA_INDIVIDUAL' ? 'Escala Interna' : 'Escala 12x24/72'}
                            </span>
                          )}
                          {extCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 font-semibold">
                              +{extCount} ext.
                            </span>
                          )}
                        </button>
                        {canManageUnitTeams && (
                          <div className="flex items-center gap-1 pl-1 border-l border-slate-800">
                            {isSetor && (
                              <button
                                type="button"
                                onClick={() => handleOpenEquipeModal(undefined, eq.id)}
                                className="px-1.5 py-0.5 text-[10px] font-bold bg-violet-600/25 hover:bg-violet-600/35 border border-violet-500/60 text-violet-100 rounded transition flex items-center gap-0.5"
                                title={`Criar nova equipe dentro do setor ${eq.nome}`}
                              >
                                <Plus className="w-3 h-3" />
                                <span>Equipe</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenEquipeModal(eq)}
                              className="p-1 text-slate-400 hover:text-amber-400 rounded transition"
                              title={isSetor ? 'Editar Setor e Integrantes' : 'Editar Equipe e Integrantes'}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTargetUser({
                                  type: 'equipe',
                                  id: eq.id,
                                  name: `${isSetor ? 'o setor' : 'a equipe'} "${eq.nome}"`
                                })
                              }
                              className="p-1 text-slate-400 hover:text-red-400 rounded transition"
                              title={isSetor ? 'Excluir Setor' : 'Excluir Equipe'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {showUnitFeriasTab && selectedUnitObj && !selectedUnitId?.startsWith('__DEPT__:') && selectedUnitId !== '__SEM_UNIDADE__' && (
            <PainelFeriasUnidade
              unit={selectedUnitObj}
              department={selectedUnitDeptObj || undefined}
              users={usersInSelectedUnit}
              equipes={unitEquipes}
              feriasList={unitFeriasList}
              afastamentosList={unitAfastamentosList}
              canManage={canEditUsersInUnit}
              onOpenUserModal={(u, tab = 'FERIAS') => {
                setFeriasAfastInitialTab(tab);
                setFeriasAfastModalUser(u);
              }}
              onRefresh={() => setFeriasAfastRefreshTick((t) => t + 1)}
            />
          )}

          {/* Barra de Filtros: Busca, Cargo, Perfil, Acesso e Equipe */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2 text-xs font-bold text-amber-400 uppercase tracking-wider">
                <Filter className="w-3.5 h-3.5" />
                <span>Filtros dos Cadastrados</span>
              </div>
              {hasActiveUnitFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setCargoFilter('');
                    setRoleFilter('');
                    setAccessFilter('todos');
                    setEquipeFilter('');
                  }}
                  className="text-xs text-amber-400 hover:underline font-semibold"
                >
                  Limpar Filtros
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {/* Busca por Nome ou MASP */}
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Nome, MASP ou Nº Op.
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Buscar nome, MASP ou nº..."
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Filtro por Cargo */}
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Cargo
                </label>
                <select
                  value={cargoFilter}
                  onChange={(e) => setCargoFilter(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                >
                  <option value="">Todos os Cargos</option>
                  {availableCargoFilterOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {/* Filtro por Perfil */}
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Perfil
                </label>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                >
                  <option value="">Todos os Perfis</option>
                  {allSystemRoles.map((r) => (
                    <option key={r} value={r}>
                      {r === 'operador_canino' ? 'Operador Canino' : r}
                    </option>
                  ))}
                </select>
              </div>

              {/* Filtro por Acesso */}
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Acesso ao Sistema
                </label>
                <select
                  value={accessFilter}
                  onChange={(e) => setAccessFilter(e.target.value as 'todos' | 'sim' | 'nao')}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                >
                  <option value="todos">Todos os Acessos</option>
                  <option value="sim">Acesso Ativo (SIM)</option>
                  <option value="nao">Acesso Bloqueado (NÃO)</option>
                </select>
              </div>

              {/* Filtro por Equipe */}
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Equipe
                </label>
                <select
                  value={equipeFilter}
                  onChange={(e) => setEquipeFilter(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                >
                  <option value="">Todas as Equipes</option>
                  {unitEquipes.map(eq => (
                    <option key={eq.id} value={eq.id}>
                      {getEquipeCitationName(eq)} ({(eq.membros || []).length})
                    </option>
                  ))}
                  <option value="__SEM_EQUIPE__">Sem Equipe Definida</option>
                </select>
              </div>
            </div>
          </div>

          {/* Renderização separada por Equipes (e seção Sem Equipe Definida) */}
          {(() => {
            const todayIsoRow = new Date().toISOString().slice(0, 10);
            const renderUserTableRow = (usr: User, isExternalMember = false, keyPrefix = '') => {
              const u = allSystemUnitsUnfiltered.find(un => un.id === usr.unitId) || units.find(un => un.id === usr.unitId);
              const canEditThisUser = canEditUsersInUnit && (!isExternalMember || isGeral);
              const activeFeriasToday = unitFeriasList.find(
                (f) => f.userId === usr.id && f.dataInicio <= todayIsoRow && todayIsoRow < f.dataRetorno
              );
              const activeAfastToday = unitAfastamentosList.find(
                (a) =>
                  a.userId === usr.id &&
                  a.ativo &&
                  a.dataInicio <= todayIsoRow &&
                  (!a.dataFim || todayIsoRow <= a.dataFim)
              );
              return (
                <tr key={`${keyPrefix}${usr.id}`} className="hover:bg-slate-800/40 transition">
                  {/* Name & MASP */}
                  <td className="py-3 px-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-100 text-sm">{usr.name}</span>
                      {usr.numeroOperador && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-mono font-black">
                          Op. {usr.numeroOperador}
                        </span>
                      )}
                      {isExternalMember && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-[10px] font-bold">
                          Externo
                        </span>
                      )}
                      {activeFeriasToday && (
                        <span
                          className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[10px] font-bold"
                          title={`Em férias (${activeFeriasToday.tipo === 'PREMIO' ? 'Prêmio' : 'Regulamentares'}) até retorno em ${activeFeriasToday.dataRetorno}`}
                        >
                          Férias
                        </span>
                      )}
                      {activeAfastToday && (
                        <span
                          className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-200 text-[10px] font-bold"
                          title={`Afastado: ${activeAfastToday.motivo} | Plantão patrimonial: ${activeAfastToday.podeParticiparPlantaoPatrimonial ? 'SIM' : 'NÃO'}`}
                        >
                          {activeAfastToday.podeParticiparPlantaoPatrimonial
                            ? 'Afastado (Patrim. SIM)'
                            : 'Afastado (Patrim. NÃO)'}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-amber-400">
                      MASP: {formatMasp(usr.masp)}
                    </div>
                  </td>

                  {/* Cargo */}
                  <td className="py-3 px-4">
                    <span className="bg-slate-800 text-slate-200 px-2 py-1 rounded font-medium">
                      {usr.cargo}
                    </span>
                    {usr.ocupacaoEstrategica && (
                      <div className="text-[10px] font-semibold text-amber-300 mt-1">
                        {usr.ocupacaoEstrategica}
                      </div>
                    )}
                  </td>

                  {/* Role */}
                  <td className="py-3 px-4">
                    <div className="flex flex-wrap gap-1">
                      {(usr.roles && usr.roles.length > 0 ? usr.roles : [usr.role]).map((r) => (
                        <span
                          key={r}
                          className={`px-2 py-0.5 rounded font-bold border text-[11px] ${
                            r === 'Geral'
                              ? 'bg-purple-950 text-purple-300 border-purple-800'
                              : r === 'Administrador'
                              ? 'bg-blue-950 text-blue-300 border-blue-800'
                              : r === 'Armeiro'
                              ? 'bg-amber-950 text-amber-300 border-amber-800'
                              : r === 'Explosivista'
                              ? 'bg-orange-950 text-orange-300 border-orange-800'
                              : r === 'operador_canino'
                              ? 'bg-teal-950 text-teal-300 border-teal-800'
                              : 'bg-emerald-950 text-emerald-300 border-emerald-800'
                          }`}
                        >
                          {r === 'operador_canino' ? 'Operador Canino' : r}
                        </span>
                      ))}
                    </div>
                    {usr.isTeacher && (
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <span className="bg-amber-500/10 text-amber-400 border border-amber-500/30 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold">
                          Prof ({(getUserTeacherSubjects(usr).join(', ') || usr.teacherSubject || 'MEAF')}) • {normalizeTeacherLevel(usr.teacherLevel)}
                        </span>
                        {usr.professorSigla && (
                          <span className="bg-slate-950 text-amber-300 border border-slate-700 px-1.5 py-0.5 rounded text-[10px] font-mono font-black">
                            [{usr.professorSigla}]
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                            usr.professorLotacao === 'RMBH'
                              ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                              : usr.professorLotacao === 'Interior'
                              ? 'bg-violet-500/15 text-violet-300 border-violet-500/40'
                              : 'bg-slate-800 text-slate-400 border-slate-700'
                          }`}
                        >
                          <MapPin className="w-2.5 h-2.5" />
                          Lotação: {usr.professorLotacao || 'Não informada'}
                        </span>
                      </div>
                    )}
                  </td>

                  {/* Unit */}
                  <td className="py-3 px-4 text-slate-300">
                    <div className="font-semibold text-slate-200">{u ? u.name : 'N/A'}</div>
                    {isExternalMember && (
                      <div className="text-[10px] text-indigo-300 font-medium">
                        Unidade de origem (vinculado à equipe)
                      </div>
                    )}
                  </td>

                  {/* System Access */}
                  <td className="py-3 px-4 text-center">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        usr.hasSystemAccess
                          ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                          : 'bg-red-950 text-red-400 border border-red-800'
                      }`}
                    >
                      {usr.hasSystemAccess ? 'SIM' : 'NÃO'}
                    </span>
                  </td>

                  {/* Special Move Permissions */}
                  <td className="py-3 px-4 space-y-1">
                    <div className="text-[10px]">
                      Munição: {' '}
                      <span className={usr.canMoveAmmunition ? 'text-emerald-400 font-bold' : 'text-slate-500'}>
                        {usr.canMoveAmmunition ? 'Sim' : 'Não'}
                      </span>
                    </div>
                    <div className="text-[10px]">
                      Armas: {' '}
                      <span className={usr.canMoveWeapons ? 'text-emerald-400 font-bold' : 'text-slate-500'}>
                        {usr.canMoveWeapons ? 'Sim' : 'Não'}
                      </span>
                    </div>
                    <div className="text-[10px]">
                      Abrangência: {' '}
                      <span className={`font-semibold ${usr.managementScope === 'department' ? 'text-amber-400' : 'text-slate-400'}`}>
                        {usr.managementScope === 'department' ? 'Departamento' : 'Unidade'}
                      </span>
                    </div>
                    {usr.gerenciarPops && (
                      <div className="text-[10px] text-cyan-300 font-semibold">
                        Gerenciar POPs: Sim
                      </div>
                    )}
                    {usr.gerenciarPlantaoEscala && (
                      <div className="text-[10px] text-amber-300 font-semibold">
                        Gerenciar Plantão e Escala: Sim
                      </div>
                    )}
                    {canAssignCourseCoordinator && usr.isCourseCoordinator && (
                      <div className="text-[10px] text-amber-300 font-semibold">
                        Coord. Curso: {usr.coordinatorSubject || 'MEAF'}
                      </div>
                    )}
                    {canAssignManageFormacao && usr.canManageFormacaoCourses && (
                      <div className="text-[10px] text-sky-400 font-semibold">
                        Gerir Formação: Sim
                      </div>
                    )}
                    {canAssignManageContinuado && usr.canManageContinuadoCourses && (
                      <div className="text-[10px] text-indigo-400 font-semibold">
                        Gerir Continuada: Sim
                      </div>
                    )}
                    {canAssignCreateCourses && usr.canCreateAcademyCourses && (
                      <div className="text-[10px] text-emerald-400 font-semibold">
                        Criar Cursos: Sim
                      </div>
                    )}
                    {(() => {
                      const catHabs = getUserCatHabilitacoes(usr);
                      if (catHabs.length === 0) return null;
                      return (
                        <div className="mt-1 space-y-0.5">
                          {catHabs.map(hab => {
                            const aeroLabels = hab.aeronaveIds
                              .map(aid => {
                                const aero = allAeronaves.find(a => a.id === aid);
                                return aero ? `${aero.prefixo} (${aero.tipo})` : null;
                              })
                              .filter(Boolean);
                            return (
                              <div
                                key={hab.funcao}
                                className="text-[10px] text-sky-300 flex items-start gap-1 leading-tight"
                              >
                                <Plane className="w-3 h-3 shrink-0 mt-0.5 text-sky-400" />
                                <span>
                                  <strong className="font-semibold text-sky-200">
                                    {getCatFuncaoShortLabel(hab.funcao)}:
                                  </strong>{' '}
                                  <span className="font-mono text-cyan-300">
                                    {aeroLabels.length > 0
                                      ? aeroLabels.join(', ')
                                      : hab.aeronaveIds.length > 0
                                        ? `${hab.aeronaveIds.length} aeronave(s)`
                                        : 'Sem aeronave vinculada'}
                                  </span>
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </td>

                  {/* Courses */}
                  <td className="py-3 px-4">
                    <div className="flex flex-wrap gap-1 max-w-xs">
                      {(usr.courses || []).length === 0 ? (
                        <span className="text-slate-500 italic text-[11px]">Nenhum</span>
                      ) : (
                        (usr.courses || []).map((uc, i) => {
                          const cObj = courses.find(c => c.id === uc.courseId);
                          const expired = isCourseExpired(uc.completionDate);

                          return (
                            <span
                              key={i}
                              className={`px-2 py-0.5 rounded text-[10px] font-mono border font-semibold flex items-center space-x-1 ${
                                expired
                                  ? 'bg-red-600 text-white border-red-500'
                                  : 'bg-slate-950 text-amber-400 border-slate-800'
                              }`}
                              title={expired ? 'Curso Vencido (> 2 anos)' : 'Curso Válido'}
                            >
                              <span>{cObj ? cObj.name : uc.courseId}</span>
                              {expired && <AlertTriangle className="w-3 h-3 text-white inline" />}
                            </span>
                          );
                        })
                      )}
                    </div>
                  </td>

                  {/* Actions */}
                  {canEditUsersInUnit && (
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end space-x-1.5">
                        {canEditThisUser ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setFeriasAfastInitialTab('FERIAS');
                                setFeriasAfastModalUser(usr);
                              }}
                              className="px-2 py-1 text-amber-300 hover:text-amber-200 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 rounded-lg transition text-[10px] font-bold flex items-center gap-1"
                              title="Registrar Férias (Regulamentares / Prêmio) ou Afastamento das Funções"
                            >
                              <Sun className="w-3.5 h-3.5" />
                              <span>Férias / Afast.</span>
                            </button>
                            <button
                              onClick={() => handleOpenUserModal(usr)}
                              className="p-1.5 text-slate-400 hover:text-amber-400 hover:bg-slate-800 rounded-lg transition"
                              title="Alterar / Editar Policial"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            {!isPlantaoEscalaOnlyManager &&
                              usr.id !== currentUser.id &&
                              (Boolean(usr.unitId) || Boolean(usr.departmentId)) &&
                              (isGeral || !(usr.role === 'Geral' || (usr.roles || []).includes('Geral'))) && (
                                <button
                                  type="button"
                                  onClick={() => setUnlinkTargetUser(usr)}
                                  className="px-2 py-1 text-orange-300 hover:text-orange-200 bg-orange-500/10 hover:bg-orange-500/20 border border-orange-500/30 rounded-lg transition text-[10px] font-bold flex items-center gap-1"
                                  title="Desvincular usuário desta unidade (mantém no banco de dados sem unidade)"
                                >
                                  <Unlink className="w-3.5 h-3.5" />
                                  <span>Desvincular</span>
                                </button>
                              )}
                            {isGeral && (
                              <button
                                onClick={() => handleDeleteUser(usr)}
                                className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded-lg transition"
                                title="Excluir Policial"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </>
                        ) : (
                          <span className="text-[10px] text-slate-500 italic">Vínculo externo</span>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              );
            };

            const tableHeader = (
              <thead className="bg-slate-950/60 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4">Policial / MASP</th>
                  <th className="py-3 px-4">Cargo</th>
                  <th className="py-3 px-4">Perfil</th>
                  <th className="py-3 px-4">Unidade</th>
                  <th className="py-3 px-4 text-center">Acesso</th>
                  <th className="py-3 px-4">Permissões Especiais</th>
                  <th className="py-3 px-4">Cursos Habilitados</th>
                  {canEditUsersInUnit && <th className="py-3 px-4 text-right">Ações</th>}
                </tr>
              </thead>
            );

            // Se não houver equipes criadas na unidade (ou for Sem Unidade), exibe a tabela única padrão
            if (selectedUnitId === '__SEM_UNIDADE__' || unitEquipes.length === 0) {
              return (
                <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-slate-300">
                      {tableHeader}
                      <tbody className="divide-y divide-slate-800/60">
                        {filteredUnitUsers.length === 0 ? (
                          <tr>
                            <td colSpan={canEditUsersInUnit ? 8 : 7} className="py-8 text-center text-slate-500 italic">
                              {isPlantaoEscalaOnlyManager
                                ? 'Nenhuma equipe ou setor concorrendo à escala de plantão foi encontrado nesta unidade.'
                                : usersInSelectedUnit.length === 0
                                ? 'Nenhum policial cadastrado nesta unidade.'
                                : 'Nenhum policial encontrado com os filtros selecionados (cargo, perfil ou acesso).'}
                            </td>
                          </tr>
                        ) : (
                          filteredUnitUsers.map(usr => renderUserTableRow(usr, false, 'unit-'))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            }

            // Exibição agrupada por Equipe + seção Sem Equipe Definida
            const visibleEquipes = equipeFilter
              ? equipeFilter === '__SEM_EQUIPE__'
                ? []
                : unitEquipes.filter(eq => eq.id === equipeFilter)
              : unitEquipes;
            const showUnassignedSection = !isPlantaoEscalaOnlyManager && (!equipeFilter || equipeFilter === '__SEM_EQUIPE__');

            return (
              <div className="space-y-5">
                {visibleEquipes.map(eq => {
                  const memberUsers: Array<{ user: User; isExterno: boolean }> = [];
                  for (const m of eq.membros || []) {
                    const resolved = allUsersByIdMap.get(m.userId);
                    if (resolved) {
                      if (userMatchesUnitFilters(resolved)) {
                        memberUsers.push({ user: resolved, isExterno: resolved.unitId !== selectedUnitId });
                      }
                    } else {
                      const fallbackUser: User = {
                        id: m.userId,
                        name: m.userName || 'Policial',
                        masp: m.userMasp || '',
                        phone: '',
                        cargo: (m.userCargo as UserCargo) || 'INVESTIGADOR',
                        numeroOperador: m.numeroOperador,
                        role: 'Policial',
                        roles: ['Policial'],
                        departmentId: '',
                        unitId: m.userOriginUnitId || '',
                        password: '',
                        mustChangePassword: false,
                        createdAt: m.createdAt || '',
                        canMoveAmmunition: false,
                        canMoveWeapons: false,
                        hasSystemAccess: true,
                        courses: []
                      };
                      if (userMatchesUnitFilters(fallbackUser)) {
                        memberUsers.push({ user: fallbackUser, isExterno: m.isExterno });
                      }
                    }
                  }
                  memberUsers.sort((a, b) =>
                    compareTeamUsersByHierarchyAndMasp(a.user, b.user, {
                      equipe: eq,
                      unit: selectedUnitObj,
                      department: selectedUnitDeptObj
                    })
                  );
                  const extTotal = (eq.membros || []).filter(m => m.isExterno).length;

                  const globalEqIdx = unitEquipes.findIndex(item => item.id === eq.id);
                  return (
                    <div key={eq.id} className="bg-slate-900 border border-cyan-500/30 rounded-2xl overflow-hidden shadow-sm">
                      <div className="bg-slate-950/80 px-5 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="p-1.5 bg-cyan-500/15 border border-cyan-500/30 rounded-lg text-cyan-400">
                            <Users className="w-4 h-4" />
                          </span>
                          {unitEquipes.length > 1 && globalEqIdx >= 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-cyan-300 font-mono text-[10px] font-bold">
                              {globalEqIdx + 1}º
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border ${
                              eq.tipo === 'SETOR'
                                ? 'bg-violet-600/25 border-violet-500/60 text-violet-100'
                                : 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300'
                            }`}
                          >
                            {eq.tipo === 'SETOR' ? 'Setor' : 'Equipe'}
                          </span>
                          <h4
                            className="text-sm font-bold text-slate-100"
                            title={eq.tipoNome === 'COMPLETO_ABREVIACAO' ? `${eq.nome} (citada por abreviação)` : eq.nome}
                          >
                            {getEquipeCitationName(eq)}
                          </h4>
                          {eq.tipo !== 'SETOR' && (eq.setorPaiNome || (eq.setorPaiId && unitEquipes.find((s) => s.id === eq.setorPaiId)?.nome)) && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-violet-600/20 border border-violet-500/50 text-violet-200">
                              Setor: {eq.setorPaiNome || unitEquipes.find((s) => s.id === eq.setorPaiId)?.nome}
                            </span>
                          )}
                          {eq.abreviacao && eq.tipoNome !== 'COMPLETO_ABREVIACAO' && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-black bg-amber-500/20 border border-amber-500/40 text-amber-300">
                              Sigla: {eq.abreviacao}
                            </span>
                          )}
                          {eq.concorreEscala && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 border border-emerald-500/40 text-emerald-300">
                              {eq.escalaTipo === 'ESCALA_INDIVIDUAL'
                                ? `Escala Própria${(eq.subequipes || []).length > 0 ? ` (${eq.subequipes?.length} subequipes)` : ' (Individual)'}`
                                : 'Concorre à Escala de Equipes'}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
                            {memberUsers.length} exibido(s) / {(eq.membros || []).length} integrante(s)
                          </span>
                          {extTotal > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 border border-indigo-500/30 text-indigo-300">
                              {extTotal} externo(s)
                            </span>
                          )}
                          {(eq.chefeEquipeNome || eq.segundoChefeEquipeNome) && (
                            <span className="text-[11px] text-slate-400 pl-2 border-l border-slate-800">
                              {eq.chefeEquipeNome && (
                                <>
                                  Chefe: <strong className="text-slate-200">{eq.chefeEquipeNome}</strong>
                                </>
                              )}
                              {eq.chefeEquipeNome && eq.segundoChefeEquipeNome && ' • '}
                              {eq.segundoChefeEquipeNome && (
                                <>
                                  2º Chefe: <strong className="text-slate-200">{eq.segundoChefeEquipeNome}</strong>
                                </>
                              )}
                            </span>
                          )}
                        </div>
                        {canManageUnitTeams && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {unitEquipes.length > 1 && !equipeFilter && globalEqIdx >= 0 && (
                              <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg px-1.5 py-0.5">
                                <span className="text-[10px] font-bold text-slate-400 uppercase px-1">Ordem:</span>
                                <select
                                  aria-label={`Posição da equipe ${eq.nome}`}
                                  value={globalEqIdx}
                                  disabled={reorderingEquipes}
                                  onChange={(e) => handleMoveEquipeOrder(eq.id, Number(e.target.value))}
                                  className="bg-slate-950 border border-slate-700 text-cyan-300 font-mono font-bold text-[11px] rounded px-1.5 py-0.5 focus:outline-none focus:border-cyan-400 disabled:opacity-50"
                                >
                                  {unitEquipes.map((_, posIdx) => (
                                    <option key={posIdx} value={posIdx}>
                                      {posIdx + 1}º
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={reorderingEquipes || globalEqIdx === 0}
                                  onClick={() => handleMoveEquipeOrder(eq.id, globalEqIdx - 1)}
                                  title="Mover equipe para cima"
                                  className="p-1 text-slate-300 hover:text-cyan-300 hover:bg-slate-800 rounded transition disabled:opacity-30 disabled:cursor-not-allowed"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={reorderingEquipes || globalEqIdx === unitEquipes.length - 1}
                                  onClick={() => handleMoveEquipeOrder(eq.id, globalEqIdx + 1)}
                                  title="Mover equipe para baixo"
                                  className="p-1 text-slate-300 hover:text-cyan-300 hover:bg-slate-800 rounded transition disabled:opacity-30 disabled:cursor-not-allowed"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenEquipeModal(eq)}
                              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition"
                            >
                              <Edit2 className="w-3 h-3 text-amber-400" />
                              <span>Gerenciar Integrantes</span>
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs text-slate-300">
                          {tableHeader}
                          <tbody className="divide-y divide-slate-800/60">
                            {memberUsers.length === 0 ? (
                              <tr>
                                <td colSpan={canEditUsersInUnit ? 8 : 7} className="py-6 text-center text-slate-500 italic">
                                  {(eq.membros || []).length === 0
                                    ? 'Nenhum integrante vinculado a esta equipe ainda.'
                                    : 'Nenhum integrante desta equipe corresponde aos filtros aplicados.'}
                                </td>
                              </tr>
                            ) : (
                              memberUsers.map(({ user: uItem, isExterno }) =>
                                renderUserTableRow(uItem, isExterno, `eq-${eq.id}-`)
                              )
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}

                {showUnassignedSection && (
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                    <div className="bg-slate-950/60 px-5 py-3 border-b border-slate-800 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                          Policiais da Unidade Sem Equipe Definida
                        </h4>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300">
                          {usersWithoutEquipeFiltered.length}
                        </span>
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-slate-300">
                        {tableHeader}
                        <tbody className="divide-y divide-slate-800/60">
                          {usersWithoutEquipeFiltered.length === 0 ? (
                            <tr>
                              <td colSpan={canEditUsersInUnit ? 8 : 7} className="py-6 text-center text-slate-500 italic">
                                Todos os policiais exibidos desta unidade já pertencem a uma equipe.
                              </td>
                            </tr>
                          ) : (
                            usersWithoutEquipeFiltered.map(usr => renderUserTableRow(usr, false, 'noeq-'))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* User Edit / Add Modal */}
      {showUserModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-2xl shadow-2xl my-8">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-2 border-b border-slate-800">
              <h3 className="text-lg font-bold text-slate-100">
                {editingUser ? 'Editar Policial' : 'Novo Policial'}
              </h3>
              {!editingUser && canCreateOrImportUsers && (
                <button
                  type="button"
                  onClick={handleOpenExcelImportModal}
                  className="bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 font-bold text-xs px-3 py-1.5 rounded-xl transition flex items-center space-x-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Anexar Tabela Excel (Usuários)</span>
                </button>
              )}
            </div>

            <form onSubmit={handleSaveUser} className="space-y-4">
              {/* Foto 3x4 do policial: visível exclusivamente ao editar um usuário já cadastrado (não aparece no cadastro novo) */}
              {editingUser && (() => {
                const safeEditPhoto = getSafeProfilePhotoUrl(editingUser.fotoUrl);
                return (
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 flex items-center gap-4">
                    <div className="w-20 h-[106px] aspect-[3/4] rounded-xl overflow-hidden bg-slate-900 border-2 border-amber-500/40 shadow-md flex flex-col items-center justify-center shrink-0">
                      {safeEditPhoto ? (
                        <img
                          src={safeEditPhoto}
                          alt={`Foto 3x4 de ${editingUser.name}`}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <>
                          <UserIcon className="w-7 h-7 text-slate-600" />
                          <span className="text-[9px] font-bold text-slate-500 mt-1 uppercase">Sem Foto</span>
                        </>
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                        Foto 3x4 do Perfil Funcional
                      </span>
                      <div className="text-sm font-bold text-slate-100 truncate mt-0.5">
                        {editingUser.name}
                      </div>
                      <div className="text-xs text-slate-400 font-mono mt-0.5">
                        MASP: {formatMasp(canEditOtherUserMasp ? (maspRaw || editingUser.masp) : editingUser.masp)} • {editingUser.cargo}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1.5">
                        {safeEditPhoto
                          ? 'Foto inserida pelo próprio policial em "Meu Perfil".'
                          : 'Este policial ainda não inseriu foto 3x4 em "Meu Perfil".'}
                      </p>
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                {/* MASP */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    MASP (x.xxx.xxx-x ou xxx.xxx-x)
                  </label>
                  <input
                    type="text"
                    value={formatMasp(maspRaw)}
                    onChange={(e) => {
                      setMaspRaw(cleanMasp(e.target.value));
                      setMaspLookupResult(null);
                    }}
                    onBlur={handleMaspBlur}
                    placeholder="Ex: 1.255.748-0 ou 125.574-8"
                    maxLength={11}
                    disabled={!!editingUser && !canEditOtherUserMasp}
                    className={`w-full border rounded-xl px-3.5 py-2 text-sm font-mono ${
                      editingUser && !canEditOtherUserMasp
                        ? 'bg-slate-950/60 border-slate-800 text-slate-400 cursor-not-allowed'
                        : 'bg-slate-950 border-slate-700 text-slate-100'
                    }`}
                    required
                  />
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    {maspLookupLoading
                      ? 'Verificando MASP na base de dados...'
                      : editingUser
                        ? canEditOtherUserMasp
                          ? 'Perfil Geral: você pode alterar o MASP deste usuário. Duplicidade será verificada.'
                          : isGeral && editingUser.id === currentUser.id
                            ? 'O próprio MASP não pode ser alterado. Apenas o MASP de outros usuários pode ser editado.'
                            : 'O número de MASP só pode ser alterado por usuários com perfil Geral.'
                        : 'Ao sair do campo, verifica se o MASP já está cadastrado no sistema.'}
                  </p>
                </div>

                {/* Nome */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Nome Completo
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex: João da Silva"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                    required
                  />
                </div>

                {/* Alerta de MASP já cadastrado (vinculado ou desvinculado) */}
                {!editingUser && maspLookupResult && (
                  <div className="md:col-span-2">
                    {maspLookupResult.isUnlinked ? (
                      <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-3.5 space-y-2.5">
                        <div className="flex items-start gap-2.5">
                          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                          <div className="text-xs text-amber-100 space-y-1">
                            <div className="font-bold text-amber-300">
                              Policial já cadastrado no sistema sem unidade ou departamento vinculado
                            </div>
                            <p className="text-amber-100/90">
                              <strong>{maspLookupResult.name}</strong> (MASP:{' '}
                              <span className="font-mono">{formatMasp(maspLookupResult.masp)}</span>
                              {maspLookupResult.cargo ? ` • ${maspLookupResult.cargo}` : ''}) já possui cadastro na base, mas atualmente está desvinculado.
                            </p>
                            <p className="font-bold text-amber-200 pt-0.5">
                              Incluir Policial nessa unidade?
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setMaspLookupResult(null)}
                            disabled={linkingUnlinkedUser}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition disabled:opacity-50"
                          >
                            Não
                          </button>
                          <button
                            type="button"
                            onClick={handleConfirmIncludeUnlinkedUser}
                            disabled={linkingUnlinkedUser}
                            className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shadow transition disabled:opacity-50"
                          >
                            {linkingUnlinkedUser ? 'Incluindo...' : 'Sim, Incluir Policial nessa unidade'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="bg-rose-500/10 border border-rose-500/40 rounded-xl p-3.5 flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        <div className="text-xs text-rose-100 space-y-1">
                          <div className="font-bold text-rose-300">
                            Usuário já cadastrado no sistema
                          </div>
                          <p className="text-rose-100/90">
                            <strong>{maspLookupResult.name}</strong> (MASP:{' '}
                            <span className="font-mono">{formatMasp(maspLookupResult.masp)}</span>) já está cadastrado e vinculado a:
                          </p>
                          <div className="flex flex-wrap gap-2 pt-0.5">
                            <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/35 text-rose-200 font-semibold">
                              Departamento: {maspLookupResult.departmentName || 'Não informado'}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/35 text-rose-200 font-semibold">
                              Unidade: {maspLookupResult.unitName || 'Não informada'}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Cargo */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Cargo
                  </label>
                  <select
                    value={cargo}
                    onChange={(e) => setCargo(e.target.value as UserCargo)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                  >
                    {cargosList.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Telefone */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Telefone
                  </label>
                  <input
                    type="text"
                    value={formatPhone(phone)}
                    onChange={(e) => setPhone(cleanPhone(e.target.value))}
                    placeholder="(00) 0 0000-0000"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                  />
                </div>

                {/* Perfis de Acesso (Múltiplos perfis permitidos) */}
                <div className="md:col-span-2 bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
                      Perfis de Acesso no Sistema (Múltiplos Permitidos)
                    </label>
                    <span className="text-[11px] text-amber-400 font-semibold">
                      {selectedRoles.length} selecionado(s)
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Selecione todas as funções que o policial desempenha. Ao efetuar login, o policial poderá escolher sua função ativa ou alternar a qualquer momento no menu superior.
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                    {rolesList.map((r) => {
                      const isChecked = selectedRoles.includes(r);
                      const isAllowed = !isPlantaoEscalaOnlyManager && canGrantRole(r);
                      const roleLabel = r === 'operador_canino' ? 'Operador Canino' : r;
                      return (
                        <label
                          key={r}
                          title={!isAllowed ? `Você não possui o perfil de ${roleLabel} e não tem permissão para liberá-lo a outros usuários.` : undefined}
                          className={`flex items-center justify-between p-2 rounded-lg border text-xs font-semibold transition ${
                            !isAllowed
                              ? 'bg-slate-950/40 border-slate-800/60 text-slate-500 cursor-not-allowed opacity-60'
                              : isChecked
                              ? 'bg-amber-500/15 border-amber-500/50 text-amber-300 cursor-pointer'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center space-x-2">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={!isAllowed}
                              onChange={(e) => {
                                if (!isAllowed) return;
                                if (e.target.checked) {
                                  const nextRoles = [...selectedRoles, r];
                                  setSelectedRoles(nextRoles);
                                  setRole(nextRoles[0]);
                                } else {
                                  if (selectedRoles.length <= 1) {
                                    setErrorMsg('O usuário deve possuir ao menos 1 perfil ativo.');
                                    return;
                                  }
                                  const filtered = selectedRoles.filter(item => item !== r);
                                  setSelectedRoles(filtered);
                                  setRole(filtered[0]);
                                }
                              }}
                              className="w-4 h-4 rounded border-slate-700 text-amber-500 focus:ring-amber-500/20 bg-slate-950 disabled:opacity-50"
                            />
                            <span>{roleLabel}</span>
                          </div>
                          {!isAllowed && (
                            <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" title="Perfil bloqueado: você não possui esta permissão" />
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Opções de Permissão do Perfil Operador Canino */}
                {selectedRoles.includes('operador_canino') && (
                  <div className="md:col-span-2 bg-amber-950/20 border border-amber-500/40 rounded-xl p-4 space-y-3">
                    <div className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                      Permissões do Perfil Operador Canino (Canil)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                          Criar baias e Animais?
                        </label>
                        <select
                          value={canManageCanilAndAnimals ? 'sim' : 'nao'}
                          onChange={(e) => setCanManageCanilAndAnimals(e.target.value === 'sim')}
                          className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-semibold"
                        >
                          <option value="nao">NÃO</option>
                          <option value="sim">SIM</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                          Cadastrar Medicamentos?
                        </label>
                        <select
                          value={canRegisterCanilMeds ? 'sim' : 'nao'}
                          onChange={(e) => setCanRegisterCanilMeds(e.target.value === 'sim')}
                          className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-semibold"
                        >
                          <option value="nao">NÃO</option>
                          <option value="sim">SIM</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                          Ministrar Medicamentos?
                        </label>
                        <select
                          value={canAdministerCanilMeds ? 'sim' : 'nao'}
                          onChange={(e) => setCanAdministerCanilMeds(e.target.value === 'sim')}
                          className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-semibold"
                        >
                          <option value="nao">NÃO</option>
                          <option value="sim">SIM</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                          Ver Relatórios de todas as Equipes?
                        </label>
                        <select
                          value={canViewAllCanilReports ? 'sim' : 'nao'}
                          onChange={(e) => setCanViewAllCanilReports(e.target.value === 'sim')}
                          className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-semibold"
                        >
                          <option value="nao">NÃO</option>
                          <option value="sim">SIM</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* Acesso ao Sistema */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Acesso ao Sistema
                  </label>
                  <select
                    value={hasSystemAccess ? 'sim' : 'nao'}
                    onChange={(e) => setHasSystemAccess(e.target.value === 'sim')}
                    disabled={isPlantaoEscalaOnlyManager}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <option value="sim">Sim (Ativo)</option>
                    <option value="nao">Não (Bloqueado)</option>
                  </select>
                </div>

                {/* Lotação: Departamento e Unidade (Oculto para Explosivista, Administrativo e Gestor de Plantão) */}
                {isRestrictedRegistrar || isPlantaoEscalaOnlyManager ? (
                  <div className="md:col-span-2 p-3.5 bg-slate-950/80 border border-slate-800 rounded-xl space-y-1">
                    <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider block">
                      Lotação do Policial (Departamento e Unidade)
                    </span>
                    <p className="text-xs text-amber-400 font-semibold flex items-center gap-1.5">
                      <Building className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>
                        {departments.find(d => d.id === currentUser.departmentId)?.name || 'Departamento'} • {units.find(u => u.id === currentUser.unitId)?.name || 'Unidade'}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Usuários cadastrados por seu perfil herdam obrigatoriamente a mesma lotação de sua unidade. Apenas consultas em armas e munições serão permitidas.
                    </p>
                  </div>
                ) : (
                  <div className="sm:col-span-2 bg-slate-950/50 border border-slate-800 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Building className="w-3.5 h-3.5" />
                        <span>Lotação Organizacional</span>
                      </span>
                      {formTargetDept && (
                        <span className="text-[10px] text-slate-400">
                          Estrutura: <strong className="text-slate-200">{formDeptStructure === 'REGIONAL' ? 'Regional' : formDeptStructure === 'DIVISAO' ? 'Divisão' : formDeptStructure === 'COORDENACAO' ? 'Coordenação' : 'Padrão'}</strong>
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Departamento */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                          Departamento
                        </label>
                        <select
                          value={deptId}
                          onChange={(e) => {
                            const nextDeptId = e.target.value;
                            setDeptId(nextDeptId);
                            const nextDeptObj = departments.find(d => d.id === nextDeptId);
                            const nextStruct = nextDeptObj && isAcadepolDepartmentObj(nextDeptObj)
                              ? 'PADRAO'
                              : (nextDeptObj?.tipoEstrutura || 'PADRAO');
                            const depUnits = units.filter(u => u.departmentId === nextDeptId);
                            if (nextStruct === 'COORDENACAO') {
                              const firstCoord = depUnits.find(u => u.tipoUnidade === 'COORDENACAO');
                              const firstSedeCoord = depUnits.find(u => u.tipoUnidade === 'SEDE_COORDENADORIA');
                              if (firstSedeCoord) {
                                setNivelVinculo('SEDE_COORDENADORIA');
                                setUnitId(firstSedeCoord.id);
                                setSelectedSubdivisionId(firstSedeCoord.id);
                                pruneCatHabilitacoesByUnit(firstSedeCoord.id, firstSedeCoord, nextDeptObj);
                              } else if (firstCoord) {
                                setNivelVinculo('COORDENACAO');
                                setUnitId(firstCoord.id);
                                setSelectedSubdivisionId(firstCoord.parentUnitId || '');
                                pruneCatHabilitacoesByUnit(firstCoord.id, firstCoord, nextDeptObj);
                              } else {
                                setNivelVinculo('SEDE_COORDENADORIA');
                                setUnitId('');
                                setSelectedSubdivisionId('');
                                pruneCatHabilitacoesByUnit('', null, nextDeptObj);
                              }
                            } else if (nextStruct === 'REGIONAL' || nextStruct === 'DIVISAO') {
                              const firstSub = depUnits.find(u => u.tipoUnidade === nextStruct);
                              const firstChild = firstSub ? depUnits.find(u => u.parentUnitId === firstSub.id) : depUnits.find(u => !u.tipoUnidade || u.tipoUnidade === 'UNIDADE');
                              if (firstChild) {
                                setNivelVinculo('UNIDADE');
                                setSelectedSubdivisionId(firstChild.parentUnitId || firstSub?.id || '');
                                setUnitId(firstChild.id);
                                pruneCatHabilitacoesByUnit(firstChild.id, firstChild, nextDeptObj);
                              } else if (firstSub) {
                                setNivelVinculo(nextStruct);
                                setSelectedSubdivisionId(firstSub.id);
                                setUnitId(firstSub.id);
                                pruneCatHabilitacoesByUnit(firstSub.id, firstSub, nextDeptObj);
                              } else {
                                setNivelVinculo('DEPARTAMENTO');
                                setSelectedSubdivisionId('');
                                setUnitId('');
                                pruneCatHabilitacoesByUnit('', null, nextDeptObj);
                              }
                            } else {
                              const firstUnit = depUnits.find(u => !u.tipoUnidade || u.tipoUnidade === 'UNIDADE') || depUnits[0];
                              setNivelVinculo(firstUnit ? (firstUnit.tipoUnidade || 'UNIDADE') : 'DEPARTAMENTO');
                              setSelectedSubdivisionId('');
                              setUnitId(firstUnit?.id || '');
                              pruneCatHabilitacoesByUnit(firstUnit?.id || '', firstUnit || null, nextDeptObj);
                            }
                          }}
                          disabled={!isGeral}
                          className={`w-full border rounded-xl px-3.5 py-2 text-sm ${
                            !isGeral
                              ? 'bg-slate-950/60 border-slate-800 text-slate-400 cursor-not-allowed'
                              : 'bg-slate-950 border-slate-700 text-slate-100'
                          }`}
                        >
                          {departments.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Nível de Vínculo */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                          Vincular Policial a
                        </label>
                        <select
                          value={nivelVinculo}
                          onChange={(e) => {
                            const nextLevel = e.target.value as UserOrgBindingLevel;
                            setNivelVinculo(nextLevel);
                            if (nextLevel === 'DEPARTAMENTO') {
                              setSelectedSubdivisionId('');
                              const sedeId = formDeptSedeNode?.id || '';
                              setUnitId(sedeId);
                              pruneCatHabilitacoesByUnit(sedeId, formDeptSedeNode || null, formTargetDept);
                            } else if (nextLevel === 'REGIONAL') {
                              const first = formRegionais[0];
                              setSelectedSubdivisionId(first?.id || '');
                              setUnitId(first?.id || '');
                              pruneCatHabilitacoesByUnit(first?.id || '', first || null, formTargetDept);
                            } else if (nextLevel === 'DIVISAO') {
                              const first = formDivisoes[0];
                              setSelectedSubdivisionId(first?.id || '');
                              setUnitId(first?.id || '');
                              pruneCatHabilitacoesByUnit(first?.id || '', first || null, formTargetDept);
                            } else if (nextLevel === 'SEDE_COORDENADORIA') {
                              const first = formSedesCoordenadoria[0];
                              setSelectedSubdivisionId(first?.id || '');
                              setUnitId(first?.id || '');
                              pruneCatHabilitacoesByUnit(first?.id || '', first || null, formTargetDept);
                            } else if (nextLevel === 'COORDENACAO') {
                              const first = formCoordenacoes[0];
                              setSelectedSubdivisionId(first?.parentUnitId || '');
                              setUnitId(first?.id || '');
                              pruneCatHabilitacoesByUnit(first?.id || '', first || null, formTargetDept);
                            } else {
                              // UNIDADE
                              const firstSub = formSubdivisions[0];
                              const subId = firstSub?.id || '';
                              setSelectedSubdivisionId(subId);
                              const candidates = subId
                                ? formAllRegularUnits.filter(u => u.parentUnitId === subId)
                                : formAllRegularUnits;
                              const firstUnit = candidates[0] || formAllRegularUnits[0];
                              setUnitId(firstUnit?.id || '');
                              pruneCatHabilitacoesByUnit(firstUnit?.id || '', firstUnit || null, formTargetDept);
                            }
                          }}
                          className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                        >
                          {allowedBindingLevelsForForm.map(opt => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Destino conforme Nível de Vínculo */}
                      {nivelVinculo === 'DEPARTAMENTO' ? (
                        <div className="sm:col-span-2 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3.5 py-2.5 flex items-center gap-2">
                          <Check className="w-4 h-4 shrink-0" />
                          <span>
                            Policial vinculado diretamente ao departamento <strong>{formTargetDept?.name || 'selecionado'}</strong>.
                          </span>
                        </div>
                      ) : nivelVinculo === 'REGIONAL' ||
                        nivelVinculo === 'DIVISAO' ||
                        nivelVinculo === 'SEDE_COORDENADORIA' ||
                        nivelVinculo === 'COORDENACAO' ? (
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                            {getUnitOrgTypeLabel(nivelVinculo)}
                          </label>
                          <select
                            value={unitId}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              setUnitId(nextId);
                              const nextObj = availableUnitsForForm.find(u => u.id === nextId);
                              pruneCatHabilitacoesByUnit(nextId, nextObj || null, formTargetDept);
                            }}
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                          >
                            <option value="">Selecione...</option>
                            {(nivelVinculo === 'REGIONAL'
                              ? formRegionais
                              : nivelVinculo === 'DIVISAO'
                                ? formDivisoes
                                : nivelVinculo === 'SEDE_COORDENADORIA'
                                  ? formSedesCoordenadoria
                                  : formCoordenacoes
                            ).map((u) => (
                              <option key={u.id} value={u.id}>
                                {getUnitDisplayName(u)}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <>
                          {(formDeptStructure === 'REGIONAL' || formDeptStructure === 'DIVISAO') && (
                            <div>
                              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                                {formDeptStructure === 'REGIONAL' ? 'Regional' : 'Divisão'}
                              </label>
                              <select
                                value={selectedSubdivisionId}
                                onChange={(e) => {
                                  const nextSubId = e.target.value;
                                  setSelectedSubdivisionId(nextSubId);
                                  const nextChildren = nextSubId
                                    ? formAllRegularUnits.filter(u => u.parentUnitId === nextSubId)
                                    : formAllRegularUnits;
                                  const firstChild = nextChildren[0];
                                  setUnitId(firstChild?.id || '');
                                  pruneCatHabilitacoesByUnit(firstChild?.id || '', firstChild || null, formTargetDept);
                                }}
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                              >
                                <option value="">Todas ({formDeptStructure === 'REGIONAL' ? 'Regionais' : 'Divisões'})</option>
                                {formSubdivisions.map(sub => (
                                  <option key={sub.id} value={sub.id}>
                                    {getUnitDisplayName(sub)}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          <div className={(formDeptStructure === 'REGIONAL' || formDeptStructure === 'DIVISAO') ? '' : 'sm:col-span-2'}>
                            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                              Unidade
                            </label>
                            <select
                              value={unitId}
                              onChange={(e) => {
                                const nextUnitId = e.target.value;
                                setUnitId(nextUnitId);
                                const nextUnitObj = units.find(u => u.id === nextUnitId);
                                pruneCatHabilitacoesByUnit(nextUnitId, nextUnitObj || null, formTargetDept);
                              }}
                              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                            >
                              <option value="">Selecione a Unidade...</option>
                              {formFilteredChildUnits.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {getUnitDisplayName(u)}
                                </option>
                              ))}
                            </select>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Ocupação Estratégica (opcional — filtrada conforme estrutura do departamento, cargo e nível de vínculo) */}
                {(() => {
                  const effectiveStruct = isRestrictedRegistrar
                    ? (() => {
                        const d = departments.find(dep => dep.id === currentUser.departmentId);
                        return d && isAcadepolDepartmentObj(d) ? 'PADRAO' : (d?.tipoEstrutura || 'PADRAO');
                      })()
                    : formDeptStructure;
                  const effectiveNivel: UserOrgBindingLevel = isRestrictedRegistrar
                    ? (currentUser.nivelVinculo || units.find(u => u.id === currentUser.unitId)?.tipoUnidade || 'UNIDADE')
                    : nivelVinculo;
                  const allowedOcupacoes = getAllowedOcupacoesEstrategicas(effectiveStruct, cargo, effectiveNivel);
                  const activeOcupacaoValue =
                    ocupacaoEstrategica && allowedOcupacoes.includes(ocupacaoEstrategica)
                      ? ocupacaoEstrategica
                      : '';
                  return (
                    <div className="sm:col-span-2 bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                          Ocupação Estratégica (Opcional)
                        </label>
                        <span className="text-[10px] text-slate-400">
                          {allowedOcupacoes.length > 0
                            ? `${allowedOcupacoes.length} opção(ões) disponível(is) para ${cargo} • ${getUnitOrgTypeLabel(effectiveNivel)}`
                            : `Nenhuma ocupação disponível para ${cargo} neste nível`}
                        </span>
                      </div>
                      <select
                        value={activeOcupacaoValue}
                        onChange={(e) => setOcupacaoEstrategica(e.target.value as OcupacaoEstrategica | '')}
                        disabled={allowedOcupacoes.length === 0}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-50"
                      >
                        <option value="">Nenhuma (padrão — sem ocupação estratégica)</option>
                        {allowedOcupacoes.map((oc) => (
                          <option key={oc} value={oc}>
                            {oc}
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-slate-400">
                        Cargos de chefia/coordenação/inspeção/titularidade admitem apenas 1 ocupante por departamento ou unidade. Chefe de Equipe e 2º Chefe de Equipe estão liberados para usuários de qualquer departamento, unidade, regional, divisão ou coordenação e permitem múltiplos ocupantes.
                      </p>
                    </div>
                  );
                })()}

                {/* Número de Operador — Exclusivo Unidade CORE (2 dígitos numéricos) */}
                {isFormUnitCore && (
                  <div className="sm:col-span-2 bg-amber-500/5 border border-amber-500/30 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <label className="block text-xs font-bold text-amber-300 uppercase tracking-wider">
                        Número de Operador (Unidade CORE)
                      </label>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Identificador numérico de 2 dígitos do operador da CORE (ex.: 01, 14, 99).
                      </p>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={numeroOperador}
                      onChange={(e) => setNumeroOperador(e.target.value.replace(/\D/g, '').slice(0, 2))}
                      maxLength={2}
                      placeholder="00"
                      className="w-28 bg-slate-950 border border-amber-500/40 rounded-xl px-3.5 py-2 text-center font-mono text-base font-black text-amber-300 tracking-widest focus:outline-none focus:border-amber-400"
                    />
                  </div>
                )}

                {/* Configuração Operacional — Unidade com Aeronaves (Múltiplas Funções e Aeronaves por Função) */}
                {isFormUnitCat && (
                  <div className="sm:col-span-2 bg-sky-500/5 border border-sky-500/30 rounded-xl p-4 space-y-3">
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <Plane className="w-4 h-4 text-sky-400 shrink-0" />
                        <span className="text-xs font-bold text-sky-300 uppercase tracking-wider">
                          Vinculação Operacional — Habilitações por Aeronave ({formEffectiveUnit ? getUnitDisplayName(formEffectiveUnit) : 'Aeronaves'})
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Marque uma ou mais funções abaixo (Piloto, Copiloto e/ou Tripulante) e vincule, de forma independente, as aeronaves em que o policial é habilitado para cada função.
                      </p>
                    </div>

                    {catUnitAeronaves.length === 0 && (
                      <p className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
                        Nenhuma aeronave cadastrada neste local ainda. Usuários Armeiro ou Administrador podem cadastrá-las em <strong>Departamentos e Unidades</strong>.
                      </p>
                    )}

                    <div className="space-y-2.5">
                      {CAT_FUNCOES_USUARIO.map(funcao => {
                        const entry = catHabilitacoesMap[funcao];
                        const isEnabled = Boolean(entry?.enabled);
                        const selectedIds = entry?.aeronaveIds || [];
                        const remainingAeronaves = catUnitAeronaves.filter(
                          a => !selectedIds.includes(a.id)
                        );
                        const funcaoLabel = getCatFuncaoDisplayLabel(funcao);

                        return (
                          <div
                            key={funcao}
                            className={`rounded-xl border p-3 transition ${
                              isEnabled
                                ? 'bg-slate-950/90 border-sky-500/50'
                                : 'bg-slate-950/40 border-slate-800'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="flex items-center space-x-2.5 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={isEnabled}
                                  onChange={() => toggleCatFuncaoEnabled(funcao)}
                                  className="w-4 h-4 rounded border-slate-600 text-sky-500 focus:ring-sky-500/30 bg-slate-900"
                                />
                                <span
                                  className={`text-xs font-bold uppercase tracking-wider ${
                                    isEnabled ? 'text-sky-200' : 'text-slate-400'
                                  }`}
                                >
                                  {funcaoLabel}
                                </span>
                              </label>

                              <div className="flex items-center gap-2">
                                {isEnabled && (
                                  <span className="text-[11px] font-semibold text-cyan-300">
                                    {selectedIds.length} aeronave(s)
                                  </span>
                                )}
                                {isEnabled && catUnitAeronaves.length > 1 && (
                                  <>
                                    {selectedIds.length < catUnitAeronaves.length && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setAllCatAeronavesForFuncao(
                                            funcao,
                                            catUnitAeronaves.map(a => a.id)
                                          )
                                        }
                                        className="text-[10px] font-semibold text-sky-400 hover:text-sky-300 underline"
                                      >
                                        Todas
                                      </button>
                                    )}
                                    {selectedIds.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => setAllCatAeronavesForFuncao(funcao, [])}
                                        className="text-[10px] font-semibold text-slate-400 hover:text-slate-200 underline"
                                      >
                                        Limpar
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>

                            {isEnabled && catUnitAeronaves.length > 0 && (
                              <div className="mt-3 pt-2.5 border-t border-slate-800/80 space-y-2.5">
                                {remainingAeronaves.length > 0 && (
                                  <select
                                    value=""
                                    onChange={(e) => addCatAeronaveForFuncao(funcao, e.target.value)}
                                    className="w-full bg-slate-900 border border-sky-500/30 rounded-lg px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
                                  >
                                    <option value="">
                                      + Adicionar aeronave como {getCatFuncaoShortLabel(funcao)}...
                                    </option>
                                    {remainingAeronaves.map(a => (
                                      <option key={a.id} value={a.id}>
                                        {a.tipo} • {a.prefixo} — {a.descricao}
                                      </option>
                                    ))}
                                  </select>
                                )}

                                <div className="flex flex-wrap gap-1.5">
                                  {catUnitAeronaves.map(a => {
                                    const isChecked = selectedIds.includes(a.id);
                                    return (
                                      <button
                                        key={a.id}
                                        type="button"
                                        onClick={() => toggleCatAeronaveForFuncao(funcao, a.id)}
                                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition flex items-center space-x-1.5 ${
                                          isChecked
                                            ? 'bg-sky-500/20 border-sky-400 text-sky-200 shadow-sm'
                                            : 'bg-slate-900/70 border-slate-700 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                                        }`}
                                      >
                                        <span
                                          className={`w-3.5 h-3.5 rounded flex items-center justify-center border text-[10px] ${
                                            isChecked
                                              ? 'bg-sky-500 border-sky-400 text-slate-950'
                                              : 'border-slate-600'
                                          }`}
                                        >
                                          {isChecked && <Check className="w-2.5 h-2.5" />}
                                        </span>
                                        <span className="font-mono font-bold">{a.prefixo}</span>
                                        <span className="text-[10px] opacity-80">({a.tipo})</span>
                                        <span className="text-[11px] truncate max-w-[150px] opacity-90">
                                          — {a.descricao}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>

                                {selectedIds.length === 0 && (
                                  <p className="text-[11px] text-amber-300/90">
                                    Selecione ao menos 1 aeronave para habilitar o policial como {funcaoLabel}.
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Professor da Academia */}
                {canManageTeachers && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-amber-400 uppercase tracking-wider mb-1 flex items-center space-x-1">
                        <GraduationCap className="w-3.5 h-3.5" />
                        <span>Professor da Academia?</span>
                      </label>
                      <select
                        value={isTeacher ? 'sim' : 'nao'}
                        onChange={(e) => setIsTeacher(e.target.value === 'sim')}
                        className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-semibold"
                      >
                        <option value="nao">Não</option>
                        <option value="sim">Sim (Professor)</option>
                      </select>
                    </div>

                    {isTeacher && (
                      <>
                        <div className="md:col-span-2">
                          <label className="block text-xs font-semibold text-amber-400 uppercase tracking-wider mb-1.5">
                            Matéria(s) Lecionada(s) — Pode selecionar mais de uma
                          </label>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {([
                              { code: 'MEAF' as const, label: 'MEAF (Armas de Fogo)' },
                              { code: 'TAP' as const, label: 'TAP (Ações Policiais)' },
                              { code: 'DP' as const, label: 'DP (Defesa Pessoal)' }
                            ]).map((item) => {
                              const checked = teacherSubjects.includes(item.code);
                              return (
                                <label
                                  key={item.code}
                                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition ${
                                    checked
                                      ? 'bg-amber-500/15 border-amber-500 text-amber-200'
                                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => {
                                      setTeacherSubjects((prev) => {
                                        const next = prev.includes(item.code)
                                          ? prev.filter((s) => s !== item.code)
                                          : [...prev, item.code];
                                        const finalList = next.length > 0 ? next : [item.code];
                                        setTeacherSubject(finalList[0]);
                                        return finalList;
                                      });
                                    }}
                                    className="rounded border-slate-600 bg-slate-900 text-amber-500 focus:ring-amber-500"
                                  />
                                  <span>{item.label}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-amber-400 uppercase tracking-wider mb-1">
                            Sigla do Professor
                          </label>
                          <input
                            type="text"
                            value={professorSigla}
                            onChange={(e) => setProfessorSigla(e.target.value)}
                            placeholder="Ex: SILVA / MEAF"
                            className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-semibold uppercase"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-amber-400 uppercase tracking-wider mb-1">
                            Numérica do Professor (01, 02, 03)
                          </label>
                          <select
                            value={teacherLevel}
                            onChange={(e) => setTeacherLevel(e.target.value as TeacherLevel)}
                            disabled={!canEditTeacherLevel}
                            className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-mono font-bold disabled:opacity-60 disabled:cursor-not-allowed"
                          >
                            <option value="01">01 — Pode assumir postos 01, 02, 03 e 04</option>
                            <option value="02">02 — Pode assumir postos 02, 03 e 04</option>
                            <option value="03">03 — Pode assumir postos 03 e 04 (Padrão)</option>
                          </select>
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-xs font-semibold text-amber-400 uppercase tracking-wider mb-1">
                            Lotação do Professor (RMBH ou Interior)
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            {(['RMBH', 'Interior'] as ProfessorLotacao[]).map((loc) => (
                              <button
                                key={loc}
                                type="button"
                                onClick={() => setProfessorLotacao(loc)}
                                className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                                  professorLotacao === loc
                                    ? loc === 'RMBH'
                                      ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                                      : 'bg-violet-500/20 border-violet-400 text-violet-200'
                                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                                }`}
                              >
                                <MapPin className="w-3.5 h-3.5" />
                                <span>{loc}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      </>
                    )}
                  </>
                )}

                {/* Coordenação de Curso e Gestão de Cursos da Academia de Polícia */}
                {hasAnyAcademyPermissionUI && (
                  <div className="md:col-span-2 border border-slate-800 bg-slate-950/60 rounded-xl p-4 space-y-3">
                    <div className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center space-x-1.5">
                      <GraduationCap className="w-4 h-4" />
                      <span>Coordenação e Gestão de Cursos (Academia de Polícia)</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {canAssignCourseCoordinator && (
                        <>
                          <div>
                            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                              Coordenação de curso?
                            </label>
                            <select
                              value={isCourseCoordinator ? 'sim' : 'nao'}
                              onChange={(e) => setIsCourseCoordinator(e.target.value === 'sim')}
                              className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-semibold"
                            >
                              <option value="nao">Não</option>
                              <option value="sim">Sim</option>
                            </select>
                          </div>

                          {isCourseCoordinator && (
                            <div>
                              <label className="block text-xs font-semibold text-amber-400 uppercase tracking-wider mb-1">
                                Matéria da Academia de Polícia
                              </label>
                              <select
                                value={coordinatorSubject}
                                onChange={(e) => setCoordinatorSubject(e.target.value as 'MEAF' | 'TAP' | 'DP')}
                                className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-semibold"
                              >
                                <option value="MEAF">MEAF</option>
                                <option value="TAP">TAP</option>
                                <option value="DP">DP</option>
                              </select>
                            </div>
                          )}
                        </>
                      )}

                      {canAssignManageFormacao && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                            Pode gerir cursos de formações?
                          </label>
                          <select
                            value={canManageFormacaoCourses ? 'sim' : 'nao'}
                            onChange={(e) => setCanManageFormacaoCourses(e.target.value === 'sim')}
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-semibold"
                          >
                            <option value="nao">Não</option>
                            <option value="sim">Sim</option>
                          </select>
                        </div>
                      )}

                      {canAssignManageContinuado && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                            Pode Gerir cursos de atividade continuada?
                          </label>
                          <select
                            value={canManageContinuadoCourses ? 'sim' : 'nao'}
                            onChange={(e) => setCanManageContinuadoCourses(e.target.value === 'sim')}
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-semibold"
                          >
                            <option value="nao">Não</option>
                            <option value="sim">Sim</option>
                          </select>
                        </div>
                      )}

                      {canAssignCreateCourses && (
                        <div className="md:col-span-2">
                          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                            Pode Criar cursos de atividade continuada e Cursos de formação?
                          </label>
                          <select
                            value={canCreateAcademyCourses ? 'sim' : 'nao'}
                            onChange={(e) => setCanCreateAcademyCourses(e.target.value === 'sim')}
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-semibold"
                          >
                            <option value="nao">Não</option>
                            <option value="sim">Sim</option>
                          </select>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Permissões Especiais de Manuseio com Armas e Munições (Ocultas quando o usuário não possui o privilégio ou for Explosivista/Administrativo) */}
                {canGrantWeaponAmmoHandling && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                        Pode Movimentar Munições?
                      </label>
                      <select
                        value={canMoveAmmo ? 'sim' : 'nao'}
                        onChange={(e) => setCanMoveAmmo(e.target.value === 'sim')}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                      >
                        <option value="nao">Não (Apenas Consulta)</option>
                        <option value="sim">Sim (Movimentar/Manusear)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                        Pode Movimentar Armas?
                      </label>
                      <select
                        value={canMoveWeapons ? 'sim' : 'nao'}
                        onChange={(e) => setCanMoveWeapons(e.target.value === 'sim')}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100"
                      >
                        <option value="nao">Não (Apenas Consulta)</option>
                        <option value="sim">Sim (Movimentar/Manusear)</option>
                      </select>
                    </div>
                  </>
                )}

                {/* Abrangência de Movimentação e Gestão */}
                <div className="md:col-span-2 bg-amber-950/20 border border-amber-800/40 p-3.5 rounded-xl">
                  <label className="block text-xs font-bold text-amber-400 uppercase tracking-wider mb-1">
                    Abrangência de Movimentação e Gestão
                  </label>
                  <select
                    value={managementScope}
                    onChange={(e) => setManagementScope(e.target.value as 'department' | 'unit')}
                    disabled={isPlantaoEscalaOnlyManager}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-medium focus:border-amber-500 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <option value="department">Departamento e todas as unidades do departamento vinculado</option>
                    <option value="unit">Apenas a unidade específica que está vinculado</option>
                  </select>
                  <p className="text-[10px] text-slate-400 mt-1">
                    Determina se o policial/usuário possui abrangência para gerenciar e movimentar em todo o departamento ou restrito à sua unidade vinculada.
                  </p>
                </div>

                {/* Permissão: Gerenciar POPs (somente Geral ou Inspetor pode habilitar/desabilitar) */}
                {(() => {
                  const canTogglePopPerm = canUserGrantGerenciarPops(currentUser);
                  return (
                    <div className="md:col-span-2 bg-cyan-950/20 border border-cyan-800/40 p-3.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <label className="block text-xs font-bold text-cyan-300 uppercase tracking-wider">
                          Permissão Operacional: Gerenciar POPs
                        </label>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Autoriza criar POPs de Gerência, visualizar POPs de Gerência destinados ao departamento e gerar POPs de Apoio para designar unidades participantes.
                        </p>
                        {!canTogglePopPerm && (
                          <p className="text-[10px] text-amber-300/90 mt-1">
                            Somente usuários com perfil Geral ou ocupação estratégica de Inspetor podem alterar esta permissão.
                          </p>
                        )}
                      </div>
                      <select
                        value={gerenciarPops ? 'sim' : 'nao'}
                        onChange={(e) => setGerenciarPops(e.target.value === 'sim')}
                        disabled={!canTogglePopPerm}
                        className="bg-slate-950 border border-cyan-500/40 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-100 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <option value="nao">Não</option>
                        <option value="sim">Sim (Gerenciar POPs)</option>
                      </select>
                    </div>
                  );
                })()}

                {/* Permissão: Gerenciar equipes de plantão e escala de plantão */}
                {(() => {
                  const canTogglePlantaoPerm = canUserGrantGerenciarPlantaoEscala(currentUser);
                  return (
                    <div className="md:col-span-2 bg-amber-950/20 border border-amber-700/40 p-3.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <label className="block text-xs font-bold text-amber-300 uppercase tracking-wider">
                          Gerenciar equipes de plantão e escala de plantão
                        </label>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Autoriza acessar o módulo Usuários com as equipes ou setores que concorrem à escala de plantão da unidade (podendo editar dados dos integrantes), acessar a Gerência de Plantões e visualizar o Relatório de Plantão de todas as equipes.
                        </p>
                        {!canTogglePlantaoPerm && (
                          <p className="text-[10px] text-amber-300/90 mt-1">
                            Somente perfis Geral, Administrador ou Armeiro podem alterar esta permissão.
                          </p>
                        )}
                      </div>
                      <select
                        value={gerenciarPlantaoEscala ? 'sim' : 'nao'}
                        onChange={(e) => setGerenciarPlantaoEscala(e.target.value === 'sim')}
                        disabled={!canTogglePlantaoPerm}
                        className="bg-slate-950 border border-amber-500/40 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-100 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <option value="nao">Não</option>
                        <option value="sim">Sim (Gerenciar Plantão e Escala)</option>
                      </select>
                    </div>
                  );
                })()}

                {/* Resetar Senha (Geral, Administrador ou Armeiro) */}
                {canResetPassword && editingUser && (
                  <div className="md:col-span-2 bg-slate-950/80 border border-slate-800 p-3.5 rounded-xl flex items-center justify-between">
                    <div>
                      <span className="text-xs font-bold text-amber-400 block flex items-center space-x-1.5">
                        <KeyRound className="w-4 h-4 text-amber-400" />
                        <span>Resetar Senha do Policial</span>
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Redefine a senha do policial para o número do MASP. No próximo acesso, o policial será direcionado obrigatoriamente para a página de primeiro acesso para cadastrar uma nova senha (mínimo 6 dígitos).
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetPassword}
                      className="bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 px-3.5 py-2 rounded-xl text-xs font-bold transition shrink-0 ml-4 flex items-center space-x-1.5"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Resetar Senha</span>
                    </button>
                  </div>
                )}

              </div>

              {/* Course Assignment Section */}
              <div className="pt-4 border-t border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center space-x-1.5">
                    <GraduationCap className="w-4 h-4" />
                    <span>Cursos do Policial</span>
                  </label>

                  <select
                    onChange={(e) => {
                      handleAddCourseToUser(e.target.value);
                      e.target.value = '';
                    }}
                    className="bg-slate-950 border border-slate-700 rounded-lg text-xs text-slate-200 px-3 py-1"
                  >
                    <option value="">+ Adicionar Curso</option>
                    {courses.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  {userCourses.length === 0 ? (
                    <p className="text-xs text-slate-500 italic">Nenhum curso associado a este policial.</p>
                  ) : (
                    userCourses.map((uc) => {
                      const cObj = courses.find(c => c.id === uc.courseId);
                      const expired = isCourseExpired(uc.completionDate);

                      return (
                        <div key={uc.courseId} className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center justify-between text-xs">
                          <div>
                            <span className="font-bold text-slate-200">{cObj ? cObj.name : uc.courseId}</span>
                            <span className="block text-[10px] text-slate-400">
                              Modelos: {cObj?.allowedModels.join(', ')} • Calibres: {cObj?.allowedCalibers.join(', ')}
                            </span>
                          </div>

                          <div className="flex items-center space-x-3">
                            <div className="flex items-center space-x-1">
                              <span className="text-[10px] text-slate-400">Data do Curso:</span>
                              <input
                                type="date"
                                value={uc.completionDate}
                                onChange={(e) => handleUpdateCourseDate(uc.courseId, e.target.value)}
                                className={`border rounded px-2 py-1 text-xs font-mono font-bold ${
                                  expired
                                    ? 'bg-red-600 text-white border-red-500'
                                    : 'bg-slate-900 border-slate-700 text-amber-400'
                                }`}
                              />
                            </div>

                            <button
                              type="button"
                              onClick={() => handleRemoveCourseFromUser(uc.courseId)}
                              className="text-red-400 hover:text-red-300 font-bold"
                            >
                              &times;
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Afastamento das Funções (direto no cadastro do usuário) */}
              {canEditUsersInUnit && (
                <div className="bg-slate-950/70 border border-rose-500/30 rounded-xl p-4 space-y-3">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={userModalAfastado}
                      onChange={(e) => setUserModalAfastado(e.target.checked)}
                      className="w-4 h-4 accent-rose-500 rounded"
                    />
                    <span className="text-xs font-bold text-rose-300 uppercase tracking-wider">
                      Usuário afastado das funções
                    </span>
                  </label>

                  {userModalAfastado && (
                    <div className="space-y-3 pt-1">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-semibold text-slate-300 uppercase">
                            Motivo do Afastamento *
                          </label>
                          <span className="text-[10px] font-mono text-slate-400">
                            {userModalAfastMotivo.length}/200
                          </span>
                        </div>
                        <textarea
                          rows={2}
                          maxLength={200}
                          required
                          value={userModalAfastMotivo}
                          onChange={(e) => setUserModalAfastMotivo(e.target.value.slice(0, 200))}
                          placeholder="Informe o motivo do afastamento (até 200 caracteres)..."
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-rose-500 resize-none"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2">
                        <span className="text-xs font-semibold text-amber-200">
                          Mesmo afastado, poderá participar do plantão patrimonial?
                        </span>
                        <div className="inline-flex rounded-lg bg-slate-950 border border-slate-700 p-0.5">
                          <button
                            type="button"
                            onClick={() => setUserModalAfastPodePatrimonial(true)}
                            className={`px-3 py-1 rounded text-xs font-bold transition ${
                              userModalAfastPodePatrimonial
                                ? 'bg-emerald-600 text-white'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Sim
                          </button>
                          <button
                            type="button"
                            onClick={() => setUserModalAfastPodePatrimonial(false)}
                            className={`px-3 py-1 rounded text-xs font-bold transition ${
                              !userModalAfastPodePatrimonial
                                ? 'bg-rose-600 text-white'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Não
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="pt-4 border-t border-slate-800 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setShowUserModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-5 py-2.5 rounded-xl shadow"
                >
                  Salvar Policial
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Course Management Modal */}
      {showCourseManagementModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-2xl shadow-2xl my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-lg font-bold text-slate-100 flex items-center space-x-2">
                <GraduationCap className="w-5 h-5 text-amber-400" />
                <span>Cadastro e Gestão de Cursos</span>
              </h3>
              <button
                onClick={() => setShowCourseManagementModal(false)}
                className="text-slate-400 hover:text-slate-200 font-bold"
              >
                &times;
              </button>
            </div>

            <p className="text-xs text-slate-400 mt-2">
              Defina os cursos e quais modelos de armas e calibres cada curso abrange.
            </p>

            {/* List of existing courses */}
            <div className="space-y-3 mt-4 max-h-60 overflow-y-auto">
              {courses.map((course) => (
                <div key={course.id} className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex items-start justify-between">
                  <div>
                    <h4 className="font-bold text-amber-400 text-sm">{course.name}</h4>
                    <p className="text-xs text-slate-300 mt-1">
                      <strong>Modelos abrangidos:</strong> {course.allowedModels.join(', ')}
                    </p>
                    <p className="text-xs text-slate-300 mt-0.5">
                      <strong>Calibres abrangidos:</strong> {course.allowedCalibers.join(', ')}
                    </p>
                  </div>
                  {isGeral && (
                    <button
                      onClick={() => {
                        setDeleteTargetUser({ type: 'course', id: course.id, name: `o curso "${course.name}"` });
                      }}
                      className="p-1.5 text-slate-400 hover:text-red-400 rounded transition"
                      title="Excluir Curso"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Add New Course Toggle */}
            {!showCourseAddForm ? (
              <div className="mt-4 pt-4 border-t border-slate-800 flex justify-end">
                <button
                  onClick={() => setShowCourseAddForm(true)}
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-4 py-2 rounded-xl flex items-center space-x-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Cadastrar Novo Curso</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleCreateCourse} className="mt-4 pt-4 border-t border-slate-800 space-y-4 bg-slate-950/60 p-4 rounded-xl border">
                <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Novo Curso</h4>
                
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">Nome do Curso (Cursos de Habilitação)</label>
                  <input
                    type="text"
                    list="userCoursesDatalist"
                    value={newCourseName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewCourseName(val);
                      const matched = courses.find(c => c.name.toLowerCase() === val.trim().toLowerCase());
                      if (matched) {
                        if (matched.allowedModels && matched.allowedModels.length > 0) {
                          setSelectedModels(matched.allowedModels);
                        }
                        if (matched.allowedCalibers && matched.allowedCalibers.length > 0) {
                          setSelectedCalibers(matched.allowedCalibers);
                        }
                      }
                    }}
                    placeholder="Ex: Operador de fuzil"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-100"
                    required
                  />
                  <datalist id="userCoursesDatalist">
                    {courses.map(c => (
                      <option key={c.id} value={c.name} />
                    ))}
                  </datalist>

                  {(() => {
                    const matched = courses.find(c => c.name.toLowerCase() === newCourseName.trim().toLowerCase());
                    if (!matched) return null;
                    return (
                      <div className="bg-amber-950/40 border border-amber-500/40 p-2.5 rounded-xl text-xs space-y-1 mt-2">
                        <div className="font-bold text-amber-400">Dados Herdados do Curso de Habilitação</div>
                        <div className="text-slate-300">
                          <strong>Tipo/Modelos:</strong> {matched.allowedModels?.join(', ') || 'N/A'}
                        </div>
                        <div className="text-slate-300">
                          <strong>Quantidade de Tiros:</strong> <span className="text-amber-400 font-bold">{matched.shotsPerStudent || 50} tiros/aluno</span>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Select Models */}
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">
                    Modelos de Armas Abrangidos (Selecione múltiplos)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {availableModels.map((model) => {
                      const selected = selectedModels.includes(model);
                      return (
                        <button
                          key={model}
                          type="button"
                          onClick={() => {
                            if (selected) {
                              setSelectedModels(selectedModels.filter(m => m !== model));
                            } else {
                              setSelectedModels([...selectedModels, model]);
                            }
                          }}
                          className={`text-xs px-2.5 py-1 rounded-lg border font-mono ${
                            selected
                              ? 'bg-amber-500 text-slate-950 font-bold border-amber-400'
                              : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                          }`}
                        >
                          {model}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Select Calibers */}
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">
                    Calibres Abrangidos (Selecione múltiplos)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {availableCalibers.map((cal) => {
                      const selected = selectedCalibers.includes(cal);
                      return (
                        <button
                          key={cal}
                          type="button"
                          onClick={() => {
                            if (selected) {
                              setSelectedCalibers(selectedCalibers.filter(c => c !== cal));
                            } else {
                              setSelectedCalibers([...selectedCalibers, cal]);
                            }
                          }}
                          className={`text-xs px-2.5 py-1 rounded-lg border font-mono ${
                            selected
                              ? 'bg-amber-500 text-slate-950 font-bold border-amber-400'
                              : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                          }`}
                        >
                          {cal}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end space-x-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCourseAddForm(false)}
                    className="px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="bg-amber-500 text-slate-950 font-bold text-xs px-4 py-1.5 rounded-lg"
                  >
                    Salvar Curso
                  </button>
                </div>
              </form>
            )}

          </div>
        </div>
      )}

      {/* Promote Existing User to Teacher Modal */}
      {showPromoteTeacherModal && existingMaspUser && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4">
            <div className="flex items-center space-x-3 text-amber-400">
              <GraduationCap className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-bold text-slate-100">Policial Já Cadastrado</h3>
            </div>
            
            <p className="text-xs text-slate-300 leading-relaxed">
              O policial <strong className="text-amber-400">{existingMaspUser.name}</strong> (MASP: <span className="font-mono">{formatMasp(existingMaspUser.masp)}</span>) já está cadastrado no sistema.
            </p>
            <p className="text-xs text-slate-300 font-semibold">
              Deseja torná-lo professor da Academia de Polícia Civil?
            </p>

            <div className="space-y-2 pt-2 border-t border-slate-800">
              <label className="block text-xs font-semibold text-amber-400 uppercase tracking-wider">
                Informe a Matéria Leccionada
              </label>
              <select
                value={promoteSubject}
                onChange={(e) => setPromoteSubject(e.target.value as 'MEAF' | 'TAP' | 'DP')}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-100 font-semibold"
              >
                <option value="MEAF">MEAF (Manejo e Emprego de Armas de Fogo)</option>
                <option value="TAP">TAP (Técnicas de Ações Policiais)</option>
                <option value="DP">DP (Defesa Pessoal)</option>
              </select>
            </div>

            <div className="flex justify-end space-x-3 pt-4 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setShowPromoteTeacherModal(false);
                  setExistingMaspUser(null);
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200 transition"
              >
                Não (Cancelar)
              </button>
              <button
                type="button"
                onClick={handleConfirmPromoteTeacher}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-4 py-2 rounded-xl shadow transition"
              >
                Sim, Tornar Professor
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Confirmar Desvincular Usuário */}
      {unlinkTargetUser && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-orange-500/40 rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4">
            <div className="flex items-center space-x-3 text-orange-400">
              <div className="p-2 rounded-xl bg-orange-500/15 border border-orange-500/40">
                <Unlink className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-100">Desvincular Usuário</h3>
                <p className="text-[11px] text-orange-200/80">Mantém o cadastro no banco de dados sem unidade</p>
              </div>
            </div>

            <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
              <p>
                Confirma desvincular o policial{' '}
                <strong className="text-white">{unlinkTargetUser.name}</strong> (MASP:{' '}
                <span className="font-mono text-amber-300">{formatMasp(unlinkTargetUser.masp)}</span>)?
              </p>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-300 space-y-1">
                <div>
                  • O policial continuará cadastrado no banco de dados, porém sem unidade e sem departamento vinculados.
                </div>
                <div>
                  • Ao tentar acessar o sistema, verá o aviso:{' '}
                  <em className="text-amber-200">&ldquo;Usuário sem unidade, favor solicitar acesso junto a sua unidade.&rdquo;</em>
                </div>
                <div>
                  • Posteriormente, outra unidade poderá incluí-lo informando o MASP ao criar um usuário.
                </div>
              </div>
            </div>

            <div className="flex justify-end space-x-3 pt-3 border-t border-slate-800">
              <button
                type="button"
                disabled={unlinkingUser}
                onClick={() => setUnlinkTargetUser(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200 transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={unlinkingUser}
                onClick={handleConfirmUnlinkUser}
                className="bg-orange-500 hover:bg-orange-400 disabled:opacity-50 text-slate-950 font-black text-xs px-4 py-2 rounded-xl shadow transition inline-flex items-center gap-1.5"
              >
                <Unlink className="w-3.5 h-3.5" />
                <span>{unlinkingUser ? 'Desvinculando...' : 'Confirmar Desvinculação'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Excel Users Import Modal */}
      {showExcelImportModal && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-4xl shadow-2xl my-8 space-y-5 max-h-[92vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-800">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 rounded-xl">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-100">
                    Importar Tabela do Excel — Usuários
                  </h3>
                  <p className="text-xs text-slate-400">
                    Anexe uma planilha Excel (<span className="font-mono text-slate-300">.xlsx</span>, <span className="font-mono text-slate-300">.xls</span> ou <span className="font-mono text-slate-300">.csv</span>) contendo as colunas <strong>NOME</strong>, <strong>MASP</strong>, <strong>CARGO</strong> e <strong>UNIDADE</strong>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowExcelImportModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-lg transition"
                title="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Post-Save Completion Result View */}
            {excelImportResult ? (
              <div className="space-y-4">
                <div className="bg-emerald-950/60 border border-emerald-700/60 rounded-xl p-4 flex items-start space-x-3">
                  <div className="p-2 bg-emerald-500/20 rounded-lg text-emerald-400 shrink-0 mt-0.5">
                    <Check className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-emerald-200">
                      Gravação Concluída!
                    </h4>
                    <p className="text-xs text-emerald-300/90">
                      Foram gravados <strong>{excelImportResult.importedCount}</strong> novo(s) usuário(s) no sistema com perfil <strong>Policial</strong>, abrangência <strong>Apenas Unidade</strong>, acesso ao sistema <strong>SIM</strong> e permissão para movimentar armas e munições <strong>SIM</strong>.
                    </p>
                  </div>
                </div>

                {excelImportResult.alreadyRegisteredUsers.length > 0 ? (
                  <div className="bg-amber-950/30 border border-amber-700/50 rounded-xl p-4 space-y-3">
                    <div className="flex items-center space-x-2 text-amber-300">
                      <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="text-xs font-bold uppercase tracking-wider">
                        Os seguintes usuários ({excelImportResult.alreadyRegisteredUsers.length}) já estavam cadastrados no sistema e foram ignorados:
                      </span>
                    </div>
                    <div className="max-h-72 overflow-y-auto border border-slate-800 rounded-xl bg-slate-950/80">
                      <table className="w-full text-left text-xs text-slate-300">
                        <thead className="bg-slate-900 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800 sticky top-0">
                          <tr>
                            <th className="py-2.5 px-3.5">Usuário (Planilha / Sistema)</th>
                            <th className="py-2.5 px-3.5">MASP</th>
                            <th className="py-2.5 px-3.5">Cargo</th>
                            <th className="py-2.5 px-3.5">Unidade</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {excelImportResult.alreadyRegisteredUsers.map((u, idx) => (
                            <tr key={`${u.masp}-${idx}`} className="hover:bg-slate-900/50">
                              <td className="py-2 px-3.5">
                                <span className="font-bold text-slate-100">{u.existingName || u.name}</span>
                                {u.name && u.existingName && normalizeStr(u.name) !== normalizeStr(u.existingName) && (
                                  <span className="block text-[10px] text-slate-400">
                                    Na planilha: {u.name}
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3.5 font-mono text-amber-400 font-semibold">
                                {formatMasp(u.masp)}
                              </td>
                              <td className="py-2 px-3.5 text-slate-300">{u.cargo || '-'}</td>
                              <td className="py-2 px-3.5 text-slate-400">{u.unitName || '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 text-xs text-slate-300">
                    Nenhum MASP da planilha constava previamente cadastrado no sistema.
                  </div>
                )}

                <div className="flex justify-end gap-3 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setExcelImportResult(null);
                      setExcelRows([]);
                      setExcelFileName('');
                    }}
                    className="px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition"
                  >
                    Anexar Outra Planilha
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowExcelImportModal(false)}
                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-5 py-2 rounded-xl shadow transition"
                  >
                    Concluir
                  </button>
                </div>
              </div>
            ) : (
              /* Attachment & Preview View */
              <div className="space-y-4">
                {/* Default Rules Info Card */}
                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                      Configurações Padrão Aplicadas Automaticamente
                    </span>
                    <button
                      type="button"
                      onClick={handleDownloadExcelTemplate}
                      className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 px-2.5 py-1 rounded-lg transition flex items-center space-x-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Baixar Modelo (usuarios.xlsx)</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                    <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                      <span className="text-slate-400 block text-[10px]">Perfil</span>
                      <strong className="text-emerald-300">Policial</strong>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                      <span className="text-slate-400 block text-[10px]">Abrangência</span>
                      <strong className="text-slate-200">Apenas Unidade</strong>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                      <span className="text-slate-400 block text-[10px]">Acesso ao Sistema</span>
                      <strong className="text-emerald-400">SIM</strong>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                      <span className="text-slate-400 block text-[10px]">Movimentar Munições</span>
                      <strong className="text-emerald-400">SIM</strong>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                      <span className="text-slate-400 block text-[10px]">Movimentar Armas</span>
                      <strong className="text-emerald-400">SIM</strong>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Caso conste na tabela algum <strong>MASP</strong> já cadastrado no sistema, ele será ignorado automaticamente e listado ao término da gravação. A senha inicial dos novos usuários será o número do MASP.
                  </p>
                </div>

                {/* File Input Dropzone */}
                <input
                  ref={excelFileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleExcelFileSelected}
                  className="hidden"
                />

                <div
                  onClick={() => excelFileInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-700 hover:border-emerald-500/60 bg-slate-950/60 hover:bg-slate-950 rounded-2xl p-6 text-center cursor-pointer transition group"
                >
                  <Upload className="w-8 h-8 mx-auto text-emerald-400 group-hover:scale-105 transition mb-2" />
                  <p className="text-sm font-bold text-slate-200">
                    {excelFileName
                      ? `Planilha selecionada: ${excelFileName}`
                      : 'Clique aqui para anexar a tabela do Excel de Usuários'}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Colunas esperadas: <span className="font-mono text-amber-400">NOME</span>, <span className="font-mono text-amber-400">MASP</span>, <span className="font-mono text-amber-400">CARGO</span> e <span className="font-mono text-amber-400">UNIDADE</span>
                  </p>
                </div>

                <TopLayerAlert type="error" message={excelModalError} onClose={() => setExcelModalError('')} />

                {/* Parsed Rows Preview */}
                {excelRows.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="bg-slate-800 text-slate-200 px-2.5 py-1 rounded-lg font-semibold">
                          Total lido: <strong>{excelRows.length}</strong>
                        </span>
                        <span className="bg-emerald-950 text-emerald-300 border border-emerald-800 px-2.5 py-1 rounded-lg font-semibold">
                          Novos para gravar: <strong>{excelRows.filter(r => !r.alreadyRegistered).length}</strong>
                        </span>
                        {excelRows.some(r => r.alreadyRegistered) && (
                          <span className="bg-amber-950 text-amber-300 border border-amber-800 px-2.5 py-1 rounded-lg font-semibold">
                            Já cadastrados (serão ignorados): <strong>{excelRows.filter(r => r.alreadyRegistered).length}</strong>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="max-h-72 overflow-y-auto border border-slate-800 rounded-xl bg-slate-950/80">
                      <table className="w-full text-left text-xs text-slate-300">
                        <thead className="bg-slate-900 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800 sticky top-0">
                          <tr>
                            <th className="py-2.5 px-3">Nome</th>
                            <th className="py-2.5 px-3">MASP</th>
                            <th className="py-2.5 px-3">Cargo</th>
                            <th className="py-2.5 px-3">Unidade</th>
                            <th className="py-2.5 px-3 text-right">Situação</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {excelRows.map((row) => (
                            <tr
                              key={row.rowIndex}
                              className={row.alreadyRegistered ? 'bg-slate-900/40 opacity-75' : 'hover:bg-slate-900/60'}
                            >
                              <td className="py-2 px-3 font-semibold text-slate-100">{row.name}</td>
                              <td className="py-2 px-3 font-mono text-amber-400">{formatMasp(row.masp)}</td>
                              <td className="py-2 px-3">{row.cargo}</td>
                              <td className="py-2 px-3">
                                {row.alreadyRegistered ? (
                                  <span className="text-slate-400">{row.matchedUnitName || row.rawUnitName || '-'}</span>
                                ) : row.matchedUnitId ? (
                                  <span className="text-emerald-300 font-medium">{row.matchedUnitName}</span>
                                ) : (
                                  <div className="space-y-1">
                                    {row.rawUnitName && (
                                      <span className="block text-[10px] text-amber-400">
                                        Planilha: &quot;{row.rawUnitName}&quot;
                                      </span>
                                    )}
                                    <select
                                      value={row.matchedUnitId}
                                      onChange={(e) => handleChangeRowUnit(row.rowIndex, row.rawUnitName, e.target.value)}
                                      className="bg-slate-900 border border-amber-500/60 rounded-lg px-2 py-1 text-[11px] text-slate-100 w-full max-w-[220px]"
                                    >
                                      <option value="">Selecione a unidade...</option>
                                      {allowedUnitsForExcel.map((u) => (
                                        <option key={u.id} value={u.id}>
                                          {u.name}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right">
                                {row.alreadyRegistered ? (
                                  <span className="inline-block bg-slate-800 text-amber-300 border border-slate-700 px-2 py-0.5 rounded text-[10px] font-bold">
                                    Já cadastrado (ignorar)
                                  </span>
                                ) : (
                                  <span className="inline-block bg-emerald-950 text-emerald-400 border border-emerald-800 px-2 py-0.5 rounded text-[10px] font-bold">
                                    Novo cadastro
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Footer Actions */}
                <div className="flex justify-end items-center gap-3 pt-3 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowExcelImportModal(false)}
                    disabled={isImportingExcel}
                    className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200 transition"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmExcelImport}
                    disabled={excelRows.length === 0 || isImportingExcel}
                    className={`font-bold text-xs px-5 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5 ${
                      excelRows.length === 0 || isImportingExcel
                        ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    }`}
                  >
                    <Check className="w-4 h-4" />
                    <span>{isImportingExcel ? 'Gravando Usuários...' : 'Gravar Usuários'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Novo Professor (Busca por MASP - Exclusivo Acadepol / Geral) */}
      {showAddProfessorModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="text-base font-bold text-slate-100">
                    Novo Professor — {activeSubjectGroupCode}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Busque o policial pelo MASP para vinculá-lo como docente da Acadepol.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddProfessorModal(false)}
                className="text-slate-400 hover:text-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {addProfError && (
              <div className="bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs rounded-xl p-3 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{addProfError}</span>
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
                Buscar Policial por MASP
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={addProfMasp}
                  onChange={(e) => setAddProfMasp(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSearchAddProfessorMasp();
                    }
                  }}
                  placeholder="Digite o MASP (ex: 123456-7)"
                  className="flex-1 bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl px-3.5 py-2 text-sm text-slate-100 font-mono"
                />
                <button
                  type="button"
                  onClick={handleSearchAddProfessorMasp}
                  disabled={addProfSearching}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <Search className="w-4 h-4" />
                  <span>{addProfSearching ? 'Buscando...' : 'Buscar'}</span>
                </button>
              </div>
            </div>

            {addProfFoundUser && (
              <div className="bg-slate-950 border border-emerald-500/40 rounded-xl p-4 space-y-4">
                <div className="space-y-1">
                  <div className="text-sm font-bold text-emerald-300">{addProfFoundUser.name}</div>
                  <div className="text-xs text-slate-400 font-mono">
                    MASP: {formatMasp(addProfFoundUser.masp)} • {addProfFoundUser.cargo}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Lotação: {[addProfFoundUser.unitName, addProfFoundUser.departmentName].filter(Boolean).join(' / ') || 'Não informada'}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800">
                  <div>
                    <label className="block text-[11px] font-semibold text-amber-400 uppercase mb-1">
                      Numérica do Professor
                    </label>
                    <select
                      value={addProfLevel}
                      onChange={(e) => setAddProfLevel(e.target.value as '01' | '02' | '03')}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-100"
                    >
                      <option value="01">01 (Assume 01, 02, 03, 04)</option>
                      <option value="02">02 (Assume 02, 03, 04)</option>
                      <option value="03">03 (Assume 03 e 04)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-amber-400 uppercase mb-1">
                      Sigla do Professor *
                    </label>
                    <input
                      type="text"
                      value={addProfSigla}
                      onChange={(e) => setAddProfSigla(e.target.value.toUpperCase())}
                      placeholder="Ex: SILVA"
                      maxLength={32}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-100 uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-amber-400 uppercase mb-1">
                      Lotação *
                    </label>
                    <select
                      value={addProfLotacao}
                      onChange={(e) => setAddProfLotacao(e.target.value as ProfessorLotacao)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-100"
                    >
                      <option value="RMBH">RMBH</option>
                      <option value="Interior">Interior</option>
                    </select>
                  </div>
                </div>

                <div className="bg-amber-950/30 border border-amber-500/30 rounded-lg p-2.5 text-[11px] text-amber-200">
                  Ao adicionar, o professor será vinculado à matéria <strong>{activeSubjectGroupCode}</strong> e iniciará automaticamente como <strong>INATIVO</strong> em CFTP e Itinerante até ser ativado pela Acadepol.
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowAddProfessorModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!addProfFoundUser || addProfSaving}
                onClick={handleConfirmAddProfessor}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shadow transition"
              >
                {addProfSaving ? 'Vinculando...' : 'Confirmar e Vincular Professor'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Confirmar Desvinculação de Professor da Matéria */}
      {unlinkProfTarget && (() => {
        const remainingSubjs = getUserTeacherSubjects(unlinkProfTarget).filter((s) => s !== activeSubjectGroupCode);
        const willCeaseBeingTeacher = remainingSubjs.length === 0;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
            <div className="bg-slate-900 border border-rose-500/40 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
              <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
                    <Unlink className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-100">
                      Desvincular Professor
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Matéria selecionada: <span className="font-mono font-bold text-amber-300">{activeSubjectGroupCode}</span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={unlinkingProf}
                  onClick={() => setUnlinkProfTarget(null)}
                  className="text-slate-400 hover:text-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3 text-xs text-slate-300">
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1">
                  <div className="font-bold text-slate-100 text-sm">{unlinkProfTarget.name}</div>
                  <div className="font-mono text-[11px] text-amber-400">
                    MASP: {formatMasp(unlinkProfTarget.masp)} {unlinkProfTarget.professorSigla ? `• [${unlinkProfTarget.professorSigla}]` : ''}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Lotação: <strong className="text-slate-200">{unlinkProfTarget.professorLotacao || 'Não informada'}</strong>
                  </div>
                </div>

                {willCeaseBeingTeacher ? (
                  <div className="bg-rose-950/50 border border-rose-500/40 rounded-xl p-3 text-rose-200 leading-relaxed">
                    <strong>Atenção:</strong> Este usuário não está vinculado a nenhuma outra matéria. Ao desvincular de <strong>{activeSubjectGroupCode}</strong>, ele <strong>deixará de ser professor na Academia de Polícia</strong>.
                  </div>
                ) : (
                  <div className="bg-amber-950/40 border border-amber-500/40 rounded-xl p-3 text-amber-200 leading-relaxed">
                    O usuário deixará de ser professor da matéria <strong>{activeSubjectGroupCode}</strong>, permanecendo vinculado apenas em: <strong>{remainingSubjs.join(', ')}</strong>.
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  disabled={unlinkingProf}
                  onClick={() => setUnlinkProfTarget(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={unlinkingProf}
                  onClick={handleConfirmUnlinkProfessorSubject}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold shadow flex items-center gap-1.5 transition"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  <span>{unlinkingProf ? 'Desvinculando...' : 'Confirmar Desvinculação'}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal Criar / Editar Equipe da Unidade */}
      {showEquipeModal && selectedUnitObj && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-2xl shadow-2xl my-8 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                  <Users className="w-5 h-5 text-cyan-400" />
                  <span>
                    {editingEquipe
                      ? `Editar ${equipeTipoInput === 'SETOR' ? 'Setor' : 'Equipe'} — ${editingEquipe.nome}`
                      : `Nova Equipe / Setor — ${selectedUnitObj.name}`}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Defina se o cadastro é uma Equipe ou um Setor (um setor pode agrupar uma ou mais equipes). Inclua policiais da unidade ou externos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEquipeModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-200 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {equipeModalError && (
              <div className="bg-red-500/10 border border-red-500/40 rounded-xl px-3.5 py-2.5 text-xs text-red-300 font-semibold">
                {equipeModalError}
              </div>
            )}

            <form onSubmit={handleSaveEquipeModal} className="space-y-4">
              {/* Tipo de Cadastro (Equipe ou Setor) e Vínculo com Setor */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="block text-xs font-bold text-slate-200 uppercase tracking-wider">
                      Tipo de Cadastro *
                    </span>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Escolha se este cadastro representa uma Equipe ou um Setor da unidade.
                    </p>
                  </div>
                  <div className="inline-flex rounded-xl bg-slate-900 border border-slate-700 p-1">
                    <button
                      type="button"
                      onClick={() => setEquipeTipoInput('EQUIPE')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                        equipeTipoInput === 'EQUIPE'
                          ? 'bg-cyan-500 text-slate-950 shadow'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Equipe
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEquipeTipoInput('SETOR');
                        setEquipeSetorPaiId('');
                      }}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                        equipeTipoInput === 'SETOR'
                          ? 'bg-violet-500 text-white shadow'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Setor
                    </button>
                  </div>
                </div>

                {equipeTipoInput === 'EQUIPE' ? (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-violet-300 uppercase tracking-wider mb-1">
                        Setor ao qual esta Equipe pertence (opcional)
                      </label>
                      <select
                        value={equipeSetorPaiId}
                        onChange={(e) => setEquipeSetorPaiId(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-violet-400"
                      >
                        <option value="">Nenhum setor vinculado (Equipe independente)</option>
                        {unitEquipes
                          .filter((item) => item.tipo === 'SETOR' && item.id !== editingEquipe?.id)
                          .map((setor) => (
                            <option key={setor.id} value={setor.id}>
                              Setor: {setor.nome}
                            </option>
                          ))}
                      </select>
                      {unitEquipes.filter((item) => item.tipo === 'SETOR' && item.id !== editingEquipe?.id).length === 0 && (
                        <p className="text-[10px] text-slate-500 mt-1">
                          Para agrupar equipes dentro de um setor, cadastre primeiro um item com tipo "Setor".
                        </p>
                      )}
                    </div>

                    {/* Tipo de Nome da Equipe: Fonético ou Completo com Abreviação */}
                    <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="block text-[11px] font-bold text-cyan-300 uppercase tracking-wider">
                            Padrão de Nome da Equipe *
                          </span>
                          <p className="text-[10px] text-slate-400">
                            Escolha entre nome fonético (Alfa, Bravo...) ou nome completo com abreviação (citada sempre pela abreviação).
                          </p>
                        </div>
                        <div className="inline-flex rounded-lg bg-slate-950 border border-slate-700 p-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEquipeTipoNomeInput('FONETICO');
                              if (!PHONETIC_ALPHABET.some((p) => p.toLowerCase() === equipeNomeInput.trim().toLowerCase())) {
                                const firstPhonetic = PHONETIC_ALPHABET[0];
                                setEquipeNomeInput(firstPhonetic);
                                setEquipeAbreviacaoInput(firstPhonetic.toUpperCase());
                              }
                            }}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                              equipeTipoNomeInput === 'FONETICO'
                                ? 'bg-cyan-500 text-slate-950 shadow'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Nome Fonético
                          </button>
                          <button
                            type="button"
                            onClick={() => setEquipeTipoNomeInput('COMPLETO_ABREVIACAO')}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                              equipeTipoNomeInput === 'COMPLETO_ABREVIACAO'
                                ? 'bg-amber-500 text-slate-950 shadow'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Nome Completo + Abreviação
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="bg-violet-500/10 border border-violet-500/30 rounded-xl p-3 space-y-3 text-[11px] text-violet-200">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-violet-100">Equipes dentro deste Setor</strong>
                        <p className="text-[10px] text-violet-200/80 mt-0.5">
                          Crie equipes vinculadas a este setor, escolhendo se concorrem ou não a plantão e se usam nome fonético ou nome completo com abreviação.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddSetorChildEquipeDraft}
                        className="px-2.5 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 font-bold text-[11px] flex items-center gap-1 transition shadow"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Adicionar Equipe no Setor</span>
                      </button>
                    </div>

                    {editingEquipe && (() => {
                      const linkedEquipes = unitEquipes.filter(
                        (item) => item.tipo !== 'SETOR' && item.setorPaiId === editingEquipe.id
                      );
                      if (linkedEquipes.length === 0) return null;
                      return (
                        <div className="space-y-1.5">
                          <span className="block text-[10px] text-violet-300 font-bold uppercase tracking-wider">
                            Equipes já cadastradas neste setor ({linkedEquipes.length})
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {linkedEquipes.map((le) => (
                              <button
                                key={le.id}
                                type="button"
                                onClick={() => handleOpenEquipeModal(le)}
                                title={`Clique para editar a equipe ${le.nome}`}
                                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-violet-500/40 text-violet-100 text-[10px] font-bold flex items-center gap-1.5 transition"
                              >
                                <span>{getEquipeCitationName(le)}</span>
                                {le.tipoNome === 'COMPLETO_ABREVIACAO' && (
                                  <span className="text-[9px] text-amber-300 font-normal">({le.nome})</span>
                                )}
                                <span
                                  className={`px-1.5 py-0.2 rounded text-[9px] ${
                                    le.concorreEscala
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'bg-slate-800 text-slate-400'
                                  }`}
                                >
                                  {le.concorreEscala ? 'Plantão' : 'Sem plantão'}
                                </span>
                                <Edit2 className="w-3 h-3 text-amber-400" />
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    {setorChildEquipesDraft.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <span className="block text-[10px] text-cyan-300 font-bold uppercase tracking-wider">
                          Novas equipes a criar junto com este Setor ({setorChildEquipesDraft.length})
                        </span>
                        {setorChildEquipesDraft.map((draft, dIdx) => (
                          <div
                            key={draft.tempId}
                            className="bg-slate-950/90 border border-violet-500/35 rounded-xl p-2.5 space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[10px] font-black uppercase text-violet-300">
                                Nova Equipe #{dIdx + 1}
                              </span>
                              <div className="flex items-center gap-2">
                                <div className="inline-flex rounded-md bg-slate-900 border border-slate-700 p-0.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSetorChildEquipesDraft((prev) =>
                                        prev.map((item) => {
                                          if (item.tempId !== draft.tempId) return item;
                                          const fallbackPhonetic = PHONETIC_ALPHABET[dIdx % PHONETIC_ALPHABET.length];
                                          const nextN = PHONETIC_ALPHABET.some(
                                            (p) => p.toLowerCase() === item.nome.trim().toLowerCase()
                                          )
                                            ? item.nome
                                            : fallbackPhonetic;
                                          return {
                                            ...item,
                                            tipoNome: 'FONETICO',
                                            nome: nextN,
                                            abreviacao: nextN.toUpperCase().slice(0, 16)
                                          };
                                        })
                                      )
                                    }
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold transition ${
                                      draft.tipoNome === 'FONETICO'
                                        ? 'bg-cyan-500 text-slate-950'
                                        : 'text-slate-400 hover:text-slate-200'
                                    }`}
                                  >
                                    Fonético
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSetorChildEquipesDraft((prev) =>
                                        prev.map((item) =>
                                          item.tempId === draft.tempId
                                            ? { ...item, tipoNome: 'COMPLETO_ABREVIACAO', nome: '', abreviacao: '' }
                                            : item
                                        )
                                      )
                                    }
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold transition ${
                                      draft.tipoNome === 'COMPLETO_ABREVIACAO'
                                        ? 'bg-amber-500 text-slate-950'
                                        : 'text-slate-400 hover:text-slate-200'
                                    }`}
                                  >
                                    Completo + Abreviação
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSetorChildEquipesDraft((prev) =>
                                      prev.filter((item) => item.tempId !== draft.tempId)
                                    )
                                  }
                                  className="p-1 text-red-400 hover:text-red-300 rounded"
                                  title="Remover esta equipe"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {draft.tipoNome === 'FONETICO' ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div>
                                  <label className="block text-[10px] font-semibold text-slate-400 mb-0.5">
                                    Nome Fonético *
                                  </label>
                                  <select
                                    value={
                                      PHONETIC_ALPHABET.includes(draft.nome) ? draft.nome : PHONETIC_ALPHABET[0]
                                    }
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setSetorChildEquipesDraft((prev) =>
                                        prev.map((item) =>
                                          item.tempId === draft.tempId
                                            ? { ...item, nome: val, abreviacao: val.toUpperCase().slice(0, 16) }
                                            : item
                                        )
                                      );
                                    }}
                                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                                  >
                                    {PHONETIC_ALPHABET.map((ph) => (
                                      <option key={ph} value={ph}>
                                        {ph}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                {selectedUnitHasPlantao && (
                                  <div>
                                    <label className="block text-[10px] font-semibold text-slate-400 mb-0.5">
                                      Concorre a Plantão?
                                    </label>
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSetorChildEquipesDraft((prev) =>
                                            prev.map((item) =>
                                              item.tempId === draft.tempId
                                                ? { ...item, concorreEscala: !item.concorreEscala }
                                                : item
                                            )
                                          )
                                        }
                                        className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold border transition ${
                                          draft.concorreEscala
                                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                                            : 'bg-slate-900 border-slate-700 text-slate-400'
                                        }`}
                                      >
                                        {draft.concorreEscala ? 'Sim (Concorre)' : 'Não concorre'}
                                      </button>
                                      {draft.concorreEscala && (
                                        <select
                                          value={draft.escalaTipo}
                                          onChange={(e) =>
                                            setSetorChildEquipesDraft((prev) =>
                                              prev.map((item) =>
                                                item.tempId === draft.tempId
                                                  ? { ...item, escalaTipo: e.target.value as EquipeEscalaTipo }
                                                  : item
                                              )
                                            )
                                          }
                                          className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-[10px] text-slate-100"
                                        >
                                          <option value="ESCALA_EQUIPES">Escala de Equipes</option>
                                          <option value="ESCALA_INDIVIDUAL">Escala Própria</option>
                                        </select>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className={`grid grid-cols-1 ${selectedUnitHasPlantao ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-2`}>
                                <div>
                                  <label className="block text-[10px] font-semibold text-slate-400 mb-0.5">
                                    Nome Completo *
                                  </label>
                                  <input
                                    type="text"
                                    value={draft.nome}
                                    onChange={(e) => {
                                      const val = e.target.value.slice(0, 120);
                                      setSetorChildEquipesDraft((prev) =>
                                        prev.map((item) =>
                                          item.tempId === draft.tempId ? { ...item, nome: val } : item
                                        )
                                      );
                                    }}
                                    placeholder="Ex.: Núcleo de Operações..."
                                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-400"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-semibold text-amber-300 mb-0.5">
                                    Abreviação (Citação) *
                                  </label>
                                  <input
                                    type="text"
                                    value={draft.abreviacao}
                                    onChange={(e) => {
                                      const val = e.target.value.toUpperCase().slice(0, 16);
                                      setSetorChildEquipesDraft((prev) =>
                                        prev.map((item) =>
                                          item.tempId === draft.tempId ? { ...item, abreviacao: val } : item
                                        )
                                      );
                                    }}
                                    placeholder="Ex.: NOP"
                                    className="w-full bg-slate-900 border border-amber-500/40 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold uppercase text-amber-300 focus:outline-none focus:border-amber-400"
                                  />
                                </div>
                                {selectedUnitHasPlantao && (
                                  <div>
                                    <label className="block text-[10px] font-semibold text-slate-400 mb-0.5">
                                      Concorre a Plantão?
                                    </label>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSetorChildEquipesDraft((prev) =>
                                            prev.map((item) =>
                                              item.tempId === draft.tempId
                                                ? { ...item, concorreEscala: !item.concorreEscala }
                                                : item
                                            )
                                          )
                                        }
                                        className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border transition ${
                                          draft.concorreEscala
                                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                                            : 'bg-slate-900 border-slate-700 text-slate-400'
                                        }`}
                                      >
                                        {draft.concorreEscala ? 'Sim' : 'Não'}
                                      </button>
                                      {draft.concorreEscala && (
                                        <select
                                          value={draft.escalaTipo}
                                          onChange={(e) =>
                                            setSetorChildEquipesDraft((prev) =>
                                              prev.map((item) =>
                                                item.tempId === draft.tempId
                                                  ? { ...item, escalaTipo: e.target.value as EquipeEscalaTipo }
                                                  : item
                                              )
                                            )
                                          }
                                          className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1.5 text-[10px] text-slate-100"
                                        >
                                          <option value="ESCALA_EQUIPES">Equipes</option>
                                          <option value="ESCALA_INDIVIDUAL">Própria</option>
                                        </select>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                            {draft.tipoNome === 'COMPLETO_ABREVIACAO' && draft.abreviacao.trim() && (
                              <p className="text-[10px] text-amber-300/90">
                                Sempre que citada no sistema, aparecerá como <strong>{draft.abreviacao.trim()}</strong>.
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    {equipeTipoInput === 'SETOR'
                      ? 'Nome do Setor *'
                      : equipeTipoNomeInput === 'FONETICO'
                      ? 'Nome Fonético da Equipe *'
                      : 'Nome Completo da Equipe *'}
                  </label>
                  {equipeTipoInput === 'EQUIPE' && equipeTipoNomeInput === 'FONETICO' ? (
                    <select
                      value={
                        PHONETIC_ALPHABET.includes(equipeNomeInput)
                          ? equipeNomeInput
                          : PHONETIC_ALPHABET[0]
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        setEquipeNomeInput(val);
                        setEquipeAbreviacaoInput(val.toUpperCase().slice(0, 16));
                      }}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm font-semibold text-slate-100 focus:outline-none focus:border-cyan-500"
                    >
                      {PHONETIC_ALPHABET.map((ph) => (
                        <option key={ph} value={ph}>
                          {ph}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={equipeNomeInput}
                      onChange={(e) => {
                        const nextName = e.target.value.slice(0, 120);
                        setEquipeNomeInput(nextName);
                      }}
                      placeholder={
                        equipeTipoInput === 'SETOR'
                          ? 'Ex.: Setor de Investigação, Cartório, Inteligência...'
                          : 'Ex.: Equipe de Operações Especiais, Núcleo de Inteligência...'
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                      required
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Abreviação{' '}
                    {(equipeTipoInput === 'EQUIPE' && equipeTipoNomeInput === 'COMPLETO_ABREVIACAO') ||
                    (equipeConcorreEscala && equipeEscalaTipo === 'ESCALA_EQUIPES')
                      ? '*'
                      : ''}
                  </label>
                  <input
                    type="text"
                    value={equipeAbreviacaoInput}
                    onChange={(e) => setEquipeAbreviacaoInput(e.target.value.toUpperCase().slice(0, 16))}
                    placeholder={suggestEquipeAbreviacao(equipeNomeInput) || 'Ex.: A, B, ALFA'}
                    required={equipeTipoInput === 'EQUIPE' && equipeTipoNomeInput === 'COMPLETO_ABREVIACAO'}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono font-bold uppercase text-amber-300 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    {equipeTipoInput === 'EQUIPE' && equipeTipoNomeInput === 'COMPLETO_ABREVIACAO'
                      ? 'Esta equipe será citada sempre por esta abreviação.'
                      : '1 ou mais letras exibidas no calendário.'}
                  </p>
                </div>
              </div>

              {/* Configuração de Escala de Plantão (12x24 / 12x72) — exibida apenas se a unidade possui plantão */}
              {selectedUnitHasPlantao && (
              <div className="bg-slate-950/70 border border-amber-500/30 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Concorre à escala de plantão?</span>
                    </span>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Define se esta equipe participa da Gerência de Plantões (12h trabalho / 24h descanso / 12h trabalho / 72h descanso).
                    </p>
                  </div>
                  <div className="inline-flex rounded-xl bg-slate-900 border border-slate-700 p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEquipeConcorreEscala(true);
                        if (!equipeAbreviacaoInput.trim() && equipeNomeInput.trim()) {
                          setEquipeAbreviacaoInput(suggestEquipeAbreviacao(equipeNomeInput));
                        }
                      }}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                        equipeConcorreEscala
                          ? 'bg-emerald-500 text-slate-950 shadow'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Sim
                    </button>
                    <button
                      type="button"
                      onClick={() => setEquipeConcorreEscala(false)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                        !equipeConcorreEscala
                          ? 'bg-slate-700 text-white shadow'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Não
                    </button>
                  </div>
                </div>

                {equipeConcorreEscala && (
                  <div className="space-y-3 pt-2 border-t border-slate-800">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                        Modalidade de Participação na Escala *
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => setEquipeEscalaTipo('ESCALA_EQUIPES')}
                          className={`text-left p-3 rounded-xl border transition ${
                            equipeEscalaTipo === 'ESCALA_EQUIPES'
                              ? 'bg-cyan-500/15 border-cyan-400 text-cyan-100'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                          }`}
                        >
                          <div className="text-xs font-bold">Escala de Equipes</div>
                          <div className="text-[10px] opacity-80 mt-0.5">
                            Esta equipe concorre junto às demais equipes da unidade (ex.: Equipes A, B, C, D, E).
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEquipeEscalaTipo('ESCALA_INDIVIDUAL')}
                          className={`text-left p-3 rounded-xl border transition ${
                            equipeEscalaTipo === 'ESCALA_INDIVIDUAL'
                              ? 'bg-amber-500/15 border-amber-400 text-amber-100'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                          }`}
                        >
                          <div className="text-xs font-bold">Escala somente com a Equipe Atual</div>
                          <div className="text-[10px] opacity-80 mt-0.5">
                            {selectedUnitObj?.tipoPlantao === 'PATRIMONIAL'
                              ? 'Quantidade livre de integrantes. A montagem de solos, duplas ou trios e a substituição de férias são definidas livremente em Gerência de Plantões.'
                              : 'Concorrem os integrantes individualmente (até 5 titulares + 6º substituto opcional) ou por subequipes (acima de 6).'}
                          </div>
                        </button>
                      </div>
                    </div>

                    {equipeEscalaTipo === 'ESCALA_INDIVIDUAL' && (() => {
                      const isPatrimonialSelectedUnit = selectedUnitObj?.tipoPlantao === 'PATRIMONIAL';
                      const mergedIds = getMergedEquipeModalMembers();
                      const mergedUsers = mergedIds
                        .map((uid) => allUsersByIdMap.get(uid))
                        .filter((u): u is User => Boolean(u))
                        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
                      const mustUseSubequipes = !isPatrimonialSelectedUnit && mergedIds.length > 6;
                      const isSixUserSubstituteMode =
                        !isPatrimonialSelectedUnit && mergedIds.length === 6 && equipeSubequipes.length === 0;
                      const showSubequipesBuilder = mustUseSubequipes || equipeSubequipes.length > 0;
                      const shortNamesPreview = !showSubequipesBuilder
                        ? formatDisambiguatedFirstNames(mergedUsers.map((u) => ({ id: u.id, name: u.name })))
                        : null;

                      return (
                        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-[11px] font-bold text-slate-200">
                              Integrantes na equipe: <span className="text-amber-300 font-mono">{mergedIds.length}</span>
                              {isPatrimonialSelectedUnit && !showSubequipesBuilder ? (
                                <span className="ml-2 text-emerald-300 font-semibold">
                                  (Quantidade livre — Plantão Patrimonial, sem substituto fixo)
                                </span>
                              ) : mustUseSubequipes ? (
                                <span className="ml-2 text-amber-300 font-semibold">
                                  (Acima de 6 — defina Subequipes abaixo)
                                </span>
                              ) : isSixUserSubstituteMode ? (
                                <span className="ml-2 text-sky-300 font-semibold">
                                  (6 integrantes — 5 titulares na escala + 6º substituto de férias/afastamentos)
                                </span>
                              ) : (
                                <span className="ml-2 text-emerald-300 font-semibold">
                                  (Até 5 — plantonistas individuais com primeiro nome)
                                </span>
                              )}
                            </div>
                            {!mustUseSubequipes && equipeSubequipes.length === 0 && mergedIds.length >= 2 && (
                              <button
                                type="button"
                                onClick={handleAddSubequipe}
                                className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700"
                              >
                                + Usar Subequipes (Opcional)
                              </button>
                            )}
                            {!mustUseSubequipes && equipeSubequipes.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setEquipeSubequipes([])}
                                className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                              >
                                Voltar para Modo Individual
                              </button>
                            )}
                          </div>

                          {isSixUserSubstituteMode && mergedUsers.length === 6 && (
                            <div className="bg-sky-500/10 border border-sky-500/35 rounded-xl p-3 space-y-2">
                              <label className="block text-[11px] font-bold text-sky-200 uppercase tracking-wider">
                                6º Usuário — Substituto de Férias / Afastamentos *
                              </label>
                              <select
                                value={equipeSubstitutoUserId || mergedUsers[mergedUsers.length - 1]?.id || ''}
                                onChange={(e) => setEquipeSubstitutoUserId(e.target.value)}
                                className="w-full bg-slate-950 border border-sky-500/40 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
                              >
                                {mergedUsers.map((u) => (
                                  <option key={u.id} value={u.id}>
                                    {u.name} ({u.cargo})
                                  </option>
                                ))}
                              </select>
                              <p className="text-[10px] text-sky-200/85">
                                Os outros 5 integrantes permanecem fixos na escala 12x24 / 12x72. Sempre que algum titular entrar em férias ou afastamento, este 6º usuário assumirá automaticamente os plantões dele no período.
                              </p>
                            </div>
                          )}

                          {!showSubequipesBuilder && mergedUsers.length > 0 && shortNamesPreview && (
                            <div className="space-y-1">
                              <div className="text-[10px] text-slate-400">
                                Prévia dos nomes no calendário (desambiguação automática para homônimos):
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {mergedUsers.map((u) => {
                                  const isSub =
                                    isSixUserSubstituteMode &&
                                    (equipeSubstitutoUserId
                                      ? equipeSubstitutoUserId === u.id
                                      : mergedUsers[mergedUsers.length - 1]?.id === u.id);
                                  return (
                                    <span
                                      key={u.id}
                                      className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold ${
                                        isSub
                                          ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                                          : 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                                      }`}
                                      title={u.name}
                                    >
                                      {shortNamesPreview.get(u.id)}{isSub ? ' (6º Subst.)' : ''}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {showSubequipesBuilder && (
                            <div className="space-y-2.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] font-bold uppercase text-slate-400 mr-1">
                                  Gerar rápido:
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleAutoGenerateSubequipes(2)}
                                  className="px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[10px] font-bold"
                                >
                                  Duplas (2)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleAutoGenerateSubequipes(3)}
                                  className="px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[10px] font-bold"
                                >
                                  Trios (3)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleAutoGenerateSubequipes(4)}
                                  className="px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[10px] font-bold"
                                >
                                  Quartetos (4)
                                </button>
                                <button
                                  type="button"
                                  onClick={handleAddSubequipe}
                                  className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-[10px] font-bold ml-auto"
                                >
                                  + Nova Subequipe
                                </button>
                              </div>

                              {equipeSubequipes.length === 0 ? (
                                <p className="text-[11px] text-amber-300/90 italic">
                                  Clique em &ldquo;Duplas&rdquo;, &ldquo;Trios&rdquo;, &ldquo;Quartetos&rdquo; ou &ldquo;+ Nova Subequipe&rdquo; para agrupar os {mergedIds.length} integrantes.
                                </p>
                              ) : (
                                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                                  {equipeSubequipes.map((sub, sIdx) => (
                                    <div
                                      key={sub.id}
                                      className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 space-y-2"
                                    >
                                      <div className="flex flex-wrap items-center gap-2">
                                        <input
                                          type="text"
                                          value={sub.nome}
                                          onChange={(e) =>
                                            setEquipeSubequipes((prev) =>
                                              prev.map((item) =>
                                                item.id === sub.id ? { ...item, nome: e.target.value.slice(0, 60) } : item
                                              )
                                            )
                                          }
                                          placeholder={`Subequipe ${sIdx + 1}`}
                                          className="flex-1 min-w-[130px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                                        />
                                        <input
                                          type="text"
                                          value={sub.abreviacao}
                                          onChange={(e) =>
                                            setEquipeSubequipes((prev) =>
                                              prev.map((item) =>
                                                item.id === sub.id
                                                  ? { ...item, abreviacao: e.target.value.toUpperCase().slice(0, 12) }
                                                  : item
                                              )
                                            )
                                          }
                                          placeholder={`S${sIdx + 1}`}
                                          className="w-24 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono font-bold uppercase text-amber-300 focus:outline-none focus:border-amber-500"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setEquipeSubequipes((prev) => prev.filter((item) => item.id !== sub.id))
                                          }
                                          className="p-1 text-slate-400 hover:text-red-400"
                                          title="Remover subequipe"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>

                                      <div className="flex flex-wrap gap-1.5">
                                        {mergedUsers.map((u) => {
                                          const inThis = sub.membroUserIds.includes(u.id);
                                          const inOther =
                                            !inThis &&
                                            equipeSubequipes.some(
                                              (other) => other.id !== sub.id && other.membroUserIds.includes(u.id)
                                            );
                                          return (
                                            <button
                                              key={u.id}
                                              type="button"
                                              onClick={() => handleToggleSubequipeMember(sub.id, u.id)}
                                              className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold border transition ${
                                                inThis
                                                  ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100'
                                                  : inOther
                                                  ? 'bg-slate-900/50 border-slate-800 text-slate-500 hover:text-slate-300'
                                                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-500/50'
                                              }`}
                                              title={
                                                inOther
                                                  ? 'Clique para mover este policial para esta subequipe'
                                                  : 'Clique para incluir/remover desta subequipe'
                                              }
                                            >
                                              {u.name}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
              )}

              {/* Chefia da Equipe (Chefe de Equipe e 2º Chefe de Equipe) */}
              {(() => {
                const candidateMap = new Map<string, User>();
                for (const u of allUsersInSelectedUnitRaw) candidateMap.set(u.id, u);
                for (const uid of equipeMembroIds) {
                  const found = allUsersByIdMap.get(uid);
                  if (found) candidateMap.set(found.id, found);
                }
                const leadershipCandidates = Array.from(candidateMap.values()).sort((a, b) =>
                  a.name.localeCompare(b.name, 'pt-BR')
                );
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
                        Chefe de Equipe (Opcional)
                      </label>
                      <select
                        value={equipeChefeId}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEquipeChefeId(val);
                          if (val && val === equipeSegundoChefeId) setEquipeSegundoChefeId('');
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                      >
                        <option value="">Não definido</option>
                        {leadershipCandidates.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} ({u.cargo})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
                        2º Chefe de Equipe (Opcional)
                      </label>
                      <select
                        value={equipeSegundoChefeId}
                        onChange={(e) => setEquipeSegundoChefeId(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                      >
                        <option value="">Não definido</option>
                        {leadershipCandidates
                          .filter((u) => !equipeChefeId || u.id !== equipeChefeId)
                          .map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name} ({u.cargo})
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                );
              })()}

              {/* Policiais da própria unidade */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-cyan-300 uppercase tracking-wider">
                    Policiais de {selectedUnitObj.name} ({allUsersInSelectedUnitRaw.length})
                  </label>
                  <input
                    type="text"
                    value={equipeInternalSearch}
                    onChange={(e) => setEquipeInternalSearch(e.target.value)}
                    placeholder="Filtrar policiais da unidade..."
                    className="w-56 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div className="max-h-48 overflow-y-auto bg-slate-950 border border-slate-800 rounded-xl divide-y divide-slate-800/70">
                  {allUsersInSelectedUnitRaw
                    .filter(u => {
                      const t = equipeInternalSearch.trim().toLowerCase();
                      if (!t) return true;
                      const tDigits = t.replace(/\D/g, '');
                      return (
                        u.name.toLowerCase().includes(t) ||
                        u.masp.toLowerCase().includes(t) ||
                        formatMasp(u.masp).toLowerCase().includes(t) ||
                        (tDigits.length >= 2 && cleanMasp(u.masp).includes(tDigits)) ||
                        (u.numeroOperador || '').toLowerCase().includes(t)
                      );
                    })
                    .sort((a, b) =>
                      compareTeamUsersByHierarchyAndMasp(a, b, {
                        equipe: {
                          chefeEquipeId: equipeChefeId || null,
                          segundoChefeEquipeId: equipeSegundoChefeId || null
                        },
                        unit: selectedUnitObj,
                        department: selectedUnitDeptObj
                      })
                    )
                    .map(u => {
                      const checked = equipeMembroIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className={`flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-slate-900/70 transition ${
                            checked ? 'bg-cyan-500/10' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleEquipeMembro(u.id)}
                              className="w-4 h-4 rounded border-slate-600 text-cyan-500 bg-slate-900"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-100 truncate">
                                {u.name}
                                {u.numeroOperador ? ` [Op. ${u.numeroOperador}]` : ''}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono">
                                MASP {formatMasp(u.masp)} • {u.cargo}
                              </div>
                            </div>
                          </div>
                          {checked && <span className="text-[10px] font-bold text-cyan-400 shrink-0">Selecionado</span>}
                        </label>
                      );
                    })}
                  {allUsersInSelectedUnitRaw.length === 0 && (
                    <p className="p-3 text-xs text-slate-500 italic text-center">
                      Nenhum policial vinculado diretamente a esta unidade.
                    </p>
                  )}
                </div>
              </div>

              {/* Inserir Policial Externo (outra unidade) */}
              <div className="bg-indigo-500/5 border border-indigo-500/30 rounded-xl p-3.5 space-y-2.5">
                <div>
                  <label className="text-xs font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Inserir Policial Externo (de outra unidade)</span>
                  </label>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    O policial continua na unidade de origem, aparece nesta equipe e poderá criar relatórios para {selectedUnitObj.name} e ver relatórios em que for citado.
                  </p>
                </div>

                <input
                  type="text"
                  value={equipeExternalSearch}
                  onChange={(e) => setEquipeExternalSearch(e.target.value)}
                  placeholder="Digite nome ou MASP para buscar policial de outra unidade..."
                  className="w-full bg-slate-950 border border-indigo-500/30 rounded-xl px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-400"
                />

                {equipeExternalSearch.trim().length >= 2 && (
                  <div className="max-h-40 overflow-y-auto bg-slate-950 border border-slate-800 rounded-xl divide-y divide-slate-800/70">
                    {(() => {
                      const q = equipeExternalSearch.trim().toLowerCase();
                      const qDigits = q.replace(/\D/g, '');
                      const candidates = allSystemUsersUnfiltered
                        .filter(u => u.unitId !== selectedUnitId && !equipeMembroIds.includes(u.id))
                        .filter(u =>
                          u.name.toLowerCase().includes(q) ||
                          u.masp.toLowerCase().includes(q) ||
                          formatMasp(u.masp).toLowerCase().includes(q) ||
                          (qDigits.length >= 2 && cleanMasp(u.masp).includes(qDigits))
                        )
                        .slice(0, 15);
                      if (candidates.length === 0) {
                        return (
                          <p className="p-3 text-xs text-slate-500 italic text-center">
                            Nenhum policial externo encontrado para &ldquo;{equipeExternalSearch}&rdquo;.
                          </p>
                        );
                      }
                      return candidates.map(u => {
                        const originUnit = allSystemUnitsUnfiltered.find(un => un.id === u.unitId);
                        return (
                          <div key={u.id} className="px-3 py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-100 truncate">{u.name}</div>
                              <div className="text-[10px] text-slate-400 font-mono truncate">
                                MASP {formatMasp(u.masp)} • {u.cargo} • Origem: {originUnit?.name || 'Outra unidade'}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                handleToggleEquipeMembro(u.id);
                                setEquipeExternalSearch('');
                              }}
                              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-[11px] font-bold shrink-0"
                            >
                              + Adicionar
                            </button>
                          </div>
                        );
                      });
                    })()}
                  </div>
                )}

                {/* Lista de membros externos selecionados */}
                {(() => {
                  const externalSelected = equipeMembroIds
                    .map(uid => allUsersByIdMap.get(uid))
                    .filter((u): u is User => Boolean(u && u.unitId !== selectedUnitId));
                  if (externalSelected.length === 0) return null;
                  return (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[10px] font-bold uppercase text-indigo-300">
                        Integrantes Externos Selecionados ({externalSelected.length}):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {externalSelected.map(u => {
                          const originUnit = allSystemUnitsUnfiltered.find(un => un.id === u.unitId);
                          return (
                            <span
                              key={u.id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-500/20 border border-indigo-500/40 text-indigo-200 text-xs"
                            >
                              <span className="font-bold">{u.name}</span>
                              <span className="text-[10px] text-indigo-300">({originUnit?.name || 'Externa'})</span>
                              <button
                                type="button"
                                onClick={() => handleToggleEquipeMembro(u.id)}
                                className="text-indigo-300 hover:text-red-300"
                                title="Remover da equipe"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                <span className="text-xs text-slate-400">
                  Total selecionado: <strong className="text-cyan-300">{equipeMembroIds.length} integrante(s)</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowEquipeModal(false)}
                    className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingEquipe}
                    className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs px-5 py-2 rounded-xl disabled:opacity-50"
                  >
                    {savingEquipe ? 'Salvando...' : editingEquipe ? 'Salvar Equipe' : 'Criar Equipe'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Férias e Afastamentos do Usuário */}
      {feriasAfastModalUser && (
        <ModalFeriasAfastamentoUsuario
          targetUser={feriasAfastModalUser}
          currentUser={currentUser}
          canManageAfastamento={canEditUsersInUnit}
          initialTab={feriasAfastInitialTab}
          location={{
            estado:
              allSystemUnitsUnfiltered.find((u) => u.id === feriasAfastModalUser.unitId)?.estado ||
              departments.find((d) => d.id === feriasAfastModalUser.departmentId)?.estado,
            cidade:
              allSystemUnitsUnfiltered.find((u) => u.id === feriasAfastModalUser.unitId)?.cidade ||
              departments.find((d) => d.id === feriasAfastModalUser.departmentId)?.cidade
          }}
          unitEquipes={unitEquipes}
          unitFeriasList={unitFeriasList}
          allUsers={Array.from(allUsersByIdMap.values())}
          onClose={() => setFeriasAfastModalUser(null)}
          onChanged={() => setFeriasAfastRefreshTick((t) => t + 1)}
        />
      )}

      {/* Confirm Delete Modal */}
      <ConfirmDeleteModal
        isOpen={!!deleteTargetUser}
        title="Confirmar Exclusão"
        message={`Deseja realmente apagar permanentemente ${deleteTargetUser?.name || 'este item'} do sistema?`}
        onConfirm={confirmExecuteDeleteUser}
        onCancel={() => setDeleteTargetUser(null)}
      />

    </div>
  );
};
