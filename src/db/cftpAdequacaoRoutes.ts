import { Router, Request, Response } from 'express';
import type {
  CftpAdequacaoDetalhesResponse,
  CftpAdequacaoHistoricoItem,
  CftpAdequacaoResumo,
  CftpModuleScheduleRow,
  LessonPlan,
  LessonPlanItem
} from '../types';
import {
  buildSlotOverrideKey,
  evaluateExistingScheduleIntegrity,
  ExternalRangeSlot,
  formatIsoToBrDateServer,
  GeneratedHistoryDraft,
  isMeafScheduleRow,
  normalizeDateToIsoServer,
  normalizeTurmaKey,
  parseHorarioWindowServer,
  runCftpRangeAdaptationEngine
} from './cftpRangeAdaptationEngine';
import {
  buildLessonPlansByCareerMap,
  getCourseLinkedLessonPlanIds,
  resolveLessonPlanForCftpTurma
} from '../utils/cftpLessonPlanResolver';
import {
  AiOptimizerCourseInput,
  optimizeCftpRangeWithAi
} from '../server/cftpRangeAiOptimizer';

let cftpAdequacaoSchemaEnsured = false;

export async function ensureCftpAdequacaoSchema(pool: any): Promise<void> {
  if (cftpAdequacaoSchemaEnsured) return;
  try {
    const columnsToAdd: Array<[string, string]> = [
      ['AULA_ORIGINAL_NUM', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `AULA_ORIGINAL_NUM` INT DEFAULT NULL AFTER `ORDEM_LINHA_HORARIO_MODULO_CFTP`'],
      ['AULA_EFETIVA_NUM', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `AULA_EFETIVA_NUM` INT DEFAULT NULL AFTER `AULA_ORIGINAL_NUM`'],
      ['ATIVIDADE_ORIGINAL', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `ATIVIDADE_ORIGINAL` VARCHAR(255) DEFAULT NULL AFTER `AULA_EFETIVA_NUM`'],
      ['MODALIDADE_ORIGINAL', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `MODALIDADE_ORIGINAL` VARCHAR(32) DEFAULT NULL AFTER `ATIVIDADE_ORIGINAL`'],
      ['ARMAMENTO_ORIGINAL', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `ARMAMENTO_ORIGINAL` VARCHAR(255) DEFAULT NULL AFTER `MODALIDADE_ORIGINAL`'],
      ['ATIVIDADE_EFETIVA', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `ATIVIDADE_EFETIVA` VARCHAR(255) DEFAULT NULL AFTER `ARMAMENTO_ORIGINAL`'],
      ['MODALIDADE_EFETIVA', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `MODALIDADE_EFETIVA` VARCHAR(32) DEFAULT NULL AFTER `ATIVIDADE_EFETIVA`'],
      ['ARMAMENTO_EFETIVO', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `ARMAMENTO_EFETIVO` VARCHAR(255) DEFAULT NULL AFTER `MODALIDADE_EFETIVA`'],
      ['STATUS_ADEQUACAO', "ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `STATUS_ADEQUACAO` VARCHAR(32) NOT NULL DEFAULT 'MANTIDA' AFTER `ARMAMENTO_EFETIVO`"],
      ['ADEQUACAO_MANUAL', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `ADEQUACAO_MANUAL` TINYINT(1) NOT NULL DEFAULT 0 AFTER `STATUS_ADEQUACAO`'],
      ['APROVADO_ADMIN', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `APROVADO_ADMIN` TINYINT(1) NOT NULL DEFAULT 0 AFTER `ADEQUACAO_MANUAL`'],
      ['MOTIVO_ADEQUACAO', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `MOTIVO_ADEQUACAO` VARCHAR(500) DEFAULT NULL AFTER `APROVADO_ADMIN`'],
      ['COMPENSACAO_REF_DATA', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `COMPENSACAO_REF_DATA` VARCHAR(32) DEFAULT NULL AFTER `MOTIVO_ADEQUACAO`'],
      ['COMPENSACAO_REF_HORARIO', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `COMPENSACAO_REF_HORARIO` VARCHAR(100) DEFAULT NULL AFTER `COMPENSACAO_REF_DATA`'],
      ['COMPENSACAO_REF_AULA_NUM', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `COMPENSACAO_REF_AULA_NUM` INT DEFAULT NULL AFTER `COMPENSACAO_REF_HORARIO`'],
      ['AULA_CONJUNTA', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `AULA_CONJUNTA` TINYINT(1) NOT NULL DEFAULT 0 AFTER `COMPENSACAO_REF_AULA_NUM`'],
      ['AULA_CONJUNTA_GRUPO', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `AULA_CONJUNTA_GRUPO` VARCHAR(120) DEFAULT NULL AFTER `AULA_CONJUNTA`'],
      ['AULA_CONJUNTA_MARCADO_POR_ID', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `AULA_CONJUNTA_MARCADO_POR_ID` VARCHAR(64) DEFAULT NULL AFTER `AULA_CONJUNTA_GRUPO`'],
      ['AULA_CONJUNTA_MARCADO_POR_NOME', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `AULA_CONJUNTA_MARCADO_POR_NOME` VARCHAR(255) DEFAULT NULL AFTER `AULA_CONJUNTA_MARCADO_POR_ID`'],
      ['ADEQUACAO_ORIGEM_CURSO_ID', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `ADEQUACAO_ORIGEM_CURSO_ID` VARCHAR(64) DEFAULT NULL AFTER `AULA_CONJUNTA_MARCADO_POR_NOME`'],
      ['MODULO_ORIGEM_AULA', 'ALTER TABLE `HORARIO_MODULO_CFTP` ADD COLUMN `MODULO_ORIGEM_AULA` VARCHAR(100) DEFAULT NULL AFTER `ADEQUACAO_ORIGEM_CURSO_ID`']
    ];

    for (const [colName, ddl] of columnsToAdd) {
      const [colCheck]: any = await pool.query(
        `SELECT COUNT(*) as cnt FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'HORARIO_MODULO_CFTP' AND COLUMN_NAME = ?`,
        [colName]
      );
      if (!colCheck?.[0]?.cnt) {
        await pool.query(ddl);
      }
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`CFTP_ADEQUACAO_HISTORICO\` (
        \`ID_ADEQUACAO\` VARCHAR(64) NOT NULL,
        \`NUMERO_REGISTRO\` INT NOT NULL DEFAULT 1,
        \`CURSO_ID\` VARCHAR(64) NOT NULL,
        \`TURMA\` VARCHAR(100) NOT NULL,
        \`TIPO_OPERACAO\` VARCHAR(32) NOT NULL DEFAULT 'AUTOMATICA',
        \`STATUS_REGISTRO\` VARCHAR(32) NOT NULL DEFAULT 'APLICADA',
        \`AULA_ORIGINAL_NUM\` INT DEFAULT NULL,
        \`ATIVIDADE_ORIGINAL\` VARCHAR(255) DEFAULT NULL,
        \`MODALIDADE_ORIGINAL\` VARCHAR(32) DEFAULT NULL,
        \`ARMAMENTO_ORIGINAL\` VARCHAR(255) DEFAULT NULL,
        \`DATA_ORIGINAL\` VARCHAR(32) DEFAULT NULL,
        \`HORARIO_ORIGINAL\` VARCHAR(100) DEFAULT NULL,
        \`NOVA_AULA_NUM\` INT DEFAULT NULL,
        \`NOVA_ATIVIDADE\` VARCHAR(255) DEFAULT NULL,
        \`NOVA_MODALIDADE\` VARCHAR(32) DEFAULT NULL,
        \`NOVO_ARMAMENTO\` VARCHAR(255) DEFAULT NULL,
        \`DATA_AJUSTADA\` VARCHAR(32) DEFAULT NULL,
        \`HORARIO_AJUSTADO\` VARCHAR(100) DEFAULT NULL,
        \`MOTIVO\` VARCHAR(500) NOT NULL,
        \`AULA_COMPENSADA_INFO\` VARCHAR(500) DEFAULT NULL,
        \`DATA_COMPENSACAO\` VARCHAR(32) DEFAULT NULL,
        \`HORARIO_COMPENSACAO\` VARCHAR(100) DEFAULT NULL,
        \`SITUACAO_TEXTO\` VARCHAR(255) DEFAULT NULL,
        \`ESCOPO_ADEQUACAO\` VARCHAR(40) NOT NULL DEFAULT 'CURSO_ATUAL',
        \`CURSO_ORIGEM_GATILHO_ID\` VARCHAR(64) DEFAULT NULL,
        \`CURSO_ORIGEM_GATILHO_NOME\` VARCHAR(255) DEFAULT NULL,
        \`RESPONSAVEL_ID\` VARCHAR(64) DEFAULT NULL,
        \`RESPONSAVEL_NOME\` VARCHAR(255) DEFAULT NULL,
        \`JUSTIFICATIVA_MANUAL\` TEXT DEFAULT NULL,
        \`DATA_HORA_ADEQUACAO\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`ID_ADEQUACAO\`),
        KEY \`idx_cftp_adeq_hist_curso\` (\`CURSO_ID\`, \`NUMERO_REGISTRO\`),
        KEY \`idx_cftp_adeq_hist_turma\` (\`CURSO_ID\`, \`TURMA\`),
        KEY \`idx_cftp_adeq_hist_data\` (\`DATA_HORA_ADEQUACAO\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const histColumnsToAdd: Array<[string, string]> = [
      ['ESCOPO_ADEQUACAO', "ALTER TABLE `CFTP_ADEQUACAO_HISTORICO` ADD COLUMN `ESCOPO_ADEQUACAO` VARCHAR(40) NOT NULL DEFAULT 'CURSO_ATUAL' AFTER `SITUACAO_TEXTO`"],
      ['CURSO_ORIGEM_GATILHO_ID', 'ALTER TABLE `CFTP_ADEQUACAO_HISTORICO` ADD COLUMN `CURSO_ORIGEM_GATILHO_ID` VARCHAR(64) DEFAULT NULL AFTER `ESCOPO_ADEQUACAO`'],
      ['CURSO_ORIGEM_GATILHO_NOME', 'ALTER TABLE `CFTP_ADEQUACAO_HISTORICO` ADD COLUMN `CURSO_ORIGEM_GATILHO_NOME` VARCHAR(255) DEFAULT NULL AFTER `CURSO_ORIGEM_GATILHO_ID`']
    ];
    for (const [colName, ddl] of histColumnsToAdd) {
      const [colCheck]: any = await pool.query(
        `SELECT COUNT(*) as cnt FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'CFTP_ADEQUACAO_HISTORICO' AND COLUMN_NAME = ?`,
        [colName]
      );
      if (!colCheck?.[0]?.cnt) {
        await pool.query(ddl);
      }
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`CFTP_ADEQUACAO_CONFIG\` (
        \`CURSO_ID\` VARCHAR(64) NOT NULL,
        \`PRIORIDADE_TURMAS_JSON\` JSON DEFAULT NULL,
        \`RESUMO_ULTIMA_EXECUCAO_JSON\` LONGTEXT DEFAULT NULL,
        \`ATUALIZADO_POR_ID\` VARCHAR(64) DEFAULT NULL,
        \`ATUALIZADO_POR_NOME\` VARCHAR(255) DEFAULT NULL,
        \`DATA_ATUALIZACAO\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`CURSO_ID\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    cftpAdequacaoSchemaEnsured = true;
  } catch (err) {
    console.warn('[Aviso schema CFTP adequação estande]', err);
  }
}

export async function resolveMeafAdminActor(
  pool: any,
  rawActorId: any
): Promise<{
  allowed: boolean;
  statusCode: number;
  error?: string;
  user?: {
    id: string;
    name: string;
    masp: string;
    role: string;
    isGeral: boolean;
  };
}> {
  const actorId = String(rawActorId || '').trim();
  if (!actorId) {
    return { allowed: false, statusCode: 401, error: 'Usuário não autenticado.' };
  }

  const [rows]: any = await pool.query(
    `SELECT u.ID_USUARIOS as id, u.NOME_USUARIOS as name, u.MASP_USUARIOS as masp,
            u.PERFIL_USUARIOS as role, u.ROLES_USUARIOS as rolesJson,
            u.DEPARTAMENTO_ID_USUARIOS as deptId, u.UNIDADE_ID_USUARIOS as unitId,
            u.DISCIPLINA_PROFESSOR_USUARIOS as teacherSubject,
            u.MATERIA_COORDENACAO_USUARIOS as coordSubject,
            d.NOME_DEPARTAMENTOS as deptName, d.CODIGO_DEPARTAMENTOS as deptCode,
            un.NOME_UNIDADES as unitName
     FROM USUARIOS u
     LEFT JOIN DEPARTAMENTOS d ON d.ID_DEPARTAMENTOS = u.DEPARTAMENTO_ID_USUARIOS
     LEFT JOIN UNIDADES un ON un.ID_UNIDADES = u.UNIDADE_ID_USUARIOS
     WHERE u.ID_USUARIOS = ? LIMIT 1`,
    [actorId]
  );

  const u = rows?.[0];
  if (!u) {
    return { allowed: false, statusCode: 401, error: 'Usuário não encontrado.' };
  }

  let rolesList: string[] = [String(u.role || '')];
  if (u.rolesJson) {
    try {
      const parsed = typeof u.rolesJson === 'string' ? JSON.parse(u.rolesJson) : u.rolesJson;
      if (Array.isArray(parsed)) rolesList = [...rolesList, ...parsed.map(String)];
    } catch (_) {}
  }
  const normRoles = rolesList.map(r => r.trim().toLowerCase());
  const isGeral = normRoles.includes('geral');
  const isAdmin = normRoles.includes('administrador') || normRoles.includes('administrativo');

  const normDept = `${String(u.deptName || '')} ${String(u.deptCode || '')} ${String(u.deptId || '')}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  const isAcadepol = normDept.includes('ACADEMIA') || normDept.includes('ACADEPOL') || normDept.includes('DEPT-ACAD');

  const normUnit = `${String(u.unitName || '')} ${String(u.unitId || '')}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  const subjCoord = String(u.coordSubject || '').trim().toUpperCase();
  const subjTeacher = String(u.teacherSubject || '').trim().toUpperCase();
  const isMeaf =
    subjCoord === 'MEAF' ||
    subjTeacher === 'MEAF' ||
    normUnit.includes('MEAF') ||
    String(u.unitId || '').toLowerCase() === 'unit-acad-meaf';

  if (isGeral || (isAdmin && isAcadepol && isMeaf)) {
    return {
      allowed: true,
      statusCode: 200,
      user: {
        id: String(u.id),
        name: String(u.name || ''),
        masp: String(u.masp || ''),
        role: String(u.role || ''),
        isGeral
      }
    };
  }

  return {
    allowed: false,
    statusCode: 403,
    error: 'Ação restrita a administradores vinculados à Academia de Polícia Civil na disciplina MEAF.'
  };
}

interface CoursePlanMetaRow {
  id: string;
  name: string;
  module?: string | null;
  code?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  lessonPlanId?: string | null;
  lessonPlanName?: string | null;
  planosAulaJson?: any;
}

function parsePlanosAulaJsonMeta(raw: any): {
  lessonPlanIds: string[];
  lessonPlansByCareer: Record<string, string>;
} {
  if (!raw) return { lessonPlanIds: [], lessonPlansByCareer: {} };
  let parsed: any = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { lessonPlanIds: [], lessonPlansByCareer: {} };
    }
  }
  if (Array.isArray(parsed)) {
    return {
      lessonPlanIds: Array.from(
        new Set<string>(parsed.map((x: any) => String(x || '').trim()).filter(Boolean))
      ),
      lessonPlansByCareer: {}
    };
  }
  if (parsed && typeof parsed === 'object') {
    const ids: string[] = Array.isArray(parsed.lessonPlanIds)
      ? Array.from(
          new Set<string>(parsed.lessonPlanIds.map((x: any) => String(x || '').trim()).filter(Boolean))
        )
      : [];
    const byCareer: Record<string, string> = {};
    if (parsed.lessonPlansByCareer && typeof parsed.lessonPlansByCareer === 'object') {
      for (const [k, v] of Object.entries(parsed.lessonPlansByCareer)) {
        const key = String(k || '').trim().toUpperCase();
        const val = String(v || '').trim();
        if (key && val) byCareer[key] = val;
      }
    }
    return { lessonPlanIds: ids, lessonPlansByCareer: byCareer };
  }
  return { lessonPlanIds: [], lessonPlansByCareer: {} };
}

async function loadCoursePlanMeta(conn: any, courseId: string): Promise<CoursePlanMetaRow | null> {
  try {
    const [rows]: any = await conn.query(
      `SELECT ID_CURSOS_ACADEMIA as id, NOME_CURSOS_ACADEMIA as name, MODULO_CURSOS_ACADEMIA as module,
              CODIGO_CURSOS_ACADEMIA as code, DATA_INICIO_CURSOS_ACADEMIA as startDate,
              DATA_FIM_CURSOS_ACADEMIA as endDate, PLANO_AULA_ID_CURSOS_ACADEMIA as lessonPlanId,
              PLANO_AULA_NOME_CURSOS_ACADEMIA as lessonPlanName, PLANOS_AULA_JSON as planosAulaJson
       FROM CURSOS_ACADEMIA WHERE ID_CURSOS_ACADEMIA = ? LIMIT 1`,
      [courseId]
    );
    return rows?.[0] || null;
  } catch {
    const [rows]: any = await conn.query(
      `SELECT ID_CURSOS_ACADEMIA as id, NOME_CURSOS_ACADEMIA as name, MODULO_CURSOS_ACADEMIA as module,
              CODIGO_CURSOS_ACADEMIA as code, DATA_INICIO_CURSOS_ACADEMIA as startDate,
              DATA_FIM_CURSOS_ACADEMIA as endDate, PLANO_AULA_ID_CURSOS_ACADEMIA as lessonPlanId,
              PLANO_AULA_NOME_CURSOS_ACADEMIA as lessonPlanName
       FROM CURSOS_ACADEMIA WHERE ID_CURSOS_ACADEMIA = ? LIMIT 1`,
      [courseId]
    );
    return rows?.[0] || null;
  }
}

async function loadCourseLessonPlansBundle(
  conn: any,
  courseMeta: {
    lessonPlanId?: string | null;
    lessonPlanIds?: string[];
    lessonPlansByCareer?: Record<string, string>;
    planosAulaJson?: any;
  },
  scheduleRows: CftpModuleScheduleRow[]
): Promise<{
  primaryItems: LessonPlanItem[];
  lessonsDataByTurmaKey: Map<string, LessonPlanItem[]>;
  lessonPlanIds: string[];
  lessonPlansByCareer: Record<string, string>;
  combinedPlanName: string | null;
}> {
  const fromJson = parsePlanosAulaJsonMeta(courseMeta.planosAulaJson);
  const mergedIds = getCourseLinkedLessonPlanIds({
    lessonPlanId: courseMeta.lessonPlanId || undefined,
    lessonPlanIds:
      courseMeta.lessonPlanIds && courseMeta.lessonPlanIds.length > 0
        ? courseMeta.lessonPlanIds
        : fromJson.lessonPlanIds,
    lessonPlansByCareer:
      courseMeta.lessonPlansByCareer && Object.keys(courseMeta.lessonPlansByCareer).length > 0
        ? courseMeta.lessonPlansByCareer
        : fromJson.lessonPlansByCareer
  });

  if (mergedIds.length === 0) {
    return {
      primaryItems: [],
      lessonsDataByTurmaKey: new Map(),
      lessonPlanIds: [],
      lessonPlansByCareer: {},
      combinedPlanName: null
    };
  }

  const placeholders = mergedIds.map(() => '?').join(', ');
  let rows: any[] = [];
  try {
    const [resRows]: any = await conn.query(
      `SELECT ID_PLANOS_AULA as id, NOME_PLANOS_AULA as name, CARREIRA_PLANOS_AULA as career,
              CARREIRAS_PLANOS_AULA as careersJson, DADOS_AULAS_PLANOS_AULA as lessonsData
       FROM PLANOS_AULA
       WHERE ID_PLANOS_AULA IN (${placeholders})`,
      mergedIds
    );
    rows = resRows || [];
  } catch {
    const [resRows]: any = await conn.query(
      `SELECT ID_PLANOS_AULA as id, NOME_PLANOS_AULA as name, CARREIRA_PLANOS_AULA as career,
              DADOS_AULAS_PLANOS_AULA as lessonsData
       FROM PLANOS_AULA
       WHERE ID_PLANOS_AULA IN (${placeholders})`,
      mergedIds
    );
    rows = resRows || [];
  }

  const planById = new Map<string, LessonPlan>();
  for (const r of rows) {
    let items: LessonPlanItem[] = [];
    if (typeof r.lessonsData === 'string') {
      try {
        const parsed = JSON.parse(r.lessonsData);
        if (Array.isArray(parsed)) items = parsed;
      } catch (_) {}
    } else if (Array.isArray(r.lessonsData)) {
      items = r.lessonsData;
    }

    let careersArr: string[] = [];
    if (typeof r.careersJson === 'string') {
      try {
        const parsed = JSON.parse(r.careersJson);
        if (Array.isArray(parsed)) careersArr = parsed.map(String);
      } catch (_) {}
    } else if (Array.isArray(r.careersJson)) {
      careersArr = r.careersJson.map(String);
    }
    if (careersArr.length === 0 && r.career) {
      careersArr = String(r.career)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }

    planById.set(String(r.id), {
      id: String(r.id),
      name: String(r.name || ''),
      year: new Date().getFullYear(),
      type: 'curso de formação',
      career: r.career ? String(r.career) : undefined,
      careers: careersArr,
      lessonCount: items.length,
      lessonsData: items,
      createdAt: ''
    });
  }

  const orderedPlans = mergedIds.map((id) => planById.get(id)).filter((p): p is LessonPlan => Boolean(p));
  const autoCareerMap = buildLessonPlansByCareerMap(orderedPlans);
  const explicitMap =
    courseMeta.lessonPlansByCareer && Object.keys(courseMeta.lessonPlansByCareer).length > 0
      ? courseMeta.lessonPlansByCareer
      : fromJson.lessonPlansByCareer;
  const resolvedByCareer: Record<string, string> = {};
  for (const [k, v] of Object.entries(autoCareerMap)) {
    if (v) resolvedByCareer[k] = v;
  }
  for (const [k, v] of Object.entries(explicitMap)) {
    if (v && planById.has(v)) resolvedByCareer[k] = v;
  }

  const courseRef = {
    lessonPlanId: courseMeta.lessonPlanId || orderedPlans[0]?.id,
    lessonPlanIds: orderedPlans.map((p) => p.id),
    lessonPlansByCareer: resolvedByCareer
  };

  const lessonsDataByTurmaKey = new Map<string, LessonPlanItem[]>();
  for (const row of scheduleRows) {
    const tKey = normalizeTurmaKey(row.turma);
    if (!tKey || lessonsDataByTurmaKey.has(tKey)) continue;
    const matched = resolveLessonPlanForCftpTurma(courseRef, row.turma, orderedPlans);
    if (matched) {
      lessonsDataByTurmaKey.set(tKey, matched.lessonsData || []);
    }
  }

  const primaryPlan =
    (courseMeta.lessonPlanId ? planById.get(String(courseMeta.lessonPlanId)) : undefined) || orderedPlans[0];
  return {
    primaryItems: primaryPlan?.lessonsData || [],
    lessonsDataByTurmaKey,
    lessonPlanIds: orderedPlans.map((p) => p.id),
    lessonPlansByCareer: resolvedByCareer,
    combinedPlanName: orderedPlans.map((p) => p.name).filter(Boolean).join(' + ') || null
  };
}

async function loadExternalOccupiedRangeSlots(conn: any, excludeCourseId: string): Promise<ExternalRangeSlot[]> {
  try {
    const [rows]: any = await conn.query(
      `SELECT h.CURSO_ID_HORARIO_MODULO_CFTP as courseId,
              c.NOME_CURSOS_ACADEMIA as courseName,
              h.TURMA_HORARIO_MODULO_CFTP as turma,
              h.DATA_HORARIO_MODULO_CFTP as dataVal,
              h.HORARIO_HORARIO_MODULO_CFTP as horarioVal
       FROM HORARIO_MODULO_CFTP h
       LEFT JOIN CURSOS_ACADEMIA c ON c.ID_CURSOS_ACADEMIA = h.CURSO_ID_HORARIO_MODULO_CFTP
       WHERE h.CURSO_ID_HORARIO_MODULO_CFTP <> ?
         AND h.MODALIDADE_EFETIVA = 'TIRO'`,
      [excludeCourseId]
    );
    const result: ExternalRangeSlot[] = [];
    for (const r of rows || []) {
      const isoDate = normalizeDateToIsoServer(r.dataVal);
      if (!isoDate) continue;
      const win = parseHorarioWindowServer(r.horarioVal);
      result.push({
        courseId: String(r.courseId || ''),
        courseName: String(r.courseName || ''),
        turma: String(r.turma || ''),
        isoDate,
        startMin: win.startMin,
        endMin: win.endMin,
        horario: String(r.horarioVal || '')
      });
    }
    return result;
  } catch {
    return [];
  }
}

async function getNextHistorySequenceNumber(conn: any, courseId: string): Promise<number> {
  const [rows]: any = await conn.query(
    `SELECT COALESCE(MAX(NUMERO_REGISTRO), 0) as maxNum FROM CFTP_ADEQUACAO_HISTORICO WHERE CURSO_ID = ?`,
    [courseId]
  );
  return Number(rows?.[0]?.maxNum || 0) + 1;
}

async function appendHistoryRecordsTx(
  conn: any,
  courseId: string,
  entries: GeneratedHistoryDraft[]
): Promise<void> {
  if (!entries || entries.length === 0) return;
  let nextNum = await getNextHistorySequenceNumber(conn, courseId);
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const id = `adeq-${Date.now()}-${nextNum}-${Math.random().toString(36).slice(2, 7)}`;
    await conn.query(
      `INSERT INTO CFTP_ADEQUACAO_HISTORICO (
        ID_ADEQUACAO, NUMERO_REGISTRO, CURSO_ID, TURMA, TIPO_OPERACAO, STATUS_REGISTRO,
        AULA_ORIGINAL_NUM, ATIVIDADE_ORIGINAL, MODALIDADE_ORIGINAL, ARMAMENTO_ORIGINAL,
        DATA_ORIGINAL, HORARIO_ORIGINAL,
        NOVA_AULA_NUM, NOVA_ATIVIDADE, NOVA_MODALIDADE, NOVO_ARMAMENTO,
        DATA_AJUSTADA, HORARIO_AJUSTADO,
        MOTIVO, AULA_COMPENSADA_INFO, DATA_COMPENSACAO, HORARIO_COMPENSACAO,
        SITUACAO_TEXTO, ESCOPO_ADEQUACAO, CURSO_ORIGEM_GATILHO_ID, CURSO_ORIGEM_GATILHO_NOME,
        RESPONSAVEL_ID, RESPONSAVEL_NOME, JUSTIFICATIVA_MANUAL, DATA_HORA_ADEQUACAO
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        id,
        nextNum,
        courseId,
        String(e.turma || '').slice(0, 100),
        e.tipoOperacao,
        e.statusRegistro,
        e.aulaOriginalNum ?? null,
        e.atividadeOriginal ? String(e.atividadeOriginal).slice(0, 255) : null,
        e.modalidadeOriginal || null,
        e.armamentoOriginal ? String(e.armamentoOriginal).slice(0, 255) : null,
        e.dataOriginal ? String(e.dataOriginal).slice(0, 32) : null,
        e.horarioOriginal ? String(e.horarioOriginal).slice(0, 100) : null,
        e.novaAulaNum ?? null,
        e.novaAtividade ? String(e.novaAtividade).slice(0, 255) : null,
        e.novaModalidade || null,
        e.novoArmamento ? String(e.novoArmamento).slice(0, 255) : null,
        e.dataAjustada ? String(e.dataAjustada).slice(0, 32) : null,
        e.horarioAjustado ? String(e.horarioAjustado).slice(0, 100) : null,
        String(e.motivo || 'Adequação de horário do estande de tiro.').slice(0, 500),
        e.aulaCompensadaInfo ? String(e.aulaCompensadaInfo).slice(0, 500) : null,
        e.dataCompensacao ? String(e.dataCompensacao).slice(0, 32) : null,
        e.horarioCompensacao ? String(e.horarioCompensacao).slice(0, 100) : null,
        e.situacaoTexto ? String(e.situacaoTexto).slice(0, 255) : null,
        e.escopoAdequacao ? String(e.escopoAdequacao).slice(0, 40) : 'CURSO_ATUAL',
        e.cursoOrigemGatilhoId ? String(e.cursoOrigemGatilhoId).slice(0, 64) : null,
        e.cursoOrigemGatilhoNome ? String(e.cursoOrigemGatilhoNome).slice(0, 255) : null,
        e.responsavelId || null,
        e.responsavelNome ? String(e.responsavelNome).slice(0, 255) : null,
        e.justificativaManual ? String(e.justificativaManual).slice(0, 2000) : null
      ]
    );
    nextNum++;
  }
}

export async function persistAdaptedScheduleRowsTx(
  conn: any,
  courseId: string,
  rows: CftpModuleScheduleRow[]
): Promise<CftpModuleScheduleRow[]> {
  await conn.query('DELETE FROM HORARIO_MODULO_CFTP WHERE CURSO_ID_HORARIO_MODULO_CFTP = ?', [courseId]);

  const savedRows: CftpModuleScheduleRow[] = [];
  for (let idx = 0; idx < rows.length; idx++) {
    const r = rows[idx];
    const rowId = r.id && String(r.id).trim() ? String(r.id).trim() : `hmc-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
    await conn.query(
      `INSERT INTO HORARIO_MODULO_CFTP (
        ID_HORARIO_MODULO_CFTP, CURSO_ID_HORARIO_MODULO_CFTP, DATA_HORARIO_MODULO_CFTP,
        HORARIO_HORARIO_MODULO_CFTP, TURMA_HORARIO_MODULO_CFTP, SIGLA_HORARIO_MODULO_CFTP,
        DISCIPLINA_HORARIO_MODULO_CFTP, SALA_HORARIO_MODULO_CFTP, ORDEM_LINHA_HORARIO_MODULO_CFTP,
        AULA_ORIGINAL_NUM, AULA_EFETIVA_NUM,
        ATIVIDADE_ORIGINAL, MODALIDADE_ORIGINAL, ARMAMENTO_ORIGINAL,
        ATIVIDADE_EFETIVA, MODALIDADE_EFETIVA, ARMAMENTO_EFETIVO,
        STATUS_ADEQUACAO, ADEQUACAO_MANUAL, APROVADO_ADMIN, MOTIVO_ADEQUACAO,
        COMPENSACAO_REF_DATA, COMPENSACAO_REF_HORARIO, COMPENSACAO_REF_AULA_NUM,
        AULA_CONJUNTA, AULA_CONJUNTA_GRUPO, AULA_CONJUNTA_MARCADO_POR_ID, AULA_CONJUNTA_MARCADO_POR_NOME,
        ADEQUACAO_ORIGEM_CURSO_ID, MODULO_ORIGEM_AULA
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        rowId,
        courseId,
        r.data || '',
        r.horario || '',
        r.turma || '',
        r.sigla || '',
        r.disciplina || '',
        r.sala || '',
        idx + 1,
        r.aulaOriginalNum ?? null,
        r.aulaEfetivaNum ?? null,
        r.atividadeOriginal ? String(r.atividadeOriginal).slice(0, 255) : null,
        r.modalidadeOriginal || null,
        r.armamentoOriginal ? String(r.armamentoOriginal).slice(0, 255) : null,
        r.atividadeEfetiva ? String(r.atividadeEfetiva).slice(0, 255) : null,
        r.modalidadeEfetiva || null,
        r.armamentoEfetivo ? String(r.armamentoEfetivo).slice(0, 255) : null,
        r.statusAdequacao || 'MANTIDA',
        r.adequacaoManual ? 1 : 0,
        Number(r.aprovadoAdmin || 0),
        r.motivoAdequacao ? String(r.motivoAdequacao).slice(0, 500) : null,
        r.compensacaoRefData ? String(r.compensacaoRefData).slice(0, 32) : null,
        r.compensacaoRefHorario ? String(r.compensacaoRefHorario).slice(0, 100) : null,
        r.compensacaoRefAulaNum ?? null,
        r.aulaConjunta ? 1 : 0,
        r.aulaConjuntaGrupo ? String(r.aulaConjuntaGrupo).slice(0, 120) : null,
        r.aulaConjuntaMarcadoPorId ? String(r.aulaConjuntaMarcadoPorId).slice(0, 64) : null,
        r.aulaConjuntaMarcadoPorNome ? String(r.aulaConjuntaMarcadoPorNome).slice(0, 255) : null,
        r.adequacaoOrigemCursoId ? String(r.adequacaoOrigemCursoId).slice(0, 64) : null,
        r.moduloOrigemAula ? String(r.moduloOrigemAula).slice(0, 100) : null
      ]
    );
    savedRows.push({ ...r, id: rowId });
  }

  await conn.query(
    `UPDATE CURSOS_ACADEMIA SET HORARIO_MODULO_CURSOS_ACADEMIA = ? WHERE ID_CURSOS_ACADEMIA = ?`,
    [JSON.stringify(savedRows), courseId]
  );

  return savedRows;
}

async function upsertAdequacaoConfigTx(
  conn: any,
  courseId: string,
  priorityOrder: string[],
  summary: CftpAdequacaoResumo,
  actor?: { id?: string | null; name?: string | null }
): Promise<void> {
  await conn.query(
    `INSERT INTO CFTP_ADEQUACAO_CONFIG (
      CURSO_ID, PRIORIDADE_TURMAS_JSON, RESUMO_ULTIMA_EXECUCAO_JSON, ATUALIZADO_POR_ID, ATUALIZADO_POR_NOME, DATA_ATUALIZACAO
    ) VALUES (?, ?, ?, ?, ?, NOW())
    ON DUPLICATE KEY UPDATE
      PRIORIDADE_TURMAS_JSON = VALUES(PRIORIDADE_TURMAS_JSON),
      RESUMO_ULTIMA_EXECUCAO_JSON = VALUES(RESUMO_ULTIMA_EXECUCAO_JSON),
      ATUALIZADO_POR_ID = VALUES(ATUALIZADO_POR_ID),
      ATUALIZADO_POR_NOME = VALUES(ATUALIZADO_POR_NOME),
      DATA_ATUALIZACAO = NOW()`,
    [
      courseId,
      JSON.stringify(priorityOrder || []),
      JSON.stringify(summary),
      actor?.id || null,
      actor?.name || null
    ]
  );
}

async function loadCourseScheduleRows(conn: any, courseId: string): Promise<CftpModuleScheduleRow[]> {
  const [rows]: any = await conn.query(
    `SELECT
      ID_HORARIO_MODULO_CFTP as id,
      DATA_HORARIO_MODULO_CFTP as data,
      HORARIO_HORARIO_MODULO_CFTP as horario,
      TURMA_HORARIO_MODULO_CFTP as turma,
      SIGLA_HORARIO_MODULO_CFTP as sigla,
      DISCIPLINA_HORARIO_MODULO_CFTP as disciplina,
      SALA_HORARIO_MODULO_CFTP as sala,
      AULA_ORIGINAL_NUM as aulaOriginalNum,
      AULA_EFETIVA_NUM as aulaEfetivaNum,
      ATIVIDADE_ORIGINAL as atividadeOriginal,
      MODALIDADE_ORIGINAL as modalidadeOriginal,
      ARMAMENTO_ORIGINAL as armamentoOriginal,
      ATIVIDADE_EFETIVA as atividadeEfetiva,
      MODALIDADE_EFETIVA as modalidadeEfetiva,
      ARMAMENTO_EFETIVO as armamentoEfetivo,
      STATUS_ADEQUACAO as statusAdequacao,
      ADEQUACAO_MANUAL as adequacaoManual,
      APROVADO_ADMIN as aprovadoAdmin,
      MOTIVO_ADEQUACAO as motivoAdequacao,
      COMPENSACAO_REF_DATA as compensacaoRefData,
      COMPENSACAO_REF_HORARIO as compensacaoRefHorario,
      COMPENSACAO_REF_AULA_NUM as compensacaoRefAulaNum,
      AULA_CONJUNTA as aulaConjunta,
      AULA_CONJUNTA_GRUPO as aulaConjuntaGrupo,
      AULA_CONJUNTA_MARCADO_POR_ID as aulaConjuntaMarcadoPorId,
      AULA_CONJUNTA_MARCADO_POR_NOME as aulaConjuntaMarcadoPorNome,
      ADEQUACAO_ORIGEM_CURSO_ID as adequacaoOrigemCursoId,
      MODULO_ORIGEM_AULA as moduloOrigemAula
     FROM HORARIO_MODULO_CFTP
     WHERE CURSO_ID_HORARIO_MODULO_CFTP = ?
     ORDER BY ORDEM_LINHA_HORARIO_MODULO_CFTP ASC, DATA_CRIACAO_HORARIO_MODULO_CFTP ASC`,
    [courseId]
  );

  return (rows || []).map((r: any) => ({
    id: r.id,
    data: r.data || '',
    horario: r.horario || '',
    turma: r.turma || '',
    sigla: r.sigla || '',
    disciplina: r.disciplina || '',
    sala: r.sala || '',
    aulaOriginalNum: r.aulaOriginalNum !== null && r.aulaOriginalNum !== undefined ? Number(r.aulaOriginalNum) : null,
    aulaEfetivaNum: r.aulaEfetivaNum !== null && r.aulaEfetivaNum !== undefined ? Number(r.aulaEfetivaNum) : null,
    atividadeOriginal: r.atividadeOriginal || null,
    modalidadeOriginal: r.modalidadeOriginal || null,
    armamentoOriginal: r.armamentoOriginal || null,
    atividadeEfetiva: r.atividadeEfetiva || null,
    modalidadeEfetiva: r.modalidadeEfetiva || null,
    armamentoEfetivo: r.armamentoEfetivo || null,
    statusAdequacao: (r.statusAdequacao || 'MANTIDA') as CftpModuleScheduleRow['statusAdequacao'],
    adequacaoManual: Boolean(r.adequacaoManual),
    aprovadoAdmin: Number(r.aprovadoAdmin || 0),
    motivoAdequacao: r.motivoAdequacao || null,
    compensacaoRefData: r.compensacaoRefData || null,
    compensacaoRefHorario: r.compensacaoRefHorario || null,
    compensacaoRefAulaNum:
      r.compensacaoRefAulaNum !== null && r.compensacaoRefAulaNum !== undefined
        ? Number(r.compensacaoRefAulaNum)
        : null,
    aulaConjunta: Boolean(r.aulaConjunta),
    aulaConjuntaGrupo: r.aulaConjuntaGrupo || null,
    aulaConjuntaMarcadoPorId: r.aulaConjuntaMarcadoPorId || null,
    aulaConjuntaMarcadoPorNome: r.aulaConjuntaMarcadoPorNome || null,
    adequacaoOrigemCursoId: r.adequacaoOrigemCursoId || null,
    moduloOrigemAula: r.moduloOrigemAula || null
  }));
}

export async function runTransactionalCftpRangeAdaptation(
  pool: any,
  opts: {
    courseId: string;
    scheduleRows: CftpModuleScheduleRow[];
    lessonPlanId: string | null | undefined;
    lessonPlanIds?: string[];
    lessonPlansByCareer?: Record<string, string>;
    turmaPriorityOrder?: string[];
    preserveManualOverrides?: boolean;
    actor?: { id?: string | null; name?: string | null };
    extraHistoryLog?: GeneratedHistoryDraft | null;
  }
): Promise<{
  adaptedRows: CftpModuleScheduleRow[];
  summary: CftpAdequacaoResumo;
  resolvedPriorityOrder: string[];
}> {
  await ensureCftpAdequacaoSchema(pool);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const todayIso = new Date().toISOString().slice(0, 10);
    const courseMeta = await loadCoursePlanMeta(conn, opts.courseId);
    const planBundle = await loadCourseLessonPlansBundle(
      conn,
      {
        lessonPlanId: opts.lessonPlanId ?? courseMeta?.lessonPlanId,
        lessonPlanIds: opts.lessonPlanIds,
        lessonPlansByCareer: opts.lessonPlansByCareer,
        planosAulaJson: courseMeta?.planosAulaJson
      },
      opts.scheduleRows
    );
    const externalSlots = await loadExternalOccupiedRangeSlots(conn, opts.courseId);

    // Carregar configuração prévia de prioridades (se não informada explicitamente)
    let priorityOrder = opts.turmaPriorityOrder;
    if (!priorityOrder) {
      const [cfgRows]: any = await conn.query(
        `SELECT PRIORIDADE_TURMAS_JSON as prioJson FROM CFTP_ADEQUACAO_CONFIG WHERE CURSO_ID = ? LIMIT 1`,
        [opts.courseId]
      );
      if (cfgRows?.[0]?.prioJson) {
        try {
          const parsed =
            typeof cfgRows[0].prioJson === 'string' ? JSON.parse(cfgRows[0].prioJson) : cfgRows[0].prioJson;
          if (Array.isArray(parsed)) priorityOrder = parsed.map(String);
        } catch (_) {}
      }
    }

    // Preservar alterações administrativas previamente aprovadas durante reprocessamento
    const preservedManualOverrides = new Map<
      string,
      { aulaEfetivaNum: number; aprovadoAdmin: number; motivo?: string | null }
    >();
    if (opts.preserveManualOverrides) {
      const existingRows = await loadCourseScheduleRows(conn, opts.courseId);
      for (const ex of existingRows) {
        if (!isMeafScheduleRow(ex)) continue;
        if ((ex.adequacaoManual || Number(ex.aprovadoAdmin || 0) === 1) && ex.aulaEfetivaNum) {
          const key = buildSlotOverrideKey(ex.turma, ex.data, ex.horario);
          preservedManualOverrides.set(key, {
            aulaEfetivaNum: Number(ex.aulaEfetivaNum),
            aprovadoAdmin: Number(ex.aprovadoAdmin || 1),
            motivo: ex.motivoAdequacao || null
          });
        }
      }
    }

    const engineResult = runCftpRangeAdaptationEngine({
      courseId: opts.courseId,
      scheduleRows: opts.scheduleRows,
      lessonsData: planBundle.primaryItems,
      lessonsDataByTurmaKey: planBundle.lessonsDataByTurmaKey,
      turmaPriorityOrder: priorityOrder,
      preservedManualOverrides,
      externalOccupiedSlots: externalSlots,
      todayIso,
      protectPastLessons: true,
      escopoAdequacao: 'CURSO_ATUAL'
    });

    let finalAdaptedRows = engineResult.adaptedRows;
    let finalSummary: CftpAdequacaoResumo = engineResult.summary;
    const cursosRelacionadosAjustados: NonNullable<CftpAdequacaoResumo['cursosRelacionadosAjustados']> = [];

    // ETAPA MULTI-CFTP: Se ainda houver conflitos residuais com outros cursos CFTP (em andamento com aulas futuras
    // ainda não ocorridas OU cursos ainda não iniciados), tenta adequar as aulas FUTURAS desses outros cursos
    // mantendo suas datas/horários fixos, preservando 1ª aula, aulas passadas e tiros consecutivos!
    if (finalSummary.conflitosNaoResolvidos.length > 0 && externalSlots.length > 0) {
      const currentTiroSlots: ExternalRangeSlot[] = [];
      for (const r of finalAdaptedRows) {
        if (!isMeafScheduleRow(r) || r.modalidadeEfetiva !== 'TIRO') continue;
        const isoDate = normalizeDateToIsoServer(r.data);
        if (!isoDate) continue;
        const win = parseHorarioWindowServer(r.horario);
        currentTiroSlots.push({
          courseId: opts.courseId,
          courseName: courseMeta?.name || opts.courseId,
          turma: r.turma,
          isoDate,
          startMin: win.startMin,
          endMin: win.endMin,
          horario: r.horario
        });
      }

      // Identifica cursos externos que colidem com o curso atual em datas FUTURAS (isoDate >= todayIso)
      const collidingOtherCourseIds = new Set<string>();
      for (const curSlot of currentTiroSlots) {
        if (curSlot.isoDate < todayIso) continue;
        for (const ext of externalSlots) {
          if (ext.isoDate !== curSlot.isoDate) continue;
          if (ext.startMin < curSlot.endMin && curSlot.startMin < ext.endMin) {
            collidingOtherCourseIds.add(ext.courseId);
          }
        }
      }

      for (const otherCourseId of collidingOtherCourseIds) {
        const otherMeta = await loadCoursePlanMeta(conn, otherCourseId);
        if (!otherMeta) continue;
        const otherRows = await loadCourseScheduleRows(conn, otherCourseId);
        if (otherRows.length === 0) continue;

        const hasFutureMeaf = otherRows.some(
          r => isMeafScheduleRow(r) && normalizeDateToIsoServer(r.data) >= todayIso
        );
        if (!hasFutureMeaf) continue;

        const otherPlanBundle = await loadCourseLessonPlansBundle(conn, otherMeta, otherRows);
        if (otherPlanBundle.primaryItems.length === 0 && otherPlanBundle.lessonsDataByTurmaKey.size === 0) {
          continue;
        }

        // Prioridades e overrides manuais do outro curso
        let otherPriorityOrder: string[] | undefined;
        const [otherCfg]: any = await conn.query(
          `SELECT PRIORIDADE_TURMAS_JSON as prioJson FROM CFTP_ADEQUACAO_CONFIG WHERE CURSO_ID = ? LIMIT 1`,
          [otherCourseId]
        );
        if (otherCfg?.[0]?.prioJson) {
          try {
            const parsed =
              typeof otherCfg[0].prioJson === 'string' ? JSON.parse(otherCfg[0].prioJson) : otherCfg[0].prioJson;
            if (Array.isArray(parsed)) otherPriorityOrder = parsed.map(String);
          } catch (_) {}
        }

        const otherManualOverrides = new Map<
          string,
          { aulaEfetivaNum: number; aprovadoAdmin: number; motivo?: string | null }
        >();
        for (const ex of otherRows) {
          if (!isMeafScheduleRow(ex)) continue;
          if ((ex.adequacaoManual || Number(ex.aprovadoAdmin || 0) === 1) && ex.aulaEfetivaNum) {
            const key = buildSlotOverrideKey(ex.turma, ex.data, ex.horario);
            otherManualOverrides.set(key, {
              aulaEfetivaNum: Number(ex.aulaEfetivaNum),
              aprovadoAdmin: Number(ex.aprovadoAdmin || 1),
              motivo: ex.motivoAdequacao || null
            });
          }
        }

        // Slots externos vistos pelo `otherCourseId`: todos os demais cursos (exceto ele e o curso atual) + os tiros do curso atual
        const thirdPartySlots = (await loadExternalOccupiedRangeSlots(conn, otherCourseId)).filter(
          s => s.courseId !== opts.courseId
        );
        const otherExternalSlots: ExternalRangeSlot[] = [...thirdPartySlots, ...currentTiroSlots];

        const otherStartIso = normalizeDateToIsoServer(otherMeta.startDate);
        const situacaoCurso: 'EM_ANDAMENTO' | 'NAO_INICIADO' =
          otherStartIso && otherStartIso <= todayIso ? 'EM_ANDAMENTO' : 'NAO_INICIADO';
        const escopoOther =
          situacaoCurso === 'EM_ANDAMENTO' ? 'OUTRO_CURSO_ANDAMENTO' : 'OUTRO_CURSO_NAO_INICIADO';

        // Contagem de colisões atuais entre otherCourseId e currentTiroSlots antes do ajuste
        const countCollisionsWithCurrent = (rowsToCheck: CftpModuleScheduleRow[]): number => {
          let hits = 0;
          for (const r of rowsToCheck) {
            if (!isMeafScheduleRow(r) || r.modalidadeEfetiva !== 'TIRO') continue;
            const iso = normalizeDateToIsoServer(r.data);
            if (!iso) continue;
            const w = parseHorarioWindowServer(r.horario);
            for (const c of currentTiroSlots) {
              if (c.isoDate === iso && w.startMin < c.endMin && c.startMin < w.endMin) {
                hits++;
              }
            }
          }
          return hits;
        };

        const collisionsBefore = countCollisionsWithCurrent(otherRows);
        if (collisionsBefore === 0) continue;

        const otherRes = runCftpRangeAdaptationEngine({
          courseId: otherCourseId,
          scheduleRows: otherRows,
          lessonsData: otherPlanBundle.primaryItems,
          lessonsDataByTurmaKey: otherPlanBundle.lessonsDataByTurmaKey,
          turmaPriorityOrder: otherPriorityOrder,
          preservedManualOverrides: otherManualOverrides,
          externalOccupiedSlots: otherExternalSlots,
          todayIso,
          protectPastLessons: true,
          escopoAdequacao: escopoOther,
          cursoOrigemGatilhoId: opts.courseId,
          cursoOrigemGatilhoNome: courseMeta?.name || opts.courseId
        });

        const collisionsAfter = countCollisionsWithCurrent(otherRes.adaptedRows);
        // Só aplica no outro curso se reduziu efetivamente os conflitos com o curso atual e não gerou novos conflitos
        if (collisionsAfter < collisionsBefore && otherRes.summary.conflitosNaoResolvidos.length <= collisionsAfter) {
          const taggedOtherRows = otherRes.adaptedRows.map(r =>
            r.statusAdequacao && r.statusAdequacao !== 'MANTIDA'
              ? { ...r, adequacaoOrigemCursoId: opts.courseId }
              : r
          );
          await persistAdaptedScheduleRowsTx(conn, otherCourseId, taggedOtherRows);
          await appendHistoryRecordsTx(conn, otherCourseId, otherRes.historyEntries);
          await upsertAdequacaoConfigTx(conn, otherCourseId, otherRes.resolvedPriorityOrder, otherRes.summary, opts.actor);

          cursosRelacionadosAjustados.push({
            cursoId: otherCourseId,
            cursoNome: otherMeta.name || otherCourseId,
            situacaoCurso,
            qtdAdequacoes: otherRes.summary.qtdAdequacoesRealizadas,
            turmasModificadas: otherRes.summary.turmasModificadas
          });
        }
      }

      if (cursosRelacionadosAjustados.length > 0) {
        const refreshedExternal = await loadExternalOccupiedRangeSlots(conn, opts.courseId);
        const reeval = evaluateExistingScheduleIntegrity(
          opts.courseId,
          finalAdaptedRows,
          planBundle.primaryItems,
          refreshedExternal,
          planBundle.lessonsDataByTurmaKey
        );
        finalAdaptedRows = reeval.updatedRows;
        finalSummary = {
          ...reeval.summary,
          cursosRelacionadosAjustados
        };
      }
    }

    const savedRows = await persistAdaptedScheduleRowsTx(conn, opts.courseId, finalAdaptedRows);

    const historyToAppend: GeneratedHistoryDraft[] = [...engineResult.historyEntries];
    if (cursosRelacionadosAjustados.length > 0) {
      historyToAppend.push({
        turma: 'MULTI-CFTP',
        tipoOperacao: 'AUTOMATICA',
        statusRegistro: 'APLICADA',
        aulaOriginalNum: null,
        atividadeOriginal: null,
        modalidadeOriginal: null,
        armamentoOriginal: null,
        dataOriginal: null,
        horarioOriginal: null,
        novaAulaNum: null,
        novaAtividade: null,
        novaModalidade: null,
        novoArmamento: null,
        dataAjustada: null,
        horarioAjustado: null,
        motivo: `Adequação coordenada entre cursos CFTP: aulas futuras ajustadas em ${cursosRelacionadosAjustados
          .map(c => `${c.cursoNome} (${c.situacaoCurso === 'EM_ANDAMENTO' ? 'em andamento' : 'não iniciado'})`)
          .join(', ')} para eliminar conflitos no estande de tiro.`,
        aulaCompensadaInfo: cursosRelacionadosAjustados
          .map(c => `${c.cursoNome}: ${c.qtdAdequacoes} adequação(ões) nas turmas ${c.turmasModificadas.join(', ') || '—'}`)
          .join(' | '),
        dataCompensacao: null,
        horarioCompensacao: null,
        situacaoTexto: 'Conflito resolvido com adequação de aulas futuras de outro(s) CFTP(s).',
        escopoAdequacao: 'MULTI_CURSO',
        cursoOrigemGatilhoId: opts.courseId,
        cursoOrigemGatilhoNome: courseMeta?.name || opts.courseId,
        responsavelId: opts.actor?.id || null,
        responsavelNome: opts.actor?.name || null
      });
    }
    if (opts.extraHistoryLog) {
      historyToAppend.push(opts.extraHistoryLog);
    }
    await appendHistoryRecordsTx(conn, opts.courseId, historyToAppend);
    await upsertAdequacaoConfigTx(conn, opts.courseId, engineResult.resolvedPriorityOrder, finalSummary, opts.actor);

    await conn.commit();
    return {
      adaptedRows: savedRows,
      summary: finalSummary,
      resolvedPriorityOrder: engineResult.resolvedPriorityOrder
    };
  } catch (err) {
    try {
      await conn.rollback();
    } catch (_) {}
    throw err;
  } finally {
    conn.release();
  }
}

function mapHistoryRow(r: any): CftpAdequacaoHistoricoItem {
  return {
    id: String(r.id),
    numeroRegistro: Number(r.numeroRegistro || 0),
    cursoId: String(r.cursoId),
    turma: String(r.turma || ''),
    tipoOperacao: r.tipoOperacao,
    statusRegistro: r.statusRegistro,
    aulaOriginalNum: r.aulaOriginalNum !== null && r.aulaOriginalNum !== undefined ? Number(r.aulaOriginalNum) : null,
    atividadeOriginal: r.atividadeOriginal || null,
    modalidadeOriginal: r.modalidadeOriginal || null,
    armamentoOriginal: r.armamentoOriginal || null,
    dataOriginal: r.dataOriginal || null,
    horarioOriginal: r.horarioOriginal || null,
    novaAulaNum: r.novaAulaNum !== null && r.novaAulaNum !== undefined ? Number(r.novaAulaNum) : null,
    novaAtividade: r.novaAtividade || null,
    novaModalidade: r.novaModalidade || null,
    novoArmamento: r.novoArmamento || null,
    dataAjustada: r.dataAjustada || null,
    horarioAjustado: r.horarioAjustado || null,
    motivo: String(r.motivo || ''),
    aulaCompensadaInfo: r.aulaCompensadaInfo || null,
    dataCompensacao: r.dataCompensacao || null,
    horarioCompensacao: r.horarioCompensacao || null,
    situacaoTexto: r.situacaoTexto || null,
    escopoAdequacao: r.escopoAdequacao || null,
    cursoOrigemGatilhoId: r.cursoOrigemGatilhoId || null,
    cursoOrigemGatilhoNome: r.cursoOrigemGatilhoNome || null,
    responsavelId: r.responsavelId || null,
    responsavelNome: r.responsavelNome || null,
    justificativaManual: r.justificativaManual || null,
    dataHoraAdequacao: r.dataHoraAdequacao ? new Date(r.dataHoraAdequacao).toISOString() : new Date().toISOString()
  };
}

export function registerCftpAdequacaoRoutes(
  apiRouter: Router,
  deps: {
    getPool: () => any;
    insertAuditLog: (
      moduleName: string,
      action: string,
      details: string,
      user?: { id?: string; name?: string; masp?: string; role?: string },
      ip?: string
    ) => Promise<void>;
  }
) {
  const { getPool, insertAuditLog } = deps;

  // 1. GET /api/cftp-adequacao/:courseId — Consulta completa de programação ajustada, original, resumo e histórico
  apiRouter.get('/cftp-adequacao/:courseId', async (req: Request, res: Response) => {
    try {
      const courseId = String(req.params.courseId || '').trim();
      const actorId = String(req.query.actorId || req.headers['x-actor-id'] || '').trim();
      if (!courseId) return res.status(400).json({ error: 'Curso inválido.' });

      const pool = getPool();
      await ensureCftpAdequacaoSchema(pool);

      const course = await loadCoursePlanMeta(pool, courseId);
      if (!course) return res.status(404).json({ error: 'Curso CFTP não encontrado.' });

      const adminCheck = actorId ? await resolveMeafAdminActor(pool, actorId) : { allowed: false, statusCode: 403 };
      const rows = await loadCourseScheduleRows(pool, courseId);
      const meafRows = rows.filter(isMeafScheduleRow);
      const planBundle = await loadCourseLessonPlansBundle(pool, course, rows);

      // Reconstruir programação original para auditoria
      const programacaoOriginal: CftpModuleScheduleRow[] = meafRows.map(r => ({
        ...r,
        aulaEfetivaNum: r.aulaOriginalNum ?? r.aulaEfetivaNum,
        atividadeEfetiva: r.atividadeOriginal ?? r.atividadeEfetiva,
        modalidadeEfetiva: r.modalidadeOriginal ?? r.modalidadeEfetiva,
        armamentoEfetivo: r.armamentoOriginal ?? r.armamentoEfetivo,
        statusAdequacao: 'MANTIDA'
      }));

      // Turmas disponíveis (ordenadas naturalmente)
      const turmasMap = new Map<string, string>();
      for (const r of meafRows) {
        const k = normalizeTurmaKey(r.turma);
        if (k && !turmasMap.has(k)) turmasMap.set(k, r.turma);
      }
      const turmasDisponiveis = Array.from(turmasMap.values()).sort((a, b) =>
        a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' })
      );

      // Config + Resumo
      const [cfgRows]: any = await pool.query(
        `SELECT PRIORIDADE_TURMAS_JSON as prioJson, RESUMO_ULTIMA_EXECUCAO_JSON as resumoJson
         FROM CFTP_ADEQUACAO_CONFIG WHERE CURSO_ID = ? LIMIT 1`,
        [courseId]
      );
      let prioridadeTurmas: string[] = [];
      let resumo: CftpAdequacaoResumo | null = null;
      if (cfgRows?.[0]?.prioJson) {
        try {
          const parsed = typeof cfgRows[0].prioJson === 'string' ? JSON.parse(cfgRows[0].prioJson) : cfgRows[0].prioJson;
          if (Array.isArray(parsed)) prioridadeTurmas = parsed.map(String);
        } catch (_) {}
      }
      if (prioridadeTurmas.length === 0) {
        prioridadeTurmas = turmasDisponiveis.map(t => normalizeTurmaKey(t));
      }
      if (cfgRows?.[0]?.resumoJson) {
        try {
          resumo = typeof cfgRows[0].resumoJson === 'string' ? JSON.parse(cfgRows[0].resumoJson) : cfgRows[0].resumoJson;
        } catch (_) {}
      }

      // Caso o CFTP seja legado (criado antes desta funcionalidade) e ainda sem resumo, computa resumo em leitura
      if (!resumo && meafRows.length > 0) {
        const externalSlots = await loadExternalOccupiedRangeSlots(pool, courseId);
        const evalRes = evaluateExistingScheduleIntegrity(
          courseId,
          rows,
          planBundle.primaryItems,
          externalSlots,
          planBundle.lessonsDataByTurmaKey
        );
        resumo = evalRes.summary;
      }

      const [histRows]: any = await pool.query(
        `SELECT
          ID_ADEQUACAO as id, NUMERO_REGISTRO as numeroRegistro, CURSO_ID as cursoId, TURMA as turma,
          TIPO_OPERACAO as tipoOperacao, STATUS_REGISTRO as statusRegistro,
          AULA_ORIGINAL_NUM as aulaOriginalNum, ATIVIDADE_ORIGINAL as atividadeOriginal,
          MODALIDADE_ORIGINAL as modalidadeOriginal, ARMAMENTO_ORIGINAL as armamentoOriginal,
          DATA_ORIGINAL as dataOriginal, HORARIO_ORIGINAL as horarioOriginal,
          NOVA_AULA_NUM as novaAulaNum, NOVA_ATIVIDADE as novaAtividade,
          NOVA_MODALIDADE as novaModalidade, NOVO_ARMAMENTO as novoArmamento,
          DATA_AJUSTADA as dataAjustada, HORARIO_AJUSTADO as horarioAjustado,
          MOTIVO as motivo, AULA_COMPENSADA_INFO as aulaCompensadaInfo,
          DATA_COMPENSACAO as dataCompensacao, HORARIO_COMPENSACAO as horarioCompensacao,
          SITUACAO_TEXTO as situacaoTexto, ESCOPO_ADEQUACAO as escopoAdequacao,
          CURSO_ORIGEM_GATILHO_ID as cursoOrigemGatilhoId, CURSO_ORIGEM_GATILHO_NOME as cursoOrigemGatilhoNome,
          RESPONSAVEL_ID as responsavelId,
          RESPONSAVEL_NOME as responsavelNome, JUSTIFICATIVA_MANUAL as justificativaManual,
          DATA_HORA_ADEQUACAO as dataHoraAdequacao
         FROM CFTP_ADEQUACAO_HISTORICO
         WHERE CURSO_ID = ?
         ORDER BY NUMERO_REGISTRO DESC, DATA_HORA_ADEQUACAO DESC`,
        [courseId]
      );

      const payload: CftpAdequacaoDetalhesResponse = {
        cursoId: String(course.id),
        cursoNome: String(course.name || ''),
        cursoModulo: course.module || undefined,
        cursoCodigo: course.code || undefined,
        lessonPlanId: course.lessonPlanId || undefined,
        lessonPlanName: planBundle.combinedPlanName || course.lessonPlanName || undefined,
        lessonPlanIds: planBundle.lessonPlanIds,
        lessonPlansByCareer: planBundle.lessonPlansByCareer,
        canManageMeafAdmin: adminCheck.allowed,
        prioridadeTurmas,
        turmasDisponiveis,
        resumo,
        programacaoAjustada: meafRows,
        programacaoOriginal,
        historico: (histRows || []).map(mapHistoryRow)
      };

      return res.json(payload);
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'Erro ao carregar histórico de adequação.' });
    }
  });

  // 2. POST /api/cftp-adequacao/:courseId/reprocessar — Reprocessa adequação automática do CFTP
  apiRouter.post('/cftp-adequacao/:courseId/reprocessar', async (req: Request, res: Response) => {
    try {
      const courseId = String(req.params.courseId || '').trim();
      const {
        actor,
        actorId,
        turmaPriorityOrder,
        preserveManualOverrides = true,
        justificativa,
        usarIA = false,
        instrucoesIA
      } = req.body || {};
      const pool = getPool();
      await ensureCftpAdequacaoSchema(pool);

      const auth = await resolveMeafAdminActor(pool, actor?.id || actorId);
      if (!auth.allowed) {
        return res.status(auth.statusCode).json({ error: auth.error });
      }

      const [courseRows]: any = await pool.query(
        `SELECT ID_CURSOS_ACADEMIA as id, NOME_CURSOS_ACADEMIA as name, PLANO_AULA_ID_CURSOS_ACADEMIA as lessonPlanId
         FROM CURSOS_ACADEMIA WHERE ID_CURSOS_ACADEMIA = ? LIMIT 1`,
        [courseId]
      );
      const course = courseRows?.[0];
      if (!course) return res.status(404).json({ error: 'Curso CFTP não encontrado.' });

      const currentRows = await loadCourseScheduleRows(pool, courseId);
      if (currentRows.length === 0) {
        return res.status(400).json({ error: 'Este CFTP não possui grade horária importada para reprocessamento.' });
      }

      const result = await runTransactionalCftpRangeAdaptation(pool, {
        courseId,
        scheduleRows: currentRows,
        lessonPlanId: course.lessonPlanId,
        turmaPriorityOrder: Array.isArray(turmaPriorityOrder) ? turmaPriorityOrder.map(String) : undefined,
        preserveManualOverrides: Boolean(preserveManualOverrides),
        actor: auth.user,
        extraHistoryLog: {
          turma: 'TODAS',
          tipoOperacao: 'REPROCESSAMENTO',
          statusRegistro: 'APLICADA',
          aulaOriginalNum: null,
          atividadeOriginal: null,
          modalidadeOriginal: null,
          armamentoOriginal: null,
          dataOriginal: null,
          horarioOriginal: null,
          novaAulaNum: null,
          novaAtividade: null,
          novaModalidade: null,
          novoArmamento: null,
          dataAjustada: null,
          horarioAjustado: null,
          motivo: preserveManualOverrides
            ? 'Reprocessamento administrativo da adequação do estande (preservando alterações manuais aprovadas).'
            : 'Reprocessamento completo da adequação do estande de tiro a partir da grade original.',
          aulaCompensadaInfo: `${resultSummaryHint(preserveManualOverrides)}`,
          dataCompensacao: null,
          horarioCompensacao: null,
          situacaoTexto: 'Reprocessamento executado pelo administrador MEAF.',
          responsavelId: auth.user!.id,
          responsavelNome: auth.user!.name,
          justificativaManual: String(justificativa || '').trim() || null
        }
      });

      let finalSummary = result.summary;
      if (usarIA && finalSummary.conflitosNaoResolvidos.length > 0) {
        const aiRun = await executeAiRangeOptimizationForCourse(pool, {
          courseId,
          preserveManualOverrides: Boolean(preserveManualOverrides),
          turmaPriorityOrder: result.resolvedPriorityOrder,
          adminInstructions: String(instrucoesIA || justificativa || '').trim() || undefined,
          actor: auth.user
        });
        finalSummary = aiRun.summary;
      }

      await insertAuditLog(
        'Adequação Estande CFTP',
        usarIA ? 'Reprocessar com IA' : 'Reprocessar',
        `Reprocessada adequação do estande do curso ${course.name}: ${finalSummary.qtdAdequacoesRealizadas} adequação(ões), conflitos pendentes: ${finalSummary.conflitosNaoResolvidos.length}.`,
        auth.user,
        req.ip
      );

      return res.json({ success: true, summary: finalSummary, prioridadeTurmas: result.resolvedPriorityOrder });
    } catch (err: any) {
      const status = Number(err?.statusCode || 500);
      return res.status(status >= 400 && status < 600 ? status : 500).json({
        error: err.message || 'Erro ao reprocessar adequação do estande.'
      });
    }
  });

  // 3. PUT /api/cftp-adequacao/:courseId/prioridades — Define ordem de prioridade entre turmas e reprocessa
  apiRouter.put('/cftp-adequacao/:courseId/prioridades', async (req: Request, res: Response) => {
    try {
      const courseId = String(req.params.courseId || '').trim();
      const { actor, actorId, prioridadeTurmas, reprocessar = true, preserveManualOverrides = true, justificativa } = req.body || {};
      const pool = getPool();
      await ensureCftpAdequacaoSchema(pool);

      const auth = await resolveMeafAdminActor(pool, actor?.id || actorId);
      if (!auth.allowed) {
        return res.status(auth.statusCode).json({ error: auth.error });
      }
      if (!Array.isArray(prioridadeTurmas) || prioridadeTurmas.length === 0) {
        return res.status(400).json({ error: 'Informe a ordem de prioridade das turmas.' });
      }

      const cleanPriorities = Array.from(new Set(prioridadeTurmas.map((t: any) => normalizeTurmaKey(String(t))).filter(Boolean)));
      const [courseRows]: any = await pool.query(
        `SELECT ID_CURSOS_ACADEMIA as id, NOME_CURSOS_ACADEMIA as name, PLANO_AULA_ID_CURSOS_ACADEMIA as lessonPlanId
         FROM CURSOS_ACADEMIA WHERE ID_CURSOS_ACADEMIA = ? LIMIT 1`,
        [courseId]
      );
      const course = courseRows?.[0];
      if (!course) return res.status(404).json({ error: 'Curso CFTP não encontrado.' });

      if (reprocessar) {
        const currentRows = await loadCourseScheduleRows(pool, courseId);
        const result = await runTransactionalCftpRangeAdaptation(pool, {
          courseId,
          scheduleRows: currentRows,
          lessonPlanId: course.lessonPlanId,
          turmaPriorityOrder: cleanPriorities,
          preserveManualOverrides: Boolean(preserveManualOverrides),
          actor: auth.user,
          extraHistoryLog: {
            turma: 'TODAS',
            tipoOperacao: 'PRIORIDADE',
            statusRegistro: 'APLICADA',
            aulaOriginalNum: null,
            atividadeOriginal: null,
            modalidadeOriginal: null,
            armamentoOriginal: null,
            dataOriginal: null,
            horarioOriginal: null,
            novaAulaNum: null,
            novaAtividade: null,
            novaModalidade: null,
            novoArmamento: null,
            dataAjustada: null,
            horarioAjustado: null,
            motivo: `Ordem de prioridade das turmas atualizada para: ${cleanPriorities.join(' > ')}.`,
            aulaCompensadaInfo: 'Grade reprocessada automaticamente conforme nova prioridade de turmas.',
            dataCompensacao: null,
            horarioCompensacao: null,
            situacaoTexto: 'Prioridades redefinidas pelo administrador MEAF.',
            responsavelId: auth.user!.id,
            responsavelNome: auth.user!.name,
            justificativaManual: String(justificativa || '').trim() || null
          }
        });

        await insertAuditLog(
          'Adequação Estande CFTP',
          'Prioridades',
          `Atualizada prioridade das turmas do curso ${course.name}: ${cleanPriorities.join(' > ')}`,
          auth.user,
          req.ip
        );
        return res.json({ success: true, summary: result.summary, prioridadeTurmas: result.resolvedPriorityOrder });
      } else {
        const conn = await pool.getConnection();
        try {
          await conn.beginTransaction();
          await conn.query(
            `INSERT INTO CFTP_ADEQUACAO_CONFIG (CURSO_ID, PRIORIDADE_TURMAS_JSON, ATUALIZADO_POR_ID, ATUALIZADO_POR_NOME, DATA_ATUALIZACAO)
             VALUES (?, ?, ?, ?, NOW())
             ON DUPLICATE KEY UPDATE
               PRIORIDADE_TURMAS_JSON = VALUES(PRIORIDADE_TURMAS_JSON),
               ATUALIZADO_POR_ID = VALUES(ATUALIZADO_POR_ID),
               ATUALIZADO_POR_NOME = VALUES(ATUALIZADO_POR_NOME),
               DATA_ATUALIZACAO = NOW()`,
            [courseId, JSON.stringify(cleanPriorities), auth.user!.id, auth.user!.name]
          );
          await appendHistoryRecordsTx(conn, courseId, [
            {
              turma: 'TODAS',
              tipoOperacao: 'PRIORIDADE',
              statusRegistro: 'APLICADA',
              aulaOriginalNum: null,
              atividadeOriginal: null,
              modalidadeOriginal: null,
              armamentoOriginal: null,
              dataOriginal: null,
              horarioOriginal: null,
              novaAulaNum: null,
              novaAtividade: null,
              novaModalidade: null,
              novoArmamento: null,
              dataAjustada: null,
              horarioAjustado: null,
              motivo: `Ordem de prioridade das turmas salva: ${cleanPriorities.join(' > ')}.`,
              aulaCompensadaInfo: null,
              dataCompensacao: null,
              horarioCompensacao: null,
              situacaoTexto: 'Prioridades atualizadas pelo administrador MEAF.',
              responsavelId: auth.user!.id,
              responsavelNome: auth.user!.name,
              justificativaManual: String(justificativa || '').trim() || null
            }
          ]);
          await conn.commit();
        } catch (err) {
          try {
            await conn.rollback();
          } catch (_) {}
          throw err;
        } finally {
          conn.release();
        }
        return res.json({ success: true, prioridadeTurmas: cleanPriorities });
      }
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'Erro ao salvar prioridades das turmas.' });
    }
  });

  // 4. POST /api/cftp-adequacao/:courseId/alteracao-manual — Alteração manual / reprogramação de aula dentro da mesma turma
  apiRouter.post('/cftp-adequacao/:courseId/alteracao-manual', async (req: Request, res: Response) => {
    try {
      const courseId = String(req.params.courseId || '').trim();
      const { actor, actorId, slotRowId, novaAulaNum, justificativa, forceConflict = false } = req.body || {};
      const pool = getPool();
      await ensureCftpAdequacaoSchema(pool);

      const auth = await resolveMeafAdminActor(pool, actor?.id || actorId);
      if (!auth.allowed) {
        return res.status(auth.statusCode).json({ error: auth.error });
      }

      const cleanJust = String(justificativa || '').trim();
      if (!cleanJust || cleanJust.length < 5) {
        return res.status(400).json({ error: 'Informe uma justificativa (mínimo 5 caracteres) para a alteração manual.' });
      }
      const targetAulaNum = Number(novaAulaNum);
      if (!slotRowId || !Number.isInteger(targetAulaNum) || targetAulaNum < 1) {
        return res.status(400).json({ error: 'Selecione o horário e o número da aula do plano de ensino desejado.' });
      }

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();

        const course = await loadCoursePlanMeta(conn, courseId);
        if (!course) {
          await conn.rollback();
          return res.status(404).json({ error: 'Curso CFTP não encontrado.' });
        }

        const allRows = await loadCourseScheduleRows(conn, courseId);
        const idxA = allRows.findIndex(r => r.id === String(slotRowId));
        if (idxA === -1 || !isMeafScheduleRow(allRows[idxA])) {
          await conn.rollback();
          return res.status(404).json({ error: 'Aula MEAF não encontrada na programação deste curso.' });
        }

        const rowA = allRows[idxA];
        const turmaKeyA = normalizeTurmaKey(rowA.turma);
        const prevAulaA = Number(rowA.aulaEfetivaNum || rowA.aulaOriginalNum || 0);
        if (prevAulaA === targetAulaNum) {
          await conn.rollback();
          return res.status(400).json({ error: 'Esta aula já está programada neste horário.' });
        }

        // Localizar o slot na MESMA turma que atualmente contém targetAulaNum (mantendo bijeção: sem perder nem duplicar aulas!)
        const idxB = allRows.findIndex(
          (r, i) =>
            i !== idxA &&
            isMeafScheduleRow(r) &&
            normalizeTurmaKey(r.turma) === turmaKeyA &&
            Number(r.aulaEfetivaNum || r.aulaOriginalNum || 0) === targetAulaNum
        );
        if (idxB === -1) {
          await conn.rollback();
          return res.status(400).json({
            error: `A Aula ${targetAulaNum} não pertence à grade curricular MEAF da turma ${rowA.turma}. Não é permitido transferir aulas entre turmas ou duplicar aulas.`
          });
        }

        const rowB = allRows[idxB];
        // Troca bijetora entre idxA e idxB na mesma turma
        allRows[idxA] = {
          ...rowA,
          aulaEfetivaNum: targetAulaNum,
          adequacaoManual: true,
          aprovadoAdmin: 1,
          motivoAdequacao: `Alteração manual por ${auth.user!.name}: ${cleanJust}`
        };
        allRows[idxB] = {
          ...rowB,
          aulaEfetivaNum: prevAulaA,
          adequacaoManual: true,
          aprovadoAdmin: 1,
          motivoAdequacao: `Reposicionamento por alteração manual (${auth.user!.name}): ${cleanJust}`
        };

        const planBundle = await loadCourseLessonPlansBundle(conn, course, allRows);
        const externalSlots = await loadExternalOccupiedRangeSlots(conn, courseId);
        const evaluated = evaluateExistingScheduleIntegrity(
          courseId,
          allRows,
          planBundle.primaryItems,
          externalSlots,
          planBundle.lessonsDataByTurmaKey
        );

        if (!evaluated.summary.integridadeValidada) {
          await conn.rollback();
          return res.status(400).json({ error: 'Alteração bloqueada: comprometeria a integridade da carga horária da turma.' });
        }

        // Verifica se a alteração manual gera conflito no estande de tiro
        const newConflictOnSwapped =
          evaluated.updatedRows[idxA].statusAdequacao === 'CONFLITO_PENDENTE' ||
          evaluated.updatedRows[idxB].statusAdequacao === 'CONFLITO_PENDENTE';

        if (newConflictOnSwapped && !forceConflict) {
          await conn.rollback();
          return res.status(409).json({
            error: 'Esta alteração manual gera conflito simultâneo no estande de tiro com outra turma no mesmo horário.',
            code: 'CONFLITO_ESTANDE_MANUAL',
            conflitos: evaluated.summary.conflitosNaoResolvidos
          });
        }

        const savedRows = await persistAdaptedScheduleRowsTx(conn, courseId, evaluated.updatedRows);
        const savedA = savedRows[idxA];
        const savedB = savedRows[idxB];

        await appendHistoryRecordsTx(conn, courseId, [
          {
            turma: savedA.turma,
            tipoOperacao: 'MANUAL',
            statusRegistro: 'APROVADA',
            aulaOriginalNum: prevAulaA,
            atividadeOriginal: rowA.atividadeEfetiva || rowA.atividadeOriginal || `Aula ${prevAulaA}`,
            modalidadeOriginal: rowA.modalidadeEfetiva || rowA.modalidadeOriginal || null,
            armamentoOriginal: rowA.armamentoEfetivo || rowA.armamentoOriginal || null,
            dataOriginal: formatIsoToBrDateServer(savedA.data),
            horarioOriginal: savedA.horario,
            novaAulaNum: targetAulaNum,
            novaAtividade: savedA.atividadeEfetiva || `Aula ${targetAulaNum}`,
            novaModalidade: savedA.modalidadeEfetiva || null,
            novoArmamento: savedA.armamentoEfetivo || null,
            dataAjustada: formatIsoToBrDateServer(savedA.data),
            horarioAjustado: savedA.horario,
            motivo: 'Alteração manual / reprogramação administrativa na grade MEAF.',
            aulaCompensadaInfo: `Aula ${String(prevAulaA).padStart(2, '0')} (${savedB.atividadeEfetiva || ''}) reposicionada em ${formatIsoToBrDateServer(savedB.data)} (${savedB.horario}).`,
            dataCompensacao: formatIsoToBrDateServer(savedB.data),
            horarioCompensacao: savedB.horario,
            situacaoTexto: newConflictOnSwapped
              ? 'Alteração manual aplicada com alerta de conflito no estande.'
              : 'Alteração manual aplicada e aprovada pelo administrador MEAF.',
            responsavelId: auth.user!.id,
            responsavelNome: auth.user!.name,
            justificativaManual: cleanJust
          }
        ]);

        // Preserva prioridades existentes ao atualizar o resumo
        const [cfgRows]: any = await conn.query(
          `SELECT PRIORIDADE_TURMAS_JSON as prioJson FROM CFTP_ADEQUACAO_CONFIG WHERE CURSO_ID = ? LIMIT 1`,
          [courseId]
        );
        let prio: string[] = [];
        try {
          const parsed = typeof cfgRows?.[0]?.prioJson === 'string' ? JSON.parse(cfgRows[0].prioJson) : cfgRows?.[0]?.prioJson;
          if (Array.isArray(parsed)) prio = parsed.map(String);
        } catch (_) {}
        await upsertAdequacaoConfigTx(conn, courseId, prio, evaluated.summary, auth.user);

        await conn.commit();
        await insertAuditLog(
          'Adequação Estande CFTP',
          'Alteração Manual',
          `Alteração manual em ${course.name} (Turma ${savedA.turma}): ${formatIsoToBrDateServer(savedA.data)} ${savedA.horario} passou de Aula ${prevAulaA} para Aula ${targetAulaNum}. Justificativa: ${cleanJust}`,
          auth.user,
          req.ip
        );

        return res.json({ success: true, summary: evaluated.summary });
      } catch (err) {
        try {
          await conn.rollback();
        } catch (_) {}
        throw err;
      } finally {
        conn.release();
      }
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'Erro ao aplicar alteração manual.' });
    }
  });

  // 5. POST /api/cftp-adequacao/:courseId/reverter — Reverte alteração automática ou manual (por slot, turma ou curso)
  apiRouter.post('/cftp-adequacao/:courseId/reverter', async (req: Request, res: Response) => {
    try {
      const courseId = String(req.params.courseId || '').trim();
      const { actor, actorId, slotRowId, turma, reverterCursoTodo = false, justificativa } = req.body || {};
      const pool = getPool();
      await ensureCftpAdequacaoSchema(pool);

      const auth = await resolveMeafAdminActor(pool, actor?.id || actorId);
      if (!auth.allowed) {
        return res.status(auth.statusCode).json({ error: auth.error });
      }
      const cleanJust = String(justificativa || '').trim();
      if (!cleanJust || cleanJust.length < 5) {
        return res.status(400).json({ error: 'Informe uma justificativa (mínimo 5 caracteres) para reverter a adequação.' });
      }

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();

        const course = await loadCoursePlanMeta(conn, courseId);
        if (!course) {
          await conn.rollback();
          return res.status(404).json({ error: 'Curso CFTP não encontrado.' });
        }

        const allRows = await loadCourseScheduleRows(conn, courseId);
        let historyDraft: GeneratedHistoryDraft | null = null;

        if (reverterCursoTodo) {
          allRows.forEach((r, i) => {
            if (!isMeafScheduleRow(r)) return;
            allRows[i] = {
              ...r,
              aulaEfetivaNum: r.aulaOriginalNum || r.aulaEfetivaNum,
              adequacaoManual: false,
              aprovadoAdmin: 0,
              motivoAdequacao: `Revertido para a programação original por ${auth.user!.name}: ${cleanJust}`
            };
          });
          historyDraft = {
            turma: 'TODAS',
            tipoOperacao: 'REVERSAO',
            statusRegistro: 'REVERTIDA',
            aulaOriginalNum: null,
            atividadeOriginal: 'Programação original integral do CFTP',
            modalidadeOriginal: null,
            armamentoOriginal: null,
            dataOriginal: null,
            horarioOriginal: null,
            novaAulaNum: null,
            novaAtividade: 'Programação original restaurada',
            novaModalidade: null,
            novoArmamento: null,
            dataAjustada: null,
            horarioAjustado: null,
            motivo: 'Reversão completa das adequações para o plano de ensino original.',
            aulaCompensadaInfo: 'Todas as turmas restauradas para sua sequência original.',
            dataCompensacao: null,
            horarioCompensacao: null,
            situacaoTexto: 'Reversão administrativa executada.',
            responsavelId: auth.user!.id,
            responsavelNome: auth.user!.name,
            justificativaManual: cleanJust
          };
        } else if (slotRowId) {
          const idxA = allRows.findIndex(r => r.id === String(slotRowId));
          if (idxA === -1 || !isMeafScheduleRow(allRows[idxA])) {
            await conn.rollback();
            return res.status(404).json({ error: 'Aula não encontrada para reversão.' });
          }
          const rowA = allRows[idxA];
          const origNum = Number(rowA.aulaOriginalNum || 0);
          const effNum = Number(rowA.aulaEfetivaNum || 0);
          if (!origNum || origNum === effNum) {
            await conn.rollback();
            return res.status(400).json({ error: 'Esta aula já está na sua programação original.' });
          }
          const tKey = normalizeTurmaKey(rowA.turma);
          const idxB = allRows.findIndex(
            (r, i) =>
              i !== idxA &&
              isMeafScheduleRow(r) &&
              normalizeTurmaKey(r.turma) === tKey &&
              Number(r.aulaEfetivaNum || 0) === origNum
          );
          allRows[idxA] = {
            ...rowA,
            aulaEfetivaNum: origNum,
            adequacaoManual: false,
            aprovadoAdmin: 0,
            motivoAdequacao: `Revertido para aula original por ${auth.user!.name}: ${cleanJust}`
          };
          if (idxB !== -1) {
            allRows[idxB] = {
              ...allRows[idxB],
              aulaEfetivaNum: effNum,
              adequacaoManual: false,
              aprovadoAdmin: 0,
              motivoAdequacao: `Reposicionado após reversão por ${auth.user!.name}: ${cleanJust}`
            };
          }
          historyDraft = {
            turma: rowA.turma,
            tipoOperacao: 'REVERSAO',
            statusRegistro: 'REVERTIDA',
            aulaOriginalNum: effNum,
            atividadeOriginal: rowA.atividadeEfetiva || `Aula ${effNum}`,
            modalidadeOriginal: rowA.modalidadeEfetiva || null,
            armamentoOriginal: rowA.armamentoEfetivo || null,
            dataOriginal: formatIsoToBrDateServer(rowA.data),
            horarioOriginal: rowA.horario,
            novaAulaNum: origNum,
            novaAtividade: rowA.atividadeOriginal || `Aula ${origNum}`,
            novaModalidade: rowA.modalidadeOriginal || null,
            novoArmamento: rowA.armamentoOriginal || null,
            dataAjustada: formatIsoToBrDateServer(rowA.data),
            horarioAjustado: rowA.horario,
            motivo: 'Reversão de adequação da aula para a programação original.',
            aulaCompensadaInfo:
              idxB !== -1
                ? `Aula ${String(effNum).padStart(2, '0')} devolvida para ${formatIsoToBrDateServer(allRows[idxB].data)} (${allRows[idxB].horario}).`
                : null,
            dataCompensacao: idxB !== -1 ? formatIsoToBrDateServer(allRows[idxB].data) : null,
            horarioCompensacao: idxB !== -1 ? allRows[idxB].horario : null,
            situacaoTexto: 'Alteração revertida pelo administrador MEAF.',
            responsavelId: auth.user!.id,
            responsavelNome: auth.user!.name,
            justificativaManual: cleanJust
          };
        } else if (turma) {
          const tKey = normalizeTurmaKey(turma);
          let countRev = 0;
          allRows.forEach((r, i) => {
            if (!isMeafScheduleRow(r) || normalizeTurmaKey(r.turma) !== tKey) return;
            countRev++;
            allRows[i] = {
              ...r,
              aulaEfetivaNum: r.aulaOriginalNum || r.aulaEfetivaNum,
              adequacaoManual: false,
              aprovadoAdmin: 0,
              motivoAdequacao: `Turma revertida para programação original por ${auth.user!.name}: ${cleanJust}`
            };
          });
          if (countRev === 0) {
            await conn.rollback();
            return res.status(404).json({ error: 'Turma não encontrada na grade MEAF.' });
          }
          historyDraft = {
            turma: String(turma),
            tipoOperacao: 'REVERSAO',
            statusRegistro: 'REVERTIDA',
            aulaOriginalNum: null,
            atividadeOriginal: `Grade ajustada da turma ${turma}`,
            modalidadeOriginal: null,
            armamentoOriginal: null,
            dataOriginal: null,
            horarioOriginal: null,
            novaAulaNum: null,
            novaAtividade: `Grade original da turma ${turma}`,
            novaModalidade: null,
            novoArmamento: null,
            dataAjustada: null,
            horarioAjustado: null,
            motivo: `Reversão das adequações da turma ${turma} para o plano original.`,
            aulaCompensadaInfo: `${countRev} aula(s) MEAF restaurada(s).`,
            dataCompensacao: null,
            horarioCompensacao: null,
            situacaoTexto: 'Reversão administrativa executada para a turma.',
            responsavelId: auth.user!.id,
            responsavelNome: auth.user!.name,
            justificativaManual: cleanJust
          };
        } else {
          await conn.rollback();
          return res.status(400).json({ error: 'Informe uma aula, uma turma ou a reversão total do curso.' });
        }

        const planBundle = await loadCourseLessonPlansBundle(conn, course, allRows);
        const externalSlots = await loadExternalOccupiedRangeSlots(conn, courseId);
        const evaluated = evaluateExistingScheduleIntegrity(
          courseId,
          allRows,
          planBundle.primaryItems,
          externalSlots,
          planBundle.lessonsDataByTurmaKey
        );
        await persistAdaptedScheduleRowsTx(conn, courseId, evaluated.updatedRows);
        if (historyDraft) {
          await appendHistoryRecordsTx(conn, courseId, [historyDraft]);
        }

        const [cfgRows]: any = await conn.query(
          `SELECT PRIORIDADE_TURMAS_JSON as prioJson FROM CFTP_ADEQUACAO_CONFIG WHERE CURSO_ID = ? LIMIT 1`,
          [courseId]
        );
        let prio: string[] = [];
        try {
          const parsed = typeof cfgRows?.[0]?.prioJson === 'string' ? JSON.parse(cfgRows[0].prioJson) : cfgRows?.[0]?.prioJson;
          if (Array.isArray(parsed)) prio = parsed.map(String);
        } catch (_) {}
        await upsertAdequacaoConfigTx(conn, courseId, prio, evaluated.summary, auth.user);

        await conn.commit();
        await insertAuditLog(
          'Adequação Estande CFTP',
          'Reverter',
          `Reversão aplicada em ${course.name}. Justificativa: ${cleanJust}`,
          auth.user,
          req.ip
        );

        return res.json({ success: true, summary: evaluated.summary });
      } catch (err) {
        try {
          await conn.rollback();
        } catch (_) {}
        throw err;
      } finally {
        conn.release();
      }
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'Erro ao reverter adequação.' });
    }
  });

  // 6. POST /api/cftp-adequacao/:courseId/decisao — Aprovar ou Rejeitar alteração sugerida pelo sistema
  apiRouter.post('/cftp-adequacao/:courseId/decisao', async (req: Request, res: Response) => {
    try {
      const courseId = String(req.params.courseId || '').trim();
      const { actor, actorId, slotRowId, decisao, justificativa } = req.body || {};
      const pool = getPool();
      await ensureCftpAdequacaoSchema(pool);

      const auth = await resolveMeafAdminActor(pool, actor?.id || actorId);
      if (!auth.allowed) {
        return res.status(auth.statusCode).json({ error: auth.error });
      }

      const normDec = String(decisao || '').toUpperCase().trim();
      if (normDec !== 'APROVAR' && normDec !== 'REJEITAR') {
        return res.status(400).json({ error: 'Decisão inválida. Informe APROVAR ou REJEITAR.' });
      }
      const cleanJust = String(justificativa || '').trim();
      if (normDec === 'REJEITAR' && cleanJust.length < 5) {
        return res.status(400).json({ error: 'Informe uma justificativa (mínimo 5 caracteres) ao rejeitar a adequação sugerida.' });
      }

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();

        const course = await loadCoursePlanMeta(conn, courseId);
        if (!course) {
          await conn.rollback();
          return res.status(404).json({ error: 'Curso CFTP não encontrado.' });
        }

        const allRows = await loadCourseScheduleRows(conn, courseId);
        const idxA = allRows.findIndex(r => r.id === String(slotRowId));
        if (idxA === -1 || !isMeafScheduleRow(allRows[idxA])) {
          await conn.rollback();
          return res.status(404).json({ error: 'Aula não encontrada.' });
        }

        const rowA = allRows[idxA];
        let historyDraft: GeneratedHistoryDraft;

        if (normDec === 'APROVAR') {
          // Marca como aprovada e travada para preservação em reprocessamentos futuros
          allRows[idxA] = {
            ...rowA,
            aprovadoAdmin: 1,
            adequacaoManual: true,
            motivoAdequacao: rowA.motivoAdequacao || `Adequação aprovada por ${auth.user!.name}.`
          };
          historyDraft = {
            turma: rowA.turma,
            tipoOperacao: 'APROVACAO',
            statusRegistro: 'APROVADA',
            aulaOriginalNum: rowA.aulaOriginalNum ?? null,
            atividadeOriginal: rowA.atividadeOriginal || null,
            modalidadeOriginal: rowA.modalidadeOriginal || null,
            armamentoOriginal: rowA.armamentoOriginal || null,
            dataOriginal: formatIsoToBrDateServer(rowA.data),
            horarioOriginal: rowA.horario,
            novaAulaNum: rowA.aulaEfetivaNum ?? null,
            novaAtividade: rowA.atividadeEfetiva || null,
            novaModalidade: rowA.modalidadeEfetiva || null,
            novoArmamento: rowA.armamentoEfetivo || null,
            dataAjustada: formatIsoToBrDateServer(rowA.data),
            horarioAjustado: rowA.horario,
            motivo: 'Aprovação administrativa da adequação sugerida pelo sistema.',
            aulaCompensadaInfo: rowA.compensacaoRefData
              ? `Compensação confirmada em ${rowA.compensacaoRefData} (${rowA.compensacaoRefHorario || ''}).`
              : null,
            dataCompensacao: rowA.compensacaoRefData || null,
            horarioCompensacao: rowA.compensacaoRefHorario || null,
            situacaoTexto: 'Adequação aprovada e protegida contra sobrescrita automática.',
            responsavelId: auth.user!.id,
            responsavelNome: auth.user!.name,
            justificativaManual: cleanJust || 'Adequação validada pela coordenação MEAF.'
          };
        } else {
          // REJEITAR: desfaz a alteração sugerida retornando a aula original neste slot (com troca bijetora)
          const origNum = Number(rowA.aulaOriginalNum || 0);
          const effNum = Number(rowA.aulaEfetivaNum || 0);
          const tKey = normalizeTurmaKey(rowA.turma);
          const idxB =
            origNum && origNum !== effNum
              ? allRows.findIndex(
                  (r, i) =>
                    i !== idxA &&
                    isMeafScheduleRow(r) &&
                    normalizeTurmaKey(r.turma) === tKey &&
                    Number(r.aulaEfetivaNum || 0) === origNum
                )
              : -1;
          allRows[idxA] = {
            ...rowA,
            aulaEfetivaNum: origNum || effNum,
            aprovadoAdmin: -1,
            adequacaoManual: false,
            motivoAdequacao: `Adequação rejeitada por ${auth.user!.name}: ${cleanJust}`
          };
          if (idxB !== -1) {
            allRows[idxB] = {
              ...allRows[idxB],
              aulaEfetivaNum: effNum,
              aprovadoAdmin: 0,
              adequacaoManual: false
            };
          }
          historyDraft = {
            turma: rowA.turma,
            tipoOperacao: 'REJEICAO',
            statusRegistro: 'REJEITADA',
            aulaOriginalNum: origNum || null,
            atividadeOriginal: rowA.atividadeOriginal || null,
            modalidadeOriginal: rowA.modalidadeOriginal || null,
            armamentoOriginal: rowA.armamentoOriginal || null,
            dataOriginal: formatIsoToBrDateServer(rowA.data),
            horarioOriginal: rowA.horario,
            novaAulaNum: origNum || effNum || null,
            novaAtividade: rowA.atividadeOriginal || rowA.atividadeEfetiva || null,
            novaModalidade: rowA.modalidadeOriginal || null,
            novoArmamento: rowA.armamentoOriginal || null,
            dataAjustada: formatIsoToBrDateServer(rowA.data),
            horarioAjustado: rowA.horario,
            motivo: 'Rejeição administrativa da adequação sugerida pelo sistema.',
            aulaCompensadaInfo: `Aula original restaurada em ${formatIsoToBrDateServer(rowA.data)} (${rowA.horario}).`,
            dataCompensacao: null,
            horarioCompensacao: null,
            situacaoTexto: 'Adequação rejeitada pelo administrador MEAF.',
            responsavelId: auth.user!.id,
            responsavelNome: auth.user!.name,
            justificativaManual: cleanJust
          };
        }

        const planBundle = await loadCourseLessonPlansBundle(conn, course, allRows);
        const externalSlots = await loadExternalOccupiedRangeSlots(conn, courseId);
        const evaluated = evaluateExistingScheduleIntegrity(
          courseId,
          allRows,
          planBundle.primaryItems,
          externalSlots,
          planBundle.lessonsDataByTurmaKey
        );
        await persistAdaptedScheduleRowsTx(conn, courseId, evaluated.updatedRows);
        await appendHistoryRecordsTx(conn, courseId, [historyDraft]);

        const [cfgRows]: any = await conn.query(
          `SELECT PRIORIDADE_TURMAS_JSON as prioJson FROM CFTP_ADEQUACAO_CONFIG WHERE CURSO_ID = ? LIMIT 1`,
          [courseId]
        );
        let prio: string[] = [];
        try {
          const parsed = typeof cfgRows?.[0]?.prioJson === 'string' ? JSON.parse(cfgRows[0].prioJson) : cfgRows?.[0]?.prioJson;
          if (Array.isArray(parsed)) prio = parsed.map(String);
        } catch (_) {}
        await upsertAdequacaoConfigTx(conn, courseId, prio, evaluated.summary, auth.user);

        await conn.commit();
        await insertAuditLog(
          'Adequação Estande CFTP',
          normDec === 'APROVAR' ? 'Aprovar' : 'Rejeitar',
          `${normDec === 'APROVAR' ? 'Aprovada' : 'Rejeitada'} adequação em ${course.name} (Turma ${rowA.turma}, ${formatIsoToBrDateServer(rowA.data)} ${rowA.horario}).`,
          auth.user,
          req.ip
        );

        return res.json({ success: true, summary: evaluated.summary });
      } catch (err) {
        try {
          await conn.rollback();
        } catch (_) {}
        throw err;
      } finally {
        conn.release();
      }
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'Erro ao registrar decisão administrativa.' });
    }
  });

  // 7. POST /api/cftp-adequacao/:courseId/otimizar-ia — Otimização combinatória por Inteligência Artificial (Gemini)
  apiRouter.post('/cftp-adequacao/:courseId/otimizar-ia', async (req: Request, res: Response) => {
    try {
      const courseId = String(req.params.courseId || '').trim();
      const {
        actor,
        actorId,
        turmaPriorityOrder,
        preserveManualOverrides = true,
        incluirOutrosCursosFuturos = true,
        instrucoesIA
      } = req.body || {};

      const pool = getPool();
      await ensureCftpAdequacaoSchema(pool);

      const auth = await resolveMeafAdminActor(pool, actor?.id || actorId);
      if (!auth.allowed) {
        return res.status(auth.statusCode).json({ error: auth.error });
      }

      const aiRun = await executeAiRangeOptimizationForCourse(pool, {
        courseId,
        preserveManualOverrides: Boolean(preserveManualOverrides),
        includeRelatedFutureCourses: Boolean(incluirOutrosCursosFuturos),
        turmaPriorityOrder: Array.isArray(turmaPriorityOrder) ? turmaPriorityOrder.map(String) : undefined,
        adminInstructions: String(instrucoesIA || '').trim() || undefined,
        actor: auth.user
      });

      await insertAuditLog(
        'Adequação Estande CFTP',
        'Otimização IA',
        `Otimização com IA executada no curso ${aiRun.courseName}: conflitos ${aiRun.otimizacaoIA.conflitosAntes} → ${aiRun.otimizacaoIA.conflitosDepois} (${aiRun.otimizacaoIA.conflitosEliminados} eliminado(s), ${aiRun.otimizacaoIA.rodadasIA} rodada(s)).`,
        auth.user,
        req.ip
      );

      return res.json({
        success: true,
        summary: aiRun.summary,
        otimizacaoIA: aiRun.otimizacaoIA,
        improved: aiRun.improved,
        prioridadeTurmas: aiRun.prioridadeTurmas
      });
    } catch (err: any) {
      const status = Number(err?.statusCode || 500);
      return res.status(status >= 400 && status < 600 ? status : 500).json({
        error: err.message || 'Erro ao executar a otimização por Inteligência Artificial.'
      });
    }
  });
}

async function executeAiRangeOptimizationForCourse(
  pool: any,
  opts: {
    courseId: string;
    preserveManualOverrides: boolean;
    includeRelatedFutureCourses?: boolean;
    turmaPriorityOrder?: string[];
    adminInstructions?: string;
    actor?: { id?: string | null; name?: string | null };
  }
): Promise<{
  courseName: string;
  summary: CftpAdequacaoResumo;
  otimizacaoIA: NonNullable<CftpAdequacaoResumo['otimizacaoIA']>;
  improved: boolean;
  prioridadeTurmas: string[];
}> {
  const todayIso = new Date().toISOString().slice(0, 10);
  const courseMeta = await loadCoursePlanMeta(pool, opts.courseId);
  if (!courseMeta) {
    const err: any = new Error('Curso CFTP não encontrado.');
    err.statusCode = 404;
    throw err;
  }

  const currentRows = await loadCourseScheduleRows(pool, opts.courseId);
  const meafRows = currentRows.filter(isMeafScheduleRow);
  if (meafRows.length === 0) {
    const err: any = new Error('Este CFTP não possui aulas MEAF na grade horária para otimização.');
    err.statusCode = 400;
    throw err;
  }

  const planBundle = await loadCourseLessonPlansBundle(pool, courseMeta, currentRows);

  // Carregar prioridades configuradas
  let priorityOrder = opts.turmaPriorityOrder;
  let existingCursosRelacionados: CftpAdequacaoResumo['cursosRelacionadosAjustados'] = [];
  const [cfgRows]: any = await pool.query(
    `SELECT PRIORIDADE_TURMAS_JSON as prioJson, RESUMO_ULTIMA_EXECUCAO_JSON as resumoJson
     FROM CFTP_ADEQUACAO_CONFIG WHERE CURSO_ID = ? LIMIT 1`,
    [opts.courseId]
  );
  if (!priorityOrder && cfgRows?.[0]?.prioJson) {
    try {
      const parsed = typeof cfgRows[0].prioJson === 'string' ? JSON.parse(cfgRows[0].prioJson) : cfgRows[0].prioJson;
      if (Array.isArray(parsed)) priorityOrder = parsed.map(String);
    } catch (_) {}
  }
  if (cfgRows?.[0]?.resumoJson) {
    try {
      const prevRes =
        typeof cfgRows[0].resumoJson === 'string' ? JSON.parse(cfgRows[0].resumoJson) : cfgRows[0].resumoJson;
      if (Array.isArray(prevRes?.cursosRelacionadosAjustados)) {
        existingCursosRelacionados = prevRes.cursosRelacionadosAjustados;
      }
    } catch (_) {}
  }

  const allExternalSlots = await loadExternalOccupiedRangeSlots(pool, opts.courseId);

  // Identificar cursos CFTP externos que colidem (ou compartilham datas futuras) para coordenação multi-CFTP pela IA
  const relatedCoursesInput: AiOptimizerCourseInput[] = [];
  const relatedPlanBundles = new Map<string, Awaited<ReturnType<typeof loadCourseLessonPlansBundle>>>();
  const relatedPriorities = new Map<string, string[]>();
  const includedRelatedIds = new Set<string>();

  if (opts.includeRelatedFutureCourses !== false && allExternalSlots.length > 0) {
    const primaryFutureDates = new Set<string>();
    for (const r of meafRows) {
      const iso = normalizeDateToIsoServer(r.data);
      if (iso && iso >= todayIso) primaryFutureDates.add(iso);
    }

    const collidingCourseIds = new Set<string>();
    for (const ext of allExternalSlots) {
      if (ext.isoDate >= todayIso && primaryFutureDates.has(ext.isoDate)) {
        collidingCourseIds.add(ext.courseId);
      }
    }

    // Limitar a até 3 cursos relacionados simultâneos para manter o contexto da IA focado e ágil
    for (const otherId of Array.from(collidingCourseIds).slice(0, 3)) {
      const otherMeta = await loadCoursePlanMeta(pool, otherId);
      if (!otherMeta) continue;
      const otherRows = await loadCourseScheduleRows(pool, otherId);
      if (!otherRows.some(r => isMeafScheduleRow(r) && normalizeDateToIsoServer(r.data) >= todayIso)) continue;
      const otherBundle = await loadCourseLessonPlansBundle(pool, otherMeta, otherRows);
      if (otherBundle.primaryItems.length === 0 && otherBundle.lessonsDataByTurmaKey.size === 0) continue;

      let otherPrio: string[] = [];
      const [oCfg]: any = await pool.query(
        `SELECT PRIORIDADE_TURMAS_JSON as prioJson FROM CFTP_ADEQUACAO_CONFIG WHERE CURSO_ID = ? LIMIT 1`,
        [otherId]
      );
      if (oCfg?.[0]?.prioJson) {
        try {
          const parsed = typeof oCfg[0].prioJson === 'string' ? JSON.parse(oCfg[0].prioJson) : oCfg[0].prioJson;
          if (Array.isArray(parsed)) otherPrio = parsed.map(String);
        } catch (_) {}
      }

      const otherStartIso = normalizeDateToIsoServer(otherMeta.startDate);
      const situacaoCurso: 'EM_ANDAMENTO' | 'NAO_INICIADO' =
        otherStartIso && otherStartIso <= todayIso ? 'EM_ANDAMENTO' : 'NAO_INICIADO';

      includedRelatedIds.add(otherId);
      relatedPlanBundles.set(otherId, otherBundle);
      relatedPriorities.set(otherId, otherPrio);
      relatedCoursesInput.push({
        courseId: otherId,
        courseName: otherMeta.name || otherId,
        situacaoCurso,
        scheduleRows: otherRows,
        lessonsData: otherBundle.primaryItems,
        lessonsDataByTurmaKey: otherBundle.lessonsDataByTurmaKey,
        priorityOrder: otherPrio,
        preserveManualOverrides: true
      });
    }
  }

  // Slots externos FIXOS: todos os cursos que NÃO estão sendo coordenados diretamente pela IA nesta execução
  const fixedExternalSlots = allExternalSlots.filter(ext => !includedRelatedIds.has(ext.courseId));

  // Executar chamada Gemini fora da transação SQL (evita manter locks no banco durante inferência)
  const aiResult = await optimizeCftpRangeWithAi({
    primaryCourse: {
      courseId: opts.courseId,
      courseName: courseMeta.name || opts.courseId,
      scheduleRows: currentRows,
      lessonsData: planBundle.primaryItems,
      lessonsDataByTurmaKey: planBundle.lessonsDataByTurmaKey,
      priorityOrder,
      preserveManualOverrides: opts.preserveManualOverrides
    },
    relatedCourses: relatedCoursesInput,
    fixedExternalSlots,
    todayIso,
    adminInstructions: opts.adminInstructions,
    actor: opts.actor
  });

  // Persistir atomicamente as alterações validadas e o diagnóstico da IA
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const novosCursosRelacionados: NonNullable<CftpAdequacaoResumo['cursosRelacionadosAjustados']> = [
      ...(existingCursosRelacionados || [])
    ];

    // 1. Persistir eventuais cursos relacionados coordenados pela IA
    for (const relOut of aiResult.relatedOutputs) {
      const relBundle = relatedPlanBundles.get(relOut.courseId);
      if (!relBundle) continue;
      const relExtSlots = await loadExternalOccupiedRangeSlots(conn, relOut.courseId);
      const relEval = evaluateExistingScheduleIntegrity(
        relOut.courseId,
        relOut.updatedRows,
        relBundle.primaryItems,
        relExtSlots,
        relBundle.lessonsDataByTurmaKey
      );
      await persistAdaptedScheduleRowsTx(conn, relOut.courseId, relEval.updatedRows);
      await appendHistoryRecordsTx(conn, relOut.courseId, relOut.historyEntries);
      await upsertAdequacaoConfigTx(
        conn,
        relOut.courseId,
        relatedPriorities.get(relOut.courseId) || [],
        relEval.summary,
        opts.actor
      );

      const existingIdx = novosCursosRelacionados.findIndex(c => c.cursoId === relOut.courseId);
      const entry = {
        cursoId: relOut.courseId,
        cursoNome: relOut.courseName,
        situacaoCurso: relOut.situacaoCurso || ('NAO_INICIADO' as const),
        qtdAdequacoes: relOut.changedSlotCount,
        turmasModificadas: relOut.modifiedTurmas
      };
      if (existingIdx >= 0) novosCursosRelacionados[existingIdx] = entry;
      else novosCursosRelacionados.push(entry);
    }

    // 2. Reavaliar integridade completa do curso principal contra o estado atualizado do banco
    const refreshedExternal = await loadExternalOccupiedRangeSlots(conn, opts.courseId);
    const primaryEval = evaluateExistingScheduleIntegrity(
      opts.courseId,
      aiResult.primaryOutput.updatedRows,
      planBundle.primaryItems,
      refreshedExternal,
      planBundle.lessonsDataByTurmaKey
    );

    if (!primaryEval.summary.integridadeValidada) {
      await conn.rollback();
      throw new Error('A proposta da Inteligência Artificial foi descartada por falha de integridade da carga horária.');
    }

    if (aiResult.improved && aiResult.primaryOutput.changedSlotCount > 0) {
      await persistAdaptedScheduleRowsTx(conn, opts.courseId, primaryEval.updatedRows);
    }

    const summaryRecord: CftpAdequacaoResumo = {
      ...primaryEval.summary,
      cursosRelacionadosAjustados: novosCursosRelacionados.length > 0 ? novosCursosRelacionados : undefined,
      otimizacaoIA: {
        ...aiResult.otimizacaoIA,
        conflitosDepois: primaryEval.summary.conflitosNaoResolvidos.length,
        conflitosEliminados: Math.max(
          0,
          aiResult.otimizacaoIA.conflitosAntes - primaryEval.summary.conflitosNaoResolvidos.length
        )
      }
    };

    const primaryHistory: GeneratedHistoryDraft[] = [...aiResult.primaryOutput.historyEntries];
    primaryHistory.push({
      turma: aiResult.primaryOutput.modifiedTurmas.length > 0 ? aiResult.primaryOutput.modifiedTurmas.join(', ') : 'TODAS',
      tipoOperacao: 'OTIMIZACAO_IA',
      statusRegistro: primaryEval.summary.conflitosNaoResolvidos.length === 0 ? 'APLICADA' : 'PENDENTE_ANALISE',
      aulaOriginalNum: null,
      atividadeOriginal: null,
      modalidadeOriginal: null,
      armamentoOriginal: null,
      dataOriginal: null,
      horarioOriginal: null,
      novaAulaNum: null,
      novaAtividade: null,
      novaModalidade: null,
      novoArmamento: null,
      dataAjustada: null,
      horarioAjustado: null,
      motivo: `Otimização por IA (${aiResult.otimizacaoIA.modelo}, ${aiResult.otimizacaoIA.rodadasIA} rodada(s)): conflitos ${summaryRecord.otimizacaoIA!.conflitosAntes} → ${summaryRecord.otimizacaoIA!.conflitosDepois}. ${aiResult.otimizacaoIA.estrategiaResumo}`.slice(0, 495),
      aulaCompensadaInfo:
        aiResult.relatedOutputs.length > 0
          ? `Cursos relacionados coordenados: ${aiResult.relatedOutputs.map(r => r.courseName).join(', ')}`.slice(0, 495)
          : aiResult.otimizacaoIA.diagnosticoConflitosRestantes
          ? aiResult.otimizacaoIA.diagnosticoConflitosRestantes.slice(0, 495)
          : 'Integridade curricular 100% validada pelo servidor.',
      dataCompensacao: null,
      horarioCompensacao: null,
      situacaoTexto:
        primaryEval.summary.conflitosNaoResolvidos.length === 0
          ? 'Conflitos de tiro eliminados com sucesso pela Inteligência Artificial.'
          : `Análise por IA concluída (${primaryEval.summary.conflitosNaoResolvidos.length} conflito(s) residual(is)).`,
      escopoAdequacao: aiResult.relatedOutputs.length > 0 ? 'MULTI_CURSO' : 'CURSO_ATUAL',
      responsavelId: opts.actor?.id || null,
      responsavelNome: opts.actor?.name || null,
      justificativaManual: opts.adminInstructions || null
    });

    await appendHistoryRecordsTx(conn, opts.courseId, primaryHistory);
    await upsertAdequacaoConfigTx(conn, opts.courseId, priorityOrder || [], summaryRecord, opts.actor);

    await conn.commit();

    return {
      courseName: courseMeta.name || opts.courseId,
      summary: summaryRecord,
      otimizacaoIA: summaryRecord.otimizacaoIA!,
      improved: aiResult.improved,
      prioridadeTurmas: priorityOrder || []
    };
  } catch (err) {
    try {
      await conn.rollback();
    } catch (_) {}
    throw err;
  } finally {
    conn.release();
  }
}

function resultSummaryHint(preserveManual: boolean): string {
  return preserveManual
    ? 'Alterações administrativas aprovadas foram mantidas e demais conflitos reavaliados.'
    : 'Todas as turmas foram reavaliadas do zero conforme o plano de ensino original.';
}
