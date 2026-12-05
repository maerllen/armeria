import type {
  GestaoCursosCaixa,
  GestaoCursosRemessa,
  LessonPlanItem
} from '../types';
function normClassStr(v?: string | null): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function isLiveFireLesson(lesson: LessonPlanItem): boolean {
  const cls = normClassStr(lesson.classification);
  const rangeAct = normClassStr(lesson.rangeActivityType);
  if (cls === 'TIRO' || rangeAct === 'TIRO') return true;
  if (Number(lesson.shotsPerStudent || 0) > 0) return true;
  return false;
}

export function isWeaponPracticeLesson(lesson: LessonPlanItem): boolean {
  const cls = normClassStr(lesson.classification);
  const rangeAct = normClassStr(lesson.rangeActivityType);
  const env = normClassStr(lesson.environment);
  return (
    isLiveFireLesson(lesson) ||
    cls === 'MANEJO' ||
    rangeAct === 'MANEJO' ||
    env === 'ESTANDE' ||
    (Array.isArray(lesson.weapons) && lesson.weapons.length > 0)
  );
}

export interface LessonWeaponSummarySpec {
  type: string;
  manufacturer: string;
  model: string;
  caliber: string;
  label: string;
}

export interface LessonMaterialRequirements {
  isLiveFire: boolean;
  isManejoOnly: boolean;
  requiresWeapon: boolean;
  weaponSpecs: LessonWeaponSummarySpec[];
  weaponGroupKey: string;
  weaponSummaryLabel: string;
  expectedCalibers: string[];
  requiresAdditionalMagazines: boolean;
  requiredMagazinesCount: number;
  carregadoresCount: number | null;
  carregadoresLabel: string;
  requiresAmmo: boolean;
  municaoPrevista: number;
}

export interface LessonMaterialRequirementCheckResult {
  ok: boolean;
  missing: string[];
  details: {
    weaponRequired: boolean;
    weaponOk: boolean;
    weaponsReceived: number;
    weaponMatchedSpec: boolean;
    magazinesRequired: number;
    magazinesReceived: number;
    magazinesOk: boolean;
    ammoRequired: number;
    ammoReceived: number;
    ammoOk: boolean;
  };
}

export function normUpperAsciiReq(v?: string | null): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

export function extractCaliberTokensReq(text?: string | null): string[] {
  const s = normUpperAsciiReq(text);
  if (!s) return [];
  const tokens = new Set<string>();
  const matches = s.match(
    /(?:\.\s*\d{2,3}|\b\d{1,2}\s*(?:MM|GA|GAUGE)\b|\b(?:9\s*X\s*19|5[,.]56|7[,.]62|12\s*GA|380|357|40|45|38|22)\b)/g
  );
  if (matches) {
    for (const m of matches) {
      const clean = m.replace(/\s+/g, '').replace(',', '.');
      if (clean === '9X19' || clean === '9MM') tokens.add('9MM');
      else if (clean === '.40' || clean === '40') tokens.add('.40');
      else if (clean === '.38' || clean === '38') tokens.add('.38');
      else if (clean === '.380' || clean === '380') tokens.add('.380');
      else if (clean === '.45' || clean === '45') tokens.add('.45');
      else if (clean === '5.56' || clean === '5.56MM') tokens.add('5.56');
      else if (clean === '7.62' || clean === '7.62MM') tokens.add('7.62');
      else if (clean === '12GA' || clean === '12GAUGE') tokens.add('12GA');
      else tokens.add(clean);
    }
  }
  if (/\bCALIBRE\s*12\b|\bCAL\.?\s*12\b|\bESPINGARDA\s*12\b/.test(s)) {
    tokens.add('12GA');
  }
  return Array.from(tokens);
}

/**
 * Extrai todos os requisitos de armamento, carregadores adicionais e munição
 * previstos no plano de aula.
 */
export function extractLessonMaterialRequirements(
  planLesson?: LessonPlanItem | null,
  municaoPrevistaOverride?: number
): LessonMaterialRequirements {
  if (!planLesson) {
    const mun = Math.max(0, Math.trunc(Number(municaoPrevistaOverride || 0)));
    return {
      isLiveFire: mun > 0,
      isManejoOnly: false,
      requiresWeapon: mun > 0,
      weaponSpecs: [],
      weaponGroupKey: 'GERAL',
      weaponSummaryLabel: '',
      expectedCalibers: [],
      requiresAdditionalMagazines: false,
      requiredMagazinesCount: 0,
      carregadoresCount: null,
      carregadoresLabel: '',
      requiresAmmo: mun > 0,
      municaoPrevista: mun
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
  const requiresWeapon = hasExplicitWeapon || hasAmmoPrediction || practice;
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
      const cTok = extractCaliberTokensReq(s.caliber || s.label).join(',');
      return `${normUpperAsciiReq(s.type)}|${normUpperAsciiReq(s.model)}|${cTok || normUpperAsciiReq(s.caliber)}`;
    })
    .filter(Boolean)
    .sort();
  const weaponGroupKey =
    groupParts.length > 0
      ? groupParts.join('+')
      : expectedCalibers.length > 0
        ? `CAL:${expectedCalibers.map((c) => extractCaliberTokensReq(c).join(',') || normUpperAsciiReq(c)).sort().join('+')}`
        : 'GERAL';

  const weaponSummaryLabel =
    specs.length > 0
      ? specs.map((s) => s.label).join(' / ')
      : expectedCalibers.length > 0
        ? `Armamento (${expectedCalibers.join(', ')})`
        : '';

  const textBlob = normUpperAsciiReq(
    [planLesson.title, planLesson.name, planLesson.content, planLesson.description].filter(Boolean).join(' ')
  );
  let carregadoresCount: number | null = null;
  let mentionsCarregadores = false;
  if (/CARREGADOR(?:ES)?/.test(textBlob)) {
    mentionsCarregadores = true;
    if (/\b(?:0?2|DOIS)\s+CARREGADOR(?:ES)?\b/.test(textBlob)) carregadoresCount = 2;
    else if (/\b(?:0?3|TRES)\s+CARREGADOR(?:ES)?\b/.test(textBlob)) carregadoresCount = 3;
    else if (/\b(?:0?4|QUATRO)\s+CARREGADOR(?:ES)?\b/.test(textBlob)) carregadoresCount = 4;
    else if (/\b(?:0?5|CINCO)\s+CARREGADOR(?:ES)?\b/.test(textBlob)) carregadoresCount = 5;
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

  const municaoPrevista = Math.max(
    0,
    Math.trunc(
      Number(
        municaoPrevistaOverride !== undefined
          ? municaoPrevistaOverride
          : planLesson.totalShots || 0
      )
    )
  );
  const requiresAmmo = liveFire || municaoPrevista > 0;

  return {
    isLiveFire: liveFire,
    isManejoOnly: manejoOnly,
    requiresWeapon,
    weaponSpecs: specs,
    weaponGroupKey,
    weaponSummaryLabel,
    expectedCalibers,
    requiresAdditionalMagazines: mentionsCarregadores,
    requiredMagazinesCount: mentionsCarregadores ? Math.max(1, carregadoresCount || 1) : 0,
    carregadoresCount,
    carregadoresLabel,
    requiresAmmo,
    municaoPrevista
  };
}

function weaponSnapshotMatchesAnySpec(
  itemText: string,
  specs: LessonWeaponSummarySpec[],
  expectedCalibers: string[]
): boolean {
  if (specs.length === 0 && expectedCalibers.length === 0) return true;
  const norm = normUpperAsciiReq(itemText);
  const itemCals = extractCaliberTokensReq(norm);

  for (const spec of specs) {
    const specType = normUpperAsciiReq(spec.type);
    const specModel = normUpperAsciiReq(spec.model);
    const specCals = extractCaliberTokensReq(spec.caliber || spec.label);

    const modelTokens = specModel
      .split(/[\s\-_/]+/)
      .filter((t) => t.length >= 2 && !['DE', 'DA', 'DO', 'COM', 'CAL', 'MM', 'PARA'].includes(t));

    const typeMatch = !specType || norm.includes(specType);
    const modelMatch = modelTokens.length === 0 || modelTokens.some((t) => norm.includes(t));
    const calMatch = specCals.length === 0 || specCals.some((c) => itemCals.includes(c) || norm.includes(c));

    if (typeMatch && (modelMatch || calMatch)) return true;
    if (modelTokens.length > 0 && modelMatch) return true;
  }

  if (expectedCalibers.length > 0) {
    const expCals = expectedCalibers.flatMap((c) => extractCaliberTokensReq(c));
    if (expCals.some((c) => itemCals.includes(c) || norm.includes(c))) return true;
  }

  return false;
}

function isMagazineItemText(text: string): boolean {
  const norm = normUpperAsciiReq(text);
  return norm.includes('CARREGADOR') || norm.includes('MAGAZINE') || /\bCARREG\.?\b/.test(norm);
}

/**
 * Avalia caixas selecionadas no painel MEAF (Aulas do Dia) contra os requisitos do plano de aula.
 */
export function evaluateBoxesForLessonRequirements(
  boxes: GestaoCursosCaixa[],
  reqs: LessonMaterialRequirements,
  ammoQtyIncluded = 0
): LessonMaterialRequirementCheckResult {
  let weaponsReceived = 0;
  let weaponMatchedSpec = false;
  let magazinesReceived = 0;

  for (const box of boxes) {
    const boxNameNorm = normUpperAsciiReq(box.nome);
    const boxIsMag = isMagazineItemText(boxNameNorm);
    for (const it of box.itens || []) {
      const anyIt = it as any;
      const text = [
        it.weaponType,
        it.weaponManufacturer,
        it.weaponModel,
        it.weaponCaliber,
        anyIt.materialNome,
        anyIt.materialTipoNome,
        anyIt.materialDescricaoCompleta,
        anyIt.materialType,
        anyIt.materialModel,
        it.descricaoSnapshot
      ]
        .filter(Boolean)
        .join(' ');
      if (it.tipoItem === 'ARMA') {
        weaponsReceived += Math.max(1, Number(it.quantidade || 1));
        if (weaponSnapshotMatchesAnySpec(text, reqs.weaponSpecs, reqs.expectedCalibers)) {
          weaponMatchedSpec = true;
        }
      } else if (isMagazineItemText(text) || boxIsMag) {
        magazinesReceived += Math.max(1, Number(it.quantidade || 1));
      }
    }
  }

  if (reqs.weaponSpecs.length === 0 && reqs.expectedCalibers.length === 0 && weaponsReceived > 0) {
    weaponMatchedSpec = true;
  }

  const weaponOk = !reqs.requiresWeapon || (weaponsReceived > 0 && weaponMatchedSpec);
  const magazinesOk =
    !reqs.requiresAdditionalMagazines || magazinesReceived >= Math.max(1, reqs.requiredMagazinesCount);
  const ammoRequired = reqs.requiresAmmo ? Math.max(1, reqs.municaoPrevista) : 0;
  const ammoReceived = Math.max(0, Math.trunc(Number(ammoQtyIncluded || 0)));
  const ammoOk = !reqs.requiresAmmo || ammoReceived >= ammoRequired;

  const missing: string[] = [];
  if (!weaponOk) {
    missing.push(
      reqs.weaponSummaryLabel
        ? `Armamento previsto não incluído: ${reqs.weaponSummaryLabel}`
        : 'Armamento previsto para a aula não incluído'
    );
  }
  if (!magazinesOk) {
    missing.push(
      `Carregadores adicionais previstos: mínimo ${reqs.requiredMagazinesCount} un. (atual: ${magazinesReceived})`
    );
  }
  if (!ammoOk) {
    missing.push(
      `Munição prevista: mínimo ${ammoRequired} un. (atual: ${ammoReceived})`
    );
  }

  return {
    ok: missing.length === 0,
    missing,
    details: {
      weaponRequired: reqs.requiresWeapon,
      weaponOk,
      weaponsReceived,
      weaponMatchedSpec,
      magazinesRequired: reqs.requiredMagazinesCount,
      magazinesReceived,
      magazinesOk,
      ammoRequired,
      ammoReceived,
      ammoOk
    }
  };
}

/**
 * Avalia remessas (recebidas ou pendentes + recebidas) contra os requisitos obrigatórios
 * para abrir uma aula.
 */
export function evaluateRemessasForLessonRequirements(
  remessas: GestaoCursosRemessa[],
  reqs: LessonMaterialRequirements
): LessonMaterialRequirementCheckResult {
  let weaponsReceived = 0;
  let weaponMatchedSpec = false;
  let magazinesReceived = 0;
  let ammoReceived = 0;

  for (const rem of remessas) {
    if (rem.status === 'CANCELADA' || rem.tipoRecibo === 'PANE_MANUTENCAO') continue;
    for (const cx of rem.caixas || []) {
      if (cx.devolvida) continue;
      const boxIsMag = isMagazineItemText(cx.caixaNome || '');
      for (const it of cx.itensSnapshot || []) {
        if (it.retiradaPane) continue;
        const anyIt = it as any;
        const text = [
          it.weaponType,
          it.weaponManufacturer,
          it.weaponModel,
          it.weaponCaliber,
          it.materialNome,
          it.materialTipoNome,
          it.materialDescricaoCompleta,
          anyIt.materialType,
          anyIt.materialModel,
          it.descricaoSnapshot
        ]
          .filter(Boolean)
          .join(' ');
        if (it.tipoItem === 'ARMA') {
          weaponsReceived += Math.max(1, Number(it.quantidade || 1));
          if (weaponSnapshotMatchesAnySpec(text, reqs.weaponSpecs, reqs.expectedCalibers)) {
            weaponMatchedSpec = true;
          }
        } else if (isMagazineItemText(text) || boxIsMag) {
          magazinesReceived += Math.max(1, Number(it.quantidade || 1));
        }
      }
    }
    for (const m of rem.municoes || []) {
      ammoReceived += Math.max(0, Math.trunc(Number(m.quantidadeEnviada || 0)));
    }
  }

  if (reqs.weaponSpecs.length === 0 && reqs.expectedCalibers.length === 0 && weaponsReceived > 0) {
    weaponMatchedSpec = true;
  }

  const weaponOk = !reqs.requiresWeapon || (weaponsReceived > 0 && weaponMatchedSpec);
  const magazinesOk =
    !reqs.requiresAdditionalMagazines || magazinesReceived >= Math.max(1, reqs.requiredMagazinesCount);
  const ammoRequired = reqs.requiresAmmo ? Math.max(1, reqs.municaoPrevista) : 0;
  const ammoOk = !reqs.requiresAmmo || ammoReceived >= ammoRequired;

  const missing: string[] = [];
  if (!weaponOk) {
    missing.push(
      reqs.weaponSummaryLabel
        ? `Arma prevista (${reqs.weaponSummaryLabel}) ainda não recebida`
        : 'Armamento previsto para a aula ainda não recebido'
    );
  }
  if (!magazinesOk) {
    missing.push(
      `Carregadores adicionais previstos: mínimo ${reqs.requiredMagazinesCount} un. (recebidos: ${magazinesReceived})`
    );
  }
  if (!ammoOk) {
    missing.push(
      `Munição prevista: mínimo ${ammoRequired} un. (recebidas: ${ammoReceived})`
    );
  }

  return {
    ok: missing.length === 0,
    missing,
    details: {
      weaponRequired: reqs.requiresWeapon,
      weaponOk,
      weaponsReceived,
      weaponMatchedSpec,
      magazinesRequired: reqs.requiredMagazinesCount,
      magazinesReceived,
      magazinesOk,
      ammoRequired,
      ammoReceived,
      ammoOk
    }
  };
}
