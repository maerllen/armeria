import { GoogleGenAI, Type } from '@google/genai';
import type {
  AiParsedScheduleLesson,
  AiScheduleAnalysisResponse,
  LessonContentClassification,
  LessonEnvironment,
  MeafWeaponCatalogItem,
  ScheduleWeaponMatchResult
} from '../types';

const MAX_PDF_BASE64_LENGTH = 35 * 1024 * 1024; // ~25MB binary PDF

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err: any = new Error(
      'Chave GEMINI_API_KEY não configurada no servidor. Configure a chave no painel Settings > Secrets.'
    );
    err.statusCode = 503;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });
}

function validatePdfBase64(rawBase64: string): string {
  const cleaned = String(rawBase64 || '')
    .replace(/^data:application\/pdf;base64,/i, '')
    .replace(/\s+/g, '')
    .trim();

  if (!cleaned) {
    const err: any = new Error('Conteúdo do arquivo PDF está vazio.');
    err.statusCode = 400;
    throw err;
  }

  if (cleaned.length > MAX_PDF_BASE64_LENGTH) {
    const err: any = new Error('O arquivo PDF excede o limite máximo de 25 MB para análise.');
    err.statusCode = 413;
    throw err;
  }

  const headBuf = Buffer.from(cleaned.slice(0, 32), 'base64');
  const headText = headBuf.toString('latin1');
  if (!headText.startsWith('%PDF-')) {
    const err: any = new Error('O arquivo enviado não possui assinatura válida de documento PDF.');
    err.statusCode = 400;
    throw err;
  }

  return cleaned;
}

export function normalizeSearchText(value?: string | null): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isAcadepolDepartment(deptId?: string | null, deptName?: string | null, deptCode?: string | null): boolean {
  const id = String(deptId || '').toLowerCase().trim();
  if (id === 'dept-acad') return true;
  const normName = normalizeSearchText(deptName);
  const normCode = normalizeSearchText(deptCode);
  return (
    normName.includes('ACADEMIA') ||
    normName.includes('ACADEPOL') ||
    normCode.includes('ACADEPOL')
  );
}

function isMeafUnit(
  unitId?: string | null,
  unitName?: string | null,
  deptId?: string | null,
  deptName?: string | null,
  deptCode?: string | null
): boolean {
  const id = String(unitId || '').toLowerCase().trim();
  if (id === 'unit-acad-meaf') return true;
  const normUnit = normalizeSearchText(unitName);
  const hasMeaf = /\bMEAF\b/.test(normUnit) || normUnit.includes('MEAF');
  if (!hasMeaf) return false;
  if (isAcadepolDepartment(deptId, deptName, deptCode)) return true;
  if (normUnit.includes('ACADEMIA') || normUnit.includes('ACADEPOL') || normUnit === 'MEAF') return true;
  return false;
}

/**
 * Consulta exclusivamente o módulo ARMAS do banco de dados, filtrado obrigatoriamente
 * pelo departamento "Academia de Polícia Civil" e unidade "MEAF".
 * Deduplica por especificação (Tipo, Fabricante, Modelo, Calibre) preservando o ID real da arma.
 */
export async function fetchAcadepolMeafWeapons(pool: any): Promise<MeafWeaponCatalogItem[]> {
  const [rows]: any = await pool.query(`
    SELECT
      a.ID_ARMAS as weaponId,
      a.TIPO_ARMAS as tipoArma,
      a.FABRICANTE_ARMAS as fabricante,
      a.MODELO_ARMAS as modelo,
      a.CALIBRE_ARMAS as calibre,
      a.DEPARTAMENTO_ID_ARMAS as departmentId,
      a.UNIDADE_ID_ARMAS as unitId,
      d.NOME_DEPARTAMENTOS as departmentName,
      d.CODIGO_DEPARTAMENTOS as departmentCode,
      u.NOME_UNIDADES as unitName,
      u.DEPARTAMENTO_ID_UNIDADES as unitDepartmentId,
      du.NOME_DEPARTAMENTOS as unitDepartmentName,
      du.CODIGO_DEPARTAMENTOS as unitDepartmentCode
    FROM ARMAS a
    LEFT JOIN UNIDADES u ON u.ID_UNIDADES = a.UNIDADE_ID_ARMAS
    LEFT JOIN DEPARTAMENTOS d ON d.ID_DEPARTAMENTOS = a.DEPARTAMENTO_ID_ARMAS
    LEFT JOIN DEPARTAMENTOS du ON du.ID_DEPARTAMENTOS = u.DEPARTAMENTO_ID_UNIDADES
    ORDER BY a.TIPO_ARMAS ASC, a.FABRICANTE_ARMAS ASC, a.MODELO_ARMAS ASC, a.CALIBRE_ARMAS ASC, a.ID_ARMAS ASC
  `);

  const grouped = new Map<string, MeafWeaponCatalogItem>();

  for (const r of rows || []) {
    const effDeptId = r.departmentId || r.unitDepartmentId || '';
    const effDeptName = r.departmentName || r.unitDepartmentName || '';
    const effDeptCode = r.departmentCode || r.unitDepartmentCode || '';

    if (!isMeafUnit(r.unitId, r.unitName, effDeptId, effDeptName, effDeptCode)) {
      continue;
    }

    const tipo = String(r.tipoArma || '').trim();
    const fab = String(r.fabricante || '').trim();
    const mod = String(r.modelo || '').trim();
    const cal = String(r.calibre || '').trim();
    if (!tipo && !mod) continue;

    const dedupKey = `${normalizeSearchText(tipo)}|${normalizeSearchText(fab)}|${normalizeSearchText(mod)}|${normalizeSearchText(cal)}`;
    const existing = grouped.get(dedupKey);
    if (existing) {
      existing.vaultQuantity += 1;
      continue;
    }

    const fullNameParts = [tipo, fab, mod, cal ? `Cal. ${cal}` : ''].filter(Boolean);
    const displayLabel = [tipo, mod, cal].filter(Boolean).join(' - ');

    grouped.set(dedupKey, {
      weaponId: String(r.weaponId),
      tipoArma: tipo,
      fabricante: fab,
      modelo: mod,
      calibre: cal,
      fullName: fullNameParts.join(' — '),
      displayLabel,
      departmentId: String(effDeptId),
      departmentName: String(effDeptName || 'Academia de Polícia Civil'),
      unitId: String(r.unitId || ''),
      unitName: String(r.unitName || 'MEAF'),
      vaultQuantity: 1
    });
  }

  return Array.from(grouped.values()).sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR'));
}

// ============================================================================
// MOTOR DE CORRESPONDÊNCIA SEMÂNTICA E FUZZY DE ARMAS (SOMENTE REGISTROS MEAF)
// ============================================================================
function extractCanonicalCaliber(text: string): string | null {
  const s = String(text || '')
    .toUpperCase()
    .replace(/,/g, '.')
    .replace(/\s+/g, '');

  if (/9X19|9MM|9PARA|9LUGER|9\s*MM/.test(s)) return '9X19MM';
  if (/\.40|40S&W|40SW|CAL40|CAL\.40|\b40\b/.test(s) || /(?:^|[^0-9])40(?:S&W|SW)?(?:$|[^0-9])/.test(s)) return '40SW';
  if (/5\.56|556|223REM|\.223/.test(s)) return '556X45MM';
  if (/7\.62|762|308WIN|\.308/.test(s)) return '762X51MM';
  if (/\.380|380ACP|380AUTO/.test(s)) return '380ACP';
  if (/\.38(?:SPL)?|38SPL|CAL38|CAL\.38/.test(s)) return '38SPL';
  if (/\.45|45ACP/.test(s)) return '45ACP';
  if (/\.12|CAL12|CAL\.12|12GA|GAUGE12|(?:^|[^0-9])12(?:$|[^0-9])/.test(s)) return 'CAL12';
  if (/\.22|22LR/.test(s)) return '22LR';
  if (/\.357|357MAG/.test(s)) return '357MAG';
  return null;
}

function extractCanonicalType(text: string): string | null {
  const norm = normalizeSearchText(text);
  if (/\b(PISTOLA|PIST|PST)\b/.test(norm)) return 'PISTOLA';
  if (/\b(FUZIL|FZ|RIFLE|ASSALTO)\b/.test(norm)) return 'FUZIL';
  if (/\b(CARABINA|CARAB|CT40|CTT40|CTT|CT)\b/.test(norm)) return 'CARABINA';
  if (/\b(ESPINGARDA|ESP|SHOTGUN|PUMP|CALIBRE 12|CAL 12)\b/.test(norm)) return 'ESPINGARDA';
  if (/\b(SUBMETRALHADORA|SUB|SMT|SMG|METRALHADORA)\b/.test(norm)) return 'SUBMETRALHADORA';
  if (/\b(REVOLVER|REV)\b/.test(norm)) return 'REVOLVER';
  return null;
}

function tokenizeAlphaNum(text: string): string[] {
  const stop = new Set([
    'DE', 'DA', 'DO', 'DOS', 'DAS', 'COM', 'EM', 'PARA', 'CAL', 'CALIBRE', 'ARMA', 'ARMAMENTO',
    'TIPO', 'MODELO', 'MOD', 'MM', 'POLICIA', 'CIVIL', 'USO', 'E', 'OU', 'A', 'O'
  ]);
  return normalizeSearchText(text)
    .split(' ')
    .filter(tok => tok.length >= 2 && !stop.has(tok));
}

function scoreWeaponMatch(mention: string, weapon: MeafWeaponCatalogItem): number {
  const normMention = normalizeSearchText(mention);
  if (!normMention) return 0;

  const weaponFullNorm = normalizeSearchText(
    `${weapon.tipoArma} ${weapon.fabricante} ${weapon.modelo} ${weapon.calibre}`
  );
  if (normMention === weaponFullNorm) return 100;

  const mentionType = extractCanonicalType(mention);
  const weaponType = extractCanonicalType(weapon.tipoArma);
  const mentionCal = extractCanonicalCaliber(mention);
  const weaponCal = extractCanonicalCaliber(`${weapon.calibre} ${weapon.modelo}`);

  // Incompatibilidade explícita de tipo ou calibre reduz fortemente a pontuação
  if (mentionType && weaponType && mentionType !== weaponType) {
    // Permitir pequena tolerância apenas entre Carabina e Submetralhadora/Fuzil se modelo bater
    const isLongGunPair =
      (mentionType === 'CARABINA' && (weaponType === 'FUZIL' || weaponType === 'SUBMETRALHADORA')) ||
      (weaponType === 'CARABINA' && (mentionType === 'FUZIL' || mentionType === 'SUBMETRALHADORA'));
    if (!isLongGunPair) return 0;
  }

  if (mentionCal && weaponCal && mentionCal !== weaponCal) {
    return 0;
  }

  let score = 0;

  // Tipo compatível
  if (mentionType && weaponType && mentionType === weaponType) {
    score += 32;
  }

  // Calibre compatível
  if (mentionCal && weaponCal && mentionCal === weaponCal) {
    score += 30;
  }

  // Fabricante
  const fabNorm = normalizeSearchText(weapon.fabricante);
  const fabTokens = tokenizeAlphaNum(fabNorm);
  if (fabNorm && fabTokens.some(t => normMention.includes(t))) {
    score += 20;
  }

  // Modelo (ex: G19, G17, G22, PT 940, T4, TS9, TH40, CTT 40, IA2, Pump)
  const modNorm = normalizeSearchText(weapon.modelo);
  const modCompact = modNorm.replace(/\s+/g, '');
  const mentionCompact = normMention.replace(/\s+/g, '');
  const modTokens = tokenizeAlphaNum(modNorm);

  if (modCompact.length >= 2 && mentionCompact.includes(modCompact)) {
    score += 42;
  } else if (modTokens.length > 0) {
    const matchedModTokens = modTokens.filter(t => {
      if (t.length <= 2) {
        return new RegExp(`\\b${t}\\b`).test(normMention);
      }
      return normMention.includes(t);
    });
    if (matchedModTokens.length > 0) {
      score += Math.round((matchedModTokens.length / modTokens.length) * 34);
    }
  }

  // Sobreposição geral de tokens relevantes
  const mentionTokens = tokenizeAlphaNum(normMention);
  const weaponTokens = new Set(tokenizeAlphaNum(weaponFullNorm));
  if (mentionTokens.length > 0) {
    let overlap = 0;
    for (const mt of mentionTokens) {
      if (weaponTokens.has(mt)) overlap++;
    }
    score += Math.round((overlap / mentionTokens.length) * 18);
  }

  return Math.min(100, score);
}

export function matchMentionAgainstMeafWeapons(
  mention: string,
  meafWeapons: MeafWeaponCatalogItem[]
): ScheduleWeaponMatchResult {
  const cleanMention = String(mention || '').trim();
  if (!cleanMention || meafWeapons.length === 0) {
    return {
      mention: cleanMention,
      status: 'NOT_FOUND',
      selectedWeapon: null,
      candidates: [],
      reason: meafWeapons.length === 0
        ? 'Nenhuma arma cadastrada no módulo ARMAS para Academia de Polícia Civil / MEAF.'
        : 'ARMA NÃO LOCALIZADA NO CADASTRO'
    };
  }

  const scored = meafWeapons
    .map(w => ({ ...w, score: scoreWeaponMatch(cleanMention, w) }))
    .filter(w => w.score >= 30)
    .sort((a, b) => b.score - a.score || a.fullName.localeCompare(b.fullName, 'pt-BR'));

  if (scored.length === 0) {
    return {
      mention: cleanMention,
      status: 'NOT_FOUND',
      selectedWeapon: null,
      candidates: [],
      reason: 'ARMA NÃO LOCALIZADA NO CADASTRO (Academia de Polícia Civil / MEAF).'
    };
  }

  const top = scored[0];
  const second = scored[1];

  // Regra de segurança contra ambiguidade:
  // Só seleciona automaticamente se houver correspondência única forte OU margem clara sobre a 2ª opção.
  const isSingleStrong = scored.length === 1 && top.score >= 58;
  const isClearWinner =
    top.score >= 72 && (!second || (top.score - second.score >= 18 && second.score < 70));

  if (isSingleStrong || isClearWinner) {
    const { score: _s, ...selected } = top;
    return {
      mention: cleanMention,
      status: 'MATCHED',
      selectedWeapon: selected,
      candidates: scored.slice(0, 6),
      reason: `Correspondência validada no cadastro MEAF (${top.score}%).`
    };
  }

  // Mais de uma opção plausível ou correspondência parcial -> exigir seleção manual
  const closeCandidates = scored.filter(c => c.score >= Math.max(30, top.score - 25)).slice(0, 8);
  return {
    mention: cleanMention,
    status: 'AMBIGUOUS',
    selectedWeapon: null,
    candidates: closeCandidates,
    reason:
      closeCandidates.length > 1
        ? `Foram encontradas ${closeCandidates.length} armas compatíveis no cadastro MEAF. Selecione manualmente a arma correta.`
        : `Correspondência parcial (${top.score}%). Confirme manualmente a arma cadastrada no MEAF.`
  };
}

function buildScheduleSystemInstruction(): string {
  return [
    'Você é um especialista em análise pedagógica e extração estruturada de cronogramas de aulas policiais (Acadepol / CFTP) em PDF.',
    'Sua tarefa é ler INTEGRALMENTE todas as páginas do PDF — incluindo tabelas, células mescladas, textos corridos, cabeçalhos e rodapés — e extrair TODAS as aulas previstas no cronograma.',
    '',
    'REGRAS OBRIGATÓRIAS DE EXTRAÇÃO:',
    '1. NÚMERO DA AULA (lessonNumber):',
    '   - Identifique e preserve fielmente a numeração original de cada aula no documento (ex: 1, 2, 3...).',
    '   - Nunca misture o conteúdo de uma aula com o de outra aula.',
    '2. TÍTULO RESUMIDO DA AULA (title):',
    '   - Crie um título curto e objetivo (até 120 caracteres) representando o assunto principal da aula.',
    '   - Exemplo: "Fundamentos de tiro com pistola". Evite descrições extensas neste campo.',
    '3. NOME DA AULA (name):',
    '   - Se o documento apresentar um nome/rótulo próprio da aula (ex: "Aula 01 - Segurança", "Módulo I - Pistola"), extraia-o; caso contrário utilize "Aula N".',
    '4. DESCRIÇÃO COMPLETA DA AULA (description):',
    '   - Extraia o conteúdo programático COMPLETO da aula conforme o documento.',
    '   - NÃO substitua a descrição original por um resumo inventado pela IA.',
    '   - Preserve conteúdos programáticos, procedimentos previstos, atividades práticas, objetivos da instrução e observações relevantes.',
    '   - Se uma aula envolver TANTO manejo quanto tiro, preserve AMBAS as atividades na descrição.',
    '5. CLASSIFICAÇÃO DO CONTEÚDO (classification) — escolha exatamente um de: TEORICA, MANEJO, TIRO:',
    '   - TIRO: se houver disparos, exercícios de tiro, tiro real, práticas de precisão ou qualquer atividade com utilização de munição real. (Se houver manejo + tiro na mesma aula, classifique como TIRO e preserve ambos na descrição).',
    '   - MANEJO: se houver atividade prática de manipulação, operação, montagem/desmontagem, saque, empunhadura, sanar panes ou manejo de armamento SEM disparos/munição.',
    '   - TEORICA: se não houver manejo nem disparos (legislação, doutrina, sala de aula expositiva, regras teóricas sem manipulação prática de arma).',
    '6. MODALIDADE DA AULA (environment) — regra obrigatória:',
    '   - Se classification for MANEJO ou TIRO => environment = "ESTANDE".',
    '   - Se classification for TEORICA => environment = "SALA_DE_AULA".',
    '7. ARMAMENTO UTILIZADO (weaponMentions):',
    '   - Obrigatório preencher para aulas de MANEJO ou TIRO sempre que o documento citar armas (ex: ["Pistola Glock 9mm"], ["Fuzil 5.56", "Pistola .40"]).',
    '   - Extraia os nomes/modelos/calibres exatamente como citados no documento (sem inventar armas que não aparecem no PDF).',
    '   - Se for aula TEORICA sem uso prático de arma, retorne array vazio [].',
    '8. CONTROLE DE MUNIÇÕES:',
    '   - shotsPerStudent: informe um número inteiro SOMENTE se o PDF informar explicitamente a quantidade individual de munições/tiros POR ALUNO naquela aula. Caso NÃO informe, retorne null (NUNCA invente valores!).',
    '   - rawTotalShotsMentioned / ammoIsTotalOnly: se o PDF informar apenas uma quantidade TOTAL de munições sem deixar claro que é por aluno, coloque esse valor em rawTotalShotsMentioned, defina ammoIsTotalOnly = true e mantenha shotsPerStudent = null.',
    '   - hasExplicitAmmoMention: true apenas se houver previsão expressa de consumo de munição na aula.',
    '   - NÃO calcule munição de professor nem total geral (o sistema fará esse cálculo determinístico).',
    '9. METADADOS GERAIS DO CRONOGRAMA:',
    '   - suggestedPlanName: nome sugerido curto para o plano de aula baseado no cabeçalho do documento.',
    '   - suggestedYear: ano vigente com 4 dígitos (ex: "2026") se mencionado no documento, senão "".',
    '   - suggestedCareers: lista de carreiras policiais mencionadas no documento (ex: ["Delegado de Polícia", "Investigador de Polícia"]).',
    '   - suggestedStudentsCount: quantidade de alunos da turma se informada no documento, senão null.'
  ].join('\n');
}

export async function analyzeLessonSchedulePdfWithGemini(
  pool: any,
  pdfBase64: string,
  options?: { subject?: string }
): Promise<AiScheduleAnalysisResponse> {
  const cleanBase64 = validatePdfBase64(pdfBase64);
  const ai = getGeminiClient();
  const modelUsed = 'gemini-4-hydrogen';

  // 1. Carregar EXCLUSIVAMENTE as armas reais do banco de dados: Academia de Polícia Civil / MEAF
  const meafWeapons = await fetchAcadepolMeafWeapons(pool);

  const meafContextLines = meafWeapons.length > 0
    ? meafWeapons.slice(0, 80).map(w => `- ${w.fullName}`).join('\n')
    : '(Nenhuma arma localizada no cadastro da unidade MEAF)';

  const promptParts = [
    'Analise integralmente o cronograma de aulas no arquivo PDF anexo e extraia todas as aulas conforme as regras estabelecidas.',
    options?.subject ? `Matéria de contexto do usuário: ${options.subject}.` : '',
    'Apenas como referência de nomenclatura do acervo real existente na unidade Academia de Polícia Civil / MEAF (extraia o armamento conforme mencionado no PDF, sem inventar armas):',
    meafContextLines
  ].filter(Boolean);

  let response;
  try {
    response = await ai.models.generateContent({
      model: modelUsed,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: cleanBase64
            }
          },
          {
            text: promptParts.join('\n')
          }
        ]
      },
      config: {
        systemInstruction: buildScheduleSystemInstruction(),
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            pagesDetected: { type: Type.INTEGER },
            suggestedPlanName: { type: Type.STRING },
            suggestedYear: { type: Type.STRING },
            suggestedCareers: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            },
            suggestedStudentsCount: { type: Type.INTEGER, nullable: true },
            lessons: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  lessonNumber: { type: Type.INTEGER },
                  name: { type: Type.STRING },
                  title: { type: Type.STRING },
                  classification: { type: Type.STRING },
                  environment: { type: Type.STRING },
                  description: { type: Type.STRING },
                  weaponMentions: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING }
                  },
                  shotsPerStudent: { type: Type.INTEGER, nullable: true },
                  rawTotalShotsMentioned: { type: Type.INTEGER, nullable: true },
                  ammoIsTotalOnly: { type: Type.BOOLEAN },
                  hasExplicitAmmoMention: { type: Type.BOOLEAN },
                  aiNotes: { type: Type.STRING }
                },
                required: [
                  'lessonNumber',
                  'title',
                  'classification',
                  'environment',
                  'description',
                  'weaponMentions',
                  'ammoIsTotalOnly',
                  'hasExplicitAmmoMention'
                ]
              }
            }
          },
          required: ['pagesDetected', 'lessons']
        }
      }
    });
  } catch (err: any) {
    const status = Number(err?.status || err?.statusCode || 0);
    const rawMsg = String(err?.message || 'Erro desconhecido na API de IA.');
    if (status === 403 || status === 400 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMsg)) {
      const wrapped: any = new Error(
        'Não foi possível autenticar a chave da API Gemini. Verifique a chave configurada em Settings > Secrets.'
      );
      wrapped.statusCode = status || 403;
      throw wrapped;
    }
    if (status === 429 || /RESOURCE_EXHAUSTED/i.test(rawMsg)) {
      const wrapped: any = new Error(
        'Limite de requisições da API Gemini atingido no momento. Aguarde alguns instantes e tente novamente.'
      );
      wrapped.statusCode = 429;
      throw wrapped;
    }
    const wrapped: any = new Error(`Falha na leitura do cronograma PDF por IA: ${rawMsg}`);
    wrapped.statusCode = status >= 400 && status < 600 ? status : 502;
    throw wrapped;
  }

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    const err: any = new Error('A IA retornou uma resposta vazia ao analisar o cronograma PDF.');
    err.statusCode = 502;
    throw err;
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const err: any = new Error('A resposta estruturada da IA não pôde ser interpretada como JSON válido.');
    err.statusCode = 502;
    throw err;
  }

  const suggestedStudentsCount =
    Number.isFinite(Number(parsed?.suggestedStudentsCount)) && Number(parsed?.suggestedStudentsCount) > 0
      ? Math.trunc(Number(parsed.suggestedStudentsCount))
      : null;

  const rawLessons = Array.isArray(parsed?.lessons) ? parsed.lessons : [];
  const lessons: AiParsedScheduleLesson[] = rawLessons.map((item: any, idx: number) => {
    const lessonNumber =
      Number.isInteger(Number(item?.lessonNumber)) && Number(item?.lessonNumber) > 0
        ? Number(item.lessonNumber)
        : idx + 1;

    // Normaliza classificação e aplica regra obrigatória Classificação <-> Modalidade
    const rawClass = normalizeSearchText(item?.classification);
    let classification: LessonContentClassification = 'TEORICA';
    if (rawClass.includes('TIRO') || rawClass.includes('DISPARO')) {
      classification = 'TIRO';
    } else if (rawClass.includes('MANEJO') || rawClass.includes('MANUSEIO')) {
      classification = 'MANEJO';
    } else {
      classification = 'TEORICA';
    }

    const environment: LessonEnvironment =
      classification === 'MANEJO' || classification === 'TIRO' ? 'ESTANDE' : 'SALA_DE_AULA';

    const title = String(item?.title || '').replace(/\s+/g, ' ').trim().slice(0, 150);
    const name = String(item?.name || '').replace(/\s+/g, ' ').trim().slice(0, 120) || `Aula ${lessonNumber}`;
    const description = String(item?.description || '').trim().slice(0, 4000);

    // Munições: nunca inventa valores; arredondamento obrigatório para cima no professor
    const rawSps =
      item?.shotsPerStudent !== null && item?.shotsPerStudent !== undefined && item?.shotsPerStudent !== ''
        ? Math.trunc(Number(item.shotsPerStudent))
        : null;
    const shotsPerStudent = rawSps !== null && Number.isFinite(rawSps) && rawSps > 0 ? rawSps : null;

    const rawTotal =
      item?.rawTotalShotsMentioned !== null &&
      item?.rawTotalShotsMentioned !== undefined &&
      item?.rawTotalShotsMentioned !== ''
        ? Math.trunc(Number(item.rawTotalShotsMentioned))
        : null;
    const rawTotalShotsMentioned = rawTotal !== null && Number.isFinite(rawTotal) && rawTotal > 0 ? rawTotal : null;
    const ammoIsTotalOnly = Boolean(item?.ammoIsTotalOnly) || (shotsPerStudent === null && rawTotalShotsMentioned !== null);
    const hasExplicitAmmoMention =
      Boolean(item?.hasExplicitAmmoMention) || shotsPerStudent !== null || rawTotalShotsMentioned !== null;

    const instructorShots = shotsPerStudent !== null ? Math.ceil(shotsPerStudent / 2) : null;
    const studentsCount = suggestedStudentsCount;
    const totalShots =
      shotsPerStudent !== null && instructorShots !== null && studentsCount !== null && studentsCount > 0
        ? studentsCount * shotsPerStudent + instructorShots
        : null;

    // Associação determinística de armas contra o módulo ARMAS (Academia de Polícia Civil / MEAF)
    const rawMentions: string[] = Array.isArray(item?.weaponMentions)
      ? Array.from(
          new Set(
            item.weaponMentions
              .map((m: any) => String(m || '').replace(/\s+/g, ' ').trim())
              .filter(Boolean)
          )
        )
      : [];

    const weaponMatches: ScheduleWeaponMatchResult[] =
      classification === 'MANEJO' || classification === 'TIRO'
        ? rawMentions.map(m => matchMentionAgainstMeafWeapons(m, meafWeapons))
        : [];

    return {
      lessonNumber,
      name,
      title,
      environment,
      classification,
      description,
      weaponMentions: rawMentions,
      weaponMatches,
      shotsPerStudent,
      instructorShots,
      studentsCount,
      totalShots,
      rawTotalShotsMentioned,
      ammoIsTotalOnly,
      hasExplicitAmmoMention,
      aiNotes: item?.aiNotes ? String(item.aiNotes).trim() : undefined
    };
  });

  const rawYear = String(parsed?.suggestedYear || '').replace(/\D/g, '').slice(0, 4);
  const suggestedCareers: string[] = Array.isArray(parsed?.suggestedCareers)
    ? Array.from(new Set(parsed.suggestedCareers.map((c: any) => String(c || '').trim()).filter(Boolean)))
    : [];

  return {
    pagesDetected: Number.isFinite(Number(parsed?.pagesDetected))
      ? Math.max(1, Math.round(Number(parsed.pagesDetected)))
      : 1,
    modelUsed,
    suggestedPlanName: String(parsed?.suggestedPlanName || '').trim().slice(0, 200),
    suggestedYear: /^\d{4}$/.test(rawYear) ? rawYear : '',
    suggestedCareers,
    suggestedStudentsCount,
    meafWeapons,
    lessons
  };
}
