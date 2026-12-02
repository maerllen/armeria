import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AvailableWeaponType,
  Caliber,
  CFTP_CAREERS_LIST,
  CftpLessonWeapon,
  Department,
  LessonEnvironment,
  LessonExamType,
  LessonExamShotSpec,
  LessonExamTimeRule,
  LessonPlan,
  LessonPlanItem,
  LessonPlanWeaponSpec,
  LessonRangeActivityType,
  Unit,
  User,
  Weapon,
  getSystemLogo
} from '../types';
import { storage } from '../services/storage';
import { buildStandardDocumentTitle, escapeHtmlText, printDocumentInPage } from '../utils/printHelper';
import { ModalImportarCronogramaPdf } from './ModalImportarCronogramaPdf';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Edit2,
  FileText,
  FileUp,
  GraduationCap,
  Lock,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Shield,
  Target,
  Trash2,
  X
} from 'lucide-react';

interface PlanoAulaCftpPanelProps {
  currentUser: User;
  weapons: Weapon[];
  availableWeaponTypes: AvailableWeaponType[];
  calibers: Caliber[];
  lessonPlans: LessonPlan[];
  departments: Department[];
  units: Unit[];
  onRefresh: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

type SubjectCode = 'MEAF' | 'TAP' | 'DP';

const SUBJECT_META: Record<SubjectCode, { sigla: SubjectCode; fullName: string }> = {
  MEAF: { sigla: 'MEAF', fullName: 'Manejo e Emprego de Armas de Fogo' },
  TAP: { sigla: 'TAP', fullName: 'Técnicas de Ações Policiais' },
  DP: { sigla: 'DP', fullName: 'Defesa Pessoal' }
};

const DEFAULT_WEAPON_TYPES = ['Pistola', 'Fuzil', 'Espingarda', 'Carabina', 'Submetralhadora', 'Revólver'];
const DEFAULT_CALIBERS = ['9x19mm', '.40S&W', '5,56x45mm', '7,62x51mm', '.12', '.38 SPL', '.380 ACP'];

interface SelectableWeaponOption {
  key: string;
  catalogId?: string;
  tipoArma: string;
  calibre: string;
  modelo: string;
  label: string;
  source: 'MEAF' | 'CATALOGO';
}

interface DraftExamShotSpec {
  notaMinima: string;
  notaMaxima: string;
  tempoSegundos: string;
  tempoRegra: LessonExamTimeRule;
}

interface DraftCftpLesson {
  lessonNumber: number;
  name: string;
  title: string;
  environment: LessonEnvironment;
  selectedWeapons: SelectableWeaponOption[];
  rangeActivityType: LessonRangeActivityType;
  shotsPerStudent: string;
  instructorShots: string;
  avaliacaoTipo: LessonExamType;
  notaMaximaProva: string;
  notaMinimaAprovacao: string;
  provaQtdTiros: string;
  provaTirosConfig: DraftExamShotSpec[];
  description: string;
}

function createEmptyExamShot(): DraftExamShotSpec {
  return {
    notaMinima: '0',
    notaMaxima: '',
    tempoSegundos: '',
    tempoRegra: 'ABAIXO'
  };
}

function getCurrentYearStr(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric' })
      .format(new Date())
      .slice(0, 4);
  } catch {
    return String(new Date().getFullYear());
  }
}

function extractPlanYearStr(plan: { year?: number; effectiveDate?: string | null }): string {
  const eff = String(plan.effectiveDate || '').trim();
  if (/^\d{4}$/.test(eff)) return eff;
  if (/^\d{4}-\d{2}-\d{2}/.test(eff)) return eff.slice(0, 4);
  if (plan.year && /^\d{4}$/.test(String(plan.year))) return String(plan.year);
  return getCurrentYearStr();
}

function extractPlanCareers(plan: { career?: string; careers?: string[] }): string[] {
  if (Array.isArray(plan.careers) && plan.careers.length > 0) {
    return Array.from(new Set(plan.careers.map(c => String(c || '').trim()).filter(Boolean)));
  }
  if (plan.career) {
    return Array.from(
      new Set(
        String(plan.career)
          .split(',')
          .map(s => s.trim())
          .filter(Boolean)
      )
    );
  }
  return [];
}

function normalizeMatchText(value?: string | null): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

function isAcadepolMeafUnit(unit: Unit, deptMap: Map<string, Department>): boolean {
  if (!unit) return false;
  if (String(unit.id || '').toLowerCase() === 'unit-acad-meaf') return true;
  const normUnit = normalizeMatchText(unit.name);
  const dept = unit.departmentId ? deptMap.get(unit.departmentId) : undefined;
  const normDept = normalizeMatchText(dept?.name);
  const normDeptCode = normalizeMatchText(dept?.code);

  const hasMeaf = /\bMEAF\b/.test(normUnit) || normUnit.includes('MEAF');
  const isAcademia =
    normUnit.includes('ACADEMIA') ||
    normUnit.includes('ACADEPOL') ||
    normDept.includes('ACADEMIA') ||
    normDept.includes('ACADEPOL') ||
    normDeptCode.includes('ACADEPOL');

  if (hasMeaf && isAcademia) return true;
  if (normUnit === 'MEAF') return true;
  return false;
}

function createEmptyLesson(lessonNumber: number): DraftCftpLesson {
  return {
    lessonNumber,
    name: '',
    title: '',
    environment: 'SALA_DE_AULA',
    selectedWeapons: [],
    rangeActivityType: 'MANEJO',
    shotsPerStudent: '',
    instructorShots: '',
    avaliacaoTipo: 'NENHUMA',
    notaMaximaProva: '',
    notaMinimaAprovacao: '',
    provaQtdTiros: '',
    provaTirosConfig: [],
    description: ''
  };
}

function buildWeaponLabel(tipo: string, modelo: string, calibre: string): string {
  return [tipo.trim(), modelo.trim(), calibre.trim()].filter(Boolean).join(' - ');
}

function normalizeSpecKey(tipo: string, modelo: string, calibre: string): string {
  const clean = (s: string) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, '')
      .trim();
  return `${clean(tipo)}|${clean(modelo)}|${clean(calibre)}`;
}

function getLessonWeaponLabels(lesson: LessonPlanItem): string[] {
  if (Array.isArray(lesson.weapons) && lesson.weapons.length > 0) {
    return lesson.weapons
      .map(w => w.label || buildWeaponLabel(w.weaponType || '', w.weaponModel || '', w.caliberName || ''))
      .filter(Boolean);
  }
  const single =
    lesson.weaponUsed ||
    buildWeaponLabel(lesson.weaponType || '', lesson.weaponModel || '', lesson.caliberName || '');
  return single ? [single] : [];
}

export const PlanoAulaCftpPanel: React.FC<PlanoAulaCftpPanelProps> = ({
  currentUser,
  weapons,
  availableWeaponTypes,
  calibers,
  lessonPlans,
  departments,
  units,
  onRefresh,
  onSuccess,
  onError
}) => {
  const formTopRef = useRef<HTMLDivElement | null>(null);

  const effectiveRole = currentUser.activeRole || currentUser.role;
  const assignedRoles = useMemo(
    () => [effectiveRole, currentUser.role, ...(currentUser.roles || [])].map(r => String(r || '').toLowerCase()),
    [effectiveRole, currentUser.role, currentUser.roles]
  );
  const isGeral = assignedRoles.includes('geral');

  const userLinkedSubject = useMemo<SubjectCode | null>(() => {
    const raw = String(currentUser.coordinatorSubject || currentUser.teacherSubject || '')
      .toUpperCase()
      .trim();
    if (raw === 'MEAF' || raw === 'TAP' || raw === 'DP') return raw;
    return null;
  }, [currentUser.coordinatorSubject, currentUser.teacherSubject]);

  const isSubjectLocked = !isGeral && Boolean(userLinkedSubject);
  const [selectedSubject, setSelectedSubject] = useState<SubjectCode>(userLinkedSubject || 'MEAF');
  const [pdfImportModalOpen, setPdfImportModalOpen] = useState(false);

  useEffect(() => {
    if (isSubjectLocked && userLinkedSubject && selectedSubject !== userLinkedSubject) {
      setSelectedSubject(userLinkedSubject);
    }
  }, [isSubjectLocked, userLinkedSubject, selectedSubject]);

  // Catálogo de armas cadastradas para planos de aula CFTP
  const [catalogWeapons, setCatalogWeapons] = useState<CftpLessonWeapon[]>([]);
  const [loadingWeapons, setLoadingWeapons] = useState(false);

  const loadCatalogWeapons = async () => {
    setLoadingWeapons(true);
    try {
      const list = await storage.getCftpLessonWeapons();
      setCatalogWeapons(list);
    } finally {
      setLoadingWeapons(false);
    }
  };

  useEffect(() => {
    loadCatalogWeapons();
  }, []);

  // Armas cadastradas na unidade "ACADEMIA DE POLICIA CIVIL, MEAF" (deduplicadas por Tipo - Modelo - Calibre)
  const acadepolMeafWeapons = useMemo<Weapon[]>(() => {
    const allSystemWeapons = storage.getAllWeapons();
    const sourceList = allSystemWeapons.length > 0 ? allSystemWeapons : weapons;
    const deptMap = new Map<string, Department>();
    departments.forEach(d => deptMap.set(d.id, d));

    const matchingUnitIds = new Set<string>(
      units.filter(u => isAcadepolMeafUnit(u, deptMap)).map(u => u.id)
    );

    if (matchingUnitIds.size === 0) return [];
    return sourceList.filter(w => Boolean(w.unitId && matchingUnitIds.has(w.unitId)));
  }, [weapons, units, departments]);

  // Lista deduplicada: apenas 1 de cada Tipo - Modelo - Calibre da unidade ACADEMIA DE POLICIA CIVIL, MEAF (+ catálogo auxiliar)
  const selectableWeapons = useMemo<SelectableWeaponOption[]>(() => {
    const seen = new Set<string>();
    const options: SelectableWeaponOption[] = [];

    for (const w of acadepolMeafWeapons) {
      const tipo = String(w.type || '').trim();
      const mod = String(w.model || '').trim();
      const cal = String(w.caliber || '').trim();
      if (!tipo && !mod) continue;
      const specKey = normalizeSpecKey(tipo, mod, cal);
      if (seen.has(specKey)) continue;
      seen.add(specKey);
      options.push({
        key: `meaf:${specKey}`,
        tipoArma: tipo,
        modelo: mod,
        calibre: cal,
        label: buildWeaponLabel(tipo, mod, cal),
        source: 'MEAF'
      });
    }

    for (const cw of catalogWeapons) {
      const tipo = String(cw.tipoArma || '').trim();
      const mod = String(cw.modelo || '').trim();
      const cal = String(cw.calibre || '').trim();
      if (!tipo && !mod) continue;
      const specKey = normalizeSpecKey(tipo, mod, cal);
      if (seen.has(specKey)) continue;
      seen.add(specKey);
      options.push({
        key: `catalog:${cw.id}`,
        catalogId: cw.id,
        tipoArma: tipo,
        modelo: mod,
        calibre: cal,
        label: buildWeaponLabel(tipo, mod, cal),
        source: 'CATALOGO'
      });
    }

    return options.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
  }, [acadepolMeafWeapons, catalogWeapons]);

  // Estado do formulário do Plano de Aula CFTP
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [effectiveYear, setEffectiveYear] = useState<string>(getCurrentYearStr());
  const [selectedCareers, setSelectedCareers] = useState<string[]>([]);
  const [lessonCount, setLessonCount] = useState<number>(1);
  const [lessons, setLessons] = useState<DraftCftpLesson[]>([createEmptyLesson(1)]);
  const [savingPlan, setSavingPlan] = useState(false);

  // Estado de visualização / exclusão na lista de planos salvos
  const [expandedPlanIds, setExpandedPlanIds] = useState<Record<string, boolean>>({});
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(null);
  const [deletingPlanId, setDeletingPlanId] = useState<string | null>(null);

  // Modal de Cadastro de Arma (Tipo de Arma, Calibre, Modelo)
  const [weaponModalOpen, setWeaponModalOpen] = useState(false);
  const [weaponModalTargetLessonIdx, setWeaponModalTargetLessonIdx] = useState<number | null>(null);
  const [newWeaponType, setNewWeaponType] = useState('');
  const [newWeaponCaliber, setNewWeaponCaliber] = useState('');
  const [newWeaponModel, setNewWeaponModel] = useState('');
  const [savingWeapon, setSavingWeapon] = useState(false);
  const [confirmDeleteWeaponId, setConfirmDeleteWeaponId] = useState<string | null>(null);

  const weaponTypeSuggestions = useMemo(() => {
    const set = new Set<string>(DEFAULT_WEAPON_TYPES);
    availableWeaponTypes.forEach(wt => {
      if (wt.name?.trim()) set.add(wt.name.trim());
    });
    weapons.forEach(w => {
      if (w.type?.trim()) set.add(w.type.trim());
    });
    catalogWeapons.forEach(cw => {
      if (cw.tipoArma?.trim()) set.add(cw.tipoArma.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [availableWeaponTypes, weapons, catalogWeapons]);

  const caliberSuggestions = useMemo(() => {
    const set = new Set<string>(DEFAULT_CALIBERS);
    calibers.forEach(c => {
      if (c.name?.trim()) set.add(c.name.trim());
    });
    weapons.forEach(w => {
      if (w.caliber?.trim()) set.add(w.caliber.trim());
    });
    catalogWeapons.forEach(cw => {
      if (cw.calibre?.trim()) set.add(cw.calibre.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [calibers, weapons, catalogWeapons]);

  const modelSuggestions = useMemo(() => {
    const set = new Set<string>();
    const normType = newWeaponType.trim().toLowerCase();
    availableWeaponTypes.forEach(wt => {
      if (!normType || wt.name.toLowerCase() === normType) {
        (wt.models || []).forEach(m => {
          if (m?.trim()) set.add(m.trim());
        });
      }
    });
    weapons.forEach(w => {
      if ((!normType || (w.type || '').toLowerCase() === normType) && w.model?.trim()) {
        set.add(w.model.trim());
      }
    });
    catalogWeapons.forEach(cw => {
      if ((!normType || cw.tipoArma.toLowerCase() === normType) && cw.modelo?.trim()) {
        set.add(cw.modelo.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [availableWeaponTypes, weapons, catalogWeapons, newWeaponType]);

  // Atualiza quantidade de aulas preservando os dados já preenchidos
  const handleLessonCountChange = (rawCount: number) => {
    const count = Math.max(1, Math.min(50, Math.trunc(rawCount) || 1));
    setLessonCount(count);
    setLessons(prev => {
      if (count === prev.length) return prev;
      if (count > prev.length) {
        const additions: DraftCftpLesson[] = [];
        for (let i = prev.length + 1; i <= count; i++) {
          additions.push(createEmptyLesson(i));
        }
        return [...prev, ...additions];
      }
      return prev.slice(0, count);
    });
  };

  const updateLessonField = <K extends keyof DraftCftpLesson>(
    index: number,
    field: K,
    value: DraftCftpLesson[K]
  ) => {
    setLessons(prev =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );
  };

  const handleExamShotCountChange = (lessonIdx: number, rawVal: string) => {
    const clean = rawVal.replace(/\D/g, '').slice(0, 3);
    const parsed = clean ? Math.min(100, Math.max(0, Math.trunc(Number(clean)))) : 0;
    setLessons(prev =>
      prev.map((item, idx) => {
        if (idx !== lessonIdx) return item;
        const current = item.provaTirosConfig || [];
        let nextList: DraftExamShotSpec[] = current;
        if (parsed === 0) {
          nextList = [];
        } else if (parsed > current.length) {
          const template = current[current.length - 1] || createEmptyExamShot();
          const additions: DraftExamShotSpec[] = [];
          for (let i = current.length; i < parsed; i++) {
            additions.push({ ...template });
          }
          nextList = [...current, ...additions];
        } else if (parsed < current.length) {
          nextList = current.slice(0, parsed);
        }
        return {
          ...item,
          provaQtdTiros: clean ? String(parsed) : '',
          provaTirosConfig: nextList
        };
      })
    );
  };

  const updateExamShotField = <K extends keyof DraftExamShotSpec>(
    lessonIdx: number,
    shotIdx: number,
    field: K,
    value: DraftExamShotSpec[K]
  ) => {
    setLessons(prev =>
      prev.map((item, idx) => {
        if (idx !== lessonIdx) return item;
        const nextShots = (item.provaTirosConfig || []).map((s, sIdx) =>
          sIdx === shotIdx ? { ...s, [field]: value } : s
        );
        return { ...item, provaTirosConfig: nextShots };
      })
    );
  };

  const handleCopyFirstShotToAll = (lessonIdx: number) => {
    setLessons(prev =>
      prev.map((item, idx) => {
        if (idx !== lessonIdx || !item.provaTirosConfig || item.provaTirosConfig.length < 2) {
          return item;
        }
        const first = item.provaTirosConfig[0];
        return {
          ...item,
          provaTirosConfig: item.provaTirosConfig.map(() => ({ ...first }))
        };
      })
    );
  };

  const toggleCareerSelection = (careerName: string) => {
    setSelectedCareers(prev =>
      prev.includes(careerName) ? prev.filter(c => c !== careerName) : [...prev, careerName]
    );
  };

  const handleAddWeaponToLesson = (index: number, key: string) => {
    if (!key) return;
    const opt = selectableWeapons.find(w => w.key === key);
    if (!opt) return;
    const targetSpec = normalizeSpecKey(opt.tipoArma, opt.modelo, opt.calibre);
    setLessons(prev =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const alreadyExists = item.selectedWeapons.some(
          sw => normalizeSpecKey(sw.tipoArma, sw.modelo, sw.calibre) === targetSpec
        );
        if (alreadyExists) return item;
        return {
          ...item,
          selectedWeapons: [...item.selectedWeapons, opt]
        };
      })
    );
  };

  const handleRemoveWeaponFromLesson = (index: number, weaponKey: string) => {
    setLessons(prev =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              selectedWeapons: item.selectedWeapons.filter(w => w.key !== weaponKey)
            }
          : item
      )
    );
  };

  const resetForm = () => {
    setEditingPlanId(null);
    setEffectiveYear(getCurrentYearStr());
    setSelectedCareers([]);
    setLessonCount(1);
    setLessons([createEmptyLesson(1)]);
  };

  const openWeaponRegisterModal = (lessonIdx: number) => {
    setWeaponModalTargetLessonIdx(lessonIdx);
    setNewWeaponType('');
    setNewWeaponCaliber('');
    setNewWeaponModel('');
    setConfirmDeleteWeaponId(null);
    setWeaponModalOpen(true);
  };

  const handleRegisterWeapon = async (e: React.FormEvent) => {
    e.preventDefault();
    const tipoArma = newWeaponType.trim();
    const calibre = newWeaponCaliber.trim();
    const modelo = newWeaponModel.trim();
    if (!tipoArma || !calibre || !modelo) {
      onError('Preencha Tipo de Arma, Calibre e Modelo para cadastrar a arma.');
      return;
    }

    setSavingWeapon(true);
    const res = await storage.createCftpLessonWeapon({ tipoArma, calibre, modelo });
    setSavingWeapon(false);
    if (!res.success || !res.weapon) {
      onError(res.error || 'Erro ao cadastrar arma.');
      return;
    }

    const created = res.weapon;
    setCatalogWeapons(prev =>
      [...prev, created].sort((a, b) =>
        buildWeaponLabel(a.tipoArma, a.modelo, a.calibre).localeCompare(
          buildWeaponLabel(b.tipoArma, b.modelo, b.calibre),
          'pt-BR'
        )
      )
    );

    if (weaponModalTargetLessonIdx !== null) {
      const createdOption: SelectableWeaponOption = {
        key: `catalog:${created.id}`,
        catalogId: created.id,
        tipoArma: created.tipoArma,
        modelo: created.modelo,
        calibre: created.calibre,
        label: buildWeaponLabel(created.tipoArma, created.modelo, created.calibre),
        source: 'CATALOGO'
      };
      const targetSpec = normalizeSpecKey(created.tipoArma, created.modelo, created.calibre);
      setLessons(prev =>
        prev.map((item, idx) => {
          if (idx !== weaponModalTargetLessonIdx) return item;
          const exists = item.selectedWeapons.some(
            sw => normalizeSpecKey(sw.tipoArma, sw.modelo, sw.calibre) === targetSpec
          );
          if (exists) return item;
          return {
            ...item,
            selectedWeapons: [...item.selectedWeapons, createdOption]
          };
        })
      );
    }

    onSuccess(`Arma "${buildWeaponLabel(created.tipoArma, created.modelo, created.calibre)}" cadastrada com sucesso!`);
    setWeaponModalOpen(false);
  };

  const handleDeleteCatalogWeapon = async (weaponId: string) => {
    const res = await storage.deleteCftpLessonWeapon(weaponId);
    setConfirmDeleteWeaponId(null);
    if (!res.success) {
      onError(res.error || 'Erro ao excluir arma do catálogo.');
      return;
    }
    setCatalogWeapons(prev => prev.filter(w => w.id !== weaponId));
    onSuccess('Arma removida do catálogo.');
  };

  const handleSaveLessonPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanYear = effectiveYear.replace(/\D/g, '');
    if (!/^\d{4}$/.test(cleanYear)) {
      onError('Informe o Ano Vigente com exatamente 4 dígitos (ex: 2026).');
      return;
    }
    const planYear = Number(cleanYear);
    if (planYear < 1900 || planYear > 2100) {
      onError('Informe um Ano Vigente válido entre 1900 e 2100.');
      return;
    }
    if (selectedCareers.length === 0) {
      onError('Selecione pelo menos uma Carreira.');
      return;
    }

    const payloadLessons: LessonPlanItem[] = [];
    for (let i = 0; i < lessons.length; i++) {
      const l = lessons[i];
      const num = i + 1;
      const desc = l.description.trim();
      if (!desc) {
        onError(`Informe a descrição da Aula ${num}.`);
        return;
      }
      if (desc.length > 4000) {
        onError(`A descrição da Aula ${num} excede 4000 caracteres.`);
        return;
      }

      const cleanLessonName = l.name.trim().slice(0, 120) || `Aula ${num}`;
      const cleanLessonTitle = l.title.trim().slice(0, 150);
      const parseScoreInput = (v: string): number | null => {
        const clean = v.replace(',', '.').trim();
        if (!clean) return null;
        const n = Number(clean);
        return Number.isFinite(n) && n >= 0 && n <= 1000 ? Math.round(n * 100) / 100 : null;
      };
      const evalTipo: LessonExamType =
        l.avaliacaoTipo === 'PROVA_TIRO' || l.avaliacaoTipo === 'RECUPERACAO' ? l.avaliacaoTipo : 'NENHUMA';
      let notaMax = evalTipo !== 'NENHUMA' ? parseScoreInput(l.notaMaximaProva) : null;
      const notaMin = evalTipo !== 'NENHUMA' ? parseScoreInput(l.notaMinimaAprovacao) : null;
      let provaQtdTirosPayload: number | null = null;
      let provaTirosConfigPayload: LessonExamShotSpec[] | null = null;

      if (evalTipo !== 'NENHUMA') {
        const qtdTiros = Math.trunc(Number(l.provaQtdTiros || 0));
        if (!Number.isFinite(qtdTiros) || qtdTiros < 1 || qtdTiros > 100) {
          onError(
            `Na Aula ${num} (${evalTipo === 'RECUPERACAO' ? 'Recuperação' : 'Prova de Tiro'}), informe a quantidade de tiros da prova (mínimo 1).`
          );
          return;
        }
        if (!Array.isArray(l.provaTirosConfig) || l.provaTirosConfig.length !== qtdTiros) {
          onError(`Preencha a configuração de todos os ${qtdTiros} tiro(s) da prova na Aula ${num}.`);
          return;
        }
        const parsedShots: LessonExamShotSpec[] = [];
        let sumMax = 0;
        for (let sIdx = 0; sIdx < l.provaTirosConfig.length; sIdx++) {
          const sh = l.provaTirosConfig[sIdx];
          const sMin = parseScoreInput(sh.notaMinima);
          const sMax = parseScoreInput(sh.notaMaxima);
          const sTempoRaw = sh.tempoSegundos.replace(',', '.').trim();
          const sTempo = sTempoRaw ? Number(sTempoRaw) : NaN;
          if (sMin === null) {
            onError(`Aula ${num} — ${sIdx + 1}º tiro: informe a pontuação mínima.`);
            return;
          }
          if (sMax === null || sMax <= 0 || sMax < sMin) {
            onError(
              `Aula ${num} — ${sIdx + 1}º tiro: informe uma pontuação máxima maior que zero e >= pontuação mínima.`
            );
            return;
          }
          if (!Number.isFinite(sTempo) || sTempo <= 0 || sTempo > 3600) {
            onError(`Aula ${num} — ${sIdx + 1}º tiro: informe o tempo em segundos (> 0).`);
            return;
          }
          sumMax += sMax;
          parsedShots.push({
            numeroTiro: sIdx + 1,
            notaMinima: sMin,
            notaMaxima: sMax,
            tempoSegundos: Math.round(sTempo * 100) / 100,
            tempoRegra: sh.tempoRegra === 'ACIMA' ? 'ACIMA' : 'ABAIXO'
          });
        }
        const totalMax = Math.round(sumMax * 100) / 100;
        if (notaMin === null || notaMin < 0 || notaMin > totalMax) {
          onError(
            `Aula ${num}: informe a Nota Mínima para Aprovação (entre 0 e ${totalMax} pts).`
          );
          return;
        }
        provaQtdTirosPayload = parsedShots.length;
        provaTirosConfigPayload = parsedShots;
        notaMax = totalMax;
      }

      if (l.environment === 'SALA_DE_AULA') {
        payloadLessons.push({
          lessonNumber: num,
          name: cleanLessonName,
          title: cleanLessonTitle,
          environment: 'SALA_DE_AULA',
          rangeActivityType: null,
          weapons: [],
          weaponCatalogId: '',
          weaponType: '',
          weaponModel: '',
          weaponUsed: '',
          caliberName: '',
          shotsPerStudent: 0,
          instructorShots: 0,
          avaliacaoTipo: evalTipo,
          notaMaximaProva: notaMax,
          notaMinimaAprovacao: notaMin,
          provaQtdTiros: provaQtdTirosPayload,
          provaTirosConfig: provaTirosConfigPayload,
          description: desc
        });
      } else {
        if (l.selectedWeapons.length === 0) {
          onError(`Selecione ao menos uma arma para a Aula ${num} (Estande).`);
          return;
        }
        let sps = 0;
        let ins = 0;
        if (l.rangeActivityType === 'TIRO') {
          const parsedStudent = Math.trunc(Number(l.shotsPerStudent));
          if (!Number.isFinite(parsedStudent) || parsedStudent < 1) {
            onError(`Informe a quantidade de tiros por aluno (número inteiro mínimo 1) na Aula ${num}.`);
            return;
          }
          sps = parsedStudent;
          const rawProf = l.instructorShots.trim();
          if (rawProf === '') {
            ins = Math.ceil(sps / 2);
          } else {
            const parsedProf = Math.trunc(Number(rawProf));
            if (!Number.isFinite(parsedProf) || parsedProf < 0) {
              onError(`Informe uma quantidade inteira válida de tiros para o professor na Aula ${num}.`);
              return;
            }
            ins = parsedProf;
          }
        }

        const weaponSpecs: LessonPlanWeaponSpec[] = l.selectedWeapons.map(w => ({
          catalogId: w.catalogId || '',
          weaponType: w.tipoArma,
          weaponModel: w.modelo,
          caliberName: w.calibre,
          label: w.label
        }));
        const primary = weaponSpecs[0];

        payloadLessons.push({
          lessonNumber: num,
          name: cleanLessonName,
          title: cleanLessonTitle,
          environment: 'ESTANDE',
          rangeActivityType: l.rangeActivityType,
          weapons: weaponSpecs,
          weaponCatalogId: primary.catalogId || '',
          weaponType: Array.from(new Set(weaponSpecs.map(w => w.weaponType).filter(Boolean))).join(', '),
          weaponModel: Array.from(new Set(weaponSpecs.map(w => w.weaponModel).filter(Boolean))).join(', '),
          weaponUsed: weaponSpecs.map(w => w.label).join(' / '),
          caliberName: Array.from(new Set(weaponSpecs.map(w => w.caliberName).filter(Boolean))).join(', '),
          shotsPerStudent: sps,
          instructorShots: ins,
          avaliacaoTipo: evalTipo,
          notaMaximaProva: notaMax,
          notaMinimaAprovacao: notaMin,
          provaQtdTiros: provaQtdTirosPayload,
          provaTirosConfig: provaTirosConfigPayload,
          description: desc
        });
      }
    }

    const careerJoined = selectedCareers.join(', ');
    const autoName = `Plano de Aula ${selectedSubject} — ${careerJoined} (${cleanYear})`.slice(0, 255);

    setSavingPlan(true);
    const res = await storage.saveLessonPlan({
      id: editingPlanId || undefined,
      name: autoName,
      subject: selectedSubject,
      effectiveDate: cleanYear,
      career: careerJoined,
      careers: selectedCareers,
      year: planYear,
      type: 'curso de formação',
      lessonCount: payloadLessons.length,
      lessonsData: payloadLessons,
      departmentId: currentUser.departmentId,
      unitId: currentUser.unitId
    });
    setSavingPlan(false);

    if (!res.success) {
      onError(res.error || 'Erro ao salvar o Plano de Aula.');
      return;
    }

    onSuccess(
      editingPlanId
        ? `Plano de Aula (${selectedSubject} — ${careerJoined} · ${cleanYear}) atualizado com sucesso!`
        : `Plano de Aula (${selectedSubject} — ${careerJoined} · ${cleanYear}) salvo com sucesso!`
    );
    resetForm();
    onRefresh();
  };

  const handleEditPlan = (plan: LessonPlan) => {
    const subj = String(plan.subject || 'MEAF').toUpperCase().trim();
    if (!isSubjectLocked && (subj === 'MEAF' || subj === 'TAP' || subj === 'DP')) {
      setSelectedSubject(subj);
    }
    setEditingPlanId(plan.id);
    setEffectiveYear(extractPlanYearStr(plan));
    setSelectedCareers(extractPlanCareers(plan));

    const items = Array.isArray(plan.lessonsData) && plan.lessonsData.length > 0
      ? plan.lessonsData
      : [createEmptyLesson(1) as unknown as LessonPlanItem];

    setLessonCount(items.length);
    setLessons(
      items.map((item, idx) => {
        const hasAnyWeapon =
          (Array.isArray(item.weapons) && item.weapons.length > 0) || Boolean(item.weaponUsed);
        const env: LessonEnvironment =
          item.environment === 'ESTANDE' || item.environment === 'SALA_DE_AULA'
            ? item.environment
            : item.shotsPerStudent > 0 || hasAnyWeapon
            ? 'ESTANDE'
            : 'SALA_DE_AULA';
        const act: LessonRangeActivityType =
          item.rangeActivityType === 'TIRO' || item.rangeActivityType === 'MANEJO'
            ? item.rangeActivityType
            : item.shotsPerStudent > 0
            ? 'TIRO'
            : 'MANEJO';

        const restoredWeapons: SelectableWeaponOption[] = [];
        const seenSpecs = new Set<string>();

        const pushMatchedOrLegacy = (spec: {
          catalogId?: string;
          weaponType?: string;
          weaponModel?: string;
          caliberName?: string;
          label?: string;
        }) => {
          const wt = String(spec.weaponType || '').trim();
          const wm = String(spec.weaponModel || '').trim();
          const wc = String(spec.caliberName || '').trim();
          const lbl = String(spec.label || buildWeaponLabel(wt, wm, wc)).trim();
          if (!lbl && (!wt || !wm)) return;

          let matched: SelectableWeaponOption | undefined;
          if (spec.catalogId) {
            matched = selectableWeapons.find(w => w.catalogId === spec.catalogId);
          }
          if (!matched && wt && wm) {
            const targetKey = normalizeSpecKey(wt, wm, wc);
            matched = selectableWeapons.find(
              w => normalizeSpecKey(w.tipoArma, w.modelo, w.calibre) === targetKey
            );
          }
          if (!matched && lbl) {
            matched = selectableWeapons.find(w => w.label.toLowerCase() === lbl.toLowerCase());
          }

          const finalOpt: SelectableWeaponOption = matched || {
            key: `legacy:${normalizeSpecKey(wt, wm, wc) || lbl.toLowerCase()}`,
            catalogId: spec.catalogId || undefined,
            tipoArma: wt,
            modelo: wm,
            calibre: wc,
            label: lbl,
            source: 'MEAF'
          };
          const dedup = normalizeSpecKey(finalOpt.tipoArma, finalOpt.modelo, finalOpt.calibre) || finalOpt.label.toLowerCase();
          if (seenSpecs.has(dedup)) return;
          seenSpecs.add(dedup);
          restoredWeapons.push(finalOpt);
        };

        if (Array.isArray(item.weapons) && item.weapons.length > 0) {
          item.weapons.forEach(w => pushMatchedOrLegacy(w));
        } else if (item.weaponUsed || (item.weaponType && item.weaponModel)) {
          pushMatchedOrLegacy({
            catalogId: item.weaponCatalogId,
            weaponType: item.weaponType,
            weaponModel: item.weaponModel,
            caliberName: item.caliberName,
            label: item.weaponUsed
          });
        }

        const defaultAulaTag = `Aula ${item.lessonNumber || idx + 1}`;
        const hasExplicitName = item.name !== undefined && item.name !== null;
        const restoredName = hasExplicitName
          ? (String(item.name).trim() !== defaultAulaTag ? String(item.name).trim() : '')
          : (item.title && item.title !== defaultAulaTag ? item.title : '');
        const restoredTitle = hasExplicitName ? String(item.title || '').trim() : '';

        return {
          lessonNumber: item.lessonNumber || idx + 1,
          name: restoredName,
          title: restoredTitle,
          environment: env,
          selectedWeapons: restoredWeapons,
          rangeActivityType: act,
          shotsPerStudent: item.shotsPerStudent ? String(item.shotsPerStudent) : '',
          instructorShots:
            act === 'TIRO' && item.instructorShots !== undefined && item.instructorShots !== null
              ? String(item.instructorShots)
              : '',
          avaliacaoTipo:
            item.avaliacaoTipo === 'PROVA_TIRO' || item.avaliacaoTipo === 'RECUPERACAO'
              ? item.avaliacaoTipo
              : 'NENHUMA',
          notaMaximaProva:
            item.notaMaximaProva !== undefined && item.notaMaximaProva !== null
              ? String(item.notaMaximaProva)
              : '',
          notaMinimaAprovacao:
            item.notaMinimaAprovacao !== undefined && item.notaMinimaAprovacao !== null
              ? String(item.notaMinimaAprovacao)
              : '',
          provaQtdTiros:
            Array.isArray(item.provaTirosConfig) && item.provaTirosConfig.length > 0
              ? String(item.provaTirosConfig.length)
              : item.provaQtdTiros
                ? String(item.provaQtdTiros)
                : '',
          provaTirosConfig: Array.isArray(item.provaTirosConfig)
            ? item.provaTirosConfig.map(s => ({
                notaMinima: s.notaMinima !== undefined && s.notaMinima !== null ? String(s.notaMinima) : '0',
                notaMaxima: s.notaMaxima !== undefined && s.notaMaxima !== null ? String(s.notaMaxima) : '',
                tempoSegundos:
                  s.tempoSegundos !== undefined && s.tempoSegundos !== null ? String(s.tempoSegundos) : '',
                tempoRegra: s.tempoRegra === 'ACIMA' ? 'ACIMA' : 'ABAIXO'
              }))
            : [],
          description: item.description || item.content || ''
        };
      })
    );

    formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleDeletePlan = async (planId: string) => {
    setDeletingPlanId(planId);
    const res = await storage.deleteLessonPlan(planId);
    setDeletingPlanId(null);
    setConfirmDeletePlanId(null);
    if (!res.success) {
      onError(res.error || 'Erro ao excluir Plano de Aula.');
      return;
    }
    if (editingPlanId === planId) resetForm();
    onSuccess('Plano de Aula excluído com sucesso.');
    onRefresh();
  };

  const handlePrintPlan = (plan: LessonPlan) => {
    const userUnit = units.find(u => u.id === currentUser.unitId);
    const userDept = departments.find(d => d.id === (userUnit?.departmentId || currentUser.departmentId));
    const logoUrl = getSystemLogo(userUnit, userDept);
    const subjCode = (String(plan.subject || 'MEAF').toUpperCase().trim() as SubjectCode);
    const subjLabel = SUBJECT_META[subjCode]
      ? `${SUBJECT_META[subjCode].sigla} — ${SUBJECT_META[subjCode].fullName}`
      : subjCode;

    const totalShotsStudent = (plan.lessonsData || []).reduce((acc, l) => acc + (Number(l.shotsPerStudent) || 0), 0);
    const totalShotsProf = (plan.lessonsData || []).reduce((acc, l) => acc + (Number(l.instructorShots) || 0), 0);

    const planYearStr = extractPlanYearStr(plan);
    const planCareersList = extractPlanCareers(plan);
    const planCareersStr = planCareersList.join(', ') || plan.career || '—';

    const rowsHtml = (plan.lessonsData || [])
      .map((l, idx) => {
        const weaponLabels = getLessonWeaponLabels(l);
        const isEstande =
          l.environment === 'ESTANDE' || (!l.environment && (l.shotsPerStudent > 0 || weaponLabels.length > 0));
        const actLabel = isEstande
          ? l.rangeActivityType === 'TIRO' || (!l.rangeActivityType && l.shotsPerStudent > 0)
            ? 'Tiro'
            : 'Manejo'
          : '—';
        const armaInfo = isEstande
          ? weaponLabels.length > 0
            ? weaponLabels.map(lbl => `<div style="margin-bottom:2px;">${escapeHtmlText(lbl)}</div>`).join('')
            : '—'
          : '—';
        const tirosInfo =
          isEstande && actLabel === 'Tiro'
            ? `Aluno: <strong>${Number(l.shotsPerStudent) || 0}</strong><br/>Prof.: <strong>${Number(l.instructorShots) || 0}</strong>`
            : '—';
        const defaultAulaTag = `Aula ${l.lessonNumber || idx + 1}`;
        const lessonNameClean = l.name && l.name !== defaultAulaTag ? l.name : '';
        const lessonTitleClean = l.title && l.title !== defaultAulaTag && l.title !== lessonNameClean ? l.title : '';
        const lessonHeaderCell = [
          `<strong>${escapeHtmlText(defaultAulaTag)}</strong>`,
          lessonNameClean ? `<div style="font-size:10px;color:#0f172a;font-weight:700;margin-top:2px;">${escapeHtmlText(lessonNameClean)}</div>` : '',
          lessonTitleClean ? `<div style="font-size:10px;color:#475569;margin-top:2px;">${escapeHtmlText(lessonTitleClean)}</div>` : ''
        ].filter(Boolean).join('');

        return `
          <tr>
            <td style="padding:8px;border:1px solid #cbd5e1;vertical-align:top;width:15%;">${lessonHeaderCell}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;vertical-align:top;width:11%;font-weight:700;">${
              isEstande ? 'Estande' : 'Sala de Aula'
            }${isEstande ? `<div style="font-size:10px;color:#b45309;margin-top:2px;">${actLabel}</div>` : ''}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;vertical-align:top;width:23%;">${armaInfo}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;vertical-align:top;width:12%;text-align:center;">${tirosInfo}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;vertical-align:top;white-space:pre-wrap;line-height:1.4;">${escapeHtmlText(
              l.description || l.content || '—'
            )}</td>
          </tr>
        `;
      })
      .join('');

    const docTitle = buildStandardDocumentTitle(
      `Plano de Aula CFTP (${subjCode})`,
      planCareersStr,
      planYearStr
    );

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtmlText(docTitle)}</title>
    <style>
      @page { size: A4 portrait; margin: 12mm; }
      body { margin: 0; font-family: Inter, Arial, sans-serif; color: #0f172a; background: #ffffff; }
      table { width: 100%; border-collapse: collapse; }
      tr { page-break-inside: avoid; }
    </style>
  </head>
  <body>
    <div style="font-family:Inter,Arial,sans-serif;color:#0f172a;padding:8px;">
      <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #0f172a;padding-bottom:12px;margin-bottom:16px;">
        <div style="display:flex;align-items:center;gap:12px;">
          <img src="${escapeHtmlText(logoUrl)}" alt="Brasão" style="height:56px;width:auto;object-fit:contain;" />
          <div>
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#475569;">Polícia Civil de Minas Gerais • Acadepol</div>
            <div style="font-size:16px;font-weight:800;text-transform:uppercase;">Plano de Aula — Curso de Formação Técnico Profissional (CFTP)</div>
            <div style="font-size:12px;font-weight:700;color:#b45309;">Matéria: ${escapeHtmlText(subjLabel)}</div>
          </div>
        </div>
        <div style="text-align:right;font-size:11px;color:#334155;">
          <div><strong>Ano Vigente:</strong> ${escapeHtmlText(planYearStr)}</div>
          <div><strong>Carreira(s):</strong> ${escapeHtmlText(planCareersStr)}</div>
          <div><strong>Total de Aulas:</strong> ${plan.lessonCount || (plan.lessonsData || []).length}</div>
        </div>
      </div>

      <table style="width:100%;border-collapse:collapse;font-size:11px;">
        <thead>
          <tr style="background:#f1f5f9;text-align:left;">
            <th style="padding:8px;border:1px solid #cbd5e1;">Aula</th>
            <th style="padding:8px;border:1px solid #cbd5e1;">Local / Tipo</th>
            <th style="padding:8px;border:1px solid #cbd5e1;">Armas Selecionadas</th>
            <th style="padding:8px;border:1px solid #cbd5e1;text-align:center;">Tiros</th>
            <th style="padding:8px;border:1px solid #cbd5e1;">Descrição da Aula</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      <div style="margin-top:14px;padding:10px 12px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;display:flex;justify-content:space-between;font-size:11px;">
        <span><strong>Total de tiros por aluno no plano:</strong> ${totalShotsStudent}</span>
        <span><strong>Total de tiros permitidos para professor:</strong> ${totalShotsProf}</span>
        <span><strong>Elaborado por:</strong> ${escapeHtmlText(plan.createdByName || currentUser.name)}</span>
      </div>
    </div>
  </body>
</html>`;

    printDocumentInPage(html, docTitle);
  };

  // Filtra planos salvos do Curso de Formação pela matéria vinculada / selecionada
  const filteredPlans = useMemo(() => {
    return lessonPlans
      .filter(p => {
        const isFormacao = String(p.type || '').toLowerCase().includes('formação');
        if (!isFormacao) return false;
        const planSubj = String(p.subject || 'MEAF').toUpperCase().trim();
        return planSubj === selectedSubject;
      })
      .sort((a, b) => {
        const da = a.effectiveDate || a.createdAt || '';
        const db = b.effectiveDate || b.createdAt || '';
        return db.localeCompare(da);
      });
  }, [lessonPlans, selectedSubject]);

  const activeSubjectInfo = SUBJECT_META[selectedSubject];

  return (
    <div className="space-y-6" ref={formTopRef}>
      {/* Faixa de Matéria Vinculada */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start space-x-3">
          <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-white">
                Plano de Aula — Curso de Formação Técnico Profissional (CFTP)
              </h2>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-black uppercase">
                {isSubjectLocked && <Lock className="w-3 h-3" />}
                <span>{activeSubjectInfo.sigla}</span>
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Matéria vinculada:{' '}
              <strong className="text-slate-200">
                {activeSubjectInfo.sigla} — {activeSubjectInfo.fullName}
              </strong>
              {isSubjectLocked
                ? ' (vinculada automaticamente ao seu cadastro de usuário)'
                : ' (perfil com acesso multi-matéria — selecione a matéria desejada ao lado)'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPdfImportModalOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center space-x-1.5 shadow-md transition cursor-pointer"
          >
            <FileUp className="w-4 h-4" />
            <span>Importar Cronograma (PDF)</span>
          </button>

          {!isSubjectLocked && (
            <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 p-1 rounded-lg text-xs font-bold">
              {(['MEAF', 'TAP', 'DP'] as SubjectCode[]).map(subj => (
                <button
                  key={subj}
                  type="button"
                  onClick={() => {
                    setSelectedSubject(subj);
                    if (editingPlanId) resetForm();
                  }}
                  className={`px-3 py-1.5 rounded-md transition cursor-pointer ${
                    selectedSubject === subj
                      ? 'bg-amber-500 text-slate-950 font-extrabold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {subj}
                </button>
              ))}
            </div>
          )}

          {editingPlanId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center space-x-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Novo Plano</span>
            </button>
          )}
        </div>
      </div>

      {/* FORMULÁRIO DE PREENCHIMENTO DO PLANO DE AULA */}
      <form
        onSubmit={handleSaveLessonPlan}
        className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-5 shadow-xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div className="flex items-center space-x-2">
            <FileText className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-extrabold text-white uppercase tracking-wide">
              {editingPlanId ? 'Editar Plano de Aula CFTP' : 'Preencher Plano de Aula CFTP'}
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-slate-400">
            Matéria: <strong className="text-amber-300">{activeSubjectInfo.sigla}</strong>
          </span>
        </div>

        {/* Dados Gerais: Ano Vigente (4 dígitos) e Quantidade de Aulas */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-bold text-slate-300 mb-1.5">
              Ano Vigente * <span className="text-[10px] font-normal text-slate-400">(4 dígitos)</span>
            </label>
            <input
              type="text"
              inputMode="numeric"
              required
              maxLength={4}
              pattern="\d{4}"
              value={effectiveYear}
              onChange={e => setEffectiveYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="Ex: 2026"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-100 font-mono font-extrabold tracking-widest focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-300 mb-1.5">
              Quantidade de Aulas *
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleLessonCountChange(lessonCount - 1)}
                disabled={lessonCount <= 1}
                className="p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-slate-300 hover:border-amber-500 disabled:opacity-40 cursor-pointer"
                title="Diminuir quantidade de aulas"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                type="number"
                required
                min={1}
                max={50}
                value={lessonCount}
                onChange={e => handleLessonCountChange(Number(e.target.value))}
                className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-center text-amber-400 font-mono font-extrabold focus:outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={() => handleLessonCountChange(lessonCount + 1)}
                disabled={lessonCount >= 50}
                className="p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-slate-300 hover:border-amber-500 disabled:opacity-40 cursor-pointer"
                title="Aumentar quantidade de aulas"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Carreiras (pode selecionar mais de uma) */}
        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <label className="block font-bold text-slate-300">
              Carreira(s) * <span className="text-[10px] font-normal text-slate-400">(selecione uma ou mais)</span>
            </label>
            <span className="text-[11px] font-mono tabular-nums text-amber-300 font-bold">
              {selectedCareers.length} selecionada(s)
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {Array.from(new Set([...CFTP_CAREERS_LIST, ...selectedCareers])).map(careerOpt => {
              const checked = selectedCareers.includes(careerOpt);
              return (
                <label
                  key={careerOpt}
                  className={`flex items-center space-x-2.5 px-3 py-2.5 rounded-xl border cursor-pointer transition ${
                    checked
                      ? 'bg-amber-500/15 border-amber-500/60 text-white font-semibold'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleCareerSelection(careerOpt)}
                    className="w-4 h-4 accent-amber-500 rounded"
                  />
                  <span className="text-xs">{careerOpt}</span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Lista Dinâmica de Aulas (Quais são as aulas) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-400 flex items-center space-x-1.5">
              <GraduationCap className="w-4 h-4" />
              <span>Quais são as Aulas ({lessons.length})</span>
            </h4>
            <span className="text-[11px] text-slate-400">
              Informe o ambiente (Sala de Aula ou Estande) e a descrição de cada aula
            </span>
          </div>

          <div className="space-y-4">
            {lessons.map((lesson, idx) => {
              const isEstande = lesson.environment === 'ESTANDE';
              const isTiro = isEstande && lesson.rangeActivityType === 'TIRO';
              const descLen = lesson.description.length;

              return (
                <div
                  key={lesson.lessonNumber}
                  className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 space-y-4 text-xs"
                >
                  {/* Cabeçalho da Aula */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
                    <div className="flex items-center gap-2.5">
                      <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 font-black font-mono shrink-0">
                        Aula {idx + 1}
                      </span>
                      <span className="text-[11px] text-slate-400 font-semibold">
                        Defina o nome, título, local e descrição desta aula
                      </span>
                    </div>

                    {/* Local da Aula: Sala de Aula vs Estande */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateLessonField(idx, 'environment', 'SALA_DE_AULA')}
                        className={`px-3 py-1.5 rounded-lg font-extrabold border transition flex items-center space-x-1.5 cursor-pointer ${
                          !isEstande
                            ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                            : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Sala de Aula</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => updateLessonField(idx, 'environment', 'ESTANDE')}
                        className={`px-3 py-1.5 rounded-lg font-extrabold border transition flex items-center space-x-1.5 cursor-pointer ${
                          isEstande
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Target className="w-3.5 h-3.5" />
                        <span>Estande</span>
                      </button>
                    </div>
                  </div>

                  {/* Nome da Aula e Título da Aula */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-300 mb-1">
                        Nome da Aula
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={lesson.name}
                        onChange={e => updateLessonField(idx, 'name', e.target.value)}
                        placeholder={`Ex: Aula ${idx + 1} — Fundamentos`}
                        className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-2 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-300 mb-1">
                        Título da Aula
                      </label>
                      <input
                        type="text"
                        maxLength={150}
                        value={lesson.title}
                        onChange={e => updateLessonField(idx, 'title', e.target.value)}
                        placeholder={`Ex: Regras de Segurança e Empunhadura`}
                        className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-2 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  {/* Campos Exclusivos de Estande */}
                  {isEstande && (
                    <div className="bg-slate-900/90 border border-amber-500/25 rounded-xl p-3.5 space-y-3.5">
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
                        {/* Seleção de Armas (Unidade Academia de Polícia Civil, MEAF — múltiplas por aula) */}
                        <div className="lg:col-span-8 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <label className="block font-bold text-slate-200">
                              Armas (Academia de Polícia Civil, MEAF) *
                            </label>
                            <span className="text-[10px] font-mono text-amber-300 font-bold">
                              {lesson.selectedWeapons.length} selecionada(s)
                            </span>
                          </div>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <select
                              value=""
                              onChange={e => {
                                handleAddWeaponToLesson(idx, e.target.value);
                              }}
                              className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-semibold focus:outline-none focus:border-amber-500"
                            >
                              <option value="">
                                {loadingWeapons
                                  ? 'Carregando armas da unidade MEAF...'
                                  : selectableWeapons.length === 0
                                  ? '-- Nenhuma arma cadastrada na unidade Academia de Polícia Civil, MEAF --'
                                  : '-- Selecionar arma para adicionar à aula (pode adicionar mais de uma) --'}
                              </option>
                              {selectableWeapons.map(w => {
                                const alreadyAdded = lesson.selectedWeapons.some(
                                  sw =>
                                    normalizeSpecKey(sw.tipoArma, sw.modelo, sw.calibre) ===
                                    normalizeSpecKey(w.tipoArma, w.modelo, w.calibre)
                                );
                                return (
                                  <option key={w.key} value={w.key} disabled={alreadyAdded}>
                                    {w.label}{alreadyAdded ? ' (já adicionada)' : ''}
                                  </option>
                                );
                              })}
                            </select>
                            <button
                              type="button"
                              onClick={() => openWeaponRegisterModal(idx)}
                              className="px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-extrabold flex items-center justify-center space-x-1.5 whitespace-nowrap shrink-0 transition cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Cadastrar Arma</span>
                            </button>
                          </div>

                          {/* Armas selecionadas para esta aula */}
                          {lesson.selectedWeapons.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {lesson.selectedWeapons.map(sw => (
                                <span
                                  key={sw.key}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[11px] font-bold"
                                >
                                  <span>{sw.label}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveWeaponFromLesson(idx, sw.key)}
                                    className="text-amber-300 hover:text-rose-400 transition cursor-pointer"
                                    title="Remover arma desta aula"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <p className="text-[11px] text-slate-400 italic">
                              Selecione uma ou mais armas cadastradas na unidade Academia de Polícia Civil, MEAF (ex: Pistola - PT 940 - .40S&amp;W).
                            </p>
                          )}
                        </div>

                        {/* Manejo ou Tiro */}
                        <div className="lg:col-span-4">
                          <label className="block font-bold text-slate-200 mb-1.5">
                            Atividade no Estande *
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => updateLessonField(idx, 'rangeActivityType', 'MANEJO')}
                              className={`py-2 px-3 rounded-xl font-extrabold border transition flex items-center justify-center space-x-1.5 cursor-pointer ${
                                lesson.rangeActivityType === 'MANEJO'
                                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                  : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              <Shield className="w-3.5 h-3.5" />
                              <span>Manejo</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => updateLessonField(idx, 'rangeActivityType', 'TIRO')}
                              className={`py-2 px-3 rounded-xl font-extrabold border transition flex items-center justify-center space-x-1.5 cursor-pointer ${
                                lesson.rangeActivityType === 'TIRO'
                                  ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                                  : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              <Crosshair className="w-3.5 h-3.5" />
                              <span>Tiro</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Campos de Munição quando for Tiro */}
                      {isTiro && (() => {
                        const parsedStudentPreview = Math.trunc(Number(lesson.shotsPerStudent));
                        const autoProfShots =
                          Number.isFinite(parsedStudentPreview) && parsedStudentPreview > 0
                            ? Math.ceil(parsedStudentPreview / 2)
                            : null;
                        return (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-800">
                            <div>
                              <label className="block font-bold text-rose-200 mb-1">
                                Quantidade de Tiros por Aluno *
                              </label>
                              <input
                                type="text"
                                inputMode="numeric"
                                required
                                value={lesson.shotsPerStudent}
                                onChange={e =>
                                  updateLessonField(idx, 'shotsPerStudent', e.target.value.replace(/\D/g, '').slice(0, 5))
                                }
                                placeholder="Ex: 15"
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-amber-400 font-mono font-extrabold focus:outline-none focus:border-amber-500"
                              />
                            </div>
                            <div>
                              <label className="block font-bold text-emerald-200 mb-1">
                                Quantidade Permitida para Uso do Professor{' '}
                                <span className="text-[10px] font-normal text-slate-400">(opcional)</span>
                              </label>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={lesson.instructorShots}
                                onChange={e =>
                                  updateLessonField(idx, 'instructorShots', e.target.value.replace(/\D/g, '').slice(0, 5))
                                }
                                placeholder={
                                  autoProfShots !== null
                                    ? `Em branco = ${autoProfShots} (metade arred. p/ cima)`
                                    : 'Em branco = metade dos tiros do aluno (arred. p/ cima)'
                                }
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-emerald-400 font-mono font-extrabold focus:outline-none focus:border-emerald-500"
                              />
                              {lesson.instructorShots.trim() === '' && autoProfShots !== null && (
                                <p className="text-[10px] text-emerald-400/90 mt-1 font-mono">
                                  Em branco: será preenchido automaticamente com <strong>{autoProfShots}</strong> tiro(s) (metade de {parsedStudentPreview}, arredondado para cima).
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Marcação de Avaliação: Aula Normal / Prova de Tiro / Recuperação */}
                  <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-slate-200 block">Tipo de Avaliação da Aula</span>
                        <span className="text-[11px] text-slate-400">
                          Marque como <strong>Prova de Tiro</strong> ou <strong>Recuperação</strong> e configure a quantidade de tiros, pontuação mínima/máxima, tempo em segundos e nota mínima de aprovação.
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {(
                          [
                            ['NENHUMA', 'Aula Regular'],
                            ['PROVA_TIRO', 'Prova de Tiro'],
                            ['RECUPERACAO', 'Recuperação']
                          ] as const
                        ).map(([val, lbl]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => updateLessonField(idx, 'avaliacaoTipo', val)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                              lesson.avaliacaoTipo === val
                                ? val === 'PROVA_TIRO'
                                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                                  : val === 'RECUPERACAO'
                                    ? 'bg-purple-500/20 border-purple-400 text-purple-200'
                                    : 'bg-slate-800 border-slate-600 text-slate-100'
                                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    {lesson.avaliacaoTipo !== 'NENHUMA' && (() => {
                      const totalMaxShots = (lesson.provaTirosConfig || []).reduce((acc, sh) => {
                        const n = Number(sh.notaMaxima.replace(',', '.'));
                        return acc + (Number.isFinite(n) && n > 0 ? n : 0);
                      }, 0);
                      const roundedMaxShots = Math.round(totalMaxShots * 100) / 100;

                      return (
                        <div className="space-y-3 pt-3 border-t border-slate-800">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block font-bold text-amber-200 mb-1">
                                Quantidade de Tiros da Prova *
                              </label>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={lesson.provaQtdTiros}
                                onChange={e => handleExamShotCountChange(idx, e.target.value)}
                                placeholder="Ex: 6"
                                className="w-full bg-slate-950 border border-amber-500/40 rounded-xl px-3 py-2 text-amber-300 font-mono font-extrabold focus:outline-none focus:border-amber-400"
                              />
                              <p className="text-[10px] text-slate-400 mt-1">
                                Abre automaticamente os campos para cada tiro.
                              </p>
                            </div>

                            <div>
                              <label className="block font-bold text-emerald-200 mb-1">
                                Nota Mínima para Aprovação *
                              </label>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={lesson.notaMinimaAprovacao}
                                onChange={e =>
                                  updateLessonField(
                                    idx,
                                    'notaMinimaAprovacao',
                                    e.target.value.replace(/[^0-9.,]/g, '').slice(0, 7)
                                  )
                                }
                                placeholder="Ex: 42 ou 60"
                                className="w-full bg-slate-950 border border-emerald-500/40 rounded-xl px-3 py-2 text-emerald-300 font-mono font-extrabold focus:outline-none focus:border-emerald-400"
                              />
                              <p className="text-[10px] text-slate-400 mt-1">
                                Abaixo deste valor o aluno fica de recuperação.
                              </p>
                            </div>

                            <div>
                              <label className="block font-bold text-slate-300 mb-1">
                                Pontuação Máxima Total
                              </label>
                              <div className="w-full bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 text-slate-100 font-mono font-extrabold flex items-center justify-between">
                                <span>{roundedMaxShots} pts</span>
                                <span className="text-[10px] text-slate-400 font-normal">
                                  ({lesson.provaTirosConfig.length} tiro(s))
                                </span>
                              </div>
                              <p className="text-[10px] text-slate-400 mt-1">
                                Soma das notas máximas de todos os tiros.
                              </p>
                            </div>
                          </div>

                          {lesson.provaTirosConfig.length > 0 && (
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-slate-200 uppercase tracking-wide">
                                  Configuração Individual por Tiro ({lesson.provaTirosConfig.length} tiro(s))
                                </span>
                                {lesson.provaTirosConfig.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleCopyFirstShotToAll(idx)}
                                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-[11px] font-bold transition cursor-pointer"
                                  >
                                    Repetir regras do 1º tiro em todos
                                  </button>
                                )}
                              </div>

                              <div className="grid grid-cols-1 gap-2 max-h-[340px] overflow-y-auto pr-1">
                                {lesson.provaTirosConfig.map((shot, sIdx) => (
                                  <div
                                    key={sIdx}
                                    className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                                  >
                                    <div className="sm:col-span-2 flex items-center gap-1.5">
                                      <span className="px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300 font-mono font-extrabold text-[11px]">
                                        {sIdx + 1}º Tiro
                                      </span>
                                    </div>

                                    <div className="sm:col-span-2">
                                      <label className="block text-[10px] font-semibold text-slate-400 mb-0.5">
                                        Nota Mín. *
                                      </label>
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        value={shot.notaMinima}
                                        onChange={e =>
                                          updateExamShotField(
                                            idx,
                                            sIdx,
                                            'notaMinima',
                                            e.target.value.replace(/[^0-9.,]/g, '').slice(0, 7)
                                          )
                                        }
                                        placeholder="0"
                                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-slate-100 focus:outline-none focus:border-amber-400"
                                      />
                                    </div>

                                    <div className="sm:col-span-2">
                                      <label className="block text-[10px] font-semibold text-slate-400 mb-0.5">
                                        Nota Máx. *
                                      </label>
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        value={shot.notaMaxima}
                                        onChange={e =>
                                          updateExamShotField(
                                            idx,
                                            sIdx,
                                            'notaMaxima',
                                            e.target.value.replace(/[^0-9.,]/g, '').slice(0, 7)
                                          )
                                        }
                                        placeholder="10"
                                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-amber-300 focus:outline-none focus:border-amber-400"
                                      />
                                    </div>

                                    <div className="sm:col-span-2">
                                      <label className="block text-[10px] font-semibold text-slate-400 mb-0.5">
                                        Tempo (seg) *
                                      </label>
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        value={shot.tempoSegundos}
                                        onChange={e =>
                                          updateExamShotField(
                                            idx,
                                            sIdx,
                                            'tempoSegundos',
                                            e.target.value.replace(/[^0-9.,]/g, '').slice(0, 7)
                                          )
                                        }
                                        placeholder="Ex: 5"
                                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-cyan-300 focus:outline-none focus:border-cyan-400"
                                      />
                                    </div>

                                    <div className="sm:col-span-4">
                                      <label className="block text-[10px] font-semibold text-slate-400 mb-0.5">
                                        Aprova quem ficar:
                                      </label>
                                      <div className="grid grid-cols-2 gap-1">
                                        <button
                                          type="button"
                                          onClick={() => updateExamShotField(idx, sIdx, 'tempoRegra', 'ABAIXO')}
                                          className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                                            shot.tempoRegra === 'ABAIXO'
                                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                              : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                                          }`}
                                        >
                                          Abaixo do tempo
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => updateExamShotField(idx, sIdx, 'tempoRegra', 'ACIMA')}
                                          className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                                            shot.tempoRegra === 'ACIMA'
                                              ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                                              : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                                          }`}
                                        >
                                          Acima do tempo
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Descrição da Aula */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-slate-300">
                        Descrição da Aula *
                      </label>
                      <span
                        className={`text-[11px] font-mono font-bold ${
                          descLen >= 4000
                            ? 'text-rose-400'
                            : descLen >= 3500
                            ? 'text-amber-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {descLen} / 4000 caracteres
                      </span>
                    </div>
                    <textarea
                      required
                      rows={3}
                      maxLength={4000}
                      value={lesson.description}
                      onChange={e =>
                        updateLessonField(idx, 'description', e.target.value.slice(0, 4000))
                      }
                      placeholder={`Descreva os objetivos, conteúdo programático e execução da Aula ${idx + 1}...`}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500 resize-y"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Botões de Ação do Formulário */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-800">
          <button
            type="button"
            onClick={resetForm}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
          >
            {editingPlanId ? 'Cancelar Edição' : 'Limpar Formulário'}
          </button>
          <button
            type="submit"
            disabled={savingPlan}
            className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold flex items-center space-x-2 shadow-lg transition cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>
              {savingPlan
                ? 'Salvando...'
                : editingPlanId
                ? 'Atualizar Plano de Aula'
                : 'Salvar Plano de Aula'}
            </span>
          </button>
        </div>
      </form>

      {/* PLANOS DE AULA CFTP SALVOS PARA A MATÉRIA */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-extrabold text-white">
              Planos de Aula Salvos — {activeSubjectInfo.sigla} ({filteredPlans.length})
            </h3>
          </div>
          <span className="text-[11px] text-slate-400">
            Exibindo planos de aula vinculados à matéria {activeSubjectInfo.sigla}
          </span>
        </div>

        {filteredPlans.length === 0 ? (
          <div className="text-center py-10 px-4 bg-slate-950/60 border border-dashed border-slate-800 rounded-xl text-xs text-slate-400">
            Nenhum Plano de Aula CFTP cadastrado para a matéria{' '}
            <strong className="text-amber-300">{activeSubjectInfo.sigla}</strong> ainda. Preencha o formulário acima para criar o primeiro plano.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredPlans.map(plan => {
              const isExpanded = Boolean(expandedPlanIds[plan.id]);
              const planLessons = plan.lessonsData || [];
              const salaCount = planLessons.filter(l => l.environment === 'SALA_DE_AULA').length;
              const estandeCount = planLessons.filter(
                l => l.environment === 'ESTANDE' || (!l.environment && (l.shotsPerStudent > 0 || Boolean(l.weaponUsed)))
              ).length;
              const totalStudentShots = planLessons.reduce((acc, l) => acc + (Number(l.shotsPerStudent) || 0), 0);
              const totalProfShots = planLessons.reduce((acc, l) => acc + (Number(l.instructorShots) || 0), 0);

              return (
                <div
                  key={plan.id}
                  className="bg-slate-950/80 border border-slate-800 rounded-xl overflow-hidden"
                >
                  <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-black uppercase">
                          {plan.subject || 'MEAF'}
                        </span>
                        {extractPlanCareers(plan).map(car => (
                          <span key={car} className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-[10px] font-bold">
                            {car}
                          </span>
                        ))}
                        <span className="text-[11px] text-slate-400 flex items-center gap-1 font-mono">
                          <Calendar className="w-3 h-3 text-amber-400" />
                          Ano Vigente: {extractPlanYearStr(plan)}
                        </span>
                      </div>
                      <div className="font-bold text-sm text-white truncate">{plan.name}</div>
                      <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>
                          <strong className="text-slate-200">{plan.lessonCount || planLessons.length}</strong> aula(s)
                        </span>
                        {salaCount > 0 && <span className="text-sky-300">{salaCount} Sala de Aula</span>}
                        {estandeCount > 0 && <span className="text-amber-300">{estandeCount} Estande</span>}
                        {totalStudentShots > 0 && (
                          <span className="text-rose-300">
                            {totalStudentShots} tiro(s)/aluno • {totalProfShots} tiro(s)/professor
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPlanIds(prev => ({ ...prev, [plan.id]: !prev[plan.id] }))
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center space-x-1 cursor-pointer"
                      >
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        <span>{isExpanded ? 'Ocultar Aulas' : 'Ver Aulas'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handlePrintPlan(plan)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs font-bold flex items-center space-x-1 cursor-pointer"
                        title="Imprimir Plano de Aula"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Imprimir</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleEditPlan(plan)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold flex items-center space-x-1 cursor-pointer"
                        title="Editar Plano de Aula"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>

                      {confirmDeletePlanId === plan.id ? (
                        <div className="inline-flex items-center gap-1 bg-rose-950/70 border border-rose-500/40 rounded-lg px-2 py-1">
                          <span className="text-[11px] font-bold text-rose-200">Excluir?</span>
                          <button
                            type="button"
                            disabled={deletingPlanId === plan.id}
                            onClick={() => handleDeletePlan(plan.id)}
                            className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Sim
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePlanId(null)}
                            className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[11px] font-bold cursor-pointer"
                          >
                            Não
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePlanId(plan.id)}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-rose-400 transition cursor-pointer"
                          title="Excluir Plano de Aula"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="px-4 pb-4 pt-2 border-t border-slate-800/80 space-y-2.5 bg-slate-900/40">
                      {planLessons.map((l, idx) => {
                        const isEst =
                          l.environment === 'ESTANDE' ||
                          (!l.environment && (l.shotsPerStudent > 0 || Boolean(l.weaponUsed)));
                        const isTr =
                          isEst &&
                          (l.rangeActivityType === 'TIRO' || (!l.rangeActivityType && l.shotsPerStudent > 0));
                        return (
                          <div
                            key={idx}
                            className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono font-bold">
                                  Aula {l.lessonNumber || idx + 1}
                                </span>
                                {l.name && l.name !== `Aula ${l.lessonNumber || idx + 1}` && (
                                  <span className="font-bold text-white">{l.name}</span>
                                )}
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                                    isEst
                                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                      : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                                  }`}
                                >
                                  {isEst ? 'Estande' : 'Sala de Aula'}
                                </span>
                                {isEst && (
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                                      isTr
                                        ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                                        : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                    }`}
                                  >
                                    {isTr ? 'Tiro' : 'Manejo'}
                                  </span>
                                )}
                                {l.avaliacaoTipo === 'PROVA_TIRO' && (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase bg-amber-500/20 text-amber-200 border border-amber-500/45">
                                    Prova de Tiro
                                    {Array.isArray(l.provaTirosConfig) && l.provaTirosConfig.length > 0
                                      ? ` (${l.provaTirosConfig.length} tiros • mín. ${l.notaMinimaAprovacao ?? 0} pts)`
                                      : ''}
                                  </span>
                                )}
                                {l.avaliacaoTipo === 'RECUPERACAO' && (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase bg-purple-500/20 text-purple-200 border border-purple-500/45">
                                    Recuperação
                                    {Array.isArray(l.provaTirosConfig) && l.provaTirosConfig.length > 0
                                      ? ` (${l.provaTirosConfig.length} tiros • mín. ${l.notaMinimaAprovacao ?? 0} pts)`
                                      : ''}
                                  </span>
                                )}
                              </div>

                              {isTr && (
                                <div className="text-[11px] font-mono">
                                  <span className="text-amber-300 font-bold">
                                    {l.shotsPerStudent} tiro(s)/aluno
                                  </span>
                                  <span className="text-slate-500 mx-1.5">•</span>
                                  <span className="text-emerald-300 font-bold">
                                    {l.instructorShots || 0} tiro(s) professor
                                  </span>
                                </div>
                              )}
                            </div>

                            {l.title && l.title !== `Aula ${l.lessonNumber || idx + 1}` && l.title !== l.name && (
                              <div className="text-xs font-bold text-amber-200/95">
                                <span className="text-slate-400 font-semibold mr-1">Título:</span>
                                {l.title}
                              </div>
                            )}

                            {isEst && (() => {
                              const wLabels = getLessonWeaponLabels(l);
                              if (wLabels.length === 0) return null;
                              return (
                                <div className="text-[11px] text-slate-300 flex flex-wrap items-center gap-1.5">
                                  <strong className="text-slate-400">
                                    {wLabels.length > 1 ? 'Armas:' : 'Arma:'}
                                  </strong>
                                  {wLabels.map((lbl, wIdx) => (
                                    <span
                                      key={wIdx}
                                      className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-200 font-semibold"
                                    >
                                      {lbl}
                                    </span>
                                  ))}
                                </div>
                              );
                            })()}

                            {(l.description || l.content) && (
                              <p className="text-slate-300 whitespace-pre-wrap leading-relaxed">
                                {l.description || l.content}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MODAL: CADASTRAR ARMA (TIPO DE ARMA, CALIBRE, MODELO) */}
      {weaponModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Crosshair className="w-5 h-5 text-amber-400" />
                <h3 className="text-sm font-extrabold text-white uppercase">
                  Cadastrar Arma para Plano de Aula
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setWeaponModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRegisterWeapon} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-300 mb-1">
                  Tipo de Arma *
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  list="cftp-weapon-types-list"
                  value={newWeaponType}
                  onChange={e => setNewWeaponType(e.target.value)}
                  placeholder="Ex: Pistola, Fuzil, Espingarda, Carabina..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-100 focus:outline-none focus:border-amber-500"
                />
                <datalist id="cftp-weapon-types-list">
                  {weaponTypeSuggestions.map(t => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block font-bold text-slate-300 mb-1">
                  Calibre *
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  list="cftp-weapon-calibers-list"
                  value={newWeaponCaliber}
                  onChange={e => setNewWeaponCaliber(e.target.value)}
                  placeholder="Ex: 9x19mm, .40 S&W, 5,56x45mm, .12..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-100 focus:outline-none focus:border-amber-500"
                />
                <datalist id="cftp-weapon-calibers-list">
                  {caliberSuggestions.map(c => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block font-bold text-slate-300 mb-1">
                  Modelo *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  list="cftp-weapon-models-list"
                  value={newWeaponModel}
                  onChange={e => setNewWeaponModel(e.target.value)}
                  placeholder="Ex: Glock G22, Taurus TS9, Imbel IA2, Taurus T4..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-100 focus:outline-none focus:border-amber-500"
                />
                <datalist id="cftp-weapon-models-list">
                  {modelSuggestions.map(m => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setWeaponModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingWeapon}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold flex items-center space-x-1.5 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingWeapon ? 'Salvando...' : 'Salvar Arma'}</span>
                </button>
              </div>

              {/* Lista de armas já cadastradas no catálogo do Plano de Aula */}
              {catalogWeapons.length > 0 && (
                <div className="pt-3 border-t border-slate-800 space-y-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                    Armas cadastradas no catálogo ({catalogWeapons.length})
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                    {catalogWeapons.map(cw => (
                      <div
                        key={cw.id}
                        className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <span className="text-slate-200 font-semibold truncate">
                          {buildWeaponLabel(cw.tipoArma, cw.modelo, cw.calibre)}
                        </span>
                        {confirmDeleteWeaponId === cw.id ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleDeleteCatalogWeapon(cw.id)}
                              className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteWeaponId(null)}
                              className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-bold cursor-pointer"
                            >
                              Não
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteWeaponId(cw.id)}
                            className="p-1 rounded text-rose-400 hover:bg-rose-500/20 shrink-0 cursor-pointer"
                            title="Remover do catálogo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      <ModalImportarCronogramaPdf
        isOpen={pdfImportModalOpen}
        onClose={() => setPdfImportModalOpen(false)}
        currentUser={currentUser}
        selectedSubject={selectedSubject}
        existingPlans={lessonPlans}
        onCompleted={() => {
          onRefresh();
        }}
      />
    </div>
  );
};
