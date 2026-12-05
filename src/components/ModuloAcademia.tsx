import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  User,
  Weapon,
  AmmunitionStock,
  VaultSpace,
  Department,
  Unit,
  AcademyCourse,
  Course,
  WeaponBox,
  WeaponBoxReplacement,
  CourseClass,
  CourseMovement,
  LessonPlan,
  LessonPlanItem,
  AcademyCareer,
  AlunoTurma,
  AlunoAula,
  CFTP_CAREERS_LIST,
  CftpAdequacaoResumo,
  CftpModuleScheduleRow,
  CftpPortariaProfessor,
  EquipeProfessoresCursoFormacao,
  TurmaCftp,
  AlunoTurmaCftp,
  DesignacaoEquipeTurmaCftp,
  formatCaliberDisplay,
  TeacherLevel,
  normalizeTeacherLevel,
  canTeacherLevelAssumePost,
  getUserTeacherSubjects,
  getAnnualHourColorClass,
  isProfessorEffectivelyActiveForSubject,
  getProfessorPrefiroNaoTrabalharForSubject
} from '../types';
import { storage } from '../services/storage';
import { formatTimestamp, formatMasp } from '../utils/masks';
import { TopLayerAlert, showTopAlert } from './TopLayerAlert';
import { ModalAdequacaoEstandeCftp } from './ModalAdequacaoEstandeCftp';
import { CftpPortariaSelector } from './CftpPortariaSelector';
import {
  GraduationCap,
  Plus,
  Edit2,
  Trash2,
  Box,
  Users,
  ArrowRightLeft,
  RefreshCw,
  Printer,
  CheckCircle2,
  AlertCircle,
  Search,
  BookOpen,
  HelpCircle,
  FileText,
  ClipboardList,
  Layers,
  Calendar,
  RotateCcw,
  Eye,
  Smartphone,
  Upload,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  X,
  UserCheck,
  Lock,
  Filter,
  Crosshair,
  Shuffle
} from 'lucide-react';
import { printDocumentInPage, buildStandardDocumentTitle, escapeHtmlText } from '../utils/printHelper';
import { ConfirmDeleteModal } from './ModalConfirmarExclusao';
import { AcademyReceiptModal } from './ModalReciboAcademia';
import { formatTurmaCode } from './ModuloCalendario';
import { PlanoAulaCftpPanel } from './PlanoAulaCftpPanel';

export const parseTurmaCalendarCode = (rawCode: string) => {
  const formatted = formatTurmaCode(rawCode);
  const upper = formatted.toUpperCase();

  let career: 'Delegado' | 'Investigador' | 'Escrivão' | 'Perito' | 'Médico Legista' = 'Delegado';

  if (upper.startsWith('EP') || upper.includes('ESCRIV')) {
    career = 'Escrivão';
  } else if (upper.startsWith('IP') || upper.includes('INVESTIGADOR')) {
    career = 'Investigador';
  } else if (upper.startsWith('PC') || upper.includes('PERITO')) {
    career = 'Perito';
  } else if (upper.startsWith('ML') || upper.includes('MEDICO') || upper.includes('LEGISTA')) {
    career = 'Médico Legista';
  } else if (upper.startsWith('DL') || upper.includes('DELEGADO')) {
    career = 'Delegado';
  }

  const digitsMatch = upper.match(/\d+/);
  const digits = digitsMatch ? digitsMatch[0].padStart(2, '0').slice(-2) : '01';

  return { career, turmaNumber: digits, formattedCode: formatted };
};

const ACADEPOL_CATALOG = [
  { name: 'Curso de Táticas Policiais Especiais', code: 'EC-TPE-2026' },
  { name: 'Tiro Defensivo e Armamento Operacional', code: 'EC-TDAO-2026' },
  { name: 'Operações em Ambientes Confinados (CQB)', code: 'EC-CQB-2026' },
  { name: 'Sobrevivência Policial Urbana', code: 'EC-SPU-2026' },
  { name: 'Atendimento Pré-Hospitalar Tático (APH-T)', code: 'EC-APHT-2026' },
  { name: 'Cumprimento de Mandados de Alta Complexidade', code: 'EC-CMAC-2026' },
  { name: 'Instrução e Habilitação em Fuzil e Submetralhadora', code: 'EC-IHFS-2026' },
  { name: 'Gestão de Armeria e Munição', code: 'EC-GAM-2026' },
  { name: 'Inteligência Policial e Investigação Cibernética', code: 'EC-IPIC-2026' }
];

const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

const CFTP_TEAM_NAMES = [
  'Alfa', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel',
  'India', 'Juliet', 'Kilo', 'Lima', 'Mike', 'November', 'Oscar', 'Papa',
  'Quebec', 'Romeo', 'Sierra', 'Tango', 'Uniform', 'Victor', 'Whisky',
  'X-ray', 'Yankee', 'Zulu'
] as const;

function generateDateRange(startStr: string, endStr: string): string[] {
  if (!startStr) return [];
  if (!endStr || endStr < startStr) return [startStr];
  const list: string[] = [];
  const current = new Date(startStr + 'T00:00:00');
  const last = new Date(endStr + 'T00:00:00');
  while (current <= last) {
    list.push(current.toISOString().split('T')[0]);
    current.setDate(current.getDate() + 1);
  }
  return list;
}

interface AcademyModuleProps {
  currentUser: User;
  users: User[];
  weapons: Weapon[];
  ammoStocks: AmmunitionStock[];
  vaultSpaces: VaultSpace[];
  departments: Department[];
  units: Unit[];
  onRefresh: () => void;
  courseTypeFilterProp?: 'Formação' | 'Ensino Continuado';
}

export const AcademyModule: React.FC<AcademyModuleProps> = ({
  currentUser,
  users,
  weapons,
  ammoStocks,
  vaultSpaces,
  departments,
  units,
  onRefresh,
  courseTypeFilterProp
}) => {
  const [activeTab, setActiveTab] = useState<'movements' | 'turmas' | 'cursos'>('movements');
  const [formacaoTab, setFormacaoTab] = useState<'cftp' | 'plano-aula' | 'novo-cftp' | 'gerenciar-equipes' | 'gerenciar-turmas' | 'designar-equipe'>('cftp');

  // --- NOVO CFTP & CFTP LIST STATE ---
  const [cftpEditingId, setCftpEditingId] = useState<string | null>(null);
  const [cftpStartDate, setCftpStartDate] = useState('');
  const [cftpEndDate, setCftpEndDate] = useState('');
  const [cftpModuleRoman, setCftpModuleRoman] = useState<string>('I');
  const [cftpSelectedCareers, setCftpSelectedCareers] = useState<string[]>([]);
  const [cftpLessonPlanId, setCftpLessonPlanId] = useState<string>('');
  const [cftpScheduleRows, setCftpScheduleRows] = useState<CftpModuleScheduleRow[]>([]);
  const [cftpScheduleFileName, setCftpScheduleFileName] = useState('');
  const [cftpPortariaEnabled, setCftpPortariaEnabled] = useState(false);
  const [cftpPortariaNome, setCftpPortariaNome] = useState('');
  const [cftpPortariaProfessores, setCftpPortariaProfessores] = useState<CftpPortariaProfessor[]>([]);
  const [cftpSaving, setCftpSaving] = useState(false);

  // Grupos CFTP: Próximos e Passados começam ocultos por padrão
  const [showProximosCftp, setShowProximosCftp] = useState(false);
  const [showPassadosCftp, setShowPassadosCftp] = useState(false);
  const [expandedCftpScheduleIds, setExpandedCftpScheduleIds] = useState<Record<string, boolean>>({});
  const [cftpScheduleFiltersMap, setCftpScheduleFiltersMap] = useState<
    Record<string, { sigla: string; turma: string; sala: string }>
  >({});
  const [expandedCftpTeamsIds, setExpandedCftpTeamsIds] = useState<Record<string, boolean>>({});
  const [expandedCftpTurmasIds, setExpandedCftpTurmasIds] = useState<Record<string, boolean>>({});
  const [expandedCftpPortariaIds, setExpandedCftpPortariaIds] = useState<Record<string, boolean>>({});
  const [visualizarTurmaFilterMap, setVisualizarTurmaFilterMap] = useState<Record<string, string>>({});
  const [visibleTeamSubjectsMap, setVisibleTeamSubjectsMap] = useState<Record<string, Record<'MEAF' | 'TAP' | 'DP', boolean>>>({});

  // --- GERENCIAR EQUIPES (CFTP EM ANDAMENTO) STATE ---
  const [selectedTeamCourseId, setSelectedTeamCourseId] = useState<string | null>(null);
  const [teamEditingId, setTeamEditingId] = useState<string | null>(null);
  const [teamMateria, setTeamMateria] = useState<'MEAF' | 'TAP' | 'DP'>('MEAF');
  const [teamApelido, setTeamApelido] = useState<string>('Alfa');
  const [teamData1, setTeamData1] = useState<string>('');
  const [teamData2, setTeamData2] = useState<string>('');
  const [teamSlots, setTeamSlots] = useState<Array<{ userId: string; userName: string; searchText: string }>>([
    { userId: '', userName: '', searchText: '' }
  ]);
  const [openTeacherDropdownIdx, setOpenTeacherDropdownIdx] = useState<number | null>(null);
  const [teamSaving, setTeamSaving] = useState(false);

  // --- GERENCIAR TURMAS & ALUNOS CFTP STATE ---
  const [turmaManageCourseId, setTurmaManageCourseId] = useState<string | null>(null);
  const [turmaManageSelectedTurma, setTurmaManageSelectedTurma] = useState<string>('');
  const [turmaManageCommaInput, setTurmaManageCommaInput] = useState<string>('');
  const [turmaManageStagingAlunos, setTurmaManageStagingAlunos] = useState<Array<{ nomeCompleto: string; turma: string; masp: string }>>([]);
  const [turmaManageFileName, setTurmaManageFileName] = useState<string>('');
  const [turmaManageSingleNome, setTurmaManageSingleNome] = useState<string>('');
  const [turmaManageSingleTurma, setTurmaManageSingleTurma] = useState<string>('');
  const [turmaManageSingleMasp, setTurmaManageSingleMasp] = useState<string>('');
  const [turmaManageSaving, setTurmaManageSaving] = useState(false);
  const [editingAlunoCftpId, setEditingAlunoCftpId] = useState<string | null>(null);
  const [editingAlunoCftpForm, setEditingAlunoCftpForm] = useState<{ nomeCompleto: string; turma: string; masp: string }>({
    nomeCompleto: '',
    turma: '',
    masp: ''
  });
  const [savingAlunoCftpEdit, setSavingAlunoCftpEdit] = useState(false);

  // --- DESIGNAR EQUIPE POR TURMA CFTP STATE ---
  const [designarCourseId, setDesignarCourseId] = useState<string>('');
  const [designarTurma, setDesignarTurma] = useState<string>('');
  const [designarMateria, setDesignarMateria] = useState<'MEAF' | 'TAP' | 'DP'>('MEAF');
  const [designarEquipeId, setDesignarEquipeId] = useState<string>('');
  const [designarPrimeiraAula, setDesignarPrimeiraAula] = useState<string>('');
  const [designarUltimaAula, setDesignarUltimaAula] = useState<string>('');
  const [designarEditingId, setDesignarEditingId] = useState<string | null>(null);
  const [designarConsultOpen, setDesignarConsultOpen] = useState<boolean>(false);
  const [designarSaving, setDesignarSaving] = useState<boolean>(false);

  // --- MODAL ADEQUAÇÃO INTELIGENTE DO ESTANDE DE TIRO (CFTP) ---
  const [adequacaoModalState, setAdequacaoModalState] = useState<{
    courseId: string;
    courseLabel: string;
    initialTab: 'resumo' | 'grade' | 'historico' | 'prioridades';
    initialResumo?: CftpAdequacaoResumo | null;
    highlightCreationBanner?: boolean;
  } | null>(null);

  const userDept = departments.find(d => d.id === currentUser.departmentId);
  const effectiveRole = String(currentUser.activeRole || currentUser.role || '');
  const isGeralUser = effectiveRole === 'Geral';
  const isAdminUser = effectiveRole === 'Administrador' || effectiveRole === 'Administrativo';
  const isAcademiaDept = (userDept?.name || '').toUpperCase().includes('ACADEMIA');
  const isProfessorAcadepol = Boolean(
    currentUser?.isTeacher ||
    currentUser?.teacherSubject ||
    currentUser?.professorSigla ||
    currentUser?.professor_sigla ||
    isGeralUser ||
    isAdminUser ||
    (isAcademiaDept && (currentUser.role === 'Administrador' || currentUser.role === 'Armeiro'))
  );
  const canManageCourses =
    isGeralUser ||
    isAdminUser ||
    Boolean(currentUser?.isCourseCoordinator) ||
    Boolean(currentUser?.canManageFormacaoCourses) ||
    Boolean(currentUser?.canManageContinuadoCourses) ||
    Boolean(currentUser?.canCreateAcademyCourses) ||
    ((currentUser.role === 'Administrador' || currentUser.role === 'Armeiro') && isAcademiaDept) ||
    isProfessorAcadepol;

  if (!canManageCourses) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-4 max-w-2xl mx-auto my-12 shadow-2xl">
        <div className="w-16 h-16 bg-amber-500/10 border border-amber-500/30 rounded-full flex items-center justify-center mx-auto text-amber-400">
          <GraduationCap className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-slate-100">Acesso Restrito - Gestão de Cursos</h2>
        <p className="text-xs text-slate-400 leading-relaxed">
          Apenas usuários do perfil <strong className="text-amber-400">Geral</strong>, <strong className="text-amber-400">Coordenadores de Curso</strong>, <strong className="text-amber-400">Professores da Acadepol</strong> e usuários <strong className="text-amber-400">Administradores e Armeiros</strong> vinculados ao departamento <strong className="text-slate-200">ACADEMIA DE POLICIA</strong> têm permissão para gerenciar cursos da Academia.
        </p>
      </div>
    );
  }

  // Server state getters
  const academyCourses = storage.getAcademyCourses();
  const qualCourses = storage.getCourses();
  const calibers = storage.getCalibers();
  const availableWeaponTypes = storage.getAvailableWeaponTypes();
  const weaponBoxes = storage.getWeaponBoxes();
  const boxReplacements = storage.getWeaponBoxReplacements();
  const courseClasses = storage.getCourseClasses();
  const courseMovements = storage.getCourseMovements();
  const lessonPlans = storage.getLessonPlans();
  const calendarRecords = storage.getCalendarRecords();
  const equipesProfessoresCftp = storage.getEquipesProfessoresCftp();
  const turmasCftp = storage.getTurmasCftp();
  const alunosTurmaCftp = storage.getAlunosTurmaCftp();
  const designacoesEquipeCftp = storage.getDesignacoesEquipeCftp();

  const formacaoLessonPlans = React.useMemo(() => {
    const userSubj = String(currentUser?.coordinatorSubject || currentUser?.teacherSubject || '').toUpperCase().trim();
    return lessonPlans
      .filter(p => String(p.type || '').toLowerCase().includes('formação'))
      .slice()
      .sort((a, b) => {
        const aMatch = userSubj && String(a.subject || '').toUpperCase().trim() === userSubj ? 1 : 0;
        const bMatch = userSubj && String(b.subject || '').toUpperCase().trim() === userSubj ? 1 : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
        const da = a.effectiveDate || a.createdAt || String(a.year || '');
        const db = b.effectiveDate || b.createdAt || String(b.year || '');
        return db.localeCompare(da);
      });
  }, [lessonPlans, currentUser?.coordinatorSubject, currentUser?.teacherSubject]);

  const formatLessonPlanSelectLabel = (plan: LessonPlan): string => {
    const subj = String(plan.subject || 'MEAF').toUpperCase().trim();
    const lessonsTotal = plan.lessonCount || (Array.isArray(plan.lessonsData) ? plan.lessonsData.length : 0);
    const rawYear = plan.year
      ? String(plan.year)
      : (String(plan.effectiveDate || '').match(/\d{4}/)?.[0] || String(new Date().getFullYear()));
    const vigPart = `Ano Vigente: ${rawYear}`;
    const careersDisplay = Array.isArray(plan.careers) && plan.careers.length > 0
      ? plan.careers.join(', ')
      : (plan.career || '');
    const careerPart = careersDisplay ? ` • ${careersDisplay}` : '';
    return `[${subj}] ${plan.name}${careerPart} (${vigPart} · ${lessonsTotal} aula${lessonsTotal === 1 ? '' : 's'})`;
  };

  const availableCalendarTurmas = React.useMemo(() => {
    const set = new Set<string>();
    calendarRecords.forEach(r => {
      if (r.turma_calendario && r.turma_calendario.trim()) {
        set.add(formatTurmaCode(r.turma_calendario));
      }
    });
    return Array.from(set).sort();
  }, [calendarRecords]);

  const filteredMovements = courseMovements.filter(mov => {
    if (courseTypeFilterProp) {
      if ((mov as any).type && (mov as any).type !== courseTypeFilterProp) return false;
      const linkedCourse = academyCourses.find(ac => ac.name === mov.courseName || ac.id === mov.courseId);
      if (linkedCourse && linkedCourse.type !== courseTypeFilterProp) return false;
    }
    return true;
  });

  const filteredClasses = courseClasses.filter(cls => {
    if (courseTypeFilterProp) {
      if ((cls as any).type && (cls as any).type !== courseTypeFilterProp) return false;
      const linkedCourse = academyCourses.find(ac => ac.id === cls.courseId);
      if (linkedCourse && linkedCourse.type !== courseTypeFilterProp) return false;
    }
    return true;
  });

  // --- QUALIFICATION / HABILITAÇÃO COURSES MANAGEMENT STATE ---
  const [showManageCoursesModal, setShowManageCoursesModal] = useState(false);
  const [editingQualCourse, setEditingQualCourse] = useState<Course | null>(null);
  const [qualCourseName, setQualCourseName] = useState('');
  const [qualSelectedWeaponTypes, setQualSelectedWeaponTypes] = useState<string[]>([]);
  const [qualSelectedModels, setQualSelectedModels] = useState<string[]>([]);
  const [qualShotsPerStudent, setQualShotsPerStudent] = useState<number>(50);
  const [qualShotsPerWeaponType, setQualShotsPerWeaponType] = useState<Record<string, number>>({});
  const [qualDeptId, setQualDeptId] = useState<string>('');
  const [qualModalError, setQualModalError] = useState('');
  const [qualModalSuccess, setQualModalSuccess] = useState('');

  const getAcadepolDeptId = () => {
    const acadDept = departments.find(d => d.name.toUpperCase().includes('ACADEMIA') || d.code === 'ACADEPOL') || departments[0];
    return acadDept?.id || 'dept-acad';
  };

  const handleOpenQualCourseModal = (c?: Course) => {
    setQualModalError('');
    setQualModalSuccess('');
    const acadId = getAcadepolDeptId();
    if (c) {
      setEditingQualCourse(c);
      setQualCourseName(c.name);
      setQualSelectedWeaponTypes(c.allowedWeaponTypes || []);
      setQualSelectedModels(c.allowedModels || []);
      setQualShotsPerStudent(c.shotsPerStudent || 50);
      setQualShotsPerWeaponType(c.shotsPerWeaponType || {});
      setQualDeptId(c.departmentId || acadId);
    } else {
      setEditingQualCourse(null);
      setQualCourseName('');
      setQualSelectedWeaponTypes([]);
      setQualSelectedModels([]);
      setQualShotsPerStudent(50);
      setQualShotsPerWeaponType({});
      setQualDeptId(acadId);
    }
    setShowManageCoursesModal(true);
  };

  const handleSaveQualCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setQualModalError('');
    setQualModalSuccess('');
    if (!qualCourseName.trim()) {
      setQualModalError('Informe o nome do curso.');
      return;
    }
    if (qualSelectedWeaponTypes.length === 0) {
      setQualModalError('Selecione pelo menos um Tipo de Arma para o curso.');
      return;
    }

    const acadId = getAcadepolDeptId();

    // Calculate total shots per student
    let totalShots = 0;
    qualSelectedWeaponTypes.forEach(type => {
      totalShots += Number(qualShotsPerWeaponType[type] || 0);
    });
    if (totalShots === 0) totalShots = qualShotsPerStudent || 50;

    try {
      if (editingQualCourse) {
        await storage.updateCourse(editingQualCourse.id, {
          name: qualCourseName.trim(),
          allowedWeaponTypes: qualSelectedWeaponTypes,
          allowedModels: qualSelectedModels,
          shotsPerStudent: totalShots,
          shotsPerWeaponType: qualShotsPerWeaponType,
          departmentId: acadId
        });
        setQualModalSuccess('Curso de Habilitação atualizado com sucesso!');
      } else {
        await storage.addCourse({
          name: qualCourseName.trim(),
          allowedWeaponTypes: qualSelectedWeaponTypes,
          allowedModels: qualSelectedModels,
          allowedCalibers: [],
          shotsPerStudent: totalShots,
          shotsPerWeaponType: qualShotsPerWeaponType,
          departmentId: acadId
        });
        setQualModalSuccess('Novo curso de Habilitação cadastrado com sucesso!');
      }
      setQualCourseName('');
      setQualSelectedWeaponTypes([]);
      setQualSelectedModels([]);
      setQualShotsPerStudent(50);
      setQualShotsPerWeaponType({});
      setEditingQualCourse(null);
      onRefresh();
    } catch (err: any) {
      setQualModalError(err.message || 'Erro ao salvar curso de habilitação.');
    }
  };

  const handleDeleteQualCourse = async (id: string, name: string) => {
    if (!window.confirm(`Deseja realmente excluir o curso "${name}"?`)) return;
    try {
      await storage.deleteCourse(id);
      setQualModalSuccess(`Curso "${name}" excluído com sucesso.`);
      onRefresh();
    } catch (err: any) {
      setQualModalError(err.message || 'Erro ao excluir curso.');
    }
  };

  // --- CURSOS TAB FILTERS ---
  const [courseSearchName, setCourseSearchName] = useState('');
  const [courseDeptFilter, setCourseDeptFilter] = useState('');
  const [courseTypeFilter, setCourseTypeFilter] = useState('');
  const [courseMonthFilter, setCourseMonthFilter] = useState('');
  const [courseYearFilter, setCourseYearFilter] = useState('');
  const [courseDateStatusFilter, setCourseDateStatusFilter] = useState<'futuros' | 'todos' | 'passados'>('futuros');

  const todayStr = new Date().toISOString().split('T')[0];

  const allUnifiedCourses = [
    ...academyCourses.map(ac => {
      const locationDept = ac.type === 'Formação'
        ? 'ACADEPOL'
        : (ac.locationDepartmentName || ac.departmentName || 'ACADEPOL');
      const teachingDept = ac.type === 'Formação'
        ? 'ACADEPOL'
        : (ac.teachingDepartmentName || ac.departmentName || 'ACADEPOL');
      const deptId = departments.find(d => d.name === locationDept)?.id || '';

      return {
        id: ac.id,
        name: ac.name,
        type: ac.type as 'Formação' | 'Ensino Continuado',
        code: ac.code || 'N/A',
        departmentId: deptId,
        departmentName: locationDept,
        locationDepartmentName: locationDept,
        teachingDepartmentName: teachingDept,
        dates: ac.dates || [],
        startDate: ac.startDate,
        endDate: ac.endDate,
        subject: ac.subject,
        durationDays: ac.durationDays,
        module: ac.module,
        allowedWeaponTypes: [] as string[],
        allowedModels: [] as string[],
        shotsPerStudent: 0,
        shotsPerWeaponType: undefined as Record<string, number> | undefined,
        isQualification: false,
        rawAcademy: ac,
        rawQual: null as Course | null
      };
    })
  ];

  const filteredUnifiedCourses = allUnifiedCourses.filter(c => {
    if (courseTypeFilterProp && c.type !== courseTypeFilterProp) return false;

    if (courseSearchName.trim()) {
      const term = courseSearchName.toLowerCase();
      const matchName = c.name.toLowerCase().includes(term);
      const matchModels = c.allowedModels.some(m => m.toLowerCase().includes(term));
      const matchTypes = c.allowedWeaponTypes.some(wt => wt.toLowerCase().includes(term));
      if (!matchName && !matchModels && !matchTypes) return false;
    }

    if (courseDeptFilter && courseDeptFilter !== 'TODOS') {
      if (c.departmentId !== courseDeptFilter && c.departmentName !== courseDeptFilter) return false;
    }

    if (courseTypeFilter && courseTypeFilter !== 'TODOS') {
      if (c.type !== courseTypeFilter) return false;
    }

    if (courseMonthFilter && courseMonthFilter !== 'TODOS') {
      const hasMonth = c.dates.some(d => {
        const parts = d.split('-');
        return parts.length >= 2 && parts[1] === courseMonthFilter;
      });
      if (c.dates.length > 0 && !hasMonth) return false;
    }

    if (courseYearFilter && courseYearFilter !== 'TODOS') {
      const hasYear = c.dates.some(d => d.startsWith(courseYearFilter));
      if (c.dates.length > 0 && !hasYear) return false;
    }

    if (courseDateStatusFilter === 'futuros') {
      if (c.dates.length > 0) {
        const hasFutureDate = c.dates.some(d => d >= todayStr);
        if (!hasFutureDate) return false;
      }
    } else if (courseDateStatusFilter === 'passados') {
      if (c.dates.length === 0) return false;
      const allPast = c.dates.every(d => d < todayStr);
      if (!allPast) return false;
    }

    return true;
  });

  // Ordenação cronológica por data (mais próximos de ocorrer primeiro)
  const sortedUnifiedCourses = [...filteredUnifiedCourses].sort((a, b) => {
    const getPrimaryDate = (c: typeof a) => {
      if (c.dates && c.dates.length > 0) {
        const futureDates = c.dates.filter(d => d >= todayStr).sort();
        if (futureDates.length > 0) return futureDates[0];
        return [...c.dates].sort()[0];
      }
      return '9999-12-31';
    };
    const dateA = getPrimaryDate(a);
    const dateB = getPrimaryDate(b);
    return dateA.localeCompare(dateB);
  });

  // Permission check for deleting courses
  const canDeleteCourse =
    isGeralUser ||
    isAdminUser ||
    Boolean(currentUser?.isCourseCoordinator) ||
    Boolean(currentUser?.canManageFormacaoCourses) ||
    Boolean(currentUser?.canManageContinuadoCourses);

  const canManageFormacaoTeams =
    isGeralUser ||
    isAdminUser ||
    Boolean(currentUser?.canManageFormacaoCourses);

  const canManageFormacaoTurmas =
    isGeralUser ||
    isAdminUser ||
    Boolean(currentUser?.canManageFormacaoCourses) ||
    Boolean(currentUser?.isCourseCoordinator) ||
    Boolean(currentUser?.canCreateAcademyCourses);

  // Feedback messages
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'course' | 'box' | 'class' | 'plan' | 'movement' | 'equipe-cftp' | 'turma-cftp' | 'aluno-cftp' | 'designacao-equipe-cftp'; id: string; name: string } | null>(null);

  // Edit Mapa de Aula state
  const [showEditMovModal, setShowEditMovModal] = useState(false);
  const [editingMovement, setEditingMovement] = useState<CourseMovement | null>(null);
  const [editMovTeacherName, setEditMovTeacherName] = useState('');
  const [editMovLessonNumber, setEditMovLessonNumber] = useState<number>(1);
  const [editMovLessonPlanName, setEditMovLessonPlanName] = useState('');
  const [editMovAmmoSupplied, setEditMovAmmoSupplied] = useState<number>(0);
  const [editMovNotes, setEditMovNotes] = useState('');

  // Selected receipt for printing
  const [selectedReceiptMovement, setSelectedReceiptMovement] = useState<CourseMovement | null>(null);

  // Teachers list
  const teachers = users.filter(u => u.isTeacher || u.role === 'Geral' || u.role === 'Administrador' || u.role === 'Armeiro');

  // Available weapons for boxes or movements (excluding weapons already assigned to any weapon box)
  const allBoxedWeaponIds = weaponBoxes.flatMap(b => b.weaponIds || []);
  const availableWeapons = weapons.filter(w => (w.status === 'Disponível' || w.status === 'No Cofre') && !allBoxedWeaponIds.includes(w.id));

  // --- 1. COURSE FORM STATE ---
  const [showCourseModal, setShowCourseModal] = useState(false);
  const [editingCourse, setEditingCourse] = useState<AcademyCourse | null>(null);
  const [courseName, setCourseName] = useState('');
  const [courseType, setCourseType] = useState<'Formação' | 'Ensino Continuado'>('Formação');
  const [courseModuleRoman, setCourseModuleRoman] = useState<string>('I');
  const [courseCode, setCourseCode] = useState('');
  const [courseDepartment, setCourseDepartment] = useState('');
  const [courseTeachingDept, setCourseTeachingDept] = useState('');
  const [courseLocationDept, setCourseLocationDept] = useState('');
  const [courseDurationDays, setCourseDurationDays] = useState<number>(1);
  const [courseSubject, setCourseSubject] = useState<string>('MEAF');
  const [courseStartDate, setCourseStartDate] = useState('');
  const [courseEndDate, setCourseEndDate] = useState('');
  const [courseLessonPlanId, setCourseLessonPlanId] = useState('');
  const [courseDates, setCourseDates] = useState<string[]>([]);
  const [calendarDate, setCalendarDate] = useState<Date>(new Date());

  const handleOpenCourseModal = (param?: 'Formação' | 'Ensino Continuado' | AcademyCourse) => {
    if (typeof param === 'object' && param !== null) {
      setEditingCourse(param);
      setCourseName(param.name);
      setCourseType(param.type);
      setCourseCode(param.code || '');
      setCourseDepartment(param.departmentName || (param.type === 'Formação' ? 'ACADEPOL' : ''));
      setCourseTeachingDept(param.teachingDepartmentName || param.departmentName || 'ACADEPOL');
      setCourseLocationDept(param.locationDepartmentName || 'ACADEPOL');
      setCourseDurationDays(param.durationDays || (param.dates && param.dates.length ? param.dates.length : 1));
      setCourseSubject(param.subject || 'MEAF');
      setCourseDates(param.dates || []);
      setCourseStartDate(param.startDate || (param.dates && param.dates.length > 0 ? param.dates[0] : ''));
      setCourseEndDate(param.endDate || (param.dates && param.dates.length > 1 ? param.dates[param.dates.length - 1] : (param.dates && param.dates.length === 1 ? param.dates[0] : '')));
      setCourseModuleRoman(param.module ? param.module.replace('Módulo ', '') : 'I');
      setCourseLessonPlanId(param.lessonPlanId || '');
    } else {
      const selectedType = courseTypeFilterProp || (typeof param === 'string' ? param : 'Formação');
      setEditingCourse(null);
      setCourseType(selectedType);
      setCourseDates([]);
      setCourseStartDate('');
      setCourseEndDate('');
      setCourseLessonPlanId('');

      if (selectedType === 'Formação') {
        setCourseName('Curso de Formação de Policiais Civis');
        setCourseModuleRoman('I');
        setCourseCode('CFTP - Módulo I');
        setCourseDepartment('ACADEPOL');
        setCourseTeachingDept('ACADEPOL');
        setCourseLocationDept('ACADEPOL');
        setCourseDurationDays(1);
        setCourseSubject('MEAF');
      } else {
        const firstCat = ACADEPOL_CATALOG[0];
        setCourseName(firstCat.name);
        setCourseCode(firstCat.code);
        const defaultDept = departments[0]?.name || 'ACADEPOL';
        setCourseDepartment(defaultDept);
        setCourseTeachingDept('ACADEPOL');
        setCourseLocationDept(defaultDept);
        setCourseDurationDays(1);
        setCourseSubject('MEAF');
      }
    }
    setCalendarDate(new Date());
    setShowCourseModal(true);
  };

  const handleModuleRomanChange = (roman: string) => {
    setCourseModuleRoman(roman);
    setCourseCode(`CFTP - Módulo ${roman}`);
  };

  const handleEnsinoContinuadoNameChange = (nameVal: string) => {
    setCourseName(nameVal);
    const found = ACADEPOL_CATALOG.find(c => c.name === nameVal);
    if (found) {
      setCourseCode(found.code);
    } else {
      const initials = nameVal.split(' ').map(w => w[0]).join('').toUpperCase().replace(/[^A-Z]/g, '');
      setCourseCode(`EC-${initials.slice(0, 4)}-2026`);
    }
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseName.trim()) {
      showTopAlert('Informe o nome do curso.', 'warning');
      return;
    }
    if (!courseCode.trim()) {
      showTopAlert('Informe o código do curso.', 'warning');
      return;
    }

    let finalDates: string[] = [];
    if (courseType === 'Formação') {
      if (!courseStartDate || !courseEndDate) {
        showTopAlert('Informe a data de início e a data final do curso de Formação.', 'warning');
        return;
      }
      if (!courseLessonPlanId) {
        showTopAlert('Selecione qual Plano de Aula este Curso de Formação irá utilizar.', 'warning');
        return;
      }
      finalDates = [courseStartDate, courseEndDate];
    } else {
      // Ensino Continuado
      finalDates = [...courseDates].sort();
      if (finalDates.length === 0) {
        showTopAlert('Selecione pelo menos uma data no calendário para o curso de Ensino Continuado.', 'warning');
        return;
      }
    }

    const selectedCoursePlan = formacaoLessonPlans.find(p => p.id === courseLessonPlanId);

    try {
      const res = await storage.saveAcademyCourse({
        id: editingCourse?.id,
        name: courseName.trim(),
        type: courseType,
        code: courseCode.trim(),
        departmentName: courseType === 'Formação' ? courseDepartment.trim() || 'ACADEPOL' : courseTeachingDept.trim() || 'ACADEPOL',
        startDate: courseType === 'Formação' ? courseStartDate : undefined,
        endDate: courseType === 'Formação' ? courseEndDate : undefined,
        module: courseType === 'Formação' ? `Módulo ${courseModuleRoman}` : undefined,
        lessonPlanId: courseType === 'Formação' ? courseLessonPlanId : undefined,
        lessonPlanName: courseType === 'Formação' ? (selectedCoursePlan?.name || editingCourse?.lessonPlanName) : undefined,
        teachingDepartmentName: courseType === 'Ensino Continuado' ? (courseTeachingDept.trim() || 'ACADEPOL') : undefined,
        locationDepartmentName: courseType === 'Ensino Continuado' ? (courseLocationDept.trim() || 'ACADEPOL') : undefined,
        durationDays: courseType === 'Ensino Continuado' ? (Number(courseDurationDays) || finalDates.length || 1) : undefined,
        subject: courseType === 'Ensino Continuado' ? courseSubject : undefined,
        dates: finalDates
      });
      if (!res.success) throw new Error(res.error);
      setSuccessMsg('Curso salvo com sucesso!');
      setShowCourseModal(false);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao salvar curso.');
    }
  };

  // --- CFTP (NOVO CFTP / CFTP) HANDLERS ---
  const normalizeHeaderKey = (raw: string) =>
    String(raw || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ');

  const formatExcelDateCell = (val: any): string => {
    if (val === null || val === undefined || val === '') return '';
    if (val instanceof Date && !isNaN(val.getTime())) {
      const dd = String(val.getDate()).padStart(2, '0');
      const mm = String(val.getMonth() + 1).padStart(2, '0');
      const yyyy = val.getFullYear();
      return `${dd}/${mm}/${yyyy}`;
    }
    if (typeof val === 'number' && val > 20000) {
      const parsed = XLSX.SSF.parse_date_code(val);
      if (parsed && parsed.y && parsed.m && parsed.d) {
        return `${String(parsed.d).padStart(2, '0')}/${String(parsed.m).padStart(2, '0')}/${parsed.y}`;
      }
    }
    const str = String(val).trim();
    const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
      return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
    }
    return str;
  };

  const formatExcelTimeCell = (val: any): string => {
    if (val === null || val === undefined || val === '') return '';
    if (val instanceof Date && !isNaN(val.getTime())) {
      return `${String(val.getHours()).padStart(2, '0')}:${String(val.getMinutes()).padStart(2, '0')}`;
    }
    if (typeof val === 'number' && val >= 0 && val < 1) {
      const totalMinutes = Math.round(val * 24 * 60);
      const hh = String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0');
      const mm = String(totalMinutes % 60).padStart(2, '0');
      return `${hh}:${mm}`;
    }
    return String(val).trim();
  };

  const parseCftpScheduleDateToIso = (raw?: string): string => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    const brMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (brMatch) return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
    const dashBrMatch = trimmed.match(/^(\d{2})-(\d{2})-(\d{4})/);
    if (dashBrMatch) return `${dashBrMatch[3]}-${dashBrMatch[2]}-${dashBrMatch[1]}`;
    return '';
  };

  const extractCftpScheduleDateRange = (
    rows: CftpModuleScheduleRow[]
  ): { firstIso: string; lastIso: string } | null => {
    const isoDates = rows
      .map(r => parseCftpScheduleDateToIso(r.data))
      .filter(Boolean)
      .sort();
    if (isoDates.length === 0) return null;
    return {
      firstIso: isoDates[0],
      lastIso: isoDates[isoDates.length - 1]
    };
  };

  const handleCftpExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setErrorMsg('A planilha selecionada não possui abas válidas.');
        return;
      }
      const ws = workbook.Sheets[firstSheetName];
      const rawRows: Record<string, any>[] = XLSX.utils.sheet_to_json(ws, { defval: '' });

      if (!rawRows || rawRows.length === 0) {
        setErrorMsg('A planilha importada está vazia.');
        return;
      }

      // Mapeia EXCLUSIVAMENTE as colunas: Data, Horário, Turma, Sigla, Disciplina, Sala
      // Ignora qualquer outra coluna existente no arquivo Excel
      const parsedRows: CftpModuleScheduleRow[] = [];
      for (const row of rawRows) {
        const keyMap: Record<string, string> = {};
        for (const rawKey of Object.keys(row)) {
          keyMap[normalizeHeaderKey(rawKey)] = rawKey;
        }

        const dataRaw = keyMap['data'] !== undefined ? row[keyMap['data']] : '';
        const horarioRaw = keyMap['horario'] !== undefined ? row[keyMap['horario']] : '';
        const turmaRaw = keyMap['turma'] !== undefined ? row[keyMap['turma']] : '';
        const siglaRaw = keyMap['sigla'] !== undefined ? row[keyMap['sigla']] : '';
        const disciplinaRaw = keyMap['disciplina'] !== undefined ? row[keyMap['disciplina']] : '';
        const salaRaw = keyMap['sala'] !== undefined ? row[keyMap['sala']] : '';

        const entry: CftpModuleScheduleRow = {
          data: formatExcelDateCell(dataRaw),
          horario: formatExcelTimeCell(horarioRaw),
          turma: String(turmaRaw || '').trim(),
          sigla: String(siglaRaw || '').trim(),
          disciplina: String(disciplinaRaw || '').trim(),
          sala: String(salaRaw || '').trim()
        };

        if (entry.data || entry.horario || entry.turma || entry.sigla || entry.disciplina || entry.sala) {
          parsedRows.push(entry);
        }
      }

      if (parsedRows.length === 0) {
        setErrorMsg('Nenhuma linha válida encontrada com as colunas esperadas (Data, Horário, Turma, Sigla, Disciplina, Sala).');
        return;
      }

      const range = extractCftpScheduleDateRange(parsedRows);
      setCftpScheduleRows(parsedRows);
      setCftpScheduleFileName(file.name);
      if (range) {
        setCftpStartDate(range.firstIso);
        setCftpEndDate(range.lastIso);
      }
      setErrorMsg('');
      setSuccessMsg(
        range
          ? `Horário do módulo importado: ${parsedRows.length} registro(s) de "${file.name}". Período do curso definido automaticamente pela 1ª e última aula (${formatBrDate(range.firstIso)} a ${formatBrDate(range.lastIso)}).`
          : `Horário do módulo importado: ${parsedRows.length} registro(s) carregado(s) do arquivo "${file.name}".`
      );
    } catch (err: any) {
      setErrorMsg(`Erro ao ler arquivo Excel: ${err.message || 'formato inválido'}`);
    } finally {
      e.target.value = '';
    }
  };

  const toggleCftpCareer = (careerName: string) => {
    setCftpSelectedCareers(prev =>
      prev.includes(careerName) ? prev.filter(c => c !== careerName) : [...prev, careerName]
    );
  };

  const resetCftpForm = () => {
    setCftpEditingId(null);
    setCftpStartDate('');
    setCftpEndDate('');
    setCftpModuleRoman('I');
    setCftpSelectedCareers([]);
    setCftpLessonPlanId('');
    setCftpScheduleRows([]);
    setCftpScheduleFileName('');
    setCftpPortariaEnabled(false);
    setCftpPortariaNome('');
    setCftpPortariaProfessores([]);
  };

  const handleEditCftpCourse = (crs: AcademyCourse) => {
    setCftpEditingId(crs.id);
    setCftpStartDate(crs.startDate ? crs.startDate.slice(0, 10) : '');
    setCftpEndDate(crs.endDate ? crs.endDate.slice(0, 10) : '');
    const rawRoman = (crs.module || '').replace(/M[óo]dulo\s*/i, '').trim();
    setCftpModuleRoman(ROMAN_NUMERALS.includes(rawRoman) ? rawRoman : 'I');
    const existingCareers = Array.isArray(crs.careers) && crs.careers.length > 0
      ? crs.careers
      : (crs.career ? String(crs.career).split(',').map(s => s.trim()).filter(Boolean) : []);
    setCftpSelectedCareers(existingCareers);
    setCftpLessonPlanId(crs.lessonPlanId || '');
    setCftpScheduleRows(Array.isArray(crs.moduleSchedule) ? crs.moduleSchedule : []);
    setCftpScheduleFileName(crs.scheduleFileName || '');
    const existingPortProfs = Array.isArray(crs.portariaProfessores) ? crs.portariaProfessores : [];
    const existingPortNome = String(crs.portariaNome || '').trim().slice(0, 15);
    setCftpPortariaEnabled(Boolean(existingPortNome || existingPortProfs.length > 0));
    setCftpPortariaNome(existingPortNome);
    setCftpPortariaProfessores(existingPortProfs);
    setFormacaoTab('novo-cftp');
  };

  const handleSaveCftpCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const scheduleRange = extractCftpScheduleDateRange(cftpScheduleRows);
    const resolvedStartDate = scheduleRange ? scheduleRange.firstIso : cftpStartDate;
    const resolvedEndDate = scheduleRange ? scheduleRange.lastIso : cftpEndDate;

    if (!resolvedStartDate || !resolvedEndDate) {
      setErrorMsg('Importe o arquivo de horário ou informe a Data de início e a Data final do módulo.');
      return;
    }
    if (resolvedEndDate < resolvedStartDate) {
      setErrorMsg('A Data final deve ser igual ou posterior à Data de início.');
      return;
    }
    if (cftpSelectedCareers.length === 0) {
      setErrorMsg('Selecione pelo menos uma carreira para o CFTP.');
      return;
    }
    if (!cftpLessonPlanId) {
      setErrorMsg('Selecione qual Plano de Aula este CFTP irá utilizar.');
      return;
    }
    const cleanPortariaNome = cftpPortariaEnabled ? cftpPortariaNome.trim() : '';
    if (cleanPortariaNome.length > 15) {
      setErrorMsg('O nome da portaria deve conter no máximo 15 caracteres.');
      return;
    }
    if (cftpPortariaEnabled && cftpPortariaProfessores.length > 0 && !cleanPortariaNome) {
      setErrorMsg('Informe o nome da portaria (até 15 caracteres) para os professores selecionados.');
      return;
    }

    const selectedCftpPlan = formacaoLessonPlans.find(p => p.id === cftpLessonPlanId);

    setCftpSaving(true);
    try {
      const moduleLabel = `Módulo ${cftpModuleRoman}`;
      const moduleIdx = ROMAN_NUMERALS.indexOf(cftpModuleRoman);
      const yearPart = resolvedStartDate.slice(0, 4) || String(new Date().getFullYear());
      const res = await storage.saveAcademyCourse({
        id: cftpEditingId || undefined,
        name: `CFTP - ${moduleLabel}`,
        type: 'Formação',
        code: `CFTP-${cftpModuleRoman}-${yearPart}`,
        career: cftpSelectedCareers.join(', '),
        careers: cftpSelectedCareers,
        module: moduleLabel,
        moduleNumber: moduleIdx >= 0 ? moduleIdx + 1 : 1,
        startDate: resolvedStartDate,
        endDate: resolvedEndDate,
        dates: [resolvedStartDate, resolvedEndDate],
        departmentName: 'ACADEPOL',
        moduleSchedule: cftpScheduleRows,
        scheduleFileName: cftpScheduleFileName || undefined,
        lessonPlanId: cftpLessonPlanId,
        lessonPlanName: selectedCftpPlan?.name || undefined,
        portariaNome: cftpPortariaEnabled ? (cleanPortariaNome || null) : null,
        portariaProfessores: cftpPortariaEnabled ? cftpPortariaProfessores : []
      });
      if (!res.success) throw new Error(res.error || 'Erro ao salvar CFTP.');

      const createdOrUpdatedId = res.id || cftpEditingId || '';
      const hadSchedule = cftpScheduleRows.length > 0;
      setSuccessMsg(cftpEditingId ? `CFTP (${moduleLabel}) atualizado com sucesso!` : `CFTP (${moduleLabel}) criado com sucesso!`);
      resetCftpForm();
      setFormacaoTab('cftp');
      onRefresh();

      if (createdOrUpdatedId && (res.adequacaoResumo || hadSchedule)) {
        setAdequacaoModalState({
          courseId: createdOrUpdatedId,
          courseLabel: `CFTP - ${moduleLabel}`,
          initialTab: 'resumo',
          initialResumo: res.adequacaoResumo || null,
          highlightCreationBanner: true
        });
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao salvar CFTP.');
    } finally {
      setCftpSaving(false);
    }
  };

  // --- GERENCIAR EQUIPES (CFTP EM ANDAMENTO) HELPERS & HANDLERS ---
  const getLoggedUserDefaultSubject = (): 'MEAF' | 'TAP' | 'DP' => {
    const raw = (currentUser?.coordinatorSubject || currentUser?.teacherSubject || 'MEAF').toUpperCase().trim();
    if (raw === 'TAP' || raw === 'DP' || raw === 'MEAF') return raw;
    return 'MEAF';
  };

  const formatCftpCourseLabel = (crs: AcademyCourse): string => {
    const mod = (crs.module || '').trim();
    const code = (crs.code || '').trim();
    if (mod && code) return `${mod} - ${code}`;
    if (mod) return `${mod} - ${crs.name}`;
    return code ? `${crs.name} - ${code}` : crs.name;
  };

  const getFirstAvailableTeamName = (
    cursoId: string,
    materia: 'MEAF' | 'TAP' | 'DP',
    ignoreTeamId?: string | null,
    extraUsedName?: string
  ): string => {
    const usedNames = new Set(
      equipesProfessoresCftp
        .filter(
          eq =>
            eq.cursoId === cursoId &&
            (eq.materia || '').toUpperCase().trim() === materia &&
            eq.id !== ignoreTeamId
        )
        .map(eq => (eq.apelidoEquipe || '').trim().toLowerCase())
    );
    if (extraUsedName) {
      usedNames.add(extraUsedName.trim().toLowerCase());
    }
    const available = CFTP_TEAM_NAMES.find(name => !usedNames.has(name.toLowerCase()));
    return available || CFTP_TEAM_NAMES[0];
  };

  const resetTeamFormForCourse = (
    crs: AcademyCourse | null,
    justSaved?: { materia: 'MEAF' | 'TAP' | 'DP'; apelido: string }
  ) => {
    const defaultMat = getLoggedUserDefaultSubject();
    setTeamEditingId(null);
    setTeamMateria(defaultMat);
    const extraUsed = justSaved && justSaved.materia === defaultMat ? justSaved.apelido : undefined;
    setTeamApelido(crs ? getFirstAvailableTeamName(crs.id, defaultMat, null, extraUsed) : 'Alfa');
    const sDate = (crs?.startDate || (crs?.dates && crs.dates[0]) || '').slice(0, 10);
    const eDate = (crs?.endDate || (crs?.dates && crs.dates.length > 1 ? crs.dates[crs.dates.length - 1] : sDate) || '').slice(0, 10);
    setTeamData1(sDate);
    setTeamData2(eDate);
    setTeamSlots([{ userId: '', userName: '', searchText: '' }]);
    setOpenTeacherDropdownIdx(null);
  };

  const handleSelectActiveCourseForTeams = (crs: AcademyCourse) => {
    if (!canManageFormacaoTeams) return;
    setSelectedTeamCourseId(crs.id);
    resetTeamFormForCourse(crs);
    setErrorMsg('');
    setFormacaoTab('gerenciar-equipes');
  };

  const handleOpenGerenciarEquipesTab = () => {
    if (!canManageFormacaoTeams) return;
    const nowLocal = new Date();
    const todayStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;
    const activeFormacao = academyCourses.filter(c => {
      if (c.type !== 'Formação') return false;
      const sDate = (c.startDate || (c.dates && c.dates[0]) || '').slice(0, 10);
      const eDate = (c.endDate || (c.dates && c.dates.length > 1 ? c.dates[c.dates.length - 1] : sDate) || '').slice(0, 10);
      if (sDate && todayStr < sDate) return false;
      if (eDate && todayStr > eDate) return false;
      return true;
    });
    const currentSelected = activeFormacao.find(c => c.id === selectedTeamCourseId) || activeFormacao[0] || null;
    if (currentSelected && currentSelected.id !== selectedTeamCourseId) {
      setSelectedTeamCourseId(currentSelected.id);
      resetTeamFormForCourse(currentSelected);
    } else if (currentSelected && !teamEditingId) {
      resetTeamFormForCourse(currentSelected);
    }
    setErrorMsg('');
    setSuccessMsg('');
    setFormacaoTab('gerenciar-equipes');
  };

  const handleCancelTeamCadastro = () => {
    setTeamEditingId(null);
    setTeamSlots([{ userId: '', userName: '', searchText: '' }]);
    setOpenTeacherDropdownIdx(null);
    setErrorMsg('');
    setSuccessMsg('');
    setFormacaoTab('cftp');
  };

  const handleTeamMateriaChange = (newMateria: 'MEAF' | 'TAP' | 'DP') => {
    setTeamMateria(newMateria);
    setOpenTeacherDropdownIdx(null);
    if (selectedTeamCourseId) {
      const isCurrentTaken = equipesProfessoresCftp.some(
        eq =>
          eq.cursoId === selectedTeamCourseId &&
          (eq.materia || '').toUpperCase().trim() === newMateria &&
          (eq.apelidoEquipe || '').trim().toLowerCase() === teamApelido.trim().toLowerCase() &&
          eq.id !== teamEditingId
      );
      if (isCurrentTaken) {
        setTeamApelido(getFirstAvailableTeamName(selectedTeamCourseId, newMateria, teamEditingId));
      }
    }
    const lookupUsersPool = (() => {
      if (courseTypeFilterProp !== 'Formação') return users;
      const unscopedTeachers = storage.getProfessorUsersUnscoped();
      const map = new Map<string, User>();
      users.forEach(u => map.set(u.id, u));
      unscopedTeachers.forEach(u => map.set(u.id, u));
      return Array.from(map.values());
    })();

    setTeamSlots(prev =>
      prev.map(slot => {
        if (!slot.userId) return { userId: '', userName: '', searchText: '' };
        const matched = lookupUsersPool.find(u => u.id === slot.userId);
        if (matched && Boolean(matched.isTeacher) && (matched.teacherSubject || '').toUpperCase().trim() === newMateria) {
          return slot;
        }
        return { userId: '', userName: '', searchText: '' };
      })
    );
  };

  const handleAddTeamSlot = () => {
    setTeamSlots(prev => {
      if (prev.length >= 6) return prev;
      return [...prev, { userId: '', userName: '', searchText: '' }];
    });
  };

  const handleRemoveTeamSlot = (idx: number) => {
    setTeamSlots(prev => {
      if (prev.length <= 1) return prev;
      return prev.filter((_, i) => i !== idx);
    });
    setOpenTeacherDropdownIdx(null);
  };

  const handleEditTeam = (team: EquipeProfessoresCursoFormacao) => {
    setTeamEditingId(team.id);
    const mat = (team.materia || 'MEAF').toUpperCase().trim();
    setTeamMateria(mat === 'TAP' || mat === 'DP' || mat === 'MEAF' ? mat : 'MEAF');
    setTeamApelido(
      team.apelidoEquipe && (CFTP_TEAM_NAMES as readonly string[]).includes(team.apelidoEquipe)
        ? team.apelidoEquipe
        : 'Alfa'
    );
    setTeamData1((team.data1 || '').slice(0, 10));
    setTeamData2((team.data2 || '').slice(0, 10));

    const slotsRaw = [
      { id: team.equipe01Id || '', name: team.equipe01 || '' },
      { id: team.equipe02Id || '', name: team.equipe02 || '' },
      { id: team.equipe03Id || '', name: team.equipe03 || '' },
      { id: team.equipe04Id || '', name: team.equipe04 || '' },
      { id: team.equipe05Id || '', name: team.equipe05 || '' },
      { id: team.equipe06Id || '', name: team.equipe06 || '' }
    ];

    const lookupUsersPool = (() => {
      if (courseTypeFilterProp !== 'Formação') return users;
      const unscopedTeachers = storage.getProfessorUsersUnscoped();
      const map = new Map<string, User>();
      users.forEach(u => map.set(u.id, u));
      unscopedTeachers.forEach(u => map.set(u.id, u));
      return Array.from(map.values());
    })();

    const populated = slotsRaw
      .filter(s => Boolean(s.name || s.id))
      .map(s => {
        const matchedById = s.id ? lookupUsersPool.find(u => u.id === s.id) : undefined;
        const matchedByName = !matchedById && s.name ? lookupUsersPool.find(u => u.name.toLowerCase() === s.name.toLowerCase()) : undefined;
        const resolved = matchedById || matchedByName;
        const displayName = resolved?.name || s.name;
        return {
          userId: resolved?.id || s.id || '',
          userName: displayName,
          searchText: displayName
        };
      });

    setTeamSlots(populated.length > 0 ? populated : [{ userId: '', userName: '', searchText: '' }]);
    setOpenTeacherDropdownIdx(null);
  };

  const [pendingTeam240Confirm, setPendingTeam240Confirm] = useState<{
    course: AcademyCourse;
    over240Names: string[];
    over220Suggestions: Array<{ profName: string; hours: number; substitutes: string[] }>;
  } | null>(null);

  const getAnnualHoursForTeacher = (teacher: User): number => {
    const currentYear = new Date().getFullYear();
    const records = storage.getGestaoCursosHorasAula();
    const sumFromRecords = records
      .filter((r) => r.professorId === teacher.id && (!r.anoFolha || r.anoFolha === currentYear))
      .reduce((acc, r) => acc + Number(r.horas || 0), 0);
    return Math.max(sumFromRecords, Number(teacher.horaAulaTotal || 0));
  };

  const handleEquipeRandomica = () => {
    setErrorMsg('');
    setSuccessMsg('');
    if (!teamSlots[0] || !teamSlots[0].userId) {
      setErrorMsg('Selecione primeiro o Professor 01 para que o sistema possa sugerir os postos 02 e 03 com base nas preferências.');
      return;
    }
    const prof01Id = teamSlots[0].userId;
    const formacaoTeachersPool = (() => {
      const map = new Map<string, User>();
      users.filter(u => Boolean(u.isTeacher)).forEach(u => map.set(u.id, u));
      storage.getProfessorUsersUnscoped().forEach(u => map.set(u.id, u));
      return Array.from(map.values());
    })();

    const prof01User = formacaoTeachersPool.find((u) => u.id === prof01Id);
    let notToWorkIds: string[] = [...getProfessorPrefiroNaoTrabalharForSubject(prof01User, teamMateria)];
    try {
      const raw = localStorage.getItem(`pc_prefiro_nao_trabalhar_${prof01Id}`);
      const localArr: string[] = raw ? JSON.parse(raw) : [];
      if (Array.isArray(localArr)) {
        notToWorkIds = Array.from(new Set([...notToWorkIds, ...localArr]));
      }
    } catch {}

    const eligibleTeachers = formacaoTeachersPool
      .filter((u) => {
        if (!u.isTeacher) return false;
        if (!isProfessorEffectivelyActiveForSubject(u, teamMateria, 'cftp')) return false;
        const subjs = getUserTeacherSubjects(u);
        return subjs.includes(teamMateria as any) || (u.teacherSubject || '').toUpperCase().trim() === teamMateria;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

    // Professores já escalados em outra equipe do mesmo curso com datas sobrepostas
    const overlappingIds = new Set<string>();
    if (teamData1 && teamData2) {
      for (const eq of equipesProfessoresCftp) {
        if (eq.id === teamEditingId) continue;
        if (eq.data1 && eq.data2 && eq.data1 <= teamData2 && eq.data2 >= teamData1) {
          [eq.equipe01Id, eq.equipe02Id, eq.equipe03Id, eq.equipe04Id, eq.equipe05Id, eq.equipe06Id]
            .filter(Boolean)
            .forEach((id) => overlappingIds.add(String(id)));
        }
      }
    }

    const pickedIds = new Set<string>([prof01Id]);
    const newSlots = [...teamSlots];
    while (newSlots.length < 3) {
      newSlots.push({ userId: '', userName: '', searchText: '' });
    }

    let usedAvoidedFallback = false;
    const pickBestForPost = (postLevel: '02' | '03'): User | null => {
      const pool = eligibleTeachers.filter((u) => !pickedIds.has(u.id));
      if (pool.length === 0) return null;
      const scored = pool.map((u) => {
        const compat = canTeacherLevelAssumePost(u.teacherLevel, postLevel) ? 0 : 1;
        const flaggedAvoid = notToWorkIds.includes(u.id) ? 1 : 0;
        const hasOverlap = overlappingIds.has(u.id) ? 1 : 0;
        const hours = getAnnualHoursForTeacher(u);
        const over240 = hours >= 240 ? 1 : 0;
        const over220 = hours > 220 ? 1 : 0;
        return { u, compat, flaggedAvoid, hasOverlap, over240, over220, hours, tie: Math.random() };
      });
      scored.sort(
        (a, b) =>
          a.compat - b.compat ||
          a.hasOverlap - b.hasOverlap ||
          a.flaggedAvoid - b.flaggedAvoid ||
          a.over240 - b.over240 ||
          a.over220 - b.over220 ||
          a.hours - b.hours ||
          a.tie - b.tie
      );
      const best = scored[0];
      if (best && best.flaggedAvoid === 1) {
        usedAvoidedFallback = true;
      }
      return best ? best.u : null;
    };

    const chosen02 = pickBestForPost('02');
    if (chosen02) {
      pickedIds.add(chosen02.id);
      newSlots[1] = { userId: chosen02.id, userName: chosen02.name, searchText: chosen02.name };
    }
    const chosen03 = pickBestForPost('03');
    if (chosen03) {
      pickedIds.add(chosen03.id);
      newSlots[2] = { userId: chosen03.id, userName: chosen03.name, searchText: chosen03.name };
    }

    setTeamSlots(newSlots);
    if (usedAvoidedFallback) {
      setSuccessMsg(
        'Equipe sugerida automaticamente! Aviso: não havia outra opção disponível para todos os postos sem recorrer a professor marcado em "prefiro não trabalhar com".'
      );
    } else {
      setSuccessMsg(
        'Equipe Randômica gerada com sucesso respeitando numérica, menor carga horária, ausência de conflito e preferências do Professor 01!'
      );
    }
  };

  const executeSaveTeam = async (selectedCourse: AcademyCourse) => {
    const validProfessors = teamSlots.filter(s => s.userName.trim() !== '');
    setTeamSaving(true);
    try {
      const cftpLabel = formatCftpCourseLabel(selectedCourse);
      const res = await storage.saveEquipeProfessoresCftp({
        id: teamEditingId || undefined,
        cursoId: selectedCourse.id,
        materia: teamMateria,
        cftp: cftpLabel,
        apelidoEquipe: teamApelido,
        equipe01: validProfessors[0]?.userName || undefined,
        equipe02: validProfessors[1]?.userName || undefined,
        equipe03: validProfessors[2]?.userName || undefined,
        equipe04: validProfessors[3]?.userName || undefined,
        equipe05: validProfessors[4]?.userName || undefined,
        equipe06: validProfessors[5]?.userName || undefined,
        equipe01Id: validProfessors[0]?.userId || undefined,
        equipe02Id: validProfessors[1]?.userId || undefined,
        equipe03Id: validProfessors[2]?.userId || undefined,
        equipe04Id: validProfessors[3]?.userId || undefined,
        equipe05Id: validProfessors[4]?.userId || undefined,
        equipe06Id: validProfessors[5]?.userId || undefined,
        data1: teamData1,
        data2: teamData2
      });

      if (!res.success) {
        throw new Error(res.error || 'Erro ao salvar equipe de professores.');
      }

      setPendingTeam240Confirm(null);
      setSuccessMsg(
        teamEditingId
          ? `Equipe "${teamApelido}" (${teamMateria}) atualizada com sucesso!`
          : `Equipe "${teamApelido}" (${teamMateria}) criada com sucesso!`
      );
      resetTeamFormForCourse(selectedCourse, { materia: teamMateria, apelido: teamApelido });
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao salvar equipe de professores.');
    } finally {
      setTeamSaving(false);
    }
  };

  const handleSaveTeam = async (e: React.FormEvent, selectedCourse: AcademyCourse) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const validProfessors = teamSlots.filter(s => s.userName.trim() !== '');
    if (validProfessors.length === 0) {
      setErrorMsg('Selecione pelo menos 1 professor para a equipe (Professor 01).');
      return;
    }

    if (!teamData1 || !teamData2) {
      setErrorMsg('Informe o Início da equipe e o Fim da equipe.');
      return;
    }
    if (teamData2 < teamData1) {
      setErrorMsg('A data Fim da equipe deve ser igual ou posterior ao Início da equipe.');
      return;
    }

    const duplicateTeam = equipesProfessoresCftp.find(
      eq =>
        eq.cursoId === selectedCourse.id &&
        (eq.materia || '').toUpperCase().trim() === teamMateria &&
        (eq.apelidoEquipe || '').trim().toLowerCase() === teamApelido.trim().toLowerCase() &&
        eq.id !== teamEditingId
    );
    if (duplicateTeam) {
      setErrorMsg(`Já existe uma equipe "${teamApelido}" cadastrada para a matéria ${teamMateria} neste curso CFTP.`);
      return;
    }

    // Verificar regra de 240h (alerta + confirmação obrigatória) e >220h (sugestão de substituto da mesma portaria)
    const allProfsPool = (() => {
      const map = new Map<string, User>();
      users.filter((u) => Boolean(u.isTeacher)).forEach((u) => map.set(u.id, u));
      storage.getProfessorUsersUnscoped().forEach((u) => map.set(u.id, u));
      return Array.from(map.values());
    })();
    const portariaIds = new Set((selectedCourse.portariaProfessores || []).map((p) => String(p.userId)));
    const selectedIdsSet = new Set(validProfessors.map((v) => v.userId).filter(Boolean));
    const over240Names: string[] = [];
    const over220Suggestions: Array<{ profName: string; hours: number; substitutes: string[] }> = [];

    validProfessors.forEach((slot, idx) => {
      const profObj = allProfsPool.find((u) => u.id === slot.userId);
      if (!profObj) return;
      const hrs = getAnnualHoursForTeacher(profObj);
      if (hrs >= 240) {
        over240Names.push(`${profObj.name} (${hrs} h/a)`);
      }
      if (hrs > 220) {
        const targetPost = (idx === 0 ? '01' : idx === 1 ? '02' : idx === 2 ? '03' : '04') as TeacherLevel;
        const alts = allProfsPool
          .filter((cand) => {
            if (cand.id === profObj.id || selectedIdsSet.has(cand.id)) return false;
            if (!isProfessorEffectivelyActiveForSubject(cand, teamMateria, 'cftp')) return false;
            if (portariaIds.size > 0 && !portariaIds.has(cand.id)) return false;
            if (!canTeacherLevelAssumePost(cand.teacherLevel, targetPost)) return false;
            return getAnnualHoursForTeacher(cand) <= 220;
          })
          .sort((a, b) => getAnnualHoursForTeacher(a) - getAnnualHoursForTeacher(b))
          .slice(0, 3)
          .map((c) => `${c.name} (${normalizeTeacherLevel(c.teacherLevel)} • ${getAnnualHoursForTeacher(c)}h)`);
        over220Suggestions.push({ profName: profObj.name, hours: hrs, substitutes: alts });
      }
    });

    if (over240Names.length > 0) {
      setPendingTeam240Confirm({ course: selectedCourse, over240Names, over220Suggestions });
      return;
    }

    if (over220Suggestions.length > 0) {
      const tips = over220Suggestions
        .map((s) => `${s.profName} (${s.hours}h)${s.substitutes.length > 0 ? ` → Sugestão: ${s.substitutes.join(', ')}` : ''}`)
        .join(' | ');
      showTopAlert(`Atenção (>220 h/a): ${tips}`, 'warning');
    }

    await executeSaveTeam(selectedCourse);
  };

  // --- GERENCIAR TURMAS & ALUNOS CFTP HELPERS & HANDLERS ---
  const normalizeNoAccentUpper = (raw: string): string =>
    String(raw || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const resolveCareerPrefix = (raw: string): string => {
    const norm = normalizeNoAccentUpper(raw);
    if (!norm) return '';
    if (norm.includes('DELEGADO') || /^(DL)(?:\b|\d)/.test(norm)) return 'DL';
    if (norm.includes('INVESTIGADOR') || /^(IP)(?:\b|\d)/.test(norm)) return 'IP';
    if (norm.includes('ESCRIVAO') || norm.includes('ESCRIV') || /^(EP)(?:\b|\d)/.test(norm)) return 'EP';
    if (norm.includes('MEDICO') || norm.includes('LEGISTA') || /^(ML)(?:\b|\d)/.test(norm)) return 'ML';
    if (norm.includes('PERITO') || /^(PC)(?:\b|\d)/.test(norm)) return 'PC';
    return '';
  };

  const hasUnicaKeyword = (raw: string): boolean =>
    /\bUNICA\b/.test(normalizeNoAccentUpper(raw));

  const normTurmaKey = (raw: string): string => {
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
  };

  const formatTurmaDisplayLabel = (raw: string): string => {
    const trimmed = String(raw || '').trim().replace(/\s+/g, ' ');
    if (!trimmed) return '';
    if (hasUnicaKeyword(trimmed)) {
      const prefix = resolveCareerPrefix(trimmed);
      if (prefix) return `${prefix} Única`;
      const beforeUnica = trimmed.replace(/\b[uú]nica\b/i, '').trim().toUpperCase();
      return beforeUnica ? `${beforeUnica} Única` : 'Única';
    }
    const compact = trimmed
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[\s\-_]+/g, '')
      .toUpperCase();
    const m = compact.match(/^([A-Z]{1,6})0*(\d{1,3})([A-Z]*)$/);
    if (m) {
      const num = parseInt(m[2], 10);
      if (!isNaN(num) && num > 0) {
        return `${m[1]}${String(num).padStart(2, '0')}${m[3] || ''}`;
      }
    }
    return trimmed.replace(/\s+/g, '').toUpperCase();
  };

  const getDeduplicatedTurmaRecords = (crsId: string): TurmaCftp[] => {
    const courseRegs = turmasCftp.filter(t => t.cursoId === crsId);
    const courseAlunos = alunosTurmaCftp.filter(a => a.cursoId === crsId);

    const bestByKey = new Map<string, { reg: TurmaCftp; exactStudents: number }>();

    for (const reg of courseRegs) {
      const key = normTurmaKey(reg.turma);
      if (!key) continue;

      const byIdCount = courseAlunos.filter(a => a.turmaCftpId === reg.id).length;
      const byExactNameCount = courseAlunos.filter(
        a => String(a.turma || '').trim().toUpperCase() === String(reg.turma || '').trim().toUpperCase()
      ).length;
      const studentScore = byIdCount > 0 ? byIdCount : byExactNameCount;

      const existing = bestByKey.get(key);
      if (!existing) {
        bestByKey.set(key, { reg, exactStudents: studentScore });
      } else if (studentScore > existing.exactStudents) {
        bestByKey.set(key, { reg, exactStudents: studentScore });
      }
    }

    return Array.from(bestByKey.values())
      .map(v => v.reg)
      .sort((a, b) => a.turma.localeCompare(b.turma, 'pt-BR', { numeric: true, sensitivity: 'base' }));
  };

  const getDeduplicatedCourseTurmas = (crs: AcademyCourse | null): string[] => {
    if (!crs) return [];
    const courseAlunos = alunosTurmaCftp.filter(a => a.cursoId === crs.id);
    const courseTurmasRegs = turmasCftp.filter(t => t.cursoId === crs.id);

    // Agrupa por chave canônica (DL01 == DL1 == DL 1 == DL 01), priorizando a turma que possui alunos cadastrados
    const bestLabelByKey = new Map<string, { label: string; studentCount: number; fromLinkedTurma: boolean }>();

    // Conta alunos por variação literal dentro de cada chave canônica
    const studentVariantCounts = new Map<string, Map<string, number>>();
    for (const al of courseAlunos) {
      const rawT = String(al.turma || '').trim();
      const key = normTurmaKey(rawT);
      if (!key) continue;
      if (!studentVariantCounts.has(key)) {
        studentVariantCounts.set(key, new Map<string, number>());
      }
      const varMap = studentVariantCounts.get(key)!;
      const label = formatTurmaDisplayLabel(rawT) || rawT;
      varMap.set(label, (varMap.get(label) || 0) + 1);
    }

    const considerCandidate = (raw: string | undefined, fromLinkedTurma: boolean, directStudentCount = 0) => {
      const cleaned = String(raw || '').trim();
      if (!cleaned || cleaned === '—' || cleaned === '-') return;
      const key = normTurmaKey(cleaned);
      if (!key) return;

      const display = formatTurmaDisplayLabel(cleaned) || cleaned;
      const variantMap = studentVariantCounts.get(key);
      const exactStudents = directStudentCount || (variantMap?.get(display) || 0) || (variantMap?.get(cleaned) || 0);

      const current = bestLabelByKey.get(key);
      if (!current) {
        bestLabelByKey.set(key, { label: display, studentCount: exactStudents, fromLinkedTurma });
        return;
      }

      if (exactStudents > current.studentCount) {
        bestLabelByKey.set(key, { label: display, studentCount: exactStudents, fromLinkedTurma });
      } else if (exactStudents === current.studentCount && fromLinkedTurma && !current.fromLinkedTurma) {
        bestLabelByKey.set(key, { label: display, studentCount: exactStudents, fromLinkedTurma });
      }
    };

    // 1) Prioriza turmas que possuem alunos cadastrados
    for (const al of courseAlunos) {
      const rawT = String(al.turma || '').trim();
      const key = normTurmaKey(rawT);
      const count = (key && studentVariantCounts.get(key)?.get(formatTurmaDisplayLabel(rawT) || rawT)) || 1;
      considerCandidate(rawT, true, count);
    }

    // 2) Turmas vinculadas em TURMAS_CFTP
    for (const t of courseTurmasRegs) {
      const linkedCount = courseAlunos.filter(
        a => a.turmaCftpId === t.id || normTurmaKey(a.turma) === normTurmaKey(t.turma)
      ).length;
      considerCandidate(t.turma, true, linkedCount);
    }

    // 3) Turmas extraídas do horário do módulo (ex.: DL1, DL2 -> unificadas com DL01, DL02)
    if (Array.isArray(crs.moduleSchedule)) {
      for (const row of crs.moduleSchedule) {
        considerCandidate(row?.turma, false, 0);
      }
    }

    return Array.from(bestLabelByKey.values())
      .map(v => v.label)
      .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' }));
  };

  // --- DESIGNAR EQUIPE POR TURMA CFTP HELPERS & HANDLERS ---
  const normalizeScheduleDateToIso = (raw: string): string => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    const brMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (brMatch) return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
    const dashBrMatch = trimmed.match(/^(\d{2})-(\d{2})-(\d{4})/);
    if (dashBrMatch) return `${dashBrMatch[3]}-${dashBrMatch[2]}-${dashBrMatch[1]}`;
    return '';
  };

  const addDaysIso = (isoDate: string, days: number): string => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
    const ms = new Date(`${isoDate}T00:00:00Z`).getTime();
    if (isNaN(ms)) return '';
    return new Date(ms + days * 86400000).toISOString().slice(0, 10);
  };

  const getLocalTodayIso = (): string => {
    const nowLocal = new Date();
    return `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;
  };

  const formatBrDate = (iso?: string) => {
    if (!iso) return '—';
    const clean = iso.slice(0, 10);
    const parts = clean.split('-');
    if (parts.length !== 3) return iso;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  };

  const getTurmaClassScheduleSummary = (
    crs: AcademyCourse | null,
    turmaLabel: string,
    materia: 'MEAF' | 'TAP' | 'DP'
  ) => {
    if (!crs) {
      return {
        dates: [] as string[],
        primeiraAulaTurma: '',
        ultimaAulaTurma: '',
        totalAulas: 0,
        usedSubjectFilter: false
      };
    }

    const targetKey = normTurmaKey(turmaLabel);
    const schedule = Array.isArray(crs.moduleSchedule) ? crs.moduleSchedule : [];
    const turmaRows = targetKey
      ? schedule.filter(r => normTurmaKey(r.turma || '') === targetKey)
      : [];

    const subjectRows = turmaRows.filter(r => {
      const sig = String(r.sigla || '').toUpperCase().trim();
      const disc = normalizeNoAccentUpper(r.disciplina || '');
      if (sig) return sig === materia;
      if (materia === 'MEAF') return disc.includes('MEAF') || disc.includes('ARMAMENTO');
      if (materia === 'TAP') return disc.includes('TAP') || disc.includes('TIRO');
      if (materia === 'DP') return disc.includes('DP') || disc.includes('DEFESA PESSOAL');
      return false;
    });

    const sourceRows = subjectRows.length > 0 ? subjectRows : turmaRows;
    const uniqueDates = Array.from(
      new Set(
        sourceRows
          .map(r => normalizeScheduleDateToIso(r.data))
          .filter(Boolean)
      )
    ).sort();

    if (uniqueDates.length > 0) {
      return {
        dates: uniqueDates,
        primeiraAulaTurma: uniqueDates[0],
        ultimaAulaTurma: uniqueDates[uniqueDates.length - 1],
        totalAulas: sourceRows.length,
        usedSubjectFilter: subjectRows.length > 0
      };
    }

    const courseStart = (crs.startDate || (crs.dates && crs.dates[0]) || '').slice(0, 10);
    const courseEnd = (crs.endDate || (crs.dates && crs.dates.length > 1 ? crs.dates[crs.dates.length - 1] : courseStart) || '').slice(0, 10);
    const fallbackDates = Array.from(new Set([courseStart, courseEnd].filter(Boolean))).sort();

    return {
      dates: fallbackDates,
      primeiraAulaTurma: courseStart,
      ultimaAulaTurma: courseEnd || courseStart,
      totalAulas: 0,
      usedSubjectFilter: false
    };
  };

  const getTurmaAssignmentCoverage = (
    cursoId: string,
    turmaLabel: string,
    materia: 'MEAF' | 'TAP' | 'DP',
    crs: AcademyCourse | null,
    excludeDesignacaoId?: string | null
  ) => {
    const targetKey = normTurmaKey(turmaLabel);
    const allForTurmaMateria = designacoesEquipeCftp
      .filter(
        d =>
          d.cursoId === cursoId &&
          normTurmaKey(d.turma) === targetKey &&
          String(d.materia || '').toUpperCase().trim() === materia
      )
      .sort((a, b) => a.primeiraAula.localeCompare(b.primeiraAula) || a.ultimaAula.localeCompare(b.ultimaAula));

    const existingForCalc = allForTurmaMateria.filter(d => d.id !== excludeDesignacaoId);
    const summary = getTurmaClassScheduleSummary(crs, turmaLabel, materia);

    let minStart = '';
    let maxEnd = '';
    for (const item of existingForCalc) {
      const p = (item.primeiraAula || '').slice(0, 10);
      const u = (item.ultimaAula || '').slice(0, 10);
      if (p && (!minStart || p < minStart)) minStart = p;
      if (u && (!maxEnd || u > maxEnd)) maxEnd = u;
    }

    const isComplete =
      existingForCalc.length > 0 &&
      Boolean(summary.ultimaAulaTurma) &&
      maxEnd >= summary.ultimaAulaTurma &&
      (!summary.primeiraAulaTurma || minStart <= summary.primeiraAulaTurma);

    let suggestedPrimeiraAula = summary.primeiraAulaTurma;
    const suggestedUltimaAula = summary.ultimaAulaTurma;

    if (existingForCalc.length > 0 && !isComplete && maxEnd) {
      const nextScheduled = summary.dates.find(d => d > maxEnd);
      if (nextScheduled) {
        suggestedPrimeiraAula = nextScheduled;
      } else {
        const nextDay = addDaysIso(maxEnd, 1);
        if (nextDay) {
          suggestedPrimeiraAula =
            suggestedUltimaAula && nextDay > suggestedUltimaAula
              ? suggestedUltimaAula
              : nextDay;
        }
      }
    }

    return {
      assignments: allForTurmaMateria,
      existingForCalc,
      summary,
      minStart,
      maxEnd,
      isComplete,
      suggestedPrimeiraAula,
      suggestedUltimaAula
    };
  };

  const applyDesignarSuggestedDates = (
    crs: AcademyCourse | null,
    turmaLabel: string,
    materia: 'MEAF' | 'TAP' | 'DP'
  ) => {
    if (!crs || !turmaLabel) {
      setDesignarPrimeiraAula('');
      setDesignarUltimaAula('');
      return;
    }
    const cov = getTurmaAssignmentCoverage(crs.id, turmaLabel, materia, crs, null);
    setDesignarPrimeiraAula(cov.suggestedPrimeiraAula);
    setDesignarUltimaAula(cov.suggestedUltimaAula);
  };

  const handleOpenDesignarEquipeTab = () => {
    setErrorMsg('');
    setSuccessMsg('');
    setDesignarEditingId(null);
    const defaultMat = getLoggedUserDefaultSubject();
    setDesignarMateria(defaultMat);
    if (designarCourseId) {
      const crs = academyCourses.find(c => c.id === designarCourseId && c.type === 'Formação') || null;
      if (crs && designarTurma) {
        applyDesignarSuggestedDates(crs, designarTurma, defaultMat);
      }
    }
    setFormacaoTab('designar-equipe');
  };

  const handleCancelDesignarCadastro = () => {
    setDesignarEditingId(null);
    setDesignarEquipeId('');
    setDesignarConsultOpen(false);
    setErrorMsg('');
    setSuccessMsg('');
    setFormacaoTab('cftp');
  };

  const handleSelectDesignarCourse = (courseId: string) => {
    setDesignarCourseId(courseId);
    setDesignarTurma('');
    setDesignarEditingId(null);
    setDesignarEquipeId('');
    setDesignarConsultOpen(false);
    const defaultMat = getLoggedUserDefaultSubject();
    setDesignarMateria(defaultMat);
    setDesignarPrimeiraAula('');
    setDesignarUltimaAula('');
    setErrorMsg('');
    setSuccessMsg('');
  };

  const handleSelectDesignarTurma = (turmaLabel: string) => {
    setDesignarTurma(turmaLabel);
    setDesignarEditingId(null);
    setErrorMsg('');
    setSuccessMsg('');
    const crs = academyCourses.find(c => c.id === designarCourseId) || null;
    applyDesignarSuggestedDates(crs, turmaLabel, designarMateria);
  };

  const handleSelectDesignarMateria = (newMateria: 'MEAF' | 'TAP' | 'DP') => {
    setDesignarMateria(newMateria);
    setDesignarEquipeId('');
    setErrorMsg('');
    if (!designarEditingId) {
      const crs = academyCourses.find(c => c.id === designarCourseId) || null;
      if (crs && designarTurma) {
        applyDesignarSuggestedDates(crs, designarTurma, newMateria);
      }
    }
  };

  const handleStartEditDesignacao = (d: DesignacaoEquipeTurmaCftp) => {
    const localToday = getLocalTodayIso();
    const lastDate = (d.ultimaAula || '').slice(0, 10);
    if (lastDate && localToday >= lastDate) {
      setErrorMsg(
        `Esta equipe só pode ser editada enquanto a data atual (${formatBrDate(localToday)}) for inferior à última aula da equipe (${formatBrDate(lastDate)}).`
      );
      return;
    }
    setErrorMsg('');
    setSuccessMsg('');
    setDesignarEditingId(d.id);
    setDesignarCourseId(d.cursoId);
    setDesignarTurma(d.turma);
    const matUpper = String(d.materia || 'MEAF').toUpperCase().trim();
    setDesignarMateria(matUpper === 'TAP' || matUpper === 'DP' ? matUpper : 'MEAF');
    setDesignarEquipeId(d.equipeId);
    setDesignarPrimeiraAula((d.primeiraAula || '').slice(0, 10));
    setDesignarUltimaAula((d.ultimaAula || '').slice(0, 10));
  };

  const handleSaveDesignacaoEquipe = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const selectedCourse = academyCourses.find(c => c.id === designarCourseId) || null;
    if (!selectedCourse) {
      setErrorMsg('Selecione o curso de formação CFTP.');
      return;
    }
    if (!designarTurma) {
      setErrorMsg('Selecione uma turma do curso de formação.');
      return;
    }
    if (!designarPrimeiraAula || !designarUltimaAula) {
      setErrorMsg('Informe as datas da Primeira aula e Última aula.');
      return;
    }
    if (designarUltimaAula < designarPrimeiraAula) {
      setErrorMsg('A data da Última aula deve ser igual ou posterior à Primeira aula.');
      return;
    }
    if (!designarEquipeId) {
      setErrorMsg('Selecione uma equipe para designar à turma.');
      return;
    }

    const covBefore = getTurmaAssignmentCoverage(
      selectedCourse.id,
      designarTurma,
      designarMateria,
      selectedCourse,
      designarEditingId
    );
    if (!designarEditingId && covBefore.isComplete) {
      setErrorMsg(`A turma ${designarTurma} já está com equipe completa na matéria ${designarMateria}.`);
      return;
    }

    const localToday = getLocalTodayIso();
    setDesignarSaving(true);
    try {
      const res = await storage.saveDesignacaoEquipeCftp({
        id: designarEditingId || undefined,
        cursoId: selectedCourse.id,
        turma: designarTurma,
        materia: designarMateria,
        equipeId: designarEquipeId,
        primeiraAula: designarPrimeiraAula,
        ultimaAula: designarUltimaAula,
        primeiraAulaTurma: covBefore.summary.primeiraAulaTurma || designarPrimeiraAula,
        ultimaAulaTurma: covBefore.summary.ultimaAulaTurma || designarUltimaAula,
        referenceDate: localToday
      });
      if (!res.success) {
        throw new Error(res.error || 'Erro ao designar equipe para a turma.');
      }

      const eqObj = equipesProfessoresCftp.find(eq => eq.id === designarEquipeId);
      const eqName = eqObj?.apelidoEquipe || 'Equipe';
      const turmaUltima = covBefore.summary.ultimaAulaTurma || designarUltimaAula;
      const turmaPrimeira = covBefore.summary.primeiraAulaTurma || designarPrimeiraAula;
      const combinedMinStart = covBefore.minStart && covBefore.minStart < designarPrimeiraAula ? covBefore.minStart : designarPrimeiraAula;
      const combinedMaxEnd = covBefore.maxEnd && covBefore.maxEnd > designarUltimaAula ? covBefore.maxEnd : designarUltimaAula;
      const nowComplete = combinedMinStart <= turmaPrimeira && combinedMaxEnd >= turmaUltima;

      setSuccessMsg(
        designarEditingId
          ? `Designação da equipe "${eqName}" (${designarMateria}) na turma ${designarTurma} atualizada com sucesso!`
          : nowComplete
            ? `Equipe "${eqName}" (${designarMateria}) designada! A turma ${designarTurma} consta agora com equipe completa.`
            : `Equipe "${eqName}" (${designarMateria}) designada até ${formatBrDate(designarUltimaAula)}. Você já pode selecionar outra equipe para completar o período restante da turma ${designarTurma}.`
      );

      setDesignarEditingId(null);
      setDesignarEquipeId('');
      onRefresh();

      // Recalcula imediatamente os campos Primeira aula / Última aula caso falte completar o período
      if (!nowComplete) {
        const nextScheduled = covBefore.summary.dates.find(d => d > combinedMaxEnd);
        const nextStart = nextScheduled || addDaysIso(combinedMaxEnd, 1);
        setDesignarPrimeiraAula(
          nextStart && turmaUltima && nextStart > turmaUltima ? turmaUltima : nextStart
        );
        setDesignarUltimaAula(turmaUltima);
      } else {
        setDesignarPrimeiraAula(turmaPrimeira);
        setDesignarUltimaAula(turmaUltima);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao designar equipe para a turma.');
    } finally {
      setDesignarSaving(false);
    }
  };

  const getEligibleTurmasCourses = (): AcademyCourse[] => {
    const nowLocal = new Date();
    const todayStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;
    const formacao = academyCourses.filter(c => c.type === 'Formação');
    const ativos: AcademyCourse[] = [];
    const proximos: AcademyCourse[] = [];
    for (const c of formacao) {
      const sDate = (c.startDate || (c.dates && c.dates[0]) || '').slice(0, 10);
      const eDate = (c.endDate || (c.dates && c.dates.length > 1 ? c.dates[c.dates.length - 1] : sDate) || '').slice(0, 10);
      if (sDate && todayStr < sDate) {
        proximos.push(c);
      } else if (eDate && todayStr > eDate) {
        // passados ficam excluídos da criação/gerência ativa
      } else {
        ativos.push(c);
      }
    }
    return [...ativos, ...proximos];
  };

  const looksLikeMaspToken = (val: string): boolean => {
    const clean = String(val || '').trim().replace(/^masp[:\s-]*/i, '');
    return /^\d[\d.\-\/]{2,}$/.test(clean);
  };

  const extractCleanMasp = (val: string): string =>
    String(val || '').trim().replace(/^masp[:\s-]*/i, '').trim();

  const romanToInt = (romanRaw: string): number | null => {
    const s = String(romanRaw || '').trim().toUpperCase();
    if (!s || !/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(s)) {
      return null;
    }
    const map: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
    let total = 0;
    for (let i = 0; i < s.length; i++) {
      const curr = map[s[i]];
      const next = i + 1 < s.length ? map[s[i + 1]] : 0;
      if (curr < next) {
        total -= curr;
      } else {
        total += curr;
      }
    }
    return total > 0 && total <= 39 ? total : null;
  };

  const extractTurmaNumber = (raw: string): string => {
    const norm = normalizeNoAccentUpper(raw);
    if (!norm) return '';

    // Check explicit prefix+digits directly (e.g., "DL01", "IP2", "EP 03")
    const compactMatch = norm.match(/^(?:DL|IP|EP|ML|PC)\s*0*(\d{1,3})$/);
    if (compactMatch) {
      const num = parseInt(compactMatch[1], 10);
      if (!isNaN(num) && num > 0) return String(num).padStart(2, '0');
    }

    const stripped = norm
      .replace(/^(?:TURMA|CARREIRA|CLASSE|GRUPO)\s+/i, '')
      .replace(/^(?:DL|IP|EP|ML|PC)\s+/i, '')
      .replace(/^(?:N|NO|NUM|NUMERO)\s+/i, '')
      .trim();

    // Check standalone or trailing digits (e.g. "1", "02", "DELEGADO DE POLICIA 1", "T1")
    const digitMatch = stripped.match(/(?:^|\s|T)0*(\d{1,3})(?:\s|$)/) || stripped.match(/^0*(\d{1,3})$/);
    if (digitMatch) {
      const num = parseInt(digitMatch[1], 10);
      if (!isNaN(num) && num > 0) return String(num).padStart(2, '0');
    }

    // Check Roman numeral token (e.g. "I", "II", "III", "IV", "DL II", "DELEGADO DE POLICIA III")
    const strippedAfterPrefix = norm.replace(/^(?:DL|IP|EP|ML|PC)\s*/, '').trim();
    const tokens = strippedAfterPrefix.split(/\s+/).filter(Boolean);
    for (let i = tokens.length - 1; i >= 0; i--) {
      const rNum = romanToInt(tokens[i]);
      if (rNum !== null) {
        return String(rNum).padStart(2, '0');
      }
    }

    return '';
  };

  const resolveImportedTurmaOrCareer = (
    turmaRaw: string,
    carreiraRaw: string,
    fallbackTurma: string
  ): string => {
    const tRaw = String(turmaRaw || '').trim();
    const cRaw = String(carreiraRaw || '').trim();

    // "Turma OU Carreira" possuem o mesmo significado para determinar a turma
    const prefixFromTurma = resolveCareerPrefix(tRaw);
    const prefixFromCarreira = resolveCareerPrefix(cRaw);
    const prefix = prefixFromTurma || prefixFromCarreira;

    const isUnica = hasUnicaKeyword(tRaw) || hasUnicaKeyword(cRaw);
    const numFromTurma = extractTurmaNumber(tRaw);
    const numFromCarreira = extractTurmaNumber(cRaw);
    const num = numFromTurma || numFromCarreira;

    // Caso especial "Única": ex. DELEGADO DE POLICIA + Única -> "DL Única" (com espaço)
    if (isUnica) {
      if (prefix) return `${prefix} Única`;
      const fallbackPrefix = resolveCareerPrefix(fallbackTurma);
      if (fallbackPrefix) return `${fallbackPrefix} Única`;
      return 'Única';
    }

    if (prefix && num) {
      return `${prefix}${num}`;
    }
    if (prefix && !num) {
      return prefix;
    }
    if (!prefix && num) {
      const fallbackPrefix = resolveCareerPrefix(fallbackTurma);
      if (fallbackPrefix) {
        return `${fallbackPrefix}${num}`;
      }
      return num;
    }

    if (tRaw) {
      return formatTurmaDisplayLabel(tRaw);
    }
    if (cRaw) {
      return formatTurmaDisplayLabel(cRaw);
    }
    return fallbackTurma ? formatTurmaDisplayLabel(fallbackTurma) : '';
  };

  const looksLikeTurmaToken = (val: string, defaultTurma: string): boolean => {
    const clean = String(val || '').trim();
    if (!clean) return false;
    if (defaultTurma && normTurmaKey(clean) === normTurmaKey(defaultTurma)) return true;
    if (resolveCareerPrefix(clean)) return true;
    if (hasUnicaKeyword(clean)) return true;
    if (/^[A-Za-z]{1,4}[\s\-_]?\d{1,3}[A-Za-z]?$/.test(clean)) return true;
    return romanToInt(clean) !== null;
  };

  const parseStudentLinesOrComma = (
    rawText: string,
    defaultTurma: string
  ): Array<{ nomeCompleto: string; turma: string; masp: string }> => {
    const parsed: Array<{ nomeCompleto: string; turma: string; masp: string }> = [];
    const lines = String(rawText || '')
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean);

    for (const line of lines) {
      const separator = line.includes(',') ? ',' : (line.includes(';') ? ';' : null);
      const parts = separator
        ? line.split(separator).map(p => p.trim()).filter(Boolean)
        : [line];

      if (parts.length === 0) continue;

      if (parts.length === 1) {
        parsed.push({
          nomeCompleto: parts[0],
          turma: defaultTurma,
          masp: ''
        });
        continue;
      }

      const hasStructuredToken = parts.some(
        p => looksLikeMaspToken(p) || looksLikeTurmaToken(p, defaultTurma)
      );

      if (!hasStructuredToken) {
        for (const nome of parts) {
          if (nome) {
            parsed.push({
              nomeCompleto: nome,
              turma: defaultTurma,
              masp: ''
            });
          }
        }
      } else {
        let foundMasp = '';
        let foundCareerRaw = '';
        let foundTurmaRaw = '';
        const nameChunks: string[] = [];

        for (const part of parts) {
          if (!foundMasp && looksLikeMaspToken(part)) {
            foundMasp = extractCleanMasp(part);
          } else if (resolveCareerPrefix(part) && !foundCareerRaw) {
            foundCareerRaw = part;
          } else if (!foundTurmaRaw && (looksLikeTurmaToken(part, defaultTurma) || /^\d{1,3}$/.test(part.trim()))) {
            foundTurmaRaw = part;
          } else {
            nameChunks.push(part);
          }
        }

        const resolvedTurma = resolveImportedTurmaOrCareer(foundTurmaRaw, foundCareerRaw, defaultTurma);
        const nomeCompleto = nameChunks.join(' ').trim();
        if (nomeCompleto || foundMasp) {
          parsed.push({
            nomeCompleto: nomeCompleto || (foundMasp ? `Aluno MASP ${foundMasp}` : ''),
            turma: resolvedTurma || defaultTurma,
            masp: foundMasp
          });
        }
      }
    }

    return parsed;
  };

  const handleOpenGerenciarTurmasTab = (preselectCourseId?: string, preselectTurma?: string) => {
    if (!canManageFormacaoTurmas) return;
    const eligible = getEligibleTurmasCourses();
    const targetCourse =
      (preselectCourseId ? eligible.find(c => c.id === preselectCourseId) : null) ||
      (turmaManageCourseId ? eligible.find(c => c.id === turmaManageCourseId) : null) ||
      eligible[0] ||
      null;

    setTurmaManageCourseId(targetCourse ? targetCourse.id : null);
    const dedupTurmas = getDeduplicatedCourseTurmas(targetCourse);
    let chosenTurma = '';
    if (preselectTurma) {
      const match = dedupTurmas.find(t => normTurmaKey(t) === normTurmaKey(preselectTurma));
      chosenTurma = match || formatTurmaDisplayLabel(preselectTurma);
    } else if (
      turmaManageSelectedTurma &&
      targetCourse?.id === turmaManageCourseId &&
      dedupTurmas.some(t => normTurmaKey(t) === normTurmaKey(turmaManageSelectedTurma))
    ) {
      chosenTurma = turmaManageSelectedTurma;
    } else {
      chosenTurma = dedupTurmas[0] || '';
    }

    setTurmaManageSelectedTurma(chosenTurma);
    setTurmaManageSingleTurma(chosenTurma);
    setTurmaManageCommaInput('');
    setTurmaManageStagingAlunos([]);
    setTurmaManageFileName('');
    setTurmaManageSingleNome('');
    setTurmaManageSingleMasp('');
    setEditingAlunoCftpId(null);
    setErrorMsg('');
    setSuccessMsg('');
    setFormacaoTab('gerenciar-turmas');
  };

  const handleSelectTurmaManageCourse = (courseId: string) => {
    const eligible = getEligibleTurmasCourses();
    const crs = eligible.find(c => c.id === courseId) || null;
    setTurmaManageCourseId(courseId || null);
    const dedupTurmas = getDeduplicatedCourseTurmas(crs);
    const firstTurma = dedupTurmas[0] || '';
    setTurmaManageSelectedTurma(firstTurma);
    setTurmaManageSingleTurma(firstTurma);
    setTurmaManageStagingAlunos([]);
    setTurmaManageCommaInput('');
    setTurmaManageFileName('');
    setEditingAlunoCftpId(null);
    setErrorMsg('');
  };

  const handleSelectTurmaManageTurma = (turmaCode: string) => {
    setTurmaManageSelectedTurma(turmaCode);
    setTurmaManageSingleTurma(turmaCode);
    if (turmaCode) {
      setTurmaManageStagingAlunos(prev =>
        prev.map(item => ({ ...item, turma: item.turma || turmaCode }))
      );
    }
    setEditingAlunoCftpId(null);
    setErrorMsg('');
  };

  const handleCancelTurmasCadastro = () => {
    setTurmaManageCommaInput('');
    setTurmaManageStagingAlunos([]);
    setTurmaManageFileName('');
    setTurmaManageSingleNome('');
    setTurmaManageSingleMasp('');
    setEditingAlunoCftpId(null);
    setErrorMsg('');
    setSuccessMsg('');
    setFormacaoTab('cftp');
  };

  const handleParseCommaStudents = () => {
    setErrorMsg('');
    const fallback = turmaManageSelectedTurma || '';
    if (!turmaManageCommaInput.trim()) {
      setErrorMsg('Digite os nomes dos alunos separados por vírgula antes de adicionar.');
      return;
    }
    const parsed = parseStudentLinesOrComma(turmaManageCommaInput, fallback);
    if (parsed.length === 0) {
      setErrorMsg('Nenhum aluno válido foi identificado no texto informado.');
      return;
    }
    if (parsed.some(p => !p.turma)) {
      setErrorMsg('Selecione uma Turma padrão ou informe a Turma/Carreira em cada linha.');
      return;
    }
    setTurmaManageStagingAlunos(prev => [...prev, ...parsed]);
    setTurmaManageCommaInput('');
    setSuccessMsg(`${parsed.length} aluno(s) adicionado(s) à lista para cadastro.`);
  };

  const handleAddSingleStagingStudent = () => {
    setErrorMsg('');
    const nome = turmaManageSingleNome.trim();
    if (!nome) {
      setErrorMsg('Informe o nome completo do aluno para adicioná-lo.');
      return;
    }
    const resolvedTurma = resolveImportedTurmaOrCareer(
      turmaManageSingleTurma || turmaManageSelectedTurma,
      '',
      turmaManageSelectedTurma
    );
    if (!resolvedTurma) {
      setErrorMsg('Selecione ou informe a Turma do aluno.');
      return;
    }
    const maspVal = extractCleanMasp(turmaManageSingleMasp);
    setTurmaManageStagingAlunos(prev => [
      ...prev,
      { nomeCompleto: nome, turma: resolvedTurma, masp: maspVal }
    ]);
    setTurmaManageSingleNome('');
    setTurmaManageSingleMasp('');
  };

  const handleTurmaFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setSuccessMsg('');

    if (!turmaManageCourseId) {
      setErrorMsg('Selecione primeiro o Curso de Formação CFTP antes de importar o arquivo de alunos.');
      e.target.value = '';
      return;
    }

    const defaultTurma = turmaManageSelectedTurma || '';

    try {
      const lowerName = file.name.toLowerCase();
      let importedStudents: Array<{ nomeCompleto: string; turma: string; masp: string }> = [];

      if (lowerName.endsWith('.txt')) {
        const textContent = await file.text();
        importedStudents = parseStudentLinesOrComma(textContent, defaultTurma);
      } else {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        if (!firstSheetName) {
          setErrorMsg('O arquivo selecionado não possui planilha válida.');
          return;
        }
        const ws = workbook.Sheets[firstSheetName];
        const rawMatrix: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

        if (!rawMatrix || rawMatrix.length === 0) {
          setErrorMsg('O arquivo selecionado está vazio.');
          return;
        }

        // Procura linha de cabeçalho nas primeiras 10 linhas
        let headerRowIdx = -1;
        let nomeColIdx = -1;
        let turmaColIdx = -1;
        let carreiraColIdx = -1;
        let maspColIdx = -1;

        for (let r = 0; r < Math.min(rawMatrix.length, 10); r++) {
          const rowCells = (rawMatrix[r] || []).map(c => normalizeHeaderKey(String(c || '')));
          let matchedCols = 0;
          let nIdx = -1;
          let tIdx = -1;
          let cIdx = -1;
          let mIdx = -1;

          rowCells.forEach((hk, cIndex) => {
            if (!hk) return;
            if (
              nIdx === -1 &&
              (hk === 'nome completo' || hk === 'nome' || hk === 'aluno' || hk === 'nome do aluno' || hk.includes('nome') || hk.includes('aluno') || hk.includes('discente') || hk.includes('candidato') || hk.includes('servidor') || hk.includes('policial'))
            ) {
              nIdx = cIndex;
              matchedCols++;
            } else if (cIdx === -1 && (hk === 'carreira' || hk === 'cargo' || hk.includes('carreira') || hk.includes('cargo'))) {
              cIdx = cIndex;
              matchedCols++;
            } else if (tIdx === -1 && (hk === 'turma' || hk.includes('turma') || hk === 'classe' || hk === 'grupo')) {
              tIdx = cIndex;
              matchedCols++;
            } else if (mIdx === -1 && (hk === 'masp' || hk.includes('masp') || hk.includes('matric') || hk.includes('registro') || hk === 'funcional')) {
              mIdx = cIndex;
              matchedCols++;
            }
          });

          if (matchedCols > 0 && (nIdx !== -1 || tIdx !== -1 || cIdx !== -1 || mIdx !== -1)) {
            headerRowIdx = r;
            nomeColIdx = nIdx;
            turmaColIdx = tIdx;
            carreiraColIdx = cIdx;
            maspColIdx = mIdx;
            break;
          }
        }

        if (headerRowIdx >= 0) {
          // Lê exclusivamente Nome, Turma, Carreira e MASP; ignora todas as demais colunas
          for (let r = headerRowIdx + 1; r < rawMatrix.length; r++) {
            const cols = rawMatrix[r] || [];
            const nomeRaw = nomeColIdx >= 0 ? String(cols[nomeColIdx] ?? '').trim() : '';
            const turmaRaw = turmaColIdx >= 0 ? String(cols[turmaColIdx] ?? '').trim() : '';
            const carreiraRaw = carreiraColIdx >= 0 ? String(cols[carreiraColIdx] ?? '').trim() : '';
            const maspRaw = maspColIdx >= 0 ? extractCleanMasp(String(cols[maspColIdx] ?? '')) : '';

            if (!nomeRaw && !maspRaw) continue;

            const resolvedTurma = resolveImportedTurmaOrCareer(turmaRaw, carreiraRaw, defaultTurma);
            importedStudents.push({
              nomeCompleto: nomeRaw || (maspRaw ? `Aluno MASP ${maspRaw}` : ''),
              turma: resolvedTurma,
              masp: maspRaw
            });
          }
        } else {
          // Planilha sem cabeçalho explícito: interpreta linha a linha ignorando colunas não identificadas
          for (const cols of rawMatrix) {
            const nonEmpty = (cols || []).map(c => String(c || '').trim()).filter(Boolean);
            if (nonEmpty.length === 0) continue;
            const parsedFromRow = parseStudentLinesOrComma(nonEmpty.join(', '), defaultTurma);
            importedStudents.push(...parsedFromRow);
          }
        }
      }

      if (importedStudents.length === 0) {
        setErrorMsg('Nenhum aluno foi identificado no arquivo selecionado.');
        return;
      }

      const detectedTurmasMap = new Map<string, number>();
      importedStudents.forEach(st => {
        const key = st.turma || 'Sem turma';
        detectedTurmasMap.set(key, (detectedTurmasMap.get(key) || 0) + 1);
      });
      const turmasSummary = Array.from(detectedTurmasMap.entries())
        .map(([t, count]) => `${t} (${count})`)
        .join(', ');

      setTurmaManageStagingAlunos(prev => [...prev, ...importedStudents]);
      setTurmaManageFileName(file.name);
      setSuccessMsg(
        `${importedStudents.length} aluno(s) carregado(s) do arquivo "${file.name}". Turmas identificadas: ${turmasSummary}.`
      );
    } catch (err: any) {
      setErrorMsg(`Erro ao ler arquivo de alunos: ${err.message || 'formato inválido'}`);
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveTurmaAndAlunos = async (e: React.FormEvent, selectedCourse: AcademyCourse) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    let finalAlunos = [...turmaManageStagingAlunos];
    if (turmaManageCommaInput.trim()) {
      const extraFromComma = parseStudentLinesOrComma(turmaManageCommaInput, turmaManageSelectedTurma);
      finalAlunos = [...finalAlunos, ...extraFromComma];
    }
    if (turmaManageSingleNome.trim()) {
      const singleTurmaResolved = resolveImportedTurmaOrCareer(
        turmaManageSingleTurma || turmaManageSelectedTurma,
        '',
        turmaManageSelectedTurma
      );
      finalAlunos.push({
        nomeCompleto: turmaManageSingleNome.trim(),
        turma: singleTurmaResolved,
        masp: extractCleanMasp(turmaManageSingleMasp)
      });
    }

    finalAlunos = finalAlunos
      .map(a => ({
        nomeCompleto: String(a.nomeCompleto || '').trim(),
        turma: resolveImportedTurmaOrCareer(a.turma || '', '', turmaManageSelectedTurma),
        masp: extractCleanMasp(a.masp || '')
      }))
      .filter(a => Boolean(a.nomeCompleto));

    if (!turmaManageSelectedTurma && finalAlunos.length === 0) {
      setErrorMsg('Selecione uma Turma ou importe/adicione alunos com suas turmas antes de salvar.');
      return;
    }

    const alunoSemTurma = finalAlunos.find(a => !a.turma);
    if (alunoSemTurma) {
      setErrorMsg(`O aluno "${alunoSemTurma.nomeCompleto}" está sem turma definida. Informe a turma na lista ou selecione uma turma padrão.`);
      return;
    }

    setTurmaManageSaving(true);
    try {
      const cftpLabel = formatCftpCourseLabel(selectedCourse);
      const res = await storage.saveTurmaCftpWithAlunos({
        cursoId: selectedCourse.id,
        cftp: cftpLabel,
        turma: turmaManageSelectedTurma || undefined,
        arquivoAlunosNome: turmaManageFileName || undefined,
        alunos: finalAlunos
      });

      if (!res.success) {
        throw new Error(res.error || 'Erro ao salvar turma e alunos.');
      }

      const added = Number(res.insertedCount ?? finalAlunos.length);
      const turmasJoined = Array.isArray(res.turmas) && res.turmas.length > 0
        ? res.turmas.join(', ')
        : turmaManageSelectedTurma;

      setSuccessMsg(
        added > 0
          ? `Turma(s) ${turmasJoined} associada(s) ao curso com ${added} aluno(s) cadastrado(s)!`
          : `Turma ${turmasJoined} vinculada com sucesso ao curso de formação! Você pode inserir ou importar alunos posteriormente.`
      );
      setTurmaManageStagingAlunos([]);
      setTurmaManageCommaInput('');
      setTurmaManageFileName('');
      setTurmaManageSingleNome('');
      setTurmaManageSingleMasp('');
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao salvar turma e alunos.');
    } finally {
      setTurmaManageSaving(false);
    }
  };

  const handleStartEditSavedAluno = (al: AlunoTurmaCftp) => {
    setEditingAlunoCftpId(al.id);
    setEditingAlunoCftpForm({
      nomeCompleto: al.nomeCompleto || '',
      turma: al.turma || '',
      masp: al.masp || ''
    });
  };

  const handleSaveEditedAluno = async (alunoId: string) => {
    setErrorMsg('');
    if (!editingAlunoCftpForm.nomeCompleto.trim()) {
      setErrorMsg('O nome completo do aluno não pode ficar vazio.');
      return;
    }
    if (!editingAlunoCftpForm.turma.trim()) {
      setErrorMsg('A turma do aluno não pode ficar vazia.');
      return;
    }

    setSavingAlunoCftpEdit(true);
    try {
      const res = await storage.updateAlunoTurmaCftp(alunoId, {
        nomeCompleto: editingAlunoCftpForm.nomeCompleto.trim(),
        turma: formatTurmaDisplayLabel(editingAlunoCftpForm.turma),
        masp: extractCleanMasp(editingAlunoCftpForm.masp)
      });
      if (!res.success) {
        throw new Error(res.error || 'Erro ao atualizar dados do aluno.');
      }
      setSuccessMsg('Dados do aluno atualizados com sucesso!');
      setEditingAlunoCftpId(null);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao atualizar aluno.');
    } finally {
      setSavingAlunoCftpEdit(false);
    }
  };

  // --- 2. WEAPON BOX FORM STATE ---
  const [showBoxModal, setShowBoxModal] = useState(false);
  const [editingBox, setEditingBox] = useState<WeaponBox | null>(null);
  const [boxName, setBoxName] = useState('');
  const [boxDesc, setBoxDesc] = useState('');
  const [selectedBoxWeaponIds, setSelectedBoxWeaponIds] = useState<string[]>([]);

  // Replacement modal
  const [showReplaceModal, setShowReplaceModal] = useState(false);
  const [replaceBox, setReplaceBox] = useState<WeaponBox | null>(null);
  const [oldWeaponId, setOldWeaponId] = useState('');
  const [newWeaponId, setNewWeaponId] = useState('');
  const [replaceReason, setReplaceReason] = useState('');
  const [replaceTeacherName, setReplaceTeacherName] = useState('');
  const [replaceResponsibleName, setReplaceResponsibleName] = useState('');

  const handleOpenBoxModal = (box?: WeaponBox) => {
    if (box) {
      setEditingBox(box);
      setBoxName(box.name);
      setBoxDesc(box.description || '');
      setSelectedBoxWeaponIds(box.weaponIds || []);
    } else {
      setEditingBox(null);
      setBoxName('');
      setBoxDesc('');
      setSelectedBoxWeaponIds([]);
    }
    setShowBoxModal(true);
  };

  const handleSaveBox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!boxName.trim()) return;
    try {
      const res = await storage.saveWeaponBox({
        id: editingBox?.id,
        name: boxName.trim(),
        description: boxDesc.trim(),
        weaponIds: selectedBoxWeaponIds
      });
      if (!res.success) throw new Error(res.error);
      setSuccessMsg('Caixa de armas salva com sucesso!');
      setShowBoxModal(false);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao salvar caixa de armas.');
    }
  };

  const handleOpenReplaceModal = (box: WeaponBox) => {
    setReplaceBox(box);
    setOldWeaponId(box.weaponIds[0] || '');
    setNewWeaponId('');
    setReplaceReason('');
    setReplaceTeacherName('');
    setReplaceResponsibleName(currentUser.name || '');
    setShowReplaceModal(true);
  };

  const handleExecuteReplace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replaceBox || !oldWeaponId || !newWeaponId) return;
    if (!replaceReason.trim()) {
      showTopAlert('Informe o motivo da substituição.', 'warning');
      return;
    }
    const oldW = weapons.find(w => w.id === oldWeaponId);
    const newW = weapons.find(w => w.id === newWeaponId);
    
    const oldBrand = oldW?.brand || oldW?.manufacturer || 'N/A';
    const oldModel = oldW?.model || 'N/A';
    const oldSerial = oldW?.serialNumber || 'N/A';
    const oldDesc = `MARCA: ${oldBrand} | MODELO: ${oldModel} | N/S: ${oldSerial}`;

    const newBrand = newW?.brand || newW?.manufacturer || 'N/A';
    const newModel = newW?.model || 'N/A';
    const newSerial = newW?.serialNumber || 'N/A';
    const newDesc = `MARCA: ${newBrand} | MODELO: ${newModel} | N/S: ${newSerial}`;

    const responsibleName = replaceResponsibleName.trim() || currentUser.name;

    try {
      const res = await storage.replaceWeaponInBox(
        replaceBox.id,
        oldWeaponId,
        oldDesc,
        newWeaponId,
        newDesc,
        replaceReason.trim(),
        replaceTeacherName.trim(),
        responsibleName
      );
      if (!res.success) throw new Error(res.error);
      setSuccessMsg('Arma substituída na caixa com sucesso e histórico gravado.');
      setShowReplaceModal(false);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao substituir arma na caixa.');
    }
  };

  // --- 3. COURSE CLASS FORM STATE ---
  const [showClassModal, setShowClassModal] = useState(false);
  const [editingClass, setEditingClass] = useState<CourseClass | null>(null);
  const [classModalCourseType, setClassModalCourseType] = useState<'Formação' | 'Ensino Continuado'>('Formação');
  const [classCourseId, setClassCourseId] = useState('');
  const [classCareer, setClassCareer] = useState('Delegado');
  const [classTurmaNum, setClassTurmaNum] = useState('01');
  const [selectedCalendarTurma, setSelectedCalendarTurma] = useState('');
  const [classTeacherId, setClassTeacherId] = useState('');
  const [classTeacherName, setClassTeacherName] = useState('');
  const [classSubject, setClassSubject] = useState<'MEAF' | 'TAP' | 'DP'>('MEAF');
  const [classStudentCount, setClassStudentCount] = useState<number>(20);
  const [classLessonPlanId, setClassLessonPlanId] = useState('');

  // Expand / Collapse details & Alunos Modal
  const [expandedClasses, setExpandedClasses] = useState<Record<string, boolean>>({});
  const [selectedStudentsClass, setSelectedStudentsClass] = useState<CourseClass | null>(null);
  const [classStudentsMap, setClassStudentsMap] = useState<Record<string, AlunoTurma[]>>({});
  const [loadingClassStudentsMap, setLoadingClassStudentsMap] = useState<Record<string, boolean>>({});

  // ALUNO TURMA & ALUNO AULAS STATE
  const [classStudents, setClassStudents] = useState<AlunoTurma[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [addStudentMode, setAddStudentMode] = useState<'single' | 'batch'>('batch');
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentMasp, setNewStudentMasp] = useState('');
  const [newStudentBatchText, setNewStudentBatchText] = useState('');
  const [savingStudent, setSavingStudent] = useState(false);

  // Edit / Instrutores Extras State
  const [editingStudent, setEditingStudent] = useState<AlunoTurma | null>(null);
  const [editStudentNome, setEditStudentNome] = useState('');
  const [editStudentMasp, setEditStudentMasp] = useState('');
  const [editStudentSituacao, setEditStudentSituacao] = useState('Ativo');
  const [editStudentInstrutor1, setEditStudentInstrutor1] = useState('');
  const [editStudentInstrutor2, setEditStudentInstrutor2] = useState('');
  const [editStudentInstrutor3, setEditStudentInstrutor3] = useState('');
  const [editStudentInstrutor4, setEditStudentInstrutor4] = useState('');

  // Transfer Student State
  const [transferTargetStudent, setTransferTargetStudent] = useState<AlunoTurma | null>(null);
  const [transferNewClassId, setTransferNewClassId] = useState('');
  const [transferringStudent, setTransferringStudent] = useState(false);

  // Student Lessons Modal State
  const [selectedStudentForLessons, setSelectedStudentForLessons] = useState<AlunoTurma | null>(null);
  const [studentLessons, setStudentLessons] = useState<AlunoAula[]>([]);
  const [loadingStudentLessons, setLoadingStudentLessons] = useState(false);
  const [editingLesson, setEditingLesson] = useState<AlunoAula | null>(null);
  const [lessonFormName, setLessonFormName] = useState('');
  const [lessonFormNumber, setLessonFormNumber] = useState<number>(1);
  const [lessonFormDate, setLessonFormDate] = useState('');
  const [lessonFormTime, setLessonFormTime] = useState('');
  const [lessonFormContent, setLessonFormContent] = useState('');
  const [lessonFormObs, setLessonFormObs] = useState('');
  const [lessonFormGrade, setLessonFormGrade] = useState('');
  const [savingLesson, setSavingLesson] = useState(false);

  const toggleClassDetails = async (classId: string) => {
    const isNowExpanded = !expandedClasses[classId];
    setExpandedClasses(prev => ({
      ...prev,
      [classId]: isNowExpanded
    }));

    if (isNowExpanded && !classStudentsMap[classId]) {
      setLoadingClassStudentsMap(prev => ({ ...prev, [classId]: true }));
      try {
        const students = await storage.getAlunosTurma(classId);
        setClassStudentsMap(prev => ({ ...prev, [classId]: students }));
      } catch (err) {
        console.error('Erro ao carregar alunos:', err);
      } finally {
        setLoadingClassStudentsMap(prev => ({ ...prev, [classId]: false }));
      }
    }
  };

  const handleOpenStudentsModal = async (cls: CourseClass) => {
    setSelectedStudentsClass(cls);
    setLoadingStudents(true);
    setNewStudentName('');
    setNewStudentMasp('');
    setNewStudentBatchText('');
    setEditingStudent(null);
    setTransferTargetStudent(null);
    setSelectedStudentForLessons(null);
    try {
      const students = await storage.getAlunosTurma(cls.id);
      setClassStudents(students);
      setClassStudentsMap(prev => ({ ...prev, [cls.id]: students }));
    } catch (err: any) {
      setErrorMsg('Erro ao carregar alunos da turma.');
    } finally {
      setLoadingStudents(false);
    }
  };

  const loadClassStudents = async (classId: string) => {
    setLoadingStudents(true);
    try {
      const students = await storage.getAlunosTurma(classId);
      setClassStudents(students);
      setClassStudentsMap(prev => ({ ...prev, [classId]: students }));
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingStudents(false);
    }
  };

  const handleAddStudents = async () => {
    if (!selectedStudentsClass) return;
    setSavingStudent(true);
    try {
      let res;
      if (addStudentMode === 'batch') {
        if (!newStudentBatchText.trim()) {
          throw new Error('Insira ao menos um nome de aluno no campo em bloco (um por linha).');
        }
        res = await storage.addAlunosTurma({
          turmaId: selectedStudentsClass.id,
          names: newStudentBatchText
        });
      } else {
        if (!newStudentName.trim()) {
          throw new Error('Informe o nome do aluno.');
        }
        res = await storage.addAlunosTurma({
          turmaId: selectedStudentsClass.id,
          name: newStudentName.trim(),
          masp: newStudentMasp.trim() || undefined
        });
      }

      if (!res.success) throw new Error(res.error);
      setSuccessMsg(`Aluno(s) cadastrado(s) com sucesso na turma ${selectedStudentsClass.code || selectedStudentsClass.name}!`);
      setNewStudentName('');
      setNewStudentMasp('');
      setNewStudentBatchText('');
      await loadClassStudents(selectedStudentsClass.id);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao cadastrar aluno(s).');
    } finally {
      setSavingStudent(false);
    }
  };

  const handleDeleteStudent = async (studentId: string) => {
    if (!selectedStudentsClass) return;
    try {
      const res = await storage.deleteAlunoTurma(studentId);
      if (!res.success) throw new Error(res.error);
      setSuccessMsg('Aluno removido com sucesso.');
      await loadClassStudents(selectedStudentsClass.id);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao remover aluno.');
    }
  };

  const handleOpenEditStudent = (student: AlunoTurma) => {
    setEditingStudent(student);
    setEditStudentNome(student.nomeAluno);
    setEditStudentMasp(student.maspAluno || '');
    setEditStudentSituacao(student.situacaoAluno || 'Ativo');
    setEditStudentInstrutor1(student.instrutor1Aluno || '');
    setEditStudentInstrutor2(student.instrutor2Aluno || '');
    setEditStudentInstrutor3(student.instrutor3Aluno || '');
    setEditStudentInstrutor4(student.instrutor4Aluno || '');
  };

  const handleSaveEditStudent = async () => {
    if (!editingStudent || !selectedStudentsClass) return;
    setSavingStudent(true);
    try {
      const res = await storage.updateAlunoTurma(editingStudent.id, {
        nomeAluno: editStudentNome,
        maspAluno: editStudentMasp,
        situacaoAluno: editStudentSituacao,
        instrutor1Aluno: editStudentInstrutor1,
        instrutor2Aluno: editStudentInstrutor2,
        instrutor3Aluno: editStudentInstrutor3,
        instrutor4Aluno: editStudentInstrutor4
      });
      if (!res.success) throw new Error(res.error);
      setSuccessMsg(`Cadastro do aluno ${editStudentNome} atualizado!`);
      setEditingStudent(null);
      await loadClassStudents(selectedStudentsClass.id);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao salvar alterações do aluno.');
    } finally {
      setSavingStudent(false);
    }
  };

  const handleOpenTransferModal = (student: AlunoTurma) => {
    setTransferTargetStudent(student);
    setTransferNewClassId('');
  };

  const handleExecuteTransfer = async () => {
    if (!transferTargetStudent || !transferNewClassId || !selectedStudentsClass) return;
    setTransferringStudent(true);
    try {
      const res = await storage.transferAlunoTurma(transferTargetStudent.id, transferNewClassId);
      if (!res.success) throw new Error(res.error);
      setSuccessMsg(`Aluno ${transferTargetStudent.nomeAluno} transferido de turma com sucesso! Todas as aulas e notas foram mantidas.`);
      setTransferTargetStudent(null);
      await loadClassStudents(selectedStudentsClass.id);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao transferir aluno de turma.');
    } finally {
      setTransferringStudent(false);
    }
  };

  // Lessons Handlers
  const handleOpenLessonsModal = async (student: AlunoTurma) => {
    setSelectedStudentForLessons(student);
    setLoadingStudentLessons(true);
    setEditingLesson(null);
    resetLessonForm();
    try {
      const aulas = await storage.getAlunoAulas(student.id);
      setStudentLessons(aulas);
    } catch (err) {
      setErrorMsg('Erro ao carregar aulas do aluno.');
    } finally {
      setLoadingStudentLessons(false);
    }
  };

  const resetLessonForm = () => {
    setEditingLesson(null);
    setLessonFormName('');
    setLessonFormNumber(1);
    setLessonFormDate('');
    setLessonFormTime('');
    setLessonFormContent('');
    setLessonFormObs('');
    setLessonFormGrade('');
  };

  const handleEditLesson = (lesson: AlunoAula) => {
    setEditingLesson(lesson);
    setLessonFormName(lesson.aulaNomeAluno);
    setLessonFormNumber(lesson.aulaNumeroAluno || 1);
    setLessonFormDate(lesson.aulaDataAluno || '');
    setLessonFormTime(lesson.aulaHoraAluno || '');
    setLessonFormContent(lesson.aulaConteudoAluno || '');
    setLessonFormObs(lesson.observacaoAluno || '');
    setLessonFormGrade(lesson.notaAluno || '');
  };

  const handleSaveLesson = async () => {
    if (!selectedStudentForLessons) return;
    if (!lessonFormName.trim()) {
      setErrorMsg('Informe o nome da aula.');
      return;
    }
    setSavingLesson(true);
    try {
      const res = await storage.saveAlunoAula(selectedStudentForLessons.id, {
        id: editingLesson?.id,
        aulaNomeAluno: lessonFormName.trim(),
        aulaNumeroAluno: Number(lessonFormNumber) || 1,
        aulaDataAluno: lessonFormDate || undefined,
        aulaHoraAluno: lessonFormTime || undefined,
        aulaConteudoAluno: lessonFormContent.slice(0, 500),
        observacaoAluno: lessonFormObs || undefined,
        notaAluno: lessonFormGrade || undefined
      });
      if (!res.success) throw new Error(res.error);
      setSuccessMsg('Aula/nota do aluno salva com sucesso!');
      resetLessonForm();
      const updated = await storage.getAlunoAulas(selectedStudentForLessons.id);
      setStudentLessons(updated);
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao salvar aula do aluno.');
    } finally {
      setSavingLesson(false);
    }
  };

  const handleDeleteLesson = async (aulaId: string) => {
    if (!selectedStudentForLessons) return;
    try {
      const res = await storage.deleteAlunoAula(aulaId);
      if (!res.success) throw new Error(res.error);
      setSuccessMsg('Aula removida com sucesso.');
      const updated = await storage.getAlunoAulas(selectedStudentForLessons.id);
      setStudentLessons(updated);
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao remover aula.');
    }
  };

  const getCareerAbbr = (car: string): 'DL' | 'IP' | 'EP' | 'PC' | 'ML' => {
    const c = (car || '').toUpperCase();
    if (c.includes('DELEGADO') || c.includes('DL')) return 'DL';
    if (c.includes('INVESTIGADOR') || c.includes('IP')) return 'IP';
    if (c.includes('ESCRIVÃ') || c.includes('ESCRIVAO') || c.includes('EP')) return 'EP';
    if (c.includes('PERITO') || c.includes('PC')) return 'PC';
    if (c.includes('MÉDICO') || c.includes('MEDICO') || c.includes('LEGISTA') || c.includes('ML')) return 'ML';
    return 'DL';
  };

  const getTeacherDisplayName = (cls: CourseClass) => {
    if (cls.teacherUserIds && cls.teacherUserIds.length > 0) {
      const names = cls.teacherUserIds
        .map(id => teachers.find(t => t.id === id || t.userId === id || t.masp === id)?.name)
        .filter(Boolean);
      if (names.length > 0) return names.join(', ');
    }
    if (cls.teacherUserId) {
      const found = teachers.find(t => t.id === cls.teacherUserId || t.userId === cls.teacherUserId || t.masp === cls.teacherUserId);
      if (found) return found.name;
    }
    if (cls.teacherName) return cls.teacherName;
    return 'Não informado';
  };

  const getLessonPlanDisplayName = (cls: CourseClass) => {
    const planId = cls.plano_de_aula || cls.lessonPlanId;
    if (planId) {
      const found = lessonPlans.find(p => p.id === planId);
      if (found) return found.name;
    }
    if (cls.lessonPlanName) return cls.lessonPlanName;
    return 'Nenhum vinculado';
  };

  const getClassStartAndEndDates = (cls: CourseClass) => {
    let firstDate = cls.firstClassDate || '';
    let lastDate = cls.lastClassDate || '';

    if (!firstDate || !lastDate) {
      const codeToMatch = formatTurmaCode(cls.turmaCalendario || cls.code || cls.name || '');
      const matchingCal = calendarRecords.filter(r => {
        if (!r.data_calendario) return false;
        const formattedRecTurma = formatTurmaCode(r.turma_calendario || '');
        if (codeToMatch && formattedRecTurma === codeToMatch) return true;

        const abbr = cls.careerAbbreviation || getCareerAbbr(cls.career);
        const num = (cls.turmaNumber || '01').padStart(2, '0').slice(-2);
        const targetStr = `${abbr}${num}`.toUpperCase();
        const recStr = (r.turma_calendario || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
        return recStr.includes(targetStr);
      });

      if (matchingCal.length > 0) {
        const sortedDates = matchingCal.map(r => r.data_calendario).sort();
        if (!firstDate) firstDate = sortedDates[0];
        if (!lastDate) lastDate = sortedDates[sortedDates.length - 1];
      }
    }

    if (!firstDate || !lastDate) {
      const linkedCourse = academyCourses.find(c => c.id === cls.courseId);
      if (linkedCourse) {
        if (!firstDate && linkedCourse.startDate) firstDate = linkedCourse.startDate;
        if (!lastDate && linkedCourse.endDate) lastDate = linkedCourse.endDate;
        if (linkedCourse.dates && linkedCourse.dates.length > 0) {
          const sorted = [...linkedCourse.dates].sort();
          if (!firstDate) firstDate = sorted[0];
          if (!lastDate) lastDate = sorted[sorted.length - 1];
        }
      }
    }

    const formatDate = (dStr?: string) => {
      if (!dStr) return 'Não informada';
      if (dStr.includes('/')) return dStr;
      const parts = dStr.split('-');
      if (parts.length === 3) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`;
      }
      return dStr;
    };

    return {
      firstClassDateFormatted: formatDate(firstDate),
      lastClassDateFormatted: formatDate(lastDate)
    };
  };

  const handleOpenClassModal = (cls?: CourseClass | null, targetType: 'Formação' | 'Ensino Continuado' = 'Formação', initialCalTurma?: string) => {
    if (cls) {
      const linked = academyCourses.find(c => c.id === cls.courseId);
      const effectiveType = linked?.type || targetType;
      setEditingClass(cls);
      setClassModalCourseType(effectiveType);
      setClassCourseId(cls.courseId);
      setClassCareer(cls.career);
      const digits = (cls.turmaNumber || cls.code || cls.name || '').replace(/\D/g, '');
      setClassTurmaNum(digits ? digits.padStart(2, '0').slice(-2) : '01');
      setSelectedCalendarTurma(initialCalTurma || cls.turmaCalendario || '');
      const primaryTeacher = cls.teacherUserId || (cls.teacherUserIds && cls.teacherUserIds[0]) || '';
      setClassTeacherId(primaryTeacher);
      const teacherObj = teachers.find(t => t.id === primaryTeacher || t.userId === primaryTeacher);
      setClassTeacherName(teacherObj?.name || cls.teacherName || '');
      setClassSubject(cls.subject);
      setClassStudentCount(cls.studentCount);
      setClassLessonPlanId(cls.plano_de_aula || cls.lessonPlanId || '');
    } else {
      const initialSubject: 'MEAF' | 'TAP' | 'DP' = 'MEAF';
      const initialMatching = teachers.filter(t => t.teacherSubject === initialSubject);
      const defaultTeacher = initialMatching[0] || teachers[0];

      const matchingCourses = academyCourses.filter(c => c.type === targetType);

      setEditingClass(null);
      setClassModalCourseType(targetType);
      setClassCourseId(matchingCourses[0]?.id || '');

      if (initialCalTurma) {
        setSelectedCalendarTurma(initialCalTurma);
        const parsed = parseTurmaCalendarCode(initialCalTurma);
        setClassCareer(parsed.career);
        setClassTurmaNum(parsed.turmaNumber);
      } else if (targetType === 'Formação' && availableCalendarTurmas.length > 0) {
        const firstCal = availableCalendarTurmas[0];
        setSelectedCalendarTurma(firstCal);
        const parsed = parseTurmaCalendarCode(firstCal);
        setClassCareer(parsed.career);
        setClassTurmaNum(parsed.turmaNumber);
      } else {
        setSelectedCalendarTurma('');
        setClassCareer('Delegado');
        setClassTurmaNum('01');
      }

      setClassSubject(initialSubject);
      setClassTeacherId('');
      setClassTeacherName('');
      setClassStudentCount(0);
      setClassLessonPlanId('');
    }
    setShowClassModal(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classCourseId) {
      showTopAlert('Selecione um curso.', 'warning');
      return;
    }
    const selectedCourse = academyCourses.find(c => c.id === classCourseId);
    const selectedTeacher = teachers.find(t => t.id === classTeacherId);
    const selectedPlan = lessonPlans.find(p => p.id === classLessonPlanId);

    const abbr = getCareerAbbr(classCareer);
    const formattedNum = (classTurmaNum.trim() || '01').padStart(2, '0').slice(-2);
    const fullName = `${abbr}-${formattedNum}`;

    // Check duplicate turma in same course & career
    const isDuplicate = courseClasses.some(c =>
      c.id !== editingClass?.id &&
      c.courseId === classCourseId &&
      c.career === classCareer &&
      (c.turmaNumber === formattedNum || (c.code && c.code.endsWith(`-${formattedNum}`)))
    );

    if (isDuplicate) {
      showTopAlert(`Não é possível salvar duas turmas com o mesmo número (${formattedNum}) para a carreira "${classCareer}" neste mesmo curso.`, 'warning');
      return;
    }

    const finalTeacherName = classTeacherName.trim() || selectedTeacher?.name || (classTeacherId ? 'Professor' : 'A definir');

    let firstClassDate: string | undefined = editingClass?.firstClassDate;
    let lastClassDate: string | undefined = editingClass?.lastClassDate;

    if (selectedCalendarTurma) {
      const matchingCalRecords = calendarRecords.filter(
        r => formatTurmaCode(r.turma_calendario) === selectedCalendarTurma && r.data_calendario
      );
      if (matchingCalRecords.length > 0) {
        const sortedDates = matchingCalRecords.map(r => r.data_calendario).sort();
        firstClassDate = sortedDates[0];
        lastClassDate = sortedDates[sortedDates.length - 1];
      }
    }

    try {
      const res = await storage.saveCourseClass({
        id: editingClass?.id,
        courseId: classCourseId,
        courseName: selectedCourse?.name || '',
        career: classCareer,
        careerAbbreviation: abbr,
        turmaNumber: formattedNum,
        code: fullName,
        name: fullName,
        teacherUserId: classTeacherId,
        teacherUserIds: classTeacherId ? [classTeacherId] : [],
        teacherName: finalTeacherName,
        subject: classSubject,
        studentCount: Number(classStudentCount) || 1,
        plano_de_aula: classLessonPlanId || undefined,
        lessonPlanId: classLessonPlanId || undefined,
        lessonPlanName: selectedPlan ? selectedPlan.name : undefined,
        firstClassDate,
        lastClassDate,
        turmaCalendario: selectedCalendarTurma || undefined,
        departmentId: currentUser.departmentId
      });
      if (!res.success) throw new Error(res.error);
      setSuccessMsg(`Turma ${fullName} salva com sucesso!`);
      setShowClassModal(false);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao salvar turma.');
    }
  };

  // --- 3.5 LESSON PLAN FORM STATE AND HANDLERS ---
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [editingPlan, setEditingPlan] = useState<LessonPlan | null>(null);
  const [planName, setPlanName] = useState('');
  const [planTurmaCode, setPlanTurmaCode] = useState('');
  const [planCareer, setPlanCareer] = useState<AcademyCareer>('Delegado');
  const [planYear, setPlanYear] = useState<number>(new Date().getFullYear());
  const [planType, setPlanType] = useState<'curso de formação' | 'curso ensino continuado'>('curso de formação');
  const [planLessonCount, setPlanLessonCount] = useState<number>(5);
  const [planLessonsData, setPlanLessonsData] = useState<LessonPlanItem[]>([]);

  const handleOpenPlanModal = (plan?: LessonPlan) => {
    if (plan) {
      setEditingPlan(plan);
      setPlanName(plan.name);
      setPlanTurmaCode(plan.turmaCode || '');
      setPlanCareer(plan.career as AcademyCareer);
      setPlanYear(plan.year);
      setPlanType(plan.type);
      setPlanLessonCount(plan.lessonCount);
      setPlanLessonsData(plan.lessonsData || []);
    } else {
      setEditingPlan(null);
      setPlanName('');
      setPlanTurmaCode('');
      setPlanCareer('Delegado');
      setPlanYear(new Date().getFullYear());
      setPlanType('curso de formação');
      setPlanLessonCount(5);

      const defaultCaliber = ammoStocks[0]?.caliber || '9x19mm';
      const initialItems: LessonPlanItem[] = Array.from({ length: 5 }, (_, i) => ({
        lessonNumber: i + 1,
        shotsPerStudent: 50,
        caliberName: defaultCaliber,
        instructorShots: 10
      }));
      setPlanLessonsData(initialItems);
    }
    setShowPlanModal(true);
  };

  const handlePlanLessonCountChange = (count: number) => {
    const newCount = Math.max(1, Math.min(30, count));
    setPlanLessonCount(newCount);
    setPlanLessonsData(prev => {
      const updated = [...prev];
      if (newCount > updated.length) {
        const defaultCaliber = ammoStocks[0]?.caliber || '9x19mm';
        for (let i = updated.length; i < newCount; i++) {
          updated.push({
            lessonNumber: i + 1,
            shotsPerStudent: 50,
            caliberName: defaultCaliber,
            instructorShots: 10
          });
        }
      } else {
        updated.length = newCount;
      }
      return updated;
    });
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planName.trim()) {
      showTopAlert('Informe o nome do plano de aula.', 'warning');
      return;
    }

    try {
      const res = await storage.saveLessonPlan({
        id: editingPlan?.id,
        name: planName.trim(),
        turmaCode: planTurmaCode || undefined,
        career: planCareer,
        year: Number(planYear) || new Date().getFullYear(),
        type: planType,
        lessonCount: Number(planLessonCount) || 1,
        lessonsData: planLessonsData,
        departmentId: currentUser.departmentId
      });
      if (!res.success) throw new Error(res.error);
      setSuccessMsg(`Plano de aula "${planName}" salvo com sucesso!`);
      setShowPlanModal(false);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao salvar plano de aula.');
    }
  };

  // --- 4. COURSE MOVEMENT (SAÍDA / RETORNO) STATE ---
  const [showMovementModal, setShowMovementModal] = useState(false);
  const [movClassId, setMovClassId] = useState('');
  const [movPlanId, setMovPlanId] = useState('');
  const [movLessonNumber, setMovLessonNumber] = useState<number>(1);
  const [movSelectedBoxIds, setMovSelectedBoxIds] = useState<string[]>([]);
  const [movAmmoItems, setMovAmmoItems] = useState<{ id: string; caliberId: string; vaultSpaceId: string; quantity: number }[]>([]);
  const [movRecipientType, setMovRecipientType] = useState<'inside' | 'outside'>('inside');
  const [movTeacherUserId, setMovTeacherUserId] = useState('');
  const [movTeacherNameOutside, setMovTeacherNameOutside] = useState('');
  const [movNotes, setMovNotes] = useState('');

  // Retorno / Fechar Mapa modal
  const [showRetornoModal, setShowRetornoModal] = useState(false);
  const [retornoMovement, setRetornoMovement] = useState<CourseMovement | null>(null);
  const [retornoSelectedBoxIds, setRetornoSelectedBoxIds] = useState<string[]>([]);
  const [retornoAmmoUsed, setRetornoAmmoUsed] = useState<number>(0);
  const [retornoAmmoReturned, setRetornoAmmoReturned] = useState<number>(0);
  const [retornoMaterials, setRetornoMaterials] = useState('');
  const [retornoNotes, setRetornoNotes] = useState('');
  const [retornoUserName, setRetornoUserName] = useState('');

  const handleOpenSaidaModal = () => {
    setErrorMsg('');
    const firstClass = courseClasses[0];
    setMovClassId(firstClass?.id || '');
    setMovSelectedBoxIds([]);

    // Filter plans with type 'curso de formação'
    const formacaoPlans = lessonPlans.filter(p => (p.type || '').toLowerCase().includes('formação'));
    const initialPlan = formacaoPlans[0];
    setMovPlanId(initialPlan?.id || '');
    setMovLessonNumber(1);

    const lessonItem = initialPlan?.lessonsData[0];
    const targetCalName = lessonItem?.caliberName || ammoStocks[0]?.caliber || '';
    const selCalObj = calibers.find(c => c.id === targetCalName || c.name.toLowerCase() === targetCalName.toLowerCase()) || calibers[0];

    // Filter MEAF vaults
    const meafVaults = vaultSpaces.filter(v => {
      if (v.unitId === 'unit-acad-meaf') return true;
      const linkedUnit = units.find(u => u.id === v.unitId);
      if (linkedUnit && (linkedUnit.name.toUpperCase().includes('MEAF') || linkedUnit.code?.toUpperCase().includes('MEAF'))) return true;
      if (v.name?.toUpperCase().includes('MEAF') || v.code?.toUpperCase().includes('MEAF')) return true;
      return false;
    });
    const displayVaults = meafVaults.length > 0 ? meafVaults : vaultSpaces;

    const matchingStock = ammoStocks.find(a =>
      selCalObj && (a.caliberId === selCalObj.id || (a.caliber && a.caliber.toLowerCase() === selCalObj.name.toLowerCase()))
    ) || ammoStocks[0];

    const studentCount = firstClass?.studentCount || 20;
    const shotsPerStudent = lessonItem?.shotsPerStudent || 0;
    const instructorShots = lessonItem?.instructorShots || 0;
    const baseQty = (shotsPerStudent * studentCount) + instructorShots;
    const suppliedQty = Math.round(baseQty * 1.10);

    setMovAmmoItems([
      {
        id: '1',
        caliberId: selCalObj?.id || calibers[0]?.id || '',
        vaultSpaceId: matchingStock?.vaultSpaceId || displayVaults[0]?.id || '',
        quantity: suppliedQty
      }
    ]);

    setMovRecipientType('inside');
    setMovTeacherUserId(firstClass?.teacherUserId || teachers[0]?.id || '');
    setMovTeacherNameOutside('');
    setMovNotes('');
    setShowMovementModal(true);
  };

  const handleExecuteSaida = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movClassId) {
      showTopAlert('Selecione a Turma da Aula.', 'warning');
      return;
    }

    const selectedClass = courseClasses.find(c => c.id === movClassId);
    if (!selectedClass) return;

    const selectedPlan = lessonPlans.find(p => p.id === movPlanId);

    let teacherName = '';
    if (movRecipientType === 'inside') {
      const tUser = users.find(u => u.id === movTeacherUserId);
      teacherName = tUser ? tUser.name : (selectedClass.teacherName || 'Professor');
    } else {
      if (!movTeacherNameOutside.trim()) {
        showTopAlert('Informe o nome do responsável fora do sistema.', 'warning');
        return;
      }
      teacherName = movTeacherNameOutside.trim() + ' (Fora do Sistema)';
    }

    const selectedBoxes = weaponBoxes.filter(b => movSelectedBoxIds.includes(b.id));
    const boxNamesJoined = selectedBoxes.length > 0 ? selectedBoxes.map(b => b.name).join(' + ') : undefined;
    const boxIdsJoined = selectedBoxes.length > 0 ? selectedBoxes.map(b => b.id).join(',') : undefined;

    // Ammo summary & calculation
    const ammoCaliberSummary = movAmmoItems
      .filter(item => item.quantity > 0 || movAmmoItems.length === 1)
      .map(item => {
        const calObj = calibers.find(c => c.id === item.caliberId || c.name === item.caliberId);
        const cName = calObj ? calObj.name : item.caliberId;
        return `${item.quantity}un (${cName})`;
      })
      .join(', ');

    const totalAmmoQuantity = movAmmoItems.reduce((acc, curr) => acc + Number(curr.quantity || 0), 0);
    const primaryItem = movAmmoItems[0];
    const primaryCalObj = calibers.find(c => c.id === primaryItem?.caliberId || c.name === primaryItem?.caliberId);

    try {
      const res = await storage.darSaidaCurso({
        courseId: selectedClass.courseId || selectedClass.id || 'course-default',
        classId: selectedClass.id,
        className: selectedClass.name,
        turmaCode: selectedClass.code || selectedClass.name,
        courseName: selectedClass.courseName,
        career: selectedClass.career,
        subject: selectedClass.subject,
        lessonPlanId: selectedPlan?.id,
        lessonPlanName: selectedPlan?.name,
        lessonNumber: movLessonNumber,
        teacherName,
        teacherUserId: movRecipientType === 'inside' ? movTeacherUserId : undefined,
        boxId: boxIdsJoined,
        boxName: boxNamesJoined,
        caliberId: primaryCalObj ? primaryCalObj.id : primaryItem?.caliberId,
        ammoCaliber: ammoCaliberSummary || primaryCalObj?.name,
        vaultSpaceId: primaryItem?.vaultSpaceId,
        ammoQuantity: totalAmmoQuantity,
        ammoSupplied: totalAmmoQuantity,
        notes: movNotes.trim(),
        issuedByUserId: currentUser.id,
        issuedByUserName: currentUser.name
      });

      if (!res.success) throw new Error(res.error);
      setSuccessMsg('Saída (Aula CFTP) realizada com sucesso!');
      setShowMovementModal(false);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao dar saída (Aula CFTP).');
    }
  };

  const handleOpenRetornoModal = (mov: CourseMovement) => {
    setRetornoMovement(mov);
    const supplied = mov.ammoQuantity || mov.ammoSupplied || 0;
    setRetornoAmmoReturned(supplied); // Default: all returned initially
    setRetornoAmmoUsed(0); // Used = 0 initially

    // Find linked boxes
    const movBoxIds = (mov.boxId || mov.weaponBoxId || '').split(',').map(s => s.trim()).filter(Boolean);
    const matchedBoxes = weaponBoxes.filter(b => 
      movBoxIds.includes(b.id) || (mov.boxName && mov.boxName.toLowerCase().includes(b.name.toLowerCase()))
    );

    const initialIds = matchedBoxes.map(b => b.id);
    setRetornoSelectedBoxIds(initialIds);

    const boxNamesStr = matchedBoxes.map(b => b.name).join(' + ');
    setRetornoMaterials(
      boxNamesStr 
        ? `Caixas devolvidas ao cofre: ${boxNamesStr}` 
        : 'Caixas de armamento e acessórios devolvidos em perfeito estado'
    );
    setRetornoNotes(mov.notes || '');
    setRetornoUserName(mov.teacherName || currentUser.name);
    setShowRetornoModal(true);
  };

  const handleExecuteRetorno = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!retornoMovement) return;

    try {
      const selectedBoxes = weaponBoxes.filter(b => retornoSelectedBoxIds.includes(b.id));
      const returnedBoxNames = selectedBoxes.map(b => b.name);
      let finalMaterials = retornoMaterials.trim();

      if (returnedBoxNames.length > 0 && !finalMaterials.includes(returnedBoxNames[0])) {
        finalMaterials = `Caixas Devolvidas: ${returnedBoxNames.join(', ')}. ${finalMaterials}`;
      }

      const res = await storage.darRetornoCurso(
        retornoMovement.id,
        Number(retornoAmmoReturned) || 0,
        retornoUserName.trim(),
        {
          ammoUsed: Number(retornoAmmoUsed) || 0,
          returnedMaterials: finalMaterials,
          notes: retornoNotes.trim()
        }
      );
      if (!res.success) throw new Error(res.error);
      setSuccessMsg('Mapa de aula fechado e devolução efetuada com sucesso!');
      setShowRetornoModal(false);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao fechar mapa de aula.');
    }
  };

  // Direct Print PDF function
  const handleDirectPrint = (mov: CourseMovement) => {
    const totalAmmo = mov.ammoQuantity || mov.ammoSupplied || 0;
    const ammoReturned = mov.ammoReturned || 0;
    const ammoUsed = (mov.ammoUsed !== undefined) ? mov.ammoUsed : Math.max(0, totalAmmo - ammoReturned);

    // Build box and weapons detailed list for printed receipt
    const movBoxIds = (mov.boxId || mov.weaponBoxId || '').split(',').map(s => s.trim()).filter(Boolean);
    const matchedBoxes = weaponBoxes.filter(b => 
      movBoxIds.includes(b.id) || (mov.boxName && mov.boxName.toLowerCase().includes(b.name.toLowerCase()))
    );

    let boxesHtml = '';
    if (matchedBoxes.length > 0) {
      boxesHtml = matchedBoxes.map((box) => {
        const boxWeapons = weapons.filter(w => box.weaponIds && box.weaponIds.includes(w.id));
        
        let rows = '';
        if (boxWeapons.length > 0) {
          rows = boxWeapons.map((w, wIdx) => `
            <tr style="border-bottom: 1px solid #e2e8f0;">
              <td style="padding: 5px; text-align: center; font-weight: bold;">${wIdx + 1}</td>
              <td style="padding: 5px; font-weight: bold; color: #1e293b;">${w.type || 'Arma'}</td>
              <td style="padding: 5px;">${w.manufacturer || 'N/I'}</td>
              <td style="padding: 5px;">${w.caliber || 'N/I'}</td>
              <td style="padding: 5px;">${w.model || 'N/I'}</td>
              <td style="padding: 5px; font-family: monospace; font-weight: bold; color: #0f172a;">${w.serialNumber || 'N/I'}</td>
            </tr>
          `).join('');
        } else {
          rows = `
            <tr>
              <td colspan="6" style="padding: 8px; text-align: center; color: #64748b; font-style: italic;">
                Nenhuma arma individual cadastrada nesta caixa.
              </td>
            </tr>
          `;
        }

        return `
          <div style="margin-bottom: 12px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; background: #f8fafc;">
            <div style="font-weight: 800; font-size: 11px; margin-bottom: 6px; color: #0f172a; text-transform: uppercase; letter-spacing: 0.5px;">
              📦 Caixa de Armas: ${box.name} (${boxWeapons.length} arma${boxWeapons.length !== 1 ? 's' : ''})
            </div>
            <table style="width: 100%; border-collapse: collapse; font-size: 10px; text-align: left; background: #ffffff;">
              <thead>
                <tr style="background: #e2e8f0; font-weight: bold; color: #1e293b; border-bottom: 1px solid #cbd5e1;">
                  <th style="padding: 5px; text-align: center; width: 30px;">#</th>
                  <th style="padding: 5px;">Tipo</th>
                  <th style="padding: 5px;">Marca / Fabricante</th>
                  <th style="padding: 5px;">Calibre</th>
                  <th style="padding: 5px;">Modelo</th>
                  <th style="padding: 5px;">Nº de Série</th>
                </tr>
              </thead>
              <tbody>
                ${rows}
              </tbody>
            </table>
          </div>
        `;
      }).join('');
    } else if (mov.boxName) {
      boxesHtml = `
        <div style="padding: 8px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; font-weight: bold; font-size: 11px;">
          Caixa de Armas / Conjunto: ${mov.boxName}
        </div>
      `;
    } else {
      boxesHtml = `<div style="font-style: italic; color: #64748b;">Sem Caixa de Armas vinculada.</div>`;
    }

    const docTitle = buildStandardDocumentTitle(
      'Mapa de Aula (Academia)',
      `${mov.turmaCode || mov.className}`,
      mov.teacherName || mov.issuedByUserName || 'Professor Responsável'
    );

    const html = `
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="UTF-8">
        <title>${escapeHtmlText(docTitle)}</title>
        <style>
          @page { size: A4; margin: 15mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111827; background: #fff; margin: 0; padding: 20px; font-size: 12px; line-height: 1.4; }
          .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #000; padding-bottom: 12px; margin-bottom: 16px; }
          .title { font-size: 16px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; color: #000; }
          .subtitle { font-size: 11px; font-weight: 700; color: #374151; margin-top: 2px; }
          .reg-id { font-family: monospace; font-size: 12px; font-weight: bold; text-align: right; }
          .status-bar { background: #f3f4f6; border: 1px solid #d1d5db; padding: 10px 14px; border-radius: 8px; margin-bottom: 16px; display: flex; justify-content: space-between; font-family: monospace; font-size: 11px; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 16px; }
          .full-width { grid-column: span 2; }
          .box { border: 1px solid #9ca3af; border-radius: 8px; padding: 12px; font-family: monospace; }
          .box-title { font-size: 10px; font-weight: 800; text-transform: uppercase; margin-bottom: 8px; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px; color: #111827; letter-spacing: 0.5px; }
          .field { margin-bottom: 6px; }
          .label { font-size: 9px; font-weight: bold; color: #4b5563; text-transform: uppercase; display: block; }
          .val { font-size: 12px; font-weight: bold; color: #000; }
          .stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; text-align: center; margin-top: 6px; }
          .stat-item { background: #f9fafb; border: 1px solid #e5e7eb; padding: 8px; border-radius: 6px; }
          .signatures { margin-top: 45px; display: grid; grid-template-columns: 1fr 1fr; gap: 40px; text-align: center; font-family: monospace; font-size: 11px; }
          .sig-line { border-top: 1px solid #000; padding-top: 8px; font-weight: bold; }
          .footer { margin-top: 35px; text-align: center; font-size: 9px; color: #6b7280; font-family: monospace; border-top: 1px solid #e5e7eb; padding-top: 10px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="title">POLÍCIA CIVIL • ESTADO DE MINAS GERAIS</div>
            <div class="subtitle">ACADEMIA DE POLÍCIA CIVIL • MAPA DE AULA E MOVIMENTAÇÃO DE MATERIAL</div>
          </div>
          <div class="reg-id">
            REGISTRO DE AULA<br>
            <span style="font-size: 15px; font-weight: 900;">#${mov.id}</span>
          </div>
        </div>

        <div class="status-bar">
          <div><strong>STATUS DO MAPA:</strong> ${(mov.status || 'EM AULA').toUpperCase()}</div>
          <div><strong>Emissão:</strong> ${new Date(mov.issuedAt).toLocaleString('pt-BR')}</div>
        </div>

        <div class="grid">
          <div class="box">
            <div class="box-title">1. Identificação da Aula</div>
            <div class="field"><span class="label">Turma:</span> <span class="val">${mov.turmaCode || mov.className}</span></div>
            <div class="field"><span class="label">Curso / Carreira:</span> <span class="val">${mov.courseName} (${mov.career || 'N/A'})</span></div>
            <div class="field"><span class="label">Disciplina:</span> <span class="val">${mov.subject || 'MEAF'}</span></div>
            <div class="field"><span class="label">Plano de Aula:</span> <span class="val">${mov.lessonPlanName || 'Plano Padrão'} (Aula ${mov.lessonNumber || 1})</span></div>
          </div>

          <div class="box">
            <div class="box-title">2. Pessoal Responsável</div>
            <div class="field"><span class="label">Professor Responsável:</span> <span class="val">${mov.teacherName}</span></div>
            <div class="field"><span class="label">Emitido por (Armeiro):</span> <span class="val">${mov.issuedByUserName || 'Armeiro Responsável'}</span></div>
            ${mov.returnedByUserName ? `<div class="field"><span class="label">Recebido por (Devolução):</span> <span class="val">${mov.returnedByUserName}</span></div>` : ''}
          </div>

          <div class="box full-width">
            <div class="box-title">3. Armamento e Caixas de Armas Fornecidas</div>
            ${boxesHtml}
            ${mov.returnedMaterials ? `<div class="field" style="margin-top: 8px;"><span class="label">Materiais Registrados na Devolução:</span> <span class="val" style="font-size: 11px;">${mov.returnedMaterials}</span></div>` : ''}
          </div>

          ${totalAmmo > 0 ? `
          <div class="box full-width">
            <div class="box-title">4. Balanço de Munições</div>
            <div class="stats-grid">
              <div class="stat-item"><span class="label">Calibre</span><span class="val">${mov.ammoCaliber || 'N/A'}</span></div>
              <div class="stat-item"><span class="label">Fornecida</span><span class="val">${totalAmmo} un</span></div>
              <div class="stat-item"><span class="label">Utilizada</span><span class="val">${mov.status === 'Devolvido' || mov.status === 'Finalizada' ? ammoUsed + ' un' : '-'}</span></div>
              <div class="stat-item"><span class="label">Devolvida ao Cofre</span><span class="val">${mov.status === 'Devolvido' || mov.status === 'Finalizada' ? ammoReturned + ' un' : '-'}</span></div>
            </div>
          </div>
          ` : ''}

          ${mov.notes ? `
          <div class="box full-width">
            <div class="box-title">5. Observações</div>
            <div style="font-size: 11px;">${mov.notes}</div>
          </div>
          ` : ''}
        </div>

        <div class="signatures">
          <div class="sig-line">
            ${mov.issuedByUserName || 'Armeiro Responsável'}<br>
            <span style="font-weight: normal; font-size: 9px; color: #4b5563;">Armeiro Emissor</span>
          </div>
          <div class="sig-line">
            ${mov.teacherName}<br>
            <span style="font-weight: normal; font-size: 9px; color: #4b5563;">Professor / Policial Responsável</span>
          </div>
        </div>

        <div class="footer">
          Documento gerado eletronicamente pelo Sistema de Armeria da Polícia Civil em ${new Date().toLocaleString('pt-BR')}
        </div>
      </body>
      </html>
    `;

    printDocumentInPage(html);
  };

  // Edit Mapa handlers
  const handleOpenEditMovModal = (mov: CourseMovement) => {
    setEditingMovement(mov);
    setEditMovTeacherName(mov.teacherName || '');
    setEditMovLessonNumber(mov.lessonNumber || 1);
    setEditMovLessonPlanName(mov.lessonPlanName || '');
    setEditMovAmmoSupplied(mov.ammoSupplied || mov.ammoQuantity || 0);
    setEditMovNotes(mov.notes || '');
    setShowEditMovModal(true);
  };

  const handleExecuteEditMov = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMovement) return;
    try {
      const res = await storage.updateCourseMovement(editingMovement.id, {
        teacherName: editMovTeacherName.trim(),
        lessonNumber: Number(editMovLessonNumber),
        lessonPlanName: editMovLessonPlanName.trim(),
        ammoSupplied: Number(editMovAmmoSupplied),
        notes: editMovNotes.trim()
      });
      if (!res.success) throw new Error(res.error);
      setSuccessMsg('Mapa de aula atualizado com sucesso!');
      setShowEditMovModal(false);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao atualizar mapa de aula.');
    }
  };

  // Delete handler
  const confirmExecuteDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.type === 'course') await storage.deleteAcademyCourse(deleteTarget.id);
      if (deleteTarget.type === 'box') await storage.deleteWeaponBox(deleteTarget.id);
      if (deleteTarget.type === 'class') await storage.deleteCourseClass(deleteTarget.id);
      if (deleteTarget.type === 'plan') await storage.deleteLessonPlan(deleteTarget.id);
      if (deleteTarget.type === 'movement') await storage.deleteCourseMovement(deleteTarget.id);
      if (deleteTarget.type === 'equipe-cftp') await storage.deleteEquipeProfessoresCftp(deleteTarget.id);
      if (deleteTarget.type === 'turma-cftp') {
        const res = await storage.deleteTurmaCftp(deleteTarget.id);
        if (!res.success) throw new Error(res.error || 'Erro ao excluir turma.');
      }
      if (deleteTarget.type === 'aluno-cftp') {
        const res = await storage.deleteAlunoTurmaCftp(deleteTarget.id);
        if (!res.success) throw new Error(res.error || 'Erro ao excluir aluno.');
      }
      if (deleteTarget.type === 'designacao-equipe-cftp') {
        const res = await storage.deleteDesignacaoEquipeCftp(deleteTarget.id);
        if (!res.success) throw new Error(res.error || 'Erro ao excluir designação de equipe.');
      }
      setSuccessMsg('Item excluído com sucesso.');
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao excluir item.');
    } finally {
      setDeleteTarget(null);
    }
  };

  const renderCalendar = () => {
    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();

    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const monthNames = [
      'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
      'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
    ];

    const prevMonth = () => setCalendarDate(new Date(year, month - 1, 1));
    const nextMonth = () => setCalendarDate(new Date(year, month + 1, 1));

    const toggleDate = (dateStr: string) => {
      setCourseDates(prev =>
        prev.includes(dateStr) ? prev.filter(d => d !== dateStr) : [...prev, dateStr].sort()
      );
    };

    const dayCells = [];
    for (let i = 0; i < firstDay; i++) {
      dayCells.push(<div key={`empty-${i}`} className="p-2" />);
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const monthStr = String(month + 1).padStart(2, '0');
      const dayStr = String(d).padStart(2, '0');
      const fullDate = `${year}-${monthStr}-${dayStr}`;
      const isSelected = courseDates.includes(fullDate);

      dayCells.push(
        <button
          key={fullDate}
          type="button"
          onClick={() => toggleDate(fullDate)}
          className={`p-2 text-xs font-semibold rounded-xl transition-all flex flex-col items-center justify-center border ${
            isSelected
              ? 'bg-amber-500 text-slate-950 border-amber-400 font-extrabold shadow-md scale-105'
              : 'bg-slate-950 text-slate-200 border-slate-800 hover:border-amber-500/50 hover:bg-slate-800'
          }`}
        >
          <span>{d}</span>
          {isSelected && <span className="text-[9px] font-bold">✓</span>}
        </button>
      );
    }

    return (
      <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <button
            type="button"
            onClick={prevMonth}
            className="px-2.5 py-1 text-slate-300 hover:text-amber-400 bg-slate-900 rounded-lg border border-slate-800 text-xs font-bold"
          >
            &larr; Mês Anterior
          </button>
          <span className="font-bold text-amber-400 text-sm font-mono uppercase tracking-wider">
            {monthNames[month]} / {year}
          </span>
          <button
            type="button"
            onClick={nextMonth}
            className="px-2.5 py-1 text-slate-300 hover:text-amber-400 bg-slate-900 rounded-lg border border-slate-800 text-xs font-bold"
          >
            Próximo Mês &rarr;
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-400 uppercase tracking-wider">
          <span>Dom</span>
          <span>Seg</span>
          <span>Ter</span>
          <span>Qua</span>
          <span>Qui</span>
          <span>Sex</span>
          <span>Sáb</span>
        </div>

        <div className="grid grid-cols-7 gap-1">{dayCells}</div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-[11px]">
          <span className="text-slate-400 font-mono">
            Datas Selecionadas: <strong className="text-amber-400 font-extrabold">{courseDates.length} dia(s)</strong>
          </span>
          {courseDates.length > 0 && (
            <button
              type="button"
              onClick={() => setCourseDates([])}
              className="text-red-400 hover:underline text-[10px] font-semibold"
            >
              Limpar Seleção
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      
      {/* Top Banner Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 text-amber-400 rounded-lg">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-100">
              {courseTypeFilterProp === 'Ensino Continuado'
                ? 'Módulo de Ensino Continuado'
                : (courseTypeFilterProp === 'Formação' ? 'Curso de Formação' : 'Academia de Polícia Civil • Gestão de Cursos e Aulas')}
            </h1>
            <p className="text-xs text-slate-400">
              {courseTypeFilterProp === 'Ensino Continuado'
                ? 'Administre todos os Cursos de Ensino Continuado, especializações e aperfeiçoamento da Polícia Civil.'
                : (courseTypeFilterProp === 'Formação'
                  ? 'Cadastro e acompanhamento dos módulos CFTP e horários importados'
                  : 'Controle de turmas, caixas de armamento para instruções, saídas e mapas de aula com balanço de munições')}
            </p>
          </div>
        </div>

        {/* Sub-tab Navigation */}
        {courseTypeFilterProp === 'Formação' ? (
          <div className="flex flex-wrap items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 text-xs font-semibold shrink-0">
            <button
              type="button"
              onClick={() => setFormacaoTab('cftp')}
              className={`px-3.5 py-2 rounded-md transition flex items-center space-x-1.5 whitespace-nowrap ${
                formacaoTab === 'cftp'
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>CFTP</span>
            </button>
            <button
              type="button"
              onClick={() => setFormacaoTab('plano-aula')}
              className={`px-3.5 py-2 rounded-md transition flex items-center space-x-1.5 whitespace-nowrap ${
                formacaoTab === 'plano-aula'
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Plano de Aula</span>
            </button>
            <button
              type="button"
              onClick={() => setFormacaoTab('novo-cftp')}
              className={`px-3.5 py-2 rounded-md transition flex items-center space-x-1.5 whitespace-nowrap ${
                formacaoTab === 'novo-cftp'
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Novo CFTP</span>
            </button>
            {canManageFormacaoTeams && (
              <button
                type="button"
                onClick={handleOpenGerenciarEquipesTab}
                className={`px-3.5 py-2 rounded-md transition flex items-center space-x-1.5 whitespace-nowrap ${
                  formacaoTab === 'gerenciar-equipes'
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Gerenciar Equipes</span>
              </button>
            )}
            {canManageFormacaoTurmas && (
              <button
                type="button"
                onClick={() => handleOpenGerenciarTurmasTab()}
                className={`px-3.5 py-2 rounded-md transition flex items-center space-x-1.5 whitespace-nowrap ${
                  formacaoTab === 'gerenciar-turmas'
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Gerenciar turmas</span>
              </button>
            )}
            {(canManageFormacaoTeams || canManageFormacaoTurmas) && (
              <button
                type="button"
                onClick={handleOpenDesignarEquipeTab}
                className={`px-3.5 py-2 rounded-md transition flex items-center space-x-1.5 whitespace-nowrap ${
                  formacaoTab === 'designar-equipe'
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Designar equipe</span>
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center bg-slate-950 p-1.5 rounded-xl border border-slate-800 text-xs font-semibold">
            <button
              onClick={() => setActiveTab('movements')}
              className={`px-3.5 py-2 rounded-lg transition flex items-center space-x-1.5 whitespace-nowrap ${
                activeTab === 'movements'
                  ? 'bg-amber-500 text-slate-950 font-bold shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Mapas de Aula ({filteredMovements.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('turmas')}
              className={`px-3.5 py-2 rounded-lg transition flex items-center space-x-1.5 whitespace-nowrap ${
                activeTab === 'turmas'
                  ? 'bg-amber-500 text-slate-950 font-bold shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Turmas ({filteredClasses.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('cursos')}
              className={`px-3.5 py-2 rounded-lg transition flex items-center space-x-1.5 whitespace-nowrap ${
                activeTab === 'cursos'
                  ? 'bg-amber-500 text-slate-950 font-bold shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Cursos ({sortedUnifiedCourses.length})</span>
            </button>
          </div>
        )}
      </div>

      {/* Messages na primeira camada */}
      <TopLayerAlert type="success" message={successMsg} onClose={() => setSuccessMsg('')} />
      <TopLayerAlert type="error" message={errorMsg} onClose={() => setErrorMsg('')} />

      {courseTypeFilterProp === 'Formação' ? (
        (() => {
          const nowLocal = new Date();
          const localTodayStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;
          const formacaoCourses = academyCourses.filter(c => c.type === 'Formação');

          const activeCourses: AcademyCourse[] = [];
          const upcomingCourses: AcademyCourse[] = [];
          const pastCourses: AcademyCourse[] = [];

          for (const c of formacaoCourses) {
            const sDate = (c.startDate || (c.dates && c.dates[0]) || '').slice(0, 10);
            const eDate = (c.endDate || (c.dates && c.dates.length > 1 ? c.dates[c.dates.length - 1] : sDate) || '').slice(0, 10);

            if (sDate && localTodayStr < sDate) {
              upcomingCourses.push(c);
            } else if (eDate && localTodayStr > eDate) {
              pastCourses.push(c);
            } else {
              activeCourses.push(c);
            }
          }

          const selectedActiveTeamCourse = activeCourses.find(c => c.id === selectedTeamCourseId) || null;

          const userDefaultSubject = getLoggedUserDefaultSubject();
          const TEAM_SUBJECTS: Array<'MEAF' | 'TAP' | 'DP'> = ['MEAF', 'TAP', 'DP'];

          const getSubjectVisibility = (scopeKey: string): Record<'MEAF' | 'TAP' | 'DP', boolean> => {
            const existing = visibleTeamSubjectsMap[scopeKey];
            if (existing) return existing;
            return {
              MEAF: userDefaultSubject === 'MEAF',
              TAP: userDefaultSubject === 'TAP',
              DP: userDefaultSubject === 'DP'
            };
          };

          const toggleSubjectVisibility = (scopeKey: string, subject: 'MEAF' | 'TAP' | 'DP') => {
            setVisibleTeamSubjectsMap(prev => {
              const current = prev[scopeKey] || {
                MEAF: userDefaultSubject === 'MEAF',
                TAP: userDefaultSubject === 'TAP',
                DP: userDefaultSubject === 'DP'
              };
              return {
                ...prev,
                [scopeKey]: {
                  ...current,
                  [subject]: !current[subject]
                }
              };
            });
          };

          const setAllSubjectsVisibility = (scopeKey: string, showAll: boolean) => {
            setVisibleTeamSubjectsMap(prev => ({
              ...prev,
              [scopeKey]: showAll
                ? { MEAF: true, TAP: true, DP: true }
                : {
                    MEAF: userDefaultSubject === 'MEAF',
                    TAP: userDefaultSubject === 'TAP',
                    DP: userDefaultSubject === 'DP'
                  }
            }));
          };

          const renderTeamsFilteredBySubject = (
            crs: AcademyCourse,
            teamsList: EquipeProfessoresCursoFormacao[],
            scopeKey: string,
            allowManageActions: boolean
          ) => {
            const visibility = getSubjectVisibility(scopeKey);
            const allVisible = TEAM_SUBJECTS.every(s => visibility[s]);

            return (
              <div className="bg-slate-950 border border-slate-800 rounded-lg overflow-hidden" onClick={(e) => e.stopPropagation()}>
                <div className="px-3.5 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-300 mr-1">
                      Filtrar por matéria:
                    </span>
                    {TEAM_SUBJECTS.map(subj => {
                      const countSubj = teamsList.filter(eq => (eq.materia || '').toUpperCase().trim() === subj).length;
                      const isVis = visibility[subj];
                      const isUserSubj = subj === userDefaultSubject;
                      return (
                        <button
                          key={subj}
                          type="button"
                          onClick={() => toggleSubjectVisibility(scopeKey, subj)}
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-bold transition flex items-center gap-1 ${
                            isVis
                              ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                              : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200 hover:border-slate-600'
                          }`}
                          title={isVis ? `Ocultar equipes de ${subj}` : `Exibir equipes de ${subj}`}
                        >
                          <span>{subj}</span>
                          <span className="font-mono tabular-nums opacity-80">({countSubj})</span>
                          {isUserSubj && <span className="text-[9px] text-emerald-400 font-semibold">• Sua</span>}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setAllSubjectsVisibility(scopeKey, !allVisible)}
                    className="text-[11px] font-semibold text-slate-300 hover:text-amber-300 transition whitespace-nowrap"
                  >
                    {allVisible ? 'Somente Minha Matéria' : 'Exibir Todas'}
                  </button>
                </div>

                <div className="divide-y divide-slate-800">
                  {TEAM_SUBJECTS.map(subj => {
                    const subjTeams = teamsList.filter(eq => (eq.materia || '').toUpperCase().trim() === subj);
                    const isVis = visibility[subj];
                    const isUserSubj = subj === userDefaultSubject;

                    return (
                      <div key={subj}>
                        <button
                          type="button"
                          onClick={() => toggleSubjectVisibility(scopeKey, subj)}
                          className="w-full px-3.5 py-2 bg-slate-900/50 hover:bg-slate-900 flex items-center justify-between text-left transition"
                        >
                          <div className="flex items-center space-x-2">
                            <span className="text-xs font-bold text-amber-400 font-mono">{subj}</span>
                            <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                              ({subjTeams.length} equipe{subjTeams.length === 1 ? '' : 's'})
                            </span>
                            {isUserSubj && (
                              <span className="text-[10px] font-semibold text-emerald-400">
                                Matéria vinculada ao usuário
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] font-semibold text-slate-400">
                            {isVis ? 'Ocultar ▲' : 'Exibir ▼'}
                          </span>
                        </button>

                        {isVis && (
                          subjTeams.length === 0 ? (
                            <div className="px-4 py-3 text-xs text-slate-400 bg-slate-950/60">
                              Nenhuma equipe cadastrada em {subj} para este CFTP.
                            </div>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs text-slate-200">
                                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] tracking-wider border-y border-slate-800/80">
                                  <tr>
                                    <th className="py-2 px-3">Equipe</th>
                                    <th className="py-2 px-3">Matéria</th>
                                    <th className="py-2 px-3">CFTP</th>
                                    <th className="py-2 px-3">Início / Fim</th>
                                    <th className="py-2 px-3">Professores</th>
                                    {allowManageActions && <th className="py-2 px-3 text-right">Ações</th>}
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-800/80">
                                  {subjTeams.map(eq => {
                                    const memberEntries = [
                                      { name: eq.equipe01, id: eq.equipe01Id, post: '01' },
                                      { name: eq.equipe02, id: eq.equipe02Id, post: '02' },
                                      { name: eq.equipe03, id: eq.equipe03Id, post: '03' },
                                      { name: eq.equipe04, id: eq.equipe04Id, post: '04' },
                                      { name: eq.equipe05, id: eq.equipe05Id, post: '05' },
                                      { name: eq.equipe06, id: eq.equipe06Id, post: '06' }
                                    ].filter((m) => Boolean(m.name));

                                    return (
                                      <tr key={eq.id} className="hover:bg-slate-900/50 transition">
                                        <td className="py-2 px-3 font-bold text-white whitespace-nowrap">{eq.apelidoEquipe}</td>
                                        <td className="py-2 px-3 font-mono font-bold text-amber-400 whitespace-nowrap">{eq.materia}</td>
                                        <td className="py-2 px-3 text-slate-300 whitespace-nowrap">{eq.cftp}</td>
                                        <td className="py-2 px-3 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                                          {formatBrDate(eq.data1)} a {formatBrDate(eq.data2)}
                                        </td>
                                        <td className="py-2 px-3 text-slate-200">
                                          {(() => {
                                            const profsPool = storage.getProfessorUsersUnscoped();
                                            const normNm = (v?: string | null) =>
                                              String(v || '')
                                                .normalize('NFD')
                                                .replace(/[\u0300-\u036f]/g, '')
                                                .trim()
                                                .toLowerCase();
                                            return memberEntries.map((m, mIdx) => {
                                              const matchedUser =
                                                (m.id ? profsPool.find((u) => u.id === m.id) : undefined) ||
                                                profsPool.find((u) => normNm(u.name) === normNm(m.name));
                                              const tLvl = matchedUser ? normalizeTeacherLevel(matchedUser.teacherLevel) : '03';
                                              return (
                                                <span key={mIdx} className="inline-flex items-center gap-1 mr-2 mb-0.5">
                                                  <strong className="text-amber-400 font-mono">{m.post}:</strong>
                                                  <span>{m.name}</span>
                                                  <span className="text-[10px] font-mono px-1 rounded bg-slate-950 border border-slate-700 text-slate-300" title={`Numérica cadastrada: ${tLvl}`}>
                                                    [{tLvl}]
                                                  </span>
                                                </span>
                                              );
                                            });
                                          })()}
                                        </td>
                                        {allowManageActions && (
                                          <td className="py-2 px-3 text-right whitespace-nowrap">
                                            <div className="inline-flex items-center space-x-1.5">
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setSelectedTeamCourseId(crs.id);
                                                  handleEditTeam(eq);
                                                  setFormacaoTab('gerenciar-equipes');
                                                }}
                                                className="p-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 hover:text-amber-400 transition"
                                                title="Editar Equipe"
                                              >
                                                <Edit2 className="w-3.5 h-3.5" />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setDeleteTarget({
                                                    type: 'equipe-cftp',
                                                    id: eq.id,
                                                    name: `${eq.apelidoEquipe} (${eq.materia})`
                                                  })
                                                }
                                                className="p-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 hover:text-red-400 transition"
                                                title="Excluir Equipe"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                              </button>
                                            </div>
                                          </td>
                                        )}
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          };

          const renderVisualizarTurmasPanel = (crs: AcademyCourse, isEligibleToManage: boolean) => {
            const dedupTurmas = getDeduplicatedCourseTurmas(crs);
            const courseTurmasRegs = getDeduplicatedTurmaRecords(crs.id);
            const courseAlunos = alunosTurmaCftp.filter(a => a.cursoId === crs.id);
            const activeTurmaFilter = visualizarTurmaFilterMap[crs.id] || 'TODAS';

            const filteredAlunos =
              activeTurmaFilter === 'TODAS'
                ? courseAlunos
                : courseAlunos.filter(a => normTurmaKey(a.turma) === normTurmaKey(activeTurmaFilter));

            return (
              <div className="bg-slate-950 border border-slate-800 rounded-lg overflow-hidden" onClick={(e) => e.stopPropagation()}>
                <div className="px-3.5 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-300 mr-1">
                      Turmas do CFTP ({dedupTurmas.length}):
                    </span>
                    <button
                      type="button"
                      onClick={() => setVisualizarTurmaFilterMap(prev => ({ ...prev, [crs.id]: 'TODAS' }))}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-bold transition ${
                        activeTurmaFilter === 'TODAS'
                          ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                          : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Todas ({courseAlunos.length})
                    </button>
                    {dedupTurmas.map(tCode => {
                      const turmaKey = normTurmaKey(tCode);
                      const countAlunos = courseAlunos.filter(a => normTurmaKey(a.turma) === turmaKey).length;
                      const isSavedTurma = courseTurmasRegs.some(t => normTurmaKey(t.turma) === turmaKey);
                      const isSelectedFilter = normTurmaKey(activeTurmaFilter) === turmaKey;

                      return (
                        <button
                          key={tCode}
                          type="button"
                          onClick={() => setVisualizarTurmaFilterMap(prev => ({ ...prev, [crs.id]: tCode }))}
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-bold transition flex items-center gap-1 ${
                            isSelectedFilter
                              ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                              : 'bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <span>{tCode}</span>
                          <span className="font-mono tabular-nums opacity-80">({countAlunos})</span>
                          {isSavedTurma && (
                            <span className="text-[9px] text-emerald-400 font-semibold">• Vinculada</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {isEligibleToManage && canManageFormacaoTurmas && (
                    <button
                      type="button"
                      onClick={() =>
                        handleOpenGerenciarTurmasTab(
                          crs.id,
                          activeTurmaFilter !== 'TODAS' ? activeTurmaFilter : dedupTurmas[0]
                        )
                      }
                      className="px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold transition whitespace-nowrap"
                    >
                      Gerenciar / Inserir Alunos
                    </button>
                  )}
                </div>

                {courseTurmasRegs.length > 0 && (
                  <div className="px-3.5 py-2 bg-slate-900/40 border-b border-slate-800 flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="text-slate-400 font-semibold">Turmas vinculadas:</span>
                    {courseTurmasRegs.map(tReg => {
                      const tCount = courseAlunos.filter(a => normTurmaKey(a.turma) === normTurmaKey(tReg.turma)).length;
                      return (
                        <span
                          key={tReg.id}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-slate-700 bg-slate-950 text-slate-200 font-mono"
                        >
                          <strong className="text-amber-300">{tReg.turma}</strong>
                          <span className="text-slate-400">({tCount} aluno{tCount === 1 ? '' : 's'})</span>
                          {canManageFormacaoTurmas && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  type: 'turma-cftp',
                                  id: tReg.id,
                                  name: `Turma ${tReg.turma} e todos os seus alunos`
                                })
                              }
                              className="text-slate-400 hover:text-red-400 transition ml-0.5"
                              title="Excluir turma vinculada"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </span>
                      );
                    })}
                  </div>
                )}

                {dedupTurmas.length === 0 && courseAlunos.length === 0 ? (
                  <div className="px-4 py-4 text-xs text-slate-400 text-center">
                    Nenhuma turma foi identificada no horário deste CFTP até o momento.
                  </div>
                ) : filteredAlunos.length === 0 ? (
                  <div className="px-4 py-4 text-xs text-slate-400 text-center">
                    {activeTurmaFilter === 'TODAS'
                      ? 'Nenhum aluno cadastrado para este CFTP até o momento. Você pode vincular a turma agora e inserir alunos depois.'
                      : `Nenhum aluno cadastrado na turma ${activeTurmaFilter} até o momento.`}
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-80 overflow-y-auto">
                    <table className="w-full text-left text-xs text-slate-200">
                      <thead className="bg-slate-900 text-slate-300 uppercase text-[10px] tracking-wider border-b border-slate-800 sticky top-0">
                        <tr>
                          <th className="py-2 px-3">Nome completo</th>
                          <th className="py-2 px-3">Turma</th>
                          <th className="py-2 px-3">MASP</th>
                          {canManageFormacaoTurmas && <th className="py-2 px-3 text-right">Ações</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {filteredAlunos.map(al => {
                          const isEditingRow = editingAlunoCftpId === al.id;
                          return (
                            <tr key={al.id} className="hover:bg-slate-900/50 transition">
                              <td className="py-2 px-3 font-medium text-white">
                                {isEditingRow ? (
                                  <input
                                    type="text"
                                    value={editingAlunoCftpForm.nomeCompleto}
                                    onChange={(e) => setEditingAlunoCftpForm(prev => ({ ...prev, nomeCompleto: e.target.value }))}
                                    className="w-full bg-slate-900 border border-amber-500/60 rounded-md px-2 py-1 text-xs text-white focus:outline-none"
                                    placeholder="Nome completo"
                                  />
                                ) : (
                                  al.nomeCompleto || <span className="text-amber-400 italic">Não informado</span>
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono font-bold text-amber-300 whitespace-nowrap">
                                {isEditingRow ? (
                                  <input
                                    type="text"
                                    value={editingAlunoCftpForm.turma}
                                    onChange={(e) => setEditingAlunoCftpForm(prev => ({ ...prev, turma: e.target.value }))}
                                    className="w-24 bg-slate-900 border border-amber-500/60 rounded-md px-2 py-1 text-xs text-white font-mono focus:outline-none"
                                    placeholder="Turma"
                                  />
                                ) : (
                                  al.turma || <span className="text-amber-400 italic">Não informada</span>
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                                {isEditingRow ? (
                                  <input
                                    type="text"
                                    value={editingAlunoCftpForm.masp}
                                    onChange={(e) => setEditingAlunoCftpForm(prev => ({ ...prev, masp: e.target.value }))}
                                    className="w-32 bg-slate-900 border border-amber-500/60 rounded-md px-2 py-1 text-xs text-white font-mono focus:outline-none"
                                    placeholder="MASP (opcional)"
                                  />
                                ) : al.masp ? (
                                  <span className="text-slate-200">{al.masp}</span>
                                ) : (
                                  <span className="text-amber-400/90 text-[11px] font-sans">Não informado (inserir depois)</span>
                                )}
                              </td>
                              {canManageFormacaoTurmas && (
                                <td className="py-2 px-3 text-right whitespace-nowrap">
                                  {isEditingRow ? (
                                    <div className="inline-flex items-center space-x-1.5">
                                      <button
                                        type="button"
                                        disabled={savingAlunoCftpEdit}
                                        onClick={() => handleSaveEditedAluno(al.id)}
                                        className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition"
                                      >
                                        {savingAlunoCftpEdit ? 'Salvando...' : 'Salvar'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingAlunoCftpId(null)}
                                        className="px-2.5 py-1 rounded-md border border-slate-700 text-slate-300 hover:text-white text-[11px] font-semibold"
                                      >
                                        Cancelar
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="inline-flex items-center space-x-1.5">
                                      <button
                                        type="button"
                                        onClick={() => handleStartEditSavedAluno(al)}
                                        className="p-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 hover:text-amber-400 transition"
                                        title="Editar / completar dados do aluno"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setDeleteTarget({
                                            type: 'aluno-cftp',
                                            id: al.id,
                                            name: `${al.nomeCompleto} (${al.turma})`
                                          })
                                        }
                                        className="p-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 hover:text-red-400 transition"
                                        title="Excluir aluno"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          };

          const renderCftpCourseList = (items: AcademyCourse[], emptyText: string, isActiveGroup = false, isUpcomingGroup = false) => {
            if (items.length === 0) {
              return (
                <div className="px-4 py-6 text-center text-xs text-slate-400 border-t border-slate-800">
                  {emptyText}
                </div>
              );
            }
            return (
              <div className="divide-y divide-slate-800 border-t border-slate-800">
                {items.map((crs) => {
                  const sDate = (crs.startDate || (crs.dates && crs.dates[0]) || '').slice(0, 10);
                  const eDate = (crs.endDate || (crs.dates && crs.dates.length > 1 ? crs.dates[crs.dates.length - 1] : sDate) || '').slice(0, 10);
                  const careersArr = Array.isArray(crs.careers) && crs.careers.length > 0
                    ? crs.careers
                    : (crs.career ? String(crs.career).split(',').map(s => s.trim()).filter(Boolean) : []);
                  const scheduleRows = Array.isArray(crs.moduleSchedule) ? crs.moduleSchedule : [];
                  const isScheduleOpen = Boolean(expandedCftpScheduleIds[crs.id]);
                  const isTeamsOpen = Boolean(expandedCftpTeamsIds[crs.id]);
                  const isTurmasOpen = Boolean(expandedCftpTurmasIds[crs.id]);
                  const isPortariaOpen = Boolean(expandedCftpPortariaIds[crs.id]);
                  const coursePortariaProfs = Array.isArray(crs.portariaProfessores) ? crs.portariaProfessores : [];
                  const hasPortaria = Boolean(crs.portariaNome || coursePortariaProfs.length > 0);
                  const courseTeamsList = equipesProfessoresCftp.filter(eq => eq.cursoId === crs.id);
                  const courseTeamsCount = courseTeamsList.length;
                  const courseDedupTurmas = getDeduplicatedCourseTurmas(crs);
                  const courseAlunosCount = alunosTurmaCftp.filter(a => a.cursoId === crs.id).length;

                  return (
                    <div
                      key={crs.id}
                      className="p-4 transition space-y-3 hover:bg-slate-800/30"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="text-sm font-bold text-white">
                              {crs.module || crs.name}
                            </span>
                            <span className="text-xs font-mono text-amber-400 tabular-nums">
                              {crs.code}
                            </span>
                            <span className="text-xs text-slate-300 font-mono tabular-nums">
                              {formatBrDate(sDate)} a {formatBrDate(eDate)}
                            </span>
                          </div>

                          <div className="text-xs text-slate-300">
                            <span className="text-slate-400 font-semibold">Carreiras: </span>
                            {careersArr.length > 0 ? careersArr.join(', ') : 'Não informada'}
                          </div>

                          {hasPortaria && (
                            <div className="text-xs flex flex-wrap items-center gap-1.5">
                              <span className="text-slate-400 font-semibold">Portaria:</span>
                              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold font-mono text-[11px]">
                                {crs.portariaNome || 'Portaria CFTP'}
                              </span>
                              <span className="text-slate-300 text-[11px] font-mono tabular-nums">
                                ({coursePortariaProfs.length} professor{coursePortariaProfs.length === 1 ? '' : 'es'})
                              </span>
                            </div>
                          )}

                          {(() => {
                            const linkedPlan = crs.lessonPlanId
                              ? lessonPlans.find(p => p.id === crs.lessonPlanId)
                              : undefined;
                            const resolvedPlanName = linkedPlan?.name || crs.lessonPlanName || '';
                            const resolvedPlanSubj = linkedPlan?.subject
                              ? String(linkedPlan.subject).toUpperCase().trim()
                              : '';
                            const resolvedPlanLessons = linkedPlan
                              ? (linkedPlan.lessonCount || (Array.isArray(linkedPlan.lessonsData) ? linkedPlan.lessonsData.length : 0))
                              : 0;
                            return (
                              <div className="text-xs flex flex-wrap items-center gap-1.5">
                                <span className="text-slate-400 font-semibold">Plano de Aula:</span>
                                {resolvedPlanName ? (
                                  <span className="text-sky-300 font-semibold">
                                    {resolvedPlanSubj ? `[${resolvedPlanSubj}] ` : ''}
                                    {resolvedPlanName}
                                    {resolvedPlanLessons > 0 ? ` (${resolvedPlanLessons} aula${resolvedPlanLessons === 1 ? '' : 's'})` : ''}
                                  </span>
                                ) : (
                                  <span className="text-amber-400 italic">
                                    Não vinculado — clique em editar para selecionar um plano de aula
                                  </span>
                                )}
                              </div>
                            );
                          })()}

                          <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="font-mono tabular-nums">
                              Horário do módulo: <strong className="text-slate-200">{scheduleRows.length}</strong> registro(s)
                            </span>
                            <span className="font-mono tabular-nums">
                              Equipes vinculadas: <strong className="text-amber-300">{courseTeamsCount}</strong>
                            </span>
                            <span className="font-mono tabular-nums">
                              Turmas: <strong className="text-slate-200">{courseDedupTurmas.length}</strong> · Alunos: <strong className="text-emerald-300">{courseAlunosCount}</strong>
                            </span>
                            {crs.scheduleFileName && (
                              <span className="text-slate-400">Arquivo: {crs.scheduleFileName}</span>
                            )}
                            {crs.adequacaoResumo && (
                              <span
                                className={`font-mono font-bold ${
                                  crs.adequacaoResumo.semConflitosEstande ? 'text-emerald-400' : 'text-red-400'
                                }`}
                              >
                                • Estande:{' '}
                                {crs.adequacaoResumo.semConflitosEstande
                                  ? `Sem conflitos (${crs.adequacaoResumo.qtdAdequacoesRealizadas} adequação(ões))`
                                  : `${crs.adequacaoResumo.conflitosNaoResolvidos.length} conflito(s) pendente(s)`}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                          {hasPortaria && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCftpPortariaIds(prev => ({
                                  ...prev,
                                  [crs.id]: !prev[crs.id]
                                }))
                              }
                              className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition flex items-center space-x-1.5 whitespace-nowrap ${
                                isPortariaOpen
                                  ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                                  : 'bg-slate-950 border-emerald-500/50 text-emerald-300 hover:bg-emerald-500 hover:text-slate-950'
                              }`}
                            >
                              <Users className="w-3.5 h-3.5" />
                              <span>{isPortariaOpen ? 'Ocultar Portaria' : 'Ver Portaria'}</span>
                            </button>
                          )}

                          {(isActiveGroup || courseTeamsCount > 0) && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCftpTeamsIds(prev => ({
                                  ...prev,
                                  [crs.id]: !prev[crs.id]
                                }))
                              }
                              className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition flex items-center space-x-1.5 whitespace-nowrap ${
                                isTeamsOpen
                                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                                  : 'bg-slate-950 border-amber-500/50 text-amber-300 hover:bg-amber-500 hover:text-slate-950'
                              }`}
                            >
                              <Users className="w-3.5 h-3.5" />
                              <span>{isTeamsOpen ? 'Ocultar equipes' : 'Ver equipes'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCftpTurmasIds(prev => ({
                                ...prev,
                                [crs.id]: !prev[crs.id]
                              }))
                            }
                            className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition flex items-center space-x-1.5 whitespace-nowrap ${
                              isTurmasOpen
                                ? 'bg-amber-500 text-slate-950 border-amber-400'
                                : 'bg-slate-950 border-amber-500/50 text-amber-300 hover:bg-amber-500 hover:text-slate-950'
                            }`}
                          >
                            <Layers className="w-3.5 h-3.5" />
                            <span>{isTurmasOpen ? 'Ocultar turmas' : 'Visualizar turmas'}</span>
                          </button>

                          {scheduleRows.length > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setAdequacaoModalState({
                                    courseId: crs.id,
                                    courseLabel: crs.module || crs.name,
                                    initialTab: 'resumo',
                                    initialResumo: crs.adequacaoResumo || null,
                                    highlightCreationBanner: false
                                  })
                                }
                                className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition flex items-center space-x-1.5 whitespace-nowrap ${
                                  crs.adequacaoResumo && !crs.adequacaoResumo.semConflitosEstande
                                    ? 'bg-red-500/15 border-red-500/50 text-red-300 hover:bg-red-500/25'
                                    : 'bg-slate-950 border-cyan-500/50 text-cyan-300 hover:bg-cyan-500 hover:text-slate-950'
                                }`}
                                title="Abrir adequação do estande de tiro, histórico e controle administrativo MEAF"
                              >
                                <Crosshair className="w-3.5 h-3.5" />
                                <span>Adequação Estande</span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCftpScheduleIds(prev => ({
                                    ...prev,
                                    [crs.id]: !prev[crs.id]
                                  }))
                                }
                                className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-xs font-semibold text-amber-300 transition flex items-center space-x-1.5 whitespace-nowrap"
                              >
                                <FileSpreadsheet className="w-3.5 h-3.5" />
                                <span>{isScheduleOpen ? 'Ocultar Horário' : 'Ver Horário'}</span>
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => handleEditCftpCourse(crs)}
                            className="p-2 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 hover:text-amber-400 transition"
                            title="Editar CFTP"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          {canDeleteCourse && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: 'course', id: crs.id, name: crs.module || crs.name })}
                              className="p-2 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 hover:text-red-400 transition"
                              title="Excluir CFTP"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isPortariaOpen && hasPortaria && (
                        <div className="bg-slate-950/90 border border-emerald-500/30 rounded-xl p-3.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                            <span className="text-xs font-bold text-emerald-300">
                              Professores da Portaria: {crs.portariaNome || 'Sem nome'} ({coursePortariaProfs.length})
                            </span>
                            <button
                              type="button"
                              onClick={() => handleEditCftpCourse(crs)}
                              className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 underline"
                            >
                              Alterar professores da portaria
                            </button>
                          </div>
                          {coursePortariaProfs.length === 0 ? (
                            <p className="text-xs text-slate-400 italic">Nenhum professor vinculado à portaria.</p>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {coursePortariaProfs
                                .slice()
                                .sort((a, b) => Number(normalizeTeacherLevel(a.teacherLevel)) - Number(normalizeTeacherLevel(b.teacherLevel)) || a.nome.localeCompare(b.nome, 'pt-BR'))
                                .map((p) => (
                                  <span
                                    key={p.userId}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200"
                                  >
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px] font-bold">
                                      {normalizeTeacherLevel(p.teacherLevel)}
                                    </span>
                                    <span className="font-semibold">{p.nome}</span>
                                    {p.teacherSubject && (
                                      <span className="text-[10px] font-mono text-slate-400">({p.teacherSubject})</span>
                                    )}
                                  </span>
                                ))}
                            </div>
                          )}
                        </div>
                      )}

                      {isTeamsOpen && renderTeamsFilteredBySubject(crs, courseTeamsList, `view-${crs.id}`, canManageFormacaoTeams)}

                      {isTurmasOpen && renderVisualizarTurmasPanel(crs, isActiveGroup || isUpcomingGroup)}

                      {isScheduleOpen && scheduleRows.length > 0 && (() => {
                        const schedFilters = cftpScheduleFiltersMap[crs.id] || { sigla: '', turma: '', sala: '' };
                        const updateSchedFilter = (field: 'sigla' | 'turma' | 'sala', value: string) => {
                          setCftpScheduleFiltersMap(prev => ({
                            ...prev,
                            [crs.id]: {
                              ...(prev[crs.id] || { sigla: '', turma: '', sala: '' }),
                              [field]: value
                            }
                          }));
                        };
                        const clearSchedFilters = () => {
                          setCftpScheduleFiltersMap(prev => ({
                            ...prev,
                            [crs.id]: { sigla: '', turma: '', sala: '' }
                          }));
                        };

                        const siglaOptions = Array.from(
                          new Set(scheduleRows.map(r => String(r.sigla || '').trim()).filter(Boolean))
                        ).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));

                        const turmaOptions = Array.from(
                          new Set(scheduleRows.map(r => String(r.turma || '').trim()).filter(Boolean))
                        ).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));

                        const salaOptions = Array.from(
                          new Set(scheduleRows.map(r => String(r.sala || '').trim()).filter(Boolean))
                        ).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));

                        const hasActiveSchedFilter = Boolean(schedFilters.sigla || schedFilters.turma || schedFilters.sala);

                        const filteredScheduleRows = scheduleRows.filter(row => {
                          if (schedFilters.sigla && String(row.sigla || '').trim().toLowerCase() !== schedFilters.sigla.toLowerCase()) {
                            return false;
                          }
                          if (schedFilters.turma && String(row.turma || '').trim().toLowerCase() !== schedFilters.turma.toLowerCase()) {
                            return false;
                          }
                          if (schedFilters.sala && String(row.sala || '').trim().toLowerCase() !== schedFilters.sala.toLowerCase()) {
                            return false;
                          }
                          return true;
                        });

                        return (
                          <div className="bg-slate-950 border border-slate-800 rounded-lg overflow-hidden" onClick={(e) => e.stopPropagation()}>
                            <div className="p-3 bg-slate-900/70 border-b border-slate-800 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1">
                                <div>
                                  <label className="block text-[10px] uppercase tracking-wider font-bold text-slate-400 mb-1">
                                    Filtrar por Sigla
                                  </label>
                                  <select
                                    value={schedFilters.sigla}
                                    onChange={(e) => updateSchedFilter('sigla', e.target.value)}
                                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                                  >
                                    <option value="">Todas as siglas ({siglaOptions.length})</option>
                                    {siglaOptions.map(opt => (
                                      <option key={opt} value={opt}>{opt}</option>
                                    ))}
                                  </select>
                                </div>

                                <div>
                                  <label className="block text-[10px] uppercase tracking-wider font-bold text-slate-400 mb-1">
                                    Filtrar por Turma
                                  </label>
                                  <select
                                    value={schedFilters.turma}
                                    onChange={(e) => updateSchedFilter('turma', e.target.value)}
                                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                                  >
                                    <option value="">Todas as turmas ({turmaOptions.length})</option>
                                    {turmaOptions.map(opt => (
                                      <option key={opt} value={opt}>{opt}</option>
                                    ))}
                                  </select>
                                </div>

                                <div>
                                  <label className="block text-[10px] uppercase tracking-wider font-bold text-slate-400 mb-1">
                                    Filtrar por Sala
                                  </label>
                                  <select
                                    value={schedFilters.sala}
                                    onChange={(e) => updateSchedFilter('sala', e.target.value)}
                                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                                  >
                                    <option value="">Todas as salas ({salaOptions.length})</option>
                                    {salaOptions.map(opt => (
                                      <option key={opt} value={opt}>{opt}</option>
                                    ))}
                                  </select>
                                </div>
                              </div>

                              <div className="flex items-center justify-between lg:justify-end gap-2 shrink-0">
                                <span className="text-[11px] font-mono tabular-nums text-slate-400 flex items-center gap-1">
                                  <Filter className="w-3.5 h-3.5 text-amber-400" />
                                  <span>
                                    <strong className="text-slate-200">{filteredScheduleRows.length}</strong> / {scheduleRows.length}
                                  </span>
                                </span>
                                {hasActiveSchedFilter && (
                                  <button
                                    type="button"
                                    onClick={clearSchedFilters}
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-[11px] font-semibold text-amber-300 flex items-center gap-1 transition whitespace-nowrap"
                                  >
                                    <X className="w-3 h-3" />
                                    <span>Limpar</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="overflow-x-auto max-h-72 overflow-y-auto">
                              <table className="w-full text-left text-xs text-slate-200">
                                <thead className="bg-slate-900 text-slate-300 uppercase text-[10px] tracking-wider border-b border-slate-800 sticky top-0">
                                  <tr>
                                    <th className="py-2 px-3">Data</th>
                                    <th className="py-2 px-3">Horário</th>
                                    <th className="py-2 px-3">Turma</th>
                                    <th className="py-2 px-3">Sigla</th>
                                    <th className="py-2 px-3">Disciplina</th>
                                    <th className="py-2 px-3">Sala</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-800/80">
                                  {filteredScheduleRows.length === 0 ? (
                                    <tr>
                                      <td colSpan={6} className="py-6 px-3 text-center text-xs text-slate-400 italic">
                                        Nenhum horário encontrado para os filtros selecionados.
                                      </td>
                                    </tr>
                                  ) : (
                                    filteredScheduleRows.map((row, rIdx) => (
                                      <tr key={rIdx} className="hover:bg-slate-900/60">
                                        <td className="py-1.5 px-3 font-mono tabular-nums whitespace-nowrap">{row.data || '—'}</td>
                                        <td className="py-1.5 px-3 font-mono tabular-nums whitespace-nowrap">{row.horario || '—'}</td>
                                        <td className="py-1.5 px-3 font-semibold whitespace-nowrap">{row.turma || '—'}</td>
                                        <td className="py-1.5 px-3 font-mono text-amber-300 whitespace-nowrap">{row.sigla || '—'}</td>
                                        <td className="py-1.5 px-3">{row.disciplina || '—'}</td>
                                        <td className="py-1.5 px-3 whitespace-nowrap">{row.sala || '—'}</td>
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
            );
          };

          if (formacaoTab === 'gerenciar-turmas' && canManageFormacaoTurmas) {
            const eligibleCourses = [...activeCourses, ...upcomingCourses];
            const selectedTurmaCourse = eligibleCourses.find(c => c.id === turmaManageCourseId) || null;
            const deduplicatedTurmas = getDeduplicatedCourseTurmas(selectedTurmaCourse);
            const effectiveSelectedTurma =
              deduplicatedTurmas.find(t => normTurmaKey(t) === normTurmaKey(turmaManageSelectedTurma)) || '';
            const courseLinkedTurmas = selectedTurmaCourse
              ? getDeduplicatedTurmaRecords(selectedTurmaCourse.id)
              : [];
            const courseAllAlunos = selectedTurmaCourse
              ? alunosTurmaCftp.filter(a => a.cursoId === selectedTurmaCourse.id)
              : [];
            const savedAlunosForView = selectedTurmaCourse
              ? (effectiveSelectedTurma
                  ? courseAllAlunos.filter(a => normTurmaKey(a.turma) === normTurmaKey(effectiveSelectedTurma))
                  : courseAllAlunos)
              : [];
            const savedTurmaRecord = selectedTurmaCourse && effectiveSelectedTurma
              ? courseLinkedTurmas.find(t => normTurmaKey(t.turma) === normTurmaKey(effectiveSelectedTurma))
              : undefined;

            const stagingTurmaCounts = Array.from(
              turmaManageStagingAlunos.reduce((acc, st) => {
                const displayT = formatTurmaDisplayLabel(st.turma || '') || 'Sem turma';
                const key = normTurmaKey(displayT) || 'SEM_TURMA';
                const existing = acc.get(key);
                if (existing) {
                  existing[1] += 1;
                } else {
                  acc.set(key, [displayT, 1]);
                }
                return acc;
              }, new Map<string, [string, number]>()).values()
            );

            return (
              <div className="space-y-5">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                    <div>
                      <h2 className="text-base font-bold text-white">Gerenciar turmas</h2>
                      <p className="text-xs text-slate-400">
                        Selecione um CFTP ativo ou próximo e importe um arquivo com várias turmas/carreiras (ou selecione uma turma do horário). Cada turma será associada ao curso de formação selecionado.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelTurmasCadastro}
                      className="px-3.5 py-2 rounded-lg border border-red-500/40 bg-slate-950 hover:bg-red-500/10 text-xs font-semibold text-red-300 hover:text-red-200 whitespace-nowrap self-start sm:self-auto"
                    >
                      Cancelar cadastro
                    </button>
                  </div>

                  {eligibleCourses.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      Nenhum curso de formação CFTP está ativo ou próximo na data atual.
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => selectedTurmaCourse && handleSaveTurmaAndAlunos(e, selectedTurmaCourse)}
                      className="space-y-5 text-xs"
                    >
                      {/* Passo 1 e Passo 2: Curso CFTP (Ativo ou Próximo) e Filtro/Turma Padrão (sem duplicação) */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-slate-200 font-semibold mb-1.5">
                            Curso de Formação CFTP (Ativos ou Próximos)
                          </label>
                          <select
                            value={selectedTurmaCourse?.id || ''}
                            onChange={(e) => handleSelectTurmaManageCourse(e.target.value)}
                            className="w-full bg-slate-950 border border-amber-500/50 rounded-lg px-3.5 py-2 text-white font-semibold focus:border-amber-400 focus:outline-none"
                          >
                            <option value="">Selecione um curso CFTP...</option>
                            {activeCourses.map(crs => (
                              <option key={crs.id} value={crs.id}>
                                {formatCftpCourseLabel(crs)} — Ativo ({formatBrDate((crs.startDate || '').slice(0, 10))} a {formatBrDate((crs.endDate || '').slice(0, 10))})
                              </option>
                            ))}
                            {upcomingCourses.map(crs => (
                              <option key={crs.id} value={crs.id}>
                                {formatCftpCourseLabel(crs)} — Próximo ({formatBrDate((crs.startDate || '').slice(0, 10))} a {formatBrDate((crs.endDate || '').slice(0, 10))})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-slate-200 font-semibold mb-1.5">
                            Turma no horário (sem duplicação / filtro ou padrão)
                          </label>
                          <select
                            value={effectiveSelectedTurma}
                            onChange={(e) => handleSelectTurmaManageTurma(e.target.value)}
                            disabled={!selectedTurmaCourse}
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3.5 py-2 text-white font-semibold focus:border-amber-500 focus:outline-none disabled:opacity-50"
                          >
                            <option value="">
                              {deduplicatedTurmas.length > 0
                                ? `Todas / Múltiplas turmas do arquivo (${courseAllAlunos.length} aluno${courseAllAlunos.length === 1 ? '' : 's'})`
                                : 'Múltiplas turmas via arquivo importado'}
                            </option>
                            {deduplicatedTurmas.map(tCode => {
                              const existingCount = selectedTurmaCourse
                                ? courseAllAlunos.filter(a => normTurmaKey(a.turma) === normTurmaKey(tCode)).length
                                : 0;
                              return (
                                <option key={tCode} value={tCode}>
                                  {tCode} ({existingCount} aluno{existingCount === 1 ? '' : 's'} cadastrado{existingCount === 1 ? '' : 's'})
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      </div>

                      {/* Seleção rápida de turmas únicas do horário/curso */}
                      {selectedTurmaCourse && deduplicatedTurmas.length > 0 && (
                        <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 space-y-2">
                          <div className="text-[11px] font-semibold text-slate-300">
                            Turmas do CFTP ({deduplicatedTurmas.length}):
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleSelectTurmaManageTurma('')}
                              className={`px-3 py-1.5 rounded-md border text-xs font-bold transition flex items-center gap-1.5 ${
                                !effectiveSelectedTurma
                                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                                  : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-amber-500/50'
                              }`}
                            >
                              <span>Todas / Múltiplas</span>
                              <span className="font-mono text-[11px] opacity-80">({courseAllAlunos.length})</span>
                            </button>
                            {deduplicatedTurmas.map(tCode => {
                              const isChosen = normTurmaKey(effectiveSelectedTurma) === normTurmaKey(tCode);
                              const existingCount = courseAllAlunos.filter(
                                a => normTurmaKey(a.turma) === normTurmaKey(tCode)
                              ).length;
                              return (
                                <button
                                  key={tCode}
                                  type="button"
                                  onClick={() => handleSelectTurmaManageTurma(tCode)}
                                  className={`px-3 py-1.5 rounded-md border text-xs font-bold transition flex items-center gap-1.5 ${
                                    isChosen
                                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                                      : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-amber-500/50'
                                  }`}
                                >
                                  <span>{tCode}</span>
                                  <span className="font-mono text-[11px] opacity-80">({existingCount})</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Passo 3: Importação de arquivo multi-turma / vírgula / individual */}
                      {selectedTurmaCourse && (
                        <div className="space-y-4 border-t border-slate-800 pt-4">
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {/* Opção 1: Upload de arquivo com múltiplas turmas/carreiras */}
                            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <h3 className="text-xs font-bold text-white">
                                    Importar arquivo de alunos (várias turmas ou turma única)
                                  </h3>
                                  <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                                    Lê as colunas <strong className="text-slate-200">Nome completo, Turma, Carreira e MASP</strong> (outras colunas são ignoradas). Converte automaticamente: <strong className="text-amber-300">Delegado de Polícia → DL</strong>, <strong className="text-amber-300">Investigador → IP</strong>, <strong className="text-amber-300">Escrivão → EP</strong>, <strong className="text-amber-300">Médico Legista → ML</strong>, <strong className="text-amber-300">Perito Criminal → PC</strong>, concatenando números, algarismos romanos ou <strong className="text-white font-mono">Única</strong> (ex.: Delegado + 1/I = <strong className="text-white font-mono">DL01</strong>; Delegado + Única = <strong className="text-white font-mono">DL Única</strong>).
                                  </p>
                                </div>
                                <label className="cursor-pointer bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-3 py-2 rounded-lg transition flex items-center space-x-1.5 whitespace-nowrap shrink-0">
                                  <Upload className="w-3.5 h-3.5" />
                                  <span>Selecionar Arquivo</span>
                                  <input
                                    type="file"
                                    accept=".xlsx,.xls,.csv,.txt"
                                    onChange={handleTurmaFileUpload}
                                    className="hidden"
                                  />
                                </label>
                              </div>

                              {turmaManageFileName && (
                                <div className="text-[11px] text-emerald-400 font-mono flex items-center justify-between bg-slate-900 px-3 py-1.5 rounded-md border border-slate-800">
                                  <span>Arquivo carregado: {turmaManageFileName}</span>
                                  <button
                                    type="button"
                                    onClick={() => setTurmaManageFileName('')}
                                    className="text-slate-400 hover:text-red-400 ml-2"
                                    title="Limpar nome do arquivo"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Opção 2: Digitar separados por vírgula */}
                            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <label className="text-xs font-bold text-white">
                                  Digitar alunos separados por vírgula
                                </label>
                                <button
                                  type="button"
                                  onClick={handleParseCommaStudents}
                                  className="px-3 py-1.5 rounded-md border border-amber-500/50 bg-slate-900 hover:bg-amber-500 hover:text-slate-950 text-amber-300 font-bold text-[11px] transition whitespace-nowrap"
                                >
                                  Carregar na Lista
                                </button>
                              </div>
                              <textarea
                                rows={3}
                                value={turmaManageCommaInput}
                                onChange={(e) => setTurmaManageCommaInput(e.target.value)}
                                placeholder={`Ex: João da Silva, Maria Oliveira, Pedro Santos\nou linha com turma/carreira: João da Silva, DELEGADO DE POLICIA, 1, 1234567`}
                                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                              />
                              <p className="text-[11px] text-slate-400">
                                Se faltar MASP ou outra informação, deixe em branco para preencher depois.
                              </p>
                            </div>
                          </div>

                          {/* Opção 3: Inclusão rápida individual */}
                          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2.5">
                            <div className="text-xs font-bold text-white">
                              Adicionar aluno individualmente
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                              <div className="md:col-span-6">
                                <label className="block text-[11px] text-slate-300 font-semibold mb-1">
                                  Nome completo
                                </label>
                                <input
                                  type="text"
                                  value={turmaManageSingleNome}
                                  onChange={(e) => setTurmaManageSingleNome(e.target.value)}
                                  placeholder="Digite o nome completo do aluno"
                                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                                />
                              </div>
                              <div className="md:col-span-2">
                                <label className="block text-[11px] text-slate-300 font-semibold mb-1">
                                  Turma / Carreira
                                </label>
                                <input
                                  type="text"
                                  value={turmaManageSingleTurma}
                                  onChange={(e) => setTurmaManageSingleTurma(e.target.value)}
                                  placeholder={effectiveSelectedTurma || 'Ex: DL01'}
                                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:border-amber-500 focus:outline-none"
                                />
                              </div>
                              <div className="md:col-span-2">
                                <label className="block text-[11px] text-slate-300 font-semibold mb-1">
                                  MASP (opcional)
                                </label>
                                <input
                                  type="text"
                                  value={turmaManageSingleMasp}
                                  onChange={(e) => setTurmaManageSingleMasp(e.target.value)}
                                  placeholder="Inserir se houver"
                                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:border-amber-500 focus:outline-none"
                                />
                              </div>
                              <div className="md:col-span-2">
                                <button
                                  type="button"
                                  onClick={handleAddSingleStagingStudent}
                                  className="w-full px-3 py-2 rounded-lg border border-amber-500/50 bg-slate-900 hover:bg-amber-500 hover:text-slate-950 text-amber-300 font-bold text-xs transition flex items-center justify-center space-x-1 whitespace-nowrap"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>Adicionar</span>
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Pré-visualização editável da lista para salvar */}
                          {turmaManageStagingAlunos.length > 0 && (
                            <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
                              <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                                <div className="space-y-0.5">
                                  <div className="text-xs font-bold text-white">
                                    Novos alunos prontos para associar ao CFTP ({turmaManageStagingAlunos.length})
                                  </div>
                                  <div className="text-[11px] text-amber-300 font-mono">
                                    Turmas a vincular: {stagingTurmaCounts.map(([t, c]) => `${t} (${c})`).join(' · ')}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setTurmaManageStagingAlunos([])}
                                  className="text-[11px] font-semibold text-red-400 hover:text-red-300"
                                >
                                  Limpar lista
                                </button>
                              </div>
                              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                                <table className="w-full text-left text-xs text-slate-200">
                                  <thead className="bg-slate-900/90 text-slate-300 uppercase text-[10px] tracking-wider border-b border-slate-800 sticky top-0">
                                    <tr>
                                      <th className="py-2 px-3">Nome completo</th>
                                      <th className="py-2 px-3">Turma</th>
                                      <th className="py-2 px-3">MASP</th>
                                      <th className="py-2 px-3 text-right">Remover</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-800/80">
                                    {turmaManageStagingAlunos.map((st, stIdx) => (
                                      <tr key={stIdx} className="hover:bg-slate-900/50">
                                        <td className="py-1.5 px-3">
                                          <input
                                            type="text"
                                            value={st.nomeCompleto}
                                            onChange={(e) =>
                                              setTurmaManageStagingAlunos(prev =>
                                                prev.map((row, idx) =>
                                                  idx === stIdx ? { ...row, nomeCompleto: e.target.value } : row
                                                )
                                              )
                                            }
                                            className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-xs text-white focus:border-amber-500 focus:outline-none"
                                          />
                                        </td>
                                        <td className="py-1.5 px-3">
                                          <input
                                            type="text"
                                            value={st.turma}
                                            placeholder="Ex: DL01"
                                            onChange={(e) =>
                                              setTurmaManageStagingAlunos(prev =>
                                                prev.map((row, idx) =>
                                                  idx === stIdx ? { ...row, turma: e.target.value } : row
                                                )
                                              )
                                            }
                                            className={`w-28 bg-slate-900 border rounded-md px-2 py-1 text-xs text-white font-mono focus:border-amber-500 focus:outline-none ${
                                              st.turma ? 'border-slate-700' : 'border-red-500'
                                            }`}
                                          />
                                        </td>
                                        <td className="py-1.5 px-3">
                                          <input
                                            type="text"
                                            value={st.masp}
                                            placeholder="Opcional (depois)"
                                            onChange={(e) =>
                                              setTurmaManageStagingAlunos(prev =>
                                                prev.map((row, idx) =>
                                                  idx === stIdx ? { ...row, masp: e.target.value } : row
                                                )
                                              )
                                            }
                                            className="w-36 bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-xs text-white font-mono placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                                          />
                                        </td>
                                        <td className="py-1.5 px-3 text-right">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setTurmaManageStagingAlunos(prev =>
                                                prev.filter((_, idx) => idx !== stIdx)
                                              )
                                            }
                                            className="p-1 text-slate-400 hover:text-red-400"
                                            title="Remover da lista"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}

                          <div className="flex flex-wrap justify-end items-center gap-2 pt-3 border-t border-slate-800">
                            <button
                              type="button"
                              onClick={handleCancelTurmasCadastro}
                              className="px-4 py-2 rounded-lg border border-red-500/40 bg-slate-950 hover:bg-red-500/10 text-red-300 hover:text-red-200 text-xs font-semibold"
                            >
                              Cancelar cadastro
                            </button>
                            <button
                              type="submit"
                              disabled={turmaManageSaving}
                              className="bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs px-5 py-2 rounded-lg transition"
                            >
                              {turmaManageSaving
                                ? 'Salvando...'
                                : turmaManageStagingAlunos.length > 0 || turmaManageCommaInput.trim() || turmaManageSingleNome.trim()
                                ? 'Salvar Turmas e Alunos'
                                : 'Vincular Turma (acrescentar alunos depois)'}
                            </button>
                          </div>
                        </div>
                      )}
                    </form>
                  )}
                </div>

                {/* Alunos e Turmas já salvos no Curso CFTP selecionado — com edição inline para preencher dados faltantes */}
                {selectedTurmaCourse && (
                  <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Users className="w-4 h-4 text-amber-400" />
                        <h3 className="text-sm font-bold text-white">
                          {effectiveSelectedTurma
                            ? `Alunos cadastrados — Turma ${effectiveSelectedTurma} (${savedAlunosForView.length})`
                            : `Alunos cadastrados no CFTP — Todas as Turmas (${savedAlunosForView.length})`}
                        </h3>
                        {courseLinkedTurmas.length > 0 && (
                          <span className="text-[11px] font-semibold text-emerald-400">
                            • {courseLinkedTurmas.length} turma(s) associada(s) ao curso
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {savedTurmaRecord && (
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                type: 'turma-cftp',
                                id: savedTurmaRecord.id,
                                name: `Turma ${savedTurmaRecord.turma} e seus alunos`
                              })
                            }
                            className="px-2.5 py-1 rounded-md border border-red-500/40 text-red-300 hover:bg-red-500/10 text-[11px] font-semibold"
                          >
                            Excluir Turma {savedTurmaRecord.turma}
                          </button>
                        )}
                      </div>
                    </div>

                    {courseLinkedTurmas.length > 0 && (
                      <div className="px-5 py-2.5 bg-slate-950/60 border-b border-slate-800 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="text-slate-400 font-semibold">Turmas associadas ao curso:</span>
                        {courseLinkedTurmas.map(tReg => {
                          const tCount = courseAllAlunos.filter(a => normTurmaKey(a.turma) === normTurmaKey(tReg.turma)).length;
                          return (
                            <span
                              key={tReg.id}
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-slate-700 bg-slate-900 text-slate-200 font-mono"
                            >
                              <strong className="text-amber-300">{tReg.turma}</strong>
                              <span className="text-slate-400">({tCount})</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    type: 'turma-cftp',
                                    id: tReg.id,
                                    name: `Turma ${tReg.turma} e todos os seus alunos`
                                  })
                                }
                                className="text-slate-400 hover:text-red-400 transition"
                                title={`Excluir turma ${tReg.turma}`}
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {savedAlunosForView.length === 0 ? (
                      <div className="px-5 py-6 text-center text-xs text-slate-400">
                        {effectiveSelectedTurma
                          ? `Nenhum aluno cadastrado para a turma ${effectiveSelectedTurma} até o momento.`
                          : 'Nenhum aluno cadastrado para este curso CFTP até o momento.'}
                      </div>
                    ) : (
                      <div className="overflow-x-auto max-h-96 overflow-y-auto">
                        <table className="w-full text-left text-xs text-slate-200">
                          <thead className="bg-slate-950 text-slate-300 uppercase text-[10px] tracking-wider border-b border-slate-800 sticky top-0">
                            <tr>
                              <th className="py-2.5 px-4">Nome completo</th>
                              <th className="py-2.5 px-4">Turma</th>
                              <th className="py-2.5 px-4">MASP</th>
                              <th className="py-2.5 px-4 text-right">Ações</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/80">
                            {savedAlunosForView.map(al => {
                              const isEditing = editingAlunoCftpId === al.id;
                              return (
                                <tr key={al.id} className="hover:bg-slate-800/30 transition">
                                  <td className="py-2.5 px-4 font-medium text-white">
                                    {isEditing ? (
                                      <input
                                        type="text"
                                        value={editingAlunoCftpForm.nomeCompleto}
                                        onChange={(e) => setEditingAlunoCftpForm(prev => ({ ...prev, nomeCompleto: e.target.value }))}
                                        className="w-full bg-slate-950 border border-amber-500/60 rounded-md px-2.5 py-1 text-xs text-white focus:outline-none"
                                      />
                                    ) : (
                                      al.nomeCompleto
                                    )}
                                  </td>
                                  <td className="py-2.5 px-4 font-mono font-bold text-amber-300 whitespace-nowrap">
                                    {isEditing ? (
                                      <input
                                        type="text"
                                        value={editingAlunoCftpForm.turma}
                                        onChange={(e) => setEditingAlunoCftpForm(prev => ({ ...prev, turma: e.target.value }))}
                                        className="w-24 bg-slate-950 border border-amber-500/60 rounded-md px-2.5 py-1 text-xs text-white font-mono focus:outline-none"
                                      />
                                    ) : (
                                      al.turma
                                    )}
                                  </td>
                                  <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                                    {isEditing ? (
                                      <input
                                        type="text"
                                        value={editingAlunoCftpForm.masp}
                                        placeholder="Informar MASP"
                                        onChange={(e) => setEditingAlunoCftpForm(prev => ({ ...prev, masp: e.target.value }))}
                                        className="w-36 bg-slate-950 border border-amber-500/60 rounded-md px-2.5 py-1 text-xs text-white font-mono focus:outline-none"
                                      />
                                    ) : al.masp ? (
                                      al.masp
                                    ) : (
                                      <span className="text-amber-400/90 text-[11px] font-sans">Não informado (inserir depois)</span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                    {isEditing ? (
                                      <div className="inline-flex items-center space-x-1.5">
                                        <button
                                          type="button"
                                          disabled={savingAlunoCftpEdit}
                                          onClick={() => handleSaveEditedAluno(al.id)}
                                          className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold"
                                        >
                                          {savingAlunoCftpEdit ? 'Salvando...' : 'Salvar'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setEditingAlunoCftpId(null)}
                                          className="px-2.5 py-1 rounded-md border border-slate-700 text-slate-300 hover:text-white text-[11px] font-semibold"
                                        >
                                          Cancelar
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="inline-flex items-center space-x-1.5">
                                        <button
                                          type="button"
                                          onClick={() => handleStartEditSavedAluno(al)}
                                          className="p-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 hover:text-amber-400 transition"
                                          title="Editar / inserir dados faltantes"
                                        >
                                          <Edit2 className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setDeleteTarget({
                                              type: 'aluno-cftp',
                                              id: al.id,
                                              name: `${al.nomeCompleto} (${al.turma})`
                                            })
                                          }
                                          className="p-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 hover:text-red-400 transition"
                                          title="Excluir aluno"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          }

          if (formacaoTab === 'designar-equipe' && (canManageFormacaoTeams || canManageFormacaoTurmas)) {
            const selectableCourses = [...activeCourses, ...upcomingCourses, ...pastCourses];
            const selectedDesignarCourse = selectableCourses.find(c => c.id === designarCourseId) || null;
            const courseDedupTurmas = getDeduplicatedCourseTurmas(selectedDesignarCourse);
            const effectiveTurma =
              courseDedupTurmas.find(t => normTurmaKey(t) === normTurmaKey(designarTurma)) || designarTurma || '';

            const availableCourseTeams = selectedDesignarCourse
              ? equipesProfessoresCftp.filter(
                  eq =>
                    eq.cursoId === selectedDesignarCourse.id &&
                    String(eq.materia || '').toUpperCase().trim() === designarMateria
                )
              : [];

            const coverage =
              selectedDesignarCourse && effectiveTurma
                ? getTurmaAssignmentCoverage(
                    selectedDesignarCourse.id,
                    effectiveTurma,
                    designarMateria,
                    selectedDesignarCourse,
                    designarEditingId
                  )
                : null;

            const allTurmaDesignacoes =
              selectedDesignarCourse && effectiveTurma
                ? designacoesEquipeCftp
                    .filter(
                      d =>
                        d.cursoId === selectedDesignarCourse.id &&
                        normTurmaKey(d.turma) === normTurmaKey(effectiveTurma)
                    )
                    .sort(
                      (a, b) =>
                        String(a.materia).localeCompare(String(b.materia)) ||
                        a.primeiraAula.localeCompare(b.primeiraAula)
                    )
                : [];

            const courseAllDesignacoes = selectedDesignarCourse
              ? designacoesEquipeCftp
                  .filter(d => d.cursoId === selectedDesignarCourse.id)
                  .sort(
                    (a, b) =>
                      a.turma.localeCompare(b.turma, 'pt-BR', { numeric: true, sensitivity: 'base' }) ||
                      String(a.materia).localeCompare(String(b.materia)) ||
                      a.primeiraAula.localeCompare(b.primeiraAula)
                  )
              : [];

            const localToday = getLocalTodayIso();
            const isPeriodCompleteForNew = Boolean(!designarEditingId && coverage?.isComplete);

            const formatTeamProfessors = (desig: DesignacaoEquipeTurmaCftp): string[] => {
              const eq = equipesProfessoresCftp.find(e => e.id === desig.equipeId);
              const list = [
                desig.equipe01 || eq?.equipe01,
                desig.equipe02 || eq?.equipe02,
                desig.equipe03 || eq?.equipe03,
                desig.equipe04 || eq?.equipe04,
                desig.equipe05 || eq?.equipe05,
                desig.equipe06 || eq?.equipe06
              ].filter((n): n is string => Boolean(n && n.trim()));
              return list;
            };

            return (
              <div className="space-y-5">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                    <div>
                      <h2 className="text-base font-bold text-white">Designar equipe</h2>
                      <p className="text-xs text-slate-400">
                        Vincule uma equipe de professores às turmas do CFTP. Uma mesma equipe pode atender várias turmas, e uma turma pode ter mais de uma equipe até completar todo o período de aulas.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelDesignarCadastro}
                      className="px-3.5 py-2 rounded-lg border border-red-500/40 bg-slate-950 hover:bg-red-500/10 text-xs font-semibold text-red-300 hover:text-red-200 whitespace-nowrap self-start sm:self-auto"
                    >
                      Cancelar cadastro
                    </button>
                  </div>

                  {selectableCourses.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      Nenhum curso de formação CFTP cadastrado.
                    </div>
                  ) : (
                    <form onSubmit={handleSaveDesignacaoEquipe} className="space-y-5 text-xs">
                      {/* Passo 1: Curso de Formação CFTP + Matéria */}
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                        <div className="md:col-span-8">
                          <label className="block text-slate-200 font-semibold mb-1.5">
                            Curso de Formação CFTP
                          </label>
                          <select
                            value={designarCourseId}
                            onChange={(e) => handleSelectDesignarCourse(e.target.value)}
                            disabled={Boolean(designarEditingId)}
                            className="w-full bg-slate-950 border border-amber-500/50 rounded-lg px-3.5 py-2 text-white font-semibold focus:border-amber-400 focus:outline-none disabled:opacity-60"
                          >
                            <option value="">Selecione o curso de formação CFTP...</option>
                            {activeCourses.map(crs => (
                              <option key={crs.id} value={crs.id}>
                                {formatCftpCourseLabel(crs)} — Em andamento ({formatBrDate((crs.startDate || '').slice(0, 10))} a {formatBrDate((crs.endDate || '').slice(0, 10))})
                              </option>
                            ))}
                            {upcomingCourses.map(crs => (
                              <option key={crs.id} value={crs.id}>
                                {formatCftpCourseLabel(crs)} — Próximo ({formatBrDate((crs.startDate || '').slice(0, 10))} a {formatBrDate((crs.endDate || '').slice(0, 10))})
                              </option>
                            ))}
                            {pastCourses.map(crs => (
                              <option key={crs.id} value={crs.id}>
                                {formatCftpCourseLabel(crs)} — Encerrado ({formatBrDate((crs.startDate || '').slice(0, 10))} a {formatBrDate((crs.endDate || '').slice(0, 10))})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="md:col-span-4">
                          <label className="block text-slate-200 font-semibold mb-1.5">
                            Matéria (padrão: {getLoggedUserDefaultSubject()})
                          </label>
                          <select
                            value={designarMateria}
                            onChange={(e) => handleSelectDesignarMateria(e.target.value as 'MEAF' | 'TAP' | 'DP')}
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3.5 py-2 text-white font-semibold focus:border-amber-500 focus:outline-none"
                          >
                            <option value="MEAF">MEAF</option>
                            <option value="TAP">TAP</option>
                            <option value="DP">DP</option>
                          </select>
                        </div>
                      </div>

                      {/* Informações resgatadas do curso selecionado */}
                      {selectedDesignarCourse && (
                        <div className="bg-slate-950 border border-slate-800 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span className="text-xs font-bold text-white">
                                {selectedDesignarCourse.module || selectedDesignarCourse.name}
                              </span>
                              <span className="text-xs font-mono text-amber-400">
                                {selectedDesignarCourse.code}
                              </span>
                              <span className="text-xs font-mono text-slate-300 tabular-nums">
                                {formatBrDate((selectedDesignarCourse.startDate || '').slice(0, 10))} a {formatBrDate((selectedDesignarCourse.endDate || '').slice(0, 10))}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400">
                              <span className="font-semibold text-slate-300">Carreiras: </span>
                              {Array.isArray(selectedDesignarCourse.careers) && selectedDesignarCourse.careers.length > 0
                                ? selectedDesignarCourse.careers.join(', ')
                                : (selectedDesignarCourse.career || 'Não informada')}
                            </div>
                          </div>
                          <div className="text-[11px] text-slate-300 font-mono tabular-nums">
                            Turmas disponíveis: <strong className="text-amber-300">{courseDedupTurmas.length}</strong> · Equipes ({designarMateria}): <strong className="text-emerald-300">{availableCourseTeams.length}</strong>
                          </div>
                        </div>
                      )}

                      {/* Passo 2: Selecionar Turma + Botão Consultar equipe */}
                      {selectedDesignarCourse && (
                        <div className="space-y-4">
                          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                            <div className="md:col-span-8">
                              <label className="block text-slate-200 font-semibold mb-1.5">
                                Turma do Curso de Formação
                              </label>
                              <select
                                value={effectiveTurma}
                                onChange={(e) => handleSelectDesignarTurma(e.target.value)}
                                disabled={Boolean(designarEditingId)}
                                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3.5 py-2 text-white font-semibold focus:border-amber-500 focus:outline-none disabled:opacity-60"
                              >
                                <option value="">Selecione a turma...</option>
                                {courseDedupTurmas.map(tCode => {
                                  const tCov = getTurmaAssignmentCoverage(
                                    selectedDesignarCourse.id,
                                    tCode,
                                    designarMateria,
                                    selectedDesignarCourse,
                                    null
                                  );
                                  const statusLabel = tCov.isComplete
                                    ? 'Equipe completa'
                                    : tCov.assignments.length > 0
                                      ? `Parcial (até ${formatBrDate(tCov.maxEnd)})`
                                      : 'Sem equipe';
                                  return (
                                    <option key={tCode} value={tCode}>
                                      {tCode} — {statusLabel}
                                    </option>
                                  );
                                })}
                              </select>
                            </div>

                            <div className="md:col-span-4 flex items-center gap-2">
                              <button
                                type="button"
                                disabled={!effectiveTurma}
                                onClick={() => setDesignarConsultOpen(prev => !prev)}
                                className={`w-full px-3.5 py-2 rounded-lg border text-xs font-bold transition flex items-center justify-center space-x-2 disabled:opacity-40 disabled:cursor-not-allowed ${
                                  designarConsultOpen
                                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                                    : 'bg-slate-950 border-amber-500/50 text-amber-300 hover:bg-amber-500 hover:text-slate-950'
                                }`}
                              >
                                <Search className="w-3.5 h-3.5" />
                                <span>
                                  {designarConsultOpen
                                    ? `Ocultar equipe (${allTurmaDesignacoes.length})`
                                    : `Consultar equipe${effectiveTurma ? ` (${allTurmaDesignacoes.length})` : ''}`}
                                </span>
                              </button>
                            </div>
                          </div>

                          {/* Painel Consultar equipe da turma selecionada */}
                          {designarConsultOpen && effectiveTurma && (
                            <div className="bg-slate-950 border border-amber-500/40 rounded-xl p-4 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                                <div>
                                  <h3 className="text-xs font-bold text-amber-300">
                                    Equipes designadas para a turma {effectiveTurma}
                                  </h3>
                                  <p className="text-[11px] text-slate-400">
                                    A edição permanece liberada enquanto a data atual ({formatBrDate(localToday)}) for inferior à última aula da equipe.
                                  </p>
                                </div>
                                {coverage && (
                                  <span
                                    className={`px-2.5 py-1 rounded-md border text-[11px] font-bold ${
                                      coverage.isComplete
                                        ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                                        : coverage.assignments.length > 0
                                          ? 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                                          : 'bg-slate-900 border-slate-700 text-slate-400'
                                    }`}
                                  >
                                    {designarMateria}:{' '}
                                    {coverage.isComplete
                                      ? 'Equipe completa'
                                      : coverage.assignments.length > 0
                                        ? `Período parcial (até ${formatBrDate(coverage.maxEnd)})`
                                        : 'Nenhuma equipe designada'}
                                  </span>
                                )}
                              </div>

                              {allTurmaDesignacoes.length === 0 ? (
                                <div className="py-4 text-center text-xs text-slate-400">
                                  Nenhuma equipe designada para a turma <strong className="text-white">{effectiveTurma}</strong> até o momento.
                                </div>
                              ) : (
                                <div className="space-y-2.5">
                                  {allTurmaDesignacoes.map(d => {
                                    const matKey = (String(d.materia || 'MEAF').toUpperCase().trim() as 'MEAF' | 'TAP' | 'DP');
                                    const matCov = getTurmaAssignmentCoverage(
                                      selectedDesignarCourse.id,
                                      effectiveTurma,
                                      matKey,
                                      selectedDesignarCourse,
                                      null
                                    );
                                    const profs = formatTeamProfessors(d);
                                    const canEditRow = Boolean(d.ultimaAula && localToday < d.ultimaAula.slice(0, 10));
                                    return (
                                      <div
                                        key={d.id}
                                        className="bg-slate-900 border border-slate-800 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                      >
                                        <div className="space-y-1 min-w-0">
                                          <div className="flex flex-wrap items-center gap-2">
                                            <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 font-mono font-bold text-[11px]">
                                              {d.materia}
                                            </span>
                                            <span className="font-bold text-white text-xs">
                                              Equipe {d.apelidoEquipe}
                                            </span>
                                            <span className="text-[11px] font-mono text-slate-300 tabular-nums">
                                              {formatBrDate(d.primeiraAula)} a {formatBrDate(d.ultimaAula)}
                                            </span>
                                            <span
                                              className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                                                matCov.isComplete
                                                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                                  : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                                              }`}
                                            >
                                              {matCov.isComplete ? 'Equipe completa' : 'Complementar'}
                                            </span>
                                          </div>
                                          <div className="text-[11px] text-slate-400">
                                            <span className="text-slate-300 font-semibold">Professores: </span>
                                            {profs.length > 0 ? profs.join(', ') : 'Professores vinculados à equipe'}
                                          </div>
                                        </div>

                                        <div className="flex items-center gap-2 shrink-0">
                                          {canEditRow ? (
                                            <button
                                              type="button"
                                              onClick={() => handleStartEditDesignacao(d)}
                                              className="px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-200 hover:text-amber-300 text-[11px] font-semibold flex items-center space-x-1 transition"
                                              title="Editar equipe designada"
                                            >
                                              <Edit2 className="w-3 h-3" />
                                              <span>Editar</span>
                                            </button>
                                          ) : (
                                            <span
                                              className="px-2.5 py-1.5 rounded-lg border border-slate-800 bg-slate-950 text-slate-500 text-[11px] font-semibold flex items-center space-x-1"
                                              title="Edição bloqueada: data atual igual ou superior à última aula da equipe"
                                            >
                                              <Lock className="w-3 h-3" />
                                              <span>Edição encerrada</span>
                                            </span>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setDeleteTarget({
                                                type: 'designacao-equipe-cftp',
                                                id: d.id,
                                                name: `Equipe ${d.apelidoEquipe} (${d.materia}) - Turma ${d.turma}`
                                              })
                                            }
                                            className="p-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 hover:text-red-400 transition"
                                            title="Excluir designação"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Passo 3: Status de cobertura, Primeira aula, Última aula e Seleção da Equipe */}
                          {effectiveTurma && coverage && (
                            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-4">
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                                <div className="text-xs text-slate-300">
                                  Turma <strong className="text-white font-mono">{effectiveTurma}</strong> · Matéria{' '}
                                  <strong className="text-amber-300 font-mono">{designarMateria}</strong>
                                  {coverage.summary.primeiraAulaTurma && coverage.summary.ultimaAulaTurma && (
                                    <span className="ml-2 text-[11px] text-slate-400 font-mono tabular-nums">
                                      (Período no horário: {formatBrDate(coverage.summary.primeiraAulaTurma)} a {formatBrDate(coverage.summary.ultimaAulaTurma)}
                                      {coverage.summary.totalAulas > 0 ? ` · ${coverage.summary.totalAulas} aula(s)` : ''})
                                    </span>
                                  )}
                                </div>
                                <div>
                                  {coverage.isComplete && !designarEditingId ? (
                                    <span className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>Turma com equipe completa</span>
                                    </span>
                                  ) : coverage.existingForCalc.length > 0 && !designarEditingId ? (
                                    <span className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-bold">
                                      <Calendar className="w-3.5 h-3.5" />
                                      <span>
                                        Próxima etapa: iniciando após {formatBrDate(coverage.maxEnd)}
                                      </span>
                                    </span>
                                  ) : designarEditingId ? (
                                    <span className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-bold">
                                      <Edit2 className="w-3.5 h-3.5" />
                                      <span>Editando designação</span>
                                    </span>
                                  ) : null}
                                </div>
                              </div>

                              {isPeriodCompleteForNew ? (
                                <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-lg p-3.5 text-xs text-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                  <span>
                                    A turma <strong className="text-white">{effectiveTurma}</strong> já possui equipe completa cobrindo todo o período de aulas da matéria <strong className="text-emerald-300">{designarMateria}</strong>. Use <strong className="text-white">Consultar equipe</strong> para visualizar ou editar uma designação em aberto.
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setDesignarConsultOpen(true)}
                                    className="px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-slate-950 hover:bg-emerald-500/20 text-emerald-300 font-bold text-xs whitespace-nowrap"
                                  >
                                    Ver equipe da turma
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                                    <div className="md:col-span-3">
                                      <label className="block text-slate-200 font-semibold mb-1.5">
                                        Primeira aula
                                      </label>
                                      <input
                                        type="date"
                                        value={designarPrimeiraAula}
                                        onChange={(e) => setDesignarPrimeiraAula(e.target.value)}
                                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:border-amber-500 focus:outline-none"
                                      />
                                    </div>

                                    <div className="md:col-span-3">
                                      <label className="block text-slate-200 font-semibold mb-1.5">
                                        Última aula
                                      </label>
                                      <input
                                        type="date"
                                        value={designarUltimaAula}
                                        onChange={(e) => setDesignarUltimaAula(e.target.value)}
                                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:border-amber-500 focus:outline-none"
                                      />
                                    </div>

                                    <div className="md:col-span-6">
                                      <label className="block text-slate-200 font-semibold mb-1.5">
                                        Equipe ({designarMateria})
                                      </label>
                                      {availableCourseTeams.length === 0 ? (
                                        <div className="bg-slate-900 border border-amber-500/30 rounded-lg px-3 py-2 text-[11px] text-amber-300 flex items-center justify-between gap-2">
                                          <span>Nenhuma equipe cadastrada para {designarMateria} neste CFTP.</span>
                                          {canManageFormacaoTeams && (
                                            <button
                                              type="button"
                                              onClick={() => handleSelectActiveCourseForTeams(selectedDesignarCourse)}
                                              className="underline font-bold text-amber-200 hover:text-white whitespace-nowrap"
                                            >
                                              Cadastrar equipe
                                            </button>
                                          )}
                                        </div>
                                      ) : (
                                        <select
                                          value={designarEquipeId}
                                          onChange={(e) => setDesignarEquipeId(e.target.value)}
                                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white font-semibold focus:border-amber-500 focus:outline-none"
                                        >
                                          <option value="">Selecione uma equipe...</option>
                                          {availableCourseTeams.map(eq => {
                                            const profs = [eq.equipe01, eq.equipe02, eq.equipe03, eq.equipe04, eq.equipe05, eq.equipe06].filter(Boolean);
                                            const assignedCount = designacoesEquipeCftp.filter(d => d.equipeId === eq.id).length;
                                            return (
                                              <option key={eq.id} value={eq.id}>
                                                Equipe {eq.apelidoEquipe} ({profs.length} prof. — {profs.slice(0, 2).join(', ')}{profs.length > 2 ? '...' : ''})
                                                {assignedCount > 0 ? ` [${assignedCount} turma(s)]` : ''}
                                              </option>
                                            );
                                          })}
                                        </select>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                                    <p className="text-[11px] text-slate-400">
                                      Se a equipe atuar somente até uma data anterior a {formatBrDate(coverage.summary.ultimaAulaTurma || designarUltimaAula)}, você poderá designar outra equipe para completar o período restante.
                                    </p>
                                    <div className="flex items-center gap-2 ml-auto">
                                      {designarEditingId && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setDesignarEditingId(null);
                                            setDesignarEquipeId('');
                                            applyDesignarSuggestedDates(selectedDesignarCourse, effectiveTurma, designarMateria);
                                          }}
                                          className="px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-200"
                                        >
                                          Cancelar edição
                                        </button>
                                      )}
                                      <button
                                        type="submit"
                                        disabled={designarSaving || availableCourseTeams.length === 0}
                                        className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition flex items-center space-x-1.5 disabled:opacity-50"
                                      >
                                        <UserCheck className="w-3.5 h-3.5" />
                                        <span>
                                          {designarSaving
                                            ? 'Salvando...'
                                            : designarEditingId
                                              ? 'Atualizar Equipe da Turma'
                                              : 'Designar Equipe'}
                                        </span>
                                      </button>
                                    </div>
                                  </div>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </form>
                  )}
                </div>

                {/* Lista consolidada das equipes designadas no CFTP selecionado */}
                {selectedDesignarCourse && (
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                      <div>
                        <h3 className="text-sm font-bold text-white">
                          Equipes Designadas — {formatCftpCourseLabel(selectedDesignarCourse)}
                        </h3>
                        <p className="text-xs text-slate-400">
                          Acompanhe o status de cobertura de cada turma e edite designações enquanto a data atual for inferior à última aula da equipe.
                        </p>
                      </div>
                      <span className="text-xs font-mono text-amber-300 tabular-nums">
                        {courseAllDesignacoes.length} designação(ões)
                      </span>
                    </div>

                    {courseAllDesignacoes.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-400">
                        Nenhuma equipe foi designada às turmas deste CFTP ainda.
                      </div>
                    ) : (
                      <div className="overflow-x-auto border border-slate-800 rounded-lg">
                        <table className="w-full text-left text-xs text-slate-200">
                          <thead className="bg-slate-950 text-slate-300 uppercase text-[10px] tracking-wider border-b border-slate-800">
                            <tr>
                              <th className="py-2.5 px-3">Turma</th>
                              <th className="py-2.5 px-3">Matéria</th>
                              <th className="py-2.5 px-3">Equipe</th>
                              <th className="py-2.5 px-3">Professores</th>
                              <th className="py-2.5 px-3">Primeira aula</th>
                              <th className="py-2.5 px-3">Última aula</th>
                              <th className="py-2.5 px-3">Cobertura</th>
                              <th className="py-2.5 px-3 text-right">Ações</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/80">
                            {courseAllDesignacoes.map(d => {
                              const matKey = String(d.materia || 'MEAF').toUpperCase().trim() as 'MEAF' | 'TAP' | 'DP';
                              const rowCov = getTurmaAssignmentCoverage(
                                selectedDesignarCourse.id,
                                d.turma,
                                matKey,
                                selectedDesignarCourse,
                                null
                              );
                              const profs = formatTeamProfessors(d);
                              const canEditRow = Boolean(d.ultimaAula && localToday < d.ultimaAula.slice(0, 10));

                              return (
                                <tr key={d.id} className="hover:bg-slate-800/30">
                                  <td className="py-2 px-3 font-bold text-white whitespace-nowrap">{d.turma}</td>
                                  <td className="py-2 px-3 font-mono text-amber-300 whitespace-nowrap">{d.materia}</td>
                                  <td className="py-2 px-3 font-semibold text-white whitespace-nowrap">
                                    Equipe {d.apelidoEquipe}
                                  </td>
                                  <td className="py-2 px-3 text-slate-300 max-w-xs truncate" title={profs.join(', ')}>
                                    {profs.length > 0 ? profs.join(', ') : '—'}
                                  </td>
                                  <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                                    {formatBrDate(d.primeiraAula)}
                                  </td>
                                  <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                                    {formatBrDate(d.ultimaAula)}
                                  </td>
                                  <td className="py-2 px-3 whitespace-nowrap">
                                    <span
                                      className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                                        rowCov.isComplete
                                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                          : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                                      }`}
                                    >
                                      {rowCov.isComplete ? 'Equipe completa' : 'Parcial'}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center space-x-1.5">
                                      {canEditRow ? (
                                        <button
                                          type="button"
                                          onClick={() => handleStartEditDesignacao(d)}
                                          className="p-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 hover:text-amber-400 transition"
                                          title="Editar equipe designada"
                                        >
                                          <Edit2 className="w-3.5 h-3.5" />
                                        </button>
                                      ) : (
                                        <span
                                          className="p-1.5 rounded-lg border border-slate-800 bg-slate-950 text-slate-500 inline-flex items-center"
                                          title="Edição bloqueada: data atual igual ou superior à última aula da equipe"
                                        >
                                          <Lock className="w-3.5 h-3.5" />
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setDeleteTarget({
                                            type: 'designacao-equipe-cftp',
                                            id: d.id,
                                            name: `Equipe ${d.apelidoEquipe} (${d.materia}) - Turma ${d.turma}`
                                          })
                                        }
                                        className="p-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 hover:text-red-400 transition"
                                        title="Excluir designação"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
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
                )}
              </div>
            );
          }

          if (formacaoTab === 'gerenciar-equipes' && canManageFormacaoTeams) {
            if (!selectedActiveTeamCourse) {
              return (
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <div>
                      <h2 className="text-base font-bold text-white">Gerenciar Equipes</h2>
                      <p className="text-xs text-slate-400">
                        Selecione um curso de formação CFTP em andamento para criar e gerenciar equipes de professores.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelTeamCadastro}
                      className="px-3.5 py-2 rounded-lg border border-red-500/40 bg-slate-950 hover:bg-red-500/10 text-xs font-semibold text-red-300 hover:text-red-200 whitespace-nowrap"
                    >
                      Cancelar cadastro
                    </button>
                  </div>

                  {activeCourses.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      Nenhum curso de formação CFTP está ativo na data atual.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-slate-300">Cursos de Formação CFTP em andamento:</p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {activeCourses.map(crs => (
                          <button
                            key={crs.id}
                            type="button"
                            onClick={() => handleSelectActiveCourseForTeams(crs)}
                            className="text-left p-4 rounded-lg border border-slate-800 bg-slate-950 hover:border-amber-500/60 transition flex items-center justify-between"
                          >
                            <div className="space-y-1">
                              <div className="text-sm font-bold text-white">{formatCftpCourseLabel(crs)}</div>
                              <div className="text-xs text-slate-400 font-mono tabular-nums">
                                {formatBrDate((crs.startDate || '').slice(0, 10))} a {formatBrDate((crs.endDate || '').slice(0, 10))}
                              </div>
                            </div>
                            <Users className="w-4 h-4 text-amber-400 shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            }

            const normalizeText = (s: string) =>
              String(s || '')
                .toLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .trim();

            const allFormacaoUnits = storage.getAllUnits().length > 0 ? storage.getAllUnits() : units;
            const allFormacaoDepts = storage.getAllDepartments().length > 0 ? storage.getAllDepartments() : departments;
            const formacaoTeachersPool = (() => {
              const map = new Map<string, User>();
              users.filter(u => Boolean(u.isTeacher)).forEach(u => map.set(u.id, u));
              storage.getProfessorUsersUnscoped().forEach(u => map.set(u.id, u));
              return Array.from(map.values());
            })();

            const eligibleTeachers = formacaoTeachersPool
              .filter((u) => {
                if (!u.isTeacher) return false;
                if (!isProfessorEffectivelyActiveForSubject(u, teamMateria, 'cftp')) return false;
                const subjs = getUserTeacherSubjects(u);
                return subjs.includes(teamMateria as any) || (u.teacherSubject || '').toUpperCase().trim() === teamMateria;
              })
              .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

            const courseTeams = equipesProfessoresCftp.filter(eq => eq.cursoId === selectedActiveTeamCourse.id);
            const usedTeamNamesForSubject = new Set(
              courseTeams
                .filter(
                  eq =>
                    eq.id !== teamEditingId &&
                    (eq.materia || '').toUpperCase().trim() === teamMateria
                )
                .map(eq => (eq.apelidoEquipe || '').trim().toLowerCase())
            );
            const cftpDisplayValue = formatCftpCourseLabel(selectedActiveTeamCourse);

            return (
              <div className="space-y-5">
                {/* Cabeçalho do curso selecionado */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-amber-400 uppercase tracking-wider">
                      Curso de Formação em Andamento Selecionado
                    </div>
                    <h2 className="text-base font-bold text-white">
                      {cftpDisplayValue}
                    </h2>
                    <div className="text-xs text-slate-300 font-mono tabular-nums">
                      Período do CFTP: {formatBrDate((selectedActiveTeamCourse.startDate || '').slice(0, 10))} a {formatBrDate((selectedActiveTeamCourse.endDate || '').slice(0, 10))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {activeCourses.length > 1 && (
                      <select
                        value={selectedActiveTeamCourse.id}
                        onChange={(e) => {
                          const found = activeCourses.find(c => c.id === e.target.value);
                          if (found) handleSelectActiveCourseForTeams(found);
                        }}
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white font-semibold focus:border-amber-500 focus:outline-none"
                      >
                        {activeCourses.map(c => (
                          <option key={c.id} value={c.id}>
                            {formatCftpCourseLabel(c)}
                          </option>
                        ))}
                      </select>
                    )}

                    <button
                      type="button"
                      onClick={handleCancelTeamCadastro}
                      className="px-3.5 py-2 rounded-lg border border-red-500/40 bg-slate-950 hover:bg-red-500/10 text-xs font-semibold text-red-300 hover:text-red-200 whitespace-nowrap"
                    >
                      Cancelar cadastro
                    </button>
                  </div>
                </div>

                {/* Formulário de Criação / Edição de Equipe */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div>
                      <h3 className="text-sm font-bold text-white">
                        {teamEditingId ? 'Editar Equipe de Professores do Curso de Formação' : 'Nova Equipe de Professores do Curso de Formação'}
                      </h3>
                      <p className="text-xs text-slate-400">
                        Vincule professores habilitados (de qualquer unidade) com a mesma matéria selecionada para a equipe.
                      </p>
                    </div>
                    {teamEditingId && (
                      <button
                        type="button"
                        onClick={() => resetTeamFormForCourse(selectedActiveTeamCourse)}
                        className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white whitespace-nowrap"
                      >
                        Cancelar Edição
                      </button>
                    )}
                  </div>

                  <form onSubmit={(e) => handleSaveTeam(e, selectedActiveTeamCourse)} className="space-y-5 text-xs">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-4">
                        <label className="block text-slate-200 font-semibold mb-1.5">
                          CFTP
                        </label>
                        <input
                          type="text"
                          value={cftpDisplayValue}
                          readOnly
                          className="w-full bg-slate-950/70 border border-slate-800 rounded-lg px-3.5 py-2 text-amber-300 font-bold cursor-not-allowed"
                        />
                      </div>

                      <div className="lg:col-span-2">
                        <label className="block text-slate-200 font-semibold mb-1.5">
                          Matéria
                        </label>
                        <select
                          value={teamMateria}
                          onChange={(e) => handleTeamMateriaChange(e.target.value as 'MEAF' | 'TAP' | 'DP')}
                          className="w-full bg-slate-950 border border-amber-500/50 rounded-lg px-3.5 py-2 text-white font-bold focus:border-amber-400 focus:outline-none"
                          required
                        >
                          <option value="MEAF">MEAF</option>
                          <option value="TAP">TAP</option>
                          <option value="DP">DP</option>
                        </select>
                      </div>

                      <div className="lg:col-span-2">
                        <label className="block text-slate-200 font-semibold mb-1.5">
                          Equipe
                        </label>
                        <select
                          value={teamApelido}
                          onChange={(e) => setTeamApelido(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3.5 py-2 text-white font-semibold focus:border-amber-500 focus:outline-none"
                          required
                        >
                          {CFTP_TEAM_NAMES.map(name => {
                            const isUsed = usedTeamNamesForSubject.has(name.toLowerCase());
                            return (
                              <option key={name} value={name} disabled={isUsed}>
                                {isUsed ? `${name} (Já cadastrada)` : name}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-2 lg:col-span-4">
                        <div>
                          <label className="block text-slate-200 font-semibold mb-1.5">
                            Início da equipe
                          </label>
                          <input
                            type="date"
                            value={teamData1}
                            onChange={(e) => setTeamData1(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono tabular-nums focus:border-amber-500 focus:outline-none"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-slate-200 font-semibold mb-1.5">
                            Fim da equipe
                          </label>
                          <input
                            type="date"
                            value={teamData2}
                            min={teamData1 || undefined}
                            onChange={(e) => setTeamData2(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono tabular-nums focus:border-amber-500 focus:outline-none"
                            required
                          />
                        </div>
                      </div>
                    </div>

                    {/* Professores da equipe (1 a 6 professores) */}
                    <div className="space-y-3 border-t border-slate-800 pt-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-bold text-white">
                            Professores da Equipe
                          </span>
                          <p className="text-[11px] text-slate-400">
                            Selecione os professores entre os nomes dos docentes do <strong className="text-amber-300">{teamMateria}</strong>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={handleEquipeRandomica}
                            className="px-3.5 py-2 rounded-lg border border-cyan-500/50 bg-slate-950 hover:bg-cyan-500 hover:text-slate-950 text-cyan-300 font-bold text-xs transition flex items-center space-x-1.5 whitespace-nowrap"
                            title="Sugerir automaticamente professores para 02 e 03 priorizando restrições e evitando restrições de preferências"
                          >
                            <Shuffle className="w-3.5 h-3.5" />
                            <span>Equipe Randômica</span>
                          </button>
                          {teamSlots.length < 6 && (
                            <button
                              type="button"
                              onClick={handleAddTeamSlot}
                              className="px-3.5 py-2 rounded-lg border border-amber-500/50 bg-slate-950 hover:bg-amber-500 hover:text-slate-950 text-amber-300 font-bold text-xs transition flex items-center space-x-1.5 whitespace-nowrap"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Adicionar Professor</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {teamSlots.map((slot, idx) => {
                          const slotNumber = String(idx + 1).padStart(2, '0');
                          const requiredPostLevel = (idx < 4 ? slotNumber : '04') as TeacherLevel;
                          const otherSelectedIds = teamSlots
                            .filter((_, i) => i !== idx)
                            .map(s => s.userId)
                            .filter(Boolean);

                          const queryNorm = normalizeText(slot.searchText);
                          const filteredTeachers = eligibleTeachers
                            .filter(u => {
                              if (otherSelectedIds.includes(u.id)) return false;
                              if (!queryNorm) return true;
                              const uUnit = allFormacaoUnits.find(un => un.id === u.unitId);
                              const uDept = allFormacaoDepts.find(dp => dp.id === (u.departmentId || uUnit?.departmentId));
                              const tLevel = normalizeTeacherLevel(u.teacherLevel);
                              return normalizeText(u.name).includes(queryNorm) ||
                                normalizeText(u.professorSigla || '').includes(queryNorm) ||
                                normalizeText(u.masp || '').includes(queryNorm) ||
                                tLevel.includes(queryNorm) ||
                                normalizeText(uUnit?.name || '').includes(queryNorm) ||
                                normalizeText(uDept?.name || '').includes(queryNorm);
                            })
                            .sort((a, b) => {
                              const aCompat = canTeacherLevelAssumePost(a.teacherLevel, requiredPostLevel) ? 0 : 1;
                              const bCompat = canTeacherLevelAssumePost(b.teacherLevel, requiredPostLevel) ? 0 : 1;
                              if (aCompat !== bCompat) return aCompat - bCompat;
                              const lvlCmp = Number(normalizeTeacherLevel(a.teacherLevel)) - Number(normalizeTeacherLevel(b.teacherLevel));
                              if (lvlCmp !== 0) return lvlCmp;
                              return a.name.localeCompare(b.name, 'pt-BR');
                            });

                          const isDropdownOpen = openTeacherDropdownIdx === idx;
                          const selectedTeacherObj = slot.userId
                            ? formacaoTeachersPool.find(us => us.id === slot.userId)
                            : undefined;
                          const selectedTeacherLevel = selectedTeacherObj
                            ? normalizeTeacherLevel(selectedTeacherObj.teacherLevel)
                            : null;
                          const selectedTeacherMatchesPost = selectedTeacherLevel
                            ? canTeacherLevelAssumePost(selectedTeacherLevel, requiredPostLevel)
                            : true;
                          const selectedTeacherUnitObj = selectedTeacherObj
                            ? allFormacaoUnits.find(un => un.id === selectedTeacherObj.unitId)
                            : undefined;
                          const selectedTeacherDeptObj = selectedTeacherObj
                            ? allFormacaoDepts.find(dp => dp.id === (selectedTeacherObj.departmentId || selectedTeacherUnitObj?.departmentId))
                            : undefined;
                          const selectedTeacherUnit = [selectedTeacherDeptObj?.name, selectedTeacherUnitObj?.name]
                            .filter(Boolean)
                            .join(' · ');

                          return (
                            <div key={idx} className="bg-slate-950 border border-slate-800 rounded-lg p-3.5 space-y-2 relative">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <label className="text-xs font-bold text-slate-200">
                                    Professor {slotNumber}
                                  </label>
                                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300">
                                    Posto {slotNumber} (Numérica ≤ {requiredPostLevel})
                                  </span>
                                </div>
                                {teamSlots.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveTeamSlot(idx)}
                                    className="text-[11px] font-semibold text-red-400 hover:text-red-300"
                                  >
                                    Remover
                                  </button>
                                )}
                              </div>

                              <div className="relative">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                  type="text"
                                  value={slot.searchText}
                                  placeholder={`Digite nome ou numérica (${teamMateria})...`}
                                  onFocus={() => setOpenTeacherDropdownIdx(idx)}
                                  onBlur={() => {
                                    setTimeout(() => {
                                      setOpenTeacherDropdownIdx(curr => (curr === idx ? null : curr));
                                    }, 180);
                                  }}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setOpenTeacherDropdownIdx(idx);
                                    setTeamSlots(prev =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? {
                                              userId: val === item.userName ? item.userId : '',
                                              userName: val === item.userName ? item.userName : '',
                                              searchText: val
                                            }
                                          : item
                                      )
                                    );
                                  }}
                                  className="w-full bg-slate-900 border border-slate-700 rounded-lg pl-8 pr-8 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                                />
                                {slot.searchText && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setTeamSlots(prev =>
                                        prev.map((item, i) =>
                                          i === idx ? { userId: '', userName: '', searchText: '' } : item
                                        )
                                      );
                                      setOpenTeacherDropdownIdx(idx);
                                    }}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                                    title="Limpar seleção"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}

                                {isDropdownOpen && (
                                  <div className="absolute z-30 left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-slate-900 border border-slate-700 rounded-lg shadow-xl divide-y divide-slate-800">
                                    {filteredTeachers.length === 0 ? (
                                      <div className="px-3 py-3 text-xs text-slate-400 text-center">
                                        Nenhum professor de {teamMateria} encontrado para essa busca.
                                      </div>
                                    ) : (
                                      filteredTeachers.map(teacher => {
                                        const tUnitObj = allFormacaoUnits.find(un => un.id === teacher.unitId);
                                        const tDeptObj = allFormacaoDepts.find(dp => dp.id === (teacher.departmentId || tUnitObj?.departmentId));
                                        const tUnit = tUnitObj?.name || 'Sem unidade';
                                        const tLocation = tDeptObj?.name ? `${tDeptObj.name} · ${tUnit}` : tUnit;
                                        const tLevel = normalizeTeacherLevel(teacher.teacherLevel);
                                        const isCompat = canTeacherLevelAssumePost(tLevel, requiredPostLevel);
                                        const isChosen = slot.userId === teacher.id;
                                        return (
                                          <button
                                            key={teacher.id}
                                            type="button"
                                            onMouseDown={(e) => {
                                              e.preventDefault();
                                              setTeamSlots(prev =>
                                                prev.map((item, i) =>
                                                  i === idx
                                                    ? {
                                                        userId: teacher.id,
                                                        userName: teacher.name,
                                                        searchText: teacher.name
                                                      }
                                                    : item
                                                )
                                              );
                                              setOpenTeacherDropdownIdx(null);
                                            }}
                                            className={`w-full text-left px-3 py-2 transition flex items-center justify-between gap-2 ${
                                              isChosen ? 'bg-amber-500/20 text-white' : 'hover:bg-slate-800 text-slate-200'
                                            }`}
                                          >
                                            <div className="min-w-0">
                                              <div className="font-semibold truncate flex items-center gap-1.5">
                                                <span>{teacher.name}</span>
                                                <span
                                                  className={`text-[10px] font-mono font-black px-1.5 py-0.5 rounded border ${
                                                    tLevel === '01'
                                                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                                      : tLevel === '02'
                                                      ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                                                      : tLevel === '03'
                                                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                                      : 'bg-slate-800 text-slate-300 border-slate-700'
                                                  }`}
                                                >
                                                  Prof {tLevel}
                                                </span>
                                              </div>
                                              <div className="text-[11px] text-slate-400 truncate">
                                                {teacher.professorSigla ? `Sigla: ${teacher.professorSigla} · ` : ''}
                                                {tLocation}
                                              </div>
                                            </div>
                                            <div className="flex flex-col items-end shrink-0">
                                              <span className="text-[11px] font-mono text-amber-400">
                                                {teacher.teacherSubject}
                                              </span>
                                              {!isCompat && (
                                                <span className="text-[9px] font-bold text-rose-400">
                                                  Requer ≤ {requiredPostLevel}
                                                </span>
                                              )}
                                            </div>
                                          </button>
                                        );
                                      })
                                    )}
                                  </div>
                                )}
                              </div>

                              {slot.userId ? (
                                <div className="space-y-1">
                                  <div className="text-[11px] text-emerald-400 font-medium flex items-center justify-between gap-2">
                                    <span className="flex items-center gap-1.5 min-w-0">
                                      <span className="truncate">Selecionado: {slot.userName}</span>
                                      {selectedTeacherLevel && (
                                        <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-300 shrink-0">
                                          Prof {selectedTeacherLevel}
                                        </span>
                                      )}
                                    </span>
                                    {selectedTeacherUnit && (
                                      <span className="text-slate-400 truncate">{selectedTeacherUnit}</span>
                                    )}
                                  </div>
                                  {!selectedTeacherMatchesPost && selectedTeacherLevel && (
                                    <div className="text-[10px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded px-2 py-1">
                                      Atenção: este professor possui numérica <strong>{selectedTeacherLevel}</strong> e o Posto {slotNumber} recomenda numérica <strong>≤ {requiredPostLevel}</strong>.
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div className="text-[11px] text-slate-500">
                                  Selecione um professor (habilitados para Posto {slotNumber}: numérica ≤ {requiredPostLevel}).
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap justify-end items-center gap-2 pt-3 border-t border-slate-800">
                      <button
                        type="button"
                        onClick={handleCancelTeamCadastro}
                        className="px-4 py-2 rounded-lg border border-red-500/40 bg-slate-950 hover:bg-red-500/10 text-red-300 hover:text-red-200 text-xs font-semibold"
                      >
                        Cancelar cadastro
                      </button>
                      <button
                        type="button"
                        onClick={() => resetTeamFormForCourse(selectedActiveTeamCourse)}
                        className="px-4 py-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold"
                      >
                        Limpar Formulário
                      </button>
                      <button
                        type="submit"
                        disabled={teamSaving}
                        className="bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs px-5 py-2 rounded-lg transition"
                      >
                        {teamSaving ? 'Salvando...' : (teamEditingId ? 'Atualizar Equipe' : 'Salvar Equipe')}
                      </button>
                    </div>
                  </form>
                </div>

                {/* Lista de Equipes Cadastradas para o Curso Selecionado */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <Users className="w-4 h-4 text-amber-400" />
                      <h3 className="text-sm font-bold text-white">
                        Equipes de Professores do Curso ({courseTeams.length})
                      </h3>
                    </div>
                    <span className="text-xs text-slate-400 font-mono">{cftpDisplayValue}</span>
                  </div>

                  {courseTeams.length === 0 ? (
                    <div className="px-5 py-8 text-center text-xs text-slate-400">
                      Nenhuma equipe cadastrada para este curso de formação até o momento.
                    </div>
                  ) : (
                    renderTeamsFilteredBySubject(
                      selectedActiveTeamCourse,
                      courseTeams,
                      `manage-${selectedActiveTeamCourse.id}`,
                      true
                    )
                  )}
                </div>
              </div>
            );
          }

          if (formacaoTab === 'novo-cftp') {
            return (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      {cftpEditingId ? 'Editar CFTP (Curso de Formação)' : 'Novo CFTP (Curso de Formação)'}
                    </h2>
                    <p className="text-xs text-slate-400">
                      Configure período, módulo, carreiras participantes e importe o Excel de Horário do módulo.
                    </p>
                  </div>
                  {cftpEditingId && (
                    <button
                      type="button"
                      onClick={() => {
                        resetCftpForm();
                        setFormacaoTab('cftp');
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white whitespace-nowrap"
                    >
                      Cancelar Edição
                    </button>
                  )}
                </div>

                <form onSubmit={handleSaveCftpCourse} className="space-y-5 text-xs">
                  {(() => {
                    const scheduleRange = extractCftpScheduleDateRange(cftpScheduleRows);
                    const hasScheduleRange = Boolean(scheduleRange);
                    return (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-slate-200 font-semibold mb-1.5">
                            Data de início (1ª aula do horário)
                          </label>
                          <input
                            type="date"
                            value={scheduleRange ? scheduleRange.firstIso : cftpStartDate}
                            readOnly={hasScheduleRange}
                            onChange={(e) => setCftpStartDate(e.target.value)}
                            className={`w-full bg-slate-950 border rounded-lg px-3.5 py-2 text-white font-mono tabular-nums focus:outline-none ${
                              hasScheduleRange ? 'border-emerald-500/50 text-emerald-300 cursor-not-allowed' : 'border-slate-700 focus:border-amber-500'
                            }`}
                            required
                          />
                          {hasScheduleRange && (
                            <span className="text-[10px] text-emerald-400 block mt-1">
                              Definida automaticamente pela 1ª aula do arquivo.
                            </span>
                          )}
                        </div>

                        <div>
                          <label className="block text-slate-200 font-semibold mb-1.5">
                            Data final (última aula do horário)
                          </label>
                          <input
                            type="date"
                            value={scheduleRange ? scheduleRange.lastIso : cftpEndDate}
                            min={(scheduleRange ? scheduleRange.firstIso : cftpStartDate) || undefined}
                            readOnly={hasScheduleRange}
                            onChange={(e) => setCftpEndDate(e.target.value)}
                            className={`w-full bg-slate-950 border rounded-lg px-3.5 py-2 text-white font-mono tabular-nums focus:outline-none ${
                              hasScheduleRange ? 'border-emerald-500/50 text-emerald-300 cursor-not-allowed' : 'border-slate-700 focus:border-amber-500'
                            }`}
                            required
                          />
                          {hasScheduleRange && (
                            <span className="text-[10px] text-emerald-400 block mt-1">
                              Definida automaticamente pela última aula do arquivo.
                            </span>
                          )}
                        </div>

                    <div>
                      <label className="block text-slate-200 font-semibold mb-1.5">
                        Módulo <span className="text-red-400">*</span>
                      </label>
                      <select
                        value={cftpModuleRoman}
                        onChange={(e) => setCftpModuleRoman(e.target.value)}
                        className="w-full bg-slate-950 border border-amber-500/50 rounded-lg px-3.5 py-2 text-amber-300 font-bold focus:border-amber-400 focus:outline-none"
                        required
                      >
                        {ROMAN_NUMERALS.map((rom) => (
                          <option key={rom} value={rom}>
                            Módulo {rom}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                    );
                  })()}

                  {/* Carreiras multi-select */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-slate-200 font-semibold">
                        Carreiras <span className="text-red-400">*</span>
                      </label>
                      <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                        {cftpSelectedCareers.length} selecionada(s)
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {CFTP_CAREERS_LIST.map((careerOpt) => {
                        const checked = cftpSelectedCareers.includes(careerOpt);
                        return (
                          <label
                            key={careerOpt}
                            className={`flex items-center space-x-2.5 p-3 rounded-lg border cursor-pointer transition ${
                              checked
                                ? 'bg-amber-500/15 border-amber-500/60 text-white font-semibold'
                                : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleCftpCareer(careerOpt)}
                              className="w-4 h-4 accent-amber-500 rounded"
                            />
                            <span className="text-xs">{careerOpt}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Plano de Aula vinculado ao CFTP */}
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <label className="block text-sm font-bold text-white">
                          Plano de Aula <span className="text-red-400">*</span>
                        </label>
                        <p className="text-[11px] text-slate-400">
                          Selecione qual plano de aula do Curso de Formação este CFTP irá utilizar.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFormacaoTab('plano-aula')}
                        className="px-3 py-1.5 rounded-lg border border-sky-500/40 bg-sky-950/40 hover:bg-sky-900/50 text-sky-300 text-xs font-semibold flex items-center space-x-1.5 whitespace-nowrap transition self-start sm:self-auto"
                      >
                        <ClipboardList className="w-3.5 h-3.5" />
                        <span>Gerenciar Planos de Aula</span>
                      </button>
                    </div>

                    {formacaoLessonPlans.length === 0 ? (
                      <div className="rounded-lg border border-amber-500/40 bg-amber-950/25 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center space-x-2 text-amber-300 text-xs">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>Nenhum plano de aula de formação cadastrado ainda. Cadastre um plano de aula antes de salvar o CFTP.</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setFormacaoTab('plano-aula')}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap transition"
                        >
                          Criar Plano de Aula
                        </button>
                      </div>
                    ) : (
                      <>
                        <select
                          value={cftpLessonPlanId}
                          onChange={(e) => setCftpLessonPlanId(e.target.value)}
                          className="w-full bg-slate-900 border border-sky-500/50 rounded-lg px-3.5 py-2.5 text-slate-100 font-semibold focus:border-sky-400 focus:outline-none"
                          required
                        >
                          <option value="">-- Selecione o Plano de Aula para este CFTP --</option>
                          {formacaoLessonPlans.map((plan) => (
                            <option key={plan.id} value={plan.id}>
                              {formatLessonPlanSelectLabel(plan)}
                            </option>
                          ))}
                        </select>

                        {(() => {
                          const chosenPlan = formacaoLessonPlans.find(p => p.id === cftpLessonPlanId);
                          if (!chosenPlan) return null;
                          const lessonsArr = Array.isArray(chosenPlan.lessonsData) ? chosenPlan.lessonsData : [];
                          const estandeCount = lessonsArr.filter(l => String(l.environment || '').toUpperCase() === 'ESTANDE').length;
                          const salaCount = Math.max(0, (chosenPlan.lessonCount || lessonsArr.length) - estandeCount);
                          const careersLabel = Array.isArray(chosenPlan.careers) && chosenPlan.careers.length > 0
                            ? chosenPlan.careers.join(', ')
                            : (chosenPlan.career || '');
                          const planYear = chosenPlan.year
                            ? String(chosenPlan.year)
                            : (String(chosenPlan.effectiveDate || '').match(/\d{4}/)?.[0] || '');
                          return (
                            <div className="rounded-lg border border-sky-500/30 bg-sky-950/20 px-3.5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-300">
                              <span>
                                Matéria: <strong className="text-sky-300">{String(chosenPlan.subject || 'MEAF').toUpperCase()}</strong>
                              </span>
                              {careersLabel && (
                                <span>
                                  Carreira(s): <strong className="text-white">{careersLabel}</strong>
                                </span>
                              )}
                              <span>
                                Ano Vigente: <strong className="text-white font-mono">
                                  {planYear}
                                </strong>
                              </span>
                              <span>
                                Total: <strong className="text-emerald-300 font-mono">{chosenPlan.lessonCount || lessonsArr.length} aula(s)</strong>
                                {lessonsArr.length > 0 && ` (${salaCount} Sala · ${estandeCount} Estande)`}
                              </span>
                            </div>
                          );
                        })()}
                      </>
                    )}
                  </div>

                  {/* Horário do módulo (Importação Excel) */}
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <label className="block text-sm font-bold text-white">
                          Horário do módulo
                        </label>
                        <p className="text-[11px] text-slate-400">
                          Importe um arquivo EXCEL (.xlsx / .xls). Serão armazenadas apenas as colunas: <strong className="text-amber-300">Data, Horário, Turma, Sigla, Disciplina, Sala</strong> (demais colunas serão ignoradas).
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <label className="cursor-pointer bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-3.5 py-2 rounded-lg transition flex items-center space-x-1.5 whitespace-nowrap">
                          <Upload className="w-3.5 h-3.5" />
                          <span>{cftpScheduleRows.length > 0 ? 'Substituir Excel' : 'Importar Excel'}</span>
                          <input
                            type="file"
                            accept=".xlsx,.xls,.csv"
                            onChange={handleCftpExcelUpload}
                            className="hidden"
                          />
                        </label>

                        {cftpScheduleRows.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setCftpScheduleRows([]);
                              setCftpScheduleFileName('');
                            }}
                            className="px-3 py-2 rounded-lg border border-slate-700 text-slate-300 hover:text-red-400 text-xs font-semibold flex items-center space-x-1 whitespace-nowrap"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Limpar</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {cftpScheduleRows.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-[11px] text-slate-300 font-mono tabular-nums">
                          <span>Arquivo: {cftpScheduleFileName || 'Planilha importada'}</span>
                          <span className="text-emerald-400 font-bold">{cftpScheduleRows.length} linha(s) importada(s)</span>
                        </div>
                        <div className="border border-slate-800 rounded-lg overflow-hidden">
                          <div className="overflow-x-auto max-h-64 overflow-y-auto">
                            <table className="w-full text-left text-xs text-slate-200">
                              <thead className="bg-slate-900 text-slate-300 uppercase text-[10px] tracking-wider border-b border-slate-800 sticky top-0">
                                <tr>
                                  <th className="py-2 px-3">Data</th>
                                  <th className="py-2 px-3">Horário</th>
                                  <th className="py-2 px-3">Turma</th>
                                  <th className="py-2 px-3">Sigla</th>
                                  <th className="py-2 px-3">Disciplina</th>
                                  <th className="py-2 px-3">Sala</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-800/80">
                                {cftpScheduleRows.map((row, idx) => (
                                  <tr key={idx} className="hover:bg-slate-900/50">
                                    <td className="py-1.5 px-3 font-mono tabular-nums whitespace-nowrap">{row.data || '—'}</td>
                                    <td className="py-1.5 px-3 font-mono tabular-nums whitespace-nowrap">{row.horario || '—'}</td>
                                    <td className="py-1.5 px-3 font-semibold whitespace-nowrap">{row.turma || '—'}</td>
                                    <td className="py-1.5 px-3 font-mono text-amber-300 whitespace-nowrap">{row.sigla || '—'}</td>
                                    <td className="py-1.5 px-3">{row.disciplina || '—'}</td>
                                    <td className="py-1.5 px-3 whitespace-nowrap">{row.sala || '—'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Professores da Portaria do CFTP */}
                  <CftpPortariaSelector
                    enabled={cftpPortariaEnabled}
                    onToggleEnabled={setCftpPortariaEnabled}
                    portariaNome={cftpPortariaNome}
                    onChangePortariaNome={setCftpPortariaNome}
                    selectedProfessors={cftpPortariaProfessores}
                    onChangeSelectedProfessors={setCftpPortariaProfessores}
                    editingCourseId={cftpEditingId}
                    allUsers={storage.getAllUsersUnfiltered().length > 0 ? storage.getAllUsersUnfiltered() : users}
                    academyCourses={academyCourses}
                    equipesProfessoresCftp={equipesProfessoresCftp}
                    designacoesEquipeCftp={designacoesEquipeCftp}
                    aulasSessoes={storage.getGestaoCursosAulasSessoes()}
                    permutas={storage.getGestaoCursosPermutas()}
                    currentUser={currentUser}
                    departments={departments}
                    units={units}
                  />

                  <div className="flex justify-end items-center gap-2 pt-3 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        resetCftpForm();
                        setFormacaoTab('cftp');
                      }}
                      className="px-4 py-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={cftpSaving}
                      className="bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs px-5 py-2 rounded-lg transition"
                    >
                      {cftpSaving ? 'Salvando...' : (cftpEditingId ? 'Atualizar CFTP' : 'Salvar CFTP')}
                    </button>
                  </div>
                </form>
              </div>
            );
          }

          if (formacaoTab === 'plano-aula') {
            return (
              <PlanoAulaCftpPanel
                currentUser={currentUser}
                weapons={weapons}
                availableWeaponTypes={availableWeaponTypes}
                calibers={calibers}
                lessonPlans={lessonPlans}
                departments={departments}
                units={units}
                onRefresh={onRefresh}
                onSuccess={(msg) => {
                  setErrorMsg('');
                  setSuccessMsg(msg);
                }}
                onError={(msg) => {
                  setSuccessMsg('');
                  setErrorMsg(msg);
                }}
              />
            );
          }

          // ABA CFTP (Listagem separada em Ativos, Próximos [oculto], Passados [oculto])
          return (
            <div className="space-y-4">
              {/* GRUPO 1: ATIVOS */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                <div className="px-4 py-3 flex items-center justify-between bg-slate-900">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <h2 className="text-sm font-bold text-white">Ativos</h2>
                    <span className="text-xs font-mono tabular-nums text-emerald-400 font-bold">
                      ({activeCourses.length})
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                    Data de acesso: {formatBrDate(localTodayStr)}
                  </span>
                </div>
                {renderCftpCourseList(activeCourses, 'Nenhum curso de formação ativo na data atual.', true, false)}
              </div>

              {/* GRUPO 2: PRÓXIMOS (começa oculto) */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowProximosCftp(prev => !prev)}
                  className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-800/40 transition"
                >
                  <div className="flex items-center space-x-2">
                    <Calendar className="w-4 h-4 text-amber-400" />
                    <h2 className="text-sm font-bold text-white">Próximos</h2>
                    <span className="text-xs font-mono tabular-nums text-amber-400 font-bold">
                      ({upcomingCourses.length})
                    </span>
                  </div>
                  <div className="flex items-center space-x-1.5 text-xs font-semibold text-slate-300">
                    <span>{showProximosCftp ? 'Ocultar' : 'Mostrar'}</span>
                    {showProximosCftp ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </div>
                </button>
                {showProximosCftp && renderCftpCourseList(upcomingCourses, 'Nenhum curso de formação próximo agendado.', false, true)}
              </div>

              {/* GRUPO 3: PASSADOS (começa oculto) */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowPassadosCftp(prev => !prev)}
                  className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-800/40 transition"
                >
                  <div className="flex items-center space-x-2">
                    <RotateCcw className="w-4 h-4 text-slate-400" />
                    <h2 className="text-sm font-bold text-white">Passados</h2>
                    <span className="text-xs font-mono tabular-nums text-slate-300 font-bold">
                      ({pastCourses.length})
                    </span>
                  </div>
                  <div className="flex items-center space-x-1.5 text-xs font-semibold text-slate-300">
                    <span>{showPassadosCftp ? 'Ocultar' : 'Mostrar'}</span>
                    {showPassadosCftp ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </div>
                </button>
                {showPassadosCftp && renderCftpCourseList(pastCourses, 'Nenhum curso de formação encerrado.')}
              </div>
            </div>
          );
        })()
      ) : (
        <>

      {/* ========================================================================= */}
      {/* TAB 1: MOVIMENTAÇÕES DE AULA (MAPA DE AULA - SAÍDA E DEVOLUÇÃO)           */}
      {/* ========================================================================= */}
      {activeTab === 'movements' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-100">Saídas e Retornos (Aula CFTP)</h2>
              <p className="text-xs text-slate-400">
                Lançamento de saídas de armamentos e munições para instrução prática (Aula CFTP) com retorno de insumos não utilizados
              </p>
            </div>
            <div className="flex items-center space-x-2">
              <button
                onClick={handleOpenSaidaModal}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-4 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Nova Saída (Aula CFTP)</span>
              </button>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-800/80 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-700">
                  <tr>
                    <th className="py-3 px-4">Turma / Curso</th>
                    <th className="py-3 px-4">Carreira / Matéria</th>
                    <th className="py-3 px-4">Professor / Retirada</th>
                    <th className="py-3 px-4">Material Fornecido</th>
                    <th className="py-3 px-4">Munições (Fornecido/Devolvido)</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {filteredMovements.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500 italic">
                        Nenhuma movimentação de aula registrada.
                      </td>
                    </tr>
                  ) : (
                    filteredMovements.map((mov) => {
                      const isEmAula = (mov.status === 'Em Sala de Aula' || mov.status === 'Em Aula') && !mov.returnedAt;
                      const ammoSuppliedVal = Number(mov.ammoQuantity || mov.ammoSupplied) || 0;
                      const ammoRet = Number(mov.ammoReturned) || 0;
                      const ammoUsed = isEmAula ? 0 : Math.max(0, ammoSuppliedVal - ammoRet);

                      return (
                        <tr key={mov.id} className="hover:bg-slate-800/50 transition">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-100 text-xs">
                              Turma {mov.className || mov.turmaCode} {mov.courseName ? `- ${mov.courseName}` : ''}
                            </div>
                            <div className="text-[11px] text-amber-400 font-medium">Curso: {mov.courseName || 'N/A'}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-200">Carreira: {mov.career || 'N/A'}</div>
                            <div className="text-[10px] text-slate-400 font-mono">Matéria: {mov.subject || 'N/A'}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-100 text-xs flex items-center space-x-1">
                              <span className="text-emerald-400 font-extrabold">Prof.</span>
                              <span className="text-emerald-300 font-bold">{mov.teacherName}</span>
                            </div>
                            <div className="text-[10px] text-slate-400">Emissor: {mov.issuedByUserName}</div>
                          </td>
                          <td className="py-3 px-4">
                            {(() => {
                              const targetBoxId = mov.weaponBoxId || mov.boxId;
                              const matchedBox = weaponBoxes.find(b => b.id === targetBoxId);
                              const resolvedBoxName = mov.boxName || mov.weaponBoxName || matchedBox?.name;
                              return resolvedBoxName ? (
                                <div className="text-slate-200 font-mono text-[11px] font-semibold">
                                  {resolvedBoxName}
                                </div>
                              ) : (
                                <span className="text-slate-500 italic text-[11px]">Sem caixa de armas</span>
                              );
                            })()}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs">
                            {ammoSuppliedVal > 0 ? (
                              <div className="space-y-0.5">
                                <div className="text-slate-100 font-bold text-[11px]">{mov.ammoCaliber || 'Calibre N/I'}</div>
                                <div className="text-[10px] text-amber-300">
                                  Entregue: <strong className="text-amber-400 font-mono">{ammoSuppliedVal} un</strong>
                                </div>
                                <div className="text-[10px] text-emerald-400">
                                  Devolvido: <strong className="font-mono">{ammoRet} un</strong>
                                </div>
                                <div className="text-[10px] text-sky-400">
                                  Utilizadas: <strong className="font-mono">{ammoUsed} un</strong>
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-500 italic text-[11px]">Sem munição</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center space-x-2">
                              <span className="text-slate-300 font-medium text-xs">
                                {mov.status}
                              </span>
                              {isEmAula && (
                                <button
                                  onClick={() => handleOpenRetornoModal(mov)}
                                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-[10px] font-bold shadow transition flex items-center space-x-1 cursor-pointer"
                                  title="Clique para realizar a devolução das caixas e munições"
                                >
                                  <span>Devolução</span>
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end space-x-1.5">
                              <button
                                onClick={() => handleDirectPrint(mov)}
                                className="p-1.5 text-slate-400 hover:text-amber-400 hover:bg-slate-800 rounded-lg transition"
                                title="Imprimir PDF / Documento do Mapa de Aula"
                              >
                                <Printer className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleOpenEditMovModal(mov)}
                                className="p-1.5 text-slate-400 hover:text-blue-400 hover:bg-slate-800 rounded-lg transition"
                                title="Editar Mapa de Aula"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => setDeleteTarget({ id: mov.id, type: 'movement', name: `Mapa de Aula ${mov.turmaCode || mov.className} (Aula ${mov.lessonNumber || 1})` })}
                                className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded-lg transition"
                                title="Excluir Mapa de Aula"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}



      {/* ========================================================================= */}
      {/* TAB 2: TURMAS (CLASSES)                                                   */}
      {/* ========================================================================= */}
      {activeTab === 'turmas' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-100">Turmas da Academia de Polícia</h2>
              <p className="text-xs text-slate-400">
                Cadastro de turmas vinculadas a cursos, carreiras policiais, professores e disciplinas
              </p>
            </div>
            {(isGeralUser || isAdminUser) && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => {
                    const mobileUrl = `${window.location.origin}/?mode=mobile-class`;
                    navigator.clipboard.writeText(mobileUrl);
                    showTopAlert(`Link de acesso exclusivo para Celular copiado com sucesso!\n\n${mobileUrl}\n\nEnvie aos instrutores no estande.`, 'success');
                  }}
                  className="bg-indigo-950/80 hover:bg-indigo-900 border border-indigo-700/80 text-indigo-300 font-bold text-xs px-3.5 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5"
                  title="Copiar link de acesso direto do celular para instrutores no estande"
                >
                  <Smartphone className="w-4 h-4 text-indigo-400" />
                  <span>📱 Link Celular Estande</span>
                </button>

                {availableCalendarTurmas.length > 0 && (
                  <button
                    onClick={() => {
                      const existingCodes = new Set(courseClasses.map(c => {
                        const abbr = c.careerAbbreviation || getCareerAbbr(c.career);
                        const num = (c.turmaNumber || '01').padStart(2, '0').slice(-2);
                        return `${abbr} ${num}`;
                      }));

                      const uncreated = availableCalendarTurmas.filter(t => !existingCodes.has(t));
                      if (uncreated.length === 0) {
                        handleOpenClassModal(null, 'Formação', availableCalendarTurmas[0]);
                      } else {
                        handleOpenClassModal(null, 'Formação', uncreated[0]);
                      }
                    }}
                    className="bg-slate-800 hover:bg-slate-700 border border-amber-500/50 text-amber-300 font-bold text-xs px-3.5 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5"
                    title="Criar Turma a partir das turmas do Horário/Calendário de Aulas (turma_calendario)"
                  >
                    <Calendar className="w-4 h-4 text-amber-400" />
                    <span>Importar do Calendário</span>
                  </button>
                )}

                <button
                  onClick={() => handleOpenClassModal(undefined, 'Formação')}
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-3.5 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nova Turma</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredClasses.length === 0 ? (
              <div className="col-span-full bg-slate-900 border border-slate-800 p-8 rounded-2xl text-center text-slate-500 italic text-xs">
                Nenhuma turma cadastrada.
              </div>
            ) : (
              filteredClasses.map((cls) => {
                const isExpanded = !!expandedClasses[cls.id];
                const linkedCourse = academyCourses.find(c => c.id === cls.courseId || c.name === cls.courseName);
                const classCodeStr = cls.code || `${cls.careerAbbreviation || getCareerAbbr(cls.career)}-${cls.turmaNumber || '01'}`;

                return (
                  <div key={cls.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 relative hover:border-slate-700 transition shadow-sm">
                    {/* Header: Class Code & Actions (Alunos, Editar, Excluir) */}
                    <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5 flex-wrap gap-2">
                      <span className="bg-amber-500/20 border border-amber-500/40 text-amber-400 font-extrabold text-xs px-3 py-1 rounded-lg uppercase font-mono">
                        CÓDIGO: {classCodeStr}
                      </span>

                      <div className="flex items-center space-x-1.5">
                        <button
                          onClick={() => handleOpenStudentsModal(cls)}
                          title="Gerenciar Alunos da Turma"
                          className="flex items-center space-x-1.5 px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 text-amber-400 hover:text-amber-300 border border-slate-700 rounded-lg transition font-semibold"
                        >
                          <Users className="w-3.5 h-3.5 text-amber-400" />
                          <span>Alunos ({cls.studentCount || 0})</span>
                        </button>

                        <button
                          onClick={() => handleOpenClassModal(cls)}
                          title="Editar Turma"
                          className="p-1.5 text-slate-400 hover:text-amber-400 hover:bg-slate-800 rounded-lg transition border border-transparent hover:border-slate-700"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => setDeleteTarget({ type: 'class', id: cls.id, name: cls.name })}
                          title="Excluir Turma"
                          className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded-lg transition border border-transparent hover:border-slate-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Toggle Button for Details */}
                    <div className="pt-0.5">
                      <button
                        onClick={() => toggleClassDetails(cls.id)}
                        className="w-full text-xs text-amber-400 hover:text-amber-300 font-semibold flex items-center justify-center space-x-1.5 bg-amber-500/10 hover:bg-amber-500/20 px-3 py-1.5 rounded-xl border border-amber-500/30 transition"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isExpanded ? 'Ocultar Detalhes' : 'Ver Detalhes'}</span>
                      </button>
                    </div>

                    {/* Expanded Details Section */}
                    {isExpanded && (() => {
                      const dates = getClassStartAndEndDates(cls);
                      const students = classStudentsMap[cls.id] || [];
                      const isLoadingStudents = !!loadingClassStudentsMap[cls.id];

                      return (
                        <div className="space-y-3.5 pt-3 border-t border-slate-800/80 animate-fadeIn">
                          {/* Course & Class Header */}
                          <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800 space-y-1.5">
                            <div className="flex items-center justify-between flex-wrap gap-1">
                              <h3 className="text-xs font-bold text-slate-100 flex items-center space-x-2">
                                <span>Turma {classCodeStr}</span>
                                <span className="text-[10px] bg-slate-800 px-2 py-0.5 rounded text-slate-300 border border-slate-700 uppercase font-sans">
                                  Carreira: {cls.career}
                                </span>
                              </h3>
                              <span className="text-[10px] text-amber-400 font-extrabold font-mono uppercase bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30">
                                Curso: {linkedCourse?.code || 'CFTP'}
                              </span>
                            </div>
                            {linkedCourse?.name && (
                              <div className="text-[11px] text-slate-300">
                                {linkedCourse.name}
                              </div>
                            )}
                          </div>

                          {/* Datas da 1ª e Última Aula */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 flex items-center space-x-2.5">
                              <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-lg border border-emerald-500/20">
                                <Calendar className="w-4 h-4" />
                              </div>
                              <div>
                                <span className="text-[10px] uppercase text-slate-400 font-bold block">
                                  Data da 1ª Aula
                                </span>
                                <span className="text-xs font-mono font-bold text-emerald-400">
                                  {dates.firstClassDateFormatted}
                                </span>
                              </div>
                            </div>

                            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 flex items-center space-x-2.5">
                              <div className="p-2 bg-amber-500/10 text-amber-400 rounded-lg border border-amber-500/20">
                                <Calendar className="w-4 h-4" />
                              </div>
                              <div>
                                <span className="text-[10px] uppercase text-slate-400 font-bold block">
                                  Data da Última Aula
                                </span>
                                <span className="text-xs font-mono font-bold text-amber-400">
                                  {dates.lastClassDateFormatted}
                                </span>
                              </div>
                            </div>
                          </div>



                          {/* Lista com Nome dos Alunos */}
                          <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-2">
                            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                              <span className="text-xs font-bold text-slate-100 flex items-center space-x-1.5">
                                <Users className="w-3.5 h-3.5 text-amber-400" />
                                <span>Alunos da Turma ({students.length})</span>
                              </span>
                              <button
                                onClick={() => handleOpenStudentsModal(cls)}
                                className="text-[11px] bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 px-2 py-0.5 rounded-lg border border-amber-500/40 font-bold transition flex items-center space-x-1"
                              >
                                <span>Gerenciar</span>
                              </button>
                            </div>

                            {isLoadingStudents ? (
                              <div className="py-3 text-center text-xs text-slate-400 flex items-center justify-center space-x-2">
                                <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" />
                                <span>Carregando alunos...</span>
                              </div>
                            ) : students.length === 0 ? (
                              <div className="py-3 text-center text-xs text-slate-500 italic space-y-1">
                                <p>Nenhum aluno cadastrado nesta turma.</p>
                                <button
                                  onClick={() => handleOpenStudentsModal(cls)}
                                  className="text-[10px] text-amber-400 hover:underline font-semibold"
                                >
                                  + Clique aqui para adicionar alunos
                                </button>
                              </div>
                            ) : (
                              <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                                <table className="w-full text-left text-[11px]">
                                  <thead className="bg-slate-900/90 text-slate-400 text-[10px] uppercase font-mono border-b border-slate-800 sticky top-0">
                                    <tr>
                                      <th className="py-1 px-1.5 w-6">#</th>
                                      <th className="py-1 px-1.5">Nome do Aluno</th>
                                      <th className="py-1 px-1.5">MASP</th>
                                      <th className="py-1 px-1.5 text-right">Situação</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-800/60">
                                    {students.map((st, idx) => (
                                      <tr key={st.id || idx} className="hover:bg-slate-900/60 transition">
                                        <td className="py-1 px-1.5 font-mono text-slate-500 text-[10px]">{idx + 1}</td>
                                        <td className="py-1 px-1.5 font-bold text-slate-100">{st.nomeAluno}</td>
                                        <td className="py-1 px-1.5 font-mono text-slate-400 text-[10px]">{st.maspAluno || 'N/I'}</td>
                                        <td className="py-1 px-1.5 text-right">
                                          <span className={`inline-block px-1.5 py-0.2 rounded text-[9px] font-bold ${
                                            (st.situacaoAluno || 'Ativo') === 'Ativo'
                                              ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/80'
                                              : 'bg-red-950 text-red-300 border border-red-800/80'
                                          }`}>
                                            {st.situacaoAluno || 'Ativo'}
                                          </span>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: CURSOS DA ACADEMIA                                                */}
      {/* ========================================================================= */}
      {activeTab === 'cursos' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between flex-wrap gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-100">Catálogo e Gerenciamento de Cursos</h2>
              <p className="text-xs text-slate-400">
                Gestão de Cursos de Formação e Ensino Continuado
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(!courseTypeFilterProp || courseTypeFilterProp === 'Formação') && (
                <button
                  onClick={() => handleOpenCourseModal('Formação')}
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-3.5 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Novo Curso Formação</span>
                </button>
              )}
              {(!courseTypeFilterProp || courseTypeFilterProp === 'Ensino Continuado') && (
                <button
                  onClick={() => handleOpenCourseModal('Ensino Continuado')}
                  className="bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs px-3.5 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Novo Curso Ensino Continuado</span>
                </button>
              )}
            </div>
          </div>

          {/* BARRA DE FILTROS */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-md">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-2">
                <Search className="w-3.5 h-3.5 text-amber-400" />
                <span>Filtro de Cursos</span>
              </h3>
              <span className="text-[11px] text-slate-400 font-mono">
                Exibindo <strong>{filteredUnifiedCourses.length}</strong> de <strong>{allUnifiedCourses.length}</strong> cursos
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              {/* Pesquisa por Nome */}
              <div className="lg:col-span-2">
                <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                  Nome do Curso / Modelo / Arma
                </label>
                <input
                  type="text"
                  value={courseSearchName}
                  onChange={(e) => setCourseSearchName(e.target.value)}
                  placeholder="Buscar por nome do curso..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                />
              </div>

              {/* Departamento */}
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                  Departamento
                </label>
                <select
                  value={courseDeptFilter}
                  onChange={(e) => setCourseDeptFilter(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-100"
                >
                  <option value="TODOS">Todos os Deptos</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Tipo de Curso */}
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                  Tipo de Curso
                </label>
                <select
                  value={courseTypeFilter}
                  onChange={(e) => setCourseTypeFilter(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-100"
                >
                  <option value="TODOS">Todos os Tipos</option>
                  <option value="Formação">Formação</option>
                  <option value="Ensino Continuado">Ensino Continuado</option>
                </select>
              </div>

              {/* Mês / Ano */}
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                  Mês / Ano
                </label>
                <div className="grid grid-cols-2 gap-1">
                  <select
                    value={courseMonthFilter}
                    onChange={(e) => setCourseMonthFilter(e.target.value)}
                    className="bg-slate-950 border border-slate-800 rounded-xl px-2 py-1.5 text-[11px] text-slate-100"
                  >
                    <option value="TODOS">Mês</option>
                    <option value="01">Jan</option>
                    <option value="02">Fev</option>
                    <option value="03">Mar</option>
                    <option value="04">Abr</option>
                    <option value="05">Mai</option>
                    <option value="06">Jun</option>
                    <option value="07">Jul</option>
                    <option value="08">Ago</option>
                    <option value="09">Set</option>
                    <option value="10">Out</option>
                    <option value="11">Nov</option>
                    <option value="12">Dez</option>
                  </select>
                  <select
                    value={courseYearFilter}
                    onChange={(e) => setCourseYearFilter(e.target.value)}
                    className="bg-slate-950 border border-slate-800 rounded-xl px-2 py-1.5 text-[11px] text-slate-100"
                  >
                    <option value="TODOS">Ano</option>
                    <option value="2026">2026</option>
                    <option value="2025">2025</option>
                    <option value="2027">2027</option>
                    <option value="2024">2024</option>
                  </select>
                </div>
              </div>

              {/* Status de Data (Padrão: Futuros / Não Ocorridos) */}
              <div>
                <label className="block text-[10px] font-semibold text-amber-400 uppercase mb-1">
                  Status de Realização
                </label>
                <select
                  value={courseDateStatusFilter}
                  onChange={(e) => setCourseDateStatusFilter(e.target.value as any)}
                  className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3 py-1.5 text-xs text-amber-300 font-semibold"
                >
                  <option value="futuros">Futuros / Não Ocorridos (Padrão)</option>
                  <option value="todos">Todos os Cursos</option>
                  <option value="passados">Cursos Concluídos / Passados</option>
                </select>
              </div>
            </div>
          </div>

          {/* TABELA DE CURSOS UNIFICADA */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-800/80 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-700">
                  <tr>
                    <th className="py-3 px-4">Nome do Curso</th>
                    <th className="py-3 px-4">Tipo</th>
                    <th className="py-3 px-4">Armamento / Modelos / Tiros</th>
                    <th className="py-3 px-4">Local do Curso / Datas</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {sortedUnifiedCourses.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500 italic">
                        Nenhum curso encontrado com os filtros aplicados.
                      </td>
                    </tr>
                  ) : (
                    sortedUnifiedCourses.map((crs) => (
                      <tr key={crs.id} className="hover:bg-slate-800/50 transition">
                        <td className="py-3 px-4 font-bold text-slate-100">{crs.name}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border uppercase ${
                              crs.type === 'Formação'
                                ? 'bg-amber-950 text-amber-300 border-amber-800'
                                : crs.type === 'Ensino Continuado'
                                ? 'bg-blue-950 text-blue-300 border-blue-800'
                                : 'bg-emerald-950 text-emerald-300 border-emerald-800'
                            }`}
                          >
                            {crs.type}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {crs.isQualification ? (
                            <div className="space-y-1">
                              {crs.allowedWeaponTypes.length > 0 && (
                                <div className="text-[11px] text-amber-400 font-semibold">
                                  Tipos: {crs.allowedWeaponTypes.join(', ')}
                                </div>
                              )}
                              {crs.allowedModels.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {crs.allowedModels.map(m => (
                                    <span key={m} className="bg-slate-950 text-slate-300 border border-slate-800 text-[10px] px-1.5 py-0.5 rounded font-mono">
                                      {m}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {crs.shotsPerWeaponType && Object.keys(crs.shotsPerWeaponType).length > 0 ? (
                                <div className="text-[10px] text-slate-400 space-y-0.5 pt-0.5">
                                  {Object.entries(crs.shotsPerWeaponType).map(([type, shots]) => (
                                    <div key={type} className="flex items-center space-x-1">
                                      <span className="text-slate-300 font-medium">{type}:</span>
                                      <span className="text-amber-400 font-bold font-mono">{shots} tiros</span>
                                    </div>
                                  ))}
                                  {Object.keys(crs.shotsPerWeaponType).length > 1 && (
                                    <div className="text-[9px] text-slate-500 font-mono">
                                      Total: {crs.shotsPerStudent} tiros/aluno
                                    </div>
                                  )}
                                </div>
                              ) : (
                                crs.shotsPerStudent > 0 && (
                                  <div className="text-[10px] text-slate-400">
                                    Tiros/Aluno: <strong className="text-amber-400">{crs.shotsPerStudent}</strong>
                                  </div>
                                )
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-500 italic font-mono">{crs.code}</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-300">
                          <div className="space-y-1">
                            <div className="font-semibold text-slate-200 flex items-center space-x-1.5">
                              <span className="text-[10px] text-amber-400 font-bold uppercase">Local:</span>
                              <span className="text-slate-100 font-bold">{crs.type === 'Formação' ? 'ACADEPOL' : (crs.locationDepartmentName || crs.departmentName || 'ACADEPOL')}</span>
                            </div>
                            {crs.type === 'Ensino Continuado' && crs.teachingDepartmentName && (
                              <div className="text-[10px] text-slate-400">
                                Ministrante: <span className="text-slate-300 font-medium">{crs.teachingDepartmentName}</span>
                              </div>
                            )}
                            {crs.type === 'Ensino Continuado' && crs.subject && (
                              <div className="text-[10px] text-slate-400">
                                Matéria: <span className="text-amber-300 font-semibold">{crs.subject}</span>
                              </div>
                            )}
                            {crs.dates && crs.dates.length > 0 ? (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {crs.dates.map(d => (
                                  <span key={d} className={`text-[10px] px-1.5 py-0.5 rounded font-mono border ${
                                    d >= todayStr
                                      ? 'bg-amber-950/60 text-amber-300 border-amber-800/60'
                                      : 'bg-slate-950 text-slate-500 border-slate-800'
                                  }`}>
                                    {d.split('-').reverse().join('/')}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-slate-500 italic text-[10px]">Sem restrição de data</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end space-x-2">
                            <button
                              onClick={() => {
                                if (crs.isQualification && crs.rawQual) {
                                  handleOpenQualCourseModal(crs.rawQual);
                                } else if (crs.rawAcademy) {
                                  handleOpenCourseModal(crs.rawAcademy);
                                }
                              }}
                              className="p-1.5 text-slate-400 hover:text-amber-400 hover:bg-slate-800 rounded-lg transition"
                              title="Editar Curso"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            {canDeleteCourse ? (
                              <button
                                onClick={() => {
                                  if (crs.isQualification) {
                                    handleDeleteQualCourse(crs.id, crs.name);
                                  } else {
                                    setDeleteTarget({ type: 'course', id: crs.id, name: crs.name });
                                  }
                                }}
                                className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded-lg transition"
                                title="Excluir Curso (Perfil Geral)"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            ) : (
                              <span
                                className="p-1.5 text-slate-600 cursor-not-allowed"
                                title="Apenas usuários do perfil Geral podem excluir cursos"
                              >
                                <Trash2 className="w-4 h-4 opacity-30" />
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODALS                                                                    */}
      {/* ========================================================================= */}

      {/* 1. Modal Course Edit/Add */}
      {showCourseModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-lg shadow-2xl space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-100 flex items-center space-x-2">
                <GraduationCap className="w-5 h-5 text-amber-400" />
                <span>
                  {editingCourse
                    ? `Editar Curso (${courseType})`
                    : `Novo Curso de ${courseType}`}
                </span>
              </h3>
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border uppercase ${
                courseType === 'Formação'
                  ? 'bg-amber-950 text-amber-300 border-amber-800'
                  : 'bg-blue-950 text-blue-300 border-blue-800'
              }`}>
                {courseType}
              </span>
            </div>

            <form onSubmit={handleSaveCourse} className="space-y-4 text-xs">
              {/* NOME DO CURSO */}
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Nome do Curso <span className="text-red-400">*</span>
                </label>
                {courseType === 'Ensino Continuado' ? (
                  <div>
                    <input
                      type="text"
                      list="ecCoursesList"
                      value={courseName}
                      onChange={(e) => handleEnsinoContinuadoNameChange(e.target.value)}
                      placeholder="Ex: Operador de Fuzil / Táticas Especiais"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 focus:border-amber-500 focus:outline-none"
                      required
                    />
                    <datalist id="ecCoursesList">
                      {qualCourses.map((qc) => (
                        <option key={qc.id} value={qc.name} />
                      ))}
                      {ACADEPOL_CATALOG.map((c) => (
                        <option key={c.code} value={c.name} />
                      ))}
                    </datalist>
                  </div>
                ) : (
                  <div>
                    <input
                      type="text"
                      value={courseName}
                      onChange={(e) => setCourseName(e.target.value)}
                      placeholder="Ex: Curso de Formação de Policiais Civis"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 focus:border-amber-500 focus:outline-none"
                      required
                    />
                  </div>
                )}
              </div>

              {/* MÓDULO EM NUMERAÇÃO ROMANA (Apenas para Formação) */}
              {courseType === 'Formação' && (
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    Módulo do Curso (Numeração Romana 1 a 10) <span className="text-red-400">*</span>
                  </label>
                  <select
                    value={courseModuleRoman}
                    onChange={(e) => handleModuleRomanChange(e.target.value)}
                    className="w-full bg-slate-950 border border-amber-500/50 text-amber-300 font-bold rounded-xl px-3.5 py-2 focus:border-amber-400 focus:outline-none"
                    required
                  >
                    {ROMAN_NUMERALS.map((rom) => (
                      <option key={rom} value={rom}>
                        Módulo {rom}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* CÓDIGO DO CURSO */}
              <div>
                <label className="block text-slate-300 font-semibold mb-1 flex items-center justify-between">
                  <span>Código do Curso <span className="text-red-400">*</span></span>
                  <span className="text-[10px] text-amber-400 font-mono font-bold">Seleção / Auto</span>
                </label>
                <input
                  type="text"
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value.toUpperCase())}
                  placeholder="Ex: CFTP - Módulo I ou EC-TPE-2026"
                  className="w-full bg-slate-950 border border-amber-500/40 rounded-xl px-3.5 py-2 text-amber-400 font-mono font-extrabold tracking-wider focus:border-amber-400 focus:outline-none"
                  required
                />
              </div>

              {/* FORM FIELDS ESPECÍFICOS DE ENSINO CONTINUADO */}
              {courseType === 'Ensino Continuado' ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* DEPARTAMENTO QUE IRÁ MINISTRAR O CURSO */}
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">
                        Departamento que irá ministrar o curso <span className="text-red-400">*</span>
                      </label>
                      <select
                        value={courseTeachingDept}
                        onChange={(e) => setCourseTeachingDept(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 focus:border-amber-500 focus:outline-none"
                        required
                      >
                        <option value="ACADEPOL">ACADEPOL</option>
                        {departments.map((d) => (
                          <option key={d.id} value={d.name}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* DEPARTAMENTO QUE IRÁ ACONTECER O CURSO */}
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">
                        Departamento onde irá acontecer <span className="text-red-400">*</span>
                      </label>
                      <select
                        value={courseLocationDept}
                        onChange={(e) => setCourseLocationDept(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 focus:border-amber-500 focus:outline-none"
                        required
                      >
                        {departments.map((d) => (
                          <option key={d.id} value={d.name}>
                            {d.name}
                          </option>
                        ))}
                        <option value="ACADEPOL">ACADEPOL</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* QUANTIDADE DE DIAS DO CURSO */}
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">
                        Quantidade de dias do curso <span className="text-red-400">*</span>
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={courseDurationDays}
                        onChange={(e) => setCourseDurationDays(Number(e.target.value))}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 font-mono font-bold focus:border-amber-500 focus:outline-none"
                        required
                      />
                    </div>

                    {/* MATÉRIA DO CURSO (MEAF, TAP e DP) */}
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">
                        Matéria do Curso <span className="text-red-400">*</span>
                      </label>
                      <select
                        value={courseSubject}
                        onChange={(e) => setCourseSubject(e.target.value)}
                        className="w-full bg-slate-950 border border-amber-500/50 text-amber-300 font-bold rounded-xl px-3.5 py-2 focus:border-amber-400 focus:outline-none"
                        required
                      >
                        <option value="MEAF">MEAF (Manejo e Emprego de Armas de Fogo)</option>
                        <option value="TAP">TAP (Tecnicas de Ações Policiais)</option>
                        <option value="DP">DP (Defesa Pessoal)</option>
                      </select>
                    </div>
                  </div>

                  {/* SELEÇÃO DAS DATAS DO CURSO */}
                  <div className="pt-2">
                    <label className="block text-slate-300 font-semibold mb-1 flex items-center justify-between">
                      <span>Seleção das Datas do Curso (Calendário) <span className="text-red-400">*</span></span>
                      <span className="text-amber-400 font-bold font-mono text-[10px]">
                        {courseDates.length} dia(s) selecionado(s)
                      </span>
                    </label>
                    {renderCalendar()}
                  </div>
                </>
              ) : (
                /* FORM FIELDS ESPECÍFICOS DE FORMAÇÃO */
                <>
                  {/* DEPARTAMENTO DO CURSO */}
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">
                      Departamento do curso <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={courseDepartment || 'ACADEPOL'}
                      onChange={(e) => setCourseDepartment(e.target.value)}
                      placeholder="ACADEPOL"
                      className="w-full bg-slate-950 border border-slate-700 text-slate-100 font-bold rounded-xl px-3.5 py-2 focus:border-amber-500 focus:outline-none"
                      required
                    />
                  </div>

                  {/* DATAS DE INÍCIO E FIM DO CURSO */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">
                        Data de Início do Curso <span className="text-red-400">*</span>
                      </label>
                      <input
                        type="date"
                        value={courseStartDate}
                        onChange={(e) => setCourseStartDate(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 font-mono focus:border-amber-500 focus:outline-none"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">
                        Data Final do Curso <span className="text-red-400">*</span>
                      </label>
                      <input
                        type="date"
                        value={courseEndDate}
                        min={courseStartDate}
                        onChange={(e) => setCourseEndDate(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 font-mono focus:border-amber-500 focus:outline-none"
                        required
                      />
                    </div>
                  </div>

                  {/* PLANO DE AULA DO CURSO DE FORMAÇÃO */}
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">
                      Plano de Aula <span className="text-red-400">*</span>
                    </label>
                    <select
                      value={courseLessonPlanId}
                      onChange={(e) => setCourseLessonPlanId(e.target.value)}
                      className="w-full bg-slate-950 border border-sky-500/50 rounded-xl px-3.5 py-2 text-slate-100 font-semibold focus:border-sky-400 focus:outline-none"
                      required
                    >
                      <option value="">-- Selecione o Plano de Aula --</option>
                      {formacaoLessonPlans.map((plan) => (
                        <option key={plan.id} value={plan.id}>
                          {formatLessonPlanSelectLabel(plan)}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCourseModal(false)}
                  className="px-4 py-2 text-slate-400 hover:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-amber-500 text-slate-950 font-bold px-4 py-2 rounded-xl hover:bg-amber-400 transition"
                >
                  Salvar Curso
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Modal Box Edit/Add */}
      {showBoxModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl space-y-4 my-auto">
            <h3 className="text-base font-bold text-slate-100 border-b border-slate-800 pb-2">
              {editingBox ? 'Editar Caixa de Armas' : 'Nova Caixa de Armas'}
            </h3>
            <form onSubmit={handleSaveBox} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Identificação / Nome da Caixa</label>
                <input
                  type="text"
                  value={boxName}
                  onChange={(e) => setBoxName(e.target.value)}
                  placeholder="Ex: Caixa 01 - Pistolas 9mm (10 armas)"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Descrição</label>
                <input
                  type="text"
                  value={boxDesc}
                  onChange={(e) => setBoxDesc(e.target.value)}
                  placeholder="Ex: Caixa plástica reforçada verde contendo pistolas Glock"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Selecione as Armas na Caixa ({selectedBoxWeaponIds.length} selecionadas)
                </label>
                <div className="max-h-48 overflow-y-auto space-y-1 bg-slate-950 border border-slate-800 p-2 rounded-xl">
                  {(() => {
                    const otherBoxesWeaponIds = weaponBoxes
                      .filter(b => !editingBox || b.id !== editingBox.id)
                      .flatMap(b => b.weaponIds || []);
                    const unboxedWeapons = weapons.filter(w => !otherBoxesWeaponIds.includes(w.id));

                    if (unboxedWeapons.length === 0) {
                      return <div className="text-slate-500 italic text-center p-2 text-xs">Nenhuma arma disponível ou sem vínculo com outra caixa.</div>;
                    }

                    return unboxedWeapons.map((w) => {
                      const isChecked = selectedBoxWeaponIds.includes(w.id);
                      return (
                        <label key={w.id} className="flex items-center space-x-2 p-1.5 hover:bg-slate-900 rounded cursor-pointer font-mono text-[11px]">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedBoxWeaponIds([...selectedBoxWeaponIds, w.id]);
                              } else {
                                setSelectedBoxWeaponIds(selectedBoxWeaponIds.filter(id => id !== w.id));
                              }
                            }}
                            className="rounded text-amber-500 focus:ring-0"
                          />
                          <span className="text-slate-200 font-bold">{w.type} {w.manufacturer ? `• ${w.manufacturer}` : ''} {w.model}</span>
                          <span className="text-amber-400">Nº {w.serialNumber}</span>
                          <span className="text-slate-500 text-[10px]">({w.caliber})</span>
                        </label>
                      );
                    });
                  })()}
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowBoxModal(false)}
                  className="px-4 py-2 text-slate-400 hover:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-amber-500 text-slate-950 font-bold px-4 py-2 rounded-xl"
                >
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Modal Replace Weapon in Box */}
      {showReplaceModal && replaceBox && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl p-4 sm:p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl space-y-4 my-auto">
            <h3 className="text-base font-bold text-slate-100 border-b border-slate-800 pb-2 flex items-center space-x-2 text-amber-400">
              <RefreshCw className="w-5 h-5" />
              <span>Substituição de Arma na Caixa {replaceBox.name}</span>
            </h3>
            <form onSubmit={handleExecuteReplace} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Arma a ser Removida (Defeituosa)</label>
                <select
                  value={oldWeaponId}
                  onChange={(e) => setOldWeaponId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 font-mono text-xs"
                  required
                >
                  {replaceBox.weaponIds.map(wId => {
                    const w = weapons.find(item => item.id === wId);
                    const brand = w?.brand || w?.manufacturer || 'N/A';
                    const model = w?.model || 'N/A';
                    const serial = w?.serialNumber || 'N/A';
                    return (
                      <option key={wId} value={wId}>
                        MARCA: {brand} | MODELO: {model} | N/S: {serial}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Nova Arma de Reposição</label>
                <select
                  value={newWeaponId}
                  onChange={(e) => setNewWeaponId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 font-mono text-xs"
                  required
                >
                  <option value="">-- Selecione uma arma disponível --</option>
                  {availableWeapons.map(w => {
                    const brand = w.brand || w.manufacturer || 'N/A';
                    return (
                      <option key={w.id} value={w.id}>
                        MARCA: {brand} | MODELO: {w.model} | N/S: {w.serialNumber}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Motivo da Substituição <span className="text-red-400">*</span></label>
                <input
                  type="text"
                  value={replaceReason}
                  onChange={(e) => setReplaceReason(e.target.value)}
                  placeholder="Ex: Falha na percussão durante disparo em aula"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Nome do Responsável pela Troca <span className="text-red-400">*</span></label>
                <input
                  type="text"
                  value={replaceResponsibleName}
                  onChange={(e) => setReplaceResponsibleName(e.target.value)}
                  placeholder="Ex: Nome do Armeiro / Policial Responsável"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100"
                  required
                />
                <p className="text-[10px] text-slate-400 mt-1">Pode ser qualquer usuário responsável pela troca da arma na caixa.</p>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Professor da Aula (Opcional)</label>
                <input
                  type="text"
                  value={replaceTeacherName}
                  onChange={(e) => setReplaceTeacherName(e.target.value)}
                  placeholder="Ex: Inspetor Carlos"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowReplaceModal(false)}
                  className="px-4 py-2 text-slate-400 hover:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-amber-500 text-slate-950 font-bold px-4 py-2 rounded-xl"
                >
                  Confirmar Substituição
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3.5 Modal Lesson Plan Edit/Add */}
      {showPlanModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-2xl shadow-2xl space-y-4 my-8">
            <h3 className="text-base font-bold text-slate-100 border-b border-slate-800 pb-2 flex items-center space-x-2 text-amber-400">
              <ClipboardList className="w-5 h-5" />
              <span>{editingPlan ? 'Editar Plano de Aula' : 'Novo Plano de Aula'}</span>
            </h3>

            <form onSubmit={handleSavePlan} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-slate-300 font-semibold mb-1 flex items-center justify-between">
                    <span>Turma Referenciada (Código)</span>
                    <span className="text-[10px] text-amber-400 font-bold">Identificação Oficial</span>
                  </label>
                  <select
                    value={planTurmaCode}
                    onChange={(e) => {
                      const selCode = e.target.value;
                      setPlanTurmaCode(selCode);
                      const found = courseClasses.find(c => (c.code || c.name) === selCode);
                      if (found && found.career) {
                        setPlanCareer(found.career);
                      }
                    }}
                    className="w-full bg-slate-950 border border-amber-500/40 rounded-xl px-3.5 py-2 text-amber-400 font-mono font-extrabold text-xs"
                  >
                    <option value="">-- Nenhuma (Plano Geral) --</option>
                    {courseClasses.map(c => (
                      <option key={c.id} value={c.code || c.name}>
                        [{c.code || c.name}] • Prof: {c.teacherName} ({c.subject})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-slate-300 font-semibold mb-1">Nome do Plano de Aula</label>
                  <input
                    type="text"
                    value={planName}
                    onChange={(e) => setPlanName(e.target.value)}
                    placeholder="Ex: Plano Tiro Defensivo - Formação Delegados 2026"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 font-semibold"
                    required
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Carreira</label>
                  <select
                    value={planCareer}
                    onChange={(e) => setPlanCareer(e.target.value as AcademyCareer)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 font-semibold"
                  >
                    <option value="Delegado">DELEGADO</option>
                    <option value="Investigador">INVESTIGADOR</option>
                    <option value="Escrivão">ESCRIVÃO</option>
                    <option value="Perito">PERITO</option>
                    <option value="Médico Legista">MÉDICO LEGISTA</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Ano do Plano</label>
                  <input
                    type="number"
                    value={planYear}
                    onChange={(e) => setPlanYear(Number(e.target.value))}
                    min={2000}
                    max={2099}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 font-mono"
                    required
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Tipo do Plano de Aula</label>
                  <select
                    value={planType}
                    onChange={(e) => setPlanType(e.target.value as any)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 font-semibold"
                  >
                    <option value="curso de formação">curso de formação</option>
                    <option value="curso ensino continuado">curso ensino continuado</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Quantidade de Aulas</label>
                  <input
                    type="number"
                    value={planLessonCount}
                    onChange={(e) => handlePlanLessonCountChange(Number(e.target.value))}
                    min={1}
                    max={30}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 font-mono font-bold text-amber-400"
                    required
                  />
                </div>
              </div>

              {/* Dynamic Lesson Config Grid */}
              <div className="border border-slate-800 rounded-xl p-4 space-y-3 bg-slate-950/50">
                <label className="block text-amber-400 font-bold uppercase tracking-wider text-[11px] flex items-center justify-between">
                  <span>Configuração de Munição por Aula ({planLessonCount} Aulas)</span>
                  <span className="text-slate-500 font-normal">Defina tiros/aluno, calibre e insumo do professor</span>
                </label>

                <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                  {planLessonsData.map((item, index) => (
                    <div key={index} className="bg-slate-900 border border-slate-800 p-3 rounded-xl grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                      <div className="col-span-1 sm:col-span-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center pb-2 border-b border-slate-800/70">
                        <div className="sm:col-span-2 font-bold text-amber-400 text-xs font-mono">
                          Aula {item.lessonNumber}
                        </div>
                        <div className="sm:col-span-5">
                          <label className="block text-[10px] text-slate-400 mb-0.5">Nome da Aula</label>
                          <input
                            type="text"
                            maxLength={120}
                            value={item.name || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPlanLessonsData(prev => {
                                const copy = [...prev];
                                copy[index] = { ...copy[index], name: val };
                                return copy;
                              });
                            }}
                            placeholder={`Nome da Aula ${item.lessonNumber}`}
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-100 text-xs"
                          />
                        </div>
                        <div className="sm:col-span-5">
                          <label className="block text-[10px] text-slate-400 mb-0.5">Título da Aula</label>
                          <input
                            type="text"
                            maxLength={150}
                            value={item.title || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPlanLessonsData(prev => {
                                const copy = [...prev];
                                copy[index] = { ...copy[index], title: val };
                                return copy;
                              });
                            }}
                            placeholder="Título da aula"
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-100 text-xs"
                          />
                        </div>
                      </div>

                      <div className="font-bold text-slate-300 text-[11px]">
                        Munição da Aula {item.lessonNumber}
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-400 mb-0.5">Tiros por Aluno</label>
                        <input
                          type="number"
                          value={item.shotsPerStudent}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setPlanLessonsData(prev => {
                              const copy = [...prev];
                              copy[index] = { ...copy[index], shotsPerStudent: val };
                              return copy;
                            });
                          }}
                          min={0}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-100 font-mono font-bold text-amber-400"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-400 mb-0.5">Calibre</label>
                        <select
                          value={item.caliberName}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPlanLessonsData(prev => {
                              const copy = [...prev];
                              copy[index] = { ...copy[index], caliberName: val };
                              return copy;
                            });
                          }}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-100 font-mono text-[11px]"
                        >
                          {calibers.length > 0 ? (
                            calibers.map(c => (
                              <option key={c.id} value={c.name}>{formatCaliberDisplay(c)}</option>
                            ))
                          ) : (
                            <>
                              <option value="9x19mm">9x19mm</option>
                              <option value=".40 S&W">.40 S&W</option>
                              <option value="5,56x45mm">5,56x45mm</option>
                              <option value=".12">.12</option>
                              <option value=".38 SPL">.38 SPL</option>
                              <option value=".380 ACP">.380 ACP</option>
                            </>
                          )}
                          {ammoStocks.map(s => {
                            const cal = calibers.find(c => c.id === s.caliberId || c.name.toLowerCase() === (s.caliber || '').toLowerCase());
                            const label = formatCaliberDisplay({
                              name: s.caliber || cal?.name,
                              tipo: s.tipoMunicao || cal?.tipo,
                              peso: s.pesoMunicao || cal?.peso
                            });
                            return (
                              <option key={s.id} value={s.caliber}>{label || s.caliber}</option>
                            );
                          })}
                          {item.caliberName &&
                            !calibers.some(c => c.name === item.caliberName) &&
                            !ammoStocks.some(s => s.caliber === item.caliberName) && (
                              <option value={item.caliberName}>{item.caliberName}</option>
                            )}
                        </select>
                      </div>

                      <div className="col-span-1 sm:col-span-3 pt-1 border-t border-slate-800 flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">Munições adicionais para Professor:</span>
                        <div className="flex items-center space-x-2">
                          <input
                            type="number"
                            value={item.instructorShots}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setPlanLessonsData(prev => {
                                const copy = [...prev];
                                copy[index] = { ...copy[index], instructorShots: val };
                                return copy;
                              });
                            }}
                            min={0}
                            className="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2 py-0.5 text-slate-100 font-mono font-bold text-emerald-400 text-right"
                          />
                          <span className="text-slate-400 font-mono">un</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowPlanModal(false)}
                  className="px-4 py-2 text-slate-400 hover:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-amber-500 text-slate-950 font-bold px-4 py-2 rounded-xl shadow"
                >
                  Salvar Plano de Aula
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. Modal Class Edit/Add */}
      {showClassModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl space-y-4 my-auto">
            <h3 className="text-base font-bold text-slate-100 border-b border-slate-800 pb-2">
              {editingClass ? `Editar Turma (${classModalCourseType})` : `Nova Turma - ${classModalCourseType}`}
            </h3>
            <form onSubmit={handleSaveClass} className="space-y-4 text-xs">
              {/* 1. Primeiro Momento: Turma do Calendário de Aulas (Formação) */}
              {classModalCourseType === 'Formação' && (
                <div className="bg-slate-950/90 border border-amber-500/50 rounded-xl p-3.5 space-y-2 shadow-inner">
                  <label className="block text-amber-400 font-bold text-xs flex items-center space-x-1.5">
                    <Calendar className="w-4 h-4 text-amber-400" />
                    <span>1. Turma do Calendário de Aulas (turma_calendario) *</span>
                  </label>
                  <select
                    value={selectedCalendarTurma}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedCalendarTurma(val);
                      if (val) {
                        const parsed = parseTurmaCalendarCode(val);
                        setClassCareer(parsed.career);
                        setClassTurmaNum(parsed.turmaNumber);
                      }
                    }}
                    className="w-full bg-slate-900 border border-amber-500/40 rounded-xl px-3 py-2 text-slate-100 font-semibold text-xs focus:border-amber-400 focus:outline-none"
                  >
                    <option value="">-- Selecione uma Turma do Calendário de Aulas --</option>
                    {availableCalendarTurmas.map(tCode => {
                      const count = calendarRecords.filter(r => formatTurmaCode(r.turma_calendario) === tCode).length;
                      return (
                        <option key={tCode} value={tCode}>
                          Turma {tCode} ({count} aula{count === 1 ? '' : 's'} no horário/calendário)
                        </option>
                      );
                    })}
                  </select>

                  {selectedCalendarTurma ? (() => {
                    const matchingCalRecords = calendarRecords.filter(r => formatTurmaCode(r.turma_calendario) === selectedCalendarTurma && r.data_calendario);
                    const sortedDates = matchingCalRecords.map(r => r.data_calendario).sort();
                    const firstDate = sortedDates[0];
                    const lastDate = sortedDates[sortedDates.length - 1];
                    const fmtDate = (dStr: string) => {
                      if (!dStr) return '';
                      const [y, m, d] = dStr.split('-');
                      return `${d}/${m}/${y}`;
                    };
                    return (
                      <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-2.5 text-xs text-amber-200 space-y-1 mt-1">
                        <div className="flex items-center justify-between font-semibold text-[11px]">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-amber-400" />
                            Informações Herdadas do Calendário:
                          </span>
                          <span className="bg-amber-500/20 text-amber-300 font-mono px-2 py-0.5 rounded text-[10px] font-bold">
                            {getCareerAbbr(classCareer)} {classTurmaNum}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-300">
                          Carreira identificada: <strong className="text-amber-300">{classCareer} ({getCareerAbbr(classCareer)})</strong>
                        </div>
                        {sortedDates.length > 0 && (
                          <div className="font-mono text-amber-300 font-bold text-[10px] pt-1 border-t border-amber-500/20 flex justify-between">
                            <span>1ª Aula: {fmtDate(firstDate)}</span>
                            <span>Última Aula: {fmtDate(lastDate)}</span>
                          </div>
                        )}
                      </div>
                    );
                  })() : (
                    <p className="text-[10px] text-slate-400">
                      Ao selecionar a turma do calendário, o código e a carreira (DL, IP, EP, PC, ML) serão definidos automaticamente.
                    </p>
                  )}
                </div>
              )}

              {/* 2. Curso de Formação Vinculado */}
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  2. Curso de {classModalCourseType} Vinculado *
                </label>
                <select
                  value={classCourseId}
                  onChange={(e) => setClassCourseId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 font-medium"
                  required
                >
                  <option value="">-- Selecione o Curso de {classModalCourseType} --</option>
                  {academyCourses
                    .filter(c => c.type === classModalCourseType)
                    .map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                </select>
                {academyCourses.filter(c => c.type === classModalCourseType).length === 0 && (
                  <p className="text-[11px] text-amber-400 mt-1">
                    Nenhum curso do tipo "{classModalCourseType}" cadastrado. Crie um curso de {classModalCourseType} no catálogo.
                  </p>
                )}
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowClassModal(false)}
                  className="px-4 py-2 text-slate-400 hover:text-slate-200 text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs transition shadow"
                >
                  Salvar Turma
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4.5 Modal Alunos da Turma */}
      {selectedStudentsClass && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-4xl shadow-2xl space-y-5 my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2.5 text-amber-400">
                <Users className="w-5 h-5" />
                <h3 className="text-base font-bold text-slate-100">
                  Gestão de Alunos da Turma - <span className="text-amber-400">{selectedStudentsClass.code || selectedStudentsClass.name}</span>
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedStudentsClass(null);
                  setEditingStudent(null);
                  setTransferTargetStudent(null);
                  setSelectedStudentForLessons(null);
                }}
                className="text-slate-400 hover:text-slate-200 text-sm font-bold p-1 rounded-lg hover:bg-slate-800 transition"
              >
                ✕
              </button>
            </div>

            {/* Header info card */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-950/80 p-3.5 rounded-xl border border-slate-800 text-xs">
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">Código da Turma</span>
                <span className="font-bold text-amber-400 font-mono text-sm">{selectedStudentsClass.code || selectedStudentsClass.name}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">Código do Curso</span>
                <span className="font-semibold text-slate-200 font-mono">
                  {(() => {
                    const linkedC = academyCourses.find(c => c.id === selectedStudentsClass.courseId || c.name === selectedStudentsClass.courseName);
                    return linkedC?.code ? linkedC.code : (selectedStudentsClass.courseId || selectedStudentsClass.courseName);
                  })()}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">Professor Responsável</span>
                <span className="text-emerald-400 font-semibold">{getTeacherDisplayName(selectedStudentsClass)}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">Total de Alunos</span>
                <span className="font-bold text-emerald-400 text-sm">{classStudents.length} cadastrados</span>
              </div>
            </div>

            {/* Cadastro de Alunos Section */}
            <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-800/80 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800/60 pb-2">
                <h4 className="text-xs font-bold text-slate-200 flex items-center space-x-1.5">
                  <Plus className="w-4 h-4 text-amber-400" />
                  <span>Cadastrar Novos Alunos</span>
                </h4>
                <div className="flex items-center space-x-1 bg-slate-900 p-1 rounded-lg border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setAddStudentMode('batch')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition ${addStudentMode === 'batch' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-slate-200'}`}
                  >
                    Em Bloco (Lote)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddStudentMode('single')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition ${addStudentMode === 'single' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-slate-200'}`}
                  >
                    Individual
                  </button>
                </div>
              </div>

              {addStudentMode === 'batch' ? (
                <div className="space-y-2">
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Insira os nomes dos alunos (um por linha):
                  </label>
                  <textarea
                    rows={4}
                    value={newStudentBatchText}
                    onChange={(e) => setNewStudentBatchText(e.target.value)}
                    placeholder={'Carlos Silva\nMariana Santos\nPedro Henrique'}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs text-slate-100 placeholder-slate-600 focus:border-amber-500 focus:outline-none font-mono"
                  />
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] text-slate-400 italic">
                      * Cada quebra de linha criará um novo aluno vinculado a esta turma.
                    </p>
                    <button
                      type="button"
                      onClick={handleAddStudents}
                      disabled={savingStudent || !newStudentBatchText.trim()}
                      className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-4 py-2 rounded-xl transition shadow flex items-center space-x-1 disabled:opacity-50"
                    >
                      {savingStudent ? 'Cadastrando...' : 'Cadastrar Bloco de Alunos'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Nome do Aluno *
                    </label>
                    <input
                      type="text"
                      value={newStudentName}
                      onChange={(e) => setNewStudentName(e.target.value)}
                      placeholder="Nome completo do aluno"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      MASP (Opcional)
                    </label>
                    <input
                      type="text"
                      value={newStudentMasp}
                      onChange={(e) => setNewStudentMasp(e.target.value)}
                      placeholder="Ex: 1234567"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <div className="md:col-span-3 flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleAddStudents}
                      disabled={savingStudent || !newStudentName.trim()}
                      className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-4 py-2 rounded-xl transition shadow disabled:opacity-50"
                    >
                      {savingStudent ? 'Cadastrando...' : 'Cadastrar Aluno'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Lista de Alunos Registrados */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-200 flex items-center justify-between">
                <span>Alunos Cadastrados na Turma ({classStudents.length})</span>
                {loadingStudents && <span className="text-[10px] text-amber-400 animate-pulse">Carregando alunos...</span>}
              </h4>

              {classStudents.length === 0 ? (
                <div className="bg-slate-950/40 border border-slate-800 rounded-xl p-8 text-center text-slate-500 text-xs">
                  Nenhum aluno cadastrado nesta turma ainda. Utilize o formulário acima para adicionar alunos.
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto border border-slate-800 rounded-xl divide-y divide-slate-800/60 bg-slate-950/40">
                  {classStudents.map((stu, idx) => (
                    <div key={stu.id} className="p-3 flex flex-col md:flex-row md:items-center justify-between gap-2 hover:bg-slate-800/30 transition text-xs">
                      <div className="flex items-center space-x-3">
                        <span className="w-6 h-6 rounded-full bg-slate-800 text-amber-400 flex items-center justify-center font-bold text-[10px]">
                          {idx + 1}
                        </span>
                        <div>
                          <p className="font-bold text-slate-100 text-sm">{stu.nomeAluno}</p>
                          <div className="flex items-center space-x-2 text-[10px] text-slate-400 mt-0.5">
                            {stu.maspAluno && <span>MASP: {formatMasp(stu.maspAluno)}</span>}
                            <span>• Situação: <strong className="text-emerald-400">{stu.situacaoAluno || 'Ativo'}</strong></span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center space-x-2 self-end md:self-auto">
                        {/* Botão Transferir Aluno */}
                        <button
                          type="button"
                          onClick={() => handleOpenTransferModal(stu)}
                          className="bg-amber-950/80 hover:bg-amber-900 border border-amber-700/60 text-amber-300 px-2.5 py-1 rounded-lg font-semibold text-[11px] flex items-center space-x-1 transition"
                          title="Mudar aluno de turma"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5 text-amber-400" />
                          <span>Mudar de Turma</span>
                        </button>

                        {/* Editar Dados */}
                        <button
                          type="button"
                          onClick={() => handleOpenEditStudent(stu)}
                          className="text-slate-400 hover:text-amber-400 p-1 rounded-lg hover:bg-slate-800 transition"
                          title="Editar Dados do Aluno"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        {/* Excluir Aluno */}
                        <button
                          type="button"
                          onClick={() => handleDeleteStudent(stu.id)}
                          className="text-slate-400 hover:text-rose-400 p-1 rounded-lg hover:bg-slate-800 transition"
                          title="Excluir Aluno"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setSelectedStudentsClass(null)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs px-5 py-2 rounded-xl transition"
              >
                Concluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Modal: Editar Dados do Aluno */}
      {editingStudent && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-[60] overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl space-y-4 my-auto">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h4 className="text-sm font-bold text-slate-100 flex items-center space-x-2">
                <Edit2 className="w-4 h-4 text-amber-400" />
                <span>Editar Aluno - {editingStudent.nomeAluno}</span>
              </h4>
              <button onClick={() => setEditingStudent(null)} className="text-slate-400 hover:text-slate-200">✕</button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Nome do Aluno</label>
                <input
                  type="text"
                  value={editStudentNome}
                  onChange={(e) => setEditStudentNome(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">MASP</label>
                  <input
                    type="text"
                    value={editStudentMasp}
                    onChange={(e) => setEditStudentMasp(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Situação</label>
                  <select
                    value={editStudentSituacao}
                    onChange={(e) => setEditStudentSituacao(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                  >
                    <option value="Ativo">Ativo</option>
                    <option value="Transferido">Transferido</option>
                    <option value="Desligado">Desligado</option>
                    <option value="Concluído">Concluído</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="px-4 py-2 text-xs text-slate-400 hover:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveEditStudent}
                disabled={savingStudent}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-4 py-2 rounded-xl"
              >
                {savingStudent ? 'Salvando...' : 'Salvar Alterações'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Modal: Transferir Aluno de Turma */}
      {transferTargetStudent && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-[60] overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl space-y-4 my-auto">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h4 className="text-sm font-bold text-slate-100 flex items-center space-x-2 text-amber-400">
                <ArrowRightLeft className="w-4 h-4" />
                <span>Transferir Aluno de Turma</span>
              </h4>
              <button onClick={() => setTransferTargetStudent(null)} className="text-slate-400 hover:text-slate-200">✕</button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
                <p className="text-slate-400">Aluno:</p>
                <p className="text-sm font-bold text-slate-100">{transferTargetStudent.nomeAluno}</p>
                <p className="text-[11px] text-amber-400 mt-1">Turma Atual: {transferTargetStudent.turmaAluno}</p>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Selecione a Nova Turma de Destino *</label>
                <select
                  value={transferNewClassId}
                  onChange={(e) => setTransferNewClassId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-100 font-medium"
                >
                  <option value="">-- Selecione a Nova Turma --</option>
                  {courseClasses
                    .filter(c => c.id !== selectedStudentsClass?.id)
                    .map(c => (
                      <option key={c.id} value={c.id}>
                        Turma {c.code || `${c.careerAbbreviation}-${c.turmaNumber}`} - {c.career} ({c.subject})
                      </option>
                    ))}
                </select>
              </div>

              <div className="bg-amber-950/30 border border-amber-800/50 p-3 rounded-xl text-[11px] text-amber-200/90 leading-relaxed">
                * Ao transferir, o aluno herdará o código da nova turma, o código do curso e o nome do professor responsável da nova turma. <strong>Todas as aulas e notas já registradas serão mantidas.</strong>
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setTransferTargetStudent(null)}
                className="px-4 py-2 text-xs text-slate-400 hover:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleExecuteTransfer}
                disabled={transferringStudent || !transferNewClassId}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-4 py-2 rounded-xl disabled:opacity-50"
              >
                {transferringStudent ? 'Transferindo...' : 'Confirmar Transferência'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Modal: Gerenciar Aulas e Notas do Aluno */}
      {selectedStudentForLessons && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 z-[60] overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-3xl shadow-2xl space-y-5 my-8">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-indigo-400">
                <BookOpen className="w-5 h-5" />
                <h3 className="text-base font-bold text-slate-100">
                  Histórico de Aulas e Notas - <span className="text-indigo-400">{selectedStudentForLessons.nomeAluno}</span>
                </h3>
              </div>
              <button onClick={() => setSelectedStudentForLessons(null)} className="text-slate-400 hover:text-slate-200">✕</button>
            </div>

            {/* Form de Cadastro / Edição de Aula */}
            <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800 space-y-3">
              <h4 className="text-xs font-bold text-indigo-300 flex items-center justify-between">
                <span>{editingLesson ? 'Editar Registro de Aula / Nota' : 'Cadastrar Nova Aula / Nota'}</span>
                {editingLesson && (
                  <button type="button" onClick={resetLessonForm} className="text-[10px] text-slate-400 hover:text-slate-200 underline">
                    Cancelar Edição
                  </button>
                )}
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                <div className="md:col-span-2">
                  <label className="block text-slate-300 font-semibold mb-1">Nome da Aula *</label>
                  <input
                    type="text"
                    value={lessonFormName}
                    onChange={(e) => setLessonFormName(e.target.value)}
                    placeholder="Ex: Manejo de Pistola 9mm / Tirometro"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Nº da Aula</label>
                  <input
                    type="number"
                    min={1}
                    value={lessonFormNumber}
                    onChange={(e) => setLessonFormNumber(parseInt(e.target.value) || 1)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Nota do Aluno</label>
                  <input
                    type="text"
                    value={lessonFormGrade}
                    onChange={(e) => setLessonFormGrade(e.target.value)}
                    placeholder="Ex: 9.5 ou Aprovado"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-bold text-amber-400 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Data da Aula</label>
                  <input
                    type="date"
                    value={lessonFormDate}
                    onChange={(e) => setLessonFormDate(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Hora da Aula</label>
                  <input
                    type="time"
                    value={lessonFormTime}
                    onChange={(e) => setLessonFormTime(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-slate-300 font-semibold mb-1">Observação</label>
                  <input
                    type="text"
                    value={lessonFormObs}
                    onChange={(e) => setLessonFormObs(e.target.value)}
                    placeholder="Observações de desempenho ou presença"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div className="md:col-span-4">
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-slate-300 font-semibold">Conteúdo da Aula (Até 500 caracteres)</label>
                    <span className={`text-[10px] ${lessonFormContent.length > 500 ? 'text-rose-400 font-bold' : 'text-slate-400'}`}>
                      {lessonFormContent.length}/500 caracteres
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={lessonFormContent}
                    onChange={(e) => setLessonFormContent(e.target.value.slice(0, 500))}
                    placeholder="Descreva resumidamente o conteúdo ministrado na aula..."
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-slate-100 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={handleSaveLesson}
                  disabled={savingLesson || !lessonFormName.trim()}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs px-5 py-2 rounded-xl transition shadow disabled:opacity-50"
                >
                  {savingLesson ? 'Salvando...' : (editingLesson ? 'Atualizar Aula' : 'Salvar Aula / Nota')}
                </button>
              </div>
            </div>

            {/* Tabela de Aulas Ministradas */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-200">
                Aulas Registradas ({studentLessons.length})
              </h4>

              {loadingStudentLessons ? (
                <p className="text-xs text-amber-400 animate-pulse text-center py-4">Carregando histórico de aulas...</p>
              ) : studentLessons.length === 0 ? (
                <div className="bg-slate-950/40 border border-slate-800 rounded-xl p-6 text-center text-slate-500 text-xs">
                  Nenhuma aula registrada para este aluno ainda.
                </div>
              ) : (
                <div className="max-h-60 overflow-y-auto border border-slate-800 rounded-xl divide-y divide-slate-800/60 bg-slate-950/40">
                  {studentLessons.map((les) => (
                    <div key={les.id} className="p-3 flex items-start justify-between gap-3 hover:bg-slate-800/30 transition text-xs">
                      <div className="space-y-1 flex-1">
                        <div className="flex items-center space-x-2">
                          <span className="bg-indigo-950 border border-indigo-700 text-indigo-300 font-mono font-bold text-[10px] px-2 py-0.5 rounded-md">
                            Aula #{les.aulaNumeroAluno}
                          </span>
                          <span className="font-bold text-slate-100 text-sm">{les.aulaNomeAluno}</span>
                          {les.notaAluno && (
                            <span className="bg-amber-950 border border-amber-700/60 text-amber-300 font-bold px-2 py-0.5 rounded-md text-[11px]">
                              Nota: {les.notaAluno}
                            </span>
                          )}
                        </div>

                        {(les.aulaDataAluno || les.aulaHoraAluno) && (
                          <p className="text-[11px] text-slate-400">
                            Data/Hora: {les.aulaDataAluno || ''} {les.aulaHoraAluno ? `às ${les.aulaHoraAluno}` : ''}
                          </p>
                        )}

                        {les.aulaConteudoAluno && (
                          <p className="text-slate-300 bg-slate-900/80 p-2 rounded-lg border border-slate-800/80 text-[11px] leading-relaxed">
                            {les.aulaConteudoAluno}
                          </p>
                        )}

                        {les.observacaoAluno && (
                          <p className="text-[10px] text-slate-400 italic">
                            Obs: {les.observacaoAluno}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center space-x-1 pt-1">
                        <button
                          type="button"
                          onClick={() => handleEditLesson(les)}
                          className="text-slate-400 hover:text-indigo-400 p-1.5 rounded-lg hover:bg-slate-800"
                          title="Editar aula"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteLesson(les.id)}
                          className="text-slate-400 hover:text-rose-400 p-1.5 rounded-lg hover:bg-slate-800"
                          title="Excluir aula"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => setSelectedStudentForLessons(null)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs px-5 py-2 rounded-xl transition"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Modal Saída para Aula */}
      {showMovementModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-xl shadow-2xl my-8 space-y-4">
            <h3 className="text-base font-bold text-slate-100 border-b border-slate-800 pb-2 flex items-center space-x-2 text-amber-400">
              <ArrowRightLeft className="w-5 h-5" />
              <span>Lançamento de Saída (Aula CFTP)</span>
            </h3>

            <form onSubmit={handleExecuteSaida} className="space-y-4 text-xs">
              
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Selecione a Turma</label>
                <select
                  value={movClassId}
                  onChange={(e) => {
                    const cId = e.target.value;
                    setMovClassId(cId);
                    const selectedC = courseClasses.find(c => c.id === cId);
                    if (selectedC) {
                      const primaryTeacher = selectedC.teacherUserId || (selectedC.teacherUserIds && selectedC.teacherUserIds[0]) || '';
                      if (primaryTeacher) {
                        setMovTeacherUserId(primaryTeacher);
                        setMovRecipientType('inside');
                      } else if (selectedC.teacherName) {
                        setMovTeacherNameOutside(selectedC.teacherName);
                        setMovRecipientType('outside');
                      }

                      if (movPlanId) {
                        const selP = lessonPlans.find(p => p.id === movPlanId);
                        const lessonItem = selP?.lessonsData?.find(l => l.lessonNumber === movLessonNumber) || selP?.lessonsData?.[0];
                        if (lessonItem) {
                          const baseSum = (lessonItem.shotsPerStudent * selectedC.studentCount) + lessonItem.instructorShots;
                          const newQty = Math.round(baseSum * 1.10);
                          setMovAmmoItems(prev => prev.length > 0 ? [{ ...prev[0], quantity: newQty }, ...prev.slice(1)] : prev);
                        }
                      }
                    }
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100"
                  required
                >
                  {courseClasses.map(c => (
                    <option key={c.id} value={c.id}>
                      Turma: {c.code || c.name} - Curso: {c.courseName} • Prof: {getTeacherDisplayName(c)} (Carreira: {c.career} - {c.subject}) • {c.studentCount} alunos
                    </option>
                  ))}
                </select>

                {(() => {
                  const selectedC = courseClasses.find(c => c.id === movClassId);
                  if (!selectedC) return null;
                  return (
                    <div className="bg-slate-950 p-3 rounded-xl border border-amber-500/30 text-xs space-y-1 font-mono mt-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400 font-sans font-semibold">TURMA E CURSO:</span>
                        <span className="font-extrabold text-amber-400 text-sm bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30">
                          Turma {selectedC.code || selectedC.name} - {selectedC.courseName}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400 font-sans font-semibold">PROFESSOR RESPONSÁVEL:</span>
                        <span className="font-bold text-emerald-400">Prof. {getTeacherDisplayName(selectedC)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400 font-sans font-semibold">CURSO / CARREIRA:</span>
                        <span className="text-slate-200">{selectedC.courseName} (Carreira: {selectedC.career})</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400 font-sans font-semibold">DISCIPLINA:</span>
                        <span className="text-amber-300 font-bold">{selectedC.subject} ({selectedC.studentCount} alunos)</span>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Plano de Aula Dropdown (Somente Curso de Formação) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1 flex items-center justify-between">
                    <span>Plano de Aula</span>
                    <span className="text-[10px] text-amber-400 font-normal">Somente Curso de Formação</span>
                  </label>
                  <select
                    value={movPlanId}
                    onChange={(e) => {
                      const pId = e.target.value;
                      setMovPlanId(pId);
                      const selP = lessonPlans.find(p => p.id === pId);
                      if (selP && selP.lessonsData && selP.lessonsData.length > 0) {
                        const firstLesson = selP.lessonsData[0];
                        setMovLessonNumber(firstLesson.lessonNumber);
                        const selectedC = courseClasses.find(c => c.id === movClassId);
                        const stCount = selectedC ? selectedC.studentCount : 20;
                        const baseSum = (firstLesson.shotsPerStudent * stCount) + firstLesson.instructorShots;
                        const newQty = Math.round(baseSum * 1.10);
                        setMovAmmoItems(prev => prev.length > 0 ? [{ ...prev[0], quantity: newQty }, ...prev.slice(1)] : prev);
                      }
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 font-semibold"
                  >
                    <option value="">-- Sem Plano de Aula --</option>
                    {lessonPlans
                      .filter(p => (p.type || '').toLowerCase().includes('formação'))
                      .map(p => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.career} - {p.year})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Número da Aula</label>
                  <select
                    value={movLessonNumber}
                    onChange={(e) => {
                      const lNum = Number(e.target.value);
                      setMovLessonNumber(lNum);
                      const selP = lessonPlans.find(p => p.id === movPlanId);
                      const lessonItem = selP?.lessonsData?.find(l => l.lessonNumber === lNum);
                      if (lessonItem) {
                        const selectedC = courseClasses.find(c => c.id === movClassId);
                        const stCount = selectedC ? selectedC.studentCount : 20;
                        const baseSum = (lessonItem.shotsPerStudent * stCount) + lessonItem.instructorShots;
                        const newQty = Math.round(baseSum * 1.10);
                        setMovAmmoItems(prev => prev.length > 0 ? [{ ...prev[0], quantity: newQty }, ...prev.slice(1)] : prev);
                      }
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 font-mono"
                    disabled={!movPlanId}
                  >
                    {(() => {
                      const selP = lessonPlans.find(p => p.id === movPlanId);
                      if (!selP || !selP.lessonsData) return <option value={1}>Aula 1</option>;
                      return selP.lessonsData.map(l => (
                        <option key={l.lessonNumber} value={l.lessonNumber}>
                          Aula {l.lessonNumber} ({l.shotsPerStudent} t/aluno, Cal: {l.caliberName})
                        </option>
                      ));
                    })()}
                  </select>
                </div>
              </div>

              {/* Seleção de Caixas de Armas (Múltiplas Caixas) */}
              <div>
                <label className="block text-slate-300 font-semibold mb-1 flex items-center justify-between text-xs">
                  <span>Caixas de Armas para Aula (Múltiplas Seleções)</span>
                  <span className="text-[10px] text-amber-400 font-mono">{movSelectedBoxIds.length} selecionada(s)</span>
                </label>
                <div className="max-h-36 overflow-y-auto space-y-1 bg-slate-950 border border-slate-800 p-2 rounded-xl">
                  {weaponBoxes.length === 0 ? (
                    <div className="text-slate-500 italic text-xs text-center p-2">Nenhuma caixa cadastrada.</div>
                  ) : (
                    weaponBoxes.map(b => {
                      const isChecked = movSelectedBoxIds.includes(b.id);
                      return (
                        <label key={b.id} className="flex items-center space-x-2 p-1.5 hover:bg-slate-900 rounded cursor-pointer font-mono text-xs">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setMovSelectedBoxIds(prev => [...prev, b.id]);
                              } else {
                                setMovSelectedBoxIds(prev => prev.filter(id => id !== b.id));
                              }
                            }}
                            className="rounded text-amber-500 focus:ring-0"
                          />
                          <span className="text-slate-200 font-bold">{b.name}</span>
                          <span className="text-amber-400 font-normal">({b.weaponIds?.length || 0} armas)</span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Seleção do Estoque: Múltiplos Calibres e Cofres MEAF */}
              <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 space-y-3">
                <div className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center justify-between border-b border-slate-800/80 pb-2">
                  <span>Estoque e Calibres de Munição ({movAmmoItems.length} calibre(s))</span>
                  <button
                    type="button"
                    onClick={() => {
                      const meafVaults = vaultSpaces.filter(v => {
                        if (v.unitId === 'unit-acad-meaf') return true;
                        const linkedUnit = units.find(u => u.id === v.unitId);
                        if (linkedUnit && (linkedUnit.name.toUpperCase().includes('MEAF') || linkedUnit.code?.toUpperCase().includes('MEAF'))) return true;
                        if (v.name?.toUpperCase().includes('MEAF') || v.code?.toUpperCase().includes('MEAF')) return true;
                        return false;
                      });
                      const displayVaults = meafVaults.length > 0 ? meafVaults : vaultSpaces;

                      setMovAmmoItems(prev => [
                        ...prev,
                        {
                          id: Date.now().toString(),
                          caliberId: calibers[0]?.id || '',
                          vaultSpaceId: displayVaults[0]?.id || '',
                          quantity: 0
                        }
                      ]);
                    }}
                    className="text-[10px] text-amber-400 hover:text-amber-300 font-bold bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 px-2 py-1 rounded transition flex items-center space-x-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>+ Adicionar Outro Calibre</span>
                  </button>
                </div>

                {(() => {
                  const meafVaults = vaultSpaces.filter(v => {
                    if (v.unitId === 'unit-acad-meaf') return true;
                    const linkedUnit = units.find(u => u.id === v.unitId);
                    if (linkedUnit && (linkedUnit.name.toUpperCase().includes('MEAF') || linkedUnit.code?.toUpperCase().includes('MEAF'))) return true;
                    if (v.name?.toUpperCase().includes('MEAF') || v.code?.toUpperCase().includes('MEAF')) return true;
                    return false;
                  });
                  const displayVaults = meafVaults.length > 0 ? meafVaults : vaultSpaces;

                  return movAmmoItems.map((item, idx) => {
                    const selCal = calibers.find(c => c.id === item.caliberId || c.name === item.caliberId);
                    const calName = selCal ? selCal.name : item.caliberId;

                    const matchStock = ammoStocks.find(a =>
                      (a.vaultSpaceId === item.vaultSpaceId) &&
                      (a.caliberId === item.caliberId || (calName && a.caliber && a.caliber.toLowerCase() === calName.toLowerCase()))
                    );
                    const stockAvail = matchStock ? matchStock.quantity : 0;

                    return (
                      <div key={item.id || idx} className="p-3 bg-slate-900/90 rounded-xl border border-slate-800 space-y-2.5 relative">
                        {movAmmoItems.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setMovAmmoItems(prev => prev.filter(i => i.id !== item.id))}
                            className="absolute top-2 right-2 text-red-400 hover:text-red-300 p-1 rounded hover:bg-slate-800 transition"
                            title="Remover este calibre"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-slate-300 font-semibold mb-1 text-[11px]">
                              Calibre da Munição
                            </label>
                            <select
                              value={item.caliberId}
                              onChange={(e) => {
                                const val = e.target.value;
                                const updatedCal = calibers.find(c => c.id === val || c.name === val);
                                const cName = updatedCal ? updatedCal.name : val;
                                const matchingS = ammoStocks.find(a =>
                                  a.caliberId === val || (cName && a.caliber && a.caliber.toLowerCase() === cName.toLowerCase())
                                );
                                setMovAmmoItems(prev => prev.map(i => i.id === item.id ? {
                                  ...i,
                                  caliberId: val,
                                  vaultSpaceId: matchingS?.vaultSpaceId || i.vaultSpaceId
                                } : i));
                              }}
                              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-100 font-mono focus:border-amber-500 focus:outline-none"
                            >
                              <option value="">-- Selecione o Calibre --</option>
                              {calibers.map(c => (
                                <option key={c.id} value={c.id}>{formatCaliberDisplay(c)}</option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-slate-300 font-semibold mb-1 text-[11px]">
                              Nome do Cofre (Unidade MEAF)
                            </label>
                            <select
                              value={item.vaultSpaceId}
                              onChange={(e) => {
                                const vId = e.target.value;
                                setMovAmmoItems(prev => prev.map(i => i.id === item.id ? { ...i, vaultSpaceId: vId } : i));
                              }}
                              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-100 font-mono focus:border-amber-500 focus:outline-none"
                            >
                              <option value="">-- Selecione o Cofre MEAF --</option>
                              {displayVaults.map(v => (
                                <option key={v.id} value={v.id}>
                                  {v.name || v.code || v.location || 'Cofre MEAF'}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-1 border-t border-slate-800/60 font-mono text-xs">
                          <span className="text-slate-400">
                            Saldo no Cofre: <strong className={stockAvail >= item.quantity ? 'text-emerald-400' : 'text-red-400'}>{stockAvail} un</strong>
                          </span>
                          <div className="flex items-center space-x-2">
                            <span className="text-slate-300 font-semibold font-sans text-[11px]">Qtd. Fornecida:</span>
                            <input
                              type="number"
                              value={item.quantity}
                              onChange={(e) => {
                                const q = Number(e.target.value);
                                setMovAmmoItems(prev => prev.map(i => i.id === item.id ? { ...i, quantity: q } : i));
                              }}
                              min={0}
                              className="w-24 bg-slate-950 border border-amber-500/50 rounded-lg px-2 py-1 text-slate-100 font-bold text-amber-400 text-xs text-right focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>

              {/* Responsible Officer / Recipient */}
              <div className="border border-slate-800 p-3.5 rounded-xl space-y-3 bg-slate-950/40">
                <label className="block text-amber-400 font-bold uppercase tracking-wider text-[11px]">
                  Policial Responsável pela Retirada
                </label>
                
                <div className="flex items-center space-x-4">
                  <label className="flex items-center space-x-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="recipientType"
                      checked={movRecipientType === 'inside'}
                      onChange={() => setMovRecipientType('inside')}
                      className="text-amber-500"
                    />
                    <span>Policial no Sistema</span>
                  </label>

                  <label className="flex items-center space-x-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="recipientType"
                      checked={movRecipientType === 'outside'}
                      onChange={() => setMovRecipientType('outside')}
                      className="text-amber-500"
                    />
                    <span className="text-amber-400 font-bold">Fora do Sistema</span>
                  </label>
                </div>

                {movRecipientType === 'inside' ? (
                  <select
                    value={movTeacherUserId}
                    onChange={(e) => setMovTeacherUserId(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100"
                  >
                    {users.map(u => (
                      <option key={u.id} value={u.id}>
                        {u.name} (MASP: {formatMasp(u.masp)}) {u.isTeacher ? '• Professor' : ''}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={movTeacherNameOutside}
                    onChange={(e) => setMovTeacherNameOutside(e.target.value)}
                    placeholder="Informe o nome completo do responsável fora do sistema"
                    className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3.5 py-2 text-slate-100 font-semibold"
                    required
                  />
                )}
              </div>

              {/* Observações até 500 chars */}
              <div>
                <label className="block text-slate-300 font-semibold mb-1 flex items-center justify-between">
                  <span>Observação na Saída de Munições / Armas</span>
                  <span className="text-[10px] text-slate-500 font-mono">{movNotes.length}/500</span>
                </label>
                <textarea
                  value={movNotes}
                  onChange={(e) => setMovNotes(e.target.value.slice(0, 500))}
                  placeholder="Descreva aqui informações adicionais referentes à aula..."
                  rows={3}
                  maxLength={500}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-slate-100 resize-none"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowMovementModal(false)}
                  className="px-4 py-2 text-slate-400 hover:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-amber-500 text-slate-950 font-bold px-4 py-2 rounded-xl shadow"
                >
                  Confirmar Saída e Gerar Recibo
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Editar Mapa de Aula */}
      {showEditMovModal && editingMovement && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl space-y-4 my-auto">
            <h3 className="text-base font-bold text-slate-100 border-b border-slate-800 pb-2 flex items-center justify-between">
              <div className="flex items-center space-x-2 text-amber-400">
                <Edit2 className="w-5 h-5" />
                <span>Editar Mapa de Aula</span>
              </div>
              <button
                type="button"
                onClick={() => setShowEditMovModal(false)}
                className="text-slate-400 hover:text-slate-200 font-bold text-lg"
              >
                &times;
              </button>
            </h3>

            <form onSubmit={handleExecuteEditMov} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Professor Responsável <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={editMovTeacherName}
                  onChange={(e) => setEditMovTeacherName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 focus:border-amber-500 focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    Plano de Aula
                  </label>
                  <input
                    type="text"
                    value={editMovLessonPlanName}
                    onChange={(e) => setEditMovLessonPlanName(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    Aula Nº
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={editMovLessonNumber}
                    onChange={(e) => setEditMovLessonNumber(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 font-mono font-bold focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Quantidade de Munição Fornecida
                </label>
                <input
                  type="number"
                  min={0}
                  value={editMovAmmoSupplied}
                  onChange={(e) => setEditMovAmmoSupplied(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 font-mono font-bold focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Observações / Ocorrências
                </label>
                <textarea
                  value={editMovNotes}
                  onChange={(e) => setEditMovNotes(e.target.value)}
                  rows={3}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 placeholder:text-slate-600 focus:border-amber-500 transition"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowEditMovModal(false)}
                  className="px-4 py-2 text-slate-400 hover:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-2 rounded-xl shadow transition flex items-center space-x-1.5"
                >
                  <Edit2 className="w-4 h-4" />
                  <span>Salvar Alterações</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Fechar Mapa / Devolução de Aula */}
      {showRetornoModal && retornoMovement && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-emerald-500/40 rounded-2xl p-4 sm:p-6 w-full max-w-lg shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto my-auto">
            <h3 className="text-base font-bold text-slate-100 border-b border-slate-800 pb-2 flex items-center justify-between">
              <div className="flex items-center space-x-2 text-emerald-400">
                <CheckCircle2 className="w-5 h-5" />
                <span>Fechamento do Mapa de Aula / Devolução</span>
              </div>
              <button
                type="button"
                onClick={() => setShowRetornoModal(false)}
                className="text-slate-400 hover:text-slate-200 font-bold text-lg"
              >
                &times;
              </button>
            </h3>

            <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 text-xs space-y-1.5">
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Turma / Aula:</span>
                <strong className="text-slate-100 font-semibold">{retornoMovement.className || retornoMovement.turmaCode} (Aula {retornoMovement.lessonNumber || 1})</strong>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Professor Responsável:</span>
                <span className="text-amber-400 font-bold">{retornoMovement.teacherName}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Munição Cautelada Inicialmente:</span>
                <strong className="text-amber-400 font-mono">{retornoMovement.ammoQuantity || retornoMovement.ammoSupplied} un ({retornoMovement.ammoCaliber || 'Padrão'})</strong>
              </div>
              {retornoMovement.weaponBoxName && (
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Caixa de Armamento:</span>
                  <span className="text-slate-200 font-medium">{retornoMovement.weaponBoxName}</span>
                </div>
              )}
            </div>

            <form onSubmit={handleExecuteRetorno} className="space-y-4 text-xs">
              {/* Caixas de Armas Fornecidas (Seleção de Caixas a Devolver) */}
              {(() => {
                const movBoxIds = (retornoMovement.boxId || retornoMovement.weaponBoxId || '').split(',').map(s => s.trim()).filter(Boolean);
                const matchedBoxes = weaponBoxes.filter(b => 
                  movBoxIds.includes(b.id) || (retornoMovement.boxName && retornoMovement.boxName.toLowerCase().includes(b.name.toLowerCase()))
                );

                return (
                  <div className="space-y-2 bg-slate-950/60 p-3.5 rounded-xl border border-slate-800">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-slate-200 font-bold text-xs">
                        Caixas de Armas Fornecidas (Selecione as caixas devolvidas)
                      </label>
                      <span className="text-[10px] text-amber-400 font-mono font-semibold">
                        {retornoSelectedBoxIds.length} / {matchedBoxes.length || 1} Selecionada(s)
                      </span>
                    </div>

                    {matchedBoxes.length > 0 ? (
                      <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                        {matchedBoxes.map((box) => {
                          const isSelected = retornoSelectedBoxIds.includes(box.id);
                          const boxWeapons = weapons.filter(w => box.weaponIds && box.weaponIds.includes(w.id));

                          return (
                            <div
                              key={box.id}
                              onClick={() => {
                                setRetornoSelectedBoxIds(prev =>
                                  prev.includes(box.id) ? prev.filter(id => id !== box.id) : [...prev, box.id]
                                );
                              }}
                              className={`p-3 rounded-xl border transition cursor-pointer ${
                                isSelected
                                  ? 'bg-emerald-950/30 border-emerald-500/50 text-slate-100'
                                  : 'bg-slate-900/50 border-slate-800 text-slate-400 hover:border-slate-700'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <div className="flex items-center space-x-2.5">
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => {}} // Controlled by parent container onClick
                                    className="w-4 h-4 rounded text-emerald-500 bg-slate-950 border-slate-700 focus:ring-emerald-500"
                                  />
                                  <div>
                                    <div className="font-bold text-slate-100 text-xs flex items-center space-x-2">
                                      <span>📦 {box.name}</span>
                                      <span className="text-[10px] bg-slate-800 text-amber-400 px-1.5 py-0.5 rounded font-mono">
                                        {boxWeapons.length} arma(s)
                                      </span>
                                    </div>
                                  </div>
                                </div>
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  isSelected 
                                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' 
                                    : 'bg-slate-800 text-slate-500'
                                }`}>
                                  {isSelected ? 'Devolvida ao Cofre' : 'Não Selecionada'}
                                </span>
                              </div>

                              {/* Conteúdo Detalhado da Caixa (Tipo, Marca, Calibre, Modelo, S/N) */}
                              {boxWeapons.length > 0 && (
                                <div className="mt-2.5 pt-2 border-t border-slate-800/80 text-[10px] font-mono space-y-1">
                                  <div className="text-slate-400 font-semibold flex justify-between items-center">
                                    <span>Conteúdo da Caixa:</span>
                                    <span className="text-[9px] text-slate-500 font-normal">Tipo • Marca • Calibre • Modelo • Nº de Série</span>
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                    {boxWeapons.map((w, wIdx) => (
                                      <div key={w.id || wIdx} className="bg-slate-950/80 p-1.5 rounded border border-slate-800/60 flex justify-between items-center text-slate-300">
                                        <span><strong>{w.type || 'Arma'}</strong> {w.manufacturer} {w.model} ({w.caliber})</span>
                                        <span className="text-amber-300 font-bold font-mono text-[9px] ml-1">S/N: {w.serialNumber}</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-slate-300 bg-slate-950 p-2.5 rounded-lg border border-slate-800 flex justify-between items-center">
                        <span>📦 {retornoMovement.weaponBoxName || retornoMovement.boxName || 'Caixa de Armas Padrão'}</span>
                        <span className="text-emerald-400 font-bold text-[10px] bg-emerald-500/10 px-2 py-0.5 rounded">
                          Resgatada
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Quantidade de Munições Entregues x Devolvidas x Utilizadas */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Munições Entregues
                  </label>
                  <div className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 font-mono text-base font-bold">
                    {retornoMovement.ammoQuantity || retornoMovement.ammoSupplied || 0} un
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1">
                    Calibre: {retornoMovement.ammoCaliber || 'Padrão'}
                  </p>
                </div>

                <div>
                  <label className="block text-emerald-400 font-semibold mb-1">
                    Munições Devolvidas
                  </label>
                  <input
                    type="number"
                    value={retornoAmmoReturned}
                    onChange={(e) => {
                      const ret = Math.max(0, Number(e.target.value));
                      const total = retornoMovement.ammoQuantity || retornoMovement.ammoSupplied || 0;
                      setRetornoAmmoReturned(ret);
                      setRetornoAmmoUsed(Math.max(0, total - ret));
                    }}
                    min={0}
                    max={retornoMovement.ammoQuantity || retornoMovement.ammoSupplied || 0}
                    className="w-full bg-slate-950 border border-emerald-500/50 rounded-xl px-3 py-2 text-emerald-400 font-mono text-base font-bold focus:border-emerald-400"
                    required
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    Retornam ao estoque do cofre
                  </p>
                </div>

                <div>
                  <label className="block text-amber-400 font-semibold mb-1">
                    Munições Utilizadas
                  </label>
                  <div className="w-full bg-slate-900 border border-amber-500/30 rounded-xl px-3 py-2 text-amber-400 font-mono text-base font-bold">
                    {retornoAmmoUsed} un
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">
                    Deflagradas na aula (Subtração)
                  </p>
                </div>
              </div>

              {/* Materiais Devolvidos */}
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Materiais e Armamentos Devolvidos <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={retornoMaterials}
                  onChange={(e) => setRetornoMaterials(e.target.value)}
                  placeholder="Ex: Caixas de armas, alvos, abafadores e óculos de proteção"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100"
                  required
                />
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  <button
                    type="button"
                    onClick={() => setRetornoMaterials('Caixas de armamento e acessórios devolvidos em perfeito estado')}
                    className="text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-300 px-2 py-0.5 rounded border border-slate-700"
                  >
                    + Tudo Conforme
                  </button>
                  <button
                    type="button"
                    onClick={() => setRetornoMaterials('Armas devolvidas ao cofre, caixas e carregadores conferidos')}
                    className="text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-300 px-2 py-0.5 rounded border border-slate-700"
                  >
                    + Armas Conferidas
                  </button>
                </div>
              </div>

              {/* Observações da Aula / Texto livre */}
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Observações / Ocorrências da Aula (Texto Livre)
                </label>
                <textarea
                  value={retornoNotes}
                  onChange={(e) => setRetornoNotes(e.target.value)}
                  rows={3}
                  placeholder="Informe aqui qualquer observação sobre a aula, pane em armamento, extravio de cartucho ou registro relevante..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100 placeholder:text-slate-600 focus:border-amber-500 transition"
                />
              </div>

              {/* Nome do Responsável */}
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Nome do Professor / Usuário Responsável pelo Fechamento</label>
                <input
                  type="text"
                  value={retornoUserName}
                  onChange={(e) => setRetornoUserName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-100"
                  required
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowRetornoModal(false)}
                  className="px-4 py-2 text-slate-400 hover:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-4 py-2 rounded-xl shadow transition flex items-center space-x-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Fechar Mapa de Aula</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Gerenciar Cursos de Habilitação Modal - Moved to CourseManagementModule */}
      {false && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl space-y-5 my-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center space-x-2 text-amber-400">
                <GraduationCap className="w-5 h-5 shrink-0" />
                <h3 className="text-base font-bold text-slate-100">Gerenciar Cursos de Habilitação em Armas</h3>
              </div>
              <button
                onClick={() => setShowManageCoursesModal(false)}
                className="text-slate-400 hover:text-slate-200 font-bold"
              >
                &times;
              </button>
            </div>

            <p className="text-xs text-slate-400">
              Cadastre e gerencie cursos de habilitação operacional com nome livre, seleção de tipos de armas, modelos de armamento e quantidade de tiros por aluno.
            </p>

            <TopLayerAlert type="success" message={qualModalSuccess} onClose={() => setQualModalSuccess('')} />
            <TopLayerAlert type="error" message={qualModalError} onClose={() => setQualModalError('')} />

            <form onSubmit={handleSaveQualCourse} className="bg-slate-950/80 p-4 rounded-xl border border-slate-800 space-y-4">
              <h4 className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                {editingQualCourse ? 'Editar Curso' : 'Cadastrar Novo Curso'}
              </h4>

              {/* Nome do Curso */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Nome do Curso (Buscar em Cursos de Habilitação)
                </label>
                <input
                  type="text"
                  list="manageQualCoursesDatalist"
                  value={qualCourseName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setQualCourseName(val);
                    const matched = qualCourses.find(c => c.name.toLowerCase() === val.trim().toLowerCase());
                    if (matched) {
                      if (matched.allowedWeaponTypes && matched.allowedWeaponTypes.length > 0) {
                        setQualSelectedWeaponTypes(matched.allowedWeaponTypes);
                      }
                      if (matched.allowedModels && matched.allowedModels.length > 0) {
                        setQualSelectedModels(matched.allowedModels);
                      }
                      if (matched.shotsPerWeaponType && Object.keys(matched.shotsPerWeaponType).length > 0) {
                        setQualShotsPerWeaponType(matched.shotsPerWeaponType);
                      } else if (matched.shotsPerStudent) {
                        const defaultWT = matched.allowedWeaponTypes?.[0] || 'Fuzil';
                        setQualShotsPerWeaponType({ [defaultWT]: matched.shotsPerStudent });
                      }
                    }
                  }}
                  placeholder="Ex: Operador de Fuzil / Habilitação em Fuzil e Pistola"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                  required
                />
                <datalist id="manageQualCoursesDatalist">
                  {qualCourses.map((qc) => (
                    <option key={qc.id} value={qc.name} />
                  ))}
                </datalist>
              </div>

              {/* Informações Herdadas */}
              {(() => {
                const matched = qualCourses.find(c => c.name.toLowerCase() === qualCourseName.trim().toLowerCase());
                if (!matched) return null;
                const totalShots = matched.shotsPerStudent || 
                  (matched.shotsPerWeaponType ? Object.values(matched.shotsPerWeaponType).reduce((a, b) => a + b, 0) : 50);
                return (
                  <div className="bg-amber-950/40 border border-amber-500/40 p-3 rounded-xl text-xs space-y-1">
                    <div className="font-bold text-amber-400 flex items-center space-x-1.5">
                      <GraduationCap className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>Dados do Curso Cadastrado Anteriores Herdados:</span>
                    </div>
                    <div className="text-slate-300">
                      <strong className="text-slate-100">Tipo de Arma:</strong> {matched.allowedWeaponTypes?.join(', ') || 'N/A'}
                    </div>
                    <div className="text-slate-300">
                      <strong className="text-slate-100">Quantidade de Tiros Herdada:</strong>{' '}
                      <span className="text-amber-400 font-mono font-bold">{totalShots} tiros por aluno</span>
                    </div>
                  </div>
                );
              })()}

              {/* Select List: Tipo de Arma (Pode selecionar mais de uma) */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Tipo de Arma (Select List de Armas Disponíveis)
                </label>
                <div className="flex flex-wrap gap-2">
                  {availableWeaponTypes.map((wt) => {
                    const isSelected = qualSelectedWeaponTypes.includes(wt.name);
                    return (
                      <button
                        type="button"
                        key={wt.id}
                        onClick={() => {
                          if (isSelected) {
                            setQualSelectedWeaponTypes(prev => prev.filter(t => t !== wt.name));
                            setQualShotsPerWeaponType(prev => {
                              const next = { ...prev };
                              delete next[wt.name];
                              return next;
                            });
                          } else {
                            setQualSelectedWeaponTypes(prev => [...prev, wt.name]);
                            setQualShotsPerWeaponType(prev => ({
                              ...prev,
                              [wt.name]: prev[wt.name] || 50
                            }));
                          }
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition flex items-center space-x-1 ${
                          isSelected
                            ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                            : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        <span>{wt.name}</span>
                        {isSelected && <CheckCircle2 className="w-3.5 h-3.5 ml-1 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Modelos Habilitados (Baseado nos Tipos Selecionados ou Todos) */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Modelos de Armas Habilitados no Curso
                </label>
                {(() => {
                  const relevantTypes = availableWeaponTypes.filter(
                    wt => qualSelectedWeaponTypes.length === 0 || qualSelectedWeaponTypes.includes(wt.name)
                  );
                  const allModels = Array.from(new Set(relevantTypes.flatMap(wt => wt.models)));

                  if (allModels.length === 0) {
                    return (
                      <p className="text-xs text-slate-500 italic">
                        Nenhum modelo cadastrado nos tipos selecionados em "Armas Disponíveis".
                      </p>
                    );
                  }

                  return (
                    <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2 bg-slate-900 border border-slate-800 rounded-xl">
                      {allModels.map((mdl) => {
                        const isMdlSelected = qualSelectedModels.includes(mdl);
                        return (
                          <button
                            type="button"
                            key={mdl}
                            onClick={() => {
                              if (isMdlSelected) {
                                setQualSelectedModels(prev => prev.filter(m => m !== mdl));
                              } else {
                                setQualSelectedModels(prev => [...prev, mdl]);
                              }
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition flex items-center ${
                              isMdlSelected
                                ? 'bg-amber-950 border-amber-500 text-amber-300 font-bold'
                                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            <span>{mdl}</span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* Quantidade de Tiros por Aluno por Tipo de Arma */}
              <div className="bg-slate-900/60 p-3.5 rounded-xl border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
                    Quantidade de Tiros por Aluno por Tipo de Arma
                  </label>
                  {qualSelectedWeaponTypes.length > 0 && (
                    <span className="text-xs text-amber-400 font-mono font-bold">
                      Total: {qualSelectedWeaponTypes.reduce((acc, t) => acc + (Number(qualShotsPerWeaponType[t]) || 0), 0)} tiros/aluno
                    </span>
                  )}
                </div>

                {qualSelectedWeaponTypes.length === 0 ? (
                  <div className="text-xs text-slate-500 italic p-2.5 bg-slate-950 rounded-xl border border-slate-800/80">
                    Selecione um ou mais tipos de arma acima para definir a quantidade de tiros de cada uma.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {qualSelectedWeaponTypes.map((wtName) => (
                      <div key={wtName} className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-1">
                        <label className="block text-xs font-bold text-amber-300">
                          Tiros de {wtName}
                        </label>
                        <div className="flex items-center space-x-2">
                          <input
                            type="number"
                            min="0"
                            value={qualShotsPerWeaponType[wtName] ?? 50}
                            onChange={(e) => {
                              const val = parseInt(e.target.value) || 0;
                              setQualShotsPerWeaponType(prev => ({ ...prev, [wtName]: val }));
                            }}
                            placeholder="Ex: 50"
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100 font-mono focus:border-amber-500 focus:outline-none"
                            required
                          />
                          <span className="text-xs text-slate-400 font-semibold">tiros</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Departamento do curso */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Departamento do curso
                </label>
                <input
                  type="text"
                  value="ACADEMIA DE POLICIA"
                  disabled
                  className="w-full bg-slate-900/60 border border-slate-800 text-amber-400 font-bold rounded-xl px-3.5 py-2 text-xs cursor-not-allowed"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2">
                {editingQualCourse && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingQualCourse(null);
                      setQualCourseName('');
                      setQualSelectedWeaponTypes([]);
                      setQualSelectedModels([]);
                    }}
                    className="px-3 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200"
                  >
                    Cancelar
                  </button>
                )}
                <button
                  type="submit"
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-4 py-2 rounded-xl shadow flex items-center space-x-1"
                >
                  <Plus className="w-4 h-4" />
                  <span>{editingQualCourse ? 'Atualizar Curso' : 'Cadastrar Curso'}</span>
                </button>
              </div>
            </form>

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowManageCoursesModal(false)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs px-5 py-2.5 rounded-xl"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmDeleteModal
        isOpen={!!deleteTarget}
        title="Confirmar Exclusão"
        message={`Deseja realmente excluir permanentemente "${deleteTarget?.name}"?`}
        onConfirm={confirmExecuteDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Receipt Modal */}
      {selectedReceiptMovement && (
        <AcademyReceiptModal
          movement={selectedReceiptMovement}
          onClose={() => setSelectedReceiptMovement(null)}
        />
      )}

      {/* Modal Adequação Inteligente do Estande de Tiro (CFTP) */}
      {adequacaoModalState && (
        <ModalAdequacaoEstandeCftp
          courseId={adequacaoModalState.courseId}
          courseLabel={adequacaoModalState.courseLabel}
          initialTab={adequacaoModalState.initialTab}
          initialResumo={adequacaoModalState.initialResumo}
          highlightCreationBanner={adequacaoModalState.highlightCreationBanner}
          onClose={() => setAdequacaoModalState(null)}
          onUpdated={() => onRefresh()}
        />
      )}

      {/* Modal Confirmação: Usuário com horas aulas anuais atingida (>=240h) */}
      {pendingTeam240Confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-red-500/60 rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-red-500/20 text-red-400 border border-red-500/40 shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-red-300">
                  Usuário com horas aulas anuais atingida
                </h3>
                <p className="text-xs text-slate-300 mt-1">
                  O(s) professor(es) abaixo já atingiram a marca de <strong>240 horas-aula anuais</strong>:
                </p>
              </div>
            </div>

            <div className="bg-red-950/40 border border-red-500/30 rounded-xl p-3 space-y-1 text-xs font-semibold text-red-200">
              {pendingTeam240Confirm.over240Names.map((nm, i) => (
                <div key={i}>• {nm}</div>
              ))}
            </div>

            {pendingTeam240Confirm.over220Suggestions.length > 0 && (
              <div className="bg-orange-950/40 border border-orange-500/30 rounded-xl p-3 space-y-1.5 text-xs text-orange-200">
                <div className="font-bold text-orange-300">
                  Sugestão de substituição (mesma portaria / numérica compatível):
                </div>
                {pendingTeam240Confirm.over220Suggestions.map((s, idx) => (
                  <div key={idx} className="text-[11px]">
                    <strong>{s.profName}</strong> (<span className={getAnnualHourColorClass(s.hours)}>{s.hours}h</span>):{' '}
                    {s.substitutes.length > 0 ? s.substitutes.join(', ') : 'Sem substituto abaixo de 220h disponível na portaria.'}
                  </div>
                ))}
              </div>
            )}

            <p className="text-xs text-slate-400">
              Deseja, mesmo assim, confirmar a movimentação e salvar esta equipe?
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setPendingTeam240Confirm(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 transition"
              >
                Cancelar e Revisar
              </button>
              <button
                type="button"
                disabled={teamSaving}
                onClick={() => executeSaveTeam(pendingTeam240Confirm.course)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-red-600 hover:bg-red-500 disabled:opacity-50 shadow transition"
              >
                {teamSaving ? 'Salvando...' : 'Sim, Confirmar Mesmo Assim'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
