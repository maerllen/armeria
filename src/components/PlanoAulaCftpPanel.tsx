import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AvailableWeaponType,
  Caliber,
  CFTP_CAREERS_LIST,
  CftpLessonWeapon,
  Department,
  LessonEnvironment,
  LessonPlan,
  LessonPlanItem,
  LessonRangeActivityType,
  Unit,
  User,
  Weapon,
  getSystemLogo
} from '../types';
import { storage } from '../services/storage';
import { buildStandardDocumentTitle, escapeHtmlText, printDocumentInPage } from '../utils/printHelper';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Edit2,
  FileText,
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
const DEFAULT_CALIBERS = ['9x19mm', '.40 S&W', '5,56x45mm', '7,62x51mm', '.12', '.38 SPL', '.380 ACP'];

interface SelectableWeaponOption {
  key: string;
  catalogId?: string;
  tipoArma: string;
  calibre: string;
  modelo: string;
  label: string;
  source: 'CATALOGO' | 'ACERVO';
}

interface DraftCftpLesson {
  lessonNumber: number;
  title: string;
  environment: LessonEnvironment;
  weaponKey: string;
  weaponCatalogId: string;
  weaponType: string;
  weaponModel: string;
  caliberName: string;
  weaponUsed: string;
  rangeActivityType: LessonRangeActivityType;
  shotsPerStudent: string;
  instructorShots: string;
  description: string;
}

function getTodayIsoBr(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatDateBr(iso?: string | null): string {
  const s = String(iso || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s || '—';
}

function createEmptyLesson(lessonNumber: number): DraftCftpLesson {
  return {
    lessonNumber,
    title: '',
    environment: 'SALA_DE_AULA',
    weaponKey: '',
    weaponCatalogId: '',
    weaponType: '',
    weaponModel: '',
    caliberName: '',
    weaponUsed: '',
    rangeActivityType: 'MANEJO',
    shotsPerStudent: '',
    instructorShots: '0',
    description: ''
  };
}

function buildWeaponLabel(tipo: string, modelo: string, calibre: string): string {
  const parts = [tipo.trim(), modelo.trim()].filter(Boolean);
  const base = parts.join(' • ');
  return calibre.trim() ? `${base} • Calibre ${calibre.trim()}` : base;
}

function normalizeSpecKey(tipo: string, calibre: string, modelo: string): string {
  return `${tipo.trim().toLowerCase()}|${calibre.trim().toLowerCase()}|${modelo.trim().toLowerCase()}`;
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

  // Lista combinada e deduplicada de armas selecionáveis (Catálogo + Armas já cadastradas na armeria)
  const selectableWeapons = useMemo<SelectableWeaponOption[]>(() => {
    const seen = new Set<string>();
    const options: SelectableWeaponOption[] = [];

    for (const cw of catalogWeapons) {
      const tipo = String(cw.tipoArma || '').trim();
      const cal = String(cw.calibre || '').trim();
      const mod = String(cw.modelo || '').trim();
      if (!tipo && !mod) continue;
      const specKey = normalizeSpecKey(tipo, cal, mod);
      if (seen.has(specKey)) continue;
      seen.add(specKey);
      options.push({
        key: `catalog:${cw.id}`,
        catalogId: cw.id,
        tipoArma: tipo,
        calibre: cal,
        modelo: mod,
        label: buildWeaponLabel(tipo, mod, cal),
        source: 'CATALOGO'
      });
    }

    for (const w of weapons) {
      const tipo = String(w.type || '').trim();
      const cal = String(w.caliber || '').trim();
      const mod = String(w.model || '').trim();
      if (!tipo || !mod) continue;
      const specKey = normalizeSpecKey(tipo, cal, mod);
      if (seen.has(specKey)) continue;
      seen.add(specKey);
      options.push({
        key: `armory:${specKey}`,
        tipoArma: tipo,
        calibre: cal,
        modelo: mod,
        label: buildWeaponLabel(tipo, mod, cal),
        source: 'ACERVO'
      });
    }

    return options.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
  }, [catalogWeapons, weapons]);

  // Estado do formulário do Plano de Aula CFTP
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [effectiveDate, setEffectiveDate] = useState<string>(getTodayIsoBr());
  const [career, setCareer] = useState<string>(CFTP_CAREERS_LIST[0]);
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

  const handleSelectWeaponForLesson = (index: number, key: string) => {
    const opt = selectableWeapons.find(w => w.key === key);
    setLessons(prev =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        if (!opt) {
          return {
            ...item,
            weaponKey: '',
            weaponCatalogId: '',
            weaponType: '',
            weaponModel: '',
            caliberName: '',
            weaponUsed: ''
          };
        }
        return {
          ...item,
          weaponKey: opt.key,
          weaponCatalogId: opt.catalogId || '',
          weaponType: opt.tipoArma,
          weaponModel: opt.modelo,
          caliberName: opt.calibre,
          weaponUsed: opt.label
        };
      })
    );
  };

  const resetForm = () => {
    setEditingPlanId(null);
    setEffectiveDate(getTodayIsoBr());
    setCareer(CFTP_CAREERS_LIST[0]);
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
      const createdLabel = buildWeaponLabel(created.tipoArma, created.modelo, created.calibre);
      setLessons(prev =>
        prev.map((item, idx) =>
          idx === weaponModalTargetLessonIdx
            ? {
                ...item,
                weaponKey: `catalog:${created.id}`,
                weaponCatalogId: created.id,
                weaponType: created.tipoArma,
                weaponModel: created.modelo,
                caliberName: created.calibre,
                weaponUsed: createdLabel
              }
            : item
        )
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
    if (!effectiveDate || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
      onError('Informe uma Data Vigente válida.');
      return;
    }
    if (!career.trim()) {
      onError('Selecione a Carreira.');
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
      if (desc.length > 600) {
        onError(`A descrição da Aula ${num} excede 600 caracteres.`);
        return;
      }

      if (l.environment === 'SALA_DE_AULA') {
        payloadLessons.push({
          lessonNumber: num,
          title: l.title.trim() || `Aula ${num}`,
          environment: 'SALA_DE_AULA',
          rangeActivityType: null,
          weaponCatalogId: '',
          weaponType: '',
          weaponModel: '',
          weaponUsed: '',
          caliberName: '',
          shotsPerStudent: 0,
          instructorShots: 0,
          description: desc
        });
      } else {
        if (!l.weaponUsed && (!l.weaponType || !l.weaponModel)) {
          onError(`Selecione uma arma cadastrada para a Aula ${num} (Estande).`);
          return;
        }
        let sps = 0;
        let ins = 0;
        if (l.rangeActivityType === 'TIRO') {
          const parsedStudent = Math.trunc(Number(l.shotsPerStudent));
          const parsedProf = Math.trunc(Number(l.instructorShots));
          if (!Number.isFinite(parsedStudent) || parsedStudent < 1) {
            onError(`Informe a quantidade de tiros por aluno (mínimo 1) na Aula ${num}.`);
            return;
          }
          if (!Number.isFinite(parsedProf) || parsedProf < 0) {
            onError(`Informe a quantidade permitida para uso do professor na Aula ${num}.`);
            return;
          }
          sps = parsedStudent;
          ins = parsedProf;
        }
        payloadLessons.push({
          lessonNumber: num,
          title: l.title.trim() || `Aula ${num}`,
          environment: 'ESTANDE',
          rangeActivityType: l.rangeActivityType,
          weaponCatalogId: l.weaponCatalogId || '',
          weaponType: l.weaponType || '',
          weaponModel: l.weaponModel || '',
          weaponUsed: l.weaponUsed || buildWeaponLabel(l.weaponType, l.weaponModel, l.caliberName),
          caliberName: l.caliberName || '',
          shotsPerStudent: sps,
          instructorShots: ins,
          description: desc
        });
      }
    }

    const planYear = Number(effectiveDate.slice(0, 4)) || new Date().getFullYear();
    const autoName = `Plano de Aula ${selectedSubject} — ${career} (${formatDateBr(effectiveDate)})`;

    setSavingPlan(true);
    const res = await storage.saveLessonPlan({
      id: editingPlanId || undefined,
      name: autoName,
      subject: selectedSubject,
      effectiveDate,
      career,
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
        ? `Plano de Aula (${selectedSubject} — ${career}) atualizado com sucesso!`
        : `Plano de Aula (${selectedSubject} — ${career}) salvo com sucesso!`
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
    setEffectiveDate(plan.effectiveDate || `${plan.year || new Date().getFullYear()}-01-01`);
    setCareer(plan.career || CFTP_CAREERS_LIST[0]);

    const items = Array.isArray(plan.lessonsData) && plan.lessonsData.length > 0
      ? plan.lessonsData
      : [createEmptyLesson(1) as unknown as LessonPlanItem];

    setLessonCount(items.length);
    setLessons(
      items.map((item, idx) => {
        const env: LessonEnvironment =
          item.environment === 'ESTANDE' || item.environment === 'SALA_DE_AULA'
            ? item.environment
            : item.shotsPerStudent > 0 || item.weaponUsed
            ? 'ESTANDE'
            : 'SALA_DE_AULA';
        const act: LessonRangeActivityType =
          item.rangeActivityType === 'TIRO' || item.rangeActivityType === 'MANEJO'
            ? item.rangeActivityType
            : item.shotsPerStudent > 0
            ? 'TIRO'
            : 'MANEJO';

        // Tenta casar com uma arma na lista selecionável
        let matchedKey = '';
        if (item.weaponCatalogId) {
          const byId = selectableWeapons.find(w => w.catalogId === item.weaponCatalogId);
          if (byId) matchedKey = byId.key;
        }
        if (!matchedKey && item.weaponType && item.weaponModel) {
          const targetSpec = normalizeSpecKey(item.weaponType, item.caliberName || '', item.weaponModel);
          const bySpec = selectableWeapons.find(
            w => normalizeSpecKey(w.tipoArma, w.calibre, w.modelo) === targetSpec
          );
          if (bySpec) matchedKey = bySpec.key;
        }
        if (!matchedKey && item.weaponUsed) {
          const byLabel = selectableWeapons.find(
            w => w.label.toLowerCase() === String(item.weaponUsed || '').toLowerCase()
          );
          if (byLabel) matchedKey = byLabel.key;
        }

        return {
          lessonNumber: item.lessonNumber || idx + 1,
          title: item.title && item.title !== `Aula ${idx + 1}` ? item.title : '',
          environment: env,
          weaponKey: matchedKey || (item.weaponUsed ? '__legacy__' : ''),
          weaponCatalogId: item.weaponCatalogId || '',
          weaponType: item.weaponType || '',
          weaponModel: item.weaponModel || '',
          caliberName: item.caliberName || '',
          weaponUsed: item.weaponUsed || '',
          rangeActivityType: act,
          shotsPerStudent: item.shotsPerStudent ? String(item.shotsPerStudent) : '',
          instructorShots: String(item.instructorShots ?? 0),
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

    const rowsHtml = (plan.lessonsData || [])
      .map((l, idx) => {
        const isEstande =
          l.environment === 'ESTANDE' || (!l.environment && (l.shotsPerStudent > 0 || Boolean(l.weaponUsed)));
        const actLabel = isEstande
          ? l.rangeActivityType === 'TIRO' || (!l.rangeActivityType && l.shotsPerStudent > 0)
            ? 'Tiro'
            : 'Manejo'
          : '—';
        const armaInfo = isEstande
          ? escapeHtmlText(
              l.weaponUsed ||
                buildWeaponLabel(l.weaponType || '', l.weaponModel || '', l.caliberName || '') ||
                '—'
            )
          : '—';
        const tirosInfo =
          isEstande && actLabel === 'Tiro'
            ? `Aluno: <strong>${Number(l.shotsPerStudent) || 0}</strong><br/>Prof.: <strong>${Number(l.instructorShots) || 0}</strong>`
            : '—';
        const lessonTitle = l.title && l.title !== `Aula ${l.lessonNumber || idx + 1}`
          ? `<strong>Aula ${l.lessonNumber || idx + 1}</strong><div style="font-size:10px;color:#475569;margin-top:2px;">${escapeHtmlText(l.title)}</div>`
          : `<strong>Aula ${l.lessonNumber || idx + 1}</strong>`;

        return `
          <tr>
            <td style="padding:8px;border:1px solid #cbd5e1;vertical-align:top;width:11%;">${lessonTitle}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;vertical-align:top;width:12%;font-weight:700;">${
              isEstande ? 'Estande' : 'Sala de Aula'
            }${isEstande ? `<div style="font-size:10px;color:#b45309;margin-top:2px;">${actLabel}</div>` : ''}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;vertical-align:top;width:22%;">${armaInfo}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;vertical-align:top;width:13%;text-align:center;">${tirosInfo}</td>
            <td style="padding:8px;border:1px solid #cbd5e1;vertical-align:top;white-space:pre-wrap;line-height:1.4;">${escapeHtmlText(
              l.description || l.content || '—'
            )}</td>
          </tr>
        `;
      })
      .join('');

    const docTitle = buildStandardDocumentTitle(
      `Plano de Aula CFTP (${subjCode})`,
      plan.career || '',
      formatDateBr(plan.effectiveDate) !== '—' ? formatDateBr(plan.effectiveDate) : String(plan.year)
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
          <div><strong>Data Vigente:</strong> ${escapeHtmlText(formatDateBr(plan.effectiveDate) !== '—' ? formatDateBr(plan.effectiveDate) : String(plan.year))}</div>
          <div><strong>Carreira:</strong> ${escapeHtmlText(plan.career || '—')}</div>
          <div><strong>Total de Aulas:</strong> ${plan.lessonCount || (plan.lessonsData || []).length}</div>
        </div>
      </div>

      <table style="width:100%;border-collapse:collapse;font-size:11px;">
        <thead>
          <tr style="background:#f1f5f9;text-align:left;">
            <th style="padding:8px;border:1px solid #cbd5e1;">Aula</th>
            <th style="padding:8px;border:1px solid #cbd5e1;">Local / Tipo</th>
            <th style="padding:8px;border:1px solid #cbd5e1;">Arma Selecionada</th>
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

        {/* Dados Gerais: Data Vigente, Carreira, Quantidade de Aulas */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-bold text-slate-300 mb-1.5">
              Data Vigente *
            </label>
            <div className="relative">
              <input
                type="date"
                required
                value={effectiveDate}
                onChange={e => setEffectiveDate(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-100 font-mono focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-300 mb-1.5">
              Carreira *
            </label>
            <select
              required
              value={career}
              onChange={e => setCareer(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-100 font-semibold focus:outline-none focus:border-amber-500"
            >
              {CFTP_CAREERS_LIST.map(c => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              {career && !CFTP_CAREERS_LIST.includes(career as any) && (
                <option value={career}>{career}</option>
              )}
            </select>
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
                    <div className="flex items-center gap-2.5 flex-1 min-w-0">
                      <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 font-black font-mono shrink-0">
                        Aula {idx + 1}
                      </span>
                      <input
                        type="text"
                        maxLength={120}
                        value={lesson.title}
                        onChange={e => updateLessonField(idx, 'title', e.target.value)}
                        placeholder={`Nome / tema da Aula ${idx + 1} (opcional)`}
                        className="flex-1 min-w-0 bg-slate-900 border border-slate-700/80 rounded-lg px-3 py-1.5 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                      />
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

                  {/* Campos Exclusivos de Estande */}
                  {isEstande && (
                    <div className="bg-slate-900/90 border border-amber-500/25 rounded-xl p-3.5 space-y-3.5">
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
                        {/* Seleção de Arma Específica */}
                        <div className="lg:col-span-8">
                          <label className="block font-bold text-slate-200 mb-1.5">
                            Arma Específica (Cadastradas) *
                          </label>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <select
                              required
                              value={lesson.weaponKey}
                              onChange={e => handleSelectWeaponForLesson(idx, e.target.value)}
                              className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-semibold focus:outline-none focus:border-amber-500"
                            >
                              <option value="">
                                {loadingWeapons
                                  ? 'Carregando armas cadastradas...'
                                  : '-- Selecione uma arma cadastrada --'}
                              </option>
                              {selectableWeapons.map(w => (
                                <option key={w.key} value={w.key}>
                                  {w.label}
                                </option>
                              ))}
                              {lesson.weaponKey === '__legacy__' && lesson.weaponUsed && (
                                <option value="__legacy__">{lesson.weaponUsed}</option>
                              )}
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
                      {isTiro && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-800">
                          <div>
                            <label className="block font-bold text-rose-200 mb-1">
                              Quantidade de Tiros por Aluno *
                            </label>
                            <input
                              type="number"
                              required
                              min={1}
                              max={10000}
                              value={lesson.shotsPerStudent}
                              onChange={e => updateLessonField(idx, 'shotsPerStudent', e.target.value)}
                              placeholder="Ex: 30"
                              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-amber-400 font-mono font-extrabold focus:outline-none focus:border-amber-500"
                            />
                          </div>
                          <div>
                            <label className="block font-bold text-emerald-200 mb-1">
                              Quantidade Permitida para Uso do Professor *
                            </label>
                            <input
                              type="number"
                              required
                              min={0}
                              max={10000}
                              value={lesson.instructorShots}
                              onChange={e => updateLessonField(idx, 'instructorShots', e.target.value)}
                              placeholder="Ex: 10"
                              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-emerald-400 font-mono font-extrabold focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Descrição da Aula (até 600 caracteres) */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-slate-300">
                        Descrição da Aula *
                      </label>
                      <span
                        className={`text-[11px] font-mono font-bold ${
                          descLen >= 600
                            ? 'text-rose-400'
                            : descLen >= 520
                            ? 'text-amber-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {descLen} / 600 caracteres
                      </span>
                    </div>
                    <textarea
                      required
                      rows={3}
                      maxLength={600}
                      value={lesson.description}
                      onChange={e =>
                        updateLessonField(idx, 'description', e.target.value.slice(0, 600))
                      }
                      placeholder={`Descreva os objetivos, conteúdo programático e execução da Aula ${idx + 1} (até 600 caracteres)...`}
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
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-[10px] font-bold">
                          {plan.career}
                        </span>
                        <span className="text-[11px] text-slate-400 flex items-center gap-1 font-mono">
                          <Calendar className="w-3 h-3 text-amber-400" />
                          Vigente: {plan.effectiveDate ? formatDateBr(plan.effectiveDate) : plan.year}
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
                                {l.title && l.title !== `Aula ${l.lessonNumber || idx + 1}` && (
                                  <span className="font-bold text-white">{l.title}</span>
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

                            {isEst && (l.weaponUsed || l.weaponModel) && (
                              <div className="text-[11px] text-slate-300">
                                <strong className="text-slate-400">Arma:</strong>{' '}
                                {l.weaponUsed ||
                                  buildWeaponLabel(l.weaponType || '', l.weaponModel || '', l.caliberName || '')}
                              </div>
                            )}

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
    </div>
  );
};
