import React, { useMemo, useState } from 'react';
import {
  User,
  AcademyCourse,
  LessonPlan,
  LessonPlanItem,
  EquipeProfessoresCursoFormacao,
  DesignacaoEquipeTurmaCftp,
  TurmaCftp,
  GestaoCursosCaixa,
  GestaoCursosRemessa,
  GestaoCursosPaneArma,
  DEFAULT_SYSTEM_LOGO
} from '../types';
import { storage } from '../services/storage';
import { formatMasp, formatTimestamp } from '../utils/masks';
import { showTopAlert } from './TopLayerAlert';
import { ModalRecibosMovimentacaoAula, buildPaneReceiptSentence } from './ModalRecibosMovimentacaoAula';
import { isLiveFireLesson, isWeaponPracticeLesson } from './PrevisaoGastosCursoPanel';
import {
  normCftpTurmaKey,
  normPersonName,
  formatIsoToBrDate,
  formatHourHumanPt,
  resolveLessonPlanForCourseSubject,
  roundSuggestedCourseAmmo
} from '../utils/cftpScheduleFormat';
import {
  extractLessonMaterialRequirements,
  evaluateBoxesForLessonRequirements,
  type LessonMaterialRequirements
} from '../utils/lessonMaterialRequirements';
import {
  CalendarDays,
  Printer,
  Crosshair,
  Disc,
  Package,
  AlertTriangle,
  Wrench,
  ArrowRightLeft,
  CheckCircle2,
  Lock,
  ShieldCheck,
  Search,
  Plus,
  Trash2,
  UserCheck
} from 'lucide-react';

type AllowedMateriaCode = 'MEAF' | 'TAP' | 'DP';

function normUpperAscii(v?: string | null): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveAllowedMateria(siglaRaw: string, disciplinaRaw?: string): AllowedMateriaCode | null {
  const sig = normUpperAscii(siglaRaw);
  const disc = normUpperAscii(disciplinaRaw);
  if (sig === 'MEAF' || /\bMEAF\b/.test(sig) || disc === 'MEAF' || /\bMEAF\b/.test(disc)) {
    return 'MEAF';
  }
  if (sig === 'TAP' || /\bTAP\b/.test(sig) || disc === 'TAP' || /\bTAP\b/.test(disc)) {
    return 'TAP';
  }
  if (sig === 'DP' || /\bDP\b/.test(sig) || disc === 'DP') {
    return 'DP';
  }
  return null;
}

function extractCaliberTokens(raw?: string | null): string[] {
  const s = normUpperAscii(raw);
  if (!s) return [];
  const tokens = new Set<string>();
  if (/\b9\s*X\s*19\b|\b9\s*MM\b|\b9MM\b/.test(s)) tokens.add('9MM');
  if (/(?:^|[^\d])\.?380(?:\b|[^\d])/.test(s)) tokens.add('380');
  if (/(?:^|[^\d])\.?38(?!0)(?:\b|[^\d])/.test(s)) tokens.add('38');
  if (/(?:^|[^\d])\.?40(?:\b|[^\d])/.test(s)) tokens.add('40');
  if (/(?:^|[^\d])\.?45(?:\b|[^\d])/.test(s)) tokens.add('45');
  if (/(?:^|[^\d])\.?357(?:\b|[^\d])/.test(s)) tokens.add('357');
  if (/(?:^|[^\d])\.?22(?:\b|[^\d])/.test(s)) tokens.add('22');
  if (/\b5[.,]56\b|\b556\b/.test(s)) tokens.add('556');
  if (/\b7[.,]62\b|\b762\b/.test(s)) tokens.add('762');
  if (/(?:^|[^\d])12(?:\s*(?:GA|GAUGE|CAL))?(?:\b|[^\d])/.test(s)) tokens.add('12');
  if (/\b20\s*(?:GA|GAUGE)\b/.test(s)) tokens.add('20');
  if (/\b308\b/.test(s)) tokens.add('308');
  return Array.from(tokens);
}

function doesCaliberMatch(stockCaliber: string, expectedCalibers: string[]): boolean {
  if (!expectedCalibers || expectedCalibers.length === 0) return false;
  const stockNorm = normUpperAscii(stockCaliber);
  const stockTokens = extractCaliberTokens(stockCaliber);
  for (const exp of expectedCalibers) {
    const expNorm = normUpperAscii(exp);
    if (!expNorm) continue;
    if (stockNorm === expNorm) return true;
    const expTokens = extractCaliberTokens(exp);
    if (stockTokens.length > 0 && expTokens.length > 0) {
      if (stockTokens.some((t) => expTokens.includes(t))) return true;
    } else if (stockNorm.includes(expNorm) || expNorm.includes(stockNorm)) {
      return true;
    }
  }
  return false;
}

interface LessonWeaponSummarySpec {
  type: string;
  manufacturer: string;
  model: string;
  caliber: string;
  label: string;
}

function extractLessonPlanDetails(planLesson?: LessonPlanItem): {
  isLiveFire: boolean;
  isManejoOnly: boolean;
  usesWeapons: boolean;
  hasWeaponOrAmmoPrediction: boolean;
  weaponSpecs: LessonWeaponSummarySpec[];
  weaponGroupKey: string;
  weaponSummaryLabel: string;
  expectedCalibers: string[];
  mentionsCarregadores: boolean;
  carregadoresCount: number | null;
  carregadoresLabel: string;
} {
  if (!planLesson) {
    return {
      isLiveFire: false,
      isManejoOnly: false,
      usesWeapons: false,
      hasWeaponOrAmmoPrediction: false,
      weaponSpecs: [],
      weaponGroupKey: 'GERAL',
      weaponSummaryLabel: '',
      expectedCalibers: [],
      mentionsCarregadores: false,
      carregadoresCount: null,
      carregadoresLabel: ''
    };
  }

  const liveFire = isLiveFireLesson(planLesson);
  const hasExplicitWeapon =
    (Array.isArray(planLesson.weapons) && planLesson.weapons.length > 0) ||
    Boolean(planLesson.weaponType || planLesson.weaponModel || planLesson.weaponUsed);
  const hasAmmoPrediction =
    liveFire ||
    Number(planLesson.shotsPerStudent || 0) > 0 ||
    Number(planLesson.instructorShots || 0) > 0 ||
    Boolean(planLesson.caliberName && String(planLesson.caliberName).trim());
  const practice = isWeaponPracticeLesson(planLesson) || hasExplicitWeapon;
  const hasWeaponOrAmmoPrediction = hasExplicitWeapon || hasAmmoPrediction || practice;
  const manejoOnly = !liveFire && practice;

  const specs: LessonWeaponSummarySpec[] = [];
  if (Array.isArray(planLesson.weapons) && planLesson.weapons.length > 0) {
    for (const w of planLesson.weapons) {
      const type = String(w.weaponType || '').trim();
      const manufacturer = String(w.weaponManufacturer || '').trim();
      const model = String(w.weaponModel || '').trim();
      const caliber = String(w.caliberName || planLesson.caliberName || '').trim();
      const label =
        String(w.label || '').trim() ||
        [type, manufacturer, model, caliber].filter(Boolean).join(' ');
      if (label || type || model || caliber) {
        specs.push({ type, manufacturer, model, caliber, label });
      }
    }
  } else if (hasExplicitWeapon || planLesson.caliberName) {
    const type = String(planLesson.weaponType || '').trim();
    const model = String(planLesson.weaponModel || planLesson.weaponUsed || '').trim();
    const caliber = String(planLesson.caliberName || '').trim();
    const label = [type, model, caliber].filter(Boolean).join(' ');
    if (label) {
      specs.push({ type, manufacturer: '', model, caliber, label });
    }
  }

  const calSet = new Set<string>();
  for (const s of specs) {
    if (s.caliber) calSet.add(s.caliber);
  }
  if (planLesson.caliberName && String(planLesson.caliberName).trim()) {
    calSet.add(String(planLesson.caliberName).trim());
  }
  const expectedCalibers = Array.from(calSet);

  const groupParts = specs
    .map((s) => {
      const cTok = extractCaliberTokens(s.caliber || s.label).join(',');
      return `${normUpperAscii(s.type)}|${normUpperAscii(s.model)}|${cTok || normUpperAscii(s.caliber)}`;
    })
    .filter(Boolean)
    .sort();
  const weaponGroupKey =
    groupParts.length > 0
      ? groupParts.join('+')
      : expectedCalibers.length > 0
        ? `CAL:${expectedCalibers.map((c) => extractCaliberTokens(c).join(',') || normUpperAscii(c)).sort().join('+')}`
        : 'GERAL';

  const weaponSummaryLabel =
    specs.length > 0
      ? specs.map((s) => s.label).join(' / ')
      : expectedCalibers.length > 0
        ? `Armamento (${expectedCalibers.join(', ')})`
        : '';

  const textBlob = normUpperAscii(
    [planLesson.title, planLesson.name, planLesson.content, planLesson.description].filter(Boolean).join(' ')
  );
  let carregadoresCount: number | null = null;
  let mentionsCarregadores = false;
  if (/CARREGADOR(?:ES)?/.test(textBlob)) {
    mentionsCarregadores = true;
    if (/\b(?:0?2|DOIS)\s+CARREGADOR(?:ES)?\b/.test(textBlob)) carregadoresCount = 2;
    else if (/\b(?:0?3|TRES)\s+CARREGADOR(?:ES)?\b/.test(textBlob)) carregadoresCount = 3;
    else if (/\b(?:0?4|QUATRO)\s+CARREGADOR(?:ES)?\b/.test(textBlob)) carregadoresCount = 4;
    else if (/\b(?:0?1|UM)\s+CARREGADOR\b/.test(textBlob)) carregadoresCount = 1;
    else {
      const numMatch = textBlob.match(/\b(\d+)\s+CARREGADOR(?:ES)?\b/);
      if (numMatch) carregadoresCount = Math.max(1, Number(numMatch[1]));
    }
  }

  const carregadoresLabel = mentionsCarregadores
    ? carregadoresCount
      ? `${carregadoresCount} carregador${carregadoresCount > 1 ? 'es' : ''}`
      : 'Carregadores previstos'
    : '';

  return {
    isLiveFire: liveFire,
    isManejoOnly: manejoOnly,
    usesWeapons: hasWeaponOrAmmoPrediction,
    hasWeaponOrAmmoPrediction,
    weaponSpecs: specs,
    weaponGroupKey,
    weaponSummaryLabel,
    expectedCalibers,
    mentionsCarregadores,
    carregadoresCount,
    carregadoresLabel
  };
}

function evaluateBoxMatchForLesson(
  box: GestaoCursosCaixa,
  lesson: ScheduledDayLesson
): {
  isCarregadorBox: boolean;
  isWeaponMatch: boolean;
  isCarregadorWeaponMatch: boolean;
  score: number;
} {
  const itemTexts = (box.itens || []).map((it) =>
    normUpperAscii(
      [
        it.weaponType,
        it.weaponManufacturer,
        it.weaponModel,
        it.weaponCaliber,
        it.materialNome,
        it.materialTipoNome,
        it.descricaoSnapshot
      ]
        .filter(Boolean)
        .join(' ')
    )
  );
  const boxFullText = normUpperAscii([box.nome, box.descricao, ...itemTexts].filter(Boolean).join(' '));
  const isCarregadorBox = box.tipoCaixa === 'MATERIAIS' && /CARREGADOR/.test(boxFullText);

  let score = 0;

  // Caliber match
  const calMatches =
    lesson.expectedCalibers.length > 0 && doesCaliberMatch(boxFullText, lesson.expectedCalibers);
  if (calMatches) score += 3;

  // Weapon type / model / manufacturer match
  let typeOrModelMatch = false;
  for (const spec of lesson.weaponSpecs) {
    const typeN = normUpperAscii(spec.type);
    const modelN = normUpperAscii(spec.model);
    const mfgN = normUpperAscii(spec.manufacturer);

    if (modelN && modelN.length >= 2 && boxFullText.includes(modelN)) {
      score += 5;
      typeOrModelMatch = true;
    } else if (modelN) {
      const modelWords = modelN.split(/[\s/-]+/).filter((w) => w.length >= 3);
      if (modelWords.some((w) => boxFullText.includes(w))) {
        score += 3;
        typeOrModelMatch = true;
      }
    }
    if (mfgN && mfgN.length >= 3 && boxFullText.includes(mfgN)) {
      score += 2;
      typeOrModelMatch = true;
    }
    if (typeN && typeN.length >= 3 && boxFullText.includes(typeN)) {
      score += 2;
      typeOrModelMatch = true;
    }
  }

  const isWeaponMatch = box.tipoCaixa === 'ARMAS' && (score >= 3 || (calMatches && typeOrModelMatch));
  const isCarregadorWeaponMatch = isCarregadorBox && (score >= 2 || calMatches || typeOrModelMatch);

  return {
    isCarregadorBox,
    isWeaponMatch,
    isCarregadorWeaponMatch,
    score
  };
}

interface WeaponReceiptDraft {
  draftId: string;
  lessonKey: string;
  professorUserId: string;
  boxIds: string[];
}

export interface ScheduledDayLesson {
  key: string;
  cursoId: string;
  cursoNome: string;
  planoAulaId?: string;
  planoAulaNome?: string;
  isoDate: string;
  slotId: 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5';
  slotOrder: number;
  slotTitle: string;
  horarioInicio: string;
  horarioFim: string;
  turmaKey: string;
  turmaLabel: string;
  quantidadeAlunos: number;
  sigla: string;
  materiaCode: AllowedMateriaCode;
  disciplina: string;
  sala: string;
  aulaNumero: number;
  tituloAula: string;
  classificacaoAula: string;
  isLiveFire: boolean;
  isManejoOnly: boolean;
  usesWeapons: boolean;
  hasWeaponOrAmmoPrediction: boolean;
  weaponSpecs: LessonWeaponSummarySpec[];
  weaponGroupKey: string;
  weaponSummaryLabel: string;
  expectedCalibers: string[];
  mentionsCarregadores: boolean;
  carregadoresCount: number | null;
  carregadoresLabel: string;
  tirosPorAluno: number;
  tirosPorProfessor: number;
  municaoPrevista: number;
  municaoRaw10Pct: number;
  municaoSugerida10Pct: number;
  ammoRoundingStep: 25 | 50;
  isCaliber12Ga: boolean;
  professores: Array<{ id?: string; nome: string; masp?: string }>;
  primeiroProfessorUserId: string;
  equipeApelido?: string;
  requisitos: LessonMaterialRequirements;
}

interface PainelAulasDoDiaMeafProps {
  currentUser: User;
  cftpCourses: AcademyCourse[];
  equipesCftpList: EquipeProfessoresCursoFormacao[];
  designacoesCftpList: DesignacaoEquipeTurmaCftp[];
  turmasCftpList: TurmaCftp[];
  onRefresh: () => Promise<void>;
}

const SLOT_TIMES: Record<'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5', { order: number; title: string; start: string; end: string }> = {
  slot1: { order: 1, title: '1º Horário', start: '08:00', end: '09:40' },
  slot2: { order: 2, title: '2º Horário', start: '10:00', end: '11:40' },
  slot3: { order: 3, title: '3º Horário', start: '14:00', end: '15:40' },
  slot4: { order: 4, title: '4º Horário', start: '16:00', end: '17:40' },
  slot5: { order: 5, title: '5º Horário', start: '18:00', end: '19:40' }
};

function normalizeSlotKey(rawHora: any): 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5' {
  const h = String(rawHora || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (h.includes('5o') || h.includes('5º') || h.includes('5ª') || h.includes('18:') || h.includes('18h')) return 'slot5';
  if (h.includes('4o') || h.includes('4º') || h.includes('4ª') || h.includes('16:') || h.includes('16h')) return 'slot4';
  if (h.includes('3o') || h.includes('3º') || h.includes('3ª') || h.includes('14:') || h.includes('14h')) return 'slot3';
  if (h.includes('2o') || h.includes('2º') || h.includes('2ª') || h.includes('10:') || h.includes('10h')) return 'slot2';
  return 'slot1';
}

function normalizeDateIso(raw: string): string {
  const t = String(raw || '').trim();
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return '';
}

function normKey(v?: string | null): string {
  return normCftpTurmaKey(v);
}

function isMeafUnit(unitId?: string | null, unitName?: string | null): boolean {
  if (String(unitId || '').toLowerCase().trim() === 'unit-acad-meaf') return true;
  const n = String(unitName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  return n.includes('MEAF');
}

function getTodayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const PainelAulasDoDiaMeaf: React.FC<PainelAulasDoDiaMeafProps> = ({
  currentUser,
  cftpCourses,
  equipesCftpList,
  designacoesCftpList,
  turmasCftpList,
  onRefresh
}) => {
  const selectedDate = getTodayIso();
  const [activeSubTab, setActiveSubTab] = useState<'lote' | 'devolucoes' | 'provisorio' | 'panes'>('lote');
  const [selectedMaterias, setSelectedMaterias] = useState<Record<AllowedMateriaCode, boolean>>({
    MEAF: true,
    TAP: false,
    DP: false
  });

  // Form states para emissão em lote
  const [weaponReceiptsOverride, setWeaponReceiptsOverride] = useState<WeaponReceiptDraft[] | null>(null);
  const [receiverByLessonKey, setReceiverByLessonKey] = useState<Record<string, string>>({});
  const [ammoConfigByLessonKey, setAmmoConfigByLessonKey] = useState<
    Record<string, { included: boolean; estoqueMunicaoId: string; quantidade: number }>
  >({});
  const [meafPassword, setMeafPassword] = useState<string>('');
  const [submittingBatch, setSubmittingBatch] = useState<boolean>(false);

  // Recibos preview modal
  const [printRemessas, setPrintRemessas] = useState<GestaoCursosRemessa[] | null>(null);

  // Confirmação de devoluções pendentes MEAF (assinatura exclusiva do usuário MEAF logado)
  const [confirmMeafReturnModal, setConfirmMeafReturnModal] = useState<GestaoCursosRemessa | null>(null);
  const [confirmMeafReturnPass, setConfirmMeafReturnPass] = useState<string>('');
  const [confirmMeafReturnSubmitting, setConfirmMeafReturnSubmitting] = useState<boolean>(false);

  // Realocação Provisório CFTP
  const [reallocVaultByStockId, setReallocVaultByStockId] = useState<Record<string, string>>({});
  const [reallocQtyByStockId, setReallocQtyByStockId] = useState<Record<string, number>>({});
  const [reallocLoadingId, setReallocLoadingId] = useState<string | null>(null);

  // Manutenção de panes
  const [activePaneModal, setActivePaneModal] = useState<GestaoCursosPaneArma | null>(null);
  const [manutDesc, setManutDesc] = useState<string>('');
  const [manutCofreId, setManutCofreId] = useState<string>('');
  const [manutPass, setManutPass] = useState<string>('');
  const [manutSubmitting, setManutSubmitting] = useState<boolean>(false);
  const [paneSearch, setPaneSearch] = useState<string>('');

  const allUsers = storage.getAllUsers();
  const units = storage.getAllUnits();
  const vaultSpaces = storage.getVaultSpaces();
  const calibers = storage.getCalibers();
  const ammoStocks = storage.getAmmoStocks();
  const lessonPlans = storage.getLessonPlans();
  const alunosTurmaCftp = storage.getAlunosTurmaCftp();
  const caixas = storage.getGestaoCursosCaixas();
  const remessas = storage.getGestaoCursosRemessas();
  const panes = storage.getGestaoCursosPanes();

  const unitNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const u of units) m.set(u.id, u.name);
    return m;
  }, [units]);

  const caliberNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of calibers) m.set(c.id, c.name);
    return m;
  }, [calibers]);

  const vaultById = useMemo(() => {
    const m = new Map<string, { code: string; type: string; unitId?: string }>();
    for (const v of vaultSpaces) {
      m.set(v.id, { code: v.code, type: v.type, unitId: v.unitId });
    }
    return m;
  }, [vaultSpaces]);

  // Caixas disponíveis no cofre MEAF
  const caixasDisponiveis = useMemo(
    () => caixas.filter((c) => c.status === 'No Cofre'),
    [caixas]
  );

  // Estoques de munição MEAF (excluindo Provisório CFTP para entrega de aulas)
  const meafAmmoStocksRegular = useMemo(() => {
    return ammoStocks.filter((st) => {
      if (Number(st.quantity || 0) <= 0) return false;
      const uName = unitNameById.get(st.unitId || '') || '';
      if (!isMeafUnit(st.unitId, uName)) return false;
      const v = vaultById.get(st.vaultSpaceId || '');
      if (v && normKey(v.code) === 'PROVISORIOCFTP') return false;
      return true;
    });
  }, [ammoStocks, unitNameById, vaultById]);

  // Estoques no cofre Provisório CFTP
  const provisorioCftpStocks = useMemo(() => {
    return ammoStocks.filter((st) => {
      if (Number(st.quantity || 0) <= 0) return false;
      const v = vaultById.get(st.vaultSpaceId || '');
      return Boolean(v && normKey(v.code) === 'PROVISORIOCFTP');
    });
  }, [ammoStocks, vaultById]);

  // Cofres definitivos de Munição MEAF
  const meafAmmoVaultsDefinitivos = useMemo(() => {
    return vaultSpaces.filter((v) => {
      const uName = unitNameById.get(v.unitId || '') || '';
      if (!isMeafUnit(v.unitId, uName)) return false;
      const tNorm = normKey(v.type);
      if (!tNorm.includes('MUNIC')) return false;
      return normKey(v.code) !== 'PROVISORIOCFTP';
    });
  }, [vaultSpaces, unitNameById]);

  // Cofres de Armas MEAF (para retorno pós-manutenção)
  const meafWeaponVaults = useMemo(() => {
    return vaultSpaces.filter((v) => {
      const uName = unitNameById.get(v.unitId || '') || '';
      if (!isMeafUnit(v.unitId, uName)) return false;
      return normKey(v.type).includes('ARMA');
    });
  }, [vaultSpaces, unitNameById]);

  // Calcular todas as aulas do dia atual das matérias MEAF, TAP e DP em todos os cursos CFTP
  const allAllowedLessonsOfDay = useMemo<ScheduledDayLesson[]>(() => {
    const out: ScheduledDayLesson[] = [];
    const seen = new Set<string>();

    for (const course of cftpCourses) {
      const rows = Array.isArray(course.moduleSchedule) ? course.moduleSchedule : [];

      // Contagem sequencial de aulas por turma + sigla no curso
      const orderedCourseRows = rows
        .map((r) => ({
          r,
          iso: normalizeDateIso(r.data),
          slotId: normalizeSlotKey(r.horario),
          turmaKey: normKey(r.turma),
          sigla: String(r.sigla || '').trim().toUpperCase()
        }))
        .filter((x) => x.iso && x.turmaKey && x.sigla)
        .sort(
          (a, b) =>
            a.iso.localeCompare(b.iso) ||
            SLOT_TIMES[a.slotId].order - SLOT_TIMES[b.slotId].order ||
            a.turmaKey.localeCompare(b.turmaKey)
        );

      const seqCounter = new Map<string, number>();

      for (const item of orderedCourseRows) {
        const seqKey = `${item.turmaKey}|${item.sigla}`;
        const seqNum = (seqCounter.get(seqKey) || 0) + 1;
        seqCounter.set(seqKey, seqNum);
        const aulaNum = Number(item.r.aulaEfetivaNum || 0) > 0 ? Number(item.r.aulaEfetivaNum) : seqNum;

        if (item.iso !== selectedDate) continue;
        const materiaCode = resolveAllowedMateria(item.sigla, String(item.r.disciplina || ''));
        if (!materiaCode) continue;

        const dedupKey = `${course.id}|${item.iso}|${item.slotId}|${item.turmaKey}|${item.sigla}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        const slotMeta = SLOT_TIMES[item.slotId];
        const turmaObj = turmasCftpList.find(
          (t) => t.cursoId === course.id && normKey(t.turma) === item.turmaKey
        );
        const turmaLabel = turmaObj?.turma || String(item.r.turma || '').trim();

        const alunosCount = alunosTurmaCftp.filter(
          (a) =>
            (turmaObj && a.turmaCftpId === turmaObj.id) ||
            (a.cursoId === course.id && normKey(a.turma) === item.turmaKey)
        ).length;
        const qtdAlunos = alunosCount > 0 ? alunosCount : 30;

        // Encontrar equipe designada
        const matchedDesigs = designacoesCftpList.filter((d) => {
          if (d.cursoId !== course.id) return false;
          if (normKey(d.turma) !== item.turmaKey) return false;
          if (String(d.materia || '').trim().toUpperCase() !== item.sigla) return false;
          const p = normalizeDateIso(d.primeiraAula || '');
          const u = normalizeDateIso(d.ultimaAula || '');
          if (p && item.iso < p) return false;
          if (u && item.iso > u) return false;
          return true;
        });

        const profs: Array<{ id?: string; nome: string; masp?: string }> = [];
        let equipeApelido: string | undefined;
        for (const d of matchedDesigs) {
          const eq = equipesCftpList.find((e) => e.id === d.equipeId);
          if (!equipeApelido) equipeApelido = d.apelidoEquipe || eq?.apelidoEquipe;
          const slots = [
            { id: eq?.equipe01Id, nome: d.equipe01 || eq?.equipe01 },
            { id: eq?.equipe02Id, nome: d.equipe02 || eq?.equipe02 },
            { id: eq?.equipe03Id, nome: d.equipe03 || eq?.equipe03 },
            { id: eq?.equipe04Id, nome: d.equipe04 || eq?.equipe04 },
            { id: eq?.equipe05Id, nome: d.equipe05 || eq?.equipe05 },
            { id: eq?.equipe06Id, nome: d.equipe06 || eq?.equipe06 }
          ];
          for (const s of slots) {
            const cleanNome = String(s.nome || '').trim();
            if (!cleanNome && !s.id) continue;
            const matchedUser =
              (s.id ? allUsers.find((u) => u.id === s.id) : undefined) ||
              (cleanNome
                ? allUsers.find((u) => normPersonName(u.name) === normPersonName(cleanNome))
                : undefined);
            const resolvedName = matchedUser?.name || cleanNome;
            if (
              resolvedName &&
              !profs.some((p) => normPersonName(p.nome) === normPersonName(resolvedName))
            ) {
              profs.push({
                id: matchedUser?.id || s.id,
                nome: resolvedName,
                masp: matchedUser?.masp
              });
            }
          }
        }

        const firstProfId = profs.find((p) => p.id)?.id || allUsers[0]?.id || '';

        // Cruzar com plano de aula EXCLUSIVO da matéria desta aula
        const plan: LessonPlan | undefined = resolveLessonPlanForCourseSubject(
          course,
          lessonPlans,
          item.sigla,
          String(item.r.disciplina || '')
        );
        const planLesson = plan?.lessonsData?.find((l) => Number(l.lessonNumber) === aulaNum);
        const planInfo = extractLessonPlanDetails(planLesson);
        const shotsStudent = Number(planLesson?.shotsPerStudent || 0);
        const shotsProf =
          planLesson?.instructorShots != null
            ? Number(planLesson.instructorShots)
            : shotsStudent > 0
              ? Math.ceil(shotsStudent / 2)
              : 0;
        const profCount = Math.max(1, profs.length);
        const munPrevista = shotsStudent > 0 ? qtdAlunos * shotsStudent + profCount * shotsProf : 0;
        const ammoRounded = roundSuggestedCourseAmmo(munPrevista, planInfo.expectedCalibers);
        const munSugerida10 = ammoRounded.suggestedQty;
        const classificacao =
          planLesson?.classification ||
          (munPrevista > 0 ? 'TIRO' : planInfo.isManejoOnly ? 'MANEJO' : 'TEORICA');

        out.push({
          key: dedupKey,
          cursoId: course.id,
          cursoNome: course.name,
          planoAulaId: plan?.id,
          planoAulaNome: plan?.name,
          isoDate: item.iso,
          slotId: item.slotId,
          slotOrder: slotMeta.order,
          slotTitle: slotMeta.title,
          horarioInicio: slotMeta.start,
          horarioFim: slotMeta.end,
          turmaKey: item.turmaKey,
          turmaLabel,
          quantidadeAlunos: qtdAlunos,
          sigla: item.sigla,
          materiaCode,
          disciplina: String(item.r.disciplina || item.sigla).trim(),
          sala: String(item.r.sala || '').trim(),
          aulaNumero: aulaNum,
          tituloAula: planLesson?.title || planLesson?.description?.slice(0, 60) || `Aula ${aulaNum}`,
          classificacaoAula: classificacao,
          isLiveFire: munPrevista > 0 || planInfo.isLiveFire,
          isManejoOnly: munPrevista === 0 && planInfo.isManejoOnly,
          usesWeapons: munPrevista > 0 || planInfo.usesWeapons,
          hasWeaponOrAmmoPrediction: munPrevista > 0 || planInfo.hasWeaponOrAmmoPrediction,
          weaponSpecs: planInfo.weaponSpecs,
          weaponGroupKey: planInfo.weaponGroupKey,
          weaponSummaryLabel: planInfo.weaponSummaryLabel,
          expectedCalibers: planInfo.expectedCalibers,
          mentionsCarregadores: planInfo.mentionsCarregadores,
          carregadoresCount: planInfo.carregadoresCount,
          carregadoresLabel: planInfo.carregadoresLabel,
          tirosPorAluno: shotsStudent,
          tirosPorProfessor: shotsProf,
          municaoPrevista: munPrevista,
          municaoRaw10Pct: ammoRounded.rawWith10Pct,
          municaoSugerida10Pct: munSugerida10,
          ammoRoundingStep: ammoRounded.step,
          isCaliber12Ga: ammoRounded.is12Ga,
          professores: profs,
          primeiroProfessorUserId: firstProfId,
          equipeApelido,
          requisitos: extractLessonMaterialRequirements(planLesson, munPrevista)
        });
      }
    }

    return out.sort(
      (a, b) =>
        a.slotOrder - b.slotOrder ||
        a.turmaLabel.localeCompare(b.turmaLabel, 'pt-BR', { numeric: true })
    );
  }, [cftpCourses, selectedDate, lessonPlans, turmasCftpList, alunosTurmaCftp, designacoesCftpList, equipesCftpList, allUsers]);

  // Aulas elegíveis para Recibo de Armamento e Materiais:
  // TAP e DP só ficam disponíveis se o mapa de aula tiver previsão explícita de armas ou munições.
  const weaponEligibleLessonsOfDay = useMemo<ScheduledDayLesson[]>(() => {
    return allAllowedLessonsOfDay.filter((l) => {
      if (l.materiaCode === 'TAP' || l.materiaCode === 'DP') {
        return l.hasWeaponOrAmmoPrediction;
      }
      return l.hasWeaponOrAmmoPrediction || l.usesWeapons || l.isManejoOnly || l.isLiveFire || !l.planoAulaId;
    });
  }, [allAllowedLessonsOfDay]);

  // Aulas elegíveis para Recibos Individuais de Munições (SOMENTE aulas que tenham munições)
  const allAmmoLessonsOfDay = useMemo<ScheduledDayLesson[]>(() => {
    return allAllowedLessonsOfDay.filter((l) => l.municaoPrevista > 0);
  }, [allAllowedLessonsOfDay]);

  const materiaAmmoCountsToday = useMemo(() => {
    const counts: Record<AllowedMateriaCode, number> = { MEAF: 0, TAP: 0, DP: 0 };
    for (const l of allAmmoLessonsOfDay) {
      counts[l.materiaCode] = (counts[l.materiaCode] || 0) + 1;
    }
    return counts;
  }, [allAmmoLessonsOfDay]);

  const ammoLessonsOfDay = useMemo<ScheduledDayLesson[]>(() => {
    return allAmmoLessonsOfDay.filter((l) => selectedMaterias[l.materiaCode]);
  }, [allAmmoLessonsOfDay, selectedMaterias]);

  const toggleMateria = (code: AllowedMateriaCode) => {
    setSelectedMaterias((prev) => ({ ...prev, [code]: !prev[code] }));
  };

  // Remessas já emitidas para a data selecionada
  const remessasDoDia = useMemo(() => {
    return remessas.filter(
      (r) =>
        r.status !== 'CANCELADA' &&
        (String(r.dataAula || '').slice(0, 10) === selectedDate ||
          String(r.createdAt || '').slice(0, 10) === selectedDate)
    );
  }, [remessas, selectedDate]);

  // Mapeamento de aulas que já possuem recibo emitido hoje (bloqueia duplicação pelo mesmo ou outro usuário)
  const { emittedWeaponByLessonKey, emittedAmmoByLessonKey } = useMemo(() => {
    const weaponMap = new Map<string, GestaoCursosRemessa>();
    const ammoMap = new Map<string, GestaoCursosRemessa>();
    const normHHMM = (raw?: string) => {
      const m = String(raw || '').match(/(\d{1,2})\s*[:hH]\s*(\d{2})/);
      return m ? `${String(Number(m[1])).padStart(2, '0')}:${m[2]}` : '';
    };

    const matchesLesson = (r: GestaoCursosRemessa, l: ScheduledDayLesson) => {
      if (normKey(r.turmaCodigo) !== normKey(l.turmaLabel)) return false;
      if (Number(r.numeroAula || 0) !== l.aulaNumero) return false;
      if (r.cursoId && l.cursoId && r.cursoId !== l.cursoId) return false;
      if (r.siglaDisciplina && l.sigla && normUpperAscii(r.siglaDisciplina) !== normUpperAscii(l.sigla)) return false;
      const rH = normHHMM(r.horarioInicio);
      const lH = normHHMM(l.horarioInicio);
      if (rH && lH && rH !== lH) return false;
      return true;
    };

    for (const l of allAllowedLessonsOfDay) {
      const foundWeapon = remessasDoDia.find(
        (r) => (r.tipoRecibo === 'ARMAS_MATERIAIS' || r.caixas.length > 0) && matchesLesson(r, l)
      );
      if (foundWeapon) weaponMap.set(l.key, foundWeapon);

      const foundAmmo = remessasDoDia.find(
        (r) => (r.tipoRecibo === 'MUNICOES' || r.municoes.length > 0) && matchesLesson(r, l)
      );
      if (foundAmmo) ammoMap.set(l.key, foundAmmo);
    }

    return { emittedWeaponByLessonKey: weaponMap, emittedAmmoByLessonKey: ammoMap };
  }, [allAllowedLessonsOfDay, remessasDoDia]);

  // Devoluções de professores aguardando recebimento e assinatura do usuário MEAF logado
  const devolucoesPendentesMeaf = useMemo(() => {
    return remessas.filter((r) => r.status === 'AGUARDANDO_RECEBIMENTO_MEAF');
  }, [remessas]);

  // Panes pendentes de recebimento / manutenção MEAF
  const panesPendentes = useMemo(
    () =>
      panes.filter((p) => {
        if (p.statusPane === 'MANUTENCAO_CONCLUIDA') return false;
        if (!paneSearch.trim()) return true;
        const q = paneSearch.toLowerCase();
        return (
          p.numeroSerieArma.toLowerCase().includes(q) ||
          (p.defeitoTipo || '').toLowerCase().includes(q) ||
          (p.professorRelatoNome || '').toLowerCase().includes(q)
        );
      }),
    [panes, paneSearch]
  );

  const panesConcluidas = useMemo(
    () => panes.filter((p) => p.statusPane === 'MANUTENCAO_CONCLUIDA').slice(0, 15),
    [panes]
  );

  const unemittedWeaponLessonsOfDay = useMemo(
    () => weaponEligibleLessonsOfDay.filter((l) => !emittedWeaponByLessonKey.has(l.key)),
    [weaponEligibleLessonsOfDay, emittedWeaponByLessonKey]
  );

  // Inicialização automática dos recibos de armamento/materiais:
  // Caso haja 2+ turmas no dia com armas diferentes, já cria 1 recibo por grupo de arma (ignorando aulas já emitidas)!
  const defaultWeaponReceipts = useMemo<WeaponReceiptDraft[]>(() => {
    if (unemittedWeaponLessonsOfDay.length === 0) return [];
    const seenGroups = new Set<string>();
    const drafts: WeaponReceiptDraft[] = [];

    // Prioriza MEAF primeiro, depois TAP/DP
    const ordered = [...unemittedWeaponLessonsOfDay].sort((a, b) => {
      const rank = (m: AllowedMateriaCode) => (m === 'MEAF' ? 0 : m === 'TAP' ? 1 : 2);
      return rank(a.materiaCode) - rank(b.materiaCode) || a.slotOrder - b.slotOrder;
    });

    for (const lesson of ordered) {
      const gKey = lesson.weaponGroupKey || 'GERAL';
      if (seenGroups.has(gKey)) continue;
      seenGroups.add(gKey);
      drafts.push({
        draftId: `wr-auto-${drafts.length + 1}`,
        lessonKey: lesson.key,
        professorUserId: lesson.primeiroProfessorUserId || '',
        boxIds: []
      });
    }

    return drafts;
  }, [unemittedWeaponLessonsOfDay]);

  const effectiveWeaponReceipts = useMemo<WeaponReceiptDraft[]>(() => {
    const base = weaponReceiptsOverride !== null ? weaponReceiptsOverride : defaultWeaponReceipts;
    return base
      .map((d) => {
        const lesson =
          weaponEligibleLessonsOfDay.find((l) => l.key === d.lessonKey) ||
          unemittedWeaponLessonsOfDay[0] ||
          null;
        if (!lesson) return null;
        return {
          ...d,
          lessonKey: lesson.key,
          professorUserId: d.professorUserId || lesson.primeiroProfessorUserId || ''
        };
      })
      .filter((x): x is WeaponReceiptDraft => Boolean(x));
  }, [weaponReceiptsOverride, defaultWeaponReceipts, weaponEligibleLessonsOfDay, unemittedWeaponLessonsOfDay]);

  const updateWeaponReceipt = (draftId: string, updater: (draft: WeaponReceiptDraft) => WeaponReceiptDraft) => {
    setWeaponReceiptsOverride((prev) => {
      const current = prev !== null ? prev : effectiveWeaponReceipts;
      return current.map((d) => (d.draftId === draftId ? updater(d) : d));
    });
  };

  const handleAddWeaponReceipt = () => {
    const usedLessonKeys = new Set(effectiveWeaponReceipts.map((d) => d.lessonKey));
    const nextLesson = unemittedWeaponLessonsOfDay.find((l) => !usedLessonKeys.has(l.key));
    if (!nextLesson) {
      showTopAlert(
        'Todas as aulas elegíveis de armamento/materiais do dia já possuem recibo emitido ou estão abertas abaixo.',
        'warning'
      );
      return;
    }
    setWeaponReceiptsOverride([
      ...effectiveWeaponReceipts,
      {
        draftId: `wr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        lessonKey: nextLesson.key,
        professorUserId: nextLesson.primeiroProfessorUserId || '',
        boxIds: []
      }
    ]);
  };

  const handleRemoveWeaponReceipt = (draftId: string) => {
    if (effectiveWeaponReceipts.length <= 1) return;
    setWeaponReceiptsOverride(effectiveWeaponReceipts.filter((d) => d.draftId !== draftId));
  };

  const toggleBoxForReceipt = (draftId: string, boxId: string) => {
    updateWeaponReceipt(draftId, (d) => ({
      ...d,
      boxIds: d.boxIds.includes(boxId) ? d.boxIds.filter((x) => x !== boxId) : [...d.boxIds, boxId]
    }));
  };

  const getReceiverForLesson = (lesson: ScheduledDayLesson) =>
    receiverByLessonKey[lesson.key] || lesson.primeiroProfessorUserId || '';

  const getMatchingAmmoStocksForLesson = (lesson: ScheduledDayLesson) => {
    if (lesson.expectedCalibers.length === 0) {
      return { matching: meafAmmoStocksRegular, others: [] as typeof meafAmmoStocksRegular };
    }
    const matching: typeof meafAmmoStocksRegular = [];
    const others: typeof meafAmmoStocksRegular = [];
    for (const st of meafAmmoStocksRegular) {
      const calName = caliberNameById.get(st.caliberId) || st.caliberId;
      if (doesCaliberMatch(calName, lesson.expectedCalibers)) {
        matching.push(st);
      } else {
        others.push(st);
      }
    }
    return { matching, others };
  };

  const resolveLessonAmmoSuggestion = (lesson: ScheduledDayLesson, stockId?: string) => {
    const selectedStock = stockId
      ? meafAmmoStocksRegular.find((s) => s.id === stockId)
      : undefined;
    const stockCalName = selectedStock
      ? caliberNameById.get(selectedStock.caliberId) || selectedStock.caliberId
      : '';
    const caliberHints = stockCalName ? [stockCalName] : lesson.expectedCalibers;
    return roundSuggestedCourseAmmo(lesson.municaoPrevista, caliberHints);
  };

  const getAmmoCfgForLesson = (lesson: ScheduledDayLesson) => {
    const existing = ammoConfigByLessonKey[lesson.key];
    if (existing) return existing;
    const { matching } = getMatchingAmmoStocksForLesson(lesson);
    const defaultStock =
      matching[0] || (lesson.expectedCalibers.length === 0 ? meafAmmoStocksRegular[0] : undefined);
    const suggestion = resolveLessonAmmoSuggestion(lesson, defaultStock?.id);
    return {
      included: suggestion.suggestedQty > 0 && Boolean(defaultStock),
      estoqueMunicaoId: defaultStock?.id || '',
      quantidade: suggestion.suggestedQty > 0 ? suggestion.suggestedQty : 0
    };
  };

  const handleEmitirLoteDia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingBatch) return;
    if (!meafPassword.trim()) {
      showTopAlert('Digite sua senha MEAF para assinar como remetente dos recibos do dia.', 'warning');
      return;
    }

    const seenDraftLessonKeys = new Set<string>();
    for (const draft of effectiveWeaponReceipts) {
      if (draft.boxIds.length === 0) continue;
      const lesson = weaponEligibleLessonsOfDay.find((l) => l.key === draft.lessonKey);
      if (!lesson) continue;
      const alreadyEmitted = emittedWeaponByLessonKey.get(lesson.key);
      if (alreadyEmitted) {
        showTopAlert(
          `Recibo duplicado bloqueado: a Turma ${lesson.turmaLabel} • Aula ${lesson.aulaNumero} já possui remessa de armas/materiais (${alreadyEmitted.protocolo}).`,
          'warning'
        );
        return;
      }
      if (seenDraftLessonKeys.has(lesson.key)) {
        showTopAlert(
          `A Turma ${lesson.turmaLabel} • Aula ${lesson.aulaNumero} foi selecionada em mais de um recibo de armamento simultaneamente.`,
          'warning'
        );
        return;
      }
      seenDraftLessonKeys.add(lesson.key);

      // Validar requisitos obrigatórios de armamento e carregadores adicionais previstos para o recibo
      const selectedBoxesForDraft = caixasDisponiveis.filter((b) => draft.boxIds.includes(b.id));
      const reqCheck = evaluateBoxesForLessonRequirements(selectedBoxesForDraft, lesson.requisitos, 0);
      const weaponOrMagErrors: string[] = [];
      if (reqCheck.details.weaponRequired && !reqCheck.details.weaponOk) {
        weaponOrMagErrors.push(
          lesson.weaponSummaryLabel
            ? `arma prevista (${lesson.weaponSummaryLabel})`
            : 'arma prevista no plano de aula'
        );
      }
      if (reqCheck.details.magazinesRequired > 0 && !reqCheck.details.magazinesOk) {
        weaponOrMagErrors.push(
          `carregadores adicionais (mín. ${reqCheck.details.magazinesRequired} un., atual: ${reqCheck.details.magazinesReceived} un.)`
        );
      }
      if (weaponOrMagErrors.length > 0) {
        showTopAlert(
          `Requisitos do recibo não atendidos na Turma ${lesson.turmaLabel} • Aula ${lesson.aulaNumero}: inclua ${weaponOrMagErrors.join(' e ')}.`,
          'warning'
        );
        return;
      }
    }

    for (const lesson of ammoLessonsOfDay) {
      if (emittedAmmoByLessonKey.has(lesson.key)) continue;
      const cfg = getAmmoCfgForLesson(lesson);
      if (!cfg.included) continue;
      if (!cfg.estoqueMunicaoId) {
        showTopAlert(
          `Selecione o lote de munição para a Turma ${lesson.turmaLabel} • Aula ${lesson.aulaNumero}.`,
          'warning'
        );
        return;
      }
      if (lesson.municaoPrevista > 0 && Math.trunc(Number(cfg.quantidade || 0)) < lesson.municaoPrevista) {
        showTopAlert(
          `Munição insuficiente no recibo da Turma ${lesson.turmaLabel} • Aula ${lesson.aulaNumero}: previsto mínimo de ${lesson.municaoPrevista} un. (informado: ${Math.trunc(Number(cfg.quantidade || 0))} un.).`,
          'warning'
        );
        return;
      }
    }

    const remessasArmasMateriais = effectiveWeaponReceipts
      .map((draft, idx) => {
        const lesson = weaponEligibleLessonsOfDay.find((l) => l.key === draft.lessonKey);
        if (!lesson || draft.boxIds.length === 0 || emittedWeaponByLessonKey.has(lesson.key)) return null;
        return {
          cursoId: lesson.cursoId,
          cursoNome: lesson.cursoNome,
          turmaCodigo: lesson.turmaLabel,
          quantidadeAlunos: lesson.quantidadeAlunos,
          planoAulaId: lesson.planoAulaId,
          planoAulaNome: lesson.planoAulaNome,
          numeroAula: lesson.aulaNumero,
          tituloAula: lesson.tituloAula,
          classificacaoAula: lesson.isManejoOnly ? 'MANEJO' : lesson.classificacaoAula,
          horarioInicio: lesson.horarioInicio,
          horarioFim: lesson.horarioFim,
          salaAula: lesson.sala,
          siglaDisciplina: lesson.sigla,
          professorUserId: draft.professorUserId || lesson.primeiroProfessorUserId,
          professoresEquipeNomes: lesson.professores.map((p) => p.nome).join(', '),
          caixaIds: draft.boxIds,
          observacoes: [
            `Recibo #${idx + 1} de armas e materiais (${lesson.isManejoOnly ? 'Apenas Manejo' : lesson.classificacaoAula}) emitido via Aulas do Dia (${selectedDate}).`,
            lesson.weaponSummaryLabel ? `Arma prevista: ${lesson.weaponSummaryLabel}.` : '',
            lesson.carregadoresLabel ? `Plano de aula: ${lesson.carregadoresLabel}.` : ''
          ]
            .filter(Boolean)
            .join(' ')
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const remessasMunicoes = ammoLessonsOfDay
      .map((lesson) => {
        if (emittedAmmoByLessonKey.has(lesson.key)) return null;
        const cfg = getAmmoCfgForLesson(lesson);
        if (!cfg.included || !cfg.estoqueMunicaoId || cfg.quantidade <= 0) return null;
        const liveSuggestion = resolveLessonAmmoSuggestion(lesson, cfg.estoqueMunicaoId || undefined);
        const qtyEnviada = Math.trunc(Number(cfg.quantidade));
        const qtyPrevista = lesson.municaoPrevista || qtyEnviada;
        const margem10Pct = Math.max(0, liveSuggestion.rawWith10Pct - qtyPrevista);
        const qtdArredondada = Math.max(0, liveSuggestion.suggestedQty - liveSuggestion.rawWith10Pct);
        const margemExtraMeaf = Math.max(0, qtyEnviada - liveSuggestion.suggestedQty);

        return {
          cursoId: lesson.cursoId,
          cursoNome: lesson.cursoNome,
          turmaCodigo: lesson.turmaLabel,
          quantidadeAlunos: lesson.quantidadeAlunos,
          planoAulaId: lesson.planoAulaId,
          planoAulaNome: lesson.planoAulaNome,
          numeroAula: lesson.aulaNumero,
          tituloAula: lesson.tituloAula,
          classificacaoAula: lesson.classificacaoAula,
          horarioInicio: lesson.horarioInicio,
          horarioFim: lesson.horarioFim,
          salaAula: lesson.sala,
          siglaDisciplina: lesson.sigla,
          professorUserId: getReceiverForLesson(lesson),
          professoresEquipeNomes: lesson.professores.map((p) => p.nome).join(', '),
          municoes: [
            {
              estoqueMunicaoId: cfg.estoqueMunicaoId,
              quantidadeEnviada: qtyEnviada,
              quantidadePrevista: qtyPrevista,
              margem10Pct,
              qtdArredondada,
              margemExtraMeaf
            }
          ],
          observacoes: `Recibo individual de munições (previstas: ${qtyPrevista} • +10%: ${margem10Pct} • arred.: ${qtdArredondada}${margemExtraMeaf > 0 ? ` • seg. MEAF: +${margemExtraMeaf}` : ''}).`
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (remessasArmasMateriais.length === 0 && remessasMunicoes.length === 0) {
      showTopAlert(
        'Selecione ao menos uma caixa de armas/materiais em um recibo pendente ou habilite a munição de ao menos uma aula ainda não emitida.',
        'warning'
      );
      return;
    }

    setSubmittingBatch(true);
    try {
      const res = await storage.emitirLoteAulasDoDiaMeaf({
        dataAula: selectedDate,
        remetentePassword: meafPassword,
        remessaArmasMateriais: remessasArmasMateriais[0] || null,
        remessasArmasMateriais,
        remessasMunicoes
      });

      if (!res.success) {
        showTopAlert(res.error || 'Erro ao emitir recibos do dia.', 'error');
        return;
      }

      await onRefresh();
      setMeafPassword('');
      setWeaponReceiptsOverride(null);

      const updatedRemessas = storage.getGestaoCursosRemessas();
      const created = updatedRemessas.filter((r) => (res.remessaIds || []).includes(r.id));
      showTopAlert(
        `${created.length} recibo(s) emitido(s) com sucesso e pendentes de assinatura em "Minhas Aulas"! Abrindo visualização separada por folha para impressão.`,
        'success'
      );
      if (created.length > 0) {
        setPrintRemessas(created);
      }
    } finally {
      setSubmittingBatch(false);
    }
  };

  const handleRealocarProvisorio = async (stockId: string, maxQty: number) => {
    const destId = reallocVaultByStockId[stockId] || meafAmmoVaultsDefinitivos[0]?.id || '';
    const qty = Math.min(maxQty, Math.max(1, Math.trunc(Number(reallocQtyByStockId[stockId] ?? maxQty))));
    if (!destId) {
      showTopAlert('Selecione um cofre definitivo de munições da MEAF.', 'warning');
      return;
    }
    setReallocLoadingId(stockId);
    try {
      const res = await storage.realocarMunicaoProvisorioCftp({
        estoqueOrigemId: stockId,
        cofreDestinoId: destId,
        quantidade: qty
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao realocar munição.', 'error');
        return;
      }
      showTopAlert(`Realocadas ${qty} munições para o cofre ${res.destinoCodigo}.`, 'success');
      await onRefresh();
    } finally {
      setReallocLoadingId(null);
    }
  };

  const handleConcluirManutencaoPane = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePaneModal) return;
    if (!manutDesc.trim()) {
      showTopAlert('Descreva a manutenção realizada na arma.', 'warning');
      return;
    }
    if (!manutPass.trim()) {
      showTopAlert('Digite sua senha MEAF para registrar a manutenção e retornar a arma ao cofre.', 'warning');
      return;
    }
    setManutSubmitting(true);
    try {
      const res = await storage.receberManutencaoPaneMeaf(activePaneModal.id, {
        manutencaoDescricao: manutDesc.trim(),
        cofreDestinoId: manutCofreId || undefined,
        meafPassword: manutPass
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao concluir manutenção.', 'error');
        return;
      }
      showTopAlert(
        `Manutenção registrada no histórico da arma S/N ${activePaneModal.numeroSerieArma}! +${res.tirosAdicionados || 0} tiros acumulados foram somados (total: ${res.totalShotsAfter || 0}). A arma voltou ao Cofre e só voltará a uma caixa quando você a incluir manualmente.`,
        'success'
      );
      setActivePaneModal(null);
      setManutDesc('');
      setManutPass('');
      await onRefresh();
    } finally {
      setManutSubmitting(false);
    }
  };

  const handleConfirmMeafReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmMeafReturnModal) return;
    if (!confirmMeafReturnPass.trim()) {
      showTopAlert('Digite sua própria senha MEAF para assinar o recebimento da devolução.', 'warning');
      return;
    }
    setConfirmMeafReturnSubmitting(true);
    try {
      const res = await storage.confirmarDevolucaoMeafRemessa(confirmMeafReturnModal.id, {
        meafPassword: confirmMeafReturnPass
      });
      if (!res.success) {
        showTopAlert(res.error || 'Erro ao confirmar recebimento MEAF.', 'error');
        return;
      }
      const vaultMsg = res.provisorioVaultCode
        ? ` Sobra de munições alocada automaticamente no cofre "${res.provisorioVaultCode}".`
        : '';
      showTopAlert(
        `Recebimento confirmado com sucesso no protocolo ${confirmMeafReturnModal.protocolo}!${vaultMsg}`,
        'success'
      );
      setConfirmMeafReturnModal(null);
      setConfirmMeafReturnPass('');
      await onRefresh();
    } finally {
      setConfirmMeafReturnSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation MEAF */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSubTab('lote')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition ${
              activeSubTab === 'lote'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-950 text-slate-300 border border-slate-800 hover:text-white'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Aulas do Dia &amp; Recibos</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('devolucoes')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition ${
              activeSubTab === 'devolucoes'
                ? 'bg-amber-500 text-slate-950'
                : devolucoesPendentesMeaf.length > 0
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/50 hover:bg-emerald-500/25'
                  : 'bg-slate-950 text-slate-300 border border-slate-800 hover:text-white'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Devoluções Pendentes ({devolucoesPendentesMeaf.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('provisorio')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition ${
              activeSubTab === 'provisorio'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-950 text-slate-300 border border-slate-800 hover:text-white'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>Provisório CFTP ({provisorioCftpStocks.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('panes')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition ${
              activeSubTab === 'panes'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-950 text-slate-300 border border-slate-800 hover:text-white'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Armas com Pane ({panesPendentes.length})</span>
          </button>
        </div>

        {activeSubTab === 'lote' && (
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-mono font-bold text-amber-300 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 tabular-nums">
              Dia Atual: {formatIsoToBrDate(selectedDate)}
            </span>
            {remessasDoDia.length > 0 && (
              <button
                type="button"
                onClick={() => setPrintRemessas(remessasDoDia)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold whitespace-nowrap shrink-0 transition"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimir Recibos do Dia ({remessasDoDia.length})</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* BANNER ALERTA: DEVOLUÇÕES PENDENTES DE ASSINATURA MEAF */}
      {activeSubTab === 'lote' && devolucoesPendentesMeaf.length > 0 && (
        <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-xs">
              <p className="font-bold text-emerald-300">
                {devolucoesPendentesMeaf.length} devolução(ões) de aula aguardando sua assinatura MEAF
              </p>
              <p className="text-slate-300 mt-0.5">
                Professores encerraram aulas e encaminharam armas, materiais ou sobras de munições ao setor MEAF. Confirme o recebimento com sua própria senha para retornar os itens ao cofre / Provisório CFTP.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveSubTab('devolucoes')}
            className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0 transition"
          >
            Conferir e Assinar ({devolucoesPendentesMeaf.length})
          </button>
        </div>
      )}

      {/* TAB 1: AULAS DO DIA & EMISSÃO SEPARADA POR FOLHA */}
      {activeSubTab === 'lote' && (
        <form onSubmit={handleEmitirLoteDia} className="space-y-5">
          {allAllowedLessonsOfDay.length === 0 ? (
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
              <CalendarDays className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-sm font-bold text-slate-200">
                Nenhuma aula de MEAF, TAP ou DP agendada no Calendário CFTP para hoje ({formatIsoToBrDate(selectedDate)}).
              </p>
              <p className="text-xs text-slate-400">
                Esta tela exibe exclusivamente as aulas programadas para a data atual das matérias <strong>MEAF</strong>, <strong>TAP</strong> e <strong>DP</strong>.
              </p>
            </div>
          ) : (
            <>
              {/* Bloco 1: Recibo(s) de Armas e Materiais (Folha Separada — inclui Apenas Manejo e múltiplas armas/turmas) */}
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2">
                    <Crosshair className="w-4 h-4 text-amber-400 shrink-0" />
                    <div>
                      <h3 className="text-sm font-bold text-slate-100">
                        1. Recibo Único de Armamento e Materiais (Folha Separada)
                      </h3>
                      <p className="text-xs text-slate-400">
                        Aulas de <strong>MEAF</strong>, <strong>TAP</strong> e <strong>DP</strong> com armamento ou <strong>apenas manejo</strong> — emitido para 1 professor por recibo. Caso haja turmas com armas diferentes no dia, gere um recibo para cada arma.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddWeaponReceipt}
                    disabled={unemittedWeaponLessonsOfDay.length <= effectiveWeaponReceipts.length}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed border border-slate-700 text-amber-300 text-xs font-bold whitespace-nowrap shrink-0 transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar Outro Recibo (Outra Turma / Arma)</span>
                  </button>
                </div>

                {weaponEligibleLessonsOfDay.length === 0 ? (
                  <p className="text-xs text-slate-300 bg-slate-950/70 border border-slate-800 rounded-xl px-3.5 py-3">
                    Nenhuma aula de <strong>MEAF</strong>, <strong>TAP</strong> ou <strong>DP</strong> possui previsão de armas ou munições no mapa de aula para hoje. Aulas de TAP e DP sem previsão de armamento/munição não ficam disponíveis para seleção.
                  </p>
                ) : effectiveWeaponReceipts.length === 0 ? (
                  <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3.5 py-3 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      Todas as aulas elegíveis de armamento e materiais de hoje já possuem recibo emitido ({emittedWeaponByLessonKey.size} aula(s)). Para evitar duplicidade, não é permitido gerar nova remessa para a mesma aula.
                    </span>
                  </p>
                ) : caixasDisponiveis.length === 0 ? (
                  <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3.5 py-2.5">
                    Não há caixas com status &quot;No Cofre&quot; disponíveis no momento (verifique Gestão de Cursos).
                  </p>
                ) : (
                  <div className="space-y-4">
                    {effectiveWeaponReceipts.map((draft, idx) => {
                      const lesson =
                        weaponEligibleLessonsOfDay.find((l) => l.key === draft.lessonKey) ||
                        weaponEligibleLessonsOfDay[0];
                      if (!lesson) return null;

                      const existingWeaponRemessa = emittedWeaponByLessonKey.get(lesson.key);
                      const usedInOtherDraftKeys = new Set(
                        effectiveWeaponReceipts
                          .filter((other) => other.draftId !== draft.draftId)
                          .map((other) => other.lessonKey)
                      );

                      const boxUsedInOtherDraftIndex = (boxId: string): number =>
                        effectiveWeaponReceipts.findIndex(
                          (other) => other.draftId !== draft.draftId && other.boxIds.includes(boxId)
                        );

                      const evaluatedBoxes = caixasDisponiveis.map((box) => ({
                        box,
                        evalInfo: evaluateBoxMatchForLesson(box, lesson)
                      }));

                      const weaponBoxes = evaluatedBoxes
                        .filter((x) => x.box.tipoCaixa === 'ARMAS')
                        .sort((a, b) => b.evalInfo.score - a.evalInfo.score || a.box.nome.localeCompare(b.box.nome));

                      const materialBoxes = evaluatedBoxes
                        .filter((x) => x.box.tipoCaixa === 'MATERIAIS')
                        .sort((a, b) => {
                          const aMag = a.evalInfo.isCarregadorWeaponMatch ? 2 : a.evalInfo.isCarregadorBox ? 1 : 0;
                          const bMag = b.evalInfo.isCarregadorWeaponMatch ? 2 : b.evalInfo.isCarregadorBox ? 1 : 0;
                          return bMag - aMag || b.evalInfo.score - a.evalInfo.score || a.box.nome.localeCompare(b.box.nome);
                        });

                      const hasMatchingCarregadorBox = materialBoxes.some((x) => x.evalInfo.isCarregadorWeaponMatch);

                      return (
                        <div
                          key={draft.draftId}
                          className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 space-y-3.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-mono font-black uppercase px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300">
                                Recibo Armamento/Materiais #{idx + 1}
                              </span>
                              <span
                                className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded border ${
                                  lesson.isManejoOnly
                                    ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                                    : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                }`}
                              >
                                {lesson.isManejoOnly ? 'Apenas Manejo' : 'Tiro Real / Armamento'}
                              </span>
                              {lesson.weaponSummaryLabel && (
                                <span className="text-xs font-semibold text-slate-200">
                                  • {lesson.weaponSummaryLabel}
                                </span>
                              )}
                              {existingWeaponRemessa && (
                                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300">
                                  Já emitido • {existingWeaponRemessa.protocolo} ({existingWeaponRemessa.remetenteNome})
                                </span>
                              )}
                            </div>

                            {effectiveWeaponReceipts.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveWeaponReceipt(draft.draftId)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-red-500/20 border border-slate-700 hover:border-red-500/40 text-red-400 text-[11px] font-semibold transition"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Remover Recibo</span>
                              </button>
                            )}
                          </div>

                          {/* Seletor de Aula (MEAF/TAP/DP — somente com previsão de armas ou munições no mapa de aula) + Seletor de 1 Professor Recebedor */}
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                                Aula Vinculada (Separada por Turma / Horário)
                              </label>
                              <select
                                value={draft.lessonKey}
                                onChange={(e) => {
                                  const nextL = weaponEligibleLessonsOfDay.find((l) => l.key === e.target.value);
                                  updateWeaponReceipt(draft.draftId, (d) => ({
                                    ...d,
                                    lessonKey: e.target.value,
                                    professorUserId: nextL?.primeiroProfessorUserId || d.professorUserId
                                  }));
                                }}
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                              >
                                {(['MEAF', 'TAP', 'DP'] as AllowedMateriaCode[]).map((code) => {
                                  const groupLessons = weaponEligibleLessonsOfDay.filter((l) => l.materiaCode === code);
                                  if (groupLessons.length === 0) return null;
                                  return (
                                    <optgroup key={code} label={`Matéria ${code} (${groupLessons.length})`}>
                                      {groupLessons.map((l) => {
                                        const emittedInfo = emittedWeaponByLessonKey.get(l.key);
                                        const usedOther = usedInOtherDraftKeys.has(l.key);
                                        return (
                                          <option
                                            key={l.key}
                                            value={l.key}
                                            disabled={Boolean(emittedInfo) || usedOther}
                                          >
                                            {l.horarioInicio} • Turma {l.turmaLabel} • Aula {l.aulaNumero} ({l.materiaCode}) —{' '}
                                            {l.isManejoOnly ? '[Apenas Manejo]' : '[Tiro]'}
                                            {l.weaponSummaryLabel ? ` • ${l.weaponSummaryLabel}` : ''}
                                            {emittedInfo
                                              ? ` • [JÁ EMITIDO: ${emittedInfo.protocolo}]`
                                              : usedOther
                                                ? ' • [EM OUTRO RECIBO]'
                                                : ''}
                                          </option>
                                        );
                                      })}
                                    </optgroup>
                                  );
                                })}
                              </select>
                            </div>

                            <div>
                              <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1 flex items-center gap-1">
                                <UserCheck className="w-3 h-3 text-amber-400" />
                                <span>Professor Recebedor (1 Professor por Recibo)</span>
                              </label>
                              <select
                                disabled={Boolean(existingWeaponRemessa)}
                                value={draft.professorUserId}
                                onChange={(e) =>
                                  updateWeaponReceipt(draft.draftId, (d) => ({
                                    ...d,
                                    professorUserId: e.target.value
                                  }))
                                }
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 disabled:opacity-40 focus:border-amber-500 focus:outline-none"
                              >
                                {lesson.professores.length > 0 && (
                                  <optgroup label="Professores da Aula">
                                    {lesson.professores
                                      .filter((p) => p.id)
                                      .map((p) => (
                                        <option key={p.id} value={p.id}>
                                          {p.nome}
                                        </option>
                                      ))}
                                  </optgroup>
                                )}
                                <optgroup label="Todos os Usuários">
                                  {allUsers.map((u) => (
                                    <option key={u.id} value={u.id}>
                                      {u.name} ({formatMasp(u.masp)})
                                    </option>
                                  ))}
                                </optgroup>
                              </select>
                            </div>
                          </div>

                          {/* Requisitos obrigatórios do recibo (Arma, Carregadores Adicionais e Munição) */}
                          {(() => {
                            const draftSelectedBoxes = caixasDisponiveis.filter((b) => draft.boxIds.includes(b.id));
                            const draftAmmoCfg = lesson.isLiveFire ? getAmmoCfgForLesson(lesson) : null;
                            const draftAmmoQty = draftAmmoCfg?.included ? Math.trunc(Number(draftAmmoCfg.quantidade || 0)) : 0;
                            const draftCheck = evaluateBoxesForLessonRequirements(
                              draftSelectedBoxes,
                              lesson.requisitos,
                              draftAmmoQty
                            );
                            return (
                              <div className="rounded-xl bg-slate-950/90 border border-slate-800 px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                                <span className="font-mono uppercase text-[10px] font-bold text-slate-400 mr-1">
                                  Requisitos do Recibo:
                                </span>
                                {draftCheck.details.weaponRequired && (
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold border ${
                                      draftCheck.details.weaponOk
                                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                        : 'bg-red-500/15 border-red-500/40 text-red-300'
                                    }`}
                                  >
                                    {draftCheck.details.weaponOk ? '✓' : '!'} Arma prevista:{' '}
                                    {lesson.weaponSummaryLabel || 'Armamento'} ({draftCheck.details.weaponsReceived} un.)
                                  </span>
                                )}
                                {draftCheck.details.magazinesRequired > 0 && (
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold border ${
                                      draftCheck.details.magazinesOk
                                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                        : 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                                    }`}
                                  >
                                    {draftCheck.details.magazinesOk ? '✓' : '!'} Carregadores adicionais:{' '}
                                    {draftCheck.details.magazinesReceived}/{draftCheck.details.magazinesRequired} un.
                                  </span>
                                )}
                                {draftCheck.details.ammoRequired > 0 && (
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold border ${
                                      draftCheck.details.ammoOk || emittedAmmoByLessonKey.has(lesson.key)
                                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                        : 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                                    }`}
                                  >
                                    {draftCheck.details.ammoOk || emittedAmmoByLessonKey.has(lesson.key) ? '✓' : '!'} Munição prevista:{' '}
                                    {emittedAmmoByLessonKey.has(lesson.key)
                                      ? 'Já emitida'
                                      : `${draftCheck.details.ammoReceived}/${draftCheck.details.ammoRequired} un.`}
                                  </span>
                                )}
                              </div>
                            );
                          })()}

                          {/* Aviso quando o plano de aula prevê carregadores (ex.: 2 carregadores) */}
                          {lesson.mentionsCarregadores && (
                            <div className="rounded-xl bg-cyan-500/10 border border-cyan-500/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-cyan-200">
                              <div className="flex items-center gap-2">
                                <Package className="w-4 h-4 text-cyan-400 shrink-0" />
                                <span>
                                  Plano de aula prevê <strong>{lesson.carregadoresLabel}</strong>
                                  {lesson.weaponSummaryLabel ? (
                                    <>
                                      {' '}para <strong>{lesson.weaponSummaryLabel}</strong>
                                    </>
                                  ) : null}
                                  . Selecione abaixo a <strong>Caixa de Carregadores</strong> correspondente à arma utilizada (requisito obrigatório para iniciar a aula).
                                </span>
                              </div>
                              {!hasMatchingCarregadorBox && (
                                <span className="text-[11px] font-semibold text-amber-300">
                                  Nenhuma caixa de carregadores com nome/calibre desta arma encontrada no cofre.
                                </span>
                              )}
                            </div>
                          )}

                          {/* Caixas de Armamento */}
                          {weaponBoxes.length > 0 && (
                            <div className="space-y-2">
                              <p className="text-[10px] font-mono uppercase tracking-wider text-amber-400 font-bold">
                                Caixas de Armamento (Cofre de Armas MEAF)
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                {weaponBoxes.map(({ box, evalInfo }) => {
                                  const checked = draft.boxIds.includes(box.id);
                                  const otherIdx = boxUsedInOtherDraftIndex(box.id);
                                  const usedElsewhere = otherIdx >= 0;
                                  return (
                                      <button
                                        key={box.id}
                                        type="button"
                                        disabled={usedElsewhere || Boolean(existingWeaponRemessa)}
                                        onClick={() => toggleBoxForReceipt(draft.draftId, box.id)}
                                      className={`text-left rounded-xl border p-3 transition disabled:opacity-40 disabled:cursor-not-allowed ${
                                        checked
                                          ? 'bg-amber-500/15 border-amber-500/70 text-slate-100'
                                          : evalInfo.isWeaponMatch
                                            ? 'bg-emerald-500/[0.06] border-emerald-500/40 text-slate-200 hover:border-amber-500/60'
                                            : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-bold truncate">{box.nome}</span>
                                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300 shrink-0">
                                          ARMAS
                                        </span>
                                      </div>
                                      <div className="flex items-center justify-between gap-2 mt-1">
                                        <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                                          {box.itens.length} arma(s) no cofre
                                        </p>
                                        {usedElsewhere ? (
                                          <span className="text-[10px] font-semibold text-amber-400">
                                            No Recibo #{otherIdx + 1}
                                          </span>
                                        ) : evalInfo.isWeaponMatch ? (
                                          <span className="text-[10px] font-bold text-emerald-400">
                                            Compatível c/ Arma
                                          </span>
                                        ) : null}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Caixas de Carregadores e Materiais */}
                          {materialBoxes.length > 0 && (
                            <div className="space-y-2">
                              <p className="text-[10px] font-mono uppercase tracking-wider text-cyan-400 font-bold">
                                Caixas de Carregadores e Materiais (Cofre de Materiais MEAF)
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                {materialBoxes.map(({ box, evalInfo }) => {
                                  const checked = draft.boxIds.includes(box.id);
                                  const otherIdx = boxUsedInOtherDraftIndex(box.id);
                                  const usedElsewhere = otherIdx >= 0;
                                  const highlightMag = evalInfo.isCarregadorWeaponMatch;
                                  return (
                                    <button
                                      key={box.id}
                                      type="button"
                                      disabled={usedElsewhere || Boolean(existingWeaponRemessa)}
                                      onClick={() => toggleBoxForReceipt(draft.draftId, box.id)}
                                      className={`text-left rounded-xl border p-3 transition disabled:opacity-40 disabled:cursor-not-allowed ${
                                        checked
                                          ? 'bg-cyan-500/15 border-cyan-400/80 text-slate-100'
                                          : highlightMag
                                            ? 'bg-cyan-500/[0.08] border-cyan-500/45 text-slate-100 hover:border-cyan-400'
                                            : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-bold truncate">{box.nome}</span>
                                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300 shrink-0">
                                          {evalInfo.isCarregadorBox ? 'CARREGADORES' : 'MATERIAIS'}
                                        </span>
                                      </div>
                                      <div className="flex items-center justify-between gap-2 mt-1">
                                        <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                                          {box.itens.reduce((acc, i) => acc + Number(i.quantidade || 1), 0)} un. no cofre
                                        </p>
                                        {usedElsewhere ? (
                                          <span className="text-[10px] font-semibold text-amber-400">
                                            No Recibo #{otherIdx + 1}
                                          </span>
                                        ) : highlightMag ? (
                                          <span className="text-[10px] font-bold text-cyan-300">
                                            Relativa à Arma
                                          </span>
                                        ) : null}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Bloco 2: 1 Recibo de Munições por Aula (+10% sugerido — SOMENTE aulas com munições e calibre correspondente) */}
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2">
                    <Disc className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div>
                      <h3 className="text-sm font-bold text-slate-100">
                        2. Recibos Individuais de Munições por Aula ({ammoLessonsOfDay.length} aula(s) com munição no dia)
                      </h3>
                      <p className="text-xs text-slate-400">
                        Exibe somente aulas com previsão de munição (<strong>MEAF</strong> por padrão, podendo selecionar <strong>TAP</strong> e <strong>DP</strong>), já vinculadas ao lote do calibre correspondente e com sugestão de <strong>+10%</strong> arredondada em <strong>múltiplos de 50</strong> (ou <strong>múltiplos de 25</strong> no calibre <strong>12 GA</strong>; abaixo de 80 arredonda para baixo).
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-mono uppercase text-slate-400 mr-1">Matérias:</span>
                    {(['MEAF', 'TAP', 'DP'] as AllowedMateriaCode[])
                      .filter((code) => code === 'MEAF' || materiaAmmoCountsToday[code] > 0)
                      .map((code) => {
                        const active = selectedMaterias[code];
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => toggleMateria(code)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition whitespace-nowrap ${
                              active
                                ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
                                : 'bg-slate-950 border-slate-700 text-slate-400 hover:border-amber-500/50 hover:text-slate-100'
                            }`}
                          >
                            <span>{active ? '✓' : '+'} {code}</span>
                            <span className="font-mono text-[10px] opacity-80">({materiaAmmoCountsToday[code]})</span>
                          </button>
                        );
                      })}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-950/80 text-[10px] font-mono uppercase text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="px-2.5 py-2.5 text-center w-10">Inc.</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Data</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Horário</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Turma</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Sala</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Professor Recebedor</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Lote Cofre Munições</th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">Previsto / +10%</th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">QTD Entrega</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {ammoLessonsOfDay.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-4 py-6 text-center text-xs text-slate-400">
                            Nenhuma aula com previsão de munição para as matérias selecionadas hoje. Aulas apenas de manejo aparecem no Bloco 1 acima.
                          </td>
                        </tr>
                      ) : ammoLessonsOfDay.map((lesson) => {
                        const existingAmmoRemessa = emittedAmmoByLessonKey.get(lesson.key);
                        const isAlreadyEmitted = Boolean(existingAmmoRemessa);
                        const cfg = getAmmoCfgForLesson(lesson);
                        const effectiveIncluded = !isAlreadyEmitted && cfg.included;
                        const receiverId = getReceiverForLesson(lesson);
                        const horarioDesc = `${lesson.slotTitle} - ${formatHourHumanPt(lesson.horarioInicio)} às ${formatHourHumanPt(lesson.horarioFim)}`;
                        const { matching: matchingStocks, others: otherStocks } = getMatchingAmmoStocksForLesson(lesson);
                        const caliberLabel = lesson.expectedCalibers.join(' / ');
                        const liveSuggestion = resolveLessonAmmoSuggestion(lesson, cfg.estoqueMunicaoId || undefined);
                        return (
                          <tr
                            key={lesson.key}
                            className={isAlreadyEmitted ? 'bg-emerald-950/15 opacity-75' : 'hover:bg-slate-950/50'}
                          >
                            <td className="px-2.5 py-3 text-center">
                              <input
                                type="checkbox"
                                checked={effectiveIncluded}
                                disabled={isAlreadyEmitted}
                                onChange={(e) =>
                                  setAmmoConfigByLessonKey((prev) => ({
                                    ...prev,
                                    [lesson.key]: { ...cfg, included: e.target.checked }
                                  }))
                                }
                                className="w-4 h-4 accent-amber-500 rounded disabled:opacity-40"
                                aria-label={`Incluir Aula ${lesson.aulaNumero} da Turma ${lesson.turmaLabel}`}
                              />
                            </td>
                            <td className="px-3 py-3 font-mono font-bold text-slate-100 tabular-nums whitespace-nowrap">
                              {formatIsoToBrDate(lesson.isoDate)}
                            </td>
                            <td className="px-3 py-3 font-mono text-amber-300 tabular-nums whitespace-nowrap">
                              {horarioDesc}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              <p className="font-bold text-slate-100">Turma {lesson.turmaLabel}</p>
                              <p className="text-[11px] text-slate-400">
                                Aula {lesson.aulaNumero} ({lesson.sigla}) • {lesson.quantidadeAlunos} al.
                              </p>
                              {caliberLabel && (
                                <span className="inline-block mt-0.5 text-[10px] font-mono font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded px-1.5 py-0.5">
                                  Calibre: {caliberLabel}
                                </span>
                              )}
                              {existingAmmoRemessa && (
                                <span className="block mt-1 text-[10px] font-mono font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/40 rounded px-1.5 py-0.5 w-fit">
                                  Já emitido • {existingAmmoRemessa.protocolo} ({existingAmmoRemessa.remetenteNome})
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-3 text-slate-200 whitespace-nowrap">
                              {lesson.sala || '—'}
                            </td>
                            <td className="px-3 py-3 min-w-[190px]">
                              <select
                                disabled={isAlreadyEmitted}
                                value={receiverId}
                                onChange={(e) =>
                                  setReceiverByLessonKey((prev) => ({
                                    ...prev,
                                    [lesson.key]: e.target.value
                                  }))
                                }
                                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 disabled:opacity-40 focus:border-amber-500 focus:outline-none"
                              >
                                {lesson.professores.length > 0 && (
                                  <optgroup label="Professores da Aula">
                                    {lesson.professores
                                      .filter((p) => p.id)
                                      .map((p) => (
                                        <option key={p.id} value={p.id}>
                                          {p.nome}
                                        </option>
                                      ))}
                                  </optgroup>
                                )}
                                <optgroup label="Todos os Usuários">
                                  {allUsers.map((u) => (
                                    <option key={u.id} value={u.id}>
                                      {u.name} ({formatMasp(u.masp)})
                                    </option>
                                  ))}
                                </optgroup>
                              </select>
                            </td>
                            <td className="px-3 py-3 min-w-[220px]">
                              <select
                                disabled={!effectiveIncluded}
                                value={cfg.estoqueMunicaoId}
                                onChange={(e) => {
                                  const nextStockId = e.target.value;
                                  const prevSugg = resolveLessonAmmoSuggestion(lesson, cfg.estoqueMunicaoId || undefined);
                                  const nextSugg = resolveLessonAmmoSuggestion(lesson, nextStockId || undefined);
                                  const nextQty =
                                    prevSugg.step !== nextSugg.step || cfg.quantidade === prevSugg.suggestedQty
                                      ? nextSugg.suggestedQty
                                      : cfg.quantidade;
                                  setAmmoConfigByLessonKey((prev) => ({
                                    ...prev,
                                    [lesson.key]: {
                                      ...cfg,
                                      estoqueMunicaoId: nextStockId,
                                      quantidade: nextQty
                                    }
                                  }));
                                }}
                                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 disabled:opacity-40 focus:border-amber-500 focus:outline-none"
                              >
                                <option value="">
                                  {matchingStocks.length === 0 && caliberLabel
                                    ? `Sem estoque no calibre ${caliberLabel}...`
                                    : 'Selecione o lote...'}
                                </option>
                                {matchingStocks.length > 0 && (
                                  <optgroup
                                    label={
                                      caliberLabel
                                        ? `Calibre Correspondente (${caliberLabel})`
                                        : 'Lotes Disponíveis (MEAF)'
                                    }
                                  >
                                    {matchingStocks.map((st) => {
                                      const calName = caliberNameById.get(st.caliberId) || st.caliberId;
                                      const vCode = vaultById.get(st.vaultSpaceId || '')?.code || 'Cofre';
                                      return (
                                        <option key={st.id} value={st.id}>
                                          {calName} • {vCode} (Saldo: {st.quantity})
                                        </option>
                                      );
                                    })}
                                  </optgroup>
                                )}
                                {otherStocks.length > 0 && (
                                  <optgroup label="Outros Calibres no Cofre MEAF">
                                    {otherStocks.map((st) => {
                                      const calName = caliberNameById.get(st.caliberId) || st.caliberId;
                                      const vCode = vaultById.get(st.vaultSpaceId || '')?.code || 'Cofre';
                                      return (
                                        <option key={st.id} value={st.id}>
                                          {calName} • {vCode} (Saldo: {st.quantity})
                                        </option>
                                      );
                                    })}
                                  </optgroup>
                                )}
                              </select>
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                              <span className="text-slate-400 block">{lesson.municaoPrevista} prev.</span>
                              <span className="text-emerald-400 font-bold block">
                                {liveSuggestion.suggestedQty} (+10%)
                              </span>
                              <span className="text-[10px] text-slate-500 block">
                                base {liveSuggestion.rawWith10Pct} • múlt. {liveSuggestion.step}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-right whitespace-nowrap">
                              <input
                                type="number"
                                min={0}
                                step={liveSuggestion.step}
                                disabled={!effectiveIncluded}
                                value={cfg.quantidade}
                                onChange={(e) =>
                                  setAmmoConfigByLessonKey((prev) => ({
                                    ...prev,
                                    [lesson.key]: {
                                      ...cfg,
                                      quantidade: Math.max(0, Math.trunc(Number(e.target.value || 0)))
                                    }
                                  }))
                                }
                                className="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-right font-mono font-bold text-slate-100 tabular-nums disabled:opacity-40 focus:border-amber-500 focus:outline-none"
                              />
                              {effectiveIncluded && cfg.quantidade > liveSuggestion.suggestedQty && (
                                <span className="block text-[10px] font-bold text-amber-400 mt-1 font-mono">
                                  +{cfg.quantidade - liveSuggestion.suggestedQty} seg. MEAF
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Assinatura do Remetente MEAF */}
              <div className="bg-slate-900/90 border border-amber-500/30 rounded-2xl p-4 flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-400">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Assinatura Eletrônica do Remetente (MEAF)</span>
                  </div>
                  <p className="text-xs text-slate-300">
                    <strong>{currentUser.name}</strong> • MASP {formatMasp(currentUser.masp)}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Ao confirmar, serão gerados recibos separados por folha e cada aula ficará pendente de assinatura do professor em <strong>&ldquo;Minhas Aulas&rdquo;</strong>.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      placeholder="Sua senha MEAF"
                      value={meafPassword}
                      onChange={(e) => setMeafPassword(e.target.value)}
                      className="bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submittingBatch}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 transition"
                  >
                    <Printer className="w-4 h-4" />
                    <span>{submittingBatch ? 'Gerando Recibos...' : 'Emitir e Imprimir Recibos do Dia'}</span>
                  </button>
                </div>
              </div>
            </>
          )}

          {/* Lista de recibos já emitidos hoje */}
          {remessasDoDia.length > 0 && (
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Recibos já emitidos em {selectedDate.split('-').reverse().join('/')} ({remessasDoDia.length})
                </h4>
                <button
                  type="button"
                  onClick={() => setPrintRemessas(remessasDoDia)}
                  className="text-xs font-bold text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" /> Imprimir lote completo (1 por folha)
                </button>
              </div>
              <div className="divide-y divide-slate-800/70">
                {remessasDoDia.map((r) => (
                  <div key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-mono font-bold text-amber-400">{r.protocolo}</span>
                      <span className="text-slate-400 mx-2">•</span>
                      <span className={`font-semibold ${r.tipoRecibo === 'PANE_MANUTENCAO' ? 'text-red-400' : 'text-slate-100'}`}>
                        {r.tipoRecibo === 'ARMAS_MATERIAIS'
                          ? 'Armas/Materiais'
                          : r.tipoRecibo === 'SOBRA_MUNICOES'
                            ? 'Sobra Munições'
                            : r.tipoRecibo === 'PANE_MANUTENCAO'
                              ? 'Pane / Manutenção (MEAF)'
                              : 'Munições'}
                      </span>
                      <span className="text-slate-400 mx-2">•</span>
                      <span className="text-slate-300">
                        Turma {r.turmaCodigo} (Aula {r.numeroAula}) — Prof. {r.professorNome}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPrintRemessas([r])}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-[11px] flex items-center gap-1"
                    >
                      <Printer className="w-3 h-3" /> Recibo
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      )}

      {/* TAB 2: COFRE PROVISÓRIO CFTP */}
      {activeSubTab === 'provisorio' && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="border-b border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Package className="w-4 h-4 text-amber-400" />
              Cofre &quot;Provisório CFTP&quot; — Sobras de Munições Devolvidas ao Setor MEAF
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Todas as sobras de munições recebidas por usuários MEAF entram automaticamente aqui até que você escolha para qual cofre definitivo retornarão.
            </p>
          </div>

          {provisorioCftpStocks.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Nenhuma munição aguardando realocação no cofre <strong>Provisório CFTP</strong>.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/80 text-[10px] font-mono uppercase text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-3 py-2.5">Calibre / Especificação</th>
                    <th className="px-3 py-2.5 text-right">Saldo Provisório</th>
                    <th className="px-3 py-2.5">Cofre Definitivo MEAF</th>
                    <th className="px-3 py-2.5 text-right">Qtd. Mover</th>
                    <th className="px-3 py-2.5 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {provisorioCftpStocks.map((st) => {
                    const calName = caliberNameById.get(st.caliberId) || st.caliberId;
                    const maxQty = Number(st.quantity || 0);
                    const chosenDest = reallocVaultByStockId[st.id] || meafAmmoVaultsDefinitivos[0]?.id || '';
                    const chosenQty = reallocQtyByStockId[st.id] ?? maxQty;
                    return (
                      <tr key={st.id} className="hover:bg-slate-950/40">
                        <td className="px-3 py-3">
                          <p className="font-bold text-slate-100">{calName}</p>
                          <p className="text-[11px] text-slate-400">
                            {[st.fabricante, st.tipoMunicao, st.lote ? `Lote ${st.lote}` : ''].filter(Boolean).join(' • ') || '—'}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-bold text-amber-400 tabular-nums">
                          {maxQty} un.
                        </td>
                        <td className="px-3 py-3">
                          <select
                            value={chosenDest}
                            onChange={(e) =>
                              setReallocVaultByStockId((prev) => ({ ...prev, [st.id]: e.target.value }))
                            }
                            className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                          >
                            {meafAmmoVaultsDefinitivos.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.code} {v.shortDescription ? `— ${v.shortDescription}` : ''}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <input
                            type="number"
                            min={1}
                            max={maxQty}
                            value={chosenQty}
                            onChange={(e) =>
                              setReallocQtyByStockId((prev) => ({
                                ...prev,
                                [st.id]: Math.max(1, Math.min(maxQty, Math.trunc(Number(e.target.value || 1))))
                              }))
                            }
                            className="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-right font-mono text-slate-100 tabular-nums"
                          />
                        </td>
                        <td className="px-3 py-3 text-right">
                          <button
                            type="button"
                            disabled={reallocLoadingId === st.id}
                            onClick={() => handleRealocarProvisorio(st.id, maxQty)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs whitespace-nowrap transition"
                          >
                            {reallocLoadingId === st.id ? 'Movendo...' : 'Transferir p/ Cofre'}
                          </button>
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

      {/* TAB 3: ARMAS COM PANE AGUARDANDO RECEBIMENTO / MANUTENÇÃO MEAF */}
      {activeSubTab === 'panes' && (
        <div className="space-y-4">
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-400" />
                  Armas Retiradas de Caixa por Defeito — Recebimento e Manutenção MEAF
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Ao concluir a manutenção, o registro é gravado no histórico da arma, os tiros acumulados são somados automaticamente e a arma retorna ao Cofre (fora da caixa até inclusão manual).
                </p>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar série, defeito..."
                  value={paneSearch}
                  onChange={(e) => setPaneSearch(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            {panesPendentes.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Nenhuma arma com defeito pendente de manutenção no setor MEAF.
              </div>
            ) : (
              <div className="space-y-2.5">
                {panesPendentes.map((p) => (
                  <div
                    key={p.id}
                    className="bg-slate-950/70 border border-red-500/30 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-100">
                          {p.tipoArma} {p.modeloArma} • S/N <span className="font-mono text-amber-300">{p.numeroSerieArma}</span>
                        </span>
                        <span className="px-2 py-0.5 rounded bg-red-500/15 border border-red-500/30 text-red-300 text-[10px] font-bold">
                          Defeito: {p.defeitoTipo}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-mono tabular-nums">
                          +{p.tirosAcumuladosTotal} tiros acumulados p/ computar
                        </span>
                      </div>
                      <p className="text-xs text-slate-300">{buildPaneReceiptSentence(p)}</p>
                      {p.defeitoDescricao && (
                        <p className="text-[11px] text-slate-400">Observação do professor: {p.defeitoDescricao}</p>
                      )}
                      <p className="text-[11px] text-slate-500 font-mono">
                        Caixa de origem: {p.caixaNome || 'N/I'} • Relatado em {formatTimestamp(p.createdAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActivePaneModal(p);
                        setManutDesc('');
                        setManutCofreId(meafWeaponVaults[0]?.id || '');
                        setManutPass('');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5 transition"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      <span>Receber &amp; Registrar Manutenção</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {panesConcluidas.length > 0 && (
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Manutenções de Pane Concluídas Recentemente
              </h4>
              <div className="divide-y divide-slate-800/70">
                {panesConcluidas.map((p) => (
                  <div key={p.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-mono font-bold text-emerald-400">S/N {p.numeroSerieArma}</span>
                      <span className="text-slate-400 mx-1.5">•</span>
                      <span className="text-slate-200">{p.defeitoTipo}</span>
                      <span className="text-slate-400 mx-1.5">•</span>
                      <span className="text-slate-400">{p.manutencaoDescricao}</span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 inline mr-1" />
                      {p.recebidaMeafPorNome} • +{p.tirosAcumuladosTotal} tiros computados
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB DEVOLUÇÕES PENDENTES DE RECEBIMENTO MEAF */}
      {activeSubTab === 'devolucoes' && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="border-b border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>Devoluções de Aula Aguardando Assinatura MEAF ({devolucoesPendentesMeaf.length})</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              O professor devolvente assina apenas com a própria senha ao fechar a aula. O usuário vinculado à unidade MEAF deve estar logado na própria conta para conferir os itens e assinar o recebimento.
            </p>
          </div>

          {devolucoesPendentesMeaf.length === 0 ? (
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-8 text-center text-xs text-slate-400">
              Nenhuma devolução de aula aguardando confirmação MEAF no momento.
            </div>
          ) : (
            <div className="space-y-3">
              {devolucoesPendentesMeaf.map((rem) => {
                const sobrasPendentes = (rem.municoes || []).filter(
                  (m) => Number(m.quantidadeSobraDevolvida || 0) > 0 && !m.cofreDevolucaoId
                );
                const caixasPendentes = rem.localEntrega === 'SETOR_MEAF'
                  ? (rem.caixas || []).filter((c) => !c.devolvida)
                  : [];

                const isPaneReceipt = rem.tipoRecibo === 'PANE_MANUTENCAO';
                return (
                  <div
                    key={rem.id}
                    className={`bg-slate-950/80 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border ${
                      isPaneReceipt ? 'border-red-500/45' : 'border-emerald-500/35'
                    }`}
                  >
                    <div className="space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-black text-amber-400">{rem.protocolo}</span>
                        {isPaneReceipt ? (
                          <span className="px-2 py-0.5 rounded bg-red-500/15 border border-red-500/40 text-red-300 text-[10px] font-bold">
                            Recibo Separado • Pane / Manutenção (MEAF)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">
                            Aguardando Recebimento MEAF
                          </span>
                        )}
                        <span className="text-slate-400 font-mono">
                          {rem.dataAula ? formatIsoToBrDate(rem.dataAula) : ''} {rem.horarioInicio || ''}
                        </span>
                      </div>
                      <p className="font-bold text-slate-100">
                        {rem.cursoNome || 'Curso de Formação'} • Turma {rem.turmaCodigo} • Aula {rem.numeroAula}
                        {rem.tituloAula ? ` — ${rem.tituloAula}` : ''}
                      </p>
                      <p className="text-slate-300">
                        Devolvido por:{' '}
                        <strong className="text-amber-300">
                          {rem.devolvidoPorNome || rem.professorNome}
                        </strong>
                        {rem.recebidoDevolucaoNome ? (
                          <span className="text-slate-400">
                            {' '}• Destinatário sugerido: {rem.recebidoDevolucaoNome}
                          </span>
                        ) : null}
                      </p>

                      {isPaneReceipt && (rem.panes || []).length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {(rem.panes || []).map((p) => (
                            <span
                              key={p.id}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/10 border border-red-500/35 text-[11px] text-red-200 font-mono"
                            >
                              <Wrench className="w-3 h-3 text-red-400" />
                              S/N {p.numeroSerieArma} • {p.defeitoTipo} (~{p.tirosNaAula} tiros antes da pane)
                            </span>
                          ))}
                        </div>
                      )}

                      {!isPaneReceipt && caixasPendentes.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {caixasPendentes.map((cx) => (
                            <span
                              key={cx.id}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                            >
                              <Package className="w-3 h-3 text-amber-400" />
                              {cx.caixaNome} ({(cx.itensSnapshot || []).filter((i: any) => !i.retiradaPane).length} item(ns))
                            </span>
                          ))}
                          {Number(rem.tirosAcumuladosLinha || 0) > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-[11px] font-mono text-amber-300">
                              +{rem.tirosAcumuladosLinha} tiros/arma acumulados
                            </span>
                          )}
                        </div>
                      )}

                      {sobrasPendentes.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {sobrasPendentes.map((m) => (
                            <span
                              key={m.id}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-[11px] font-mono text-emerald-300"
                            >
                              <Disc className="w-3 h-3" />
                              Sobra: {m.quantidadeSobraDevolvida} un. {m.calibreNome} → Provisório CFTP
                            </span>
                          ))}
                        </div>
                      )}

                      {rem.observacoesDevolucao && (
                        <p className="text-[11px] text-slate-400 italic">
                          Obs.: {rem.observacoesDevolucao}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPrintRemessas([rem])}
                        className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Recibo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmMeafReturnModal(rem);
                          setConfirmMeafReturnPass('');
                        }}
                        className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>Confirmar Recebimento MEAF</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL CONFIRMAR RECEBIMENTO DE DEVOLUÇÃO MEAF (SENHA EXCLUSIVA DO USUÁRIO MEAF LOGADO) */}
      {confirmMeafReturnModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmMeafReturn}
            className="bg-slate-900 border border-emerald-500/50 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl"
          >
            <div className="border-b border-slate-800 pb-3">
              <span className="text-[10px] font-mono uppercase text-emerald-400 font-bold">
                Confirmação de Recebimento — Setor Físico MEAF
              </span>
              <h3 className="text-sm font-bold text-slate-100 mt-0.5">
                Protocolo {confirmMeafReturnModal.protocolo} — Turma {confirmMeafReturnModal.turmaCodigo} (Aula {confirmMeafReturnModal.numeroAula})
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Devolvido por: <strong className="text-slate-200">{confirmMeafReturnModal.devolvidoPorNome || confirmMeafReturnModal.professorNome}</strong>
              </p>
            </div>

            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3.5 text-xs space-y-2">
              {confirmMeafReturnModal.tipoRecibo === 'PANE_MANUTENCAO' ? (
                <div className="space-y-1.5">
                  <p className="text-red-300">
                    • <strong>Recibo Separado de Armamento com PANE:</strong> Ao confirmar o recebimento, as armas abaixo permanecem no status <strong>Manutenção</strong> (fora da caixa e fora do cofre operacional) até que a manutenção seja concluída na aba <strong>Armas com Pane</strong>.
                  </p>
                  {(confirmMeafReturnModal.panes || []).map((p) => (
                    <p key={p.id} className="text-[11px] font-mono text-slate-300 pl-3">
                      - S/N <strong>{p.numeroSerieArma}</strong> ({p.tipoArma} {p.modeloArma}) • Defeito: <strong>{p.defeitoTipo}</strong> • Aprox. {p.tirosNaAula} tiro(s) antes da pane
                    </p>
                  ))}
                </div>
              ) : (
                confirmMeafReturnModal.localEntrega === 'SETOR_MEAF' && (confirmMeafReturnModal.caixas || []).length > 0 && (
                  <p className="text-slate-300">
                    • <strong>Armas e Materiais:</strong> {(confirmMeafReturnModal.caixas || []).length} caixa(s) retornarão ao status <strong>No Cofre</strong>
                    {Number(confirmMeafReturnModal.tirosAcumuladosLinha || 0) > 0
                      ? ` com +${confirmMeafReturnModal.tirosAcumuladosLinha} disparos acumulados somados ao acervo das armas.`
                      : '.'}
                  </p>
                )
              )}
              {(confirmMeafReturnModal.municoes || []).some((m) => Number(m.quantidadeSobraDevolvida || 0) > 0) && (
                <p className="text-emerald-300">
                  • <strong>Sobras de Munições:</strong>{' '}
                  {(confirmMeafReturnModal.municoes || [])
                    .filter((m) => Number(m.quantidadeSobraDevolvida || 0) > 0)
                    .map((m) => `${m.quantidadeSobraDevolvida} un. (${m.calibreNome})`)
                    .join(', ')}{' '}
                  entrarão automaticamente no cofre <strong>Provisório CFTP</strong>.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-emerald-300 mb-1">
                Sua Senha ({currentUser.name} — MEAF) *
              </label>
              <input
                type="password"
                required
                autoFocus
                value={confirmMeafReturnPass}
                onChange={(e) => setConfirmMeafReturnPass(e.target.value)}
                placeholder="Digite sua própria senha para assinar o recebimento"
                className="w-full bg-slate-950 border border-emerald-500/50 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={confirmMeafReturnSubmitting}
                onClick={() => setConfirmMeafReturnModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={confirmMeafReturnSubmitting}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{confirmMeafReturnSubmitting ? 'Assinando...' : 'Assinar e Confirmar Recebimento'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL RECEBIMENTO & MANUTENÇÃO DE ARMA COM PANE */}
      {activePaneModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConcluirManutencaoPane}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl"
          >
            <div className="border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-100">
                Receber Arma com Pane &amp; Registrar Manutenção MEAF
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {activePaneModal.tipoArma} {activePaneModal.modeloArma} • S/N{' '}
                <strong className="text-amber-300 font-mono">{activePaneModal.numeroSerieArma}</strong> • Defeito:{' '}
                <strong className="text-red-300">{activePaneModal.defeitoTipo}</strong>
              </p>
            </div>

            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 text-xs space-y-1">
              <p className="text-slate-300">
                Tiros acumulados que serão somados automaticamente ao histórico da arma ao concluir:{' '}
                <strong className="font-mono text-amber-400">{activePaneModal.tirosAcumuladosTotal} disparos</strong>
              </p>
              <p className="text-[11px] text-slate-400">
                A arma voltará para status <strong>No Cofre</strong> e não retornará automaticamente à caixa até ser movida por um usuário MEAF.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Descrição da manutenção executada *
              </label>
              <textarea
                rows={3}
                required
                value={manutDesc}
                onChange={(e) => setManutDesc(e.target.value)}
                placeholder="Ex.: Substituição da mola do extrator, limpeza de câmara e teste funcional aprovado."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Cofre de Armas de Destino (MEAF)
              </label>
              <select
                value={manutCofreId}
                onChange={(e) => setManutCofreId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              >
                <option value="">Cofre de origem original da arma</option>
                {meafWeaponVaults.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.code} {v.shortDescription ? `— ${v.shortDescription}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Sua Senha (Usuário MEAF: {currentUser.name}) *
              </label>
              <input
                type="password"
                required
                value={manutPass}
                onChange={(e) => setManutPass(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setActivePaneModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={manutSubmitting}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold"
              >
                {manutSubmitting ? 'Salvando...' : 'Concluir Manutenção & Retornar ao Cofre'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL DE RECIBOS SEPARADOS POR FOLHA */}
      {printRemessas && (
        <ModalRecibosMovimentacaoAula
          remessas={printRemessas}
          allPanes={panes}
          logoUrl={DEFAULT_SYSTEM_LOGO}
          onClose={() => setPrintRemessas(null)}
        />
      )}
    </div>
  );
};
