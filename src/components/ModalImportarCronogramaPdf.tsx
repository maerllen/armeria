import React, { useMemo, useRef, useState } from 'react';
import {
  AiParsedScheduleLesson,
  AiScheduleAnalysisResponse,
  CFTP_CAREERS_LIST,
  LessonContentClassification,
  LessonEnvironment,
  LessonPlan,
  LessonPlanItem,
  LessonPlanWeaponSpec,
  MeafWeaponCatalogItem,
  ScheduleWeaponMatchResult,
  User
} from '../types';
import { storage } from '../services/storage';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  FileText,
  FileUp,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Target,
  Trash2,
  Users,
  X
} from 'lucide-react';

interface ModalImportarCronogramaPdfProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User;
  selectedSubject: 'MEAF' | 'TAP' | 'DP';
  existingPlans: LessonPlan[];
  onCompleted: () => void;
}

interface EditableImportedLesson {
  uid: string;
  included: boolean;
  lessonNumber: string;
  name: string;
  title: string;
  classification: LessonContentClassification;
  environment: LessonEnvironment;
  description: string;
  selectedWeapons: MeafWeaponCatalogItem[];
  weaponMentions: string[];
  weaponMatches: ScheduleWeaponMatchResult[];
  studentsCount: string;
  shotsPerStudent: string;
  rawTotalShotsMentioned: number | null;
  ammoIsTotalOnly: boolean;
  hasExplicitAmmoMention: boolean;
  aiNotes?: string;
  manuallyCorrected: boolean;
  expanded: boolean;
}

interface LessonValidationState {
  status: 'VALID' | 'REVIEW' | 'ERROR';
  errors: string[];
  warnings: string[];
  instructorShots: number | null;
  totalShots: number | null;
  showAmmoSection: boolean;
}

interface ImportFinalReport {
  planName: string;
  modeUsed: 'CREATE' | 'UPDATE' | 'SKIP_DUPLICATES';
  totalIdentified: number;
  totalRegistered: number;
  totalSkippedDuplicates: number;
  totalTeoricas: number;
  totalManejo: number;
  totalTiro: number;
  totalWeaponsAssociated: number;
  totalManuallyCorrected: number;
  totalAmmoGeneral: number;
  totalAmmoStudents: number;
  totalAmmoInstructors: number;
}

function getCurrentYear4(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric' })
      .format(new Date())
      .slice(0, 4);
  } catch {
    return String(new Date().getFullYear());
  }
}

function normalizeCmp(text?: string | null): string {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

function mapSuggestedCareers(rawCareers: string[]): string[] {
  if (!Array.isArray(rawCareers) || rawCareers.length === 0) return [];
  const matched: string[] = [];
  for (const rc of rawCareers) {
    const nrc = normalizeCmp(rc);
    if (!nrc) continue;
    const found = CFTP_CAREERS_LIST.find(c => {
      const nc = normalizeCmp(c);
      return nc === nrc || nc.includes(nrc) || nrc.includes(nc.split(' ')[0]);
    });
    if (found && !matched.includes(found)) {
      matched.push(found);
    }
  }
  return matched;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo PDF selecionado.'));
    reader.readAsDataURL(file);
  });
}

function expectedEnvironmentForClassification(c: LessonContentClassification): LessonEnvironment {
  return c === 'MANEJO' || c === 'TIRO' ? 'ESTANDE' : 'SALA_DE_AULA';
}

function evaluateLesson(
  lesson: EditableImportedLesson,
  meafWeaponIdSet: Set<string>
): LessonValidationState {
  const errors: string[] = [];
  const warnings: string[] = [];

  const numParsed = Number(lesson.lessonNumber);
  if (!lesson.lessonNumber.trim() || !Number.isInteger(numParsed) || numParsed < 1) {
    errors.push('Número da aula obrigatório (inteiro positivo).');
  }

  if (!lesson.title.trim()) {
    errors.push('Título resumido da aula obrigatório.');
  }

  if (!lesson.description.trim()) {
    errors.push('Descrição completa da aula obrigatória.');
  } else if (lesson.description.trim().length > 4000) {
    errors.push('Descrição da aula excede 4000 caracteres.');
  }

  if (!(['TEORICA', 'MANEJO', 'TIRO'] as const).includes(lesson.classification)) {
    errors.push('Classificação do conteúdo inválida.');
  }

  const expectedEnv = expectedEnvironmentForClassification(lesson.classification);
  if (lesson.environment !== expectedEnv) {
    errors.push(
      `Modalidade incoerente: aulas de ${
        lesson.classification === 'TEORICA' ? 'TEÓRICA' : lesson.classification
      } devem ser em ${expectedEnv === 'ESTANDE' ? 'ESTANDE' : 'SALA DE AULA'}.`
    );
  }

  const requiresWeapon = lesson.classification === 'MANEJO' || lesson.classification === 'TIRO';
  if (requiresWeapon) {
    if (lesson.selectedWeapons.length === 0) {
      const hasNotFound = lesson.weaponMatches.some(m => m.status === 'NOT_FOUND');
      const hasAmbiguous = lesson.weaponMatches.some(m => m.status === 'AMBIGUOUS');
      if (hasAmbiguous) {
        errors.push('Armamento ambíguo no cadastro MEAF: selecione manualmente a arma correspondente.');
      } else if (hasNotFound) {
        errors.push('ARMA NÃO LOCALIZADA NO CADASTRO (Academia de Polícia Civil / MEAF). Selecione manualmente.');
      } else {
        errors.push('Armamento obrigatório para aulas de MANEJO ou TIRO.');
      }
    } else {
      const invalidUnit = lesson.selectedWeapons.some(w => !meafWeaponIdSet.has(w.weaponId));
      if (invalidUnit) {
        errors.push('Armamento selecionado não pertence ao cadastro oficial da Academia de Polícia Civil / MEAF.');
      }
    }

    // Se houve menções extras ambíguas ou não localizadas além das armas já selecionadas
    const unresolvedAmbiguous = lesson.weaponMatches.filter(
      m =>
        m.status === 'AMBIGUOUS' &&
        !m.candidates.some(c => lesson.selectedWeapons.some(sw => sw.weaponId === c.weaponId))
    );
    if (unresolvedAmbiguous.length > 0 && lesson.selectedWeapons.length > 0) {
      warnings.push(
        `Conferir armamento ambíguo citado no PDF: ${unresolvedAmbiguous.map(u => `"${u.mention}"`).join(', ')}.`
      );
    }

    const unresolvedNotFound = lesson.weaponMatches.filter(m => m.status === 'NOT_FOUND');
    if (unresolvedNotFound.length > 0 && lesson.selectedWeapons.length > 0) {
      warnings.push(
        `Menção não localizada no cadastro MEAF: ${unresolvedNotFound.map(u => `"${u.mention}"`).join(', ')}.`
      );
    }
  }

  const showAmmoSection =
    lesson.classification === 'TIRO' || lesson.hasExplicitAmmoMention || Boolean(lesson.shotsPerStudent.trim());

  let instructorShots: number | null = null;
  let totalShots: number | null = null;

  if (showAmmoSection) {
    const spsTrim = lesson.shotsPerStudent.trim();
    const stuTrim = lesson.studentsCount.trim();

    if (lesson.ammoIsTotalOnly && !spsTrim) {
      warnings.push(
        `O PDF citou apenas um total de ${lesson.rawTotalShotsMentioned || '?'} munições. Confirme a quantidade individual por aluno.`
      );
    }

    if (lesson.classification === 'TIRO') {
      const sps = Number(spsTrim);
      if (!spsTrim || !Number.isInteger(sps) || sps < 1) {
        errors.push('Informe a quantidade inteira de munições por aluno (obrigatório em aulas de TIRO).');
      } else {
        instructorShots = Math.ceil(sps / 2);
      }

      const stu = Number(stuTrim);
      if (!stuTrim || !Number.isInteger(stu) || stu < 1) {
        errors.push('Informe a quantidade de alunos para calcular o total de munições da aula de TIRO.');
      } else if (instructorShots !== null && Number.isInteger(sps) && sps >= 1) {
        totalShots = stu * sps + instructorShots;
      }
    } else if (spsTrim) {
      const sps = Number(spsTrim);
      if (Number.isInteger(sps) && sps > 0) {
        instructorShots = Math.ceil(sps / 2);
        const stu = Number(stuTrim);
        if (stuTrim && Number.isInteger(stu) && stu > 0) {
          totalShots = stu * sps + instructorShots;
        } else {
          warnings.push('Informe a quantidade de alunos para fechar o total de munições prevista nesta aula.');
        }
      }
    }
  }

  if (lesson.aiNotes && !lesson.manuallyCorrected) {
    warnings.push(`Nota da IA: ${lesson.aiNotes}`);
  }

  const status: LessonValidationState['status'] =
    errors.length > 0 ? 'ERROR' : warnings.length > 0 ? 'REVIEW' : 'VALID';

  return {
    status,
    errors,
    warnings,
    instructorShots,
    totalShots,
    showAmmoSection
  };
}

export const ModalImportarCronogramaPdf: React.FC<ModalImportarCronogramaPdfProps> = ({
  isOpen,
  onClose,
  currentUser,
  selectedSubject,
  existingPlans,
  onCompleted
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<'UPLOAD' | 'PREVIEW' | 'DUPLICATE_CONFIRM' | 'REPORT'>('UPLOAD');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Progresso da análise
  const [analyzing, setAnalyzing] = useState(false);
  const [progressStage, setProgressStage] = useState(0);
  const [analysisError, setAnalysisError] = useState('');

  // Dados retornados da IA + Banco
  const [analysisMeta, setAnalysisMeta] = useState<{
    pagesDetected: number;
    modelUsed: string;
    totalIdentified: number;
  } | null>(null);
  const [meafWeapons, setMeafWeapons] = useState<MeafWeaponCatalogItem[]>([]);

  // Metadados do Plano de Aula
  const [planName, setPlanName] = useState('');
  const [effectiveYear, setEffectiveYear] = useState(getCurrentYear4());
  const [selectedCareers, setSelectedCareers] = useState<string[]>([]);
  const [defaultStudentsCount, setDefaultStudentsCount] = useState('30');

  // Lista editável de aulas
  const [lessons, setLessons] = useState<EditableImportedLesson[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ERROR' | 'REVIEW' | 'VALID'>('ALL');

  // Duplicidade e salvamento
  const [duplicateCandidate, setDuplicateCandidate] = useState<LessonPlan | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [finalReport, setFinalReport] = useState<ImportFinalReport | null>(null);

  const meafWeaponIdSet = useMemo(() => new Set(meafWeapons.map(w => w.weaponId)), [meafWeapons]);

  const validationsByUid = useMemo(() => {
    const map = new Map<string, LessonValidationState>();
    for (const l of lessons) {
      map.set(l.uid, evaluateLesson(l, meafWeaponIdSet));
    }
    return map;
  }, [lessons, meafWeaponIdSet]);

  const summaryStats = useMemo(() => {
    let valid = 0;
    let review = 0;
    let error = 0;
    let includedCount = 0;
    let includedWithErrors = 0;
    let totalAmmoStudents = 0;
    let totalAmmoInstructors = 0;
    let totalAmmoGeneral = 0;
    let teoricas = 0;
    let manejo = 0;
    let tiro = 0;

    for (const l of lessons) {
      const v = validationsByUid.get(l.uid);
      if (!v) continue;
      if (v.status === 'VALID') valid++;
      else if (v.status === 'REVIEW') review++;
      else error++;

      if (l.included) {
        includedCount++;
        if (v.status === 'ERROR') includedWithErrors++;
        if (l.classification === 'TEORICA') teoricas++;
        else if (l.classification === 'MANEJO') manejo++;
        else if (l.classification === 'TIRO') tiro++;

        const sps = Number(l.shotsPerStudent);
        const stu = Number(l.studentsCount);
        if (v.instructorShots !== null && v.totalShots !== null && Number.isInteger(sps) && Number.isInteger(stu)) {
          totalAmmoStudents += stu * sps;
          totalAmmoInstructors += v.instructorShots;
          totalAmmoGeneral += v.totalShots;
        }
      }
    }

    return {
      valid,
      review,
      error,
      includedCount,
      includedWithErrors,
      teoricas,
      manejo,
      tiro,
      totalAmmoStudents,
      totalAmmoInstructors,
      totalAmmoGeneral
    };
  }, [lessons, validationsByUid]);

  const canConfirmImport = useMemo(() => {
    if (!/^\d{4}$/.test(effectiveYear.replace(/\D/g, ''))) return false;
    const y = Number(effectiveYear.replace(/\D/g, ''));
    if (y < 1900 || y > 2100) return false;
    if (selectedCareers.length === 0) return false;
    if (summaryStats.includedCount === 0) return false;
    if (summaryStats.includedWithErrors > 0) return false;
    return true;
  }, [effectiveYear, selectedCareers, summaryStats]);

  if (!isOpen) return null;

  const resetAll = () => {
    setStep('UPLOAD');
    setSelectedFile(null);
    setAnalyzing(false);
    setProgressStage(0);
    setAnalysisError('');
    setAnalysisMeta(null);
    setMeafWeapons([]);
    setPlanName('');
    setEffectiveYear(getCurrentYear4());
    setSelectedCareers([]);
    setDefaultStudentsCount('30');
    setLessons([]);
    setStatusFilter('ALL');
    setDuplicateCandidate(null);
    setSaving(false);
    setSaveError('');
    setFinalReport(null);
  };

  const handleClose = () => {
    if (analyzing || saving) return;
    if (step === 'REPORT') {
      onCompleted();
    }
    resetAll();
    onClose();
  };

  const handleFilePick = (file: File | null) => {
    setAnalysisError('');
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setAnalysisError('Selecione um arquivo válido no formato PDF (.pdf).');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setAnalysisError('O arquivo PDF excede o tamanho máximo permitido de 25 MB.');
      return;
    }
    setSelectedFile(file);
  };

  const handleStartAnalysis = async () => {
    if (!selectedFile) {
      setAnalysisError('Selecione primeiro um arquivo PDF do seu computador.');
      return;
    }

    setAnalyzing(true);
    setAnalysisError('');
    setProgressStage(1);

    let stageTimer: ReturnType<typeof setInterval> | null = null;
    try {
      const pdfBase64 = await fileToBase64(selectedFile);
      setProgressStage(2);

      stageTimer = setInterval(() => {
        setProgressStage(prev => (prev < 4 ? prev + 1 : prev));
      }, 2400);

      const res = await fetch('/api/lesson-plans/import-pdf-analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pdfBase64,
          fileName: selectedFile.name,
          subject: selectedSubject,
          actor: currentUser
        })
      });

      const rawResponseText = await res.text();
      if (stageTimer) clearInterval(stageTimer);

      let data: any = null;
      if (rawResponseText && rawResponseText.trim()) {
        try {
          data = JSON.parse(rawResponseText);
        } catch {
          data = null;
        }
      }

      if (!res.ok) {
        if (data?.error) {
          throw new Error(String(data.error));
        }
        if (res.status === 413) {
          throw new Error('O arquivo PDF é grande demais para o limite de envio do servidor. Tente um PDF menor ou compactado.');
        }
        if (res.status === 502 || res.status === 503 || res.status === 504) {
          throw new Error(
            `O servidor ou o serviço de IA excedeu o tempo limite de resposta (${res.status}). Aguarde alguns segundos e clique em "Iniciar Análise do Documento" novamente.`
          );
        }
        throw new Error(`Falha ao analisar o cronograma em PDF (HTTP ${res.status}). Tente novamente em alguns instantes.`);
      }

      if (!data || typeof data !== 'object') {
        throw new Error(
          'O servidor retornou uma resposta inesperada durante a leitura do PDF. Aguarde alguns segundos e tente novamente.'
        );
      }

      const payload = data as AiScheduleAnalysisResponse;
      setProgressStage(5);

      const meafList = Array.isArray(payload.meafWeapons) ? payload.meafWeapons : [];
      setMeafWeapons(meafList);

      const stuDefault =
        payload.suggestedStudentsCount && payload.suggestedStudentsCount > 0
          ? String(payload.suggestedStudentsCount)
          : '30';
      setDefaultStudentsCount(stuDefault);

      const mappedCareers = mapSuggestedCareers(payload.suggestedCareers || []);
      setSelectedCareers(mappedCareers.length > 0 ? mappedCareers : []);

      const yearStr = /^\d{4}$/.test(payload.suggestedYear || '')
        ? payload.suggestedYear
        : getCurrentYear4();
      setEffectiveYear(yearStr);

      setPlanName(
        payload.suggestedPlanName ||
          selectedFile.name.replace(/\.pdf$/i, '').slice(0, 180)
      );

      const parsedLessons: EditableImportedLesson[] = (payload.lessons || []).map(
        (l: AiParsedScheduleLesson, idx: number) => {
          const autoSelectedWeapons: MeafWeaponCatalogItem[] = [];
          const seenW = new Set<string>();
          for (const m of l.weaponMatches || []) {
            if (m.status === 'MATCHED' && m.selectedWeapon && !seenW.has(m.selectedWeapon.weaponId)) {
              seenW.add(m.selectedWeapon.weaponId);
              autoSelectedWeapons.push(m.selectedWeapon);
            }
          }

          const stuVal =
            l.classification === 'TIRO' || l.hasExplicitAmmoMention
              ? (l.studentsCount ? String(l.studentsCount) : stuDefault)
              : '';

          return {
            uid: `imp-lesson-${Date.now()}-${idx}`,
            included: true,
            lessonNumber: String(l.lessonNumber || idx + 1),
            name: l.name || `Aula ${l.lessonNumber || idx + 1}`,
            title: l.title || '',
            classification: l.classification,
            environment: l.environment,
            description: l.description || '',
            selectedWeapons: autoSelectedWeapons,
            weaponMentions: l.weaponMentions || [],
            weaponMatches: l.weaponMatches || [],
            studentsCount: stuVal,
            shotsPerStudent: l.shotsPerStudent !== null && l.shotsPerStudent !== undefined ? String(l.shotsPerStudent) : '',
            rawTotalShotsMentioned: l.rawTotalShotsMentioned ?? null,
            ammoIsTotalOnly: Boolean(l.ammoIsTotalOnly),
            hasExplicitAmmoMention: Boolean(l.hasExplicitAmmoMention),
            aiNotes: l.aiNotes,
            manuallyCorrected: false,
            expanded: false
          };
        }
      );

      // Expandir automaticamente aulas que possuam erros ou avisos para facilitar conferência imediata
      const idSet = new Set(meafList.map(w => w.weaponId));
      const lessonsWithAutoExpand = parsedLessons.map(item => {
        const evalRes = evaluateLesson(item, idSet);
        return {
          ...item,
          expanded: evalRes.status !== 'VALID'
        };
      });

      setAnalysisMeta({
        pagesDetected: payload.pagesDetected || 1,
        modelUsed: payload.modelUsed || 'gemini-4-hydrogen',
        totalIdentified: lessonsWithAutoExpand.length
      });
      setLessons(lessonsWithAutoExpand);

      if (lessonsWithAutoExpand.length === 0) {
        setAnalysisError(
          'Nenhuma aula foi identificada no documento PDF enviado. Verifique se o arquivo contém um cronograma de aulas legível.'
        );
      } else {
        setStep('PREVIEW');
      }
    } catch (err: any) {
      if (stageTimer) clearInterval(stageTimer);
      setAnalysisError(err?.message || 'Erro inesperado durante a leitura do PDF.');
    } finally {
      setAnalyzing(false);
    }
  };

  const updateLesson = (
    uid: string,
    updater: (prev: EditableImportedLesson) => EditableImportedLesson,
    markCorrected = true
  ) => {
    setLessons(prev =>
      prev.map(l => {
        if (l.uid !== uid) return l;
        const next = updater(l);
        return markCorrected ? { ...next, manuallyCorrected: true } : next;
      })
    );
  };

  const handleAddWeaponToLesson = (uid: string, weaponId: string) => {
    if (!weaponId) return;
    const found = meafWeapons.find(w => w.weaponId === weaponId);
    if (!found) return;
    updateLesson(uid, l => {
      if (l.selectedWeapons.some(w => w.weaponId === found.weaponId)) return l;
      return {
        ...l,
        selectedWeapons: [...l.selectedWeapons, found]
      };
    });
  };

  const handleRemoveWeaponFromLesson = (uid: string, weaponId: string) => {
    updateLesson(uid, l => ({
      ...l,
      selectedWeapons: l.selectedWeapons.filter(w => w.weaponId !== weaponId)
    }));
  };

  const handleApplyDefaultStudents = () => {
    const clean = defaultStudentsCount.replace(/\D/g, '');
    if (!clean || Number(clean) < 1) return;
    setLessons(prev =>
      prev.map(l => {
        if (l.classification === 'TIRO' || l.hasExplicitAmmoMention || l.shotsPerStudent.trim()) {
          return { ...l, studentsCount: clean, manuallyCorrected: true };
        }
        return l;
      })
    );
  };

  const handleAddBlankLesson = () => {
    const nextNum =
      lessons.reduce((max, l) => Math.max(max, Number(l.lessonNumber) || 0), 0) + 1;
    setLessons(prev => [
      ...prev,
      {
        uid: `imp-lesson-manual-${Date.now()}`,
        included: true,
        lessonNumber: String(nextNum),
        name: `Aula ${nextNum}`,
        title: '',
        classification: 'TEORICA',
        environment: 'SALA_DE_AULA',
        description: '',
        selectedWeapons: [],
        weaponMentions: [],
        weaponMatches: [],
        studentsCount: '',
        shotsPerStudent: '',
        rawTotalShotsMentioned: null,
        ammoIsTotalOnly: false,
        hasExplicitAmmoMention: false,
        manuallyCorrected: true,
        expanded: true
      }
    ]);
  };

  const toggleCareer = (career: string) => {
    setSelectedCareers(prev =>
      prev.includes(career) ? prev.filter(c => c !== career) : [...prev, career]
    );
  };

  const buildPayloadLessons = (sourceLessons: EditableImportedLesson[]): LessonPlanItem[] => {
    return sourceLessons.map(l => {
      const num = Math.trunc(Number(l.lessonNumber));
      const v = evaluateLesson(l, meafWeaponIdSet);
      const isEstande = l.environment === 'ESTANDE';
      const sps = l.shotsPerStudent.trim() ? Math.trunc(Number(l.shotsPerStudent)) : 0;
      const ins = sps > 0 ? Math.ceil(sps / 2) : 0;
      const stu = l.studentsCount.trim() ? Math.trunc(Number(l.studentsCount)) : undefined;
      const tot = sps > 0 && stu && stu > 0 ? stu * sps + ins : undefined;

      if (!isEstande) {
        return {
          lessonNumber: num,
          name: l.name.trim().slice(0, 120) || `Aula ${num}`,
          title: l.title.trim().slice(0, 150),
          environment: 'SALA_DE_AULA',
          classification: 'TEORICA',
          rangeActivityType: null,
          weapons: [],
          weaponCatalogId: '',
          weaponType: '',
          weaponModel: '',
          weaponUsed: '',
          caliberName: '',
          studentsCount: sps > 0 ? stu : undefined,
          shotsPerStudent: sps,
          instructorShots: ins,
          totalShots: tot,
          description: l.description.trim()
        };
      }

      const weaponSpecs: LessonPlanWeaponSpec[] = l.selectedWeapons.map(w => ({
        weaponId: w.weaponId,
        catalogId: '',
        weaponType: w.tipoArma,
        weaponManufacturer: w.fabricante,
        weaponModel: w.modelo,
        caliberName: w.calibre,
        label: w.displayLabel,
        departmentId: w.departmentId,
        unitId: w.unitId
      }));
      const primary = weaponSpecs[0];

      return {
        lessonNumber: num,
        name: l.name.trim().slice(0, 120) || `Aula ${num}`,
        title: l.title.trim().slice(0, 150),
        environment: 'ESTANDE',
        classification: l.classification,
        rangeActivityType: l.classification === 'TIRO' ? 'TIRO' : 'MANEJO',
        weapons: weaponSpecs,
        weaponCatalogId: primary?.weaponId || '',
        weaponType: Array.from(new Set(weaponSpecs.map(w => w.weaponType).filter(Boolean))).join(', '),
        weaponModel: Array.from(new Set(weaponSpecs.map(w => w.weaponModel).filter(Boolean))).join(', '),
        weaponUsed: weaponSpecs.map(w => w.label).join(' / '),
        caliberName: Array.from(new Set(weaponSpecs.map(w => w.caliberName).filter(Boolean))).join(', '),
        studentsCount: v.showAmmoSection ? stu : undefined,
        shotsPerStudent: sps,
        instructorShots: ins,
        totalShots: tot,
        description: l.description.trim()
      };
    });
  };

  const findDuplicatePlan = (): LessonPlan | null => {
    const cleanYear = effectiveYear.replace(/\D/g, '');
    const normPlanName = normalizeCmp(planName);
    const selectedCareerSet = new Set(selectedCareers.map(c => normalizeCmp(c)));

    const sameSubjectPlans = existingPlans.filter(
      p =>
        String(p.type || '').toLowerCase().includes('formação') &&
        String(p.subject || 'MEAF').toUpperCase().trim() === selectedSubject
    );

    for (const p of sameSubjectPlans) {
      const pNameNorm = normalizeCmp(p.name);
      if (normPlanName && pNameNorm === normPlanName) {
        return p;
      }
      const pYear = p.year ? String(p.year) : String(p.effectiveDate || '').slice(0, 4);
      if (pYear === cleanYear) {
        const pCareers = Array.isArray(p.careers) && p.careers.length > 0
          ? p.careers
          : String(p.career || '').split(',').map(s => s.trim()).filter(Boolean);
        const overlapsCareer = pCareers.some(c => selectedCareerSet.has(normalizeCmp(c)));
        if (overlapsCareer) {
          return p;
        }
      }
    }
    return null;
  };

  const handleRequestConfirm = () => {
    setSaveError('');
    if (!canConfirmImport) {
      setSaveError('Resolva todas as pendências obrigatórias antes de confirmar a importação.');
      return;
    }

    const dup = findDuplicatePlan();
    if (dup) {
      setDuplicateCandidate(dup);
      setStep('DUPLICATE_CONFIRM');
      return;
    }

    executeFinalSave('CREATE', null);
  };

  const executeFinalSave = async (
    mode: 'CREATE' | 'UPDATE' | 'SKIP_DUPLICATES',
    targetExisting: LessonPlan | null
  ) => {
    setSaving(true);
    setSaveError('');

    try {
      const includedLessons = lessons
        .filter(l => l.included)
        .sort((a, b) => (Number(a.lessonNumber) || 0) - (Number(b.lessonNumber) || 0));

      const preparedNewItems = buildPayloadLessons(includedLessons);
      const cleanYear = effectiveYear.replace(/\D/g, '');
      const planYear = Number(cleanYear);
      const careerJoined = selectedCareers.join(', ');
      const finalPlanName =
        planName.trim().slice(0, 255) ||
        `Plano de Aula ${selectedSubject} — ${careerJoined} (${cleanYear})`.slice(0, 255);

      let finalLessonsToPersist: LessonPlanItem[] = preparedNewItems;
      let registeredItemsForReport: LessonPlanItem[] = preparedNewItems;
      let skippedCount = 0;
      let targetPlanId: string | undefined = undefined;
      let resolvedName = finalPlanName;

      if (mode === 'UPDATE' && targetExisting) {
        targetPlanId = targetExisting.id;
        resolvedName = planName.trim() || targetExisting.name;
        const existingArr = Array.isArray(targetExisting.lessonsData) ? targetExisting.lessonsData : [];
        const byNumber = new Map<number, LessonPlanItem>();
        existingArr.forEach(item => byNumber.set(item.lessonNumber, item));
        preparedNewItems.forEach(item => byNumber.set(item.lessonNumber, item));
        finalLessonsToPersist = Array.from(byNumber.values()).sort(
          (a, b) => a.lessonNumber - b.lessonNumber
        );
        registeredItemsForReport = preparedNewItems;
      } else if (mode === 'SKIP_DUPLICATES' && targetExisting) {
        targetPlanId = targetExisting.id;
        resolvedName = targetExisting.name;
        const existingArr = Array.isArray(targetExisting.lessonsData) ? targetExisting.lessonsData : [];
        const existingNums = new Set(existingArr.map(i => i.lessonNumber));
        const onlyNew = preparedNewItems.filter(i => !existingNums.has(i.lessonNumber));
        skippedCount = preparedNewItems.length - onlyNew.length;
        if (onlyNew.length === 0) {
          setSaveError('Todas as aulas selecionadas já existem no plano de aula existente.');
          setSaving(false);
          return;
        }
        finalLessonsToPersist = [...existingArr, ...onlyNew].sort(
          (a, b) => a.lessonNumber - b.lessonNumber
        );
        registeredItemsForReport = onlyNew;
      }

      const firstMeafWeapon = meafWeapons[0];
      const res = await storage.saveLessonPlan({
        id: targetPlanId,
        name: resolvedName,
        subject: selectedSubject,
        effectiveDate: cleanYear,
        career: careerJoined,
        careers: selectedCareers,
        year: planYear,
        type: 'curso de formação',
        lessonCount: finalLessonsToPersist.length,
        lessonsData: finalLessonsToPersist,
        departmentId: firstMeafWeapon?.departmentId || currentUser.departmentId,
        unitId: firstMeafWeapon?.unitId || currentUser.unitId
      });

      if (!res.success) {
        throw new Error(res.error || 'Erro ao gravar o plano de aula importado.');
      }

      const registeredNums = new Set(registeredItemsForReport.map(i => i.lessonNumber));
      const matchedSourceLessons = includedLessons.filter(l =>
        registeredNums.has(Math.trunc(Number(l.lessonNumber)))
      );

      let totalTeoricas = 0;
      let totalManejo = 0;
      let totalTiro = 0;
      let totalWeaponsAssociated = 0;
      let totalAmmoStudents = 0;
      let totalAmmoInstructors = 0;
      let totalAmmoGeneral = 0;

      for (const item of registeredItemsForReport) {
        const cls =
          item.classification ||
          (item.environment === 'SALA_DE_AULA'
            ? 'TEORICA'
            : item.rangeActivityType === 'TIRO'
            ? 'TIRO'
            : 'MANEJO');
        if (cls === 'TEORICA') totalTeoricas++;
        else if (cls === 'MANEJO') totalManejo++;
        else totalTiro++;

        if (Array.isArray(item.weapons)) {
          totalWeaponsAssociated += item.weapons.length;
        }

        if (item.shotsPerStudent > 0) {
          const stu = item.studentsCount || 0;
          const ins = item.instructorShots ?? Math.ceil(item.shotsPerStudent / 2);
          const stuTotal = stu * item.shotsPerStudent;
          totalAmmoStudents += stuTotal;
          totalAmmoInstructors += ins;
          totalAmmoGeneral += stu > 0 ? stuTotal + ins : ins;
        }
      }

      setFinalReport({
        planName: resolvedName,
        modeUsed: mode,
        totalIdentified: analysisMeta?.totalIdentified ?? lessons.length,
        totalRegistered: registeredItemsForReport.length,
        totalSkippedDuplicates: skippedCount,
        totalTeoricas,
        totalManejo,
        totalTiro,
        totalWeaponsAssociated,
        totalManuallyCorrected: matchedSourceLessons.filter(l => l.manuallyCorrected).length,
        totalAmmoGeneral,
        totalAmmoStudents,
        totalAmmoInstructors
      });

      setStep('REPORT');
    } catch (err: any) {
      setSaveError(err?.message || 'Erro ao confirmar a importação.');
    } finally {
      setSaving(false);
    }
  };

  const visibleLessons = lessons.filter(l => {
    if (statusFilter === 'ALL') return true;
    const v = validationsByUid.get(l.uid);
    return v?.status === statusFilter;
  });

  const progressSteps = [
    'Lendo documento PDF selecionado',
    'Interpretando tabelas, textos e aulas com IA',
    'Classificando modalidades (Sala de Aula / Estande) e conteúdos',
    'Associando armamentos ao cadastro ARMAS (Academia de Polícia Civil / MEAF)',
    'Calculando controle de munições e validando regras'
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700/90 rounded-2xl w-full max-w-6xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden my-auto">
        {/* Cabeçalho do Modal */}
        <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400 shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                Importação Inteligente de Cronograma de Aulas via PDF
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                Matéria: <strong className="text-amber-300">{selectedSubject}</strong> • Armamentos validados exclusivamente em{' '}
                <strong className="text-slate-200">Academia de Polícia Civil / MEAF</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={analyzing || saving}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo rolável */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* ================================================================ */}
          {/* ETAPA 1: UPLOAD E ANÁLISE DO PDF                                 */}
          {/* ================================================================ */}
          {step === 'UPLOAD' && (
            <div className="max-w-3xl mx-auto space-y-5">
              <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 text-xs text-slate-300 space-y-2">
                <div className="font-bold text-amber-300 flex items-center gap-1.5">
                  <FileText className="w-4 h-4" />
                  <span>Como funciona a importação inteligente</span>
                </div>
                <ul className="list-disc pl-5 space-y-1 text-slate-400">
                  <li>Interpreta PDFs com tabelas, células mescladas, cabeçalhos e textos distribuídos em colunas.</li>
                  <li>Extrai número da aula, título resumido, descrição completa original, modalidade (Sala de Aula / Estande) e classificação (Teórica / Manejo / Tiro).</li>
                  <li>Relaciona automaticamente os armamentos citados exclusivamente com o módulo <strong className="text-slate-200">ARMAS</strong> do departamento <strong className="text-slate-200">Academia de Polícia Civil</strong> e unidade <strong className="text-slate-200">MEAF</strong>.</li>
                  <li>Calcula munições do professor (<code className="text-amber-300">ARREDONDAR.PARA.CIMA(munições por aluno / 2)</code>) e total geral por aula, com pré-visualização editável antes do cadastro.</li>
                </ul>
              </div>

              {/* Zona de Upload */}
              <div
                onDragOver={e => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={e => {
                  e.preventDefault();
                  setIsDragging(false);
                  const f = e.dataTransfer.files?.[0] || null;
                  handleFilePick(f);
                }}
                className={`border-2 border-dashed rounded-2xl p-8 text-center transition ${
                  isDragging
                    ? 'border-amber-400 bg-amber-500/10'
                    : selectedFile
                    ? 'border-emerald-500/60 bg-emerald-950/15'
                    : 'border-slate-700 bg-slate-950/60 hover:border-amber-500/50'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={e => handleFilePick(e.target.files?.[0] || null)}
                />

                <div className="flex flex-col items-center gap-3">
                  <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-700 text-amber-400">
                    <FileUp className="w-7 h-7" />
                  </div>

                  {selectedFile ? (
                    <div className="space-y-1">
                      <p className="text-sm font-extrabold text-emerald-300">{selectedFile.name}</p>
                      <p className="text-xs text-slate-400 font-mono">
                        {(selectedFile.size / 1024).toFixed(1)} KB • Pronto para análise
                      </p>
                      <div className="pt-2 flex items-center justify-center gap-2">
                        <button
                          type="button"
                          disabled={analyzing}
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                        >
                          Trocar PDF
                        </button>
                        <button
                          type="button"
                          disabled={analyzing}
                          onClick={() => {
                            setSelectedFile(null);
                            if (fileInputRef.current) fileInputRef.current.value = '';
                          }}
                          className="px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 text-xs font-bold cursor-pointer"
                        >
                          Remover
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <p className="text-sm font-bold text-slate-200">
                        Arraste o arquivo PDF do cronograma aqui ou clique para selecionar
                      </p>
                      <p className="text-xs text-slate-400">
                        Aceita arquivos .PDF de até 25 MB
                      </p>
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-extrabold cursor-pointer"
                        >
                          Selecionar Arquivo PDF
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Progresso visual da leitura e interpretação */}
              {analyzing && (
                <div className="bg-slate-950 border border-amber-500/40 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5 text-amber-300 text-sm font-extrabold">
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>Analisando cronograma de aulas...</span>
                    </div>
                    <span className="text-xs font-mono text-amber-400 font-bold">
                      Etapa {Math.min(progressStage, progressSteps.length)} / {progressSteps.length}
                    </span>
                  </div>

                  <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-400 transition-all duration-500"
                      style={{ width: `${Math.min(100, Math.round((progressStage / progressSteps.length) * 100))}%` }}
                    />
                  </div>

                  <div className="space-y-2 text-xs">
                    {progressSteps.map((label, idx) => {
                      const stepNum = idx + 1;
                      const done = progressStage > stepNum;
                      const active = progressStage === stepNum;
                      return (
                        <div
                          key={label}
                          className={`flex items-center gap-2 ${
                            done ? 'text-emerald-400' : active ? 'text-amber-300 font-bold' : 'text-slate-500'
                          }`}
                        >
                          {done ? (
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                          ) : active ? (
                            <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                          ) : (
                            <div className="w-4 h-4 rounded-full border border-slate-700 shrink-0" />
                          )}
                          <span>{label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {analysisError && (
                <div className="rounded-xl border border-rose-500/50 bg-rose-950/40 p-3.5 flex items-start gap-2.5 text-xs text-rose-200">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{analysisError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={handleClose}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!selectedFile || analyzing}
                  onClick={handleStartAnalysis}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 text-xs font-extrabold flex items-center gap-2 shadow-lg cursor-pointer"
                >
                  {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  <span>{analyzing ? 'Analisando PDF...' : 'Iniciar Análise do Documento'}</span>
                </button>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* ETAPA 2: PRÉ-VISUALIZAÇÃO INDIVIDUAL E VALIDAÇÃO                 */}
          {/* ================================================================ */}
          {step === 'PREVIEW' && (
            <div className="space-y-5">
              {/* Metadados do Plano de Aula */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                  <div className="flex items-center gap-2 font-extrabold text-amber-400 uppercase tracking-wide">
                    <Layers className="w-4 h-4" />
                    <span>Dados do Plano de Aula a Cadastrar</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-slate-400">
                    <span>
                      Páginas lidas: <strong className="text-slate-200">{analysisMeta?.pagesDetected || 1}</strong>
                    </span>
                    <span>•</span>
                    <span>
                      Armas MEAF no cadastro: <strong className="text-emerald-300">{meafWeapons.length}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setStep('UPLOAD')}
                      className="ml-2 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Outro PDF</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-6">
                    <label className="block font-bold text-slate-300 mb-1">
                      Nome do Plano de Aula *
                    </label>
                    <input
                      type="text"
                      maxLength={255}
                      value={planName}
                      onChange={e => setPlanName(e.target.value)}
                      placeholder={`Plano de Aula ${selectedSubject} (${effectiveYear})`}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-semibold focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block font-bold text-slate-300 mb-1">
                      Ano Vigente * <span className="text-[10px] font-normal text-slate-400">(4 díg.)</span>
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={effectiveYear}
                      onChange={e => setEffectiveYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="2026"
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-amber-300 font-mono font-extrabold tracking-widest focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="md:col-span-4">
                    <label className="block font-bold text-slate-300 mb-1">
                      Qtd. Padrão de Alunos (aulas de Tiro)
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={defaultStudentsCount}
                        onChange={e => setDefaultStudentsCount(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="Ex: 30"
                        className="w-24 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sky-300 font-mono font-extrabold focus:outline-none focus:border-sky-500"
                      />
                      <button
                        type="button"
                        onClick={handleApplyDefaultStudents}
                        className="flex-1 px-2.5 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>Aplicar às aulas</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Carreiras multi-select */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-slate-300">
                      Carreira(s) * <span className="text-[10px] font-normal text-slate-400">(selecione uma ou mais)</span>
                    </label>
                    <span className={`font-mono font-bold ${selectedCareers.length === 0 ? 'text-rose-400' : 'text-amber-300'}`}>
                      {selectedCareers.length} selecionada(s)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                    {CFTP_CAREERS_LIST.map(c => {
                      const checked = selectedCareers.includes(c);
                      return (
                        <label
                          key={c}
                          className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border cursor-pointer transition ${
                            checked
                              ? 'bg-amber-500/15 border-amber-500/60 text-white font-semibold'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCareer(c)}
                            className="w-3.5 h-3.5 accent-amber-500 rounded"
                          />
                          <span className="text-[11px] leading-tight">{c}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Barra de Status / Semáforo e Filtros */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950/60 border border-slate-800 rounded-2xl p-3.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStatusFilter('ALL')}
                    className={`px-3 py-1.5 rounded-lg font-bold border cursor-pointer ${
                      statusFilter === 'ALL'
                        ? 'bg-slate-700 border-slate-500 text-white'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    Todas ({lessons.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('VALID')}
                    className={`px-3 py-1.5 rounded-lg font-bold border flex items-center gap-1.5 cursor-pointer ${
                      statusFilter === 'VALID'
                        ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                        : 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                    <span>Validadas ({summaryStats.valid})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('REVIEW')}
                    className={`px-3 py-1.5 rounded-lg font-bold border flex items-center gap-1.5 cursor-pointer ${
                      statusFilter === 'REVIEW'
                        ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                        : 'bg-amber-950/30 border-amber-500/30 text-amber-300'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                    <span>Conferência ({summaryStats.review})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('ERROR')}
                    className={`px-3 py-1.5 rounded-lg font-bold border flex items-center gap-1.5 cursor-pointer ${
                      statusFilter === 'ERROR'
                        ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                        : 'bg-rose-950/30 border-rose-500/30 text-rose-300'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                    <span>Pendências ({summaryStats.error})</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLessons(prev => prev.map(l => ({ ...l, expanded: true })))}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
                  >
                    Expandir Todas
                  </button>
                  <button
                    type="button"
                    onClick={() => setLessons(prev => prev.map(l => ({ ...l, expanded: false })))}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
                  >
                    Recolher Todas
                  </button>
                  <button
                    type="button"
                    onClick={handleAddBlankLesson}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar Aula</span>
                  </button>
                </div>
              </div>

              {/* Aviso se o cadastro MEAF estiver vazio */}
              {meafWeapons.length === 0 && (
                <div className="rounded-xl border border-rose-500/50 bg-rose-950/30 p-3.5 flex items-start gap-2.5 text-xs text-rose-200">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>
                    Nenhuma arma foi encontrada no módulo <strong>ARMAS</strong> vinculada ao departamento{' '}
                    <strong>Academia de Polícia Civil</strong> e unidade <strong>MEAF</strong>. Cadastre primeiro os armamentos no módulo ARMAS antes de importar aulas de Manejo ou Tiro.
                  </span>
                </div>
              )}

              {/* Lista de Cards Expansíveis Individuais das Aulas */}
              <div className="space-y-3">
                {visibleLessons.map(lesson => {
                  const v = validationsByUid.get(lesson.uid)!;
                  const borderColor = !lesson.included
                    ? 'border-slate-800 opacity-60'
                    : v.status === 'ERROR'
                    ? 'border-rose-500/60'
                    : v.status === 'REVIEW'
                    ? 'border-amber-500/60'
                    : 'border-emerald-500/40';

                  const statusBadge =
                    v.status === 'VALID' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-extrabold uppercase">
                        <span className="w-2 h-2 rounded-full bg-emerald-400" />
                        Validada
                      </span>
                    ) : v.status === 'REVIEW' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-extrabold uppercase">
                        <span className="w-2 h-2 rounded-full bg-amber-400" />
                        Conferência
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-extrabold uppercase">
                        <span className="w-2 h-2 rounded-full bg-rose-500" />
                        Pendência
                      </span>
                    );

                  const requiresWeapon = lesson.classification === 'MANEJO' || lesson.classification === 'TIRO';

                  return (
                    <div
                      key={lesson.uid}
                      className={`bg-slate-950/85 border rounded-2xl overflow-hidden transition ${borderColor}`}
                    >
                      {/* Cabeçalho do Card da Aula */}
                      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-slate-950">
                        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={lesson.included}
                            onChange={e =>
                              updateLesson(lesson.uid, prev => ({ ...prev, included: e.target.checked }), false)
                            }
                            className="w-4 h-4 accent-amber-500 rounded shrink-0 cursor-pointer"
                            title="Incluir esta aula na importação"
                          />
                          {statusBadge}
                          <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 font-mono text-xs font-black">
                            Aula {lesson.lessonNumber || '?'}
                          </span>
                          <span className="font-bold text-xs sm:text-sm text-white truncate max-w-md">
                            {lesson.title || '(Sem título resumido)'}
                          </span>

                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                              lesson.environment === 'ESTANDE'
                                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                            }`}
                          >
                            {lesson.environment === 'ESTANDE' ? 'Estande' : 'Sala de Aula'}
                          </span>

                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                              lesson.classification === 'TIRO'
                                ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                                : lesson.classification === 'MANEJO'
                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                : 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                            }`}
                          >
                            {lesson.classification === 'TEORICA' ? 'Teórica' : lesson.classification}
                          </span>

                          {lesson.manuallyCorrected && (
                            <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-semibold">
                              Editada
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0 text-[11px]">
                          {requiresWeapon && lesson.selectedWeapons.length > 0 && (
                            <span className="hidden lg:inline-block px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-200 font-semibold max-w-[200px] truncate">
                              {lesson.selectedWeapons.map(w => w.displayLabel).join(', ')}
                            </span>
                          )}
                          {v.totalShots !== null && (
                            <span className="px-2 py-0.5 rounded bg-rose-950/50 border border-rose-500/30 text-rose-200 font-mono font-bold">
                              {v.totalShots} mun.
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              updateLesson(lesson.uid, prev => ({ ...prev, expanded: !prev.expanded }), false)
                            }
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center gap-1 cursor-pointer"
                          >
                            {lesson.expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            <span>{lesson.expanded ? 'Recolher' : 'Detalhes / Editar'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setLessons(prev => prev.filter(x => x.uid !== lesson.uid))}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                            title="Remover aula da importação"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Resumo compacto de erros/avisos quando recolhido */}
                      {!lesson.expanded && (v.errors.length > 0 || v.warnings.length > 0) && (
                        <div className="px-4 py-2 border-t border-slate-800/70 bg-slate-900/60 flex flex-wrap gap-1.5 text-[11px]">
                          {v.errors.map((errMsg, i) => (
                            <span key={`e-${i}`} className="text-rose-300 flex items-center gap-1">
                              <AlertCircle className="w-3 h-3 shrink-0" />
                              {errMsg}
                            </span>
                          ))}
                          {v.warnings.map((warnMsg, i) => (
                            <span key={`w-${i}`} className="text-amber-300 flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              {warnMsg}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Corpo Expansível Editável */}
                      {lesson.expanded && (
                        <div className="p-4 border-t border-slate-800 space-y-4 text-xs bg-slate-900/40">
                          {/* Mensagens de erro e conferência */}
                          {v.errors.length > 0 && (
                            <div className="rounded-xl border border-rose-500/50 bg-rose-950/35 p-3 space-y-1 text-rose-200">
                              <div className="font-extrabold text-rose-300 flex items-center gap-1.5">
                                <AlertCircle className="w-4 h-4" />
                                <span>Pendências obrigatórias nesta aula:</span>
                              </div>
                              <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                                {v.errors.map((eMsg, idx) => (
                                  <li key={idx}>{eMsg}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {v.warnings.length > 0 && (
                            <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 p-3 space-y-1 text-amber-200">
                              <div className="font-extrabold text-amber-300 flex items-center gap-1.5">
                                <AlertTriangle className="w-4 h-4" />
                                <span>Pontos para conferência:</span>
                              </div>
                              <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                                {v.warnings.map((wMsg, idx) => (
                                  <li key={idx}>{wMsg}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Número, Nome e Título Resumido */}
                          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                            <div className="md:col-span-2">
                              <label className="block font-bold text-slate-300 mb-1">Nº da Aula *</label>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={lesson.lessonNumber}
                                onChange={e =>
                                  updateLesson(lesson.uid, prev => ({
                                    ...prev,
                                    lessonNumber: e.target.value.replace(/\D/g, '').slice(0, 3)
                                  }))
                                }
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-amber-300 font-mono font-extrabold focus:outline-none focus:border-amber-500"
                              />
                            </div>
                            <div className="md:col-span-4">
                              <label className="block font-bold text-slate-300 mb-1">Nome da Aula</label>
                              <input
                                type="text"
                                maxLength={120}
                                value={lesson.name}
                                onChange={e =>
                                  updateLesson(lesson.uid, prev => ({ ...prev, name: e.target.value }))
                                }
                                placeholder={`Aula ${lesson.lessonNumber || ''}`}
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-amber-500"
                              />
                            </div>
                            <div className="md:col-span-6">
                              <label className="block font-bold text-slate-300 mb-1">
                                Título Resumido da Aula *
                              </label>
                              <input
                                type="text"
                                maxLength={150}
                                value={lesson.title}
                                onChange={e =>
                                  updateLesson(lesson.uid, prev => ({ ...prev, title: e.target.value }))
                                }
                                placeholder="Ex: Fundamentos de tiro com pistola"
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-semibold focus:outline-none focus:border-amber-500"
                              />
                            </div>
                          </div>

                          {/* Classificação e Modalidade */}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div>
                              <label className="block font-bold text-slate-300 mb-1">
                                Classificação do Conteúdo *
                              </label>
                              <div className="grid grid-cols-3 gap-2">
                                {(['TEORICA', 'MANEJO', 'TIRO'] as LessonContentClassification[]).map(cls => {
                                  const active = lesson.classification === cls;
                                  return (
                                    <button
                                      key={cls}
                                      type="button"
                                      onClick={() =>
                                        updateLesson(lesson.uid, prev => ({
                                          ...prev,
                                          classification: cls,
                                          environment: expectedEnvironmentForClassification(cls),
                                          studentsCount:
                                            cls === 'TIRO' && !prev.studentsCount.trim()
                                              ? defaultStudentsCount
                                              : prev.studentsCount
                                        }))
                                      }
                                      className={`py-2 px-2.5 rounded-xl font-extrabold border flex items-center justify-center gap-1.5 cursor-pointer transition ${
                                        active
                                          ? cls === 'TIRO'
                                            ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                                            : cls === 'MANEJO'
                                            ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                                            : 'bg-indigo-500/25 border-indigo-400 text-indigo-200'
                                          : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
                                      }`}
                                    >
                                      {cls === 'TIRO' ? (
                                        <Crosshair className="w-3.5 h-3.5" />
                                      ) : cls === 'MANEJO' ? (
                                        <Shield className="w-3.5 h-3.5" />
                                      ) : (
                                        <BookOpen className="w-3.5 h-3.5" />
                                      )}
                                      <span>{cls === 'TEORICA' ? 'Teórica' : cls}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div>
                              <label className="block font-bold text-slate-300 mb-1">
                                Modalidade da Aula * <span className="text-[10px] font-normal text-slate-400">(Teórica → Sala | Manejo/Tiro → Estande)</span>
                              </label>
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateLesson(lesson.uid, prev => ({ ...prev, environment: 'SALA_DE_AULA' }))
                                  }
                                  className={`py-2 px-3 rounded-xl font-extrabold border flex items-center justify-center gap-1.5 cursor-pointer ${
                                    lesson.environment === 'SALA_DE_AULA'
                                      ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                                      : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  <BookOpen className="w-3.5 h-3.5" />
                                  <span>Sala de Aula</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateLesson(lesson.uid, prev => ({ ...prev, environment: 'ESTANDE' }))
                                  }
                                  className={`py-2 px-3 rounded-xl font-extrabold border flex items-center justify-center gap-1.5 cursor-pointer ${
                                    lesson.environment === 'ESTANDE'
                                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                                      : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  <Target className="w-3.5 h-3.5" />
                                  <span>Estande</span>
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Armamento utilizado (obrigatório somente para MANEJO ou TIRO) */}
                          {requiresWeapon && (
                            <div className="bg-slate-950/90 border border-amber-500/30 rounded-xl p-3.5 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label className="font-bold text-amber-300">
                                  Armamento Utilizado (Módulo ARMAS — Academia de Polícia Civil / MEAF) *
                                </label>
                                {lesson.weaponMentions.length > 0 && (
                                  <span className="text-[11px] text-slate-400">
                                    Citado no PDF:{' '}
                                    <strong className="text-slate-200">{lesson.weaponMentions.join('; ')}</strong>
                                  </span>
                                )}
                              </div>

                              {/* Sugestões de desambiguação ou alerta de não localizado */}
                              {lesson.weaponMatches.map((m, mIdx) => {
                                if (m.status === 'AMBIGUOUS') {
                                  return (
                                    <div
                                      key={`amb-${mIdx}`}
                                      className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-2.5 space-y-2"
                                    >
                                      <div className="text-[11px] text-amber-200 font-bold">
                                        Menção "{m.mention}" possui múltiplas correspondências no cadastro MEAF — selecione manualmente:
                                      </div>
                                      <div className="flex flex-wrap gap-1.5">
                                        {m.candidates.map(cand => {
                                          const alreadyPicked = lesson.selectedWeapons.some(
                                            sw => sw.weaponId === cand.weaponId
                                          );
                                          return (
                                            <button
                                              key={cand.weaponId}
                                              type="button"
                                              onClick={() => handleAddWeaponToLesson(lesson.uid, cand.weaponId)}
                                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                                alreadyPicked
                                                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                                  : 'bg-slate-900 hover:bg-amber-500/20 border-amber-500/40 text-amber-100'
                                              }`}
                                            >
                                              {cand.fullName} ({cand.score}%)
                                              {alreadyPicked ? ' ✓' : ' +'}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  );
                                }
                                if (m.status === 'NOT_FOUND') {
                                  return (
                                    <div
                                      key={`nf-${mIdx}`}
                                      className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-[11px] text-rose-200 flex items-center gap-2"
                                    >
                                      <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                      <span>
                                        <strong>ARMA NÃO LOCALIZADA NO CADASTRO</strong> para "{m.mention}". Selecione abaixo uma arma existente na unidade MEAF.
                                      </span>
                                    </div>
                                  );
                                }
                                return null;
                              })}

                              {/* Seletor manual exclusivamente das armas da Academia de Polícia Civil / MEAF */}
                              <select
                                value=""
                                onChange={e => handleAddWeaponToLesson(lesson.uid, e.target.value)}
                                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-semibold focus:outline-none focus:border-amber-500"
                              >
                                <option value="">
                                  {meafWeapons.length === 0
                                    ? '-- Nenhuma arma cadastrada no módulo ARMAS (Academia de Polícia Civil / MEAF) --'
                                    : '-- Selecionar arma do cadastro oficial (Academia de Polícia Civil / MEAF) --'}
                                </option>
                                {meafWeapons.map(w => {
                                  const already = lesson.selectedWeapons.some(sw => sw.weaponId === w.weaponId);
                                  return (
                                    <option key={w.weaponId} value={w.weaponId} disabled={already}>
                                      {w.fullName} [{w.vaultQuantity} un. no cofre]{already ? ' (já vinculada)' : ''}
                                    </option>
                                  );
                                })}
                              </select>

                              {/* Armas selecionadas */}
                              {lesson.selectedWeapons.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {lesson.selectedWeapons.map(sw => (
                                    <span
                                      key={sw.weaponId}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-[11px] font-bold"
                                    >
                                      <span>{sw.fullName}</span>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveWeaponFromLesson(lesson.uid, sw.weaponId)}
                                        className="text-emerald-300 hover:text-rose-400 cursor-pointer"
                                        title="Remover arma"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Controle de Munições (TIRO ou previsão expressa no documento) */}
                          {v.showAmmoSection && (
                            <div className="bg-slate-950/90 border border-rose-500/30 rounded-xl p-3.5 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-rose-300 flex items-center gap-1.5">
                                  <Crosshair className="w-3.5 h-3.5" />
                                  <span>Controle de Munições da Aula</span>
                                </span>
                                <span className="text-[10px] text-slate-400 font-mono">
                                  Professor = ARREDONDAR.PARA.CIMA(Munições/Aluno ÷ 2) • Total = (Alunos × Mun/Aluno) + Professor
                                </span>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                                <div>
                                  <label className="block font-bold text-sky-300 mb-1">
                                    Quantidade de Alunos *
                                  </label>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={lesson.studentsCount}
                                    onChange={e =>
                                      updateLesson(lesson.uid, prev => ({
                                        ...prev,
                                        studentsCount: e.target.value.replace(/\D/g, '').slice(0, 4)
                                      }))
                                    }
                                    placeholder="Ex: 20"
                                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sky-300 font-mono font-extrabold focus:outline-none focus:border-sky-500"
                                  />
                                </div>

                                <div>
                                  <label className="block font-bold text-amber-300 mb-1">
                                    Munições por Aluno *
                                  </label>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={lesson.shotsPerStudent}
                                    onChange={e =>
                                      updateLesson(lesson.uid, prev => ({
                                        ...prev,
                                        shotsPerStudent: e.target.value.replace(/\D/g, '').slice(0, 5),
                                        ammoIsTotalOnly: false
                                      }))
                                    }
                                    placeholder="Ex: 30"
                                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-amber-300 font-mono font-extrabold focus:outline-none focus:border-amber-500"
                                  />
                                </div>

                                <div>
                                  <label className="block font-bold text-emerald-300 mb-1">
                                    Munições do Professor (Auto)
                                  </label>
                                  <div className="w-full bg-slate-900/70 border border-emerald-500/40 rounded-xl px-3 py-2 text-emerald-300 font-mono font-extrabold">
                                    {v.instructorShots !== null ? `${v.instructorShots} un.` : '—'}
                                  </div>
                                </div>

                                <div>
                                  <label className="block font-bold text-rose-300 mb-1">
                                    Total Necessário (Auto)
                                  </label>
                                  <div className="w-full bg-slate-900/70 border border-rose-500/40 rounded-xl px-3 py-2 text-rose-200 font-mono font-extrabold">
                                    {v.totalShots !== null ? `${v.totalShots} mun.` : '—'}
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Descrição Completa da Aula */}
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="font-bold text-slate-300">
                                Descrição Completa da Aula *
                              </label>
                              <span className="text-[11px] font-mono text-slate-400">
                                {lesson.description.length} / 4000 caracteres
                              </span>
                            </div>
                            <textarea
                              rows={4}
                              maxLength={4000}
                              value={lesson.description}
                              onChange={e =>
                                updateLesson(lesson.uid, prev => ({
                                  ...prev,
                                  description: e.target.value.slice(0, 4000)
                                }))
                              }
                              placeholder="Conteúdo programático completo, procedimentos previstos, atividades práticas, objetivos e observações..."
                              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 leading-relaxed focus:outline-none focus:border-amber-500 resize-y"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Resumo de Totais + Checklist de Validação antes de Confirmar */}
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-white">
                    Resumo da Importação ({summaryStats.includedCount} aula(s) selecionada(s))
                  </span>
                  <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                    <span className="text-indigo-300">Teóricas: <strong>{summaryStats.teoricas}</strong></span>
                    <span className="text-emerald-300">Manejo: <strong>{summaryStats.manejo}</strong></span>
                    <span className="text-rose-300">Tiro: <strong>{summaryStats.tiro}</strong></span>
                    {summaryStats.totalAmmoGeneral > 0 && (
                      <span className="text-amber-300">
                        Munições: <strong>{summaryStats.totalAmmoGeneral}</strong> (Alunos: {summaryStats.totalAmmoStudents} + Prof.: {summaryStats.totalAmmoInstructors})
                      </span>
                    )}
                  </div>
                </div>

                {!canConfirmImport && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-950/25 p-3 text-rose-200 text-[11px] space-y-1">
                    <div className="font-bold text-rose-300">
                      Verificações obrigatórias pendentes antes de confirmar:
                    </div>
                    <ul className="list-disc pl-5 space-y-0.5">
                      {!/^\d{4}$/.test(effectiveYear.replace(/\D/g, '')) && (
                        <li>Informe um Ano Vigente válido com 4 dígitos.</li>
                      )}
                      {selectedCareers.length === 0 && (
                        <li>Selecione pelo menos uma Carreira para o Plano de Aula.</li>
                      )}
                      {summaryStats.includedCount === 0 && (
                        <li>Selecione pelo menos uma aula para cadastrar.</li>
                      )}
                      {summaryStats.includedWithErrors > 0 && (
                        <li>
                          Existem {summaryStats.includedWithErrors} aula(s) selecionada(s) com pendências obrigatórias em vermelho (expanda-as acima para corrigir).
                        </li>
                      )}
                    </ul>
                  </div>
                )}

                {saveError && (
                  <div className="rounded-xl border border-rose-500/50 bg-rose-950/40 p-3 text-rose-200 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{saveError}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* ETAPA 3: PROTEÇÃO CONTRA DUPLICIDADE                             */}
          {/* ================================================================ */}
          {step === 'DUPLICATE_CONFIRM' && duplicateCandidate && (
            <div className="max-w-2xl mx-auto bg-slate-950 border border-amber-500/50 rounded-2xl p-6 space-y-4 text-xs">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400 shrink-0">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-base font-extrabold text-white">
                    Plano de Aula Equivalente Já Existente
                  </h4>
                  <p className="text-slate-300 leading-relaxed">
                    Para evitar duplicidade no banco de dados, identificamos um registro equivalente já cadastrado em{' '}
                    <strong className="text-amber-300">PLANOS_AULA</strong>:
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-1.5">
                <div className="font-extrabold text-sm text-white">{duplicateCandidate.name}</div>
                <div className="text-slate-400">
                  Matéria: <strong className="text-amber-300">{duplicateCandidate.subject || 'MEAF'}</strong> •
                  Ano Vigente: <strong className="text-white">{duplicateCandidate.year || duplicateCandidate.effectiveDate}</strong> •
                  Carreira(s): <strong className="text-white">{duplicateCandidate.career}</strong> •
                  Aulas já cadastradas: <strong className="text-emerald-300">{duplicateCandidate.lessonCount || duplicateCandidate.lessonsData?.length || 0}</strong>
                </div>
              </div>

              <p className="text-slate-300 font-semibold">
                Escolha como deseja prosseguir com as {summaryStats.includedCount} aula(s) aprovada(s):
              </p>

              {saveError && (
                <div className="rounded-xl border border-rose-500/50 bg-rose-950/40 p-3 text-rose-200 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{saveError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => executeFinalSave('UPDATE', duplicateCandidate)}
                  className="w-full text-left p-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/50 text-amber-100 transition cursor-pointer"
                >
                  <div className="font-extrabold text-sm text-amber-300">
                    1. Atualizar o registro existente (Recomendado)
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    Atualiza as aulas com numeração coincidente e inclui novas aulas no plano existente sem duplicar o plano.
                  </div>
                </button>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => executeFinalSave('SKIP_DUPLICATES', duplicateCandidate)}
                  className="w-full text-left p-3.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/40 text-sky-100 transition cursor-pointer"
                >
                  <div className="font-extrabold text-sm text-sky-300">
                    2. Ignorar aulas duplicadas (adicionar apenas novas aulas)
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    Mantém intactas as aulas cujo número já existe no plano e adiciona somente as aulas novas.
                  </div>
                </button>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => executeFinalSave('CREATE', null)}
                  className="w-full text-left p-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition cursor-pointer"
                >
                  <div className="font-extrabold text-sm text-white">
                    3. Cadastrar como um novo Plano de Aula separado
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Preserva o registro antigo sem alterações e cria um novo plano independente.
                  </div>
                </button>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setStep('PREVIEW')}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
                >
                  Voltar à Pré-Visualização
                </button>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* ETAPA 4: RELATÓRIO FINAL DA IMPORTAÇÃO                           */}
          {/* ================================================================ */}
          {step === 'REPORT' && finalReport && (
            <div className="max-w-4xl mx-auto space-y-5">
              <div className="bg-emerald-950/30 border border-emerald-500/50 rounded-2xl p-5 flex items-start gap-3">
                <CheckCircle2 className="w-7 h-7 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-base font-extrabold text-emerald-200">
                    Importação Concluída com Sucesso!
                  </h4>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Plano salvo: <strong className="text-white">{finalReport.planName}</strong>
                    {finalReport.modeUsed === 'UPDATE'
                      ? ' (registro existente atualizado)'
                      : finalReport.modeUsed === 'SKIP_DUPLICATES'
                      ? ` (${finalReport.totalSkippedDuplicates} aula(s) duplicada(s) ignorada(s))`
                      : ' (novo plano criado)'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-center">
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Aulas Identificadas</div>
                  <div className="text-2xl font-black font-mono text-white mt-1">{finalReport.totalIdentified}</div>
                </div>
                <div className="bg-slate-950 border border-emerald-500/40 rounded-xl p-3.5">
                  <div className="text-[10px] uppercase font-bold text-emerald-400">Aulas Cadastradas</div>
                  <div className="text-2xl font-black font-mono text-emerald-300 mt-1">{finalReport.totalRegistered}</div>
                </div>
                <div className="bg-slate-950 border border-indigo-500/40 rounded-xl p-3.5">
                  <div className="text-[10px] uppercase font-bold text-indigo-400">Aulas Teóricas</div>
                  <div className="text-2xl font-black font-mono text-indigo-300 mt-1">{finalReport.totalTeoricas}</div>
                </div>
                <div className="bg-slate-950 border border-teal-500/40 rounded-xl p-3.5">
                  <div className="text-[10px] uppercase font-bold text-teal-400">Aulas de Manejo</div>
                  <div className="text-2xl font-black font-mono text-teal-300 mt-1">{finalReport.totalManejo}</div>
                </div>
                <div className="bg-slate-950 border border-rose-500/40 rounded-xl p-3.5">
                  <div className="text-[10px] uppercase font-bold text-rose-400">Aulas de Tiro</div>
                  <div className="text-2xl font-black font-mono text-rose-300 mt-1">{finalReport.totalTiro}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-center">
                <div className="bg-slate-950 border border-amber-500/40 rounded-xl p-3.5">
                  <div className="text-[10px] uppercase font-bold text-amber-400">Armas Associadas</div>
                  <div className="text-2xl font-black font-mono text-amber-300 mt-1">{finalReport.totalWeaponsAssociated}</div>
                </div>
                <div className="bg-slate-950 border border-slate-700 rounded-xl p-3.5">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Correções Manuais</div>
                  <div className="text-2xl font-black font-mono text-slate-200 mt-1">{finalReport.totalManuallyCorrected}</div>
                </div>
                <div className="bg-slate-950 border border-rose-500/40 rounded-xl p-3.5">
                  <div className="text-[10px] uppercase font-bold text-rose-400">Total Geral de Munições</div>
                  <div className="text-2xl font-black font-mono text-rose-200 mt-1">{finalReport.totalAmmoGeneral}</div>
                </div>
                <div className="bg-slate-950 border border-sky-500/40 rounded-xl p-3.5">
                  <div className="text-[10px] uppercase font-bold text-sky-400">Munições dos Alunos</div>
                  <div className="text-2xl font-black font-mono text-sky-300 mt-1">{finalReport.totalAmmoStudents}</div>
                </div>
                <div className="bg-slate-950 border border-emerald-500/40 rounded-xl p-3.5">
                  <div className="text-[10px] uppercase font-bold text-emerald-400">Munições dos Professores</div>
                  <div className="text-2xl font-black font-mono text-emerald-300 mt-1">{finalReport.totalAmmoInstructors}</div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onCompleted();
                    resetAll();
                  }}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Importar Outro Cronograma
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                >
                  Concluir e Visualizar Planos
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Rodapé fixo da Etapa 2 (Pré-Visualização) */}
        {step === 'PREVIEW' && (
          <div className="px-5 py-3.5 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={handleClose}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!canConfirmImport || saving}
              onClick={handleRequestConfirm}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 text-xs font-black uppercase tracking-wide flex items-center gap-2 shadow-lg cursor-pointer"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>{saving ? 'Cadastrando Aulas...' : 'CONFIRMAR IMPORTAÇÃO E CADASTRAR AULAS'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
