import { Router, Request, Response } from 'express';
import crypto from 'crypto';

interface GestaoCursosDeps {
  getPool: () => any;
  insertAuditLog: (
    moduleName: string,
    action: string,
    details: string,
    user?: { id?: string; name?: string; masp?: string; role?: string },
    ip?: string
  ) => Promise<void>;
  hashPassword: (plainText: string) => string;
}

let schemaEnsured = false;

function normalizeText(value?: string | null): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

function isMeafUnitNameOrId(unitId?: string | null, unitName?: string | null): boolean {
  const idClean = String(unitId || '').toLowerCase().trim();
  if (idClean === 'unit-acad-meaf') return true;
  const norm = normalizeText(unitName);
  return norm === 'MEAF' || /\bMEAF\b/.test(norm) || norm.includes('MEAF');
}

function safeJsonParse<T>(raw: any, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'object') return raw as T;
  try {
    return JSON.parse(String(raw)) as T;
  } catch {
    return fallback;
  }
}

function getBrazilTodayIso(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date());
  } catch {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
}

function normalizeIsoDateOnly(raw: any): string {
  if (!raw) return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${raw.getFullYear()}-${pad(raw.getMonth() + 1)}-${pad(raw.getDate())}`;
  }
  const s = String(raw).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return '';
}

const EMIT_REMESSA_LOCK_NAME = 'armaria_gc_emit_remessa_v1';

function normalizeMatchKey(value?: string | null): string {
  return normalizeText(value).replace(/[^A-Z0-9]/g, '');
}

function normalizeTimeHHMM(value?: string | null): string {
  const s = String(value || '').trim();
  const m = s.match(/(\d{1,2})\s*[:hH]\s*(\d{2})/);
  if (!m) return '';
  return `${String(Number(m[1])).padStart(2, '0')}:${m[2]}`;
}

async function acquireEmitRemessaLock(connection: any): Promise<boolean> {
  const [rows]: any = await connection.query('SELECT GET_LOCK(?, 6) AS gotLock', [EMIT_REMESSA_LOCK_NAME]);
  return Number(rows?.[0]?.gotLock || 0) === 1;
}

async function releaseEmitRemessaLock(connection: any): Promise<void> {
  try {
    await connection.query('SELECT RELEASE_LOCK(?)', [EMIT_REMESSA_LOCK_NAME]);
  } catch {
    // ignore
  }
}

async function findDuplicateActiveRemessa(
  connection: any,
  params: {
    dataAula?: string | null;
    cursoId?: string | null;
    cursoNome?: string | null;
    turmaCodigo: string;
    numeroAula: number;
    siglaDisciplina?: string | null;
    horarioInicio?: string | null;
    category: 'ARMAS_MATERIAIS' | 'MUNICOES';
  }
): Promise<{ protocolo: string; remetenteNome: string; status: string } | null> {
  const cleanDate = normalizeIsoDateOnly(params.dataAula);
  const numAula = Math.max(1, Math.trunc(Number(params.numeroAula || 1)));
  const targetTurmaKey = normalizeMatchKey(params.turmaCodigo);
  const targetCursoId = String(params.cursoId || '').trim();
  const targetCursoNome = normalizeMatchKey(params.cursoNome);
  const targetSigla = normalizeText(params.siglaDisciplina);
  const targetHorario = normalizeTimeHHMM(params.horarioInicio);

  const whereDate = cleanDate ? 'DATE(r.DATA_AULA) = ?' : 'r.DATA_AULA IS NULL';
  const queryParams = cleanDate ? [cleanDate, numAula] : [numAula];

  const [rows]: any = await connection.query(
    `SELECT
       r.ID_REMESSA,
       r.PROTOCOLO,
       r.TIPO_RECIBO,
       r.STATUS_REMESSA,
       r.CURSO_ID,
       r.CURSO_NOME,
       r.TURMA_CODIGO,
       r.NUMERO_AULA,
       r.SIGLA_DISCIPLINA,
       r.HORARIO_INICIO,
       r.REMETENTE_NOME,
       (SELECT COUNT(*) FROM GESTAO_CURSOS_REMESSA_CAIXAS rc WHERE rc.REMESSA_ID = r.ID_REMESSA) AS caixasCount,
       (SELECT COUNT(*) FROM GESTAO_CURSOS_REMESSA_MUNICOES rm WHERE rm.REMESSA_ID = r.ID_REMESSA) AS municoesCount
     FROM GESTAO_CURSOS_REMESSAS r
     WHERE r.STATUS_REMESSA != 'CANCELADA'
       AND ${whereDate}
       AND r.NUMERO_AULA = ?
     FOR UPDATE`,
    queryParams
  );

  for (const row of rows || []) {
    if (normalizeMatchKey(row.TURMA_CODIGO) !== targetTurmaKey) continue;

    const rowCursoId = String(row.CURSO_ID || '').trim();
    if (targetCursoId && rowCursoId && targetCursoId !== rowCursoId) continue;
    if ((!targetCursoId || !rowCursoId) && targetCursoNome && row.CURSO_NOME) {
      if (normalizeMatchKey(row.CURSO_NOME) !== targetCursoNome) continue;
    }

    const rowSigla = normalizeText(row.SIGLA_DISCIPLINA);
    if (targetSigla && rowSigla && targetSigla !== rowSigla) continue;

    const rowHorario = normalizeTimeHHMM(row.HORARIO_INICIO);
    if (targetHorario && rowHorario && targetHorario !== rowHorario) continue;

    const hasBoxes = row.TIPO_RECIBO === 'ARMAS_MATERIAIS' || Number(row.caixasCount || 0) > 0;
    const hasAmmo = row.TIPO_RECIBO === 'MUNICOES' || Number(row.municoesCount || 0) > 0;

    if (params.category === 'ARMAS_MATERIAIS' && hasBoxes) {
      return {
        protocolo: String(row.PROTOCOLO || ''),
        remetenteNome: String(row.REMETENTE_NOME || 'MEAF'),
        status: String(row.STATUS_REMESSA || '')
      };
    }
    if (params.category === 'MUNICOES' && hasAmmo) {
      return {
        protocolo: String(row.PROTOCOLO || ''),
        remetenteNome: String(row.REMETENTE_NOME || 'MEAF'),
        status: String(row.STATUS_REMESSA || '')
      };
    }
  }

  return null;
}

async function findActiveRemessaUsingBox(
  connection: any,
  caixaId: string
): Promise<{ protocolo: string; remetenteNome: string } | null> {
  const [rows]: any = await connection.query(
    `SELECT r.PROTOCOLO, r.REMETENTE_NOME
     FROM GESTAO_CURSOS_REMESSA_CAIXAS rc
     INNER JOIN GESTAO_CURSOS_REMESSAS r ON r.ID_REMESSA = rc.REMESSA_ID
     WHERE rc.CAIXA_ID = ?
       AND r.STATUS_REMESSA IN ('AGUARDANDO_ASSINATURA_PROFESSOR', 'EM_AULA', 'AGUARDANDO_RECEBIMENTO_MEAF')
     LIMIT 1`,
    [caixaId]
  );
  if (rows && rows.length > 0) {
    return {
      protocolo: String(rows[0].PROTOCOLO || ''),
      remetenteNome: String(rows[0].REMETENTE_NOME || 'MEAF')
    };
  }
  return null;
}

async function getPendingReservedAmmoQty(connection: any, estoqueMunicaoId: string): Promise<number> {
  const [rows]: any = await connection.query(
    `SELECT COALESCE(SUM(rm.QUANTIDADE_ENVIADA), 0) AS reservedQty
     FROM GESTAO_CURSOS_REMESSA_MUNICOES rm
     INNER JOIN GESTAO_CURSOS_REMESSAS r ON r.ID_REMESSA = rm.REMESSA_ID
     WHERE rm.ESTOQUE_MUNICAO_ID = ?
       AND rm.DEBITADA_COFRE = 0
       AND r.STATUS_REMESSA IN ('AGUARDANDO_ASSINATURA_PROFESSOR', 'EM_AULA')`,
    [estoqueMunicaoId]
  );
  return Math.max(0, Math.trunc(Number(rows?.[0]?.reservedQty || 0)));
}

async function ensureGestaoCursosSchema(pool: any): Promise<void> {
  if (schemaEnsured) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`GESTAO_CURSOS_CAIXAS\` (
        \`ID_CAIXA\` VARCHAR(64) NOT NULL,
        \`NOME_CAIXA\` VARCHAR(255) NOT NULL,
        \`TIPO_CAIXA\` ENUM('ARMAS', 'MATERIAIS') NOT NULL DEFAULT 'ARMAS',
        \`TIPO_CURSO\` VARCHAR(64) NOT NULL DEFAULT 'Formação',
        \`DESCRICAO_CAIXA\` TEXT DEFAULT NULL,
        \`DEPARTAMENTO_ID\` VARCHAR(64) DEFAULT NULL,
        \`UNIDADE_ID\` VARCHAR(64) NOT NULL,
        \`STATUS_CAIXA\` VARCHAR(32) NOT NULL DEFAULT 'No Cofre',
        \`REMESSA_ATIVA_ID\` VARCHAR(64) DEFAULT NULL,
        \`TURMA_ATUAL\` VARCHAR(128) DEFAULT NULL,
        \`PROFESSORES_ATUAIS\` VARCHAR(500) DEFAULT NULL,
        \`CRIADO_POR_ID\` VARCHAR(64) DEFAULT NULL,
        \`CRIADO_POR_NOME\` VARCHAR(255) DEFAULT NULL,
        \`DATA_CRIACAO\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`DATA_ATUALIZACAO\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`ID_CAIXA\`),
        KEY \`idx_gc_caixas_unidade\` (\`UNIDADE_ID\`),
        KEY \`idx_gc_caixas_status\` (\`STATUS_CAIXA\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`GESTAO_CURSOS_CAIXA_ITENS\` (
        \`ID_ITEM\` VARCHAR(64) NOT NULL,
        \`CAIXA_ID\` VARCHAR(64) NOT NULL,
        \`TIPO_ITEM\` ENUM('ARMA', 'MATERIAL') NOT NULL,
        \`ARMA_ID\` VARCHAR(64) DEFAULT NULL,
        \`MATERIAL_ID\` VARCHAR(64) DEFAULT NULL,
        \`COFRE_ORIGEM_ID\` VARCHAR(64) DEFAULT NULL,
        \`QUANTIDADE\` INT NOT NULL DEFAULT 1,
        \`DESCRICAO_SNAPSHOT\` VARCHAR(500) DEFAULT NULL,
        \`DATA_CRIACAO\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`ID_ITEM\`),
        KEY \`idx_gc_itens_caixa\` (\`CAIXA_ID\`),
        KEY \`idx_gc_itens_arma\` (\`ARMA_ID\`),
        KEY \`idx_gc_itens_material\` (\`MATERIAL_ID\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`GESTAO_CURSOS_REMESSAS\` (
        \`ID_REMESSA\` VARCHAR(64) NOT NULL,
        \`PROTOCOLO\` VARCHAR(64) NOT NULL,
        \`TIPO_CURSO\` VARCHAR(64) NOT NULL DEFAULT 'Formação',
        \`CURSO_ID\` VARCHAR(64) DEFAULT NULL,
        \`CURSO_NOME\` VARCHAR(255) DEFAULT NULL,
        \`TURMA_ID\` VARCHAR(64) DEFAULT NULL,
        \`TURMA_CODIGO\` VARCHAR(128) NOT NULL,
        \`QUANTIDADE_ALUNOS\` INT NOT NULL DEFAULT 0,
        \`PLANO_AULA_ID\` VARCHAR(64) DEFAULT NULL,
        \`PLANO_AULA_NOME\` VARCHAR(255) DEFAULT NULL,
        \`NUMERO_AULA\` INT NOT NULL DEFAULT 1,
        \`TITULO_AULA\` VARCHAR(255) DEFAULT NULL,
        \`CLASSIFICACAO_AULA\` VARCHAR(32) DEFAULT NULL,
        \`UNIDADE_ID\` VARCHAR(64) NOT NULL,
        \`DEPARTAMENTO_ID\` VARCHAR(64) DEFAULT NULL,
        \`STATUS_REMESSA\` VARCHAR(40) NOT NULL DEFAULT 'AGUARDANDO_ASSINATURA_PROFESSOR',
        \`REMETENTE_USER_ID\` VARCHAR(64) NOT NULL,
        \`REMETENTE_NOME\` VARCHAR(255) NOT NULL,
        \`REMETENTE_MASP\` VARCHAR(32) NOT NULL,
        \`ASSINATURA_REMETENTE_HASH\` VARCHAR(128) NOT NULL,
        \`ASSINATURA_REMETENTE_EM\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`PROFESSOR_USER_ID\` VARCHAR(64) NOT NULL,
        \`PROFESSOR_NOME\` VARCHAR(255) NOT NULL,
        \`PROFESSOR_MASP\` VARCHAR(32) NOT NULL,
        \`PROFESSORES_EQUIPE_NOMES\` VARCHAR(500) DEFAULT NULL,
        \`ASSINATURA_PROFESSOR_HASH\` VARCHAR(128) DEFAULT NULL,
        \`ASSINATURA_PROFESSOR_EM\` DATETIME DEFAULT NULL,
        \`AULA_INICIADA_EM\` DATETIME DEFAULT NULL,
        \`AULA_INICIADA_POR_ID\` VARCHAR(64) DEFAULT NULL,
        \`AULA_FECHADA_EM\` DATETIME DEFAULT NULL,
        \`AULA_FECHADA_POR_ID\` VARCHAR(64) DEFAULT NULL,
        \`DEVOLUCAO_ASSINADA_PROFESSOR_EM\` DATETIME DEFAULT NULL,
        \`DEVOLUCAO_ASSINADA_COFRE_EM\` DATETIME DEFAULT NULL,
        \`DEVOLVIDO_POR_USER_ID\` VARCHAR(64) DEFAULT NULL,
        \`DEVOLVIDO_POR_NOME\` VARCHAR(255) DEFAULT NULL,
        \`RECEBIDO_DEVOLUCAO_USER_ID\` VARCHAR(64) DEFAULT NULL,
        \`RECEBIDO_DEVOLUCAO_NOME\` VARCHAR(255) DEFAULT NULL,
        \`OBSERVACOES\` TEXT DEFAULT NULL,
        \`OBSERVACOES_DEVOLUCAO\` TEXT DEFAULT NULL,
        \`DATA_CRIACAO\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`DATA_ATUALIZACAO\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`ID_REMESSA\`),
        UNIQUE KEY \`uq_gc_remessa_protocolo\` (\`PROTOCOLO\`),
        KEY \`idx_gc_remessa_curso\` (\`CURSO_ID\`),
        KEY \`idx_gc_remessa_status\` (\`STATUS_REMESSA\`),
        KEY \`idx_gc_remessa_unidade\` (\`UNIDADE_ID\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`GESTAO_CURSOS_REMESSA_CAIXAS\` (
        \`ID\` VARCHAR(64) NOT NULL,
        \`REMESSA_ID\` VARCHAR(64) NOT NULL,
        \`CAIXA_ID\` VARCHAR(64) NOT NULL,
        \`CAIXA_NOME\` VARCHAR(255) NOT NULL,
        \`TIPO_CAIXA\` ENUM('ARMAS', 'MATERIAIS') NOT NULL,
        \`ITENS_SNAPSHOT_JSON\` JSON NOT NULL,
        \`DEVOLVIDA\` TINYINT(1) NOT NULL DEFAULT 0,
        \`DATA_DEVOLUCAO\` DATETIME DEFAULT NULL,
        PRIMARY KEY (\`ID\`),
        KEY \`idx_gc_rc_remessa\` (\`REMESSA_ID\`),
        KEY \`idx_gc_rc_caixa\` (\`CAIXA_ID\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`GESTAO_CURSOS_REMESSA_MUNICOES\` (
        \`ID\` VARCHAR(64) NOT NULL,
        \`REMESSA_ID\` VARCHAR(64) NOT NULL,
        \`ESTOQUE_MUNICAO_ID\` VARCHAR(64) NOT NULL,
        \`COFRE_ID\` VARCHAR(64) NOT NULL,
        \`COFRE_CODIGO\` VARCHAR(64) DEFAULT NULL,
        \`CALIBRE_ID\` VARCHAR(64) NOT NULL,
        \`CALIBRE_NOME\` VARCHAR(128) NOT NULL,
        \`FABRICANTE\` VARCHAR(128) DEFAULT NULL,
        \`LOTE\` VARCHAR(128) DEFAULT NULL,
        \`TIPO_MUNICAO\` VARCHAR(128) DEFAULT NULL,
        \`QUANTIDADE_PREVISTA\` INT NOT NULL DEFAULT 0,
        \`QUANTIDADE_ENVIADA\` INT NOT NULL DEFAULT 0,
        \`QUANTIDADE_UTILIZADA\` INT NOT NULL DEFAULT 0,
        \`QUANTIDADE_SOBRA_DEVOLVIDA\` INT NOT NULL DEFAULT 0,
        \`DEBITADA_COFRE\` TINYINT(1) NOT NULL DEFAULT 0,
        \`COFRE_DEVOLUCAO_ID\` VARCHAR(64) DEFAULT NULL,
        \`DATA_DEBITO\` DATETIME DEFAULT NULL,
        \`DATA_DEVOLUCAO\` DATETIME DEFAULT NULL,
        PRIMARY KEY (\`ID\`),
        KEY \`idx_gc_rm_remessa\` (\`REMESSA_ID\`),
        KEY \`idx_gc_rm_estoque\` (\`ESTOQUE_MUNICAO_ID\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Garantir colunas extras em MATERIAIS
    const [col1]: any = await pool.query(`
      SELECT COUNT(*) as cnt FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'MATERIAIS' AND COLUMN_NAME = 'QUANTIDADE_EM_AULA_MATERIAIS'
    `);
    if (Number(col1?.[0]?.cnt || 0) === 0) {
      await pool.query(
        'ALTER TABLE `MATERIAIS` ADD COLUMN `QUANTIDADE_EM_AULA_MATERIAIS` INT NOT NULL DEFAULT 0 AFTER `QUANTIDADE_EM_USO_MATERIAIS`'
      );
    }

    const [col2]: any = await pool.query(`
      SELECT COUNT(*) as cnt FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'MATERIAIS' AND COLUMN_NAME = 'OBSERVACAO_AULA_MATERIAIS'
    `);
    if (Number(col2?.[0]?.cnt || 0) === 0) {
      await pool.query(
        'ALTER TABLE `MATERIAIS` ADD COLUMN `OBSERVACAO_AULA_MATERIAIS` VARCHAR(500) DEFAULT NULL AFTER `OBSERVACOES_MATERIAIS`'
      );
    }

    const extraRemessaCols: Array<[string, string]> = [
      ['TIPO_RECIBO', "ALTER TABLE `GESTAO_CURSOS_REMESSAS` ADD COLUMN `TIPO_RECIBO` VARCHAR(32) NOT NULL DEFAULT 'COMPLETO' AFTER `PROTOCOLO`"],
      ['DATA_AULA', 'ALTER TABLE `GESTAO_CURSOS_REMESSAS` ADD COLUMN `DATA_AULA` DATE DEFAULT NULL AFTER `CLASSIFICACAO_AULA`'],
      ['HORARIO_INICIO', 'ALTER TABLE `GESTAO_CURSOS_REMESSAS` ADD COLUMN `HORARIO_INICIO` VARCHAR(16) DEFAULT NULL AFTER `DATA_AULA`'],
      ['HORARIO_FIM', 'ALTER TABLE `GESTAO_CURSOS_REMESSAS` ADD COLUMN `HORARIO_FIM` VARCHAR(16) DEFAULT NULL AFTER `HORARIO_INICIO`'],
      ['SALA_AULA', 'ALTER TABLE `GESTAO_CURSOS_REMESSAS` ADD COLUMN `SALA_AULA` VARCHAR(128) DEFAULT NULL AFTER `HORARIO_FIM`'],
      ['SIGLA_DISCIPLINA', 'ALTER TABLE `GESTAO_CURSOS_REMESSAS` ADD COLUMN `SIGLA_DISCIPLINA` VARCHAR(64) DEFAULT NULL AFTER `SALA_AULA`'],
      ['LOCAL_ENTREGA', "ALTER TABLE `GESTAO_CURSOS_REMESSAS` ADD COLUMN `LOCAL_ENTREGA` VARCHAR(32) NOT NULL DEFAULT 'EM_MAOS' AFTER `SIGLA_DISCIPLINA`"],
      ['REMESSA_ORIGEM_ID', 'ALTER TABLE `GESTAO_CURSOS_REMESSAS` ADD COLUMN `REMESSA_ORIGEM_ID` VARCHAR(64) DEFAULT NULL AFTER `LOCAL_ENTREGA`'],
      ['PROFESSOR_ANTERIOR_NOME', 'ALTER TABLE `GESTAO_CURSOS_REMESSAS` ADD COLUMN `PROFESSOR_ANTERIOR_NOME` VARCHAR(255) DEFAULT NULL AFTER `REMESSA_ORIGEM_ID`'],
      ['PROFESSOR_ANTERIOR_MASP', 'ALTER TABLE `GESTAO_CURSOS_REMESSAS` ADD COLUMN `PROFESSOR_ANTERIOR_MASP` VARCHAR(32) DEFAULT NULL AFTER `PROFESSOR_ANTERIOR_NOME`'],
      ['TIROS_ACUMULADOS_LINHA', 'ALTER TABLE `GESTAO_CURSOS_REMESSAS` ADD COLUMN `TIROS_ACUMULADOS_LINHA` INT NOT NULL DEFAULT 0 AFTER `PROFESSOR_ANTERIOR_MASP`'],
      ['TIROS_AULA_ATUAL', 'ALTER TABLE `GESTAO_CURSOS_REMESSAS` ADD COLUMN `TIROS_AULA_ATUAL` INT NOT NULL DEFAULT 0 AFTER `TIROS_ACUMULADOS_LINHA`'],
      ['PROFESSORES_CONFIRMADOS', 'ALTER TABLE `GESTAO_CURSOS_REMESSAS` ADD COLUMN `PROFESSORES_CONFIRMADOS` VARCHAR(500) DEFAULT NULL AFTER `PROFESSORES_EQUIPE_NOMES`'],
      ['RECIBO_PENDENTE', 'ALTER TABLE `GESTAO_CURSOS_REMESSAS` ADD COLUMN `RECIBO_PENDENTE` TINYINT(1) NOT NULL DEFAULT 0 AFTER `STATUS_REMESSA`']
    ];

    for (const [colName, ddl] of extraRemessaCols) {
      const [cRows]: any = await pool.query(
        `SELECT COUNT(*) as cnt FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'GESTAO_CURSOS_REMESSAS' AND COLUMN_NAME = ?`,
        [colName]
      );
      if (Number(cRows?.[0]?.cnt || 0) === 0) {
        await pool.query(ddl);
      }
    }

    const extraMunCols: Array<[string, string]> = [
      ['MARGEM_10_PCT', 'ALTER TABLE `GESTAO_CURSOS_REMESSA_MUNICOES` ADD COLUMN `MARGEM_10_PCT` INT NOT NULL DEFAULT 0 AFTER `QUANTIDADE_ENVIADA`'],
      ['QTD_ARREDONDADA', 'ALTER TABLE `GESTAO_CURSOS_REMESSA_MUNICOES` ADD COLUMN `QTD_ARREDONDADA` INT NOT NULL DEFAULT 0 AFTER `MARGEM_10_PCT`'],
      ['MARGEM_EXTRA_MEAF', 'ALTER TABLE `GESTAO_CURSOS_REMESSA_MUNICOES` ADD COLUMN `MARGEM_EXTRA_MEAF` INT NOT NULL DEFAULT 0 AFTER `QTD_ARREDONDADA`']
    ];
    for (const [colName, ddl] of extraMunCols) {
      const [cRows]: any = await pool.query(
        `SELECT COUNT(*) as cnt FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'GESTAO_CURSOS_REMESSA_MUNICOES' AND COLUMN_NAME = ?`,
        [colName]
      );
      if (Number(cRows?.[0]?.cnt || 0) === 0) {
        await pool.query(ddl);
      }
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`GESTAO_CURSOS_PANES_ARMAS\` (
        \`ID_PANE\` VARCHAR(64) NOT NULL,
        \`REMESSA_ID\` VARCHAR(64) NOT NULL,
        \`CAIXA_ID\` VARCHAR(64) DEFAULT NULL,
        \`CAIXA_NOME\` VARCHAR(255) DEFAULT NULL,
        \`ARMA_ID\` VARCHAR(64) NOT NULL,
        \`NUMERO_SERIE_ARMA\` VARCHAR(128) NOT NULL,
        \`TIPO_ARMA\` VARCHAR(128) DEFAULT NULL,
        \`CALIBRE_ARMA\` VARCHAR(128) DEFAULT NULL,
        \`FABRICANTE_ARMA\` VARCHAR(128) DEFAULT NULL,
        \`MODELO_ARMA\` VARCHAR(128) DEFAULT NULL,
        \`DEFEITO_TIPO\` VARCHAR(64) NOT NULL,
        \`DEFEITO_DESCRICAO\` VARCHAR(200) DEFAULT NULL,
        \`TIROS_AULA_PANE\` INT NOT NULL DEFAULT 0,
        \`TIROS_ACUMULADOS_TOTAL\` INT NOT NULL DEFAULT 0,
        \`PROFESSOR_RELATO_ID\` VARCHAR(64) NOT NULL,
        \`PROFESSOR_RELATO_NOME\` VARCHAR(255) NOT NULL,
        \`PROFESSOR_RELATO_MASP\` VARCHAR(32) DEFAULT NULL,
        \`STATUS_PANE\` VARCHAR(40) NOT NULL DEFAULT 'RETIRADA_CAIXA',
        \`RECEBIDA_MEAF_POR_ID\` VARCHAR(64) DEFAULT NULL,
        \`RECEBIDA_MEAF_POR_NOME\` VARCHAR(255) DEFAULT NULL,
        \`RECEBIDA_MEAF_EM\` DATETIME DEFAULT NULL,
        \`MANUTENCAO_DESCRICAO\` TEXT DEFAULT NULL,
        \`MANUTENCAO_CONCLUIDA_EM\` DATETIME DEFAULT NULL,
        \`MANUTENCAO_ID_FK\` VARCHAR(64) DEFAULT NULL,
        \`COFRE_DESTINO_ID\` VARCHAR(64) DEFAULT NULL,
        \`DATA_CRIACAO\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`ID_PANE\`),
        KEY \`idx_gc_pane_remessa\` (\`REMESSA_ID\`),
        KEY \`idx_gc_pane_arma\` (\`ARMA_ID\`),
        KEY \`idx_gc_pane_status\` (\`STATUS_PANE\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const [paneRecCol]: any = await pool.query(
      `SELECT COUNT(*) as cnt FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'GESTAO_CURSOS_PANES_ARMAS' AND COLUMN_NAME = 'RECIBO_PANE_REMESSA_ID'`
    );
    if (Number(paneRecCol?.[0]?.cnt || 0) === 0) {
      await pool.query(
        'ALTER TABLE `GESTAO_CURSOS_PANES_ARMAS` ADD COLUMN `RECIBO_PANE_REMESSA_ID` VARCHAR(64) DEFAULT NULL AFTER `REMESSA_ID`'
      );
      try {
        await pool.query(
          'ALTER TABLE `GESTAO_CURSOS_PANES_ARMAS` ADD KEY `idx_gc_pane_recibo_remessa` (`RECIBO_PANE_REMESSA_ID`)'
        );
      } catch {}
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`GESTAO_CURSOS_AULA_SESSOES\` (
        \`ID_SESSAO\` VARCHAR(64) NOT NULL,
        \`AULA_CHAVE\` VARCHAR(255) NOT NULL,
        \`CURSO_ID\` VARCHAR(64) DEFAULT NULL,
        \`CURSO_NOME\` VARCHAR(255) DEFAULT NULL,
        \`TURMA_ID\` VARCHAR(64) DEFAULT NULL,
        \`TURMA_CODIGO\` VARCHAR(128) NOT NULL,
        \`SIGLA_DISCIPLINA\` VARCHAR(64) DEFAULT NULL,
        \`NUMERO_AULA\` INT NOT NULL DEFAULT 1,
        \`DATA_AULA\` DATE NOT NULL,
        \`HORARIO_INICIO\` VARCHAR(16) DEFAULT NULL,
        \`HORARIO_FIM\` VARCHAR(16) DEFAULT NULL,
        \`SALA_AULA\` VARCHAR(128) DEFAULT NULL,
        \`AVALIACAO_TIPO\` VARCHAR(32) NOT NULL DEFAULT 'NENHUMA',
        \`NOTA_MAXIMA\` DECIMAL(8,2) DEFAULT NULL,
        \`NOTA_MINIMA\` DECIMAL(8,2) DEFAULT NULL,
        \`PROVA_TIROS_CONFIG_JSON\` TEXT DEFAULT NULL,
        \`DESCRICAO_MAPA\` TEXT DEFAULT NULL,
        \`TITULO_MAPA\` VARCHAR(255) DEFAULT NULL,
        \`STATUS_SESSAO\` VARCHAR(32) NOT NULL DEFAULT 'ABERTA',
        \`ABERTA_POR_USER_ID\` VARCHAR(64) NOT NULL,
        \`ABERTA_POR_NOME\` VARCHAR(255) NOT NULL,
        \`ABERTA_POR_MASP\` VARCHAR(32) DEFAULT NULL,
        \`PROFESSORES_CONFIRMADOS\` TEXT DEFAULT NULL,
        \`ABERTA_EM\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`ENCERRADA_EM\` DATETIME DEFAULT NULL,
        \`ENCERRADA_POR_USER_ID\` VARCHAR(64) DEFAULT NULL,
        \`ENCERRADA_POR_NOME\` VARCHAR(255) DEFAULT NULL,
        \`DATA_ATUALIZACAO\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`ID_SESSAO\`),
        UNIQUE KEY \`uq_gc_aula_sessao_chave\` (\`AULA_CHAVE\`),
        KEY \`idx_gc_sessao_data\` (\`DATA_AULA\`),
        KEY \`idx_gc_sessao_status\` (\`STATUS_SESSAO\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`GESTAO_CURSOS_AULA_ALUNOS\` (
        \`ID_REGISTRO\` VARCHAR(64) NOT NULL,
        \`SESSAO_ID\` VARCHAR(64) NOT NULL,
        \`ALUNO_ID\` VARCHAR(64) NOT NULL,
        \`ALUNO_NOME\` VARCHAR(255) NOT NULL,
        \`ALUNO_MASP\` VARCHAR(64) DEFAULT NULL,
        \`PRESENTE\` TINYINT(1) NOT NULL DEFAULT 1,
        \`JUSTIFICATIVA_FALTA\` VARCHAR(300) DEFAULT NULL,
        \`NOTA_PROVA\` DECIMAL(8,2) DEFAULT NULL,
        \`APROVADO\` TINYINT(1) DEFAULT NULL,
        \`TIROS_LANCADOS_JSON\` TEXT DEFAULT NULL,
        \`OBSERVACAO\` VARCHAR(300) DEFAULT NULL,
        \`ATUALIZADO_POR_USER_ID\` VARCHAR(64) DEFAULT NULL,
        \`ATUALIZADO_POR_NOME\` VARCHAR(255) DEFAULT NULL,
        \`DATA_ATUALIZACAO\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`ID_REGISTRO\`),
        UNIQUE KEY \`uq_gc_aula_aluno\` (\`SESSAO_ID\`, \`ALUNO_ID\`),
        KEY \`idx_gc_aula_aluno_sessao\` (\`SESSAO_ID\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Migração segura caso as tabelas já existam sem as novas colunas JSON
    const [sessColRows]: any = await pool.query(
      `SELECT COUNT(*) as cnt FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'GESTAO_CURSOS_AULA_SESSOES' AND COLUMN_NAME = 'PROVA_TIROS_CONFIG_JSON'`
    );
    if (Number(sessColRows?.[0]?.cnt || 0) === 0) {
      await pool.query(
        'ALTER TABLE `GESTAO_CURSOS_AULA_SESSOES` ADD COLUMN `PROVA_TIROS_CONFIG_JSON` TEXT DEFAULT NULL AFTER `NOTA_MINIMA`'
      );
    }

    const [alunoColRows]: any = await pool.query(
      `SELECT COUNT(*) as cnt FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'GESTAO_CURSOS_AULA_ALUNOS' AND COLUMN_NAME = 'TIROS_LANCADOS_JSON'`
    );
    if (Number(alunoColRows?.[0]?.cnt || 0) === 0) {
      await pool.query(
        'ALTER TABLE `GESTAO_CURSOS_AULA_ALUNOS` ADD COLUMN `TIROS_LANCADOS_JSON` TEXT DEFAULT NULL AFTER `APROVADO`'
      );
    }

    const extraAlunoCols: Array<[string, string]> = [
      ['VERSAO', 'ALTER TABLE `GESTAO_CURSOS_AULA_ALUNOS` ADD COLUMN `VERSAO` INT NOT NULL DEFAULT 1 AFTER `OBSERVACAO`'],
      ['PRESENCA_POR_USER_ID', 'ALTER TABLE `GESTAO_CURSOS_AULA_ALUNOS` ADD COLUMN `PRESENCA_POR_USER_ID` VARCHAR(64) DEFAULT NULL AFTER `VERSAO`'],
      ['PRESENCA_POR_NOME', 'ALTER TABLE `GESTAO_CURSOS_AULA_ALUNOS` ADD COLUMN `PRESENCA_POR_NOME` VARCHAR(255) DEFAULT NULL AFTER `PRESENCA_POR_USER_ID`'],
      ['NOTA_POR_USER_ID', 'ALTER TABLE `GESTAO_CURSOS_AULA_ALUNOS` ADD COLUMN `NOTA_POR_USER_ID` VARCHAR(64) DEFAULT NULL AFTER `PRESENCA_POR_NOME`'],
      ['NOTA_POR_NOME', 'ALTER TABLE `GESTAO_CURSOS_AULA_ALUNOS` ADD COLUMN `NOTA_POR_NOME` VARCHAR(255) DEFAULT NULL AFTER `NOTA_POR_USER_ID`']
    ];
    for (const [colName, ddl] of extraAlunoCols) {
      const [cRows]: any = await pool.query(
        `SELECT COUNT(*) as cnt FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'GESTAO_CURSOS_AULA_ALUNOS' AND COLUMN_NAME = ?`,
        [colName]
      );
      if (Number(cRows?.[0]?.cnt || 0) === 0) {
        await pool.query(ddl);
      }
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`GESTAO_CURSOS_PERMUTAS\` (
        \`ID_PERMUTA\` VARCHAR(64) NOT NULL,
        \`PROTOCOLO\` VARCHAR(64) NOT NULL,
        \`TIPO_PERMUTA\` VARCHAR(32) NOT NULL DEFAULT 'PERMUTA',
        \`STATUS_PERMUTA\` VARCHAR(32) NOT NULL DEFAULT 'PENDENTE',
        \`CURSO_ID\` VARCHAR(64) DEFAULT NULL,
        \`CURSO_NOME\` VARCHAR(255) DEFAULT NULL,
        \`CURSO_MODULO\` VARCHAR(128) DEFAULT NULL,
        \`CURSO_ANO\` INT DEFAULT NULL,
        \`TURMA_ID\` VARCHAR(64) DEFAULT NULL,
        \`TURMA_CODIGO\` VARCHAR(128) NOT NULL,
        \`SIGLA_DISCIPLINA\` VARCHAR(64) DEFAULT NULL,
        \`DISCIPLINA_NOME\` VARCHAR(255) DEFAULT NULL,
        \`NUMERO_AULA\` INT NOT NULL DEFAULT 1,
        \`DATA_AULA\` DATE NOT NULL,
        \`SLOT_ID\` VARCHAR(32) DEFAULT NULL,
        \`HORARIO_INICIO\` VARCHAR(16) DEFAULT NULL,
        \`HORARIO_FIM\` VARCHAR(16) DEFAULT NULL,
        \`SALA_AULA\` VARCHAR(128) DEFAULT NULL,
        \`AULA_CHAVE\` VARCHAR(255) NOT NULL,
        \`SOLICITANTE_USER_ID\` VARCHAR(64) DEFAULT NULL,
        \`SOLICITANTE_NOME\` VARCHAR(255) NOT NULL,
        \`SOLICITANTE_MASP\` VARCHAR(32) DEFAULT NULL,
        \`SUBSTITUTO_USER_ID\` VARCHAR(64) DEFAULT NULL,
        \`SUBSTITUTO_NOME\` VARCHAR(255) NOT NULL,
        \`SUBSTITUTO_MASP\` VARCHAR(32) DEFAULT NULL,
        \`MOTIVO\` TEXT DEFAULT NULL,
        \`ASSINATURA_SOLICITANTE_HASH\` VARCHAR(64) DEFAULT NULL,
        \`ASSINATURA_SOLICITANTE_EM\` DATETIME DEFAULT NULL,
        \`ASSINATURA_SUBSTITUTO_HASH\` VARCHAR(64) DEFAULT NULL,
        \`ASSINATURA_SUBSTITUTO_EM\` DATETIME DEFAULT NULL,
        \`ASSINATURA_MEAF_USER_ID\` VARCHAR(64) DEFAULT NULL,
        \`ASSINATURA_MEAF_NOME\` VARCHAR(255) DEFAULT NULL,
        \`ASSINATURA_MEAF_MASP\` VARCHAR(32) DEFAULT NULL,
        \`ASSINATURA_MEAF_HASH\` VARCHAR(64) DEFAULT NULL,
        \`ASSINATURA_MEAF_EM\` DATETIME DEFAULT NULL,
        \`INDEFERIDA_POR_USER_ID\` VARCHAR(64) DEFAULT NULL,
        \`INDEFERIDA_POR_NOME\` VARCHAR(255) DEFAULT NULL,
        \`INDEFERIDA_MOTIVO\` TEXT DEFAULT NULL,
        \`INDEFERIDA_EM\` DATETIME DEFAULT NULL,
        \`CRIADO_EM\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`ATUALIZADO_EM\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`ID_PERMUTA\`),
        KEY \`idx_gc_perm_status\` (\`STATUS_PERMUTA\`),
        KEY \`idx_gc_perm_curso\` (\`CURSO_ID\`),
        KEY \`idx_gc_perm_data\` (\`DATA_AULA\`),
        KEY \`idx_gc_perm_solic\` (\`SOLICITANTE_USER_ID\`),
        KEY \`idx_gc_perm_subst\` (\`SUBSTITUTO_USER_ID\`),
        KEY \`idx_gc_perm_chave\` (\`AULA_CHAVE\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const permutaExtraCols: Array<[string, string]> = [
      [
        'POSTO_SOLICITANTE',
        "ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `POSTO_SOLICITANTE` VARCHAR(4) DEFAULT '03' AFTER `SOLICITANTE_MASP`"
      ],
      [
        'MODO_SUBSTITUICAO_01',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `MODO_SUBSTITUICAO_01` VARCHAR(32) DEFAULT NULL AFTER `POSTO_SOLICITANTE`'
      ],
      [
        'PROFESSOR_02_PROMOVIDO_USER_ID',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `PROFESSOR_02_PROMOVIDO_USER_ID` VARCHAR(64) DEFAULT NULL AFTER `MODO_SUBSTITUICAO_01`'
      ],
      [
        'PROFESSOR_02_PROMOVIDO_NOME',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `PROFESSOR_02_PROMOVIDO_NOME` VARCHAR(255) DEFAULT NULL AFTER `PROFESSOR_02_PROMOVIDO_USER_ID`'
      ],
      [
        'POSTO_SUBSTITUTO',
        "ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `POSTO_SUBSTITUTO` VARCHAR(4) DEFAULT '03' AFTER `SUBSTITUTO_MASP`"
      ],
      [
        'TIPO_CURSO',
        "ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `TIPO_CURSO` VARCHAR(24) NOT NULL DEFAULT 'FORMACAO' AFTER `TIPO_PERMUTA`"
      ],
      [
        'DEPARTAMENTO_ID',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `DEPARTAMENTO_ID` VARCHAR(64) DEFAULT NULL AFTER `CURSO_ANO`'
      ],
      [
        'DEPARTAMENTO_NOME',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `DEPARTAMENTO_NOME` VARCHAR(255) DEFAULT NULL AFTER `DEPARTAMENTO_ID`'
      ],
      [
        'PERIODO_AULA',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `PERIODO_AULA` VARCHAR(32) DEFAULT NULL AFTER `HORARIO_FIM`'
      ],
      [
        'TIPO_DEFERIMENTO',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `TIPO_DEFERIMENTO` VARCHAR(40) DEFAULT NULL AFTER `ASSINATURA_MEAF_EM`'
      ],
      [
        'DEFERIDA_INTEMPESTIVIDADE',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `DEFERIDA_INTEMPESTIVIDADE` TINYINT(1) NOT NULL DEFAULT 0 AFTER `TIPO_DEFERIMENTO`'
      ],
      [
        'DEVOLVIDA_POR_USER_ID',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `DEVOLVIDA_POR_USER_ID` VARCHAR(64) DEFAULT NULL AFTER `DEFERIDA_INTEMPESTIVIDADE`'
      ],
      [
        'DEVOLVIDA_POR_NOME',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `DEVOLVIDA_POR_NOME` VARCHAR(255) DEFAULT NULL AFTER `DEVOLVIDA_POR_USER_ID`'
      ],
      [
        'DEVOLVIDA_MOTIVO',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `DEVOLVIDA_MOTIVO` VARCHAR(250) DEFAULT NULL AFTER `DEVOLVIDA_POR_NOME`'
      ],
      [
        'DEVOLVIDA_EM',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `DEVOLVIDA_EM` DATETIME DEFAULT NULL AFTER `DEVOLVIDA_MOTIVO`'
      ],
      [
        'CORRIGIDA_POR_USER_ID',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `CORRIGIDA_POR_USER_ID` VARCHAR(64) DEFAULT NULL AFTER `DEVOLVIDA_EM`'
      ],
      [
        'CORRIGIDA_POR_NOME',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `CORRIGIDA_POR_NOME` VARCHAR(255) DEFAULT NULL AFTER `CORRIGIDA_POR_USER_ID`'
      ],
      [
        'CORRIGIDA_EM',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `CORRIGIDA_EM` DATETIME DEFAULT NULL AFTER `CORRIGIDA_POR_NOME`'
      ],
      [
        'EXCLUIDA_POR_USER_ID',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `EXCLUIDA_POR_USER_ID` VARCHAR(64) DEFAULT NULL AFTER `CORRIGIDA_EM`'
      ],
      [
        'EXCLUIDA_POR_NOME',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `EXCLUIDA_POR_NOME` VARCHAR(255) DEFAULT NULL AFTER `EXCLUIDA_POR_USER_ID`'
      ],
      [
        'EXCLUIDA_EM',
        'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD COLUMN `EXCLUIDA_EM` DATETIME DEFAULT NULL AFTER `EXCLUIDA_POR_NOME`'
      ]
    ];
    for (const [colName, ddl] of permutaExtraCols) {
      const [colRows]: any = await pool.query(
        `SELECT COUNT(*) as cnt FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'GESTAO_CURSOS_PERMUTAS' AND COLUMN_NAME = ?`,
        [colName]
      );
      if (Number(colRows?.[0]?.cnt || 0) === 0) {
        await pool.query(ddl);
      }
    }

    const permutaExtraIndexes: Array<[string, string]> = [
      ['idx_gc_perm_tipo_curso', 'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD KEY `idx_gc_perm_tipo_curso` (`TIPO_CURSO`)'],
      ['idx_gc_perm_dept', 'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD KEY `idx_gc_perm_dept` (`DEPARTAMENTO_ID`)'],
      ['idx_gc_perm_intemp', 'ALTER TABLE `GESTAO_CURSOS_PERMUTAS` ADD KEY `idx_gc_perm_intemp` (`DEFERIDA_INTEMPESTIVIDADE`)']
    ];
    for (const [idxName, ddl] of permutaExtraIndexes) {
      try {
        const [idxRows]: any = await pool.query(
          `SELECT COUNT(*) as cnt FROM INFORMATION_SCHEMA.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'GESTAO_CURSOS_PERMUTAS' AND INDEX_NAME = ?`,
          [idxName]
        );
        if (Number(idxRows?.[0]?.cnt || 0) === 0) {
          await pool.query(ddl);
        }
      } catch {}
    }

    // Garantir coluna NIVEL_PROFESSOR_USUARIOS na tabela USUARIOS com padrão 03
    try {
      const [nivelCol]: any = await pool.query(
        `SELECT COUNT(*) as cnt FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'USUARIOS' AND COLUMN_NAME = 'NIVEL_PROFESSOR_USUARIOS'`
      );
      if (Number(nivelCol?.[0]?.cnt || 0) === 0) {
        await pool.query(
          "ALTER TABLE `USUARIOS` ADD COLUMN `NIVEL_PROFESSOR_USUARIOS` VARCHAR(4) NOT NULL DEFAULT '03' AFTER `DISCIPLINA_PROFESSOR_USUARIOS`"
        );
        await pool.query(
          "UPDATE USUARIOS SET NIVEL_PROFESSOR_USUARIOS = '03' WHERE EH_PROFESSOR_USUARIOS = 1 AND (NIVEL_PROFESSOR_USUARIOS IS NULL OR TRIM(NIVEL_PROFESSOR_USUARIOS) = '')"
        );
      }
    } catch {}

    schemaEnsured = true;
  } catch (err) {
    console.warn('[Gestão de Cursos] Aviso ao garantir schema:', err);
  }
}

interface VerifiedDbUser {
  id: string;
  name: string;
  masp: string;
  role: string;
  roles?: string[];
  departmentId: string;
  unitId: string;
  unitName: string;
  isCourseCoordinator: boolean;
  isTeacher: boolean;
  teacherSubject: string;
  teacherLevel: '01' | '02' | '03' | '04';
  passwordHash: string;
}

function normalizeTeacherLevelGc(v?: unknown): '01' | '02' | '03' | '04' {
  const clean = String(v ?? '').trim().padStart(2, '0');
  if (clean === '01' || clean === '02' || clean === '03' || clean === '04') {
    return clean;
  }
  return '03';
}

function canLevelAssumePostGc(candidateLevel: string, targetPost: string): boolean {
  return Number(normalizeTeacherLevelGc(candidateLevel)) <= Number(normalizeTeacherLevelGc(targetPost));
}

function normalizeSubjectCodeServer(v?: string | null): string {
  const s = String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  if (s === 'MEAF' || /\bMEAF\b/.test(s) || s.includes('MANEJO E EMPREGO DE ARMAS') || s.includes('ARMAMENTO E TIRO')) {
    return 'MEAF';
  }
  if (s === 'TAP' || /\bTAP\b/.test(s) || s.includes('TECNICAS DE ABORDAGEM') || s.includes('ABORDAGEM POLICIAL')) {
    return 'TAP';
  }
  if (s === 'DP' || /\bDP\b/.test(s) || s.includes('DEFESA PESSOAL')) {
    return 'DP';
  }
  return s;
}

function derivePeriodoAulaServer(horarioInicio?: string | null, explicit?: string | null): 'Manhã' | 'Tarde' | 'Noite' {
  const cleanExp = String(explicit || '').trim().toLowerCase();
  if (cleanExp.includes('manh') || cleanExp.includes('matut')) return 'Manhã';
  if (cleanExp.includes('tard') || cleanExp.includes('vesp')) return 'Tarde';
  if (cleanExp.includes('noit') || cleanExp.includes('notur')) return 'Noite';
  const hMatch = String(horarioInicio || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (hMatch) {
    const hh = Number(hMatch[1]);
    if (hh >= 18) return 'Noite';
    if (hh >= 12) return 'Tarde';
    return 'Manhã';
  }
  return 'Manhã';
}

function getBrazilNowDateTimeKey(): string {
  try {
    const formatted = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(new Date());
    // sv-SE returns "YYYY-MM-DD HH:mm"
    return formatted.replace('T', ' ').slice(0, 16);
  } catch {
    const now = new Date(Date.now() - 3 * 60 * 60 * 1000);
    return now.toISOString().replace('T', ' ').slice(0, 16);
  }
}

function isPermutaManagerRole(user?: VerifiedDbUser | null): boolean {
  if (!user) return false;
  const tokens = String(user.role || '')
    .split(/[,;|/]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  return tokens.some(
    (r) => r === 'Armeiro' || r === 'Administrador' || r === 'Administrativo' || r === 'Geral'
  );
}

async function processIntempestivePermutas(pool: any): Promise<number> {
  try {
    const nowBr = getBrazilNowDateTimeKey(); // YYYY-MM-DD HH:mm
    const [pendingRows]: any = await pool.query(
      `SELECT ID_PERMUTA, DATA_AULA, HORARIO_INICIO
       FROM GESTAO_CURSOS_PERMUTAS
       WHERE STATUS_PERMUTA = 'PENDENTE'`
    );
    if (!Array.isArray(pendingRows) || pendingRows.length === 0) return 0;

    const expiredIds: string[] = [];
    for (const row of pendingRows) {
      const isoDate = normalizeIsoDateOnly(row.DATA_AULA);
      if (!isoDate) continue;
      const hRaw = String(row.HORARIO_INICIO || '08:00').trim();
      const hMatch = hRaw.match(/^(\d{1,2}):(\d{2})/);
      const hhmm = hMatch ? `${hMatch[1].padStart(2, '0')}:${hMatch[2]}` : '08:00';
      const lessonStartKey = `${isoDate} ${hhmm}`;
      if (lessonStartKey <= nowBr) {
        expiredIds.push(String(row.ID_PERMUTA));
      }
    }

    if (expiredIds.length === 0) return 0;

    const placeholders = expiredIds.map(() => '?').join(', ');
    await pool.query(
      `UPDATE GESTAO_CURSOS_PERMUTAS
       SET STATUS_PERMUTA = 'DEFERIDA',
           DEFERIDA_INTEMPESTIVIDADE = 1,
           TIPO_DEFERIMENTO = 'INTEMPESTIVIDADE_RECUSA'
       WHERE STATUS_PERMUTA = 'PENDENTE' AND ID_PERMUTA IN (${placeholders})`,
      expiredIds
    );
    return expiredIds.length;
  } catch (err) {
    console.warn('[Permutas] Erro ao processar deferimento por intempestividade:', err);
    return 0;
  }
}

function hydratePermutaRow(r: any) {
  const tipoCursoRaw = String(r.TIPO_CURSO || 'FORMACAO').trim().toUpperCase();
  const tipoCurso: 'FORMACAO' | 'ITINERANTE' = tipoCursoRaw === 'ITINERANTE' ? 'ITINERANTE' : 'FORMACAO';
  const rawStatus = String(r.STATUS_PERMUTA || 'PENDENTE').trim().toUpperCase();
  const status = (
    rawStatus === 'DEFERIDA' || rawStatus === 'INDEFERIDA' || rawStatus === 'DEVOLVIDA_CORRECAO'
      ? rawStatus
      : 'PENDENTE'
  ) as 'PENDENTE' | 'DEFERIDA' | 'INDEFERIDA' | 'DEVOLVIDA_CORRECAO';
  const deferidaIntempestividade = Number(r.DEFERIDA_INTEMPESTIVIDADE || 0) === 1;
  const tipoDefRaw = r.TIPO_DEFERIMENTO ? String(r.TIPO_DEFERIMENTO).trim().toUpperCase() : null;
  const tipoDeferimento =
    tipoDefRaw === 'CIENTE_CHEFIA' || tipoDefRaw === 'INTEMPESTIVIDADE_RECUSA' || tipoDefRaw === 'TROCA_AULA'
      ? (tipoDefRaw as 'CIENTE_CHEFIA' | 'INTEMPESTIVIDADE_RECUSA' | 'TROCA_AULA')
      : status === 'DEFERIDA'
      ? deferidaIntempestividade
        ? 'INTEMPESTIVIDADE_RECUSA'
        : String(r.TIPO_PERMUTA || '') === 'TROCA_AULA'
        ? 'TROCA_AULA'
        : 'CIENTE_CHEFIA'
      : null;

  return {
    id: String(r.ID_PERMUTA),
    protocolo: String(r.PROTOCOLO || ''),
    tipo: String(r.TIPO_PERMUTA || 'PERMUTA') as 'PERMUTA' | 'TROCA_AULA',
    tipoCurso,
    status,
    cursoId: r.CURSO_ID ? String(r.CURSO_ID) : null,
    cursoNome: r.CURSO_NOME ? String(r.CURSO_NOME) : null,
    cursoModulo: r.CURSO_MODULO ? String(r.CURSO_MODULO) : null,
    cursoAno: r.CURSO_ANO !== null && r.CURSO_ANO !== undefined ? Number(r.CURSO_ANO) : null,
    departamentoId: r.DEPARTAMENTO_ID ? String(r.DEPARTAMENTO_ID) : null,
    departamentoNome: r.DEPARTAMENTO_NOME ? String(r.DEPARTAMENTO_NOME) : null,
    turmaId: r.TURMA_ID ? String(r.TURMA_ID) : null,
    turmaCodigo: String(r.TURMA_CODIGO || ''),
    siglaDisciplina: r.SIGLA_DISCIPLINA ? String(r.SIGLA_DISCIPLINA) : null,
    disciplinaNome: r.DISCIPLINA_NOME ? String(r.DISCIPLINA_NOME) : null,
    numeroAula: Number(r.NUMERO_AULA || 1),
    dataAula: normalizeIsoDateOnly(r.DATA_AULA),
    slotId: r.SLOT_ID ? String(r.SLOT_ID) : null,
    horarioInicio: r.HORARIO_INICIO ? String(r.HORARIO_INICIO) : null,
    horarioFim: r.HORARIO_FIM ? String(r.HORARIO_FIM) : null,
    periodoAula: derivePeriodoAulaServer(r.HORARIO_INICIO ? String(r.HORARIO_INICIO) : null, r.PERIODO_AULA ? String(r.PERIODO_AULA) : null),
    salaAula: r.SALA_AULA ? String(r.SALA_AULA) : null,
    aulaChave: String(r.AULA_CHAVE || ''),
    solicitanteUserId: r.SOLICITANTE_USER_ID ? String(r.SOLICITANTE_USER_ID) : null,
    solicitanteNome: String(r.SOLICITANTE_NOME || ''),
    solicitanteMasp: r.SOLICITANTE_MASP ? String(r.SOLICITANTE_MASP) : null,
    postoSolicitante: r.POSTO_SOLICITANTE ? normalizeTeacherLevelGc(r.POSTO_SOLICITANTE) : null,
    modoSubstituicao01:
      r.MODO_SUBSTITUICAO_01 === 'SUBSTITUIR_01' || r.MODO_SUBSTITUICAO_01 === 'PROMOVER_02'
        ? (r.MODO_SUBSTITUICAO_01 as 'SUBSTITUIR_01' | 'PROMOVER_02')
        : null,
    professor02PromovidoUserId: r.PROFESSOR_02_PROMOVIDO_USER_ID ? String(r.PROFESSOR_02_PROMOVIDO_USER_ID) : null,
    professor02PromovidoNome: r.PROFESSOR_02_PROMOVIDO_NOME ? String(r.PROFESSOR_02_PROMOVIDO_NOME) : null,
    substitutoUserId: r.SUBSTITUTO_USER_ID ? String(r.SUBSTITUTO_USER_ID) : null,
    substitutoNome: String(r.SUBSTITUTO_NOME || ''),
    substitutoMasp: r.SUBSTITUTO_MASP ? String(r.SUBSTITUTO_MASP) : null,
    postoSubstituto: r.POSTO_SUBSTITUTO ? normalizeTeacherLevelGc(r.POSTO_SUBSTITUTO) : null,
    motivo: r.MOTIVO ? String(r.MOTIVO) : null,
    assinaturaSolicitanteHash: r.ASSINATURA_SOLICITANTE_HASH ? String(r.ASSINATURA_SOLICITANTE_HASH) : null,
    assinaturaSolicitanteEm: r.ASSINATURA_SOLICITANTE_EM ? new Date(r.ASSINATURA_SOLICITANTE_EM).toISOString() : null,
    assinaturaSubstitutoHash: r.ASSINATURA_SUBSTITUTO_HASH ? String(r.ASSINATURA_SUBSTITUTO_HASH) : null,
    assinaturaSubstitutoEm: r.ASSINATURA_SUBSTITUTO_EM ? new Date(r.ASSINATURA_SUBSTITUTO_EM).toISOString() : null,
    assinaturaMeafUserId: r.ASSINATURA_MEAF_USER_ID ? String(r.ASSINATURA_MEAF_USER_ID) : null,
    assinaturaMeafNome: r.ASSINATURA_MEAF_NOME ? String(r.ASSINATURA_MEAF_NOME) : null,
    assinaturaMeafMasp: r.ASSINATURA_MEAF_MASP ? String(r.ASSINATURA_MEAF_MASP) : null,
    assinaturaMeafHash: r.ASSINATURA_MEAF_HASH ? String(r.ASSINATURA_MEAF_HASH) : null,
    assinaturaMeafEm: r.ASSINATURA_MEAF_EM ? new Date(r.ASSINATURA_MEAF_EM).toISOString() : null,
    tipoDeferimento,
    deferidaIntempestividade,
    devolvidaPorUserId: r.DEVOLVIDA_POR_USER_ID ? String(r.DEVOLVIDA_POR_USER_ID) : null,
    devolvidaPorNome: r.DEVOLVIDA_POR_NOME ? String(r.DEVOLVIDA_POR_NOME) : null,
    devolvidaMotivo: r.DEVOLVIDA_MOTIVO ? String(r.DEVOLVIDA_MOTIVO) : null,
    devolvidaEm: r.DEVOLVIDA_EM ? new Date(r.DEVOLVIDA_EM).toISOString() : null,
    corrigidaPorUserId: r.CORRIGIDA_POR_USER_ID ? String(r.CORRIGIDA_POR_USER_ID) : null,
    corrigidaPorNome: r.CORRIGIDA_POR_NOME ? String(r.CORRIGIDA_POR_NOME) : null,
    corrigidaEm: r.CORRIGIDA_EM ? new Date(r.CORRIGIDA_EM).toISOString() : null,
    excluidaPorUserId: r.EXCLUIDA_POR_USER_ID ? String(r.EXCLUIDA_POR_USER_ID) : null,
    excluidaPorNome: r.EXCLUIDA_POR_NOME ? String(r.EXCLUIDA_POR_NOME) : null,
    excluidaEm: r.EXCLUIDA_EM ? new Date(r.EXCLUIDA_EM).toISOString() : null,
    indeferidaPorUserId: r.INDEFERIDA_POR_USER_ID ? String(r.INDEFERIDA_POR_USER_ID) : null,
    indeferidaPorNome: r.INDEFERIDA_POR_NOME ? String(r.INDEFERIDA_POR_NOME) : null,
    indeferidaMotivo: r.INDEFERIDA_MOTIVO ? String(r.INDEFERIDA_MOTIVO) : null,
    indeferidaEm: r.INDEFERIDA_EM ? new Date(r.INDEFERIDA_EM).toISOString() : null,
    criadoEm: r.CRIADO_EM ? new Date(r.CRIADO_EM).toISOString() : new Date().toISOString(),
    atualizadoEm: r.ATUALIZADO_EM ? new Date(r.ATUALIZADO_EM).toISOString() : null
  };
}

async function resolveCourseModuloAndAno(
  conn: any,
  cursoId?: string | null,
  cursoNome?: string | null,
  dataAula?: string | null,
  providedModulo?: string | null,
  providedAno?: number | string | null
): Promise<{ modulo: string | null; ano: number | null; cursoNomeResolved: string | null }> {
  let modulo = String(providedModulo || '').trim() || null;
  let cursoNomeResolved = String(cursoNome || '').trim() || null;
  let ano: number | null = null;
  const parsedProvidedAno = Number(providedAno);
  if (Number.isFinite(parsedProvidedAno) && parsedProvidedAno >= 2000 && parsedProvidedAno <= 2100) {
    ano = Math.trunc(parsedProvidedAno);
  }
  if (cursoId && (!modulo || !ano || !cursoNomeResolved)) {
    try {
      const [cRows]: any = await conn.query(
        'SELECT NOME_CURSO, MODULO_CURSO, DATA_INICIO_CURSO FROM CURSOS_ACADEPOL WHERE ID_CURSO = ? LIMIT 1',
        [cursoId]
      );
      if (cRows && cRows.length > 0) {
        if (!cursoNomeResolved && cRows[0].NOME_CURSO) cursoNomeResolved = String(cRows[0].NOME_CURSO).trim();
        if (!modulo && cRows[0].MODULO_CURSO) modulo = String(cRows[0].MODULO_CURSO).trim();
        if (!ano && cRows[0].DATA_INICIO_CURSO) {
          const iso = normalizeIsoDateOnly(cRows[0].DATA_INICIO_CURSO);
          if (iso) ano = Number(iso.slice(0, 4));
        }
      }
    } catch {
      // ignore if table differs
    }
  }
  if (!ano && dataAula) {
    const iso = normalizeIsoDateOnly(dataAula);
    if (iso) ano = Number(iso.slice(0, 4));
  }
  return { modulo, ano, cursoNomeResolved };
}

async function recordLessonTeacherSwapsInPermutas(
  conn: any,
  params: {
    aulaChave: string;
    cursoId?: string | null;
    cursoNome?: string | null;
    cursoModulo?: string | null;
    cursoAno?: number | null;
    turmaId?: string | null;
    turmaCodigo: string;
    siglaDisciplina?: string | null;
    disciplinaNome?: string | null;
    numeroAula: number;
    dataAula: string;
    slotId?: string | null;
    horarioInicio?: string | null;
    horarioFim?: string | null;
    salaAula?: string | null;
    actorUser: VerifiedDbUser;
    previousNames: string[];
    confirmedNames: string[];
    explicitRemovedName?: string | null;
    explicitAddedUser?: { id: string; name: string; masp?: string | null } | null;
  }
): Promise<void> {
  const normN = (v?: string | null) =>
    String(v || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/\s+/g, ' ')
      .trim();

  const prevClean = params.previousNames.map((n) => String(n || '').trim()).filter(Boolean);
  const confClean = params.confirmedNames.map((n) => String(n || '').trim()).filter(Boolean);
  const prevSet = new Set(prevClean.map(normN));
  const confSet = new Set(confClean.map(normN));

  const pairs: Array<{ fromName: string; toName: string; toUserId?: string | null; toMasp?: string | null }> = [];

  if (params.explicitAddedUser && params.explicitRemovedName) {
    const fNorm = normN(params.explicitRemovedName);
    const tNorm = normN(params.explicitAddedUser.name);
    if (fNorm && tNorm && fNorm !== tNorm) {
      pairs.push({
        fromName: params.explicitRemovedName.trim(),
        toName: params.explicitAddedUser.name.trim(),
        toUserId: params.explicitAddedUser.id,
        toMasp: params.explicitAddedUser.masp || null
      });
    }
  } else {
    const removed = prevClean.filter((n) => !confSet.has(normN(n)));
    const added = confClean.filter((n) => !prevSet.has(normN(n)));
    const pairCount = Math.max(removed.length, added.length);
    for (let i = 0; i < pairCount; i++) {
      const fromName = removed[i] || '';
      const toName = added[i] || '';
      if (!fromName && !toName) continue;
      if (fromName && toName && normN(fromName) === normN(toName)) continue;
      if (toName) {
        pairs.push({
          fromName: fromName || 'Equipe Prevista',
          toName
        });
      }
    }
  }

  if (pairs.length === 0) return;

  const { modulo, ano, cursoNomeResolved } = await resolveCourseModuloAndAno(
    conn,
    params.cursoId,
    params.cursoNome,
    params.dataAula,
    params.cursoModulo,
    params.cursoAno
  );

  // Carrega usuários para mapear IDs e MASPs pelos nomes
  const [allURows]: any = await conn.query(
    'SELECT ID_USUARIOS as id, NOME_USUARIOS as name, MASP_USUARIOS as masp FROM USUARIOS'
  );
  const userByNormName = new Map<string, { id: string; name: string; masp: string }>();
  for (const ur of allURows || []) {
    const k = normN(ur.name);
    if (k) userByNormName.set(k, { id: String(ur.id), name: String(ur.name), masp: String(ur.masp || '') });
  }

  const nowIso = new Date().toISOString();

  for (const p of pairs) {
    const fromUser = userByNormName.get(normN(p.fromName)) || null;
    const toUser = p.toUserId
      ? { id: p.toUserId, name: p.toName, masp: p.toMasp || '' }
      : userByNormName.get(normN(p.toName)) || null;

    // Evita duplicar exatamente o mesmo par de troca na mesma aula
    const [dupRows]: any = await conn.query(
      `SELECT ID_PERMUTA FROM GESTAO_CURSOS_PERMUTAS
       WHERE AULA_CHAVE = ? AND TIPO_PERMUTA = 'TROCA_AULA'
         AND UPPER(SOLICITANTE_NOME) = UPPER(?) AND UPPER(SUBSTITUTO_NOME) = UPPER(?)
       LIMIT 1`,
      [params.aulaChave, fromUser?.name || p.fromName, toUser?.name || p.toName]
    );
    if (dupRows && dupRows.length > 0) continue;

    const permId = `gcp-${crypto.randomUUID()}`;
    const protocolo = `TR-${new Date().getFullYear()}-${String(Math.floor(100000 + Math.random() * 900000))}`;
    const sigHash = makeSignatureHash(
      protocolo,
      params.actorUser.id,
      params.actorUser.masp || '',
      'TROCA_AULA',
      nowIso
    );

    await conn.query(
      `INSERT INTO GESTAO_CURSOS_PERMUTAS (
        ID_PERMUTA, PROTOCOLO, TIPO_PERMUTA, STATUS_PERMUTA,
        CURSO_ID, CURSO_NOME, CURSO_MODULO, CURSO_ANO,
        TURMA_ID, TURMA_CODIGO, SIGLA_DISCIPLINA, DISCIPLINA_NOME,
        NUMERO_AULA, DATA_AULA, SLOT_ID, HORARIO_INICIO, HORARIO_FIM, SALA_AULA, AULA_CHAVE,
        SOLICITANTE_USER_ID, SOLICITANTE_NOME, SOLICITANTE_MASP,
        SUBSTITUTO_USER_ID, SUBSTITUTO_NOME, SUBSTITUTO_MASP,
        MOTIVO, ASSINATURA_SOLICITANTE_HASH, ASSINATURA_SOLICITANTE_EM,
        ASSINATURA_SUBSTITUTO_HASH, ASSINATURA_SUBSTITUTO_EM
      ) VALUES (?, ?, 'TROCA_AULA', 'DEFERIDA', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, ?, CURRENT_TIMESTAMP)`,
      [
        permId,
        protocolo,
        params.cursoId || null,
        cursoNomeResolved || null,
        modulo || null,
        ano || null,
        params.turmaId || null,
        params.turmaCodigo,
        params.siglaDisciplina || null,
        params.disciplinaNome || params.siglaDisciplina || null,
        params.numeroAula,
        params.dataAula,
        params.slotId || null,
        params.horarioInicio || null,
        params.horarioFim || null,
        params.salaAula || null,
        params.aulaChave,
        fromUser?.id || null,
        (fromUser?.name || p.fromName).slice(0, 255),
        fromUser?.masp || null,
        toUser?.id || null,
        (toUser?.name || p.toName).slice(0, 255),
        toUser?.masp || null,
        `Substituição pontual em "Confirmar Professores" registrada por ${params.actorUser.name} (sem alteração de equipe).`,
        sigHash,
        sigHash
      ]
    );
  }
}

async function fetchDbUser(pool: any, identifier: { id?: string; masp?: string }): Promise<VerifiedDbUser | null> {
  const cleanId = String(identifier.id || '').trim();
  const cleanMasp = String(identifier.masp || '').replace(/\D/g, '').trim();
  if (!cleanId && !cleanMasp) return null;

  const whereClause = cleanId ? 'u.ID_USUARIOS = ?' : 'u.MASP_USUARIOS = ?';
  const param = cleanId || cleanMasp;

  let rows: any;
  try {
    [rows] = await pool.query(
      `SELECT
         u.ID_USUARIOS as id,
         u.NOME_USUARIOS as name,
         u.MASP_USUARIOS as masp,
         u.PERFIL_USUARIOS as role,
         u.ROLES_USUARIOS as rolesJson,
         u.DEPARTAMENTO_ID_USUARIOS as departmentId,
         u.UNIDADE_ID_USUARIOS as unitId,
         u.COORDENACAO_CURSO_USUARIOS as isCourseCoordinator,
         u.EH_PROFESSOR_USUARIOS as isTeacher,
         u.DISCIPLINA_PROFESSOR_USUARIOS as teacherSubject,
         u.NIVEL_PROFESSOR_USUARIOS as teacherLevel,
         u.SENHA_USUARIOS as passwordHash,
         un.NOME_UNIDADES as unitName
       FROM USUARIOS u
       LEFT JOIN UNIDADES un ON un.ID_UNIDADES = u.UNIDADE_ID_USUARIOS
       WHERE ${whereClause}
       LIMIT 1`,
      [param]
    );
  } catch {
    [rows] = await pool.query(
      `SELECT
         u.ID_USUARIOS as id,
         u.NOME_USUARIOS as name,
         u.MASP_USUARIOS as masp,
         u.PERFIL_USUARIOS as role,
         u.DEPARTAMENTO_ID_USUARIOS as departmentId,
         u.UNIDADE_ID_USUARIOS as unitId,
         u.COORDENACAO_CURSO_USUARIOS as isCourseCoordinator,
         u.EH_PROFESSOR_USUARIOS as isTeacher,
         u.DISCIPLINA_PROFESSOR_USUARIOS as teacherSubject,
         '03' as teacherLevel,
         u.SENHA_USUARIOS as passwordHash,
         un.NOME_UNIDADES as unitName
       FROM USUARIOS u
       LEFT JOIN UNIDADES un ON un.ID_UNIDADES = u.UNIDADE_ID_USUARIOS
       WHERE ${whereClause}
       LIMIT 1`,
      [param]
    );
  }

  if (!rows || rows.length === 0) return null;
  const r = rows[0];
  let parsedRoles: string[] = [];
  if (r.rolesJson) {
    try {
      const parsed = typeof r.rolesJson === 'string' ? JSON.parse(r.rolesJson) : r.rolesJson;
      if (Array.isArray(parsed)) {
        parsedRoles = parsed.map((x: unknown) => String(x || '').trim()).filter(Boolean);
      }
    } catch {
      parsedRoles = String(r.rolesJson).split(',').map((s: string) => s.trim()).filter(Boolean);
    }
  }
  return {
    id: String(r.id),
    name: String(r.name || ''),
    masp: String(r.masp || ''),
    role: String(r.role || 'Policial'),
    roles: parsedRoles,
    departmentId: String(r.departmentId || ''),
    unitId: String(r.unitId || ''),
    unitName: String(r.unitName || ''),
    isCourseCoordinator: Boolean(r.isCourseCoordinator),
    isTeacher: Boolean(r.isTeacher),
    teacherSubject: String(r.teacherSubject || ''),
    teacherLevel: normalizeTeacherLevelGc(r.teacherLevel),
    passwordHash: String(r.passwordHash || '')
  };
}

function checkUserPassword(
  dbUser: VerifiedDbUser,
  plainPassword: string,
  hashPassword: (s: string) => string
): boolean {
  const cleanPass = String(plainPassword || '').trim();
  if (!cleanPass) return false;
  const cleanMasp = String(dbUser.masp || '').replace(/\D/g, '');
  const hashedInput = hashPassword(cleanPass);
  const legacyHash = crypto.createHash('sha256').update(cleanPass).digest('hex');
  const isHashMatch = dbUser.passwordHash === hashedInput;
  const isLegacyMatch = Boolean(dbUser.passwordHash) && dbUser.passwordHash === legacyHash;
  const isPlainMatch = dbUser.passwordHash === cleanPass;
  const isKnownPlaceholder =
    dbUser.passwordHash === '65d9fcbd6574ef2712c78de67904c8ed715eb4301e999389ad6ff2dfdf1f3700';
  const isDefaultFallback =
    isKnownPlaceholder && (cleanPass === '123456' || (cleanMasp && cleanPass === cleanMasp));
  return isHashMatch || isLegacyMatch || isPlainMatch || Boolean(isDefaultFallback);
}

function makeSignatureHash(protocolo: string, userId: string, masp: string, roleLabel: string, isoTs: string): string {
  return crypto
    .createHash('sha256')
    .update(`${protocolo}|${userId}|${masp}|${roleLabel}|${isoTs}`)
    .digest('hex')
    .slice(0, 32)
    .toUpperCase();
}

function isUnrestrictedAdminDbUser(dbUser: VerifiedDbUser): boolean {
  const allRoles = [dbUser.role, ...(dbUser.roles || [])]
    .map((r) => String(r || '').trim().toLowerCase());
  return (
    allRoles.includes('administrador') ||
    allRoles.includes('administrativo') ||
    allRoles.includes('super administrador') ||
    allRoles.includes('geral')
  );
}

function isAcadepolArmeiroDbUser(dbUser: VerifiedDbUser): boolean {
  const allRoles = [dbUser.role, ...(dbUser.roles || [])]
    .map((r) => String(r || '').trim().toLowerCase());
  const isArmeiro = allRoles.includes('armeiro');
  const deptNorm = String(dbUser.departmentId || '').trim().toUpperCase();
  const unitNorm = String(dbUser.unitId || '').trim().toUpperCase();
  return isArmeiro && (deptNorm === 'DEPT-ACAD' || deptNorm.includes('ACADEPOL') || unitNorm.includes('ACAD') || isMeafUnitNameOrId(dbUser.unitId, dbUser.unitName));
}

async function verifyMeafCoordinator(pool: any, actor: any): Promise<VerifiedDbUser | null> {
  if (!actor) return null;
  const dbUser = await fetchDbUser(pool, { id: actor.id, masp: actor.masp });
  if (!dbUser) return null;
  if (isUnrestrictedAdminDbUser(dbUser) || isAcadepolArmeiroDbUser(dbUser)) return dbUser;
  if (!dbUser.isCourseCoordinator) return null;
  if (!isMeafUnitNameOrId(dbUser.unitId, dbUser.unitName)) return null;
  return dbUser;
}

async function verifyMeafMember(pool: any, actor: any): Promise<VerifiedDbUser | null> {
  if (!actor) return null;
  const dbUser = await fetchDbUser(pool, { id: actor.id, masp: actor.masp });
  if (!dbUser) return null;
  if (isUnrestrictedAdminDbUser(dbUser) || isAcadepolArmeiroDbUser(dbUser)) return dbUser;
  if (!isMeafUnitNameOrId(dbUser.unitId, dbUser.unitName)) return null;
  return dbUser;
}

const ALLOWED_DEFEITOS_PANE = new Set<string>([
  'Ejeção',
  'Extração',
  'Percussão',
  'Parada de Cano',
  'Desconhecido',
  'Outros'
]);

async function ensureProvisorioCftpVault(
  connection: any,
  meafUnitId: string,
  meafDeptId: string | null
): Promise<{ id: string; code: string }> {
  const [rows]: any = await connection.query(
    `SELECT ID_COFRES as id, CODIGO_COFRES as code
     FROM COFRES
     WHERE UNIDADE_ID_COFRES = ?
       AND (UPPER(TRIM(CODIGO_COFRES)) = 'PROVISÓRIO CFTP' OR UPPER(TRIM(CODIGO_COFRES)) = 'PROVISORIO CFTP')
     LIMIT 1`,
    [meafUnitId]
  );
  if (rows && rows.length > 0) {
    return { id: String(rows[0].id), code: String(rows[0].code) };
  }

  const vaultId = `cofre-provisorio-cftp-${meafUnitId.slice(0, 16)}`;
  const [byId]: any = await connection.query(
    'SELECT ID_COFRES as id, CODIGO_COFRES as code FROM COFRES WHERE ID_COFRES = ? LIMIT 1',
    [vaultId]
  );
  if (byId && byId.length > 0) {
    return { id: String(byId[0].id), code: String(byId[0].code) };
  }

  await connection.query(
    `INSERT INTO COFRES
      (ID_COFRES, CODIGO_COFRES, TIPO_COFRES, DESCRICAO_CURTA_COFRES, DEPARTAMENTO_ID_COFRES, UNIDADE_ID_COFRES)
     VALUES (?, 'Provisório CFTP', 'MUNIÇÕES', 'Cofre Provisório para sobras de munições devolvidas do CFTP', ?, ?)`,
    [vaultId, meafDeptId || null, meafUnitId]
  );
  return { id: vaultId, code: 'Provisório CFTP' };
}

async function addShotsToWeapon(
  connection: any,
  weaponId: string,
  shotsToAdd: number,
  motivo: string,
  policialNome: string,
  policialMasp: string
): Promise<number> {
  const cleanShots = Math.max(0, Math.trunc(Number(shotsToAdd || 0)));
  const [wRows]: any = await connection.query(
    'SELECT ID_ARMAS, NUMERO_SERIE_ARMAS, TIROS_DISPARADOS_ARMAS FROM ARMAS WHERE ID_ARMAS = ? FOR UPDATE',
    [weaponId]
  );
  if (!wRows || wRows.length === 0) return 0;
  const currentShots = Number(wRows[0].TIROS_DISPARADOS_ARMAS || 0);
  const newTotal = currentShots + cleanShots;

  if (cleanShots > 0) {
    await connection.query(
      'UPDATE ARMAS SET TIROS_DISPARADOS_ARMAS = ? WHERE ID_ARMAS = ?',
      [newTotal, weaponId]
    );
    const regId = `reg-tiro-gc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    await connection.query(
      `INSERT INTO REGISTROS_TIROS_ARMAS
        (ID_REGISTROS_TIROS, ARMA_ID, NUMERO_SERIE, QUANTIDADE_TIROS, MOTIVO, POLICIAL_NOME, POLICIAL_MASP, TOTAL_TIROS_APOS)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        regId,
        weaponId,
        String(wRows[0].NUMERO_SERIE_ARMAS || ''),
        cleanShots,
        motivo.slice(0, 490),
        policialNome.slice(0, 250),
        policialMasp.slice(0, 60),
        newTotal
      ]
    );
  }
  return newTotal;
}

function buildProtocolo(prefix: string): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${String(Date.now()).slice(-4)}${rand}`;
}

export function registerGestaoCursosRoutes(apiRouter: Router, deps: GestaoCursosDeps) {
  const { getPool, insertAuditLog, hashPassword } = deps;

  // =========================================================================
  // 1. LISTAR CAIXAS (ARMAS E MATERIAIS)
  // =========================================================================
  apiRouter.get('/gestao-cursos/caixas', async (_req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensureGestaoCursosSchema(pool);

      const [caixasRows]: any = await pool.query(`
        SELECT
          ID_CAIXA as id,
          NOME_CAIXA as nome,
          TIPO_CAIXA as tipoCaixa,
          TIPO_CURSO as tipoCurso,
          DESCRICAO_CAIXA as descricao,
          DEPARTAMENTO_ID as departmentId,
          UNIDADE_ID as unitId,
          STATUS_CAIXA as status,
          REMESSA_ATIVA_ID as remessaAtivaId,
          TURMA_ATUAL as turmaAtual,
          PROFESSORES_ATUAIS as professoresAtuais,
          CRIADO_POR_ID as criadoPorId,
          CRIADO_POR_NOME as criadoPorNome,
          DATA_CRIACAO as createdAt,
          DATA_ATUALIZACAO as updatedAt
        FROM GESTAO_CURSOS_CAIXAS
        ORDER BY NOME_CAIXA ASC
      `);

      const [itensRows]: any = await pool.query(`
        SELECT
          i.ID_ITEM as id,
          i.CAIXA_ID as caixaId,
          i.TIPO_ITEM as tipoItem,
          i.ARMA_ID as armaId,
          i.MATERIAL_ID as materialId,
          i.COFRE_ORIGEM_ID as cofreOrigemId,
          i.QUANTIDADE as quantidade,
          i.DESCRICAO_SNAPSHOT as descricaoSnapshot,
          a.TIPO_ARMAS as weaponType,
          a.FABRICANTE_ARMAS as weaponManufacturer,
          a.MODELO_ARMAS as weaponModel,
          a.CALIBRE_ARMAS as weaponCaliber,
          a.NUMERO_SERIE_ARMAS as weaponSerialNumber,
          a.STATUS_ARMAS as weaponStatus,
          m.NOME_MATERIAIS as materialNome,
          m.TIPO_MATERIAL_NOME_MATERIAIS as materialTipoNome,
          m.NUMERO_SERIE_MATERIAIS as materialNumeroSerie,
          m.LOCAL_GUARDA_MATERIAIS as materialLocalGuarda,
          c.CODIGO_COFRES as vaultCode
        FROM GESTAO_CURSOS_CAIXA_ITENS i
        LEFT JOIN ARMAS a ON a.ID_ARMAS = i.ARMA_ID
        LEFT JOIN MATERIAIS m ON m.ID_MATERIAIS = i.MATERIAL_ID
        LEFT JOIN COFRES c ON c.ID_COFRES = COALESCE(i.COFRE_ORIGEM_ID, a.COFRE_ID_ARMAS, m.COFRE_ID_MATERIAIS)
        ORDER BY i.DATA_CRIACAO ASC
      `);

      const itensByCaixa = new Map<string, any[]>();
      for (const row of itensRows || []) {
        const list = itensByCaixa.get(row.caixaId) || [];
        list.push({
          ...row,
          quantidade: Number(row.quantidade || 1)
        });
        itensByCaixa.set(row.caixaId, list);
      }

      const mapped = (caixasRows || []).map((c: any) => ({
        ...c,
        itens: itensByCaixa.get(c.id) || []
      }));

      return res.json(mapped);
    } catch (err: any) {
      console.error('Erro em GET /gestao-cursos/caixas:', err);
      return res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 2. CRIAR / EDITAR CAIXA DE ARMAS OU MATERIAIS (EXCLUSIVO COORD. MEAF)
  // =========================================================================
  const handleSaveCaixa = async (req: Request, res: Response, forcedId?: string) => {
    const pool = getPool();
    await ensureGestaoCursosSchema(pool);
    const connection = await pool.getConnection();

    try {
      const { nome, tipoCaixa, tipoCurso, descricao, weaponIds, materialItems, actor } = req.body || {};

      const coordUser = await verifyMeafCoordinator(pool, actor);
      if (!coordUser) {
        connection.release();
        return res.status(403).json({
          error: 'Acesso restrito: apenas usuários com Coordenação de Cursos (Sim) vinculados à unidade MEAF podem gerir caixas de aula.'
        });
      }

      const cleanNome = String(nome || '').trim();
      if (!cleanNome) {
        connection.release();
        return res.status(400).json({ error: 'Informe um nome para a caixa.' });
      }

      const cleanTipoCaixa = tipoCaixa === 'MATERIAIS' ? 'MATERIAIS' : 'ARMAS';
      const cleanTipoCurso = tipoCurso === 'Ensino Continuado' ? 'Ensino Continuado' : 'Formação';
      const cleanDesc = descricao ? String(descricao).trim().slice(0, 500) : null;

      await connection.beginTransaction();

      const caixaId = forcedId || `gc-caixa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      if (forcedId) {
        const [existing]: any = await connection.query(
          'SELECT ID_CAIXA, STATUS_CAIXA FROM GESTAO_CURSOS_CAIXAS WHERE ID_CAIXA = ? FOR UPDATE',
          [forcedId]
        );
        if (!existing || existing.length === 0) {
          await connection.rollback();
          connection.release();
          return res.status(404).json({ error: 'Caixa não encontrada.' });
        }
        if (existing[0].STATUS_CAIXA !== 'No Cofre') {
          await connection.rollback();
          connection.release();
          return res.status(409).json({
            error: `Não é possível editar esta caixa enquanto o status for "${existing[0].STATUS_CAIXA}".`
          });
        }
      }

      const itemsToInsert: Array<{
        tipoItem: 'ARMA' | 'MATERIAL';
        armaId: string | null;
        materialId: string | null;
        cofreOrigemId: string | null;
        quantidade: number;
        descricaoSnapshot: string;
      }> = [];

      if (cleanTipoCaixa === 'ARMAS') {
        const rawIds: string[] = Array.isArray(weaponIds)
          ? Array.from(new Set(weaponIds.map((id: any) => String(id || '').trim()).filter(Boolean)))
          : [];
        if (rawIds.length === 0) {
          await connection.rollback();
          connection.release();
          return res.status(400).json({ error: 'Selecione ao menos uma arma disponível no Cofre de Armas da MEAF.' });
        }

        // Validar que cada arma existe, pertence à unidade MEAF, está "No Cofre" e não está em outra caixa
        for (const wId of rawIds) {
          const [wRows]: any = await connection.query(
            `SELECT a.ID_ARMAS as id, a.TIPO_ARMAS as type, a.FABRICANTE_ARMAS as manufacturer,
                    a.MODELO_ARMAS as model, a.CALIBRE_ARMAS as caliber, a.NUMERO_SERIE_ARMAS as serialNumber,
                    a.STATUS_ARMAS as status, a.UNIDADE_ID_ARMAS as unitId, a.COFRE_ID_ARMAS as vaultId,
                    un.NOME_UNIDADES as unitName
             FROM ARMAS a
             LEFT JOIN UNIDADES un ON un.ID_UNIDADES = a.UNIDADE_ID_ARMAS
             WHERE a.ID_ARMAS = ?`,
            [wId]
          );
          if (!wRows || wRows.length === 0) {
            await connection.rollback();
            connection.release();
            return res.status(400).json({ error: `Arma não encontrada no cadastro (${wId}).` });
          }
          const w = wRows[0];
          if (!isMeafUnitNameOrId(w.unitId, w.unitName)) {
            await connection.rollback();
            connection.release();
            return res.status(400).json({
              error: `A arma ${w.type} ${w.model} (S/N ${w.serialNumber}) não pertence ao Cofre de Armas da unidade MEAF.`
            });
          }
          if (w.status !== 'No Cofre') {
            await connection.rollback();
            connection.release();
            return res.status(400).json({
              error: `A arma ${w.type} ${w.model} (S/N ${w.serialNumber}) não está disponível "No Cofre" (status atual: ${w.status}).`
            });
          }

          // Verificar se já pertence a outra caixa ativa
          const [dupBox]: any = await connection.query(
            `SELECT c.NOME_CAIXA as boxName
             FROM GESTAO_CURSOS_CAIXA_ITENS i
             INNER JOIN GESTAO_CURSOS_CAIXAS c ON c.ID_CAIXA = i.CAIXA_ID
             WHERE i.ARMA_ID = ? AND i.CAIXA_ID <> ?
             LIMIT 1`,
            [wId, caixaId]
          );
          if (dupBox && dupBox.length > 0) {
            await connection.rollback();
            connection.release();
            return res.status(409).json({
              error: `A arma ${w.type} ${w.model} (S/N ${w.serialNumber}) já está vinculada à caixa "${dupBox[0].boxName}".`
            });
          }

          itemsToInsert.push({
            tipoItem: 'ARMA',
            armaId: w.id,
            materialId: null,
            cofreOrigemId: w.vaultId || null,
            quantidade: 1,
            descricaoSnapshot: `${w.type} - ${w.caliber} - ${w.manufacturer} - ${w.model} (S/N: ${w.serialNumber})`
          });
        }
      } else {
        // CAIXA DE MATERIAIS
        const rawMaterials: Array<{ materialId: string; quantidade: number }> = Array.isArray(materialItems)
          ? materialItems
              .map((it: any) => ({
                materialId: String(it?.materialId || '').trim(),
                quantidade: Math.trunc(Number(it?.quantidade || 0))
              }))
              .filter(it => it.materialId && it.quantidade > 0)
          : [];

        if (rawMaterials.length === 0) {
          await connection.rollback();
          connection.release();
          return res.status(400).json({
            error: 'Adicione ao menos um material disponível do Cofre de Materiais da MEAF com quantidade válida.'
          });
        }

        // Agrupar duplicados enviados
        const qtyByMat = new Map<string, number>();
        for (const rm of rawMaterials) {
          qtyByMat.set(rm.materialId, (qtyByMat.get(rm.materialId) || 0) + rm.quantidade);
        }

        for (const [mId, qty] of qtyByMat.entries()) {
          const [mRows]: any = await connection.query(
            `SELECT m.ID_MATERIAIS as id, m.NOME_MATERIAIS as nome, m.TIPO_MATERIAL_NOME_MATERIAIS as tipoNome,
                    m.QUANTIDADE_DISPONIVEL_MATERIAIS as disp, m.UNIDADE_ID_MATERIAIS as unitId,
                    m.COFRE_ID_MATERIAIS as vaultId, m.LOCAL_GUARDA_MATERIAIS as localGuarda,
                    un.NOME_UNIDADES as unitName
             FROM MATERIAIS m
             LEFT JOIN UNIDADES un ON un.ID_UNIDADES = m.UNIDADE_ID_MATERIAIS
             WHERE m.ID_MATERIAIS = ?`,
            [mId]
          );
          if (!mRows || mRows.length === 0) {
            await connection.rollback();
            connection.release();
            return res.status(400).json({ error: `Material não encontrado no Cofre de Materiais (${mId}).` });
          }
          const m = mRows[0];
          if (!isMeafUnitNameOrId(m.unitId, m.unitName)) {
            await connection.rollback();
            connection.release();
            return res.status(400).json({
              error: `O material "${m.nome}" não pertence ao Cofre de Materiais da unidade MEAF.`
            });
          }
          const disponivel = Number(m.disp || 0);
          if (qty > disponivel) {
            await connection.rollback();
            connection.release();
            return res.status(400).json({
              error: `Quantidade solicitada (${qty}) de "${m.nome}" excede o saldo disponível no cofre (${disponivel}).`
            });
          }

          const descCompleta = m.tipoNome && !normalizeText(m.nome).startsWith(normalizeText(m.tipoNome))
            ? `${m.tipoNome} - ${m.nome}`
            : String(m.nome);

          itemsToInsert.push({
            tipoItem: 'MATERIAL',
            armaId: null,
            materialId: m.id,
            cofreOrigemId: m.vaultId || null,
            quantidade: qty,
            descricaoSnapshot: descCompleta
          });
        }
      }

      if (forcedId) {
        await connection.query(
          `UPDATE GESTAO_CURSOS_CAIXAS
           SET NOME_CAIXA = ?, TIPO_CAIXA = ?, TIPO_CURSO = ?, DESCRICAO_CAIXA = ?
           WHERE ID_CAIXA = ?`,
          [cleanNome, cleanTipoCaixa, cleanTipoCurso, cleanDesc, caixaId]
        );
        await connection.query('DELETE FROM GESTAO_CURSOS_CAIXA_ITENS WHERE CAIXA_ID = ?', [caixaId]);
      } else {
        await connection.query(
          `INSERT INTO GESTAO_CURSOS_CAIXAS
            (ID_CAIXA, NOME_CAIXA, TIPO_CAIXA, TIPO_CURSO, DESCRICAO_CAIXA, DEPARTAMENTO_ID, UNIDADE_ID, STATUS_CAIXA, CRIADO_POR_ID, CRIADO_POR_NOME)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'No Cofre', ?, ?)`,
          [
            caixaId,
            cleanNome,
            cleanTipoCaixa,
            cleanTipoCurso,
            cleanDesc,
            coordUser.departmentId || null,
            coordUser.unitId,
            coordUser.id,
            coordUser.name
          ]
        );
      }

      for (let idx = 0; idx < itemsToInsert.length; idx++) {
        const it = itemsToInsert[idx];
        const itemId = `gc-item-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
        await connection.query(
          `INSERT INTO GESTAO_CURSOS_CAIXA_ITENS
            (ID_ITEM, CAIXA_ID, TIPO_ITEM, ARMA_ID, MATERIAL_ID, COFRE_ORIGEM_ID, QUANTIDADE, DESCRICAO_SNAPSHOT)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            itemId,
            caixaId,
            it.tipoItem,
            it.armaId,
            it.materialId,
            it.cofreOrigemId,
            it.quantidade,
            it.descricaoSnapshot
          ]
        );
      }

      await connection.commit();
      connection.release();

      await insertAuditLog(
        'Cursos',
        forcedId ? 'Editar' : 'Criar',
        `${forcedId ? 'Atualizada' : 'Criada'} caixa de ${cleanTipoCaixa === 'ARMAS' ? 'armas' : 'materiais'} "${cleanNome}" (${itemsToInsert.length} registro(s)) na Gestão de Cursos MEAF`,
        coordUser,
        req.ip
      );

      return res.json({ success: true, id: caixaId });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro ao salvar caixa Gestão de Cursos:', err);
      return res.status(500).json({ error: err.message || 'Erro ao salvar caixa.' });
    }
  };

  apiRouter.post('/gestao-cursos/caixas', (req, res) => handleSaveCaixa(req, res));
  apiRouter.put('/gestao-cursos/caixas/:id', (req, res) => handleSaveCaixa(req, res, req.params.id));

  apiRouter.delete('/gestao-cursos/caixas/:id', async (req: Request, res: Response) => {
    const pool = getPool();
    await ensureGestaoCursosSchema(pool);
    const connection = await pool.getConnection();
    try {
      const { actor } = req.body || {};
      const coordUser = await verifyMeafCoordinator(pool, actor);
      if (!coordUser) {
        connection.release();
        return res.status(403).json({ error: 'Sem permissão para excluir caixas da Gestão de Cursos.' });
      }

      await connection.beginTransaction();
      const [rows]: any = await connection.query(
        'SELECT ID_CAIXA, NOME_CAIXA, STATUS_CAIXA FROM GESTAO_CURSOS_CAIXAS WHERE ID_CAIXA = ? FOR UPDATE',
        [req.params.id]
      );
      if (!rows || rows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Caixa não encontrada.' });
      }
      if (rows[0].STATUS_CAIXA !== 'No Cofre') {
        await connection.rollback();
        connection.release();
        return res.status(409).json({
          error: `A caixa "${rows[0].NOME_CAIXA}" não pode ser excluída pois está com status "${rows[0].STATUS_CAIXA}".`
        });
      }

      await connection.query('DELETE FROM GESTAO_CURSOS_CAIXA_ITENS WHERE CAIXA_ID = ?', [req.params.id]);
      await connection.query('DELETE FROM GESTAO_CURSOS_CAIXAS WHERE ID_CAIXA = ?', [req.params.id]);
      await connection.commit();
      connection.release();

      await insertAuditLog(
        'Cursos',
        'Excluir',
        `Excluída caixa "${rows[0].NOME_CAIXA}" da Gestão de Cursos MEAF`,
        coordUser,
        req.ip
      );

      return res.json({ success: true });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      return res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 3. LISTAR REMESSAS / MOVIMENTAÇÕES DE AULA
  // =========================================================================
  apiRouter.get('/gestao-cursos/remessas', async (_req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensureGestaoCursosSchema(pool);

      const [remessasRows]: any = await pool.query(`
        SELECT
          ID_REMESSA as id,
          PROTOCOLO as protocolo,
          COALESCE(TIPO_RECIBO, 'COMPLETO') as tipoRecibo,
          TIPO_CURSO as tipoCurso,
          CURSO_ID as cursoId,
          CURSO_NOME as cursoNome,
          TURMA_ID as turmaId,
          TURMA_CODIGO as turmaCodigo,
          QUANTIDADE_ALUNOS as quantidadeAlunos,
          PLANO_AULA_ID as planoAulaId,
          PLANO_AULA_NOME as planoAulaNome,
          NUMERO_AULA as numeroAula,
          TITULO_AULA as tituloAula,
          CLASSIFICACAO_AULA as classificacaoAula,
          DATE_FORMAT(DATA_AULA, '%Y-%m-%d') as dataAula,
          HORARIO_INICIO as horarioInicio,
          HORARIO_FIM as horarioFim,
          SALA_AULA as salaAula,
          SIGLA_DISCIPLINA as siglaDisciplina,
          COALESCE(LOCAL_ENTREGA, 'EM_MAOS') as localEntrega,
          REMESSA_ORIGEM_ID as remessaOrigemId,
          PROFESSOR_ANTERIOR_NOME as professorAnteriorNome,
          PROFESSOR_ANTERIOR_MASP as professorAnteriorMasp,
          COALESCE(TIROS_ACUMULADOS_LINHA, 0) as tirosAcumuladosLinha,
          COALESCE(TIROS_AULA_ATUAL, 0) as tirosAulaAtual,
          COALESCE(RECIBO_PENDENTE, 0) as reciboPendente,
          UNIDADE_ID as unitId,
          DEPARTAMENTO_ID as departmentId,
          STATUS_REMESSA as status,
          REMETENTE_USER_ID as remetenteUserId,
          REMETENTE_NOME as remetenteNome,
          REMETENTE_MASP as remetenteMasp,
          ASSINATURA_REMETENTE_HASH as assinaturaRemetenteHash,
          ASSINATURA_REMETENTE_EM as assinaturaRemetenteEm,
          PROFESSOR_USER_ID as professorUserId,
          PROFESSOR_NOME as professorNome,
          PROFESSOR_MASP as professorMasp,
          PROFESSORES_EQUIPE_NOMES as professoresEquipeNomes,
          PROFESSORES_CONFIRMADOS as professoresConfirmados,
          ASSINATURA_PROFESSOR_HASH as assinaturaProfessorHash,
          ASSINATURA_PROFESSOR_EM as assinaturaProfessorEm,
          AULA_INICIADA_EM as aulaIniciadaEm,
          AULA_FECHADA_EM as aulaFechadaEm,
          DEVOLUCAO_ASSINADA_PROFESSOR_EM as devolucaoAssinadaProfessorEm,
          DEVOLUCAO_ASSINADA_COFRE_EM as devolucaoAssinadaCofreEm,
          DEVOLVIDO_POR_NOME as devolvidoPorNome,
          RECEBIDO_DEVOLUCAO_NOME as recebidoDevolucaoNome,
          OBSERVACOES as observacoes,
          OBSERVACOES_DEVOLUCAO as observacoesDevolucao,
          DATA_CRIACAO as createdAt,
          DATA_ATUALIZACAO as updatedAt
        FROM GESTAO_CURSOS_REMESSAS
        ORDER BY DATA_CRIACAO DESC
      `);

      const [caixasRows]: any = await pool.query(`
        SELECT
          ID as id,
          REMESSA_ID as remessaId,
          CAIXA_ID as caixaId,
          CAIXA_NOME as caixaNome,
          TIPO_CAIXA as tipoCaixa,
          ITENS_SNAPSHOT_JSON as itensSnapshotJson,
          DEVOLVIDA as devolvida,
          DATA_DEVOLUCAO as dataDevolucao
        FROM GESTAO_CURSOS_REMESSA_CAIXAS
      `);

      const [munRows]: any = await pool.query(`
        SELECT
          ID as id,
          REMESSA_ID as remessaId,
          ESTOQUE_MUNICAO_ID as estoqueMunicaoId,
          COFRE_ID as cofreId,
          COFRE_CODIGO as cofreCodigo,
          CALIBRE_ID as calibreId,
          CALIBRE_NOME as calibreNome,
          FABRICANTE as fabricante,
          LOTE as lote,
          TIPO_MUNICAO as tipoMunicao,
          QUANTIDADE_PREVISTA as quantidadePrevista,
          QUANTIDADE_ENVIADA as quantidadeEnviada,
          COALESCE(MARGEM_10_PCT, 0) as margem10Pct,
          COALESCE(QTD_ARREDONDADA, 0) as qtdArredondada,
          COALESCE(MARGEM_EXTRA_MEAF, 0) as margemExtraMeaf,
          QUANTIDADE_UTILIZADA as quantidadeUtilizada,
          QUANTIDADE_SOBRA_DEVOLVIDA as quantidadeSobraDevolvida,
          DEBITADA_COFRE as debitadaCofre,
          COFRE_DEVOLUCAO_ID as cofreDevolucaoId,
          DATA_DEBITO as dataDebito,
          DATA_DEVOLUCAO as dataDevolucao
        FROM GESTAO_CURSOS_REMESSA_MUNICOES
      `);

      const [panesRows]: any = await pool.query(`
        SELECT
          ID_PANE as id,
          REMESSA_ID as remessaId,
          RECIBO_PANE_REMESSA_ID as reciboPaneRemessaId,
          CAIXA_ID as caixaId,
          CAIXA_NOME as caixaNome,
          ARMA_ID as armaId,
          NUMERO_SERIE_ARMA as numeroSerieArma,
          TIPO_ARMA as tipoArma,
          CALIBRE_ARMA as calibreArma,
          FABRICANTE_ARMA as fabricanteArma,
          MODELO_ARMA as modeloArma,
          DEFEITO_TIPO as defeitoTipo,
          DEFEITO_DESCRICAO as defeitoDescricao,
          TIROS_AULA_PANE as tirosAulaPane,
          TIROS_ACUMULADOS_TOTAL as tirosAcumuladosTotal,
          PROFESSOR_RELATO_ID as professorRelatoId,
          PROFESSOR_RELATO_NOME as professorRelatoNome,
          PROFESSOR_RELATO_MASP as professorRelatoMasp,
          STATUS_PANE as statusPane,
          RECEBIDA_MEAF_POR_ID as recebidaMeafPorId,
          RECEBIDA_MEAF_POR_NOME as recebidaMeafPorNome,
          RECEBIDA_MEAF_EM as recebidaMeafEm,
          MANUTENCAO_DESCRICAO as manutencaoDescricao,
          MANUTENCAO_CONCLUIDA_EM as manutencaoConcluidaEm,
          MANUTENCAO_ID_FK as manutencaoIdFk,
          COFRE_DESTINO_ID as cofreDestinoId,
          DATA_CRIACAO as createdAt
        FROM GESTAO_CURSOS_PANES_ARMAS
        ORDER BY DATA_CRIACAO DESC
      `);

      const caixasMap = new Map<string, any[]>();
      for (const rc of caixasRows || []) {
        const list = caixasMap.get(rc.remessaId) || [];
        list.push({
          id: rc.id,
          remessaId: rc.remessaId,
          caixaId: rc.caixaId,
          caixaNome: rc.caixaNome,
          tipoCaixa: rc.tipoCaixa,
          itensSnapshot: safeJsonParse<any[]>(rc.itensSnapshotJson, []),
          devolvida: Boolean(rc.devolvida),
          dataDevolucao: rc.dataDevolucao || null
        });
        caixasMap.set(rc.remessaId, list);
      }

      const munMap = new Map<string, any[]>();
      for (const rm of munRows || []) {
        const list = munMap.get(rm.remessaId) || [];
        list.push({
          ...rm,
          quantidadePrevista: Number(rm.quantidadePrevista || 0),
          quantidadeEnviada: Number(rm.quantidadeEnviada || 0),
          margem10Pct: Number(rm.margem10Pct || 0),
          qtdArredondada: Number(rm.qtdArredondada || 0),
          margemExtraMeaf: Number(rm.margemExtraMeaf || 0),
          quantidadeUtilizada: Number(rm.quantidadeUtilizada || 0),
          quantidadeSobraDevolvida: Number(rm.quantidadeSobraDevolvida || 0),
          debitadaCofre: Boolean(rm.debitadaCofre)
        });
        munMap.set(rm.remessaId, list);
      }

      const panesMap = new Map<string, any[]>();
      for (const pn of panesRows || []) {
        const mappedPane = {
          ...pn,
          tirosAulaPane: Number(pn.tirosAulaPane || 0),
          tirosAcumuladosTotal: Number(pn.tirosAcumuladosTotal || 0)
        };
        const list = panesMap.get(pn.remessaId) || [];
        list.push(mappedPane);
        panesMap.set(pn.remessaId, list);
        if (pn.reciboPaneRemessaId && pn.reciboPaneRemessaId !== pn.remessaId) {
          const paneRecList = panesMap.get(pn.reciboPaneRemessaId) || [];
          paneRecList.push(mappedPane);
          panesMap.set(pn.reciboPaneRemessaId, paneRecList);
        }
      }

      const mapped = (remessasRows || []).map((r: any) => ({
        ...r,
        quantidadeAlunos: Number(r.quantidadeAlunos || 0),
        numeroAula: Number(r.numeroAula || 1),
        tirosAcumuladosLinha: Number(r.tirosAcumuladosLinha || 0),
        tirosAulaAtual: Number(r.tirosAulaAtual || 0),
        reciboPendente: Boolean(r.reciboPendente),
        caixas: caixasMap.get(r.id) || [],
        municoes: munMap.get(r.id) || [],
        panes: panesMap.get(r.id) || []
      }));

      return res.json(mapped);
    } catch (err: any) {
      console.error('Erro em GET /gestao-cursos/remessas:', err);
      return res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 4. ETAPA 1 DA MOVIMENTAÇÃO: CRIAR REMESSA + ASSINATURA DO REMETENTE
  // (Não debita cofre nem coloca "Em Aula" ainda — aguarda assinatura do professor!)
  // =========================================================================
  apiRouter.post('/gestao-cursos/remessas', async (req: Request, res: Response) => {
    const pool = getPool();
    await ensureGestaoCursosSchema(pool);
    const connection = await pool.getConnection();

    try {
      const {
        tipoCurso,
        cursoId,
        cursoNome,
        turmaId,
        turmaCodigo,
        quantidadeAlunos,
        planoAulaId,
        planoAulaNome,
        numeroAula,
        tituloAula,
        classificacaoAula,
        professorUserId,
        professoresEquipeNomes,
        dataAula,
        horarioInicio,
        horarioFim,
        salaAula,
        caixaIds,
        municoes,
        observacoes,
        remetentePassword,
        actor
      } = req.body || {};

      const remetente = await verifyMeafCoordinator(pool, actor);
      if (!remetente) {
        connection.release();
        return res.status(403).json({
          error: 'Apenas usuários com Coordenação de Cursos (Sim) vinculados à unidade MEAF podem emitir remessas de aula.'
        });
      }

      if (!checkUserPassword(remetente, String(remetentePassword || ''), hashPassword)) {
        connection.release();
        return res.status(401).json({
          error: 'Senha do remetente inválida. A assinatura eletrônica do remetente é obrigatória.'
        });
      }

      const professor = await fetchDbUser(pool, { id: String(professorUserId || '') });
      if (!professor) {
        connection.release();
        return res.status(400).json({ error: 'Selecione um professor recebedor válido cadastrado no sistema.' });
      }

      const cleanTurma = String(turmaCodigo || '').trim();
      if (!cleanTurma) {
        connection.release();
        return res.status(400).json({ error: 'Informe a turma para a movimentação.' });
      }

      const requestedDateIso = normalizeIsoDateOnly(dataAula);
      if (requestedDateIso && requestedDateIso < getBrazilTodayIso()) {
        connection.release();
        return res.status(400).json({
          error: 'Não é possível abrir aula ou emitir remessa para datas anteriores a hoje; aulas de dias anteriores constam como encerradas.'
        });
      }

      const selectedCaixaIds: string[] = Array.isArray(caixaIds)
        ? Array.from(new Set(caixaIds.map((id: any) => String(id || '').trim()).filter(Boolean)))
        : [];
      const selectedMunicoes: Array<{
        estoqueMunicaoId: string;
        quantidadeEnviada: number;
        quantidadePrevista?: number;
        margem10Pct?: number;
        qtdArredondada?: number;
        margemExtraMeaf?: number;
      }> = Array.isArray(municoes)
        ? municoes
            .map((m: any) => ({
              estoqueMunicaoId: String(m?.estoqueMunicaoId || '').trim(),
              quantidadeEnviada: Math.trunc(Number(m?.quantidadeEnviada || 0)),
              quantidadePrevista: Math.trunc(Number(m?.quantidadePrevista || m?.quantidadeEnviada || 0)),
              margem10Pct: Math.max(0, Math.trunc(Number(m?.margem10Pct || 0))),
              qtdArredondada: Math.trunc(Number(m?.qtdArredondada || 0)),
              margemExtraMeaf: Math.max(0, Math.trunc(Number(m?.margemExtraMeaf || 0)))
            }))
            .filter(m => m.estoqueMunicaoId && m.quantidadeEnviada > 0)
        : [];

      if (selectedCaixaIds.length === 0 && selectedMunicoes.length === 0) {
        connection.release();
        return res.status(400).json({
          error: 'Selecione ao menos uma caixa (armas ou materiais) ou um lote de munição do Cofre Munições.'
        });
      }

      const gotLock = await acquireEmitRemessaLock(connection);
      if (!gotLock) {
        connection.release();
        return res.status(409).json({
          error: 'Outra remessa está sendo registrada neste momento. Aguarde um instante e tente novamente.'
        });
      }
      let hasEmitLock = true;
      const releaseConn = async () => {
        if (hasEmitLock) {
          hasEmitLock = false;
          await releaseEmitRemessaLock(connection);
        }
        connection.release();
      };

      await connection.beginTransaction();

      // Bloqueio autoritativo contra duplicação de remessas para a mesma aula/turma/data
      const parsedNumAula = Math.max(1, Math.trunc(Number(numeroAula || 1)));
      if (selectedCaixaIds.length > 0) {
        const dupBox = await findDuplicateActiveRemessa(connection, {
          dataAula: requestedDateIso || null,
          cursoId: cursoId || null,
          cursoNome: cursoNome || null,
          turmaCodigo: cleanTurma,
          numeroAula: parsedNumAula,
          horarioInicio: horarioInicio || null,
          category: 'ARMAS_MATERIAIS'
        });
        if (dupBox) {
          await connection.rollback();
          await releaseConn();
          return res.status(409).json({
            error: `Remessa duplicada bloqueada: já existe uma remessa de armas/materiais (${dupBox.protocolo}, emitida por ${dupBox.remetenteNome}) para a Turma ${cleanTurma} • Aula ${parsedNumAula}.`
          });
        }
      }
      if (selectedMunicoes.length > 0) {
        const dupAmmo = await findDuplicateActiveRemessa(connection, {
          dataAula: requestedDateIso || null,
          cursoId: cursoId || null,
          cursoNome: cursoNome || null,
          turmaCodigo: cleanTurma,
          numeroAula: parsedNumAula,
          horarioInicio: horarioInicio || null,
          category: 'MUNICOES'
        });
        if (dupAmmo) {
          await connection.rollback();
          await releaseConn();
          return res.status(409).json({
            error: `Remessa duplicada bloqueada: já existe uma remessa de munições (${dupAmmo.protocolo}, emitida por ${dupAmmo.remetenteNome}) para a Turma ${cleanTurma} • Aula ${parsedNumAula}.`
          });
        }
      }

      const remessaId = `gc-rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const protocolo = `GC-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${String(Date.now()).slice(-5)}`;
      const sigHash = makeSignatureHash(protocolo, remetente.id, remetente.masp, 'REMETENTE', now.toISOString());

      const caixasSnapshots: Array<{
        caixaId: string;
        caixaNome: string;
        tipoCaixa: 'ARMAS' | 'MATERIAIS';
        itensSnapshot: any[];
      }> = [];

      // Validar e travar caixas selecionadas
      for (const cId of selectedCaixaIds) {
        const [cRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_CAIXAS WHERE ID_CAIXA = ? FOR UPDATE',
          [cId]
        );
        if (!cRows || cRows.length === 0) {
          await connection.rollback();
          await releaseConn();
          return res.status(404).json({ error: `Caixa não encontrada (${cId}).` });
        }
        const box = cRows[0];
        if (box.STATUS_CAIXA !== 'No Cofre') {
          await connection.rollback();
          await releaseConn();
          return res.status(409).json({
            error: `A caixa "${box.NOME_CAIXA}" não está disponível no cofre (status atual: ${box.STATUS_CAIXA}).`
          });
        }
        const activeBoxRef = await findActiveRemessaUsingBox(connection, cId);
        if (activeBoxRef) {
          await connection.rollback();
          await releaseConn();
          return res.status(409).json({
            error: `A caixa "${box.NOME_CAIXA}" já está vinculada à remessa ativa ${activeBoxRef.protocolo} (emitida por ${activeBoxRef.remetenteNome}).`
          });
        }

        const [boxItems]: any = await connection.query(
          `SELECT
             i.TIPO_ITEM as tipoItem,
             i.ARMA_ID as armaId,
             i.MATERIAL_ID as materialId,
             i.COFRE_ORIGEM_ID as cofreOrigemId,
             i.QUANTIDADE as quantidade,
             i.DESCRICAO_SNAPSHOT as descricaoSnapshot,
             a.TIPO_ARMAS as weaponType,
             a.FABRICANTE_ARMAS as weaponManufacturer,
             a.MODELO_ARMAS as weaponModel,
             a.CALIBRE_ARMAS as weaponCaliber,
             a.NUMERO_SERIE_ARMAS as weaponSerialNumber,
             a.STATUS_ARMAS as weaponStatus,
             m.NOME_MATERIAIS as materialNome,
             m.TIPO_MATERIAL_NOME_MATERIAIS as materialTipoNome,
             m.QUANTIDADE_DISPONIVEL_MATERIAIS as materialDisp
           FROM GESTAO_CURSOS_CAIXA_ITENS i
           LEFT JOIN ARMAS a ON a.ID_ARMAS = i.ARMA_ID
           LEFT JOIN MATERIAIS m ON m.ID_MATERIAIS = i.MATERIAL_ID
           WHERE i.CAIXA_ID = ?`,
          [cId]
        );

        if (!boxItems || boxItems.length === 0) {
          await connection.rollback();
          await releaseConn();
          return res.status(400).json({ error: `A caixa "${box.NOME_CAIXA}" está vazia.` });
        }

        const snapshotArr: any[] = [];
        for (const it of boxItems) {
          if (it.tipoItem === 'ARMA') {
            if (it.weaponStatus !== 'No Cofre') {
              await connection.rollback();
              await releaseConn();
              return res.status(409).json({
                error: `A arma ${it.weaponType} ${it.weaponModel} (S/N ${it.weaponSerialNumber}) da caixa "${box.NOME_CAIXA}" não está "No Cofre" (status: ${it.weaponStatus}).`
              });
            }
            snapshotArr.push({
              tipoItem: 'ARMA',
              armaId: it.armaId,
              cofreOrigemId: it.cofreOrigemId || null,
              quantidade: 1,
              weaponType: it.weaponType || '',
              weaponManufacturer: it.weaponManufacturer || '',
              weaponModel: it.weaponModel || '',
              weaponCaliber: it.weaponCaliber || '',
              weaponSerialNumber: it.weaponSerialNumber || ''
            });
          } else {
            const needQty = Number(it.quantidade || 1);
            if (Number(it.materialDisp || 0) < needQty) {
              await connection.rollback();
              await releaseConn();
              return res.status(409).json({
                error: `Saldo insuficiente de "${it.materialNome}" no Cofre de Materiais (disponível: ${it.materialDisp || 0}, necessário na caixa: ${needQty}).`
              });
            }
            const descCompleta =
              it.materialTipoNome && !normalizeText(it.materialNome).startsWith(normalizeText(it.materialTipoNome))
                ? `${it.materialTipoNome} - ${it.materialNome}`
                : String(it.materialNome || it.descricaoSnapshot || 'Material');
            snapshotArr.push({
              tipoItem: 'MATERIAL',
              materialId: it.materialId,
              cofreOrigemId: it.cofreOrigemId || null,
              quantidade: needQty,
              materialNome: it.materialNome || '',
              materialTipoNome: it.materialTipoNome || '',
              materialDescricaoCompleta: descCompleta
            });
          }
        }

        caixasSnapshots.push({
          caixaId: box.ID_CAIXA,
          caixaNome: box.NOME_CAIXA,
          tipoCaixa: box.TIPO_CAIXA,
          itensSnapshot: snapshotArr
        });
      }

      // Validar munições selecionadas (considerando saldo físico menos reservas pendentes)
      const munRowsToInsert: any[] = [];
      const batchReservedByStock = new Map<string, number>();
      for (const mReq of selectedMunicoes) {
        const [stRows]: any = await connection.query(
          `SELECT
             e.ID_ESTOQUE_MUNICOES as id,
             e.CALIBRE_ID_ESTOQUE_MUNICOES as calibreId,
             e.COFRE_ID_ESTOQUE_MUNICOES as cofreId,
             e.UNIDADE_ID_ESTOQUE_MUNICOES as unitId,
             e.QUANTIDADE_ESTOQUE_MUNICOES as quantidade,
             e.FABRICANTE_MUNICAO as fabricante,
             e.LOTE_MUNICAO as lote,
             e.TIPO_MUNICAO as tipoMunicao,
             cal.NOME_CALIBRES as calibreNome,
             cof.CODIGO_COFRES as cofreCodigo,
             un.NOME_UNIDADES as unitName
           FROM ESTOQUE_MUNICOES e
           LEFT JOIN CALIBRES cal ON cal.ID_CALIBRES = e.CALIBRE_ID_ESTOQUE_MUNICOES
           LEFT JOIN COFRES cof ON cof.ID_COFRES = e.COFRE_ID_ESTOQUE_MUNICOES
           LEFT JOIN UNIDADES un ON un.ID_UNIDADES = e.UNIDADE_ID_ESTOQUE_MUNICOES
           WHERE e.ID_ESTOQUE_MUNICOES = ?
           FOR UPDATE`,
          [mReq.estoqueMunicaoId]
        );
        if (!stRows || stRows.length === 0) {
          await connection.rollback();
          await releaseConn();
          return res.status(400).json({ error: 'Estoque de munição selecionado não encontrado.' });
        }
        const st = stRows[0];
        if (!isMeafUnitNameOrId(st.unitId, st.unitName)) {
          await connection.rollback();
          await releaseConn();
          return res.status(400).json({
            error: `O estoque de munição (${st.calibreNome}) selecionado não pertence à unidade MEAF.`
          });
        }
        const pendingReserved = await getPendingReservedAmmoQty(connection, st.id);
        const alreadyInReq = batchReservedByStock.get(st.id) || 0;
        const effectiveAvail = Math.max(0, Number(st.quantidade || 0) - pendingReserved - alreadyInReq);
        if (effectiveAvail < mReq.quantidadeEnviada) {
          await connection.rollback();
          await releaseConn();
          return res.status(409).json({
            error: `Saldo insuficiente de munição ${st.calibreNome} no cofre ${st.cofreCodigo || ''} (livre: ${effectiveAvail}, reservado em remessas pendentes: ${pendingReserved}, solicitado: ${mReq.quantidadeEnviada}).`
          });
        }
        batchReservedByStock.set(st.id, alreadyInReq + mReq.quantidadeEnviada);

        munRowsToInsert.push({
          estoqueMunicaoId: st.id,
          cofreId: st.cofreId,
          cofreCodigo: st.cofreCodigo || '',
          calibreId: st.calibreId,
          calibreNome: st.calibreNome || 'Calibre',
          fabricante: st.fabricante || null,
          lote: st.lote || null,
          tipoMunicao: st.tipoMunicao || null,
          quantidadePrevista: mReq.quantidadePrevista || mReq.quantidadeEnviada,
          quantidadeEnviada: mReq.quantidadeEnviada,
          margem10Pct: mReq.margem10Pct || 0,
          qtdArredondada: mReq.qtdArredondada || 0,
          margemExtraMeaf: mReq.margemExtraMeaf || 0
        });
      }

      const equipeNomesFinal = String(professoresEquipeNomes || '').trim() || professor.name;

      await connection.query(
        `INSERT INTO GESTAO_CURSOS_REMESSAS
          (ID_REMESSA, PROTOCOLO, TIPO_CURSO, CURSO_ID, CURSO_NOME, TURMA_ID, TURMA_CODIGO, QUANTIDADE_ALUNOS,
           PLANO_AULA_ID, PLANO_AULA_NOME, NUMERO_AULA, TITULO_AULA, CLASSIFICACAO_AULA,
           DATA_AULA, HORARIO_INICIO, HORARIO_FIM, SALA_AULA,
           UNIDADE_ID, DEPARTAMENTO_ID, STATUS_REMESSA,
           REMETENTE_USER_ID, REMETENTE_NOME, REMETENTE_MASP, ASSINATURA_REMETENTE_HASH, ASSINATURA_REMETENTE_EM,
           PROFESSOR_USER_ID, PROFESSOR_NOME, PROFESSOR_MASP, PROFESSORES_EQUIPE_NOMES, OBSERVACOES)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'AGUARDANDO_ASSINATURA_PROFESSOR', ?, ?, ?, ?, NOW(), ?, ?, ?, ?, ?)`,
        [
          remessaId,
          protocolo,
          tipoCurso === 'Ensino Continuado' ? 'Ensino Continuado' : 'Formação',
          cursoId || null,
          cursoNome || null,
          turmaId || null,
          cleanTurma,
          Math.max(0, Math.trunc(Number(quantidadeAlunos || 0))),
          planoAulaId || null,
          planoAulaNome || null,
          Math.max(1, Math.trunc(Number(numeroAula || 1))),
          tituloAula ? String(tituloAula).trim().slice(0, 250) : null,
          classificacaoAula || null,
          dataAula ? String(dataAula).trim().slice(0, 20) : null,
          horarioInicio ? String(horarioInicio).trim().slice(0, 20) : null,
          horarioFim ? String(horarioFim).trim().slice(0, 20) : null,
          salaAula ? String(salaAula).trim().slice(0, 120) : null,
          remetente.unitId,
          remetente.departmentId || null,
          remetente.id,
          remetente.name,
          remetente.masp,
          sigHash,
          professor.id,
          professor.name,
          professor.masp,
          equipeNomesFinal.slice(0, 490),
          observacoes ? String(observacoes).trim().slice(0, 1000) : null
        ]
      );

      for (let i = 0; i < caixasSnapshots.length; i++) {
        const cs = caixasSnapshots[i];
        const rcId = `gc-rc-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;
        await connection.query(
          `INSERT INTO GESTAO_CURSOS_REMESSA_CAIXAS
            (ID, REMESSA_ID, CAIXA_ID, CAIXA_NOME, TIPO_CAIXA, ITENS_SNAPSHOT_JSON)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [rcId, remessaId, cs.caixaId, cs.caixaNome, cs.tipoCaixa, JSON.stringify(cs.itensSnapshot)]
        );
        await connection.query(
          `UPDATE GESTAO_CURSOS_CAIXAS
           SET STATUS_CAIXA = 'Aguardando Assinatura', REMESSA_ATIVA_ID = ?, TURMA_ATUAL = ?, PROFESSORES_ATUAIS = ?
           WHERE ID_CAIXA = ?`,
          [remessaId, cleanTurma, equipeNomesFinal.slice(0, 490), cs.caixaId]
        );
      }

      for (let i = 0; i < munRowsToInsert.length; i++) {
        const mr = munRowsToInsert[i];
        const rmId = `gc-rm-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;
        await connection.query(
          `INSERT INTO GESTAO_CURSOS_REMESSA_MUNICOES
            (ID, REMESSA_ID, ESTOQUE_MUNICAO_ID, COFRE_ID, COFRE_CODIGO, CALIBRE_ID, CALIBRE_NOME,
             FABRICANTE, LOTE, TIPO_MUNICAO, QUANTIDADE_PREVISTA, QUANTIDADE_ENVIADA,
             MARGEM_10_PCT, QTD_ARREDONDADA, MARGEM_EXTRA_MEAF, DEBITADA_COFRE)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
          [
            rmId,
            remessaId,
            mr.estoqueMunicaoId,
            mr.cofreId,
            mr.cofreCodigo,
            mr.calibreId,
            mr.calibreNome,
            mr.fabricante,
            mr.lote,
            mr.tipoMunicao,
            mr.quantidadePrevista,
            mr.quantidadeEnviada,
            mr.margem10Pct || 0,
            mr.qtdArredondada || 0,
            mr.margemExtraMeaf || 0
          ]
        );
      }

      await connection.commit();
      await releaseConn();

      await insertAuditLog(
        'Cursos',
        'Solicitar',
        `Remessa ${protocolo} criada e assinada pelo remetente ${remetente.name} para Turma ${cleanTurma} (Aula ${numeroAula || 1}) — aguardando assinatura do professor ${professor.name}`,
        remetente,
        req.ip
      );

      return res.json({ success: true, id: remessaId, protocolo });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      try {
        await releaseEmitRemessaLock(connection);
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/remessas:', err);
      return res.status(500).json({ error: err.message || 'Erro ao criar remessa.' });
    }
  });

  // =========================================================================
  // 5. ETAPA 2 DA MOVIMENTAÇÃO: ASSINATURA DO PROFESSOR RECEBEDOR
  // Efetiva atomicamente a movimentação:
  //   - Debita munições do Cofre Munições (ESTOQUE_MUNICOES + MOVIMENTACOES_MUNICOES)
  //   - Coloca cada arma individualmente em STATUS_ARMAS = 'Em Aula' (com Turma e Professores)
  //   - Coloca cada material individualmente "Em Aula" (atualiza disponibilidade e observação)
  //   - Coloca cada caixa em STATUS_CAIXA = 'Em Aula'
  // =========================================================================
  apiRouter.post('/gestao-cursos/remessas/:id/assinar-professor', async (req: Request, res: Response) => {
    const pool = getPool();
    await ensureGestaoCursosSchema(pool);
    const connection = await pool.getConnection();

    try {
      const { id } = req.params;
      const { professorMasp, professorPassword, actor } = req.body || {};

      const actorUser = await fetchDbUser(pool, { id: actor?.id, masp: actor?.masp });
      if (!actorUser) {
        connection.release();
        return res.status(401).json({
          error: 'Sessão do professor não autenticada. Faça login com a própria conta do professor recebedor para assinar.'
        });
      }

      await connection.beginTransaction();

      const [remRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_REMESSAS WHERE ID_REMESSA = ? FOR UPDATE',
        [id]
      );
      if (!remRows || remRows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Remessa não encontrada.' });
      }
      const rem = remRows[0];

      if (rem.STATUS_REMESSA !== 'AGUARDANDO_ASSINATURA_PROFESSOR') {
        await connection.rollback();
        connection.release();
        return res.status(409).json({
          error: `Esta remessa não está aguardando assinatura do professor (status atual: ${rem.STATUS_REMESSA}).`
        });
      }

      const professor = await fetchDbUser(pool, { id: rem.PROFESSOR_USER_ID });
      if (!professor) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Professor designado na remessa não foi encontrado no cadastro.' });
      }

      const cleanActorMasp = String(actorUser.masp || '').replace(/\D/g, '').trim();
      const cleanProfMasp = String(professor.masp || '').replace(/\D/g, '').trim();
      const isSameProfessor =
        actorUser.id === professor.id || (Boolean(cleanActorMasp) && cleanActorMasp === cleanProfMasp);
      if (!isSameProfessor) {
        await connection.rollback();
        connection.release();
        return res.status(403).json({
          error: `Apenas o professor designado (${professor.name}) logado em sua própria conta pode assinar o recebimento desta remessa.`
        });
      }

      const cleanMaspInput = String(professorMasp || '').replace(/\D/g, '').trim();
      if (cleanMaspInput && cleanProfMasp && cleanMaspInput !== cleanProfMasp) {
        await connection.rollback();
        connection.release();
        return res.status(403).json({
          error: `O MASP informado não corresponde ao professor designado (${professor.name}).`
        });
      }

      if (!checkUserPassword(actorUser, String(professorPassword || ''), hashPassword)) {
        await connection.rollback();
        connection.release();
        return res.status(401).json({
          error: 'Senha incorreta. Informe a sua própria senha para assinar o recebimento.'
        });
      }

      const profDisplayNames = String(rem.PROFESSORES_EQUIPE_NOMES || professor.name).trim();
      const turmaLabel = String(rem.TURMA_CODIGO || '').trim();

      const isHandoverFromPrevious = Boolean(rem.REMESSA_ORIGEM_ID);

      // 1) Processar caixas (Armas e Materiais)
      const [rcRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_REMESSA_CAIXAS WHERE REMESSA_ID = ?',
        [id]
      );

      for (const rc of rcRows || []) {
        const snapshotItems = safeJsonParse<any[]>(rc.ITENS_SNAPSHOT_JSON, []);

        for (const it of snapshotItems) {
          if (it.retiradaPane) continue;

          if (it.tipoItem === 'ARMA' && it.armaId) {
            const [wRows]: any = await connection.query(
              'SELECT ID_ARMAS, STATUS_ARMAS, NUMERO_SERIE_ARMAS, MODELO_ARMAS, COFRE_ID_ARMAS FROM ARMAS WHERE ID_ARMAS = ? FOR UPDATE',
              [it.armaId]
            );
            if (!wRows || wRows.length === 0) {
              await connection.rollback();
              connection.release();
              return res.status(409).json({ error: `Arma ${it.weaponSerialNumber || it.armaId} não encontrada.` });
            }
            const allowedStatuses = isHandoverFromPrevious ? ['No Cofre', 'Em Aula'] : ['No Cofre'];
            if (!allowedStatuses.includes(wRows[0].STATUS_ARMAS)) {
              await connection.rollback();
              connection.release();
              return res.status(409).json({
                error: `Arma S/N ${wRows[0].NUMERO_SERIE_ARMAS} não está disponível para recebimento (status: ${wRows[0].STATUS_ARMAS}).`
              });
            }

            const locNote = `Em Aula | Turma: ${turmaLabel} | Professores: ${profDisplayNames} | Caixa: ${rc.CAIXA_NOME} | Prot.: ${rem.PROTOCOLO}`;
            await connection.query(
              `UPDATE ARMAS
               SET STATUS_ARMAS = 'Em Aula',
                   OBSERVACAO_LOCALIZACAO_ARMAS = ?,
                   LOCAL_ANTERIOR_COFRE_ID_ARMAS = COALESCE(COFRE_ID_ARMAS, LOCAL_ANTERIOR_COFRE_ID_ARMAS)
               WHERE ID_ARMAS = ?`,
              [locNote.slice(0, 250), it.armaId]
            );
          } else if (it.tipoItem === 'MATERIAL' && it.materialId) {
            const qty = Math.max(1, Math.trunc(Number(it.quantidade || 1)));
            const [mRows]: any = await connection.query(
              `SELECT ID_MATERIAIS, NOME_MATERIAIS, QUANTIDADE_DISPONIVEL_MATERIAIS, QUANTIDADE_EM_USO_MATERIAIS,
                      COALESCE(QUANTIDADE_EM_AULA_MATERIAIS, 0) as qtdEmAula, OBSERVACAO_AULA_MATERIAIS
               FROM MATERIAIS WHERE ID_MATERIAIS = ? FOR UPDATE`,
              [it.materialId]
            );
            if (!mRows || mRows.length === 0) {
              await connection.rollback();
              connection.release();
              return res.status(409).json({ error: `Material ${it.materialNome || it.materialId} não encontrado.` });
            }
            const m = mRows[0];
            const entryNote = `Turma: ${turmaLabel} | Professores: ${profDisplayNames} | Caixa: ${rc.CAIXA_NOME} (${qty} un.)`;

            if (isHandoverFromPrevious) {
              // Material já está fora do cofre vindo da aula anterior: apenas transfere a carga/observação
              await connection.query(
                `UPDATE MATERIAIS SET OBSERVACAO_AULA_MATERIAIS = ? WHERE ID_MATERIAIS = ?`,
                [entryNote.slice(0, 495), it.materialId]
              );
            } else {
              const disp = Number(m.QUANTIDADE_DISPONIVEL_MATERIAIS || 0);
              if (disp < qty) {
                await connection.rollback();
                connection.release();
                return res.status(409).json({
                  error: `Saldo insuficiente de "${m.NOME_MATERIAIS}" no Cofre de Materiais (disponível: ${disp}, necessário: ${qty}).`
                });
              }
              const existingNote = String(m.OBSERVACAO_AULA_MATERIAIS || '').trim();
              const mergedNote = existingNote ? `${existingNote} ;; ${entryNote}` : entryNote;

              await connection.query(
                `UPDATE MATERIAIS
                 SET QUANTIDADE_DISPONIVEL_MATERIAIS = QUANTIDADE_DISPONIVEL_MATERIAIS - ?,
                     QUANTIDADE_EM_USO_MATERIAIS = QUANTIDADE_EM_USO_MATERIAIS + ?,
                     QUANTIDADE_EM_AULA_MATERIAIS = COALESCE(QUANTIDADE_EM_AULA_MATERIAIS, 0) + ?,
                     OBSERVACAO_AULA_MATERIAIS = ?
                 WHERE ID_MATERIAIS = ?`,
                [qty, qty, qty, mergedNote.slice(0, 495), it.materialId]
              );
            }
          }
        }

        await connection.query(
          `UPDATE GESTAO_CURSOS_CAIXAS
           SET STATUS_CAIXA = 'Em Aula', REMESSA_ATIVA_ID = ?, TURMA_ATUAL = ?, PROFESSORES_ATUAIS = ?
           WHERE ID_CAIXA = ?`,
          [id, turmaLabel, profDisplayNames.slice(0, 490), rc.CAIXA_ID]
        );
      }

      // Se esta remessa é repasse de outra aula (ex.: Cofre do Estande), só agora a carga sai do professor anterior!
      if (isHandoverFromPrevious && rem.REMESSA_ORIGEM_ID) {
        await connection.query(
          `UPDATE GESTAO_CURSOS_REMESSA_CAIXAS
           SET DEVOLVIDA = 1, DATA_DEVOLUCAO = NOW()
           WHERE REMESSA_ID = ?`,
          [rem.REMESSA_ORIGEM_ID]
        );
        await connection.query(
          `UPDATE GESTAO_CURSOS_REMESSAS
           SET STATUS_REMESSA = 'DEVOLVIDA',
               DEVOLUCAO_ASSINADA_COFRE_EM = NOW(),
               RECEBIDO_DEVOLUCAO_USER_ID = ?,
               RECEBIDO_DEVOLUCAO_NOME = ?
           WHERE ID_REMESSA = ?`,
          [professor.id, professor.name, rem.REMESSA_ORIGEM_ID]
        );
      }

      // 2) Debitar munições do Cofre Munições (somente as que ainda não foram debitadas!)
      const [rmRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_REMESSA_MUNICOES WHERE REMESSA_ID = ? AND DEBITADA_COFRE = 0',
        [id]
      );

      for (const rm of rmRows || []) {
        const qtyToDeduct = Math.max(0, Math.trunc(Number(rm.QUANTIDADE_ENVIADA || 0)));
        if (qtyToDeduct <= 0) continue;

        const [stRows]: any = await connection.query(
          `SELECT ID_ESTOQUE_MUNICOES, QUANTIDADE_ESTOQUE_MUNICOES, CALIBRE_ID_ESTOQUE_MUNICOES,
                  COFRE_ID_ESTOQUE_MUNICOES, DEPARTAMENTO_ID_ESTOQUE_MUNICOES, UNIDADE_ID_ESTOQUE_MUNICOES,
                  FABRICANTE_MUNICAO, TIPO_MUNICAO, PESO_MUNICAO,
                  LOTE_MUNICAO, ANO_FABRICACAO_MUNICAO, DESTINACAO_MUNICAO
           FROM ESTOQUE_MUNICOES WHERE ID_ESTOQUE_MUNICOES = ? FOR UPDATE`,
          [rm.ESTOQUE_MUNICAO_ID]
        );
        if (!stRows || stRows.length === 0) {
          await connection.rollback();
          connection.release();
          return res.status(409).json({
            error: `Lote de munição ${rm.CALIBRE_NOME} não foi encontrado no Cofre Munições.`
          });
        }
        const st = stRows[0];
        const currentQty = Number(st.QUANTIDADE_ESTOQUE_MUNICOES || 0);
        if (currentQty < qtyToDeduct) {
          await connection.rollback();
          connection.release();
          return res.status(409).json({
            error: `Saldo insuficiente de ${rm.CALIBRE_NOME} no cofre ${rm.COFRE_CODIGO || ''} (disponível: ${currentQty}, necessário: ${qtyToDeduct}).`
          });
        }

        await connection.query(
          'UPDATE ESTOQUE_MUNICOES SET QUANTIDADE_ESTOQUE_MUNICOES = QUANTIDADE_ESTOQUE_MUNICOES - ? WHERE ID_ESTOQUE_MUNICOES = ?',
          [qtyToDeduct, st.ID_ESTOQUE_MUNICOES]
        );

        await connection.query(
          'UPDATE GESTAO_CURSOS_REMESSA_MUNICOES SET DEBITADA_COFRE = 1, DATA_DEBITO = NOW() WHERE ID = ?',
          [rm.ID]
        );

        const ammoMovId = `ammo-gc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const motivo = `(Gestão de Cursos) ${rem.CURSO_NOME || 'Curso'} • Turma ${turmaLabel} • Aula ${rem.NUMERO_AULA} • Prof. ${profDisplayNames}`;
        const obsDetalhes = [
          `Protocolo ${rem.PROTOCOLO} • Dupla assinatura confirmada`,
          st.FABRICANTE_MUNICAO ? `Fab: ${st.FABRICANTE_MUNICAO}` : '',
          st.TIPO_MUNICAO ? `Tipo: ${st.TIPO_MUNICAO}` : '',
          st.LOTE_MUNICAO ? `Lote: ${st.LOTE_MUNICAO}` : ''
        ]
          .filter(Boolean)
          .join(' | ');
        try {
          await connection.query(
            `INSERT INTO MOVIMENTACOES_MUNICOES
              (ID_MOVIMENTACOES_MUNICOES, CALIBRE_ID_MOVIMENTACOES_MUNICOES, COFRE_ID_MOVIMENTACOES_MUNICOES,
               UNIDADE_ID_MOVIMENTACOES_MUNICOES, DEPARTAMENTO_ID_MOVIMENTACOES_MUNICOES,
               TIPO_MOVIMENTACOES_MUNICOES, QUANTIDADE_MOVIMENTACOES_MUNICOES,
               DESTINATARIO_OU_MOTIVO_MOVIMENTACOES_MUNICOES,
               TIPO_RESPONSAVEL_MOVIMENTACOES_MUNICOES, RESPONSAVEL_USUARIO_ID_MOVIMENTACOES_MUNICOES,
               RESPONSAVEL_NOME_MOVIMENTACOES_MUNICOES, RESPONSAVEL_MASP_MOVIMENTACOES_MUNICOES,
               USUARIO_ID_MOVIMENTACOES_MUNICOES, NOME_USUARIO_MOVIMENTACOES_MUNICOES,
               OBSERVACAO_MOVIMENTACOES_MUNICOES, DATA_CRIACAO_MOVIMENTACOES_MUNICOES)
             VALUES (?, ?, ?, ?, ?, 'Saída', ?, ?, 'SISTEMA', ?, ?, ?, ?, ?, ?, NOW())`,
            [
              ammoMovId,
              st.CALIBRE_ID_ESTOQUE_MUNICOES,
              st.COFRE_ID_ESTOQUE_MUNICOES,
              st.UNIDADE_ID_ESTOQUE_MUNICOES || rem.UNIDADE_ID,
              st.DEPARTAMENTO_ID_ESTOQUE_MUNICOES || rem.DEPARTAMENTO_ID,
              qtyToDeduct,
              motivo.slice(0, 250),
              professor.id,
              professor.name,
              professor.masp,
              rem.REMETENTE_USER_ID,
              rem.REMETENTE_NOME,
              obsDetalhes.slice(0, 490)
            ]
          );
        } catch (_extColErr) {
          // Fallback para tabela MOVIMENTACOES_MUNICOES sem colunas opcionais estendidas
          await connection.query(
            `INSERT INTO MOVIMENTACOES_MUNICOES
              (ID_MOVIMENTACOES_MUNICOES, CALIBRE_ID_MOVIMENTACOES_MUNICOES, COFRE_ID_MOVIMENTACOES_MUNICOES,
               TIPO_MOVIMENTACOES_MUNICOES, QUANTIDADE_MOVIMENTACOES_MUNICOES,
               DESTINATARIO_OU_MOTIVO_MOVIMENTACOES_MUNICOES, NOME_USUARIO_MOVIMENTACOES_MUNICOES,
               DEPARTAMENTO_ID_MOVIMENTACOES_MUNICOES, DATA_CRIACAO_MOVIMENTACOES_MUNICOES)
             VALUES (?, ?, ?, 'Saída', ?, ?, ?, ?, NOW())`,
            [
              ammoMovId,
              st.CALIBRE_ID_ESTOQUE_MUNICOES,
              st.COFRE_ID_ESTOQUE_MUNICOES,
              qtyToDeduct,
              motivo.slice(0, 250),
              rem.REMETENTE_NOME,
              st.DEPARTAMENTO_ID_ESTOQUE_MUNICOES || rem.DEPARTAMENTO_ID || null
            ]
          );
        }
      }

      // 3) Gravar assinatura do professor e mudar status para EM_AULA
      const signedIso = new Date().toISOString();
      const profSigHash = makeSignatureHash(rem.PROTOCOLO, professor.id, professor.masp, 'PROFESSOR', signedIso);

      await connection.query(
        `UPDATE GESTAO_CURSOS_REMESSAS
         SET STATUS_REMESSA = 'EM_AULA',
             ASSINATURA_PROFESSOR_HASH = ?,
             ASSINATURA_PROFESSOR_EM = NOW()
         WHERE ID_REMESSA = ?`,
        [profSigHash, id]
      );

      await connection.commit();
      connection.release();

      await insertAuditLog(
        'Cursos',
        'Confirmar Recibo',
        `Remessa ${rem.PROTOCOLO} assinada pelo professor ${professor.name} (MASP ${professor.masp}) — Turma ${turmaLabel}, Aula ${rem.NUMERO_AULA}. Materiais/Armas em status "Em Aula" e munições debitadas do Cofre.`,
        professor,
        req.ip
      );

      return res.json({ success: true, status: 'EM_AULA', assinaturaProfessorHash: profSigHash });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/remessas/:id/assinar-professor:', err);
      return res.status(500).json({ error: err.message || 'Erro ao assinar recebimento.' });
    }
  });

  // =========================================================================
  // 6. CANCELAR REMESSA PENDENTE (ANTES DA ASSINATURA DO PROFESSOR)
  // =========================================================================
  apiRouter.post('/gestao-cursos/remessas/:id/cancelar', async (req: Request, res: Response) => {
    const pool = getPool();
    await ensureGestaoCursosSchema(pool);
    const connection = await pool.getConnection();

    try {
      const { id } = req.params;
      const { actor } = req.body || {};

      const coordUser = await verifyMeafCoordinator(pool, actor);
      if (!coordUser) {
        connection.release();
        return res.status(403).json({ error: 'Apenas Coordenação de Cursos MEAF pode cancelar remessas pendentes.' });
      }

      await connection.beginTransaction();

      const [remRows]: any = await connection.query(
        'SELECT ID_REMESSA, PROTOCOLO, STATUS_REMESSA FROM GESTAO_CURSOS_REMESSAS WHERE ID_REMESSA = ? FOR UPDATE',
        [id]
      );
      if (!remRows || remRows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Remessa não encontrada.' });
      }
      if (remRows[0].STATUS_REMESSA !== 'AGUARDANDO_ASSINATURA_PROFESSOR') {
        await connection.rollback();
        connection.release();
        return res.status(409).json({
          error: 'Somente remessas aguardando assinatura do professor podem ser canceladas.'
        });
      }

      await connection.query(
        `UPDATE GESTAO_CURSOS_CAIXAS
         SET STATUS_CAIXA = 'No Cofre', REMESSA_ATIVA_ID = NULL, TURMA_ATUAL = NULL, PROFESSORES_ATUAIS = NULL
         WHERE REMESSA_ATIVA_ID = ?`,
        [id]
      );

      await connection.query(
        `UPDATE GESTAO_CURSOS_REMESSAS SET STATUS_REMESSA = 'CANCELADA' WHERE ID_REMESSA = ?`,
        [id]
      );

      await connection.commit();
      connection.release();

      await insertAuditLog(
        'Cursos',
        'Rejeitar',
        `Remessa ${remRows[0].PROTOCOLO} cancelada antes da assinatura do professor por ${coordUser.name}`,
        coordUser,
        req.ip
      );

      return res.json({ success: true });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      return res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 6B. EXCLUIR MOVIMENTAÇÃO / REMESSA (EXCLUSIVO COORDENAÇÃO DE CURSOS MEAF)
  //     Reverte com segurança caixas/armas/materiais/munições se ainda ativos
  // =========================================================================
  apiRouter.delete('/gestao-cursos/remessas/:id', async (req: Request, res: Response) => {
    const pool = getPool();
    await ensureGestaoCursosSchema(pool);
    const connection = await pool.getConnection();

    try {
      const id = String(req.params.id || '').trim();
      if (!id) {
        connection.release();
        return res.status(400).json({ error: 'Identificador da movimentação inválido.' });
      }

      const { actor } = req.body || {};
      const coordUser = await verifyMeafCoordinator(pool, actor);
      if (!coordUser) {
        connection.release();
        return res.status(403).json({
          error: 'Apenas usuários com Coordenação de Cursos (Sim) vinculados à unidade MEAF podem excluir movimentações.'
        });
      }

      await connection.beginTransaction();

      const [remRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_REMESSAS WHERE ID_REMESSA = ? FOR UPDATE',
        [id]
      );
      if (!remRows || remRows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Movimentação não encontrada.' });
      }
      const rem = remRows[0];
      const status = String(rem.STATUS_REMESSA || '');

      const isActiveCheckout =
        status === 'EM_AULA' ||
        status === 'AULA_INICIADA' ||
        status === 'AGUARDANDO_RECEBIMENTO_MEAF';
      const shouldReleaseUnreturnedBoxes =
        status === 'AGUARDANDO_ASSINATURA_PROFESSOR' || isActiveCheckout || status === 'AULA_ENCERRADA';

      if (shouldReleaseUnreturnedBoxes) {
        const [rcRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_REMESSA_CAIXAS WHERE REMESSA_ID = ?',
          [id]
        );

        for (const rc of rcRows || []) {
          if (Boolean(rc.DEVOLVIDA)) continue;

          // Verificar se esta remessa ainda é a detentora ativa da caixa
          const [boxRows]: any = await connection.query(
            'SELECT ID_CAIXA, REMESSA_ATIVA_ID FROM GESTAO_CURSOS_CAIXAS WHERE ID_CAIXA = ? FOR UPDATE',
            [rc.CAIXA_ID]
          );
          const boxStillHeldByThisRemessa =
            boxRows && boxRows.length > 0 && String(boxRows[0].REMESSA_ATIVA_ID || '') === id;

          if (boxStillHeldByThisRemessa) {
            if (isActiveCheckout || status === 'AULA_ENCERRADA') {
              const snapshotItems = safeJsonParse<any[]>(rc.ITENS_SNAPSHOT_JSON, []);
              for (const it of snapshotItems) {
                if (it.retiradaPane) continue;
                if (it.tipoItem === 'ARMA' && it.armaId) {
                  await connection.query(
                    `UPDATE ARMAS
                     SET STATUS_ARMAS = 'No Cofre',
                         COFRE_ID_ARMAS = COALESCE(LOCAL_ANTERIOR_COFRE_ID_ARMAS, COFRE_ID_ARMAS),
                         OBSERVACAO_LOCALIZACAO_ARMAS = NULL
                     WHERE ID_ARMAS = ? AND STATUS_ARMAS = 'Em Aula'`,
                    [it.armaId]
                  );
                } else if (it.tipoItem === 'MATERIAL' && it.materialId) {
                  const qty = Math.max(1, Math.trunc(Number(it.quantidade || 1)));
                  await connection.query(
                    `UPDATE MATERIAIS
                     SET QUANTIDADE_DISPONIVEL_MATERIAIS = QUANTIDADE_DISPONIVEL_MATERIAIS + ?,
                         QUANTIDADE_EM_USO_MATERIAIS = GREATEST(0, QUANTIDADE_EM_USO_MATERIAIS - ?),
                         QUANTIDADE_EM_AULA_MATERIAIS = GREATEST(0, COALESCE(QUANTIDADE_EM_AULA_MATERIAIS, 0) - ?),
                         OBSERVACAO_AULA_MATERIAIS = CASE WHEN GREATEST(0, COALESCE(QUANTIDADE_EM_AULA_MATERIAIS, 0) - ?) = 0 THEN NULL ELSE OBSERVACAO_AULA_MATERIAIS END
                     WHERE ID_MATERIAIS = ?`,
                    [qty, qty, qty, qty, it.materialId]
                  );
                }
              }
            }

            await connection.query(
              `UPDATE GESTAO_CURSOS_CAIXAS
               SET STATUS_CAIXA = 'No Cofre', REMESSA_ATIVA_ID = NULL, TURMA_ATUAL = NULL, PROFESSORES_ATUAIS = NULL
               WHERE ID_CAIXA = ? AND REMESSA_ATIVA_ID = ?`,
              [rc.CAIXA_ID, id]
            );
          }
        }

        // Garantir que nenhuma caixa fique presa apontando para esta remessa
        await connection.query(
          `UPDATE GESTAO_CURSOS_CAIXAS
           SET STATUS_CAIXA = 'No Cofre', REMESSA_ATIVA_ID = NULL, TURMA_ATUAL = NULL, PROFESSORES_ATUAIS = NULL
           WHERE REMESSA_ATIVA_ID = ?`,
          [id]
        );
      }

      // Estornar munições debitadas caso a aula ainda esteja ativa (não encerrada/devolvida)
      if (isActiveCheckout) {
        const [rmRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_REMESSA_MUNICOES WHERE REMESSA_ID = ?',
          [id]
        );
        for (const rm of rmRows || []) {
          if (!Boolean(rm.DEBITADA_COFRE)) continue;
          const qtyToRestore = Math.max(
            0,
            Math.trunc(Number(rm.QUANTIDADE_ENVIADA || 0)) -
              Math.trunc(Number(rm.QUANTIDADE_SOBRA_DEVOLVIDA || 0))
          );
          if (qtyToRestore <= 0) continue;

          const [stRows]: any = await connection.query(
            `SELECT ID_ESTOQUE_MUNICOES, CALIBRE_ID_ESTOQUE_MUNICOES, COFRE_ID_ESTOQUE_MUNICOES,
                    UNIDADE_ID_ESTOQUE_MUNICOES, DEPARTAMENTO_ID_ESTOQUE_MUNICOES
             FROM ESTOQUE_MUNICOES WHERE ID_ESTOQUE_MUNICOES = ? FOR UPDATE`,
            [rm.ESTOQUE_MUNICAO_ID]
          );

          if (stRows && stRows.length > 0) {
            const st = stRows[0];
            await connection.query(
              'UPDATE ESTOQUE_MUNICOES SET QUANTIDADE_ESTOQUE_MUNICOES = QUANTIDADE_ESTOQUE_MUNICOES + ? WHERE ID_ESTOQUE_MUNICOES = ?',
              [qtyToRestore, st.ID_ESTOQUE_MUNICOES]
            );

            const ammoMovId = `ammo-gc-del-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            const motivo = `(Estorno Exclusão Gestão de Cursos) Prot. ${rem.PROTOCOLO} • Turma ${rem.TURMA_CODIGO} • Aula ${rem.NUMERO_AULA}`;
            try {
              await connection.query(
                `INSERT INTO MOVIMENTACOES_MUNICOES
                  (ID_MOVIMENTACOES_MUNICOES, CALIBRE_ID_MOVIMENTACOES_MUNICOES, COFRE_ID_MOVIMENTACOES_MUNICOES,
                   UNIDADE_ID_MOVIMENTACOES_MUNICOES, DEPARTAMENTO_ID_MOVIMENTACOES_MUNICOES,
                   TIPO_MOVIMENTACOES_MUNICOES, QUANTIDADE_MOVIMENTACOES_MUNICOES,
                   DESTINATARIO_OU_MOTIVO_MOVIMENTACOES_MUNICOES,
                   TIPO_RESPONSAVEL_MOVIMENTACOES_MUNICOES, RESPONSAVEL_USUARIO_ID_MOVIMENTACOES_MUNICOES,
                   RESPONSAVEL_NOME_MOVIMENTACOES_MUNICOES, RESPONSAVEL_MASP_MOVIMENTACOES_MUNICOES,
                   USUARIO_ID_MOVIMENTACOES_MUNICOES, NOME_USUARIO_MOVIMENTACOES_MUNICOES,
                   OBSERVACAO_MOVIMENTACOES_MUNICOES, DATA_CRIACAO_MOVIMENTACOES_MUNICOES)
                 VALUES (?, ?, ?, ?, ?, 'Entrada', ?, ?, 'SISTEMA', ?, ?, ?, ?, ?, ?, NOW())`,
                [
                  ammoMovId,
                  st.CALIBRE_ID_ESTOQUE_MUNICOES,
                  st.COFRE_ID_ESTOQUE_MUNICOES,
                  st.UNIDADE_ID_ESTOQUE_MUNICOES || rem.UNIDADE_ID,
                  st.DEPARTAMENTO_ID_ESTOQUE_MUNICOES || rem.DEPARTAMENTO_ID,
                  qtyToRestore,
                  motivo.slice(0, 250),
                  coordUser.id,
                  coordUser.name,
                  coordUser.masp,
                  coordUser.id,
                  coordUser.name,
                  `Estorno automático por exclusão da movimentação ${rem.PROTOCOLO} por ${coordUser.name}`.slice(0, 490)
                ]
              );
            } catch (_extErr) {
              await connection.query(
                `INSERT INTO MOVIMENTACOES_MUNICOES
                  (ID_MOVIMENTACOES_MUNICOES, CALIBRE_ID_MOVIMENTACOES_MUNICOES, COFRE_ID_MOVIMENTACOES_MUNICOES,
                   TIPO_MOVIMENTACOES_MUNICOES, QUANTIDADE_MOVIMENTACOES_MUNICOES,
                   DESTINATARIO_OU_MOTIVO_MOVIMENTACOES_MUNICOES, NOME_USUARIO_MOVIMENTACOES_MUNICOES,
                   DEPARTAMENTO_ID_MOVIMENTACOES_MUNICOES, DATA_CRIACAO_MOVIMENTACOES_MUNICOES)
                 VALUES (?, ?, ?, 'Entrada', ?, ?, ?, ?, NOW())`,
                [
                  ammoMovId,
                  st.CALIBRE_ID_ESTOQUE_MUNICOES,
                  st.COFRE_ID_ESTOQUE_MUNICOES,
                  qtyToRestore,
                  motivo.slice(0, 250),
                  coordUser.name,
                  st.DEPARTAMENTO_ID_ESTOQUE_MUNICOES || rem.DEPARTAMENTO_ID || null
                ]
              );
            }
          }
        }
      }

      // Desvincular eventuais referências de remessa de origem e remover registros filhos + movimentação
      await connection.query(
        'UPDATE GESTAO_CURSOS_REMESSAS SET REMESSA_ORIGEM_ID = NULL WHERE REMESSA_ORIGEM_ID = ?',
        [id]
      );
      await connection.query('DELETE FROM GESTAO_CURSOS_PANES_ARMAS WHERE REMESSA_ID = ?', [id]);
      await connection.query('DELETE FROM GESTAO_CURSOS_REMESSA_CAIXAS WHERE REMESSA_ID = ?', [id]);
      await connection.query('DELETE FROM GESTAO_CURSOS_REMESSA_MUNICOES WHERE REMESSA_ID = ?', [id]);
      await connection.query('DELETE FROM GESTAO_CURSOS_REMESSAS WHERE ID_REMESSA = ?', [id]);

      await connection.commit();
      connection.release();

      await insertAuditLog(
        'Cursos',
        'Excluir',
        `Movimentação ${rem.PROTOCOLO} (Turma ${rem.TURMA_CODIGO}, Aula ${rem.NUMERO_AULA}, status anterior: ${status}) excluída na Gestão de Cursos MEAF por ${coordUser.name}`,
        coordUser,
        req.ip
      );

      return res.json({ success: true });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em DELETE /gestao-cursos/remessas/:id:', err);
      return res.status(500).json({ error: err.message || 'Erro ao excluir movimentação.' });
    }
  });

  // =========================================================================
  // 7. LISTAR PANES / DEFEITOS DE ARMAS REPORTADOS EM AULA
  // =========================================================================
  apiRouter.get('/gestao-cursos/panes', async (_req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensureGestaoCursosSchema(pool);
      const [rows]: any = await pool.query(`
        SELECT
          ID_PANE as id,
          REMESSA_ID as remessaId,
          RECIBO_PANE_REMESSA_ID as reciboPaneRemessaId,
          CAIXA_ID as caixaId,
          CAIXA_NOME as caixaNome,
          ARMA_ID as armaId,
          NUMERO_SERIE_ARMA as numeroSerieArma,
          TIPO_ARMA as tipoArma,
          CALIBRE_ARMA as calibreArma,
          FABRICANTE_ARMA as fabricanteArma,
          MODELO_ARMA as modeloArma,
          DEFEITO_TIPO as defeitoTipo,
          DEFEITO_DESCRICAO as defeitoDescricao,
          TIROS_AULA_PANE as tirosAulaPane,
          TIROS_ACUMULADOS_TOTAL as tirosAcumuladosTotal,
          PROFESSOR_RELATO_ID as professorRelatoId,
          PROFESSOR_RELATO_NOME as professorRelatoNome,
          PROFESSOR_RELATO_MASP as professorRelatoMasp,
          STATUS_PANE as statusPane,
          RECEBIDA_MEAF_POR_ID as recebidaMeafPorId,
          RECEBIDA_MEAF_POR_NOME as recebidaMeafPorNome,
          RECEBIDA_MEAF_EM as recebidaMeafEm,
          MANUTENCAO_DESCRICAO as manutencaoDescricao,
          MANUTENCAO_CONCLUIDA_EM as manutencaoConcluidaEm,
          MANUTENCAO_ID_FK as manutencaoIdFk,
          COFRE_DESTINO_ID as cofreDestinoId,
          DATA_CRIACAO as createdAt
        FROM GESTAO_CURSOS_PANES_ARMAS
        ORDER BY DATA_CRIACAO DESC
      `);
      return res.json(
        (rows || []).map((r: any) => ({
          ...r,
          tirosAulaPane: Number(r.tirosAulaPane || 0),
          tirosAcumuladosTotal: Number(r.tirosAcumuladosTotal || 0)
        }))
      );
    } catch (err: any) {
      console.error('Erro em GET /gestao-cursos/panes:', err);
      return res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 8. AULAS DO DIA (EXCLUSIVO USUÁRIO VINCULADO À UNIDADE MEAF):
  //    EMITIR EM LOTE RECIBOS SEPARADOS (1 ARMAS/MATERIAIS + 1 MUNIÇÕES POR AULA)
  // =========================================================================
  apiRouter.post('/gestao-cursos/aulas-do-dia/emitir-lote', async (req: Request, res: Response) => {
    const pool = getPool();
    await ensureGestaoCursosSchema(pool);
    const connection = await pool.getConnection();

    try {
      const {
        dataAula,
        remetentePassword,
        actor,
        remessaArmasMateriais,
        remessasArmasMateriais,
        remessasMunicoes
      } = req.body || {};

      const meafUser = await verifyMeafMember(pool, actor);
      if (!meafUser) {
        connection.release();
        return res.status(403).json({
          error: 'Acesso restrito: apenas usuários vinculados à unidade MEAF podem emitir os recibos de Aulas do Dia.'
        });
      }

      if (!checkUserPassword(meafUser, String(remetentePassword || ''), hashPassword)) {
        connection.release();
        return res.status(401).json({
          error: 'Senha do remetente MEAF inválida. A assinatura eletrônica é obrigatória.'
        });
      }

      const rawWeaponBlocks: any[] = [];
      if (Array.isArray(remessasArmasMateriais)) {
        for (const wb of remessasArmasMateriais) {
          if (wb && Array.isArray(wb.caixaIds) && wb.caixaIds.length > 0) {
            rawWeaponBlocks.push(wb);
          }
        }
      }
      if (
        rawWeaponBlocks.length === 0 &&
        remessaArmasMateriais &&
        Array.isArray(remessaArmasMateriais.caixaIds) &&
        remessaArmasMateriais.caixaIds.length > 0
      ) {
        rawWeaponBlocks.push(remessaArmasMateriais);
      }

      const ammoList: any[] = Array.isArray(remessasMunicoes)
        ? remessasMunicoes.filter(
            (item: any) =>
              item &&
              Array.isArray(item.municoes) &&
              item.municoes.some((m: any) => m?.estoqueMunicaoId && Number(m?.quantidadeEnviada || 0) > 0)
          )
        : [];

      if (rawWeaponBlocks.length === 0 && ammoList.length === 0) {
        connection.release();
        return res.status(400).json({
          error: 'Selecione ao menos uma caixa de armas/materiais ou um lote de munição para gerar os recibos do dia.'
        });
      }

      const cleanDate = normalizeIsoDateOnly(dataAula) || null;
      const serverTodayIso = getBrazilTodayIso();
      if (cleanDate && cleanDate < serverTodayIso) {
        connection.release();
        return res.status(400).json({
          error: 'Não é possível abrir aulas ou emitir recibos de dias anteriores; aulas anteriores a hoje constam como encerradas.'
        });
      }

      const gotBatchLock = await acquireEmitRemessaLock(connection);
      if (!gotBatchLock) {
        connection.release();
        return res.status(409).json({
          error: 'Outro usuário está emitindo recibos neste instante. Aguarde um segundo e tente novamente.'
        });
      }
      let hasBatchEmitLock = true;
      const releaseBatchConn = async () => {
        if (hasBatchEmitLock) {
          hasBatchEmitLock = false;
          await releaseEmitRemessaLock(connection);
        }
        connection.release();
      };

      await connection.beginTransaction();

      const createdRemessaIds: string[] = [];
      const usedCaixaIdsInBatch = new Set<string>();
      const seenWeaponLessonKeysInBatch = new Set<string>();
      const seenAmmoLessonKeysInBatch = new Set<string>();
      const batchReservedByStock = new Map<string, number>();

      // A) Recibo(s) de Armas e Materiais (1 folha separada por recibo/arma/turma)
      for (let wIdx = 0; wIdx < rawWeaponBlocks.length; wIdx++) {
        const wBlock = rawWeaponBlocks[wIdx];
        const prof = await fetchDbUser(pool, { id: String(wBlock.professorUserId || '') });
        if (!prof) {
          await connection.rollback();
          await releaseBatchConn();
          return res.status(400).json({
            error: `Selecione um professor recebedor válido para o recibo de armas e materiais #${wIdx + 1}.`
          });
        }

        const remessaId = `gc-rem-am-${Date.now()}-${wIdx}-${Math.random().toString(36).slice(2, 6)}`;
        const protocolo = buildProtocolo('GC-AM');
        const nowIso = new Date().toISOString();
        const sigHash = makeSignatureHash(protocolo, meafUser.id, meafUser.masp, 'REMETENTE', nowIso);
        const turmaLabel = String(wBlock.turmaCodigo || 'Turma').trim();
        const numAulaW = Math.max(1, Math.trunc(Number(wBlock.numeroAula || 1)));
        const equipeFinal = String(wBlock.professoresEquipeNomes || prof.name).trim();

        const weaponLessonBatchKey = [
          String(wBlock.cursoId || '').trim(),
          normalizeMatchKey(turmaLabel),
          numAulaW,
          normalizeText(wBlock.siglaDisciplina),
          normalizeTimeHHMM(wBlock.horarioInicio)
        ].join('|');
        if (seenWeaponLessonKeysInBatch.has(weaponLessonBatchKey)) {
          await connection.rollback();
          await releaseBatchConn();
          return res.status(409).json({
            error: `Recibo duplicado no lote: a Turma ${turmaLabel} • Aula ${numAulaW} foi incluída mais de uma vez para armas/materiais.`
          });
        }
        seenWeaponLessonKeysInBatch.add(weaponLessonBatchKey);

        const dupWeaponRemessa = await findDuplicateActiveRemessa(connection, {
          dataAula: cleanDate,
          cursoId: wBlock.cursoId || null,
          cursoNome: wBlock.cursoNome || null,
          turmaCodigo: turmaLabel,
          numeroAula: numAulaW,
          siglaDisciplina: wBlock.siglaDisciplina || null,
          horarioInicio: wBlock.horarioInicio || null,
          category: 'ARMAS_MATERIAIS'
        });
        if (dupWeaponRemessa) {
          await connection.rollback();
          await releaseBatchConn();
          return res.status(409).json({
            error: `Recibo duplicado bloqueado: já existe uma remessa de armas/materiais (${dupWeaponRemessa.protocolo}, emitida por ${dupWeaponRemessa.remetenteNome}) para a Turma ${turmaLabel} • Aula ${numAulaW} nesta data.`
          });
        }

        const selectedCaixaIds: string[] = Array.from(
          new Set(wBlock.caixaIds.map((c: any) => String(c || '').trim()).filter(Boolean))
        );

        const caixasSnapshots: any[] = [];
        for (const cId of selectedCaixaIds) {
          if (usedCaixaIdsInBatch.has(cId)) {
            await connection.rollback();
            await releaseBatchConn();
            return res.status(400).json({
              error: 'A mesma caixa de armas/materiais não pode ser incluída em dois recibos simultâneos.'
            });
          }
          usedCaixaIdsInBatch.add(cId);

          const [cRows]: any = await connection.query(
            'SELECT * FROM GESTAO_CURSOS_CAIXAS WHERE ID_CAIXA = ? FOR UPDATE',
            [cId]
          );
          if (!cRows || cRows.length === 0) {
            await connection.rollback();
            await releaseBatchConn();
            return res.status(404).json({ error: `Caixa não encontrada (${cId}).` });
          }
          const box = cRows[0];
          if (box.STATUS_CAIXA !== 'No Cofre') {
            await connection.rollback();
            await releaseBatchConn();
            return res.status(409).json({
              error: `A caixa "${box.NOME_CAIXA}" não está disponível no cofre (status: ${box.STATUS_CAIXA}).`
            });
          }
          const activeBoxRef = await findActiveRemessaUsingBox(connection, cId);
          if (activeBoxRef) {
            await connection.rollback();
            await releaseBatchConn();
            return res.status(409).json({
              error: `A caixa "${box.NOME_CAIXA}" já foi remetida no protocolo ${activeBoxRef.protocolo} (por ${activeBoxRef.remetenteNome}).`
            });
          }

          const [boxItems]: any = await connection.query(
            `SELECT
               i.TIPO_ITEM as tipoItem, i.ARMA_ID as armaId, i.MATERIAL_ID as materialId,
               i.COFRE_ORIGEM_ID as cofreOrigemId, i.QUANTIDADE as quantidade, i.DESCRICAO_SNAPSHOT as descricaoSnapshot,
               a.TIPO_ARMAS as weaponType, a.FABRICANTE_ARMAS as weaponManufacturer, a.MODELO_ARMAS as weaponModel,
               a.CALIBRE_ARMAS as weaponCaliber, a.NUMERO_SERIE_ARMAS as weaponSerialNumber, a.STATUS_ARMAS as weaponStatus,
               m.NOME_MATERIAIS as materialNome, m.TIPO_MATERIAL_NOME_MATERIAIS as materialTipoNome,
               m.QUANTIDADE_DISPONIVEL_MATERIAIS as materialDisp
             FROM GESTAO_CURSOS_CAIXA_ITENS i
             LEFT JOIN ARMAS a ON a.ID_ARMAS = i.ARMA_ID
             LEFT JOIN MATERIAIS m ON m.ID_MATERIAIS = i.MATERIAL_ID
             WHERE i.CAIXA_ID = ?`,
            [cId]
          );

          const snapshotArr: any[] = [];
          for (const it of boxItems || []) {
            if (it.tipoItem === 'ARMA') {
              if (it.weaponStatus !== 'No Cofre') {
                await connection.rollback();
                await releaseBatchConn();
                return res.status(409).json({
                  error: `Arma S/N ${it.weaponSerialNumber} da caixa "${box.NOME_CAIXA}" não está "No Cofre".`
                });
              }
              snapshotArr.push({
                tipoItem: 'ARMA',
                armaId: it.armaId,
                cofreOrigemId: it.cofreOrigemId || null,
                quantidade: 1,
                weaponType: it.weaponType || '',
                weaponManufacturer: it.weaponManufacturer || '',
                weaponModel: it.weaponModel || '',
                weaponCaliber: it.weaponCaliber || '',
                weaponSerialNumber: it.weaponSerialNumber || ''
              });
            } else {
              const needQty = Number(it.quantidade || 1);
              if (Number(it.materialDisp || 0) < needQty) {
                await connection.rollback();
                await releaseBatchConn();
                return res.status(409).json({
                  error: `Saldo insuficiente de "${it.materialNome}" no Cofre de Materiais.`
                });
              }
              const descCompleta =
                it.materialTipoNome && !normalizeText(it.materialNome).startsWith(normalizeText(it.materialTipoNome))
                  ? `${it.materialTipoNome} - ${it.materialNome}`
                  : String(it.materialNome || it.descricaoSnapshot || 'Material');
              snapshotArr.push({
                tipoItem: 'MATERIAL',
                materialId: it.materialId,
                cofreOrigemId: it.cofreOrigemId || null,
                quantidade: needQty,
                materialNome: it.materialNome || '',
                materialTipoNome: it.materialTipoNome || '',
                materialDescricaoCompleta: descCompleta
              });
            }
          }

          caixasSnapshots.push({
            caixaId: box.ID_CAIXA,
            caixaNome: box.NOME_CAIXA,
            tipoCaixa: box.TIPO_CAIXA,
            itensSnapshot: snapshotArr
          });
        }

        await connection.query(
          `INSERT INTO GESTAO_CURSOS_REMESSAS
            (ID_REMESSA, PROTOCOLO, TIPO_RECIBO, TIPO_CURSO, CURSO_ID, CURSO_NOME, TURMA_ID, TURMA_CODIGO,
             QUANTIDADE_ALUNOS, PLANO_AULA_ID, PLANO_AULA_NOME, NUMERO_AULA, TITULO_AULA, CLASSIFICACAO_AULA,
             DATA_AULA, HORARIO_INICIO, HORARIO_FIM, SALA_AULA, SIGLA_DISCIPLINA, LOCAL_ENTREGA,
             UNIDADE_ID, DEPARTAMENTO_ID, STATUS_REMESSA,
             REMETENTE_USER_ID, REMETENTE_NOME, REMETENTE_MASP, ASSINATURA_REMETENTE_HASH, ASSINATURA_REMETENTE_EM,
             PROFESSOR_USER_ID, PROFESSOR_NOME, PROFESSOR_MASP, PROFESSORES_EQUIPE_NOMES, OBSERVACOES)
           VALUES (?, ?, 'ARMAS_MATERIAIS', 'Formação', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'EM_MAOS',
                   ?, ?, 'AGUARDANDO_ASSINATURA_PROFESSOR', ?, ?, ?, ?, NOW(), ?, ?, ?, ?, ?)`,
          [
            remessaId,
            protocolo,
            wBlock.cursoId || null,
            wBlock.cursoNome || 'Curso de Formação',
            wBlock.turmaId || null,
            turmaLabel,
            Math.max(0, Math.trunc(Number(wBlock.quantidadeAlunos || 0))),
            wBlock.planoAulaId || null,
            wBlock.planoAulaNome || null,
            Math.max(1, Math.trunc(Number(wBlock.numeroAula || 1))),
            wBlock.tituloAula ? String(wBlock.tituloAula).slice(0, 250) : null,
            wBlock.classificacaoAula || 'MANEJO',
            cleanDate,
            wBlock.horarioInicio ? String(wBlock.horarioInicio).slice(0, 16) : null,
            wBlock.horarioFim ? String(wBlock.horarioFim).slice(0, 16) : null,
            wBlock.salaAula ? String(wBlock.salaAula).slice(0, 120) : null,
            wBlock.siglaDisciplina ? String(wBlock.siglaDisciplina).slice(0, 60) : null,
            meafUser.unitId,
            meafUser.departmentId || null,
            meafUser.id,
            meafUser.name,
            meafUser.masp,
            sigHash,
            prof.id,
            prof.name,
            prof.masp,
            equipeFinal.slice(0, 490),
            wBlock.observacoes ? String(wBlock.observacoes).slice(0, 1000) : null
          ]
        );

        for (let i = 0; i < caixasSnapshots.length; i++) {
          const cs = caixasSnapshots[i];
          const rcId = `gc-rc-${Date.now()}-${wIdx}-${i}-${Math.random().toString(36).slice(2, 6)}`;
          await connection.query(
            `INSERT INTO GESTAO_CURSOS_REMESSA_CAIXAS
              (ID, REMESSA_ID, CAIXA_ID, CAIXA_NOME, TIPO_CAIXA, ITENS_SNAPSHOT_JSON)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [rcId, remessaId, cs.caixaId, cs.caixaNome, cs.tipoCaixa, JSON.stringify(cs.itensSnapshot)]
          );
          await connection.query(
            `UPDATE GESTAO_CURSOS_CAIXAS
             SET STATUS_CAIXA = 'Aguardando Assinatura', REMESSA_ATIVA_ID = ?, TURMA_ATUAL = ?, PROFESSORES_ATUAIS = ?
             WHERE ID_CAIXA = ?`,
            [remessaId, turmaLabel, equipeFinal.slice(0, 490), cs.caixaId]
          );
        }

        createdRemessaIds.push(remessaId);
      }

      // B) 1 Recibo de Munições separado por aula (com margem sugerida de +10%)
      for (let idx = 0; idx < ammoList.length; idx++) {
        const aBlock = ammoList[idx];
        const prof = await fetchDbUser(pool, { id: String(aBlock.professorUserId || '') });
        if (!prof) {
          await connection.rollback();
          await releaseBatchConn();
          return res.status(400).json({
            error: `Selecione um professor recebedor válido para a aula ${aBlock.numeroAula || idx + 1} (Turma ${aBlock.turmaCodigo || ''}).`
          });
        }

        const remessaId = `gc-rem-mun-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
        const protocolo = buildProtocolo('GC-MUN');
        const nowIso = new Date().toISOString();
        const sigHash = makeSignatureHash(protocolo, meafUser.id, meafUser.masp, 'REMETENTE', nowIso);
        const turmaLabel = String(aBlock.turmaCodigo || 'Turma').trim();
        const numAulaA = Math.max(1, Math.trunc(Number(aBlock.numeroAula || 1)));
        const equipeFinal = String(aBlock.professoresEquipeNomes || prof.name).trim();

        const ammoLessonBatchKey = [
          String(aBlock.cursoId || '').trim(),
          normalizeMatchKey(turmaLabel),
          numAulaA,
          normalizeText(aBlock.siglaDisciplina),
          normalizeTimeHHMM(aBlock.horarioInicio)
        ].join('|');
        if (seenAmmoLessonKeysInBatch.has(ammoLessonBatchKey)) {
          await connection.rollback();
          await releaseBatchConn();
          return res.status(409).json({
            error: `Recibo duplicado no lote: a Turma ${turmaLabel} • Aula ${numAulaA} foi incluída mais de uma vez para munições.`
          });
        }
        seenAmmoLessonKeysInBatch.add(ammoLessonBatchKey);

        const dupAmmoRemessa = await findDuplicateActiveRemessa(connection, {
          dataAula: cleanDate,
          cursoId: aBlock.cursoId || null,
          cursoNome: aBlock.cursoNome || null,
          turmaCodigo: turmaLabel,
          numeroAula: numAulaA,
          siglaDisciplina: aBlock.siglaDisciplina || null,
          horarioInicio: aBlock.horarioInicio || null,
          category: 'MUNICOES'
        });
        if (dupAmmoRemessa) {
          await connection.rollback();
          await releaseBatchConn();
          return res.status(409).json({
            error: `Recibo duplicado bloqueado: já existe uma remessa de munições (${dupAmmoRemessa.protocolo}, emitida por ${dupAmmoRemessa.remetenteNome}) para a Turma ${turmaLabel} • Aula ${numAulaA} nesta data.`
          });
        }

        const munEntries: any[] = [];
        for (const mReq of aBlock.municoes || []) {
          const qty = Math.trunc(Number(mReq?.quantidadeEnviada || 0));
          if (!mReq?.estoqueMunicaoId || qty <= 0) continue;

          const [stRows]: any = await connection.query(
            `SELECT e.ID_ESTOQUE_MUNICOES as id, e.CALIBRE_ID_ESTOQUE_MUNICOES as calibreId,
                    e.COFRE_ID_ESTOQUE_MUNICOES as cofreId, e.UNIDADE_ID_ESTOQUE_MUNICOES as unitId,
                    e.QUANTIDADE_ESTOQUE_MUNICOES as quantidade, e.FABRICANTE_MUNICAO as fabricante,
                    e.LOTE_MUNICAO as lote, e.TIPO_MUNICAO as tipoMunicao,
                    cal.NOME_CALIBRES as calibreNome, cof.CODIGO_COFRES as cofreCodigo, un.NOME_UNIDADES as unitName
             FROM ESTOQUE_MUNICOES e
             LEFT JOIN CALIBRES cal ON cal.ID_CALIBRES = e.CALIBRE_ID_ESTOQUE_MUNICOES
             LEFT JOIN COFRES cof ON cof.ID_COFRES = e.COFRE_ID_ESTOQUE_MUNICOES
             LEFT JOIN UNIDADES un ON un.ID_UNIDADES = e.UNIDADE_ID_ESTOQUE_MUNICOES
             WHERE e.ID_ESTOQUE_MUNICOES = ?
             FOR UPDATE`,
            [String(mReq.estoqueMunicaoId)]
          );
          if (!stRows || stRows.length === 0) {
            await connection.rollback();
            await releaseBatchConn();
            return res.status(400).json({ error: 'Lote de munição não encontrado no Cofre Munições.' });
          }
          const st = stRows[0];
          if (!isMeafUnitNameOrId(st.unitId, st.unitName)) {
            await connection.rollback();
            await releaseBatchConn();
            return res.status(400).json({ error: `O lote ${st.calibreNome} não pertence à unidade MEAF.` });
          }
          const pendingReserved = await getPendingReservedAmmoQty(connection, st.id);
          const alreadyInBatch = batchReservedByStock.get(st.id) || 0;
          const effectiveAvail = Math.max(0, Number(st.quantidade || 0) - pendingReserved - alreadyInBatch);
          if (effectiveAvail < qty) {
            await connection.rollback();
            await releaseBatchConn();
            return res.status(409).json({
              error: `Saldo insuficiente de ${st.calibreNome} no cofre ${st.cofreCodigo || ''} (livre: ${effectiveAvail}, reservado em remessas pendentes: ${pendingReserved}, solicitado: ${qty}).`
            });
          }
          batchReservedByStock.set(st.id, alreadyInBatch + qty);

          munEntries.push({
            estoqueMunicaoId: st.id,
            cofreId: st.cofreId,
            cofreCodigo: st.cofreCodigo || null,
            calibreId: st.calibreId,
            calibreNome: st.calibreNome || st.calibreId,
            fabricante: st.fabricante || null,
            lote: st.lote || null,
            tipoMunicao: st.tipoMunicao || null,
            quantidadePrevista: Math.trunc(Number(mReq.quantidadePrevista || qty)),
            quantidadeEnviada: qty,
            margem10Pct: Math.max(0, Math.trunc(Number(mReq.margem10Pct || 0))),
            qtdArredondada: Math.trunc(Number(mReq.qtdArredondada || 0)),
            margemExtraMeaf: Math.max(0, Math.trunc(Number(mReq.margemExtraMeaf || 0)))
          });
        }

        if (munEntries.length === 0) continue;

        await connection.query(
          `INSERT INTO GESTAO_CURSOS_REMESSAS
            (ID_REMESSA, PROTOCOLO, TIPO_RECIBO, TIPO_CURSO, CURSO_ID, CURSO_NOME, TURMA_ID, TURMA_CODIGO,
             QUANTIDADE_ALUNOS, PLANO_AULA_ID, PLANO_AULA_NOME, NUMERO_AULA, TITULO_AULA, CLASSIFICACAO_AULA,
             DATA_AULA, HORARIO_INICIO, HORARIO_FIM, SALA_AULA, SIGLA_DISCIPLINA, LOCAL_ENTREGA,
             UNIDADE_ID, DEPARTAMENTO_ID, STATUS_REMESSA,
             REMETENTE_USER_ID, REMETENTE_NOME, REMETENTE_MASP, ASSINATURA_REMETENTE_HASH, ASSINATURA_REMETENTE_EM,
             PROFESSOR_USER_ID, PROFESSOR_NOME, PROFESSOR_MASP, PROFESSORES_EQUIPE_NOMES, OBSERVACOES)
           VALUES (?, ?, 'MUNICOES', 'Formação', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'EM_MAOS',
                   ?, ?, 'AGUARDANDO_ASSINATURA_PROFESSOR', ?, ?, ?, ?, NOW(), ?, ?, ?, ?, ?)`,
          [
            remessaId,
            protocolo,
            aBlock.cursoId || null,
            aBlock.cursoNome || 'Curso de Formação',
            aBlock.turmaId || null,
            turmaLabel,
            Math.max(0, Math.trunc(Number(aBlock.quantidadeAlunos || 0))),
            aBlock.planoAulaId || null,
            aBlock.planoAulaNome || null,
            Math.max(1, Math.trunc(Number(aBlock.numeroAula || 1))),
            aBlock.tituloAula ? String(aBlock.tituloAula).slice(0, 250) : null,
            aBlock.classificacaoAula || 'TIRO',
            cleanDate,
            aBlock.horarioInicio ? String(aBlock.horarioInicio).slice(0, 16) : null,
            aBlock.horarioFim ? String(aBlock.horarioFim).slice(0, 16) : null,
            aBlock.salaAula ? String(aBlock.salaAula).slice(0, 120) : null,
            aBlock.siglaDisciplina ? String(aBlock.siglaDisciplina).slice(0, 60) : null,
            meafUser.unitId,
            meafUser.departmentId || null,
            meafUser.id,
            meafUser.name,
            meafUser.masp,
            sigHash,
            prof.id,
            prof.name,
            prof.masp,
            equipeFinal.slice(0, 490),
            aBlock.observacoes ? String(aBlock.observacoes).slice(0, 1000) : null
          ]
        );

        for (let mIdx = 0; mIdx < munEntries.length; mIdx++) {
          const mr = munEntries[mIdx];
          const rmId = `gc-rm-${Date.now()}-${idx}-${mIdx}-${Math.random().toString(36).slice(2, 5)}`;
          await connection.query(
            `INSERT INTO GESTAO_CURSOS_REMESSA_MUNICOES
              (ID, REMESSA_ID, ESTOQUE_MUNICAO_ID, COFRE_ID, COFRE_CODIGO, CALIBRE_ID, CALIBRE_NOME,
               FABRICANTE, LOTE, TIPO_MUNICAO, QUANTIDADE_PREVISTA, QUANTIDADE_ENVIADA,
               MARGEM_10_PCT, QTD_ARREDONDADA, MARGEM_EXTRA_MEAF, DEBITADA_COFRE)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
            [
              rmId,
              remessaId,
              mr.estoqueMunicaoId,
              mr.cofreId,
              mr.cofreCodigo,
              mr.calibreId,
              mr.calibreNome,
              mr.fabricante,
              mr.lote,
              mr.tipoMunicao,
              mr.quantidadePrevista,
              mr.quantidadeEnviada,
              mr.margem10Pct || 0,
              mr.qtdArredondada || 0,
              mr.margemExtraMeaf || 0
            ]
          );
        }

        createdRemessaIds.push(remessaId);
      }

      await connection.commit();
      await releaseBatchConn();

      await insertAuditLog(
        'Cursos',
        'Solicitar',
        `Aulas do Dia (${cleanDate || 'hoje'}): emitidos ${createdRemessaIds.length} recibo(s) separados por ${meafUser.name}`,
        meafUser,
        req.ip
      );

      return res.json({ success: true, remessaIds: createdRemessaIds });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      try {
        await releaseEmitRemessaLock(connection);
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/aulas-do-dia/emitir-lote:', err);
      return res.status(500).json({ error: err.message || 'Erro ao emitir recibos das aulas do dia.' });
    }
  });

  // =========================================================================
  // 9. INICIAR AULA (CONFIRMAR/ALTERAR PROFESSORES + RECEBER MATERIAIS SE PENDENTES)
  // =========================================================================
  apiRouter.post('/gestao-cursos/remessas/:id/iniciar-aula', async (req: Request, res: Response) => {
    const pool = getPool();
    await ensureGestaoCursosSchema(pool);
    const connection = await pool.getConnection();

    try {
      const { id } = req.params;
      const {
        actor,
        professoresConfirmados,
        siblingRemessaIds,
        professorPassword
      } = req.body || {};

      const actorUser = await fetchDbUser(pool, { id: actor?.id, masp: actor?.masp });
      if (!actorUser) {
        connection.release();
        return res.status(401).json({ error: 'Usuário autenticado não localizado.' });
      }

      const allIds = Array.from(
        new Set([id, ...(Array.isArray(siblingRemessaIds) ? siblingRemessaIds : [])].map((x) => String(x || '').trim()).filter(Boolean))
      );

      await connection.beginTransaction();

      const cleanProfs = String(professoresConfirmados || actorUser.name).trim().slice(0, 490);
      const serverTodayIso = getBrazilTodayIso();

      for (const remId of allIds) {
        const [remRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_REMESSAS WHERE ID_REMESSA = ? FOR UPDATE',
          [remId]
        );
        if (!remRows || remRows.length === 0) continue;
        const rem = remRows[0];

        const remDateIso = normalizeIsoDateOnly(rem.DATA_AULA);
        if (remDateIso && remDateIso < serverTodayIso) {
          await connection.rollback();
          connection.release();
          return res.status(400).json({
            error: 'Não é possível abrir ou iniciar aulas de dias anteriores; aulas anteriores a hoje constam como encerradas.'
          });
        }

        // Se ainda estiver AGUARDANDO_ASSINATURA_PROFESSOR (ex.: deixada no Cofre do Estande ou emitida hoje),
        // exige a senha EXCLUSIVAMENTE do usuário autenticado na sessão atual!
        if (rem.STATUS_REMESSA === 'AGUARDANDO_ASSINATURA_PROFESSOR') {
          const validPass = checkUserPassword(actorUser, String(professorPassword || ''), hashPassword);
          if (!validPass) {
            await connection.rollback();
            connection.release();
            return res.status(401).json({
              error: `Sua senha eletrônica (${actorUser.name}) é obrigatória para assinar o recebimento do protocolo ${rem.PROTOCOLO} antes de iniciar a aula.`
            });
          }

          const isHandover = Boolean(rem.REMESSA_ORIGEM_ID);
          const [rcRows]: any = await connection.query(
            'SELECT * FROM GESTAO_CURSOS_REMESSA_CAIXAS WHERE REMESSA_ID = ?',
            [remId]
          );

          for (const rc of rcRows || []) {
            const snapshotItems = safeJsonParse<any[]>(rc.ITENS_SNAPSHOT_JSON, []);
            for (const it of snapshotItems) {
              if (it.retiradaPane) continue;
              if (it.tipoItem === 'ARMA' && it.armaId) {
                const [wRows]: any = await connection.query(
                  'SELECT ID_ARMAS, STATUS_ARMAS, NUMERO_SERIE_ARMAS FROM ARMAS WHERE ID_ARMAS = ? FOR UPDATE',
                  [it.armaId]
                );
                if (!wRows || wRows.length === 0) continue;
                const allowed = isHandover ? ['No Cofre', 'Em Aula'] : ['No Cofre'];
                if (!allowed.includes(wRows[0].STATUS_ARMAS)) {
                  await connection.rollback();
                  connection.release();
                  return res.status(409).json({
                    error: `Arma S/N ${wRows[0].NUMERO_SERIE_ARMAS} indisponível (status: ${wRows[0].STATUS_ARMAS}).`
                  });
                }
                const locNote = `Em Aula | Turma: ${rem.TURMA_CODIGO} | Professores: ${cleanProfs} | Caixa: ${rc.CAIXA_NOME} | Prot.: ${rem.PROTOCOLO}`;
                await connection.query(
                  `UPDATE ARMAS
                   SET STATUS_ARMAS = 'Em Aula',
                       OBSERVACAO_LOCALIZACAO_ARMAS = ?,
                       LOCAL_ANTERIOR_COFRE_ID_ARMAS = COALESCE(COFRE_ID_ARMAS, LOCAL_ANTERIOR_COFRE_ID_ARMAS)
                   WHERE ID_ARMAS = ?`,
                  [locNote.slice(0, 250), it.armaId]
                );
              } else if (it.tipoItem === 'MATERIAL' && it.materialId) {
                const qty = Math.max(1, Math.trunc(Number(it.quantidade || 1)));
                const [mRows]: any = await connection.query(
                  'SELECT ID_MATERIAIS, NOME_MATERIAIS, QUANTIDADE_DISPONIVEL_MATERIAIS, OBSERVACAO_AULA_MATERIAIS FROM MATERIAIS WHERE ID_MATERIAIS = ? FOR UPDATE',
                  [it.materialId]
                );
                if (!mRows || mRows.length === 0) continue;
                const entryNote = `Turma: ${rem.TURMA_CODIGO} | Professores: ${cleanProfs} | Caixa: ${rc.CAIXA_NOME} (${qty} un.)`;
                if (isHandover) {
                  await connection.query(
                    'UPDATE MATERIAIS SET OBSERVACAO_AULA_MATERIAIS = ? WHERE ID_MATERIAIS = ?',
                    [entryNote.slice(0, 495), it.materialId]
                  );
                } else {
                  if (Number(mRows[0].QUANTIDADE_DISPONIVEL_MATERIAIS || 0) < qty) {
                    await connection.rollback();
                    connection.release();
                    return res.status(409).json({
                      error: `Saldo insuficiente de "${mRows[0].NOME_MATERIAIS}" no Cofre de Materiais.`
                    });
                  }
                  const existing = String(mRows[0].OBSERVACAO_AULA_MATERIAIS || '').trim();
                  const merged = existing ? `${existing} ;; ${entryNote}` : entryNote;
                  await connection.query(
                    `UPDATE MATERIAIS
                     SET QUANTIDADE_DISPONIVEL_MATERIAIS = QUANTIDADE_DISPONIVEL_MATERIAIS - ?,
                         QUANTIDADE_EM_USO_MATERIAIS = QUANTIDADE_EM_USO_MATERIAIS + ?,
                         QUANTIDADE_EM_AULA_MATERIAIS = COALESCE(QUANTIDADE_EM_AULA_MATERIAIS, 0) + ?,
                         OBSERVACAO_AULA_MATERIAIS = ?
                     WHERE ID_MATERIAIS = ?`,
                    [qty, qty, qty, merged.slice(0, 495), it.materialId]
                  );
                }
              }
            }

            await connection.query(
              `UPDATE GESTAO_CURSOS_CAIXAS
               SET STATUS_CAIXA = 'Em Aula', REMESSA_ATIVA_ID = ?, TURMA_ATUAL = ?, PROFESSORES_ATUAIS = ?
               WHERE ID_CAIXA = ?`,
              [remId, rem.TURMA_CODIGO, cleanProfs, rc.CAIXA_ID]
            );
          }

          // Debitar munições se ainda não debitadas
          const [rmRows]: any = await connection.query(
            'SELECT * FROM GESTAO_CURSOS_REMESSA_MUNICOES WHERE REMESSA_ID = ? AND DEBITADA_COFRE = 0',
            [remId]
          );
          for (const rm of rmRows || []) {
            const qtyToDeduct = Math.max(0, Math.trunc(Number(rm.QUANTIDADE_ENVIADA || 0)));
            if (qtyToDeduct <= 0) continue;
            const [stRows]: any = await connection.query(
              `SELECT ID_ESTOQUE_MUNICOES, QUANTIDADE_ESTOQUE_MUNICOES, CALIBRE_ID_ESTOQUE_MUNICOES,
                      COFRE_ID_ESTOQUE_MUNICOES, DEPARTAMENTO_ID_ESTOQUE_MUNICOES, UNIDADE_ID_ESTOQUE_MUNICOES
               FROM ESTOQUE_MUNICOES WHERE ID_ESTOQUE_MUNICOES = ? FOR UPDATE`,
              [rm.ESTOQUE_MUNICAO_ID]
            );
            if (!stRows || stRows.length === 0 || Number(stRows[0].QUANTIDADE_ESTOQUE_MUNICOES || 0) < qtyToDeduct) {
              await connection.rollback();
              connection.release();
              return res.status(409).json({
                error: `Saldo insuficiente de ${rm.CALIBRE_NOME} no Cofre Munições para o protocolo ${rem.PROTOCOLO}.`
              });
            }
            const st = stRows[0];
            await connection.query(
              'UPDATE ESTOQUE_MUNICOES SET QUANTIDADE_ESTOQUE_MUNICOES = QUANTIDADE_ESTOQUE_MUNICOES - ? WHERE ID_ESTOQUE_MUNICOES = ?',
              [qtyToDeduct, st.ID_ESTOQUE_MUNICOES]
            );
            await connection.query(
              'UPDATE GESTAO_CURSOS_REMESSA_MUNICOES SET DEBITADA_COFRE = 1, DATA_DEBITO = NOW() WHERE ID = ?',
              [rm.ID]
            );

            const ammoMovId = `ammo-gc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            const motivo = `(Início de Aula) ${rem.CURSO_NOME || 'CFTP'} • Turma ${rem.TURMA_CODIGO} • Aula ${rem.NUMERO_AULA} • Prof. ${cleanProfs}`;
            try {
              await connection.query(
                `INSERT INTO MOVIMENTACOES_MUNICOES
                  (ID_MOVIMENTACOES_MUNICOES, CALIBRE_ID_MOVIMENTACOES_MUNICOES, COFRE_ID_MOVIMENTACOES_MUNICOES,
                   UNIDADE_ID_MOVIMENTACOES_MUNICOES, DEPARTAMENTO_ID_MOVIMENTACOES_MUNICOES,
                   TIPO_MOVIMENTACOES_MUNICOES, QUANTIDADE_MOVIMENTACOES_MUNICOES,
                   DESTINATARIO_OU_MOTIVO_MOVIMENTACOES_MUNICOES,
                   TIPO_RESPONSAVEL_MOVIMENTACOES_MUNICOES, RESPONSAVEL_USUARIO_ID_MOVIMENTACOES_MUNICOES,
                   RESPONSAVEL_NOME_MOVIMENTACOES_MUNICOES, RESPONSAVEL_MASP_MOVIMENTACOES_MUNICOES,
                   USUARIO_ID_MOVIMENTACOES_MUNICOES, NOME_USUARIO_MOVIMENTACOES_MUNICOES,
                   OBSERVACAO_MOVIMENTACOES_MUNICOES, DATA_CRIACAO_MOVIMENTACOES_MUNICOES)
                 VALUES (?, ?, ?, ?, ?, 'Saída', ?, ?, 'SISTEMA', ?, ?, ?, ?, ?, ?, NOW())`,
                [
                  ammoMovId,
                  st.CALIBRE_ID_ESTOQUE_MUNICOES,
                  st.COFRE_ID_ESTOQUE_MUNICOES,
                  st.UNIDADE_ID_ESTOQUE_MUNICOES || rem.UNIDADE_ID,
                  st.DEPARTAMENTO_ID_ESTOQUE_MUNICOES || rem.DEPARTAMENTO_ID,
                  qtyToDeduct,
                  motivo.slice(0, 250),
                  actorUser.id,
                  actorUser.name,
                  actorUser.masp,
                  rem.REMETENTE_USER_ID,
                  rem.REMETENTE_NOME,
                  `Protocolo ${rem.PROTOCOLO} • Assinado ao iniciar aula`
                ]
              );
            } catch {}
          }

          if (isHandover && rem.REMESSA_ORIGEM_ID) {
            await connection.query(
              'UPDATE GESTAO_CURSOS_REMESSA_CAIXAS SET DEVOLVIDA = 1, DATA_DEVOLUCAO = NOW() WHERE REMESSA_ID = ?',
              [rem.REMESSA_ORIGEM_ID]
            );
            await connection.query(
              `UPDATE GESTAO_CURSOS_REMESSAS
               SET STATUS_REMESSA = 'DEVOLVIDA', DEVOLUCAO_ASSINADA_COFRE_EM = NOW(),
                   RECEBIDO_DEVOLUCAO_USER_ID = ?, RECEBIDO_DEVOLUCAO_NOME = ?
               WHERE ID_REMESSA = ?`,
              [actorUser.id, actorUser.name, rem.REMESSA_ORIGEM_ID]
            );
          }

          const profSigHash = makeSignatureHash(rem.PROTOCOLO, actorUser.id, actorUser.masp, 'PROFESSOR', new Date().toISOString());
          await connection.query(
            `UPDATE GESTAO_CURSOS_REMESSAS
             SET STATUS_REMESSA = 'AULA_INICIADA',
                 ASSINATURA_PROFESSOR_HASH = ?,
                 ASSINATURA_PROFESSOR_EM = NOW(),
                 AULA_INICIADA_EM = NOW(),
                 AULA_INICIADA_POR_ID = ?,
                 PROFESSORES_EQUIPE_NOMES = ?,
                 PROFESSORES_CONFIRMADOS = ?
             WHERE ID_REMESSA = ?`,
            [profSigHash, actorUser.id, cleanProfs, cleanProfs, remId]
          );
        } else if (rem.STATUS_REMESSA === 'EM_AULA' || rem.STATUS_REMESSA === 'AULA_INICIADA') {
          await connection.query(
            `UPDATE GESTAO_CURSOS_REMESSAS
             SET STATUS_REMESSA = 'AULA_INICIADA',
                 AULA_INICIADA_EM = COALESCE(AULA_INICIADA_EM, NOW()),
                 AULA_INICIADA_POR_ID = COALESCE(AULA_INICIADA_POR_ID, ?),
                 PROFESSORES_EQUIPE_NOMES = ?,
                 PROFESSORES_CONFIRMADOS = ?
             WHERE ID_REMESSA = ?`,
            [actorUser.id, cleanProfs, cleanProfs, remId]
          );

          // Atualizar hover de professores nas caixas e armas em aula
          await connection.query(
            'UPDATE GESTAO_CURSOS_CAIXAS SET PROFESSORES_ATUAIS = ? WHERE REMESSA_ATIVA_ID = ?',
            [cleanProfs, remId]
          );
          const [rcRows]: any = await connection.query(
            'SELECT CAIXA_NOME, ITENS_SNAPSHOT_JSON FROM GESTAO_CURSOS_REMESSA_CAIXAS WHERE REMESSA_ID = ?',
            [remId]
          );
          for (const rc of rcRows || []) {
            const items = safeJsonParse<any[]>(rc.ITENS_SNAPSHOT_JSON, []);
            for (const it of items) {
              if (it.retiradaPane) continue;
              if (it.tipoItem === 'ARMA' && it.armaId) {
                const locNote = `Em Aula | Turma: ${rem.TURMA_CODIGO} | Professores: ${cleanProfs} | Caixa: ${rc.CAIXA_NOME} | Prot.: ${rem.PROTOCOLO}`;
                await connection.query(
                  "UPDATE ARMAS SET OBSERVACAO_LOCALIZACAO_ARMAS = ? WHERE ID_ARMAS = ? AND STATUS_ARMAS = 'Em Aula'",
                  [locNote.slice(0, 250), it.armaId]
                );
              }
            }
          }
        }
      }

      await connection.commit();
      connection.release();

      await insertAuditLog(
        'Cursos',
        'Editar',
        `Aula iniciada por ${actorUser.name} • Professores confirmados: ${cleanProfs}`,
        actorUser,
        req.ip
      );

      return res.json({ success: true });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/remessas/:id/iniciar-aula:', err);
      return res.status(500).json({ error: err.message || 'Erro ao iniciar aula.' });
    }
  });

  // =========================================================================
  // 10. REGISTRAR PANE / DEFEITO DE ARMA DURANTE A AULA
  //     - Identifica automaticamente a caixa pelo número de série
  //     - Retira a arma da caixa e marca observação oficial para o recibo
  //     - Registra tiros acumulados (aulas anteriores + tiros aproximados nesta aula)
  // =========================================================================
  // Helper transacional reutilizado tanto no botão PANE durante a aula quanto no encerramento da aula
  const registerWeaponPaneInTx = async (
    connection: any,
    params: {
      remessaId: string;
      rem: any;
      numeroSerie: string;
      defeitoTipo: string;
      defeitoDescricao?: string | null;
      tirosNaAula: number;
      actorUser: VerifiedDbUser;
    }
  ): Promise<{
    ok: true;
    paneId: string;
    caixaId: string;
    caixaNome: string;
    armaId: string;
    numeroSerieArma: string;
    tipoArma: string;
    calibreArma: string;
    fabricanteArma: string;
    modeloArma: string;
    defeitoTipo: string;
    defeitoDescricao: string | null;
    tirosAulaPane: number;
    tirosAcumuladosTotal: number;
    fraseRecibo: string;
  } | { ok: false; status: number; error: string }> => {
    const cleanSerial = String(params.numeroSerie || '').trim();
    if (!cleanSerial) {
      return { ok: false, status: 400, error: 'Informe o número de série da arma que apresentou pane.' };
    }
    const cleanDefeito = String(params.defeitoTipo || '').trim();
    if (!ALLOWED_DEFEITOS_PANE.has(cleanDefeito)) {
      return {
        ok: false,
        status: 400,
        error: 'Selecione um tipo de defeito válido (Ejeção, Extração, Percussão, Parada de Cano, Desconhecido ou Outros).'
      };
    }
    if (
      params.tirosNaAula === undefined ||
      params.tirosNaAula === null ||
      !Number.isFinite(Number(params.tirosNaAula)) ||
      Number(params.tirosNaAula) < 0
    ) {
      return {
        ok: false,
        status: 400,
        error: `Informe a quantidade de tiros aproximados antes da pane para a arma ${cleanSerial}.`
      };
    }

    const cleanDesc = params.defeitoDescricao ? String(params.defeitoDescricao).trim().slice(0, 200) : null;
    const cleanTirosAula = Math.max(0, Math.trunc(Number(params.tirosNaAula)));

    const [rcRows]: any = await connection.query(
      'SELECT * FROM GESTAO_CURSOS_REMESSA_CAIXAS WHERE REMESSA_ID = ? FOR UPDATE',
      [params.remessaId]
    );

    let foundRc: any = null;
    let foundItemIndex = -1;
    let foundItem: any = null;
    const targetNorm = normalizeText(cleanSerial);

    for (const rc of rcRows || []) {
      const items = safeJsonParse<any[]>(rc.ITENS_SNAPSHOT_JSON, []);
      const idx = items.findIndex(
        (it: any) =>
          it.tipoItem === 'ARMA' &&
          !it.retiradaPane &&
          normalizeText(it.weaponSerialNumber) === targetNorm
      );
      if (idx >= 0) {
        foundRc = rc;
        foundItemIndex = idx;
        foundItem = items[idx];
        break;
      }
    }

    if (!foundRc || !foundItem) {
      return {
        ok: false,
        status: 404,
        error: `A arma de número "${cleanSerial}" não foi encontrada ativa em nenhuma das caixas desta aula.`
      };
    }

    const [wRows]: any = await connection.query(
      'SELECT ID_ARMAS, TIPO_ARMAS, CALIBRE_ARMAS, FABRICANTE_ARMAS, MODELO_ARMAS, NUMERO_SERIE_ARMAS, COFRE_ID_ARMAS, LOCAL_ANTERIOR_COFRE_ID_ARMAS, TIROS_DISPARADOS_ARMAS FROM ARMAS WHERE ID_ARMAS = ? FOR UPDATE',
      [foundItem.armaId]
    );
    const weapon = wRows?.[0] || {
      ID_ARMAS: foundItem.armaId,
      TIPO_ARMAS: foundItem.weaponType,
      CALIBRE_ARMAS: foundItem.weaponCaliber,
      FABRICANTE_ARMAS: foundItem.weaponManufacturer,
      MODELO_ARMAS: foundItem.weaponModel,
      NUMERO_SERIE_ARMAS: foundItem.weaponSerialNumber,
      COFRE_ID_ARMAS: null,
      LOCAL_ANTERIOR_COFRE_ID_ARMAS: null,
      TIROS_DISPARADOS_ARMAS: 0
    };

    // 1) Separar a arma da caixa (GESTAO_CURSOS_CAIXA_ITENS)
    await connection.query(
      'DELETE FROM GESTAO_CURSOS_CAIXA_ITENS WHERE CAIXA_ID = ? AND ARMA_ID = ?',
      [foundRc.CAIXA_ID, weapon.ID_ARMAS]
    );

    // 2) Marcar retirada por pane no snapshot da remessa
    const updatedSnapshot = safeJsonParse<any[]>(foundRc.ITENS_SNAPSHOT_JSON, []);
    updatedSnapshot[foundItemIndex] = {
      ...foundItem,
      retiradaPane: true,
      paneDefeito: cleanDefeito,
      paneDescricao: cleanDesc || undefined,
      paneProfessor: params.actorUser.name,
      paneTirosAula: cleanTirosAula
    };
    await connection.query(
      'UPDATE GESTAO_CURSOS_REMESSA_CAIXAS SET ITENS_SNAPSHOT_JSON = ? WHERE ID = ?',
      [JSON.stringify(updatedSnapshot), foundRc.ID]
    );

    // 3) Calcular tiros acumulados (aulas anteriores da linha + tiros aproximados antes da pane nesta aula)
    const tirosAnteriores = Number(params.rem.TIROS_ACUMULADOS_LINHA || 0);
    const tirosTotalPane = tirosAnteriores + cleanTirosAula;

    // 3.1) Abrir registro EM_ANDAMENTO em MANUTENCOES_ARMAS
    const maintId = `maint-pane-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const originalVaultId = weapon.LOCAL_ANTERIOR_COFRE_ID_ARMAS || weapon.COFRE_ID_ARMAS || null;
    const envioDesc = `Pane em aula CFTP (${cleanDefeito})${cleanDesc ? `: ${cleanDesc}` : ''} • ${cleanTirosAula} tiros aprox. antes da pane • Relatado por Prof. ${params.actorUser.name} (Caixa ${foundRc.CAIXA_NOME || 'N/I'})`;
    await connection.query(
      `INSERT INTO MANUTENCOES_ARMAS
        (ID_MANUTENCOES_ARMAS, ARMA_ID_MANUTENCOES_ARMAS, NUMERO_SERIE_ARMAS, TIPO_MANUTENCAO,
         DATA_ENVIO, ARMEIRO_ENVIO_ID, ARMEIRO_ENVIO_NOME, DESCRICAO_ENVIO,
         TIROS_NO_MOMENTO, STATUS_MANUTENCAO, COFRE_ORIGINAL_ID)
       VALUES (?, ?, ?, 'Interna', CURDATE(), ?, ?, ?, ?, 'EM_ANDAMENTO', ?)`,
      [
        maintId,
        weapon.ID_ARMAS,
        weapon.NUMERO_SERIE_ARMAS,
        params.actorUser.id,
        params.actorUser.name,
        envioDesc.slice(0, 1000),
        Number(weapon.TIROS_DISPARADOS_ARMAS || 0),
        originalVaultId
      ]
    );

    const paneId = `gc-pane-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    await connection.query(
      `INSERT INTO GESTAO_CURSOS_PANES_ARMAS
        (ID_PANE, REMESSA_ID, CAIXA_ID, CAIXA_NOME, ARMA_ID, NUMERO_SERIE_ARMA,
         TIPO_ARMA, CALIBRE_ARMA, FABRICANTE_ARMA, MODELO_ARMA,
         DEFEITO_TIPO, DEFEITO_DESCRICAO, TIROS_AULA_PANE, TIROS_ACUMULADOS_TOTAL,
         PROFESSOR_RELATO_ID, PROFESSOR_RELATO_NOME, PROFESSOR_RELATO_MASP, STATUS_PANE, MANUTENCAO_ID_FK)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'RETIRADA_CAIXA', ?)`,
      [
        paneId,
        params.remessaId,
        foundRc.CAIXA_ID,
        foundRc.CAIXA_NOME,
        weapon.ID_ARMAS,
        weapon.NUMERO_SERIE_ARMAS,
        weapon.TIPO_ARMAS || 'Arma',
        weapon.CALIBRE_ARMAS || '',
        weapon.FABRICANTE_ARMAS || '',
        weapon.MODELO_ARMAS || '',
        cleanDefeito,
        cleanDesc,
        cleanTirosAula,
        tirosTotalPane,
        params.actorUser.id,
        params.actorUser.name,
        params.actorUser.masp,
        maintId
      ]
    );

    // 4) Atualizar status da arma para 'Manutenção' aguardando recebimento no setor MEAF
    const obsArma = `Pane (${cleanDefeito}) - ${cleanTirosAula} tiros aprox. - Separada da caixa ${foundRc.CAIXA_NOME} por Prof. ${params.actorUser.name} | Aguardando MEAF`;
    await connection.query(
      `UPDATE ARMAS
       SET STATUS_ARMAS = 'Manutenção',
           LOCAL_ANTERIOR_COFRE_ID_ARMAS = COALESCE(LOCAL_ANTERIOR_COFRE_ID_ARMAS, COFRE_ID_ARMAS),
           OBSERVACAO_LOCALIZACAO_ARMAS = ?
       WHERE ID_ARMAS = ?`,
      [obsArma.slice(0, 250), weapon.ID_ARMAS]
    );

    const fraseRecibo = `A ${weapon.TIPO_ARMAS || 'Arma'}, de número ${weapon.NUMERO_SERIE_ARMAS}, calibre ${weapon.CALIBRE_ARMAS || 'N/I'}, apresentou defeito (${cleanDefeito}) após aprox. ${cleanTirosAula} tiro(s) e foi separada da caixa pelo professor ${params.actorUser.name}.`;

    return {
      ok: true,
      paneId,
      caixaId: String(foundRc.CAIXA_ID || ''),
      caixaNome: String(foundRc.CAIXA_NOME || ''),
      armaId: String(weapon.ID_ARMAS || ''),
      numeroSerieArma: String(weapon.NUMERO_SERIE_ARMAS || cleanSerial),
      tipoArma: String(weapon.TIPO_ARMAS || 'Arma'),
      calibreArma: String(weapon.CALIBRE_ARMAS || ''),
      fabricanteArma: String(weapon.FABRICANTE_ARMAS || ''),
      modeloArma: String(weapon.MODELO_ARMAS || ''),
      defeitoTipo: cleanDefeito,
      defeitoDescricao: cleanDesc,
      tirosAulaPane: cleanTirosAula,
      tirosAcumuladosTotal: tirosTotalPane,
      fraseRecibo
    };
  };

  apiRouter.post('/gestao-cursos/remessas/:id/registrar-pane', async (req: Request, res: Response) => {
    const pool = getPool();
    await ensureGestaoCursosSchema(pool);
    const connection = await pool.getConnection();

    try {
      const { id } = req.params;
      const { numeroSerie, defeitoTipo, defeitoDescricao, tirosNaAula, actor } = req.body || {};

      const actorUser = await fetchDbUser(pool, { id: actor?.id, masp: actor?.masp });
      if (!actorUser) {
        connection.release();
        return res.status(401).json({ error: 'Usuário autenticado não encontrado.' });
      }

      if (tirosNaAula === undefined || tirosNaAula === null || String(tirosNaAula).trim() === '') {
        connection.release();
        return res.status(400).json({
          error: 'Informe a quantidade de tiros aproximados antes da pane.'
        });
      }

      await connection.beginTransaction();

      const [remRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_REMESSAS WHERE ID_REMESSA = ? FOR UPDATE',
        [id]
      );
      if (!remRows || remRows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Remessa de aula não encontrada.' });
      }
      const rem = remRows[0];

      const paneResult = await registerWeaponPaneInTx(connection, {
        remessaId: id,
        rem,
        numeroSerie: String(numeroSerie || ''),
        defeitoTipo: String(defeitoTipo || ''),
        defeitoDescricao: defeitoDescricao ? String(defeitoDescricao) : null,
        tirosNaAula: Number(tirosNaAula),
        actorUser
      });

      if ('error' in paneResult) {
        await connection.rollback();
        connection.release();
        return res.status(paneResult.status).json({ error: paneResult.error });
      }

      await connection.commit();
      connection.release();

      await insertAuditLog(
        'Cursos',
        'Manutenção',
        `${paneResult.fraseRecibo} Tiros acumulados para cômputo pós-manutenção: ${paneResult.tirosAcumuladosTotal}.`,
        actorUser,
        req.ip
      );

      return res.json({
        success: true,
        paneId: paneResult.paneId,
        caixaNome: paneResult.caixaNome,
        tirosAcumuladosTotal: paneResult.tirosAcumuladosTotal,
        fraseRecibo: paneResult.fraseRecibo
      });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/remessas/:id/registrar-pane:', err);
      return res.status(500).json({ error: err.message || 'Erro ao registrar defeito na arma.' });
    }
  });

  // =========================================================================
  // 11. ENCERRAR AULA (ASSINATURA SOMENTE DO PROFESSOR LOGADO — RECEBEDOR ASSINA NA PRÓPRIA SESSÃO)
  //     - Registra panes informadas no encerramento + gera RECIBO SEPARADO (PANE_MANUTENCAO -> SETOR_MEAF)
  //     - Última aula do dia: obriga devolução total de armas, materiais e sobras ao Setor MEAF
  //     - Permite destino independente por lote de sobra de munição (ex.: devolver sobras ao MEAF e repassar armas)
  // =========================================================================
  apiRouter.post('/gestao-cursos/remessas/:id/fechar-aula', async (req: Request, res: Response) => {
    const pool = getPool();
    await ensureGestaoCursosSchema(pool);
    const connection = await pool.getConnection();

    try {
      const { id } = req.params;
      const {
        actor,
        professorPassword,
        tirosNaAulaPorArma,
        weaponRemessaId,
        ammoRemessaIds,
        destinoArmas,
        localEntregaArmas,
        proximoProfessorArmasId,
        proximaAulaInfo,
        meafReceiverUserId,
        sobrasMunicoes,
        destinoSobra,
        proximoProfessorSobraId,
        observacoesDevolucao,
        isUltimaAulaDoDia,
        panesNoEncerramento
      } = req.body || {};

      const outgoingProf = await fetchDbUser(pool, { id: actor?.id, masp: actor?.masp });
      if (!outgoingProf) {
        connection.release();
        return res.status(401).json({ error: 'Professor autenticado não encontrado.' });
      }

      if (!checkUserPassword(outgoingProf, String(professorPassword || ''), hashPassword)) {
        connection.release();
        return res.status(401).json({
          error: 'Senha do professor inválida. Sua assinatura eletrônica é obrigatória para encerrar a aula.'
        });
      }

      const cleanDestinoArmas: string = String(destinoArmas || 'NENHUM');
      const cleanLocalEntregaArmas: 'COFRE_ESTANDE' | 'EM_MAOS' =
        localEntregaArmas === 'COFRE_ESTANDE' ? 'COFRE_ESTANDE' : 'EM_MAOS';
      const cleanDestinoSobra: string = String(destinoSobra || 'SEM_SOBRA');
      const cleanTirosAula = Math.max(0, Math.trunc(Number(tirosNaAulaPorArma || 0)));
      const cleanObsDev = observacoesDevolucao ? String(observacoesDevolucao).trim().slice(0, 1000) : null;
      const forceLastClassMeaf = Boolean(isUltimaAulaDoDia);

      const panesAtCloseInput: Array<{
        numeroSerie: string;
        defeitoTipo: string;
        defeitoDescricao?: string | null;
        tirosNaAula: number;
      }> = Array.isArray(panesNoEncerramento)
        ? panesNoEncerramento
            .map((p: any) => ({
              numeroSerie: String(p?.numeroSerie || '').trim(),
              defeitoTipo: String(p?.defeitoTipo || '').trim(),
              defeitoDescricao: p?.defeitoDescricao ? String(p.defeitoDescricao).trim().slice(0, 200) : null,
              tirosNaAula: p?.tirosNaAula === undefined || p?.tirosNaAula === null || String(p?.tirosNaAula).trim() === ''
                ? Number.NaN
                : Number(p.tirosNaAula)
            }))
            .filter((p) => Boolean(p.numeroSerie))
        : [];

      for (const p of panesAtCloseInput) {
        if (!Number.isFinite(p.tirosNaAula) || p.tirosNaAula < 0) {
          connection.release();
          return res.status(400).json({
            error: `Informe a quantidade de tiros aproximados antes da pane para a arma ${p.numeroSerie}.`
          });
        }
      }

      const sobrasInput: Array<{
        remessaMunicaoId: string;
        quantidadeUtilizada: number;
        quantidadeSobra: number;
        destino: 'SETOR_MEAF' | 'PROXIMO_PROFESSOR' | 'SEM_SOBRA';
        proximoProfessorId?: string;
      }> = Array.isArray(sobrasMunicoes)
        ? sobrasMunicoes.map((s: any) => {
            const qtySobra = Math.max(0, Math.trunc(Number(s?.quantidadeSobra || 0)));
            const rawDest = String(s?.destino || cleanDestinoSobra || 'SEM_SOBRA');
            const effectiveDest: 'SETOR_MEAF' | 'PROXIMO_PROFESSOR' | 'SEM_SOBRA' =
              qtySobra <= 0
                ? 'SEM_SOBRA'
                : rawDest === 'SETOR_MEAF' || rawDest === 'PROXIMO_PROFESSOR'
                  ? rawDest
                  : 'SEM_SOBRA';
            return {
              remessaMunicaoId: String(s?.remessaMunicaoId || '').trim(),
              quantidadeUtilizada: Math.max(0, Math.trunc(Number(s?.quantidadeUtilizada || 0))),
              quantidadeSobra: qtySobra,
              destino: effectiveDest,
              proximoProfessorId: s?.proximoProfessorId ? String(s.proximoProfessorId).trim() : undefined
            };
          })
        : [];

      const totalSobraInformada = sobrasInput.reduce((acc, s) => acc + s.quantidadeSobra, 0);
      const anySobraToMeaf = sobrasInput.some((s) => s.quantidadeSobra > 0 && s.destino === 'SETOR_MEAF');
      const anySobraToNextProf = sobrasInput.some((s) => s.quantidadeSobra > 0 && s.destino === 'PROXIMO_PROFESSOR');
      const anySobraWithoutDest = sobrasInput.some((s) => s.quantidadeSobra > 0 && s.destino === 'SEM_SOBRA');

      if (anySobraWithoutDest) {
        connection.release();
        return res.status(400).json({
          error:
            'As sobras de munição devem obrigatoriamente ser devolvidas ao Setor MEAF ou entregues em mãos mediante recibo para outro professor.'
        });
      }

      if (forceLastClassMeaf) {
        if (cleanDestinoArmas === 'PROXIMO_PROFESSOR' || anySobraToNextProf) {
          connection.release();
          return res.status(400).json({
            error:
              'Última aula do dia: todos os materiais, armas e sobras de munições (inclusive itens repassados ao longo do dia) devem ser devolvidos obrigatoriamente ao Setor MEAF.'
          });
        }
      }

      let meafReceiver: VerifiedDbUser | null = null;
      const needsMeaf = cleanDestinoArmas === 'SETOR_MEAF' || anySobraToMeaf;

      if (needsMeaf && String(meafReceiverUserId || '').trim()) {
        meafReceiver = await verifyMeafMember(pool, { id: String(meafReceiverUserId).trim() });
        if (!meafReceiver) {
          connection.release();
          return res.status(403).json({
            error: 'O recebedor indicado para devolução no setor físico deve ser um usuário vinculado à unidade MEAF.'
          });
        }
      }

      let nextProfSobra: VerifiedDbUser | null = null;
      if (anySobraToNextProf) {
        if (req.body?.localEntregaSobra === 'COFRE_ESTANDE') {
          connection.release();
          return res.status(400).json({
            error: 'Munições de sobra NÃO podem ser deixadas no cofre do estande. Entregue em mãos ao próximo professor ou devolva ao setor MEAF.'
          });
        }
        const firstNextProfId =
          sobrasInput.find((s) => s.quantidadeSobra > 0 && s.destino === 'PROXIMO_PROFESSOR')?.proximoProfessorId ||
          String(proximoProfessorSobraId || '').trim();
        nextProfSobra = await fetchDbUser(pool, { id: firstNextProfId });
        if (!nextProfSobra) {
          connection.release();
          return res.status(400).json({
            error: 'Selecione o professor da próxima aula para receber as munições de sobra em mãos.'
          });
        }
      }

      let nextProfArmas: VerifiedDbUser | null = null;
      if (cleanDestinoArmas === 'PROXIMO_PROFESSOR') {
        nextProfArmas = await fetchDbUser(pool, { id: String(proximoProfessorArmasId || '') });
        if (!nextProfArmas) {
          connection.release();
          return res.status(400).json({
            error: 'Selecione o professor da próxima aula para receber as armas e materiais.'
          });
        }
      }

      await connection.beginTransaction();

      const generatedRemessaIds: string[] = [];
      let paneRemessaId: string | null = null;
      let pendingMeafReceipt = false;
      let pendingNextProfReceipt = false;

      // 1) Processar Remessa principal de Armas/Materiais
      const targetWeaponRemId = String(weaponRemessaId || id).trim();
      const [wRemRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_REMESSAS WHERE ID_REMESSA = ? FOR UPDATE',
        [targetWeaponRemId]
      );
      if (!wRemRows || wRemRows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Remessa principal não encontrada.' });
      }
      const wRem = wRemRows[0];

      // 1.1) Processar panes declaradas no encerramento ANTES de gerar os recibos finais
      for (const paneEntry of panesAtCloseInput) {
        const pRes = await registerWeaponPaneInTx(connection, {
          remessaId: targetWeaponRemId,
          rem: wRem,
          numeroSerie: paneEntry.numeroSerie,
          defeitoTipo: paneEntry.defeitoTipo,
          defeitoDescricao: paneEntry.defeitoDescricao,
          tirosNaAula: paneEntry.tirosNaAula,
          actorUser: outgoingProf
        });
        if ('error' in pRes) {
          await connection.rollback();
          connection.release();
          return res.status(pRes.status).json({ error: pRes.error });
        }
      }

      const [wRcRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_REMESSA_CAIXAS WHERE REMESSA_ID = ? FOR UPDATE',
        [targetWeaponRemId]
      );

      // Carregar todas as panes desta remessa (durante a aula + encerramento)
      const [remPanesRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_PANES_ARMAS WHERE REMESSA_ID = ? FOR UPDATE',
        [targetWeaponRemId]
      );
      const unreceiptedPanes = (remPanesRows || []).filter(
        (p: any) => !String(p.RECIBO_PANE_REMESSA_ID || '').trim()
      );

      const newAccumulatedShots = Number(wRem.TIROS_ACUMULADOS_LINHA || 0) + cleanTirosAula;

      // Garantia de lastro: se há caixas de armas/materiais, o destino OBRIGATORIAMENTE deve ser Setor MEAF ou Outro Professor
      if (wRcRows && wRcRows.length > 0 && cleanDestinoArmas !== 'SETOR_MEAF' && cleanDestinoArmas !== 'PROXIMO_PROFESSOR') {
        await connection.rollback();
        connection.release();
        return res.status(400).json({
          error:
            'Armas e materiais da aula devem obrigatoriamente ser devolvidos ao Setor MEAF ou transferidos mediante recibo eletrônico para outro professor antes de encerrar a aula.'
        });
      }

      const updateBoxesCustodyNotes = async (weaponNotePrefix: string, materialNotePrefix: string) => {
        for (const rc of wRcRows || []) {
          const items = safeJsonParse<any[]>(rc.ITENS_SNAPSHOT_JSON, []).filter((it: any) => !it.retiradaPane);
          for (const it of items) {
            if (it.tipoItem === 'ARMA' && it.armaId) {
              const note = `${weaponNotePrefix} | Caixa: ${rc.CAIXA_NOME}`.slice(0, 250);
              await connection.query(
                `UPDATE ARMAS SET OBSERVACAO_LOCALIZACAO_ARMAS = ? WHERE ID_ARMAS = ?`,
                [note, it.armaId]
              );
            } else if (it.tipoItem === 'MATERIAL' && it.materialId) {
              const qty = Math.max(1, Math.trunc(Number(it.quantidade || 1)));
              const note = `${materialNotePrefix} | Caixa: ${rc.CAIXA_NOME} (${qty} un.)`.slice(0, 495);
              await connection.query(
                `UPDATE MATERIAIS SET OBSERVACAO_AULA_MATERIAIS = ? WHERE ID_MATERIAIS = ?`,
                [note, it.materialId]
              );
            }
          }
        }
      };

      if (wRcRows && wRcRows.length > 0 && cleanDestinoArmas === 'SETOR_MEAF') {
        await connection.query(
          `UPDATE GESTAO_CURSOS_REMESSAS
           SET STATUS_REMESSA = 'AGUARDANDO_RECEBIMENTO_MEAF',
               LOCAL_ENTREGA = 'SETOR_MEAF',
               RECIBO_PENDENTE = 0,
               TIROS_AULA_ATUAL = ?,
               TIROS_ACUMULADOS_LINHA = ?,
               AULA_FECHADA_EM = NOW(),
               AULA_FECHADA_POR_ID = ?,
               DEVOLUCAO_ASSINADA_PROFESSOR_EM = NOW(),
               DEVOLUCAO_ASSINADA_COFRE_EM = NULL,
               DEVOLVIDO_POR_USER_ID = ?,
               DEVOLVIDO_POR_NOME = ?,
               RECEBIDO_DEVOLUCAO_USER_ID = ?,
               RECEBIDO_DEVOLUCAO_NOME = ?,
               OBSERVACOES_DEVOLUCAO = ?
           WHERE ID_REMESSA = ?`,
          [
            cleanTirosAula,
            newAccumulatedShots,
            outgoingProf.id,
            outgoingProf.id,
            outgoingProf.name,
            meafReceiver ? meafReceiver.id : null,
            meafReceiver ? meafReceiver.name : null,
            cleanObsDev,
            targetWeaponRemId
          ]
        );
        await updateBoxesCustodyNotes(
          `Aguardando Conferência Setor MEAF | Devolvido por ${outgoingProf.name} (MASP ${outgoingProf.masp}) | Prot.: ${wRem.PROTOCOLO}`,
          `Aguardando Conferência Setor MEAF | Devolvido por ${outgoingProf.name} | Prot.: ${wRem.PROTOCOLO}`
        );
        generatedRemessaIds.push(targetWeaponRemId);
        pendingMeafReceipt = true;
      } else if (wRcRows && wRcRows.length > 0 && cleanDestinoArmas === 'PROXIMO_PROFESSOR' && nextProfArmas) {
        const handoverRemId = `gc-rem-rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const protocolo = buildProtocolo('GC-AM');
        const nowIso = new Date().toISOString();
        const sigOut = makeSignatureHash(protocolo, outgoingProf.id, outgoingProf.masp, 'REMETENTE', nowIso);

        const nextTurma = String(proximaAulaInfo?.turmaCodigo || wRem.TURMA_CODIGO).trim();
        const nextNumAula = Math.max(1, Math.trunc(Number(proximaAulaInfo?.numeroAula || Number(wRem.NUMERO_AULA || 1) + 1)));
        const nextTitulo = proximaAulaInfo?.tituloAula ? String(proximaAulaInfo.tituloAula).slice(0, 250) : wRem.TITULO_AULA;
        const nextProfsNomes = String(proximaAulaInfo?.professoresEquipeNomes || nextProfArmas.name).trim().slice(0, 490);

        const paneNotesText = (remPanesRows || [])
          .map(
            (p: any) =>
              `A ${p.TIPO_ARMA || 'Arma'}, de número ${p.NUMERO_SERIE_ARMA}, calibre ${p.CALIBRE_ARMA || 'N/I'}, apresentou defeito (${p.DEFEITO_TIPO}) após aprox. ${Number(p.TIROS_AULA_PANE || 0)} tiro(s) e foi separada da caixa para o Setor MEAF pelo professor ${p.PROFESSOR_RELATO_NOME}.`
          )
          .join(' ');
        const combinedObs = [
          cleanLocalEntregaArmas === 'COFRE_ESTANDE'
            ? 'Entrega via Cofre do Estande — carga transfere mediante login e assinatura do próximo professor em Minhas Aulas.'
            : 'Entrega Em Mãos — carga transfere mediante login e assinatura do próximo professor em Minhas Aulas.',
          paneNotesText,
          cleanObsDev || ''
        ]
          .filter(Boolean)
          .join(' | ');

        await connection.query(
          `INSERT INTO GESTAO_CURSOS_REMESSAS
            (ID_REMESSA, PROTOCOLO, TIPO_RECIBO, TIPO_CURSO, CURSO_ID, CURSO_NOME, TURMA_ID, TURMA_CODIGO,
             QUANTIDADE_ALUNOS, PLANO_AULA_ID, PLANO_AULA_NOME, NUMERO_AULA, TITULO_AULA, CLASSIFICACAO_AULA,
             DATA_AULA, HORARIO_INICIO, HORARIO_FIM, SALA_AULA, SIGLA_DISCIPLINA, LOCAL_ENTREGA,
             REMESSA_ORIGEM_ID, PROFESSOR_ANTERIOR_NOME, PROFESSOR_ANTERIOR_MASP, TIROS_ACUMULADOS_LINHA,
             UNIDADE_ID, DEPARTAMENTO_ID, STATUS_REMESSA,
             REMETENTE_USER_ID, REMETENTE_NOME, REMETENTE_MASP, ASSINATURA_REMETENTE_HASH, ASSINATURA_REMETENTE_EM,
             PROFESSOR_USER_ID, PROFESSOR_NOME, PROFESSOR_MASP, PROFESSORES_EQUIPE_NOMES,
             ASSINATURA_PROFESSOR_HASH, ASSINATURA_PROFESSOR_EM, OBSERVACOES)
           VALUES (?, ?, 'ARMAS_MATERIAIS', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                   ?, ?, ?, ?, ?, ?, 'AGUARDANDO_ASSINATURA_PROFESSOR', ?, ?, ?, ?, NOW(), ?, ?, ?, ?, NULL, NULL, ?)`,
          [
            handoverRemId,
            protocolo,
            wRem.TIPO_CURSO || 'Formação',
            wRem.CURSO_ID,
            wRem.CURSO_NOME,
            wRem.TURMA_ID,
            nextTurma,
            Number(wRem.QUANTIDADE_ALUNOS || 0),
            wRem.PLANO_AULA_ID,
            wRem.PLANO_AULA_NOME,
            nextNumAula,
            nextTitulo,
            wRem.CLASSIFICACAO_AULA,
            proximaAulaInfo?.dataAula ? String(proximaAulaInfo.dataAula).slice(0, 10) : wRem.DATA_AULA,
            proximaAulaInfo?.horarioInicio ? String(proximaAulaInfo.horarioInicio).slice(0, 16) : null,
            proximaAulaInfo?.horarioFim ? String(proximaAulaInfo.horarioFim).slice(0, 16) : null,
            proximaAulaInfo?.salaAula ? String(proximaAulaInfo.salaAula).slice(0, 120) : wRem.SALA_AULA,
            wRem.SIGLA_DISCIPLINA,
            cleanLocalEntregaArmas,
            targetWeaponRemId,
            outgoingProf.name,
            outgoingProf.masp,
            newAccumulatedShots,
            wRem.UNIDADE_ID,
            wRem.DEPARTAMENTO_ID,
            outgoingProf.id,
            outgoingProf.name,
            outgoingProf.masp,
            sigOut,
            nextProfArmas.id,
            nextProfArmas.name,
            nextProfArmas.masp,
            nextProfsNomes,
            combinedObs.slice(0, 1000)
          ]
        );

        for (let i = 0; i < wRcRows.length; i++) {
          const rc = wRcRows[i];
          const intactItems = safeJsonParse<any[]>(rc.ITENS_SNAPSHOT_JSON, []).filter((it: any) => !it.retiradaPane);
          const newRcId = `gc-rc-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`;
          await connection.query(
            `INSERT INTO GESTAO_CURSOS_REMESSA_CAIXAS
              (ID, REMESSA_ID, CAIXA_ID, CAIXA_NOME, TIPO_CAIXA, ITENS_SNAPSHOT_JSON)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [newRcId, handoverRemId, rc.CAIXA_ID, rc.CAIXA_NOME, rc.TIPO_CAIXA, JSON.stringify(intactItems)]
          );
        }

        await connection.query(
          `UPDATE GESTAO_CURSOS_REMESSAS
           SET STATUS_REMESSA = 'AULA_ENCERRADA',
               RECIBO_PENDENTE = 0,
               TIROS_AULA_ATUAL = ?,
               TIROS_ACUMULADOS_LINHA = ?,
               AULA_FECHADA_EM = NOW(),
               AULA_FECHADA_POR_ID = ?,
               DEVOLUCAO_ASSINADA_PROFESSOR_EM = NOW(),
               DEVOLUCAO_ASSINADA_COFRE_EM = NULL,
               DEVOLVIDO_POR_USER_ID = ?,
               DEVOLVIDO_POR_NOME = ?,
               RECEBIDO_DEVOLUCAO_USER_ID = NULL,
               RECEBIDO_DEVOLUCAO_NOME = NULL,
               OBSERVACOES_DEVOLUCAO = ?
           WHERE ID_REMESSA = ?`,
          [
            cleanTirosAula,
            newAccumulatedShots,
            outgoingProf.id,
            outgoingProf.id,
            outgoingProf.name,
            cleanObsDev,
            targetWeaponRemId
          ]
        );

        const handoverPlaceLabel = cleanLocalEntregaArmas === 'COFRE_ESTANDE' ? 'Cofre Estande' : 'Em Mãos';
        await updateBoxesCustodyNotes(
          `Em Repasse (${handoverPlaceLabel}) | Custódia: ${outgoingProf.name} → Aguardando assinatura: ${nextProfArmas.name} | Prot.: ${protocolo}`,
          `Em Repasse (${handoverPlaceLabel}) | Custódia: ${outgoingProf.name} → Destino: ${nextProfArmas.name} | Prot.: ${protocolo}`
        );

        generatedRemessaIds.push(handoverRemId);
        pendingNextProfReceipt = true;
      }

      // 1.2) RECIBO SEPARADO OBRIGATÓRIO PARA ARMAS COM PANE -> DESTINADO AO SETOR MEAF
      if (unreceiptedPanes.length > 0) {
        const newPaneRemId = `gc-rem-pane-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const paneProtocolo = buildProtocolo('GC-PANE');
        const nowIso = new Date().toISOString();
        const sigPane = makeSignatureHash(paneProtocolo, outgoingProf.id, outgoingProf.masp, 'REMETENTE', nowIso);

        const paneObsSummary = unreceiptedPanes
          .map(
            (p: any) =>
              `${p.TIPO_ARMA || 'Arma'} ${p.MODELO_ARMA || ''} S/N ${p.NUMERO_SERIE_ARMA} (${p.DEFEITO_TIPO} • ${Number(p.TIROS_AULA_PANE || 0)} tiros aprox. antes da pane${p.DEFEITO_DESCRICAO ? ` • ${p.DEFEITO_DESCRICAO}` : ''})`
          )
          .join(' | ');

        await connection.query(
          `INSERT INTO GESTAO_CURSOS_REMESSAS
            (ID_REMESSA, PROTOCOLO, TIPO_RECIBO, TIPO_CURSO, CURSO_ID, CURSO_NOME, TURMA_ID, TURMA_CODIGO,
             QUANTIDADE_ALUNOS, PLANO_AULA_ID, PLANO_AULA_NOME, NUMERO_AULA, TITULO_AULA, CLASSIFICACAO_AULA,
             DATA_AULA, HORARIO_INICIO, HORARIO_FIM, SALA_AULA, SIGLA_DISCIPLINA, LOCAL_ENTREGA,
             REMESSA_ORIGEM_ID, PROFESSOR_ANTERIOR_NOME, PROFESSOR_ANTERIOR_MASP, TIROS_ACUMULADOS_LINHA,
             UNIDADE_ID, DEPARTAMENTO_ID, STATUS_REMESSA,
             REMETENTE_USER_ID, REMETENTE_NOME, REMETENTE_MASP, ASSINATURA_REMETENTE_HASH, ASSINATURA_REMETENTE_EM,
             PROFESSOR_USER_ID, PROFESSOR_NOME, PROFESSOR_MASP, PROFESSORES_EQUIPE_NOMES,
             AULA_FECHADA_EM, AULA_FECHADA_POR_ID, DEVOLUCAO_ASSINADA_PROFESSOR_EM,
             DEVOLVIDO_POR_USER_ID, DEVOLVIDO_POR_NOME, RECEBIDO_DEVOLUCAO_USER_ID, RECEBIDO_DEVOLUCAO_NOME,
             OBSERVACOES, OBSERVACOES_DEVOLUCAO)
           VALUES (?, ?, 'PANE_MANUTENCAO', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SETOR_MEAF',
                   ?, ?, ?, ?, ?, ?, 'AGUARDANDO_RECEBIMENTO_MEAF',
                   ?, ?, ?, ?, NOW(),
                   ?, ?, ?, ?,
                   NOW(), ?, NOW(),
                   ?, ?, ?, ?,
                   ?, ?)`,
          [
            newPaneRemId,
            paneProtocolo,
            wRem.TIPO_CURSO || 'Formação',
            wRem.CURSO_ID,
            wRem.CURSO_NOME,
            wRem.TURMA_ID,
            wRem.TURMA_CODIGO,
            Number(wRem.QUANTIDADE_ALUNOS || 0),
            wRem.PLANO_AULA_ID,
            wRem.PLANO_AULA_NOME,
            Number(wRem.NUMERO_AULA || 1),
            wRem.TITULO_AULA,
            wRem.CLASSIFICACAO_AULA,
            wRem.DATA_AULA,
            wRem.HORARIO_INICIO,
            wRem.HORARIO_FIM,
            wRem.SALA_AULA,
            wRem.SIGLA_DISCIPLINA,
            targetWeaponRemId,
            outgoingProf.name,
            outgoingProf.masp,
            newAccumulatedShots,
            wRem.UNIDADE_ID,
            wRem.DEPARTAMENTO_ID,
            outgoingProf.id,
            outgoingProf.name,
            outgoingProf.masp,
            sigPane,
            meafReceiver ? meafReceiver.id : 'SETOR_MEAF',
            meafReceiver ? meafReceiver.name : 'Setor MEAF — Manutenção',
            meafReceiver ? meafReceiver.masp : 'MEAF',
            outgoingProf.name,
            outgoingProf.id,
            outgoingProf.id,
            outgoingProf.name,
            meafReceiver ? meafReceiver.id : null,
            meafReceiver ? meafReceiver.name : null,
            `Recibo separado de armamento com pane destinado obrigatoriamente ao Setor MEAF (Manutenção). ${paneObsSummary}`.slice(0, 1000),
            cleanObsDev
          ]
        );

        const paneSnapshotItems = unreceiptedPanes.map((p: any) => ({
          tipoItem: 'ARMA',
          armaId: p.ARMA_ID,
          quantidade: 1,
          weaponType: p.TIPO_ARMA || 'Arma',
          weaponManufacturer: p.FABRICANTE_ARMA || '',
          weaponModel: p.MODELO_ARMA || '',
          weaponCaliber: p.CALIBRE_ARMA || '',
          weaponSerialNumber: p.NUMERO_SERIE_ARMA,
          retiradaPane: true,
          paneDefeito: p.DEFEITO_TIPO,
          paneDescricao: p.DEFEITO_DESCRICAO || undefined,
          paneProfessor: p.PROFESSOR_RELATO_NOME,
          paneTirosAula: Number(p.TIROS_AULA_PANE || 0),
          caixaOrigemNome: p.CAIXA_NOME || ''
        }));

        const paneRcId = `gc-rc-pane-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
        await connection.query(
          `INSERT INTO GESTAO_CURSOS_REMESSA_CAIXAS
            (ID, REMESSA_ID, CAIXA_ID, CAIXA_NOME, TIPO_CAIXA, ITENS_SNAPSHOT_JSON)
           VALUES (?, ?, 'PANE-MANUTENCAO', 'Armamento Separado por Pane — Encaminhamento MEAF', 'ARMAS', ?)`,
          [paneRcId, newPaneRemId, JSON.stringify(paneSnapshotItems)]
        );

        const paneIds = unreceiptedPanes.map((p: any) => String(p.ID_PANE));
        const panePlaceholders = paneIds.map(() => '?').join(', ');
        await connection.query(
          `UPDATE GESTAO_CURSOS_PANES_ARMAS SET RECIBO_PANE_REMESSA_ID = ? WHERE ID_PANE IN (${panePlaceholders})`,
          [newPaneRemId, ...paneIds]
        );

        paneRemessaId = newPaneRemId;
        generatedRemessaIds.push(newPaneRemId);
        pendingMeafReceipt = true;
      }

      // 2) Processar Munições e Sobras de TODAS as remessas de munição ativas desta aula
      //    (incluindo sobras herdadas de aulas anteriores que estejam com o professor nesta aula)
      const [siblingAmmoRows]: any = await connection.query(
        `SELECT ID_REMESSA FROM GESTAO_CURSOS_REMESSAS
         WHERE DATA_AULA = ? AND TURMA_CODIGO = ? AND NUMERO_AULA = ?
           AND STATUS_REMESSA IN ('EM_AULA', 'AULA_INICIADA')
           AND TIPO_RECIBO IN ('MUNICOES', 'SOBRA_MUNICOES')
           AND (? IS NULL OR ? = '' OR CURSO_ID IS NULL OR CURSO_ID = '' OR CURSO_ID = ?)
         FOR UPDATE`,
        [wRem.DATA_AULA, wRem.TURMA_CODIGO, wRem.NUMERO_AULA, wRem.CURSO_ID, wRem.CURSO_ID, wRem.CURSO_ID]
      );

      const ammoIdsToClose = Array.from(
        new Set(
          [
            ...(Array.isArray(ammoRemessaIds) ? ammoRemessaIds : []),
            ...((siblingAmmoRows || []).map((r: any) => String(r.ID_REMESSA))),
            ...(wRem.TIPO_RECIBO !== 'ARMAS_MATERIAIS' ? [targetWeaponRemId] : [])
          ]
            .map((x) => String(x || '').trim())
            .filter(Boolean)
        )
      );

      const sobrasParaProximoProf: any[] = [];
      const sobrasSplitParaMeaf: any[] = [];

      for (const ammoRemId of ammoIdsToClose) {
        const [aRemRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_REMESSAS WHERE ID_REMESSA = ? FOR UPDATE',
          [ammoRemId]
        );
        if (!aRemRows || aRemRows.length === 0) continue;
        const aRem = aRemRows[0];

        const [rmRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_REMESSA_MUNICOES WHERE REMESSA_ID = ? FOR UPDATE',
          [ammoRemId]
        );

        let thisRemMeafCount = 0;
        let thisRemNextProfCount = 0;
        const thisRemMeafItems: any[] = [];

        for (const rm of rmRows || []) {
          const matchedSobra = sobrasInput.find((s) => s.remessaMunicaoId === rm.ID);
          const enviada = Number(rm.QUANTIDADE_ENVIADA || 0);
          const sobraQty = matchedSobra ? Math.min(enviada, matchedSobra.quantidadeSobra) : 0;
          const utilizadaQty = Math.max(0, enviada - sobraQty);
          const itemDest = matchedSobra ? matchedSobra.destino : 'SEM_SOBRA';

          if (sobraQty > 0 && itemDest === 'SETOR_MEAF') {
            await connection.query(
              `UPDATE GESTAO_CURSOS_REMESSA_MUNICOES
               SET QUANTIDADE_UTILIZADA = ?, QUANTIDADE_SOBRA_DEVOLVIDA = ?, COFRE_DEVOLUCAO_ID = NULL, DATA_DEVOLUCAO = NULL
               WHERE ID = ?`,
              [utilizadaQty, sobraQty, rm.ID]
            );
            thisRemMeafCount++;
            thisRemMeafItems.push({ ...rm, sobraQty, origemRemessaId: aRem.ID_REMESSA, origemRemessa: aRem });
            pendingMeafReceipt = true;
          } else if (sobraQty > 0 && itemDest === 'PROXIMO_PROFESSOR' && nextProfSobra) {
            await connection.query(
              `UPDATE GESTAO_CURSOS_REMESSA_MUNICOES
               SET QUANTIDADE_UTILIZADA = ?, QUANTIDADE_SOBRA_DEVOLVIDA = ?, DATA_DEVOLUCAO = NULL
               WHERE ID = ?`,
              [utilizadaQty, sobraQty, rm.ID]
            );
            thisRemNextProfCount++;
            sobrasParaProximoProf.push({
              ...rm,
              sobraQty,
              origemRemessaId: aRem.ID_REMESSA,
              origemRemessa: aRem
            });
          } else {
            await connection.query(
              `UPDATE GESTAO_CURSOS_REMESSA_MUNICOES
               SET QUANTIDADE_UTILIZADA = ?, QUANTIDADE_SOBRA_DEVOLVIDA = 0, DATA_DEVOLUCAO = NOW()
               WHERE ID = ?`,
              [utilizadaQty, rm.ID]
            );
          }
        }

        const isMixedSplit = thisRemMeafCount > 0 && thisRemNextProfCount > 0;
        if (isMixedSplit) {
          // Move sobras MEAF deste lote misto para recibo filho MEAF e fecha o lote pai como AULA_ENCERRADA
          for (const mi of thisRemMeafItems) {
            sobrasSplitParaMeaf.push(mi);
            await connection.query(
              'UPDATE GESTAO_CURSOS_REMESSA_MUNICOES SET DATA_DEVOLUCAO = NOW() WHERE ID = ?',
              [mi.ID]
            );
          }
        }

        if (ammoRemId !== targetWeaponRemId || !wRcRows || wRcRows.length === 0) {
          if (thisRemMeafCount > 0 && !isMixedSplit) {
            await connection.query(
              `UPDATE GESTAO_CURSOS_REMESSAS
               SET STATUS_REMESSA = 'AGUARDANDO_RECEBIMENTO_MEAF',
                   LOCAL_ENTREGA = 'SETOR_MEAF',
                   RECIBO_PENDENTE = 0,
                   TIROS_AULA_ATUAL = COALESCE(TIROS_AULA_ATUAL, ?),
                   AULA_FECHADA_EM = NOW(),
                   AULA_FECHADA_POR_ID = ?,
                   DEVOLUCAO_ASSINADA_PROFESSOR_EM = NOW(),
                   DEVOLUCAO_ASSINADA_COFRE_EM = NULL,
                   DEVOLVIDO_POR_USER_ID = ?,
                   DEVOLVIDO_POR_NOME = ?,
                   RECEBIDO_DEVOLUCAO_USER_ID = ?,
                   RECEBIDO_DEVOLUCAO_NOME = ?,
                   OBSERVACOES_DEVOLUCAO = ?
               WHERE ID_REMESSA = ?`,
              [
                cleanTirosAula,
                outgoingProf.id,
                outgoingProf.id,
                outgoingProf.name,
                meafReceiver ? meafReceiver.id : null,
                meafReceiver ? meafReceiver.name : null,
                cleanObsDev,
                ammoRemId
              ]
            );
            if (!generatedRemessaIds.includes(ammoRemId)) {
              generatedRemessaIds.push(ammoRemId);
            }
          } else if (thisRemNextProfCount > 0 || isMixedSplit) {
            await connection.query(
              `UPDATE GESTAO_CURSOS_REMESSAS
               SET STATUS_REMESSA = 'AULA_ENCERRADA',
                   RECIBO_PENDENTE = 0,
                   TIROS_AULA_ATUAL = COALESCE(TIROS_AULA_ATUAL, ?),
                   AULA_FECHADA_EM = NOW(),
                   AULA_FECHADA_POR_ID = ?,
                   DEVOLUCAO_ASSINADA_PROFESSOR_EM = NOW(),
                   DEVOLUCAO_ASSINADA_COFRE_EM = NULL,
                   DEVOLVIDO_POR_USER_ID = ?,
                   DEVOLVIDO_POR_NOME = ?,
                   RECEBIDO_DEVOLUCAO_USER_ID = NULL,
                   RECEBIDO_DEVOLUCAO_NOME = NULL,
                   OBSERVACOES_DEVOLUCAO = ?
               WHERE ID_REMESSA = ?`,
              [
                cleanTirosAula,
                outgoingProf.id,
                outgoingProf.id,
                outgoingProf.name,
                cleanObsDev,
                ammoRemId
              ]
            );
          } else {
            await connection.query(
              `UPDATE GESTAO_CURSOS_REMESSAS
               SET STATUS_REMESSA = 'DEVOLVIDA',
                   RECIBO_PENDENTE = 0,
                   TIROS_AULA_ATUAL = COALESCE(TIROS_AULA_ATUAL, ?),
                   AULA_FECHADA_EM = NOW(),
                   AULA_FECHADA_POR_ID = ?,
                   DEVOLUCAO_ASSINADA_PROFESSOR_EM = NOW(),
                   DEVOLUCAO_ASSINADA_COFRE_EM = NOW(),
                   DEVOLVIDO_POR_USER_ID = ?,
                   DEVOLVIDO_POR_NOME = ?,
                   RECEBIDO_DEVOLUCAO_USER_ID = ?,
                   RECEBIDO_DEVOLUCAO_NOME = ?,
                   OBSERVACOES_DEVOLUCAO = ?
               WHERE ID_REMESSA = ?`,
              [
                cleanTirosAula,
                outgoingProf.id,
                outgoingProf.id,
                outgoingProf.name,
                outgoingProf.id,
                outgoingProf.name,
                cleanObsDev,
                ammoRemId
              ]
            );
          }
        } else if (thisRemMeafCount > 0 && !isMixedSplit) {
          await connection.query(
            `UPDATE GESTAO_CURSOS_REMESSAS
             SET STATUS_REMESSA = 'AGUARDANDO_RECEBIMENTO_MEAF',
                 RECIBO_PENDENTE = 0,
                 DEVOLUCAO_ASSINADA_PROFESSOR_EM = NOW(),
                 DEVOLUCAO_ASSINADA_COFRE_EM = NULL,
                 DEVOLVIDO_POR_USER_ID = ?,
                 DEVOLVIDO_POR_NOME = ?,
                 RECEBIDO_DEVOLUCAO_USER_ID = COALESCE(RECEBIDO_DEVOLUCAO_USER_ID, ?),
                 RECEBIDO_DEVOLUCAO_NOME = COALESCE(RECEBIDO_DEVOLUCAO_NOME, ?)
             WHERE ID_REMESSA = ?`,
            [
              outgoingProf.id,
              outgoingProf.name,
              meafReceiver ? meafReceiver.id : null,
              meafReceiver ? meafReceiver.name : null,
              ammoRemId
            ]
          );
          if (!generatedRemessaIds.includes(ammoRemId)) {
            generatedRemessaIds.push(ammoRemId);
          }
        }
      }

      // 2.1) Se houve lote misto com parte indo ao MEAF, gera recibo separado SOBRA_MUNICOES -> SETOR_MEAF
      if (sobrasSplitParaMeaf.length > 0) {
        const refRem = sobrasSplitParaMeaf[0].origemRemessa;
        const sobraMeafRemId = `gc-rem-smf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const protocolo = buildProtocolo('GC-SMF');
        const nowIso = new Date().toISOString();
        const sigOut = makeSignatureHash(protocolo, outgoingProf.id, outgoingProf.masp, 'REMETENTE', nowIso);

        await connection.query(
          `INSERT INTO GESTAO_CURSOS_REMESSAS
            (ID_REMESSA, PROTOCOLO, TIPO_RECIBO, TIPO_CURSO, CURSO_ID, CURSO_NOME, TURMA_ID, TURMA_CODIGO,
             QUANTIDADE_ALUNOS, PLANO_AULA_ID, PLANO_AULA_NOME, NUMERO_AULA, TITULO_AULA, CLASSIFICACAO_AULA,
             DATA_AULA, HORARIO_INICIO, HORARIO_FIM, SALA_AULA, SIGLA_DISCIPLINA, LOCAL_ENTREGA,
             REMESSA_ORIGEM_ID, PROFESSOR_ANTERIOR_NOME, PROFESSOR_ANTERIOR_MASP,
             UNIDADE_ID, DEPARTAMENTO_ID, STATUS_REMESSA,
             REMETENTE_USER_ID, REMETENTE_NOME, REMETENTE_MASP, ASSINATURA_REMETENTE_HASH, ASSINATURA_REMETENTE_EM,
             PROFESSOR_USER_ID, PROFESSOR_NOME, PROFESSOR_MASP, PROFESSORES_EQUIPE_NOMES,
             AULA_FECHADA_EM, AULA_FECHADA_POR_ID, DEVOLUCAO_ASSINADA_PROFESSOR_EM,
             DEVOLVIDO_POR_USER_ID, DEVOLVIDO_POR_NOME, RECEBIDO_DEVOLUCAO_USER_ID, RECEBIDO_DEVOLUCAO_NOME,
             OBSERVACOES, OBSERVACOES_DEVOLUCAO)
           VALUES (?, ?, 'SOBRA_MUNICOES', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'TIRO', ?, ?, ?, ?, ?, 'SETOR_MEAF',
                   ?, ?, ?, ?, ?, 'AGUARDANDO_RECEBIMENTO_MEAF',
                   ?, ?, ?, ?, NOW(),
                   ?, ?, ?, ?,
                   NOW(), ?, NOW(),
                   ?, ?, ?, ?,
                   ?, ?)`,
          [
            sobraMeafRemId,
            protocolo,
            refRem.TIPO_CURSO || 'Formação',
            refRem.CURSO_ID,
            refRem.CURSO_NOME,
            refRem.TURMA_ID,
            refRem.TURMA_CODIGO,
            Number(refRem.QUANTIDADE_ALUNOS || 0),
            refRem.PLANO_AULA_ID,
            refRem.PLANO_AULA_NOME,
            Number(refRem.NUMERO_AULA || 1),
            refRem.TITULO_AULA,
            refRem.DATA_AULA,
            refRem.HORARIO_INICIO,
            refRem.HORARIO_FIM,
            refRem.SALA_AULA,
            refRem.SIGLA_DISCIPLINA,
            refRem.ID_REMESSA,
            outgoingProf.name,
            outgoingProf.masp,
            refRem.UNIDADE_ID,
            refRem.DEPARTAMENTO_ID,
            outgoingProf.id,
            outgoingProf.name,
            outgoingProf.masp,
            sigOut,
            meafReceiver ? meafReceiver.id : 'SETOR_MEAF',
            meafReceiver ? meafReceiver.name : 'Setor MEAF — Provisório CFTP',
            meafReceiver ? meafReceiver.masp : 'MEAF',
            outgoingProf.name,
            outgoingProf.id,
            outgoingProf.id,
            outgoingProf.name,
            meafReceiver ? meafReceiver.id : null,
            meafReceiver ? meafReceiver.name : null,
            `Devolução de sobra de munições ao Setor MEAF (Provisório CFTP) realizada por ${outgoingProf.name}.`,
            cleanObsDev
          ]
        );

        for (let i = 0; i < sobrasSplitParaMeaf.length; i++) {
          const sp = sobrasSplitParaMeaf[i];
          const newRmId = `gc-rm-smf-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`;
          await connection.query(
            `INSERT INTO GESTAO_CURSOS_REMESSA_MUNICOES
              (ID, REMESSA_ID, ESTOQUE_MUNICAO_ID, COFRE_ID, COFRE_CODIGO, CALIBRE_ID, CALIBRE_NOME,
               FABRICANTE, LOTE, TIPO_MUNICAO, QUANTIDADE_PREVISTA, QUANTIDADE_ENVIADA, QUANTIDADE_SOBRA_DEVOLVIDA, DEBITADA_COFRE, DATA_DEBITO)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NOW())`,
            [
              newRmId,
              sobraMeafRemId,
              sp.ESTOQUE_MUNICAO_ID,
              sp.COFRE_ID,
              sp.COFRE_CODIGO,
              sp.CALIBRE_ID,
              sp.CALIBRE_NOME,
              sp.FABRICANTE,
              sp.LOTE,
              sp.TIPO_MUNICAO,
              sp.sobraQty,
              sp.sobraQty,
              sp.sobraQty
            ]
          );
        }

        generatedRemessaIds.push(sobraMeafRemId);
        pendingMeafReceipt = true;
      }

      // 3) Se houve sobra para o próximo professor (EM MÃOS), criar recibo separado SOBRA_MUNICOES
      if (sobrasParaProximoProf.length > 0 && nextProfSobra) {
        const refRem = sobrasParaProximoProf[0].origemRemessa;
        const sobraRemId = `gc-rem-sob-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const protocolo = buildProtocolo('GC-SOB');
        const nowIso = new Date().toISOString();
        const sigOut = makeSignatureHash(protocolo, outgoingProf.id, outgoingProf.masp, 'REMETENTE', nowIso);

        const nextTurma = String(proximaAulaInfo?.turmaCodigo || refRem.TURMA_CODIGO).trim();
        const nextNumAula = Math.max(1, Math.trunc(Number(proximaAulaInfo?.numeroAula || Number(refRem.NUMERO_AULA || 1) + 1)));

        await connection.query(
          `INSERT INTO GESTAO_CURSOS_REMESSAS
            (ID_REMESSA, PROTOCOLO, TIPO_RECIBO, TIPO_CURSO, CURSO_ID, CURSO_NOME, TURMA_ID, TURMA_CODIGO,
             QUANTIDADE_ALUNOS, PLANO_AULA_ID, PLANO_AULA_NOME, NUMERO_AULA, TITULO_AULA, CLASSIFICACAO_AULA,
             DATA_AULA, HORARIO_INICIO, HORARIO_FIM, SALA_AULA, SIGLA_DISCIPLINA, LOCAL_ENTREGA,
             REMESSA_ORIGEM_ID, PROFESSOR_ANTERIOR_NOME, PROFESSOR_ANTERIOR_MASP,
             UNIDADE_ID, DEPARTAMENTO_ID, STATUS_REMESSA,
             REMETENTE_USER_ID, REMETENTE_NOME, REMETENTE_MASP, ASSINATURA_REMETENTE_HASH, ASSINATURA_REMETENTE_EM,
             PROFESSOR_USER_ID, PROFESSOR_NOME, PROFESSOR_MASP, PROFESSORES_EQUIPE_NOMES,
             ASSINATURA_PROFESSOR_HASH, ASSINATURA_PROFESSOR_EM, OBSERVACOES)
           VALUES (?, ?, 'SOBRA_MUNICOES', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'TIRO', ?, ?, ?, ?, ?, 'EM_MAOS',
                   ?, ?, ?, ?, ?, 'AGUARDANDO_ASSINATURA_PROFESSOR', ?, ?, ?, ?, NOW(), ?, ?, ?, ?, NULL, NULL, ?)`,
          [
            sobraRemId,
            protocolo,
            refRem.TIPO_CURSO || 'Formação',
            refRem.CURSO_ID,
            refRem.CURSO_NOME,
            refRem.TURMA_ID,
            nextTurma,
            Number(refRem.QUANTIDADE_ALUNOS || 0),
            refRem.PLANO_AULA_ID,
            refRem.PLANO_AULA_NOME,
            nextNumAula,
            proximaAulaInfo?.tituloAula ? String(proximaAulaInfo.tituloAula).slice(0, 250) : refRem.TITULO_AULA,
            proximaAulaInfo?.dataAula ? String(proximaAulaInfo.dataAula).slice(0, 10) : refRem.DATA_AULA,
            proximaAulaInfo?.horarioInicio ? String(proximaAulaInfo.horarioInicio).slice(0, 16) : null,
            proximaAulaInfo?.horarioFim ? String(proximaAulaInfo.horarioFim).slice(0, 16) : null,
            proximaAulaInfo?.salaAula ? String(proximaAulaInfo.salaAula).slice(0, 120) : refRem.SALA_AULA,
            refRem.SIGLA_DISCIPLINA,
            refRem.ID_REMESSA,
            outgoingProf.name,
            outgoingProf.masp,
            refRem.UNIDADE_ID,
            refRem.DEPARTAMENTO_ID,
            outgoingProf.id,
            outgoingProf.name,
            outgoingProf.masp,
            sigOut,
            nextProfSobra.id,
            nextProfSobra.name,
            nextProfSobra.masp,
            String(proximaAulaInfo?.professoresEquipeNomes || nextProfSobra.name).slice(0, 490),
            `Sobra de munições entregue em mãos pelo professor ${outgoingProf.name} (MASP ${outgoingProf.masp}) — aguardando login e assinatura do próximo professor.`
          ]
        );

        for (let i = 0; i < sobrasParaProximoProf.length; i++) {
          const sp = sobrasParaProximoProf[i];
          const newRmId = `gc-rm-sob-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`;
          await connection.query(
            `INSERT INTO GESTAO_CURSOS_REMESSA_MUNICOES
              (ID, REMESSA_ID, ESTOQUE_MUNICAO_ID, COFRE_ID, COFRE_CODIGO, CALIBRE_ID, CALIBRE_NOME,
               FABRICANTE, LOTE, TIPO_MUNICAO, QUANTIDADE_PREVISTA, QUANTIDADE_ENVIADA, DEBITADA_COFRE, DATA_DEBITO)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NOW())`,
            [
              newRmId,
              sobraRemId,
              sp.ESTOQUE_MUNICAO_ID,
              sp.COFRE_ID,
              sp.COFRE_CODIGO,
              sp.CALIBRE_ID,
              sp.CALIBRE_NOME,
              sp.FABRICANTE,
              sp.LOTE,
              sp.TIPO_MUNICAO,
              sp.sobraQty,
              sp.sobraQty
            ]
          );
        }

        generatedRemessaIds.push(sobraRemId);
        pendingNextProfReceipt = true;
      }

      await connection.commit();
      connection.release();

      await insertAuditLog(
        'Cursos',
        'Devolução',
        `Aula encerrada por ${outgoingProf.name} (Turma ${wRem.TURMA_CODIGO}, Aula ${wRem.NUMERO_AULA}). Destino armas: ${cleanDestinoArmas} (${cleanLocalEntregaArmas}); Sobra munições: ${totalSobraInformada} un.${paneRemessaId ? ` | Recibo separado de pane gerado (${paneRemessaId}) para Setor MEAF.` : ''}`,
        outgoingProf,
        req.ip
      );

      return res.json({
        success: true,
        generatedRemessaIds,
        paneRemessaId,
        pendingMeafReceipt,
        pendingNextProfReceipt
      });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/remessas/:id/fechar-aula:', err);
      return res.status(500).json({ error: err.message || 'Erro ao encerrar aula.' });
    }
  });

  // =========================================================================
  // 11B. CONFIRMAR RECEBIMENTO DE DEVOLUÇÃO PELO USUÁRIO MEAF LOGADO
  //      - Valida exclusivamente a senha do usuário MEAF autenticado na sessão
  //      - Retorna armas/materiais ao cofre + computa tiros acumulados
  //      - Aloca sobras de munições no cofre "Provisório CFTP"
  // =========================================================================
  apiRouter.post('/gestao-cursos/remessas/:id/confirmar-devolucao-meaf', async (req: Request, res: Response) => {
    const pool = getPool();
    await ensureGestaoCursosSchema(pool);
    const connection = await pool.getConnection();

    try {
      const { id } = req.params;
      const { meafPassword, actor } = req.body || {};

      const meafUser = await verifyMeafMember(pool, actor);
      if (!meafUser) {
        connection.release();
        return res.status(403).json({
          error: 'Apenas usuários autenticados vinculados à unidade MEAF podem confirmar o recebimento de devoluções.'
        });
      }

      if (!checkUserPassword(meafUser, String(meafPassword || ''), hashPassword)) {
        connection.release();
        return res.status(401).json({
          error: `Senha inválida para o usuário MEAF autenticado (${meafUser.name}).`
        });
      }

      await connection.beginTransaction();

      const [remRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_REMESSAS WHERE ID_REMESSA = ? FOR UPDATE',
        [id]
      );
      if (!remRows || remRows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Remessa não encontrada.' });
      }
      const rem = remRows[0];

      if (rem.STATUS_REMESSA !== 'AGUARDANDO_RECEBIMENTO_MEAF') {
        await connection.rollback();
        connection.release();
        return res.status(409).json({
          error: `Esta remessa não está pendente de recebimento MEAF (status atual: ${rem.STATUS_REMESSA}).`
        });
      }

      let provisorioVaultCode: string | undefined;
      const accumulatedShots = Math.max(0, Math.trunc(Number(rem.TIROS_ACUMULADOS_LINHA || 0)));
      const devolvidoPorNome = String(rem.DEVOLVIDO_POR_NOME || rem.PROFESSOR_NOME || 'Professor');
      const devolvidoPorMasp = String(rem.PROFESSOR_MASP || '');

      // 1) Se for recibo separado de PANE_MANUTENCAO, confirmar recebimento da arma com defeito no Setor MEAF
      //    (mantendo o armamento no status 'Manutenção' até conclusão do reparo na aba Panes/Manutenção)
      if (String(rem.TIPO_RECIBO || '') === 'PANE_MANUTENCAO') {
        await connection.query(
          'UPDATE GESTAO_CURSOS_REMESSA_CAIXAS SET DEVOLVIDA = 1, DATA_DEVOLUCAO = NOW() WHERE REMESSA_ID = ?',
          [id]
        );
        await connection.query(
          `UPDATE GESTAO_CURSOS_PANES_ARMAS
           SET STATUS_PANE = 'RECEBIDA_MEAF',
               RECEBIDA_MEAF_POR_ID = ?,
               RECEBIDA_MEAF_POR_NOME = ?,
               RECEBIDA_MEAF_EM = NOW()
           WHERE RECIBO_PANE_REMESSA_ID = ? AND STATUS_PANE = 'RETIRADA_CAIXA'`,
          [meafUser.id, meafUser.name, id]
        );
      } else if (String(rem.LOCAL_ENTREGA || '') === 'SETOR_MEAF') {
        // 1B) Se as armas/materiais normais foram devolvidas ao setor MEAF, retornar ao cofre e somar tiros acumulados
        const [rcRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_REMESSA_CAIXAS WHERE REMESSA_ID = ? AND COALESCE(DEVOLVIDA, 0) = 0 FOR UPDATE',
          [id]
        );

        for (const rc of rcRows || []) {
          const snapshot = safeJsonParse<any[]>(rc.ITENS_SNAPSHOT_JSON, []);
          for (const it of snapshot) {
            if (it.retiradaPane) continue;

            if (it.tipoItem === 'ARMA' && it.armaId) {
              await addShotsToWeapon(
                connection,
                it.armaId,
                accumulatedShots,
                `CFTP Turma ${rem.TURMA_CODIGO} (Aula ${rem.NUMERO_AULA}) - Recebido no cofre MEAF por ${meafUser.name} (${accumulatedShots} disparos acumulados na linha de tiro)`,
                devolvidoPorNome,
                devolvidoPorMasp
              );

              await connection.query(
                `UPDATE ARMAS
                 SET STATUS_ARMAS = 'No Cofre',
                     COFRE_ID_ARMAS = COALESCE(LOCAL_ANTERIOR_COFRE_ID_ARMAS, COFRE_ID_ARMAS),
                     OBSERVACAO_LOCALIZACAO_ARMAS = NULL
                 WHERE ID_ARMAS = ? AND STATUS_ARMAS = 'Em Aula'`,
                [it.armaId]
              );
            } else if (it.tipoItem === 'MATERIAL' && it.materialId) {
              const qty = Math.max(1, Math.trunc(Number(it.quantidade || 1)));
              await connection.query(
                `UPDATE MATERIAIS
                 SET QUANTIDADE_DISPONIVEL_MATERIAIS = QUANTIDADE_DISPONIVEL_MATERIAIS + ?,
                     QUANTIDADE_EM_USO_MATERIAIS = GREATEST(0, QUANTIDADE_EM_USO_MATERIAIS - ?),
                     QUANTIDADE_EM_AULA_MATERIAIS = GREATEST(0, COALESCE(QUANTIDADE_EM_AULA_MATERIAIS, 0) - ?),
                     OBSERVACAO_AULA_MATERIAIS = CASE WHEN GREATEST(0, COALESCE(QUANTIDADE_EM_AULA_MATERIAIS, 0) - ?) = 0 THEN NULL ELSE OBSERVACAO_AULA_MATERIAIS END
                 WHERE ID_MATERIAIS = ?`,
                [qty, qty, qty, qty, it.materialId]
              );
            }
          }

          await connection.query(
            'UPDATE GESTAO_CURSOS_REMESSA_CAIXAS SET DEVOLVIDA = 1, DATA_DEVOLUCAO = NOW() WHERE ID = ?',
            [rc.ID]
          );
          await connection.query(
            `UPDATE GESTAO_CURSOS_CAIXAS
             SET STATUS_CAIXA = 'No Cofre', REMESSA_ATIVA_ID = NULL, TURMA_ATUAL = NULL, PROFESSORES_ATUAIS = NULL
             WHERE ID_CAIXA = ?`,
            [rc.CAIXA_ID]
          );
        }
      }

      // 2) Se houver sobra de munições pendente de recebimento, alocar no cofre "Provisório CFTP"
      const [rmRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_REMESSA_MUNICOES WHERE REMESSA_ID = ? AND COALESCE(QUANTIDADE_SOBRA_DEVOLVIDA, 0) > 0 AND COFRE_DEVOLUCAO_ID IS NULL FOR UPDATE',
        [id]
      );

      if (rmRows && rmRows.length > 0) {
        const provVault = await ensureProvisorioCftpVault(connection, meafUser.unitId, meafUser.departmentId || null);
        provisorioVaultCode = provVault.code;

        for (const rm of rmRows) {
          const sobraQty = Math.max(0, Math.trunc(Number(rm.QUANTIDADE_SOBRA_DEVOLVIDA || 0)));
          if (sobraQty <= 0) continue;

          const [origStRows]: any = await connection.query(
            `SELECT CALIBRE_ID_ESTOQUE_MUNICOES as calibreId, FABRICANTE_MUNICAO as fabricante,
                    TIPO_MUNICAO as tipoMunicao, PESO_MUNICAO as pesoMunicao,
                    LOTE_MUNICAO as loteMunicao, ANO_FABRICACAO_MUNICAO as anoFabricacao,
                    DESTINACAO_MUNICAO as destinacao
             FROM ESTOQUE_MUNICOES WHERE ID_ESTOQUE_MUNICOES = ?`,
            [rm.ESTOQUE_MUNICAO_ID]
          );
          const orig = origStRows?.[0] || {};
          const calId = orig.calibreId || rm.CALIBRE_ID;

          const [existProv]: any = await connection.query(
            `SELECT ID_ESTOQUE_MUNICOES FROM ESTOQUE_MUNICOES
             WHERE COFRE_ID_ESTOQUE_MUNICOES = ? AND CALIBRE_ID_ESTOQUE_MUNICOES = ?
               AND COALESCE(LOTE_MUNICAO, '') = ? AND COALESCE(FABRICANTE_MUNICAO, '') = ?
             LIMIT 1 FOR UPDATE`,
            [provVault.id, calId, String(orig.loteMunicao || rm.LOTE || ''), String(orig.fabricante || rm.FABRICANTE || '')]
          );

          if (existProv && existProv.length > 0) {
            await connection.query(
              'UPDATE ESTOQUE_MUNICOES SET QUANTIDADE_ESTOQUE_MUNICOES = QUANTIDADE_ESTOQUE_MUNICOES + ? WHERE ID_ESTOQUE_MUNICOES = ?',
              [sobraQty, existProv[0].ID_ESTOQUE_MUNICOES]
            );
          } else {
            const newStockId = `est-provcftp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            await connection.query(
              `INSERT INTO ESTOQUE_MUNICOES
                (ID_ESTOQUE_MUNICOES, CALIBRE_ID_ESTOQUE_MUNICOES, COFRE_ID_ESTOQUE_MUNICOES,
                 DEPARTAMENTO_ID_ESTOQUE_MUNICOES, UNIDADE_ID_ESTOQUE_MUNICOES, QUANTIDADE_ESTOQUE_MUNICOES,
                 FABRICANTE_MUNICAO, TIPO_MUNICAO, PESO_MUNICAO, LOTE_MUNICAO, ANO_FABRICACAO_MUNICAO, DESTINACAO_MUNICAO)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                newStockId,
                calId,
                provVault.id,
                meafUser.departmentId || null,
                meafUser.unitId,
                sobraQty,
                orig.fabricante || rm.FABRICANTE || null,
                orig.tipoMunicao || rm.TIPO_MUNICAO || 'Treinamento',
                orig.pesoMunicao || null,
                orig.loteMunicao || rm.LOTE || null,
                orig.anoFabricacao || null,
                orig.destinacao || 'Treinamento'
              ]
            );
          }

          const movId = `ammo-dev-gc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const motivoEnt = `(Sobra CFTP -> Provisório CFTP) Turma ${rem.TURMA_CODIGO} • Aula ${rem.NUMERO_AULA} • Devolvido por ${devolvidoPorNome}`;
          try {
            await connection.query(
              `INSERT INTO MOVIMENTACOES_MUNICOES
                (ID_MOVIMENTACOES_MUNICOES, CALIBRE_ID_MOVIMENTACOES_MUNICOES, COFRE_ID_MOVIMENTACOES_MUNICOES,
                 UNIDADE_ID_MOVIMENTACOES_MUNICOES, DEPARTAMENTO_ID_MOVIMENTACOES_MUNICOES,
                 TIPO_MOVIMENTACOES_MUNICOES, QUANTIDADE_MOVIMENTACOES_MUNICOES,
                 DESTINATARIO_OU_MOTIVO_MOVIMENTACOES_MUNICOES,
                 TIPO_RESPONSAVEL_MOVIMENTACOES_MUNICOES, RESPONSAVEL_USUARIO_ID_MOVIMENTACOES_MUNICOES,
                 RESPONSAVEL_NOME_MOVIMENTACOES_MUNICOES, RESPONSAVEL_MASP_MOVIMENTACOES_MUNICOES,
                 USUARIO_ID_MOVIMENTACOES_MUNICOES, NOME_USUARIO_MOVIMENTACOES_MUNICOES,
                 OBSERVACAO_MOVIMENTACOES_MUNICOES, DATA_CRIACAO_MOVIMENTACOES_MUNICOES)
               VALUES (?, ?, ?, ?, ?, 'Entrada', ?, ?, 'SISTEMA', ?, ?, ?, ?, ?, ?, NOW())`,
              [
                movId,
                calId,
                provVault.id,
                meafUser.unitId,
                meafUser.departmentId || null,
                sobraQty,
                motivoEnt.slice(0, 250),
                rem.DEVOLVIDO_POR_USER_ID || rem.PROFESSOR_USER_ID,
                devolvidoPorNome,
                devolvidoPorMasp,
                meafUser.id,
                meafUser.name,
                `Protocolo ${rem.PROTOCOLO} • Recebido no setor MEAF por ${meafUser.name} -> Provisório CFTP`
              ]
            );
          } catch {}

          await connection.query(
            `UPDATE GESTAO_CURSOS_REMESSA_MUNICOES
             SET COFRE_DEVOLUCAO_ID = ?, DATA_DEVOLUCAO = NOW()
             WHERE ID = ?`,
            [provVault.id, rm.ID]
          );
        }
      }

      await connection.query(
        `UPDATE GESTAO_CURSOS_REMESSAS
         SET STATUS_REMESSA = 'DEVOLVIDA',
             DEVOLUCAO_ASSINADA_COFRE_EM = NOW(),
             RECEBIDO_DEVOLUCAO_USER_ID = ?,
             RECEBIDO_DEVOLUCAO_NOME = ?
         WHERE ID_REMESSA = ?`,
        [meafUser.id, meafUser.name, id]
      );

      await connection.commit();
      connection.release();

      await insertAuditLog(
        'Cursos',
        'Devolução',
        `Recebimento MEAF confirmado por ${meafUser.name} no protocolo ${rem.PROTOCOLO} (Turma ${rem.TURMA_CODIGO}, Aula ${rem.NUMERO_AULA})${provisorioVaultCode ? ` — sobra alocada em ${provisorioVaultCode}` : ''}.`,
        meafUser,
        req.ip
      );

      return res.json({
        success: true,
        provisorioVaultCode
      });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/remessas/:id/confirmar-devolucao-meaf:', err);
      return res.status(500).json({ error: err.message || 'Erro ao confirmar recebimento MEAF.' });
    }
  });

  // =========================================================================
  // 11C. ASSINAR RECEBIMENTO E/OU ASSUMIR MATERIAIS DE AULA ANTERIOR ENCERRADA
  //      - Permite que o professor receba remessas pendentes destinadas à aula
  //        e/ou assuma caixas de aula anterior encerrada sem recibo emitido
  //        (marcando a remessa anterior como RECIBO_PENDENTE = 1)
  // =========================================================================
  apiRouter.post('/gestao-cursos/remessas/assumir-aula-anterior', async (req: Request, res: Response) => {
    const pool = getPool();
    await ensureGestaoCursosSchema(pool);
    const connection = await pool.getConnection();

    try {
      const {
        actor,
        password,
        pendingRemessaIds,
        claimFromRemessaIds,
        aulaInfo
      } = req.body || {};

      const actorUser = await fetchDbUser(pool, { id: actor?.id, masp: actor?.masp });
      if (!actorUser) {
        connection.release();
        return res.status(401).json({
          error: 'Sessão do professor não autenticada. Faça login com sua própria conta para assinar o recibo.'
        });
      }

      if (!checkUserPassword(actorUser, String(password || ''), hashPassword)) {
        connection.release();
        return res.status(401).json({
          error: 'Senha incorreta. Informe a sua própria senha para assinar o recebimento dos materiais.'
        });
      }

      const cleanPendingIds = Array.from(
        new Set(
          (Array.isArray(pendingRemessaIds) ? pendingRemessaIds : [])
            .map((x: any) => String(x || '').trim())
            .filter(Boolean)
        )
      );
      const cleanClaimIds = Array.from(
        new Set(
          (Array.isArray(claimFromRemessaIds) ? claimFromRemessaIds : [])
            .map((x: any) => String(x || '').trim())
            .filter((x: string) => x && !cleanPendingIds.includes(x))
        )
      );

      if (cleanPendingIds.length === 0 && cleanClaimIds.length === 0) {
        connection.release();
        return res.status(400).json({ error: 'Nenhuma remessa pendente ou material de aula anterior informado.' });
      }

      const normText = (v?: string | null) =>
        String(v || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toUpperCase()
          .trim();

      const actorNormName = normText(actorUser.name);
      const actorDigitsMasp = String(actorUser.masp || '').replace(/\D/g, '').trim();
      const isCoordinator =
        isUnrestrictedAdminDbUser(actorUser) ||
        actorUser.role === 'Gerente';

      await connection.beginTransaction();

      const signedRemessaIds: string[] = [];
      const createdClaimRemessaIds: string[] = [];
      const claimedOriginRemessaIds = new Set<string>();

      // FASE 1: Assinar todas as remessas AGUARDANDO_ASSINATURA_PROFESSOR destinadas à aula
      for (const remId of cleanPendingIds) {
        const [remRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_REMESSAS WHERE ID_REMESSA = ? FOR UPDATE',
          [remId]
        );
        if (!remRows || remRows.length === 0) continue;
        const rem = remRows[0];

        if (rem.STATUS_REMESSA !== 'AGUARDANDO_ASSINATURA_PROFESSOR') {
          continue;
        }

        const remProfDigits = String(rem.PROFESSOR_MASP || '').replace(/\D/g, '').trim();
        const teamNamesNorm = normText(rem.PROFESSORES_EQUIPE_NOMES);
        const isAllowedSigner =
          isCoordinator ||
          actorUser.id === String(rem.PROFESSOR_USER_ID || '') ||
          (Boolean(actorDigitsMasp) && actorDigitsMasp === remProfDigits) ||
          (Boolean(actorNormName) && teamNamesNorm.includes(actorNormName)) ||
          (Boolean(actorNormName) && normText(aulaInfo?.professoresEquipeNomes).includes(actorNormName));

        if (!isAllowedSigner) {
          await connection.rollback();
          connection.release();
          return res.status(403).json({
            error: `Apenas um professor vinculado a esta aula pode assinar o recibo ${rem.PROTOCOLO}.`
          });
        }

        const profDisplayNames = String(rem.PROFESSORES_EQUIPE_NOMES || aulaInfo?.professoresEquipeNomes || actorUser.name).trim();
        const turmaLabel = String(rem.TURMA_CODIGO || aulaInfo?.turmaCodigo || '').trim();
        const isHandoverFromPrevious = Boolean(rem.REMESSA_ORIGEM_ID);

        const [rcRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_REMESSA_CAIXAS WHERE REMESSA_ID = ?',
          [remId]
        );

        for (const rc of rcRows || []) {
          const snapshotItems = safeJsonParse<any[]>(rc.ITENS_SNAPSHOT_JSON, []);
          for (const it of snapshotItems) {
            if (it.retiradaPane) continue;

            if (it.tipoItem === 'ARMA' && it.armaId) {
              const [wRows]: any = await connection.query(
                'SELECT ID_ARMAS, STATUS_ARMAS, NUMERO_SERIE_ARMAS, COFRE_ID_ARMAS FROM ARMAS WHERE ID_ARMAS = ? FOR UPDATE',
                [it.armaId]
              );
              if (!wRows || wRows.length === 0) {
                await connection.rollback();
                connection.release();
                return res.status(409).json({ error: `Arma ${it.weaponSerialNumber || it.armaId} não encontrada.` });
              }
              const allowedStatuses = isHandoverFromPrevious ? ['No Cofre', 'Em Aula'] : ['No Cofre'];
              if (!allowedStatuses.includes(wRows[0].STATUS_ARMAS)) {
                await connection.rollback();
                connection.release();
                return res.status(409).json({
                  error: `Arma S/N ${wRows[0].NUMERO_SERIE_ARMAS} não está disponível para recebimento (status: ${wRows[0].STATUS_ARMAS}).`
                });
              }

              const locNote = `Em Aula | Turma: ${turmaLabel} | Professores: ${profDisplayNames} | Caixa: ${rc.CAIXA_NOME} | Prot.: ${rem.PROTOCOLO}`;
              await connection.query(
                `UPDATE ARMAS
                 SET STATUS_ARMAS = 'Em Aula',
                     OBSERVACAO_LOCALIZACAO_ARMAS = ?,
                     LOCAL_ANTERIOR_COFRE_ID_ARMAS = COALESCE(COFRE_ID_ARMAS, LOCAL_ANTERIOR_COFRE_ID_ARMAS)
                 WHERE ID_ARMAS = ?`,
                [locNote.slice(0, 250), it.armaId]
              );
            } else if (it.tipoItem === 'MATERIAL' && it.materialId) {
              const qty = Math.max(1, Math.trunc(Number(it.quantidade || 1)));
              const [mRows]: any = await connection.query(
                `SELECT ID_MATERIAIS, NOME_MATERIAIS, QUANTIDADE_DISPONIVEL_MATERIAIS, QUANTIDADE_EM_USO_MATERIAIS,
                        COALESCE(QUANTIDADE_EM_AULA_MATERIAIS, 0) as qtdEmAula, OBSERVACAO_AULA_MATERIAIS
                 FROM MATERIAIS WHERE ID_MATERIAIS = ? FOR UPDATE`,
                [it.materialId]
              );
              if (!mRows || mRows.length === 0) {
                await connection.rollback();
                connection.release();
                return res.status(409).json({ error: `Material ${it.materialNome || it.materialId} não encontrado.` });
              }
              const m = mRows[0];
              const entryNote = `Turma: ${turmaLabel} | Professores: ${profDisplayNames} | Caixa: ${rc.CAIXA_NOME} (${qty} un.)`;

              if (isHandoverFromPrevious) {
                await connection.query(
                  `UPDATE MATERIAIS SET OBSERVACAO_AULA_MATERIAIS = ? WHERE ID_MATERIAIS = ?`,
                  [entryNote.slice(0, 495), it.materialId]
                );
              } else {
                const disp = Number(m.QUANTIDADE_DISPONIVEL_MATERIAIS || 0);
                if (disp < qty) {
                  await connection.rollback();
                  connection.release();
                  return res.status(409).json({
                    error: `Saldo insuficiente de "${m.NOME_MATERIAIS}" no Cofre de Materiais (disponível: ${disp}, necessário: ${qty}).`
                  });
                }
                const existingNote = String(m.OBSERVACAO_AULA_MATERIAIS || '').trim();
                const mergedNote = existingNote ? `${existingNote} ;; ${entryNote}` : entryNote;
                await connection.query(
                  `UPDATE MATERIAIS
                   SET QUANTIDADE_DISPONIVEL_MATERIAIS = QUANTIDADE_DISPONIVEL_MATERIAIS - ?,
                       QUANTIDADE_EM_USO_MATERIAIS = QUANTIDADE_EM_USO_MATERIAIS + ?,
                       QUANTIDADE_EM_AULA_MATERIAIS = COALESCE(QUANTIDADE_EM_AULA_MATERIAIS, 0) + ?,
                       OBSERVACAO_AULA_MATERIAIS = ?
                   WHERE ID_MATERIAIS = ?`,
                  [qty, qty, qty, mergedNote.slice(0, 495), it.materialId]
                );
              }
            }
          }

          await connection.query(
            `UPDATE GESTAO_CURSOS_CAIXAS
             SET STATUS_CAIXA = 'Em Aula', REMESSA_ATIVA_ID = ?, TURMA_ATUAL = ?, PROFESSORES_ATUAIS = ?
             WHERE ID_CAIXA = ?`,
            [remId, turmaLabel, profDisplayNames.slice(0, 490), rc.CAIXA_ID]
          );
        }

        if (isHandoverFromPrevious && rem.REMESSA_ORIGEM_ID) {
          claimedOriginRemessaIds.add(String(rem.REMESSA_ORIGEM_ID));
          await connection.query(
            `UPDATE GESTAO_CURSOS_REMESSA_CAIXAS SET DEVOLVIDA = 1, DATA_DEVOLUCAO = NOW() WHERE REMESSA_ID = ?`,
            [rem.REMESSA_ORIGEM_ID]
          );
          await connection.query(
            `UPDATE GESTAO_CURSOS_REMESSAS
             SET STATUS_REMESSA = 'DEVOLVIDA',
                 RECIBO_PENDENTE = 0,
                 DEVOLUCAO_ASSINADA_COFRE_EM = NOW(),
                 RECEBIDO_DEVOLUCAO_USER_ID = ?,
                 RECEBIDO_DEVOLUCAO_NOME = ?
             WHERE ID_REMESSA = ?`,
            [actorUser.id, actorUser.name, rem.REMESSA_ORIGEM_ID]
          );
        }

        const [rmRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_REMESSA_MUNICOES WHERE REMESSA_ID = ? AND DEBITADA_COFRE = 0',
          [remId]
        );
        for (const rm of rmRows || []) {
          const qtyToDeduct = Math.max(0, Math.trunc(Number(rm.QUANTIDADE_ENVIADA || 0)));
          if (qtyToDeduct <= 0) continue;

          const [stRows]: any = await connection.query(
            `SELECT ID_ESTOQUE_MUNICOES, QUANTIDADE_ESTOQUE_MUNICOES, CALIBRE_ID_ESTOQUE_MUNICOES,
                    COFRE_ID_ESTOQUE_MUNICOES, DEPARTAMENTO_ID_ESTOQUE_MUNICOES, UNIDADE_ID_ESTOQUE_MUNICOES,
                    FABRICANTE_MUNICAO, TIPO_MUNICAO, LOTE_MUNICAO
             FROM ESTOQUE_MUNICOES WHERE ID_ESTOQUE_MUNICOES = ? FOR UPDATE`,
            [rm.ESTOQUE_MUNICAO_ID]
          );
          if (!stRows || stRows.length === 0) {
            await connection.rollback();
            connection.release();
            return res.status(409).json({
              error: `Lote de munição ${rm.CALIBRE_NOME} não foi encontrado no Cofre Munições.`
            });
          }
          const st = stRows[0];
          const currentQty = Number(st.QUANTIDADE_ESTOQUE_MUNICOES || 0);
          if (currentQty < qtyToDeduct) {
            await connection.rollback();
            connection.release();
            return res.status(409).json({
              error: `Saldo insuficiente de ${rm.CALIBRE_NOME} no cofre ${rm.COFRE_CODIGO || ''} (disponível: ${currentQty}, necessário: ${qtyToDeduct}).`
            });
          }

          await connection.query(
            'UPDATE ESTOQUE_MUNICOES SET QUANTIDADE_ESTOQUE_MUNICOES = QUANTIDADE_ESTOQUE_MUNICOES - ? WHERE ID_ESTOQUE_MUNICOES = ?',
            [qtyToDeduct, st.ID_ESTOQUE_MUNICOES]
          );
          await connection.query(
            'UPDATE GESTAO_CURSOS_REMESSA_MUNICOES SET DEBITADA_COFRE = 1, DATA_DEBITO = NOW() WHERE ID = ?',
            [rm.ID]
          );

          const ammoMovId = `ammo-gc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const motivo = `(Gestão de Cursos) ${rem.CURSO_NOME || 'Curso'} • Turma ${turmaLabel} • Aula ${rem.NUMERO_AULA} • Prof. ${profDisplayNames}`;
          const obsDetalhes = [
            `Protocolo ${rem.PROTOCOLO} • Recebimento na abertura de aula por ${actorUser.name}`,
            st.FABRICANTE_MUNICAO ? `Fab: ${st.FABRICANTE_MUNICAO}` : '',
            st.TIPO_MUNICAO ? `Tipo: ${st.TIPO_MUNICAO}` : '',
            st.LOTE_MUNICAO ? `Lote: ${st.LOTE_MUNICAO}` : ''
          ]
            .filter(Boolean)
            .join(' | ');
          try {
            await connection.query(
              `INSERT INTO MOVIMENTACOES_MUNICOES
                (ID_MOVIMENTACOES_MUNICOES, CALIBRE_ID_MOVIMENTACOES_MUNICOES, COFRE_ID_MOVIMENTACOES_MUNICOES,
                 UNIDADE_ID_MOVIMENTACOES_MUNICOES, DEPARTAMENTO_ID_MOVIMENTACOES_MUNICOES,
                 TIPO_MOVIMENTACOES_MUNICOES, QUANTIDADE_MOVIMENTACOES_MUNICOES,
                 DESTINATARIO_OU_MOTIVO_MOVIMENTACOES_MUNICOES,
                 TIPO_RESPONSAVEL_MOVIMENTACOES_MUNICOES, RESPONSAVEL_USUARIO_ID_MOVIMENTACOES_MUNICOES,
                 RESPONSAVEL_NOME_MOVIMENTACOES_MUNICOES, RESPONSAVEL_MASP_MOVIMENTACOES_MUNICOES,
                 USUARIO_ID_MOVIMENTACOES_MUNICOES, NOME_USUARIO_MOVIMENTACOES_MUNICOES,
                 OBSERVACAO_MOVIMENTACOES_MUNICOES, DATA_CRIACAO_MOVIMENTACOES_MUNICOES)
               VALUES (?, ?, ?, ?, ?, 'Saída', ?, ?, 'SISTEMA', ?, ?, ?, ?, ?, ?, NOW())`,
              [
                ammoMovId,
                st.CALIBRE_ID_ESTOQUE_MUNICOES,
                st.COFRE_ID_ESTOQUE_MUNICOES,
                st.UNIDADE_ID_ESTOQUE_MUNICOES || rem.UNIDADE_ID,
                st.DEPARTAMENTO_ID_ESTOQUE_MUNICOES || rem.DEPARTAMENTO_ID,
                qtyToDeduct,
                motivo.slice(0, 250),
                actorUser.id,
                actorUser.name,
                actorUser.masp,
                rem.REMETENTE_USER_ID,
                rem.REMETENTE_NOME,
                obsDetalhes.slice(0, 490)
              ]
            );
          } catch {}
        }

        const signedIso = new Date().toISOString();
        const profSigHash = makeSignatureHash(rem.PROTOCOLO, actorUser.id, actorUser.masp, 'PROFESSOR', signedIso);
        await connection.query(
          `UPDATE GESTAO_CURSOS_REMESSAS
           SET STATUS_REMESSA = 'AULA_INICIADA',
               PROFESSOR_USER_ID = ?,
               PROFESSOR_NOME = ?,
               PROFESSOR_MASP = ?,
               ASSINATURA_PROFESSOR_HASH = ?,
               ASSINATURA_PROFESSOR_EM = NOW(),
               AULA_INICIADA_EM = COALESCE(AULA_INICIADA_EM, NOW()),
               AULA_INICIADA_POR_ID = COALESCE(AULA_INICIADA_POR_ID, ?),
               RECIBO_PENDENTE = 0
           WHERE ID_REMESSA = ?`,
          [actorUser.id, actorUser.name, actorUser.masp, profSigHash, actorUser.id, remId]
        );
        signedRemessaIds.push(remId);
      }

      // FASE 2: Assumir armas/materiais de aula anterior encerrada (sem recibo emitido pelo professor anterior)
      for (const originId of cleanClaimIds) {
        if (claimedOriginRemessaIds.has(originId)) continue;

        const [origRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_REMESSAS WHERE ID_REMESSA = ? FOR UPDATE',
          [originId]
        );
        if (!origRows || origRows.length === 0) continue;
        const orig = origRows[0];

        if (!['EM_AULA', 'AULA_INICIADA', 'AULA_ENCERRADA'].includes(String(orig.STATUS_REMESSA))) {
          continue;
        }

        const [origRcRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_REMESSA_CAIXAS WHERE REMESSA_ID = ? AND COALESCE(DEVOLVIDA, 0) = 0 FOR UPDATE',
          [originId]
        );
        if (!origRcRows || origRcRows.length === 0) continue;

        // Evita duplicar se já houver remessa de repasse pendente para a mesma origem
        const [existingChild]: any = await connection.query(
          `SELECT ID_REMESSA FROM GESTAO_CURSOS_REMESSAS
           WHERE REMESSA_ORIGEM_ID = ? AND STATUS_REMESSA = 'AGUARDANDO_ASSINATURA_PROFESSOR'
           LIMIT 1 FOR UPDATE`,
          [originId]
        );
        if (existingChild && existingChild.length > 0) {
          continue;
        }

        const claimRemId = `gc-rem-ass-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const protocolo = buildProtocolo('GC-AM');
        const nowIso = new Date().toISOString();
        const profSigHash = makeSignatureHash(protocolo, actorUser.id, actorUser.masp, 'PROFESSOR', nowIso);

        const nextTurma = String(aulaInfo?.turmaCodigo || orig.TURMA_CODIGO || '').trim().slice(0, 128);
        const nextNumAula = Math.max(1, Math.trunc(Number(aulaInfo?.numeroAula || Number(orig.NUMERO_AULA || 1) + 1)));
        const nextProfs = String(aulaInfo?.professoresEquipeNomes || actorUser.name).trim().slice(0, 490);
        const nextDataAula = normalizeIsoDateOnly(aulaInfo?.dataAula) || normalizeIsoDateOnly(orig.DATA_AULA);
        const nextHoraIni = String(aulaInfo?.horarioInicio || '').trim().slice(0, 16) || null;
        const nextHoraFim = String(aulaInfo?.horarioFim || '').trim().slice(0, 16) || null;
        const nextSala = String(aulaInfo?.salaAula || orig.SALA_AULA || '').trim().slice(0, 120) || null;
        const nextLocal = ['SETOR_MEAF', 'COFRE_ESTANDE', 'EM_MAOS'].includes(String(aulaInfo?.localEntrega || ''))
          ? String(aulaInfo.localEntrega)
          : 'COFRE_ESTANDE';

        const claimObs = `Material assumido diretamente por ${actorUser.name} (MASP ${actorUser.masp}) ao iniciar a Aula ${nextNumAula} (Turma ${nextTurma}) sem emissão prévia de recibo pelo professor anterior (${orig.PROFESSOR_NOME}). Origem ${orig.PROTOCOLO} marcada como RECIBO PENDENTE.`;

        await connection.query(
          `INSERT INTO GESTAO_CURSOS_REMESSAS
            (ID_REMESSA, PROTOCOLO, TIPO_RECIBO, TIPO_CURSO, CURSO_ID, CURSO_NOME, TURMA_ID, TURMA_CODIGO,
             QUANTIDADE_ALUNOS, PLANO_AULA_ID, PLANO_AULA_NOME, NUMERO_AULA, TITULO_AULA, CLASSIFICACAO_AULA,
             DATA_AULA, HORARIO_INICIO, HORARIO_FIM, SALA_AULA, SIGLA_DISCIPLINA, LOCAL_ENTREGA,
             REMESSA_ORIGEM_ID, PROFESSOR_ANTERIOR_NOME, PROFESSOR_ANTERIOR_MASP, TIROS_ACUMULADOS_LINHA,
             UNIDADE_ID, DEPARTAMENTO_ID, STATUS_REMESSA, RECIBO_PENDENTE,
             REMETENTE_USER_ID, REMETENTE_NOME, REMETENTE_MASP, ASSINATURA_REMETENTE_HASH, ASSINATURA_REMETENTE_EM,
             PROFESSOR_USER_ID, PROFESSOR_NOME, PROFESSOR_MASP, PROFESSORES_EQUIPE_NOMES,
             ASSINATURA_PROFESSOR_HASH, ASSINATURA_PROFESSOR_EM, AULA_INICIADA_EM, AULA_INICIADA_POR_ID, OBSERVACOES)
           VALUES (?, ?, 'ARMAS_MATERIAIS', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                   ?, ?, ?, ?, ?, ?, 'AULA_INICIADA', 0, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, NOW(), NOW(), ?, ?)`,
          [
            claimRemId,
            protocolo,
            String(aulaInfo?.tipoCurso || orig.TIPO_CURSO || 'Formação').slice(0, 64),
            aulaInfo?.cursoId ? String(aulaInfo.cursoId).slice(0, 64) : orig.CURSO_ID,
            aulaInfo?.cursoNome ? String(aulaInfo.cursoNome).slice(0, 255) : orig.CURSO_NOME,
            aulaInfo?.turmaId ? String(aulaInfo.turmaId).slice(0, 64) : orig.TURMA_ID,
            nextTurma,
            Math.max(0, Math.trunc(Number(aulaInfo?.quantidadeAlunos ?? orig.QUANTIDADE_ALUNOS ?? 0))),
            aulaInfo?.planoAulaId ? String(aulaInfo.planoAulaId).slice(0, 64) : orig.PLANO_AULA_ID,
            aulaInfo?.planoAulaNome ? String(aulaInfo.planoAulaNome).slice(0, 255) : orig.PLANO_AULA_NOME,
            nextNumAula,
            aulaInfo?.tituloAula ? String(aulaInfo.tituloAula).slice(0, 250) : orig.TITULO_AULA,
            aulaInfo?.classificacaoAula ? String(aulaInfo.classificacaoAula).slice(0, 64) : orig.CLASSIFICACAO_AULA,
            nextDataAula,
            nextHoraIni,
            nextHoraFim,
            nextSala,
            aulaInfo?.siglaDisciplina ? String(aulaInfo.siglaDisciplina).slice(0, 64) : orig.SIGLA_DISCIPLINA,
            nextLocal,
            originId,
            orig.PROFESSOR_NOME,
            orig.PROFESSOR_MASP,
            Math.max(0, Math.trunc(Number(orig.TIROS_ACUMULADOS_LINHA || 0))),
            orig.UNIDADE_ID,
            orig.DEPARTAMENTO_ID,
            orig.PROFESSOR_USER_ID,
            orig.PROFESSOR_NOME,
            orig.PROFESSOR_MASP,
            actorUser.id,
            actorUser.name,
            actorUser.masp,
            nextProfs,
            profSigHash,
            actorUser.id,
            claimObs.slice(0, 1000)
          ]
        );

        for (let i = 0; i < origRcRows.length; i++) {
          const rc = origRcRows[i];
          const intactItems = safeJsonParse<any[]>(rc.ITENS_SNAPSHOT_JSON, []).filter((it: any) => !it.retiradaPane);
          const newRcId = `gc-rc-ass-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`;

          await connection.query(
            `INSERT INTO GESTAO_CURSOS_REMESSA_CAIXAS
              (ID, REMESSA_ID, CAIXA_ID, CAIXA_NOME, TIPO_CAIXA, ITENS_SNAPSHOT_JSON)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [newRcId, claimRemId, rc.CAIXA_ID, rc.CAIXA_NOME, rc.TIPO_CAIXA, JSON.stringify(intactItems)]
          );

          for (const it of intactItems) {
            if (it.tipoItem === 'ARMA' && it.armaId) {
              const locNote = `Em Aula | Turma: ${nextTurma} | Professores: ${nextProfs} | Caixa: ${rc.CAIXA_NOME} | Prot.: ${protocolo}`;
              await connection.query(
                `UPDATE ARMAS SET STATUS_ARMAS = 'Em Aula', OBSERVACAO_LOCALIZACAO_ARMAS = ? WHERE ID_ARMAS = ?`,
                [locNote.slice(0, 250), it.armaId]
              );
            } else if (it.tipoItem === 'MATERIAL' && it.materialId) {
              const qty = Math.max(1, Math.trunc(Number(it.quantidade || 1)));
              const entryNote = `Turma: ${nextTurma} | Professores: ${nextProfs} | Caixa: ${rc.CAIXA_NOME} (${qty} un.)`;
              await connection.query(
                `UPDATE MATERIAIS SET OBSERVACAO_AULA_MATERIAIS = ? WHERE ID_MATERIAIS = ?`,
                [entryNote.slice(0, 495), it.materialId]
              );
            }
          }

          await connection.query(
            `UPDATE GESTAO_CURSOS_CAIXAS
             SET STATUS_CAIXA = 'Em Aula', REMESSA_ATIVA_ID = ?, TURMA_ATUAL = ?, PROFESSORES_ATUAIS = ?
             WHERE ID_CAIXA = ?`,
            [claimRemId, nextTurma, nextProfs, rc.CAIXA_ID]
          );

          await connection.query(
            `UPDATE GESTAO_CURSOS_REMESSA_CAIXAS SET DEVOLVIDA = 1, DATA_DEVOLUCAO = NOW() WHERE ID = ?`,
            [rc.ID]
          );
        }

        const prevObs = String(orig.OBSERVACOES_DEVOLUCAO || '').trim();
        const pendingNote = `Recibo pendente: material assumido por ${actorUser.name} (Prot. ${protocolo}) sem emissão prévia do recibo de repasse.`;
        const mergedOrigObs = prevObs ? `${prevObs} | ${pendingNote}` : pendingNote;

        await connection.query(
          `UPDATE GESTAO_CURSOS_REMESSAS
           SET STATUS_REMESSA = 'AULA_ENCERRADA',
               RECIBO_PENDENTE = 1,
               AULA_FECHADA_EM = COALESCE(AULA_FECHADA_EM, NOW()),
               RECEBIDO_DEVOLUCAO_USER_ID = ?,
               RECEBIDO_DEVOLUCAO_NOME = ?,
               OBSERVACOES_DEVOLUCAO = ?
           WHERE ID_REMESSA = ?`,
          [actorUser.id, actorUser.name, mergedOrigObs.slice(0, 1000), originId]
        );

        createdClaimRemessaIds.push(claimRemId);
      }

      await connection.commit();
      connection.release();

      await insertAuditLog(
        'Cursos',
        'Recebimento de Material',
        `Professor ${actorUser.name} assinou recebimento para abrir aula (${signedRemessaIds.length} remessa(s) pendente(s), ${createdClaimRemessaIds.length} carga(s) assumida(s) de aula anterior com recibo pendente).`,
        actorUser,
        req.ip
      );

      return res.json({
        success: true,
        signedRemessaIds,
        createdClaimRemessaIds
      });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/remessas/assumir-aula-anterior:', err);
      return res.status(500).json({ error: err.message || 'Erro ao assinar recebimento dos materiais da aula.' });
    }
  });

  // =========================================================================
  // 11D. REGULARIZAR RECIBO PENDENTE (ASSINATURA RETROATIVA DO PROFESSOR OU MEAF)
  // =========================================================================
  apiRouter.post('/gestao-cursos/remessas/:id/regularizar-recibo-pendente', async (req: Request, res: Response) => {
    const pool = getPool();
    await ensureGestaoCursosSchema(pool);
    const connection = await pool.getConnection();

    try {
      const { id } = req.params;
      const { actor, password, observacoes } = req.body || {};

      const actorUser = await fetchDbUser(pool, { id: actor?.id, masp: actor?.masp });
      if (!actorUser) {
        connection.release();
        return res.status(401).json({ error: 'Usuário autenticado não encontrado.' });
      }
      if (!checkUserPassword(actorUser, String(password || ''), hashPassword)) {
        connection.release();
        return res.status(401).json({ error: 'Senha incorreta.' });
      }

      const meafMember = await verifyMeafMember(pool, actor);

      await connection.beginTransaction();
      const [remRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_REMESSAS WHERE ID_REMESSA = ? FOR UPDATE',
        [id]
      );
      if (!remRows || remRows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Remessa não encontrada.' });
      }
      const rem = remRows[0];

      const actorMaspDigits = String(actorUser.masp || '').replace(/\D/g, '').trim();
      const remProfMaspDigits = String(rem.PROFESSOR_MASP || '').replace(/\D/g, '').trim();
      const isOriginalProf =
        actorUser.id === String(rem.PROFESSOR_USER_ID || '') ||
        (Boolean(actorMaspDigits) && actorMaspDigits === remProfMaspDigits);
      const isAdmin = isUnrestrictedAdminDbUser(actorUser);

      if (!isOriginalProf && !meafMember && !isAdmin) {
        await connection.rollback();
        connection.release();
        return res.status(403).json({
          error: 'Apenas o professor responsável pela remessa anterior ou um integrante do setor MEAF pode regularizar este recibo pendente.'
        });
      }

      const [unreturnedBoxes]: any = await connection.query(
        'SELECT COUNT(*) as cnt FROM GESTAO_CURSOS_REMESSA_CAIXAS WHERE REMESSA_ID = ? AND COALESCE(DEVOLVIDA, 0) = 0',
        [id]
      );
      const [pendingMeafAmmo]: any = await connection.query(
        'SELECT COUNT(*) as cnt FROM GESTAO_CURSOS_REMESSA_MUNICOES WHERE REMESSA_ID = ? AND COALESCE(QUANTIDADE_SOBRA_DEVOLVIDA, 0) > 0 AND COFRE_DEVOLUCAO_ID IS NULL',
        [id]
      );

      const hasPendingBoxes = Number(unreturnedBoxes?.[0]?.cnt || 0) > 0;
      const hasPendingAmmo = Number(pendingMeafAmmo?.[0]?.cnt || 0) > 0;
      const nextStatus = !hasPendingBoxes && !hasPendingAmmo ? 'DEVOLVIDA' : rem.STATUS_REMESSA;

      const cleanObs = String(observacoes || '').trim().slice(0, 400);
      const regNote = `Recibo pendente regularizado por ${actorUser.name} (MASP ${actorUser.masp})${cleanObs ? `: ${cleanObs}` : ''}.`;
      const prevObs = String(rem.OBSERVACOES_DEVOLUCAO || '').trim();
      const mergedObs = prevObs ? `${prevObs} | ${regNote}` : regNote;

      await connection.query(
        `UPDATE GESTAO_CURSOS_REMESSAS
         SET RECIBO_PENDENTE = 0,
             STATUS_REMESSA = ?,
             DEVOLUCAO_ASSINADA_PROFESSOR_EM = COALESCE(DEVOLUCAO_ASSINADA_PROFESSOR_EM, NOW()),
             DEVOLUCAO_ASSINADA_COFRE_EM = CASE WHEN ? = 'DEVOLVIDA' THEN COALESCE(DEVOLUCAO_ASSINADA_COFRE_EM, NOW()) ELSE DEVOLUCAO_ASSINADA_COFRE_EM END,
             DEVOLVIDO_POR_USER_ID = COALESCE(DEVOLVIDO_POR_USER_ID, ?),
             DEVOLVIDO_POR_NOME = COALESCE(DEVOLVIDO_POR_NOME, ?),
             OBSERVACOES_DEVOLUCAO = ?
         WHERE ID_REMESSA = ?`,
        [nextStatus, nextStatus, actorUser.id, actorUser.name, mergedObs.slice(0, 1000), id]
      );

      await connection.commit();
      connection.release();

      await insertAuditLog(
        'Cursos',
        'Regularização de Recibo',
        `Recibo pendente da remessa ${rem.PROTOCOLO} (Turma ${rem.TURMA_CODIGO}, Aula ${rem.NUMERO_AULA}) regularizado por ${actorUser.name}.`,
        actorUser,
        req.ip
      );

      return res.json({ success: true, status: nextStatus });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/remessas/:id/regularizar-recibo-pendente:', err);
      return res.status(500).json({ error: err.message || 'Erro ao regularizar recibo pendente.' });
    }
  });

  // =========================================================================
  // 11E. AÇÃO DIRETA DO SETOR MEAF (RECEBER, DEVOLVER OU TRANSFERIR)
  //      - Permite que o setor MEAF devolva, transfira ou receba materiais,
  //        armas e munições mesmo sem o professor emitir a movimentação
  // =========================================================================
  apiRouter.post('/gestao-cursos/remessas/:id/acao-setor-meaf', async (req: Request, res: Response) => {
    const pool = getPool();
    await ensureGestaoCursosSchema(pool);
    const connection = await pool.getConnection();

    try {
      const { id } = req.params;
      const {
        actor,
        meafPassword,
        acao,
        tirosAulaAtual,
        sobrasMunicoes,
        observacoes,
        destinoProfessorUserId,
        destinoTurmaCodigo,
        destinoNumeroAula,
        destinoDataAula,
        destinoHorarioInicio,
        destinoHorarioFim,
        destinoSalaAula,
        destinoLocalEntrega,
        destinoProfessoresEquipeNomes
      } = req.body || {};

      const cleanAcao = String(acao || '').toUpperCase().trim();
      if (!['RECEBER', 'DEVOLVER', 'TRANSFERIR'].includes(cleanAcao)) {
        connection.release();
        return res.status(400).json({ error: 'Ação inválida. Utilize RECEBER, DEVOLVER ou TRANSFERIR.' });
      }

      const meafUser = await verifyMeafMember(pool, actor);
      if (!meafUser) {
        connection.release();
        return res.status(403).json({
          error: 'Apenas usuários autenticados vinculados à unidade MEAF podem executar ações diretas do setor.'
        });
      }

      if (!checkUserPassword(meafUser, String(meafPassword || ''), hashPassword)) {
        connection.release();
        return res.status(401).json({
          error: `Senha inválida para o usuário MEAF autenticado (${meafUser.name}).`
        });
      }

      await connection.beginTransaction();

      const [remRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_REMESSAS WHERE ID_REMESSA = ? FOR UPDATE',
        [id]
      );
      if (!remRows || remRows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Remessa não encontrada.' });
      }
      const rem = remRows[0];

      if (rem.STATUS_REMESSA === 'DEVOLVIDA' || rem.STATUS_REMESSA === 'CANCELADA') {
        await connection.rollback();
        connection.release();
        return res.status(409).json({
          error: `Esta remessa já está finalizada (status atual: ${rem.STATUS_REMESSA}).`
        });
      }

      const cleanObs = String(observacoes || '').trim().slice(0, 450);
      const sobrasInput: Array<{ remessaMunicaoId: string; quantidadeSobra: number }> = Array.isArray(sobrasMunicoes)
        ? sobrasMunicoes.map((s: any) => ({
            remessaMunicaoId: String(s?.remessaMunicaoId || '').trim(),
            quantidadeSobra: Math.max(0, Math.trunc(Number(s?.quantidadeSobra || 0)))
          }))
        : [];
      const cleanTiros = Math.max(0, Math.trunc(Number(tirosAulaAtual || 0)));
      const originIsOut = rem.STATUS_REMESSA !== 'AGUARDANDO_ASSINATURA_PROFESSOR' || Boolean(rem.REMESSA_ORIGEM_ID);

      let provisorioVaultCode: string | undefined;
      let newRemessaId: string | undefined;

      if (cleanAcao === 'RECEBER' || cleanAcao === 'DEVOLVER') {
        const accumulatedShots = Math.max(0, Math.trunc(Number(rem.TIROS_ACUMULADOS_LINHA || 0))) + cleanTiros;

        const [rcRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_REMESSA_CAIXAS WHERE REMESSA_ID = ? AND COALESCE(DEVOLVIDA, 0) = 0 FOR UPDATE',
          [id]
        );

        for (const rc of rcRows || []) {
          const snapshot = safeJsonParse<any[]>(rc.ITENS_SNAPSHOT_JSON, []);
          if (originIsOut) {
            for (const it of snapshot) {
              if (it.retiradaPane) continue;
              if (it.tipoItem === 'ARMA' && it.armaId) {
                if (accumulatedShots > 0) {
                  await addShotsToWeapon(
                    connection,
                    it.armaId,
                    accumulatedShots,
                    `CFTP Turma ${rem.TURMA_CODIGO} (Aula ${rem.NUMERO_AULA}) - ${cleanAcao === 'RECEBER' ? 'Recebido' : 'Devolvido'} diretamente pelo setor MEAF (${meafUser.name})`,
                    String(rem.PROFESSOR_NOME || meafUser.name),
                    String(rem.PROFESSOR_MASP || meafUser.masp)
                  );
                }
                await connection.query(
                  `UPDATE ARMAS
                   SET STATUS_ARMAS = 'No Cofre',
                       COFRE_ID_ARMAS = COALESCE(LOCAL_ANTERIOR_COFRE_ID_ARMAS, COFRE_ID_ARMAS),
                       OBSERVACAO_LOCALIZACAO_ARMAS = NULL
                   WHERE ID_ARMAS = ? AND STATUS_ARMAS = 'Em Aula'`,
                  [it.armaId]
                );
              } else if (it.tipoItem === 'MATERIAL' && it.materialId) {
                const qty = Math.max(1, Math.trunc(Number(it.quantidade || 1)));
                await connection.query(
                  `UPDATE MATERIAIS
                   SET QUANTIDADE_DISPONIVEL_MATERIAIS = QUANTIDADE_DISPONIVEL_MATERIAIS + ?,
                       QUANTIDADE_EM_USO_MATERIAIS = GREATEST(0, QUANTIDADE_EM_USO_MATERIAIS - ?),
                       QUANTIDADE_EM_AULA_MATERIAIS = GREATEST(0, COALESCE(QUANTIDADE_EM_AULA_MATERIAIS, 0) - ?),
                       OBSERVACAO_AULA_MATERIAIS = CASE WHEN GREATEST(0, COALESCE(QUANTIDADE_EM_AULA_MATERIAIS, 0) - ?) = 0 THEN NULL ELSE OBSERVACAO_AULA_MATERIAIS END
                   WHERE ID_MATERIAIS = ?`,
                  [qty, qty, qty, qty, it.materialId]
                );
              }
            }
          }

          await connection.query(
            'UPDATE GESTAO_CURSOS_REMESSA_CAIXAS SET DEVOLVIDA = 1, DATA_DEVOLUCAO = NOW() WHERE ID = ?',
            [rc.ID]
          );
          await connection.query(
            `UPDATE GESTAO_CURSOS_CAIXAS
             SET STATUS_CAIXA = 'No Cofre', REMESSA_ATIVA_ID = NULL, TURMA_ATUAL = NULL, PROFESSORES_ATUAIS = NULL
             WHERE ID_CAIXA = ?`,
            [rc.CAIXA_ID]
          );
        }

        const [rmRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_REMESSA_MUNICOES WHERE REMESSA_ID = ? AND COFRE_DEVOLUCAO_ID IS NULL FOR UPDATE',
          [id]
        );

        let provVaultCache: { id: string; code: string } | null = null;
        for (const rm of rmRows || []) {
          const enviada = Math.max(0, Math.trunc(Number(rm.QUANTIDADE_ENVIADA || 0)));
          const matchedSobra = sobrasInput.find((s) => s.remessaMunicaoId === rm.ID);
          const sobraQty = matchedSobra
            ? Math.min(enviada, matchedSobra.quantidadeSobra)
            : Math.min(enviada, Math.max(0, Math.trunc(Number(rm.QUANTIDADE_SOBRA_DEVOLVIDA || 0))));
          const debitada = Number(rm.DEBITADA_COFRE) === 1;

          if (debitada && sobraQty > 0) {
            if (!provVaultCache) {
              provVaultCache = await ensureProvisorioCftpVault(connection, meafUser.unitId, meafUser.departmentId || null);
              provisorioVaultCode = provVaultCache.code;
            }
            const [origStRows]: any = await connection.query(
              `SELECT CALIBRE_ID_ESTOQUE_MUNICOES as calibreId, FABRICANTE_MUNICAO as fabricante,
                      TIPO_MUNICAO as tipoMunicao, PESO_MUNICAO as pesoMunicao,
                      LOTE_MUNICAO as loteMunicao, ANO_FABRICACAO_MUNICAO as anoFabricacao,
                      DESTINACAO_MUNICAO as destinacao
               FROM ESTOQUE_MUNICOES WHERE ID_ESTOQUE_MUNICOES = ?`,
              [rm.ESTOQUE_MUNICAO_ID]
            );
            const origSt = origStRows?.[0] || {};
            const calId = origSt.calibreId || rm.CALIBRE_ID;

            const [existProv]: any = await connection.query(
              `SELECT ID_ESTOQUE_MUNICOES FROM ESTOQUE_MUNICOES
               WHERE COFRE_ID_ESTOQUE_MUNICOES = ? AND CALIBRE_ID_ESTOQUE_MUNICOES = ?
                 AND COALESCE(LOTE_MUNICAO, '') = ? AND COALESCE(FABRICANTE_MUNICAO, '') = ?
               LIMIT 1 FOR UPDATE`,
              [provVaultCache.id, calId, String(origSt.loteMunicao || rm.LOTE || ''), String(origSt.fabricante || rm.FABRICANTE || '')]
            );
            if (existProv && existProv.length > 0) {
              await connection.query(
                'UPDATE ESTOQUE_MUNICOES SET QUANTIDADE_ESTOQUE_MUNICOES = QUANTIDADE_ESTOQUE_MUNICOES + ? WHERE ID_ESTOQUE_MUNICOES = ?',
                [sobraQty, existProv[0].ID_ESTOQUE_MUNICOES]
              );
            } else {
              const newStockId = `est-provcftp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
              await connection.query(
                `INSERT INTO ESTOQUE_MUNICOES
                  (ID_ESTOQUE_MUNICOES, CALIBRE_ID_ESTOQUE_MUNICOES, COFRE_ID_ESTOQUE_MUNICOES,
                   DEPARTAMENTO_ID_ESTOQUE_MUNICOES, UNIDADE_ID_ESTOQUE_MUNICOES, QUANTIDADE_ESTOQUE_MUNICOES,
                   FABRICANTE_MUNICAO, TIPO_MUNICAO, PESO_MUNICAO, LOTE_MUNICAO, ANO_FABRICACAO_MUNICAO, DESTINACAO_MUNICAO)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                  newStockId,
                  calId,
                  provVaultCache.id,
                  meafUser.departmentId || null,
                  meafUser.unitId,
                  sobraQty,
                  origSt.fabricante || rm.FABRICANTE || null,
                  origSt.tipoMunicao || rm.TIPO_MUNICAO || 'Treinamento',
                  origSt.pesoMunicao || null,
                  origSt.loteMunicao || rm.LOTE || null,
                  origSt.anoFabricacao || null,
                  origSt.destinacao || 'Treinamento'
                ]
              );
            }

            const movId = `ammo-dev-meaf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            const motivoEnt = `(Sobra CFTP -> Provisório CFTP) Ação direta MEAF • Turma ${rem.TURMA_CODIGO} • Aula ${rem.NUMERO_AULA}`;
            try {
              await connection.query(
                `INSERT INTO MOVIMENTACOES_MUNICOES
                  (ID_MOVIMENTACOES_MUNICOES, CALIBRE_ID_MOVIMENTACOES_MUNICOES, COFRE_ID_MOVIMENTACOES_MUNICOES,
                   UNIDADE_ID_MOVIMENTACOES_MUNICOES, DEPARTAMENTO_ID_MOVIMENTACOES_MUNICOES,
                   TIPO_MOVIMENTACOES_MUNICOES, QUANTIDADE_MOVIMENTACOES_MUNICOES,
                   DESTINATARIO_OU_MOTIVO_MOVIMENTACOES_MUNICOES,
                   TIPO_RESPONSAVEL_MOVIMENTACOES_MUNICOES, RESPONSAVEL_USUARIO_ID_MOVIMENTACOES_MUNICOES,
                   RESPONSAVEL_NOME_MOVIMENTACOES_MUNICOES, RESPONSAVEL_MASP_MOVIMENTACOES_MUNICOES,
                   USUARIO_ID_MOVIMENTACOES_MUNICOES, NOME_USUARIO_MOVIMENTACOES_MUNICOES,
                   OBSERVACAO_MOVIMENTACOES_MUNICOES, DATA_CRIACAO_MOVIMENTACOES_MUNICOES)
                 VALUES (?, ?, ?, ?, ?, 'Entrada', ?, ?, 'SISTEMA', ?, ?, ?, ?, ?, ?, NOW())`,
                [
                  movId,
                  calId,
                  provVaultCache.id,
                  meafUser.unitId,
                  meafUser.departmentId || null,
                  sobraQty,
                  motivoEnt.slice(0, 250),
                  rem.PROFESSOR_USER_ID || meafUser.id,
                  rem.PROFESSOR_NOME || meafUser.name,
                  rem.PROFESSOR_MASP || meafUser.masp,
                  meafUser.id,
                  meafUser.name,
                  `Protocolo ${rem.PROTOCOLO} • ${cleanAcao} direto pelo setor MEAF (${meafUser.name})`
                ]
              );
            } catch {}

            await connection.query(
              `UPDATE GESTAO_CURSOS_REMESSA_MUNICOES
               SET QUANTIDADE_UTILIZADA = ?, QUANTIDADE_SOBRA_DEVOLVIDA = ?, COFRE_DEVOLUCAO_ID = ?, DATA_DEVOLUCAO = NOW()
               WHERE ID = ?`,
              [Math.max(0, enviada - sobraQty), sobraQty, provVaultCache.id, rm.ID]
            );
          } else {
            await connection.query(
              `UPDATE GESTAO_CURSOS_REMESSA_MUNICOES
               SET QUANTIDADE_UTILIZADA = ?, QUANTIDADE_SOBRA_DEVOLVIDA = 0, DATA_DEVOLUCAO = NOW()
               WHERE ID = ?`,
              [debitada ? enviada : 0, rm.ID]
            );
          }
        }

        if (rem.REMESSA_ORIGEM_ID) {
          await connection.query(
            'UPDATE GESTAO_CURSOS_REMESSA_CAIXAS SET DEVOLVIDA = 1, DATA_DEVOLUCAO = NOW() WHERE REMESSA_ID = ?',
            [rem.REMESSA_ORIGEM_ID]
          );
          await connection.query(
            `UPDATE GESTAO_CURSOS_REMESSAS
             SET STATUS_REMESSA = 'DEVOLVIDA', RECIBO_PENDENTE = 0, DEVOLUCAO_ASSINADA_COFRE_EM = COALESCE(DEVOLUCAO_ASSINADA_COFRE_EM, NOW())
             WHERE ID_REMESSA = ? AND STATUS_REMESSA <> 'DEVOLVIDA'`,
            [rem.REMESSA_ORIGEM_ID]
          );
        }

        const actionLabel = cleanAcao === 'RECEBER' ? 'Recebido diretamente pelo setor MEAF' : 'Devolvido diretamente pelo setor MEAF';
        const fullObs = [actionLabel, `por ${meafUser.name} (MASP ${meafUser.masp})`, cleanObs].filter(Boolean).join(' — ');
        const prevObs = String(rem.OBSERVACOES_DEVOLUCAO || '').trim();
        const mergedObs = prevObs ? `${prevObs} | ${fullObs}` : fullObs;

        await connection.query(
          `UPDATE GESTAO_CURSOS_REMESSAS
           SET STATUS_REMESSA = 'DEVOLVIDA',
               RECIBO_PENDENTE = 0,
               TIROS_AULA_ATUAL = COALESCE(TIROS_AULA_ATUAL, 0) + ?,
               TIROS_ACUMULADOS_LINHA = ?,
               AULA_FECHADA_EM = COALESCE(AULA_FECHADA_EM, NOW()),
               AULA_FECHADA_POR_ID = COALESCE(AULA_FECHADA_POR_ID, ?),
               DEVOLUCAO_ASSINADA_COFRE_EM = NOW(),
               RECEBIDO_DEVOLUCAO_USER_ID = ?,
               RECEBIDO_DEVOLUCAO_NOME = ?,
               OBSERVACOES_DEVOLUCAO = ?
           WHERE ID_REMESSA = ?`,
          [cleanTiros, accumulatedShots, meafUser.id, meafUser.id, meafUser.name, mergedObs.slice(0, 1000), id]
        );
      } else {
        // TRANSFERIR diretamente pelo setor MEAF
        const targetProf = await fetchDbUser(pool, { id: String(destinoProfessorUserId || '').trim() });
        if (!targetProf) {
          await connection.rollback();
          connection.release();
          return res.status(400).json({ error: 'Selecione o professor destinatário para a transferência.' });
        }

        const [rcRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_REMESSA_CAIXAS WHERE REMESSA_ID = ? AND COALESCE(DEVOLVIDA, 0) = 0 FOR UPDATE',
          [id]
        );
        const [rmRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_REMESSA_MUNICOES WHERE REMESSA_ID = ? AND COFRE_DEVOLUCAO_ID IS NULL FOR UPDATE',
          [id]
        );

        const transferAmmos: Array<{ rm: any; qty: number; alreadyDebited: boolean }> = [];
        for (const rm of rmRows || []) {
          const enviada = Math.max(0, Math.trunc(Number(rm.QUANTIDADE_ENVIADA || 0)));
          const matchedSobra = sobrasInput.find((s) => s.remessaMunicaoId === rm.ID);
          const alreadyDebited = Number(rm.DEBITADA_COFRE) === 1;
          const qty = alreadyDebited
            ? matchedSobra
              ? Math.min(enviada, matchedSobra.quantidadeSobra)
              : Math.min(enviada, Math.max(0, Math.trunc(Number(rm.QUANTIDADE_SOBRA_DEVOLVIDA || enviada))))
            : enviada;
          if (qty > 0) {
            transferAmmos.push({ rm, qty, alreadyDebited });
          }
        }

        if ((!rcRows || rcRows.length === 0) && transferAmmos.length === 0) {
          await connection.rollback();
          connection.release();
          return res.status(409).json({
            error: 'Não há caixas ou munições ativas nesta remessa disponíveis para transferência.'
          });
        }

        const hasBoxes = Boolean(rcRows && rcRows.length > 0);
        const hasAmmos = transferAmmos.length > 0;
        const newTipoRecibo =
          hasBoxes && hasAmmos
            ? 'COMPLETO'
            : hasBoxes
              ? 'ARMAS_MATERIAIS'
              : originIsOut
                ? 'SOBRA_MUNICOES'
                : 'MUNICOES';

        const prefix = newTipoRecibo === 'ARMAS_MATERIAIS' ? 'GC-AM' : newTipoRecibo === 'SOBRA_MUNICOES' ? 'GC-SOB' : 'GC-TR';
        newRemessaId = `gc-rem-tr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const protocolo = buildProtocolo(prefix);
        const nowIso = new Date().toISOString();
        const sigOut = makeSignatureHash(protocolo, meafUser.id, meafUser.masp, 'REMETENTE', nowIso);

        const nextTurma = String(destinoTurmaCodigo || rem.TURMA_CODIGO || '').trim().slice(0, 128);
        const nextNumAula = Math.max(1, Math.trunc(Number(destinoNumeroAula || rem.NUMERO_AULA || 1)));
        const nextDataAula = normalizeIsoDateOnly(destinoDataAula) || normalizeIsoDateOnly(rem.DATA_AULA);
        const nextHoraIni = String(destinoHorarioInicio ?? rem.HORARIO_INICIO ?? '').trim().slice(0, 16) || null;
        const nextHoraFim = String(destinoHorarioFim ?? rem.HORARIO_FIM ?? '').trim().slice(0, 16) || null;
        const nextSala = String(destinoSalaAula ?? rem.SALA_AULA ?? '').trim().slice(0, 120) || null;
        const nextLocal = ['SETOR_MEAF', 'COFRE_ESTANDE', 'EM_MAOS'].includes(String(destinoLocalEntrega || ''))
          ? String(destinoLocalEntrega)
          : String(rem.LOCAL_ENTREGA || 'SETOR_MEAF');
        const nextProfs = String(destinoProfessoresEquipeNomes || targetProf.name).trim().slice(0, 490);
        const accumulatedShots = Math.max(0, Math.trunc(Number(rem.TIROS_ACUMULADOS_LINHA || 0))) + cleanTiros;

        const transferObs = [
          `Transferência direta emitida pelo setor MEAF (${meafUser.name}, MASP ${meafUser.masp}) a partir do protocolo ${rem.PROTOCOLO}`,
          cleanObs
        ]
          .filter(Boolean)
          .join(' — ');

        await connection.query(
          `INSERT INTO GESTAO_CURSOS_REMESSAS
            (ID_REMESSA, PROTOCOLO, TIPO_RECIBO, TIPO_CURSO, CURSO_ID, CURSO_NOME, TURMA_ID, TURMA_CODIGO,
             QUANTIDADE_ALUNOS, PLANO_AULA_ID, PLANO_AULA_NOME, NUMERO_AULA, TITULO_AULA, CLASSIFICACAO_AULA,
             DATA_AULA, HORARIO_INICIO, HORARIO_FIM, SALA_AULA, SIGLA_DISCIPLINA, LOCAL_ENTREGA,
             REMESSA_ORIGEM_ID, PROFESSOR_ANTERIOR_NOME, PROFESSOR_ANTERIOR_MASP, TIROS_ACUMULADOS_LINHA,
             UNIDADE_ID, DEPARTAMENTO_ID, STATUS_REMESSA, RECIBO_PENDENTE,
             REMETENTE_USER_ID, REMETENTE_NOME, REMETENTE_MASP, ASSINATURA_REMETENTE_HASH, ASSINATURA_REMETENTE_EM,
             PROFESSOR_USER_ID, PROFESSOR_NOME, PROFESSOR_MASP, PROFESSORES_EQUIPE_NOMES,
             ASSINATURA_PROFESSOR_HASH, ASSINATURA_PROFESSOR_EM, OBSERVACOES)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                   ?, ?, ?, ?, ?, ?, 'AGUARDANDO_ASSINATURA_PROFESSOR', 0, ?, ?, ?, ?, NOW(), ?, ?, ?, ?, NULL, NULL, ?)`,
          [
            newRemessaId,
            protocolo,
            newTipoRecibo,
            rem.TIPO_CURSO || 'Formação',
            rem.CURSO_ID,
            rem.CURSO_NOME,
            rem.TURMA_ID,
            nextTurma,
            Number(rem.QUANTIDADE_ALUNOS || 0),
            rem.PLANO_AULA_ID,
            rem.PLANO_AULA_NOME,
            nextNumAula,
            rem.TITULO_AULA,
            rem.CLASSIFICACAO_AULA,
            nextDataAula,
            nextHoraIni,
            nextHoraFim,
            nextSala,
            rem.SIGLA_DISCIPLINA,
            nextLocal,
            originIsOut ? id : null,
            rem.PROFESSOR_NOME,
            rem.PROFESSOR_MASP,
            accumulatedShots,
            rem.UNIDADE_ID,
            rem.DEPARTAMENTO_ID,
            meafUser.id,
            meafUser.name,
            meafUser.masp,
            sigOut,
            targetProf.id,
            targetProf.name,
            targetProf.masp,
            nextProfs,
            transferObs.slice(0, 1000)
          ]
        );

        for (let i = 0; i < (rcRows || []).length; i++) {
          const rc = rcRows[i];
          const intactItems = safeJsonParse<any[]>(rc.ITENS_SNAPSHOT_JSON, []).filter((it: any) => !it.retiradaPane);
          const newRcId = `gc-rc-tr-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`;
          await connection.query(
            `INSERT INTO GESTAO_CURSOS_REMESSA_CAIXAS
              (ID, REMESSA_ID, CAIXA_ID, CAIXA_NOME, TIPO_CAIXA, ITENS_SNAPSHOT_JSON)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [newRcId, newRemessaId, rc.CAIXA_ID, rc.CAIXA_NOME, rc.TIPO_CAIXA, JSON.stringify(intactItems)]
          );
          if (!originIsOut) {
            await connection.query(
              'UPDATE GESTAO_CURSOS_REMESSA_CAIXAS SET DEVOLVIDA = 1, DATA_DEVOLUCAO = NOW() WHERE ID = ?',
              [rc.ID]
            );
          }
        }

        for (let i = 0; i < transferAmmos.length; i++) {
          const { rm, qty, alreadyDebited } = transferAmmos[i];
          const newRmId = `gc-rm-tr-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`;
          await connection.query(
            `INSERT INTO GESTAO_CURSOS_REMESSA_MUNICOES
              (ID, REMESSA_ID, ESTOQUE_MUNICAO_ID, COFRE_ID, COFRE_CODIGO, CALIBRE_ID, CALIBRE_NOME,
               FABRICANTE, LOTE, TIPO_MUNICAO, QUANTIDADE_PREVISTA, QUANTIDADE_ENVIADA,
               MARGEM_10_PCT, QTD_ARREDONDADA, MARGEM_EXTRA_MEAF, DEBITADA_COFRE, DATA_DEBITO)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              newRmId,
              newRemessaId,
              rm.ESTOQUE_MUNICAO_ID,
              rm.COFRE_ID,
              rm.COFRE_CODIGO,
              rm.CALIBRE_ID,
              rm.CALIBRE_NOME,
              rm.FABRICANTE,
              rm.LOTE,
              rm.TIPO_MUNICAO,
              alreadyDebited ? qty : Number(rm.QUANTIDADE_PREVISTA || qty),
              qty,
              alreadyDebited ? 0 : Number(rm.MARGEM_10_PCT || 0),
              alreadyDebited ? 0 : Number(rm.QTD_ARREDONDADA || 0),
              alreadyDebited ? 0 : Number(rm.MARGEM_EXTRA_MEAF || 0),
              alreadyDebited ? 1 : 0,
              alreadyDebited ? new Date() : null
            ]
          );

          if (alreadyDebited) {
            const enviada = Math.max(0, Math.trunc(Number(rm.QUANTIDADE_ENVIADA || 0)));
            await connection.query(
              `UPDATE GESTAO_CURSOS_REMESSA_MUNICOES
               SET QUANTIDADE_UTILIZADA = ?, QUANTIDADE_SOBRA_DEVOLVIDA = ?
               WHERE ID = ?`,
              [Math.max(0, enviada - qty), qty, rm.ID]
            );
          } else {
            await connection.query(
              `UPDATE GESTAO_CURSOS_REMESSA_MUNICOES
               SET QUANTIDADE_UTILIZADA = 0, QUANTIDADE_SOBRA_DEVOLVIDA = 0, DATA_DEVOLUCAO = NOW()
               WHERE ID = ?`,
              [rm.ID]
            );
          }
        }

        const prevObs = String(rem.OBSERVACOES_DEVOLUCAO || '').trim();
        const origNote = originIsOut
          ? `Transferido diretamente pelo setor MEAF (${meafUser.name}) para ${targetProf.name} (Prot. ${protocolo}) sem emissão prévia do professor — recibo pendente.`
          : `Transferido pelo setor MEAF (${meafUser.name}) para ${targetProf.name} (Prot. ${protocolo}) antes da assinatura.`;
        const mergedOrigObs = prevObs ? `${prevObs} | ${origNote}` : origNote;

        if (originIsOut) {
          await connection.query(
            `UPDATE GESTAO_CURSOS_REMESSAS
             SET STATUS_REMESSA = 'AULA_ENCERRADA',
                 RECIBO_PENDENTE = 1,
                 TIROS_AULA_ATUAL = COALESCE(TIROS_AULA_ATUAL, 0) + ?,
                 TIROS_ACUMULADOS_LINHA = ?,
                 AULA_FECHADA_EM = COALESCE(AULA_FECHADA_EM, NOW()),
                 AULA_FECHADA_POR_ID = COALESCE(AULA_FECHADA_POR_ID, ?),
                 OBSERVACOES_DEVOLUCAO = ?
             WHERE ID_REMESSA = ?`,
            [cleanTiros, accumulatedShots, meafUser.id, mergedOrigObs.slice(0, 1000), id]
          );
        } else {
          await connection.query(
            `UPDATE GESTAO_CURSOS_REMESSAS
             SET STATUS_REMESSA = 'DEVOLVIDA',
                 RECIBO_PENDENTE = 0,
                 DEVOLUCAO_ASSINADA_COFRE_EM = NOW(),
                 RECEBIDO_DEVOLUCAO_USER_ID = ?,
                 RECEBIDO_DEVOLUCAO_NOME = ?,
                 OBSERVACOES_DEVOLUCAO = ?
             WHERE ID_REMESSA = ?`,
            [meafUser.id, meafUser.name, mergedOrigObs.slice(0, 1000), id]
          );
        }
      }

      await connection.commit();
      connection.release();

      await insertAuditLog(
        'Cursos',
        `Ação Setor MEAF (${cleanAcao})`,
        `Setor MEAF (${meafUser.name}) executou ${cleanAcao} na remessa ${rem.PROTOCOLO} (Turma ${rem.TURMA_CODIGO}, Aula ${rem.NUMERO_AULA}).`,
        meafUser,
        req.ip
      );

      return res.json({
        success: true,
        acao: cleanAcao,
        newRemessaId,
        provisorioVaultCode
      });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/remessas/:id/acao-setor-meaf:', err);
      return res.status(500).json({ error: err.message || 'Erro ao executar ação direta do setor MEAF.' });
    }
  });

  // =========================================================================
  // 12. REALOCAR MUNIÇÃO DO COFRE "PROVISÓRIO CFTP" PARA COFRE DEFINITIVO MEAF
  // =========================================================================
  apiRouter.post('/gestao-cursos/provisorio-cftp/realocar', async (req: Request, res: Response) => {
    const pool = getPool();
    await ensureGestaoCursosSchema(pool);
    const connection = await pool.getConnection();

    try {
      const { estoqueOrigemId, cofreDestinoId, quantidade, actor } = req.body || {};
      const meafUser = await verifyMeafMember(pool, actor);
      if (!meafUser) {
        connection.release();
        return res.status(403).json({
          error: 'Apenas usuários vinculados à unidade MEAF podem realocar munições do cofre Provisório CFTP.'
        });
      }

      const qty = Math.trunc(Number(quantidade || 0));
      if (!estoqueOrigemId || !cofreDestinoId || qty <= 0) {
        connection.release();
        return res.status(400).json({ error: 'Informe o lote de origem, o cofre definitivo de destino e uma quantidade válida.' });
      }

      await connection.beginTransaction();

      const [origRows]: any = await connection.query(
        `SELECT e.*, c.CODIGO_COFRES as cofreCodigo
         FROM ESTOQUE_MUNICOES e
         LEFT JOIN COFRES c ON c.ID_COFRES = e.COFRE_ID_ESTOQUE_MUNICOES
         WHERE e.ID_ESTOQUE_MUNICOES = ? FOR UPDATE`,
        [String(estoqueOrigemId)]
      );
      if (!origRows || origRows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Lote no cofre Provisório CFTP não encontrado.' });
      }
      const orig = origRows[0];
      if (Number(orig.QUANTIDADE_ESTOQUE_MUNICOES || 0) < qty) {
        await connection.rollback();
        connection.release();
        return res.status(409).json({
          error: `Quantidade informada (${qty}) excede o saldo disponível no Provisório CFTP (${orig.QUANTIDADE_ESTOQUE_MUNICOES}).`
        });
      }

      const [destCofRows]: any = await connection.query(
        `SELECT c.ID_COFRES as id, c.CODIGO_COFRES as code, c.TIPO_COFRES as tipo,
                c.UNIDADE_ID_COFRES as unitId, u.NOME_UNIDADES as unitName
         FROM COFRES c
         LEFT JOIN UNIDADES u ON u.ID_UNIDADES = c.UNIDADE_ID_COFRES
         WHERE c.ID_COFRES = ?`,
        [String(cofreDestinoId)]
      );
      if (!destCofRows || destCofRows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Cofre de destino não encontrado.' });
      }
      const destCof = destCofRows[0];
      if (!isMeafUnitNameOrId(destCof.unitId, destCof.unitName)) {
        await connection.rollback();
        connection.release();
        return res.status(400).json({ error: 'O cofre de destino deve pertencer à unidade MEAF.' });
      }
      if (destCof.id === orig.COFRE_ID_ESTOQUE_MUNICOES) {
        await connection.rollback();
        connection.release();
        return res.status(400).json({ error: 'Selecione um cofre definitivo diferente de Provisório CFTP.' });
      }

      // Debitar do Provisório CFTP
      await connection.query(
        'UPDATE ESTOQUE_MUNICOES SET QUANTIDADE_ESTOQUE_MUNICOES = QUANTIDADE_ESTOQUE_MUNICOES - ? WHERE ID_ESTOQUE_MUNICOES = ?',
        [qty, orig.ID_ESTOQUE_MUNICOES]
      );

      // Creditar no cofre definitivo escolhido
      const [existDest]: any = await connection.query(
        `SELECT ID_ESTOQUE_MUNICOES FROM ESTOQUE_MUNICOES
         WHERE COFRE_ID_ESTOQUE_MUNICOES = ? AND CALIBRE_ID_ESTOQUE_MUNICOES = ?
           AND COALESCE(LOTE_MUNICAO, '') = ? AND COALESCE(FABRICANTE_MUNICAO, '') = ?
         LIMIT 1 FOR UPDATE`,
        [destCof.id, orig.CALIBRE_ID_ESTOQUE_MUNICOES, String(orig.LOTE_MUNICAO || ''), String(orig.FABRICANTE_MUNICAO || '')]
      );
      if (existDest && existDest.length > 0) {
        await connection.query(
          'UPDATE ESTOQUE_MUNICOES SET QUANTIDADE_ESTOQUE_MUNICOES = QUANTIDADE_ESTOQUE_MUNICOES + ? WHERE ID_ESTOQUE_MUNICOES = ?',
          [qty, existDest[0].ID_ESTOQUE_MUNICOES]
        );
      } else {
        const newId = `est-realoc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        await connection.query(
          `INSERT INTO ESTOQUE_MUNICOES
            (ID_ESTOQUE_MUNICOES, CALIBRE_ID_ESTOQUE_MUNICOES, COFRE_ID_ESTOQUE_MUNICOES,
             DEPARTAMENTO_ID_ESTOQUE_MUNICOES, UNIDADE_ID_ESTOQUE_MUNICOES, QUANTIDADE_ESTOQUE_MUNICOES,
             FABRICANTE_MUNICAO, TIPO_MUNICAO, PESO_MUNICAO, LOTE_MUNICAO, ANO_FABRICACAO_MUNICAO, DESTINACAO_MUNICAO)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId,
            orig.CALIBRE_ID_ESTOQUE_MUNICOES,
            destCof.id,
            meafUser.departmentId || orig.DEPARTAMENTO_ID_ESTOQUE_MUNICOES || null,
            meafUser.unitId,
            qty,
            orig.FABRICANTE_MUNICAO || null,
            orig.TIPO_MUNICAO || null,
            orig.PESO_MUNICAO || null,
            orig.LOTE_MUNICAO || null,
            orig.ANO_FABRICACAO_MUNICAO || null,
            orig.DESTINACAO_MUNICAO || 'Treinamento'
          ]
        );
      }

      const movId = `ammo-realoc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      try {
        await connection.query(
          `INSERT INTO MOVIMENTACOES_MUNICOES
            (ID_MOVIMENTACOES_MUNICOES, CALIBRE_ID_MOVIMENTACOES_MUNICOES, COFRE_ID_MOVIMENTACOES_MUNICOES,
             UNIDADE_ID_MOVIMENTACOES_MUNICOES, DEPARTAMENTO_ID_MOVIMENTACOES_MUNICOES,
             TIPO_MOVIMENTACOES_MUNICOES, QUANTIDADE_MOVIMENTACOES_MUNICOES,
             DESTINATARIO_OU_MOTIVO_MOVIMENTACOES_MUNICOES, NOME_USUARIO_MOVIMENTACOES_MUNICOES,
             OBSERVACAO_MOVIMENTACOES_MUNICOES, DATA_CRIACAO_MOVIMENTACOES_MUNICOES)
           VALUES (?, ?, ?, ?, ?, 'Entrada', ?, ?, ?, ?, NOW())`,
          [
            movId,
            orig.CALIBRE_ID_ESTOQUE_MUNICOES,
            destCof.id,
            meafUser.unitId,
            meafUser.departmentId || null,
            qty,
            `Realocação de Provisório CFTP -> ${destCof.code}`,
            meafUser.name,
            `Reintegrado por ${meafUser.name} (MASP ${meafUser.masp})`
          ]
        );
      } catch {}

      await connection.commit();
      connection.release();

      await insertAuditLog(
        'Cursos',
        'Transferência',
        `Realocadas ${qty} munições do cofre Provisório CFTP para o cofre ${destCof.code} por ${meafUser.name}`,
        meafUser,
        req.ip
      );

      return res.json({ success: true, destinoCodigo: destCof.code });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/provisorio-cftp/realocar:', err);
      return res.status(500).json({ error: err.message || 'Erro ao realocar munição.' });
    }
  });

  // =========================================================================
  // 13. RECEBER ARMA COM PANE NO MEAF, REGISTRAR MANUTENÇÃO E COMPUTAR TIROS ACUMULADOS
  //     (Arma retorna para 'No Cofre' — NÃO volta automaticamente para a caixa!)
  // =========================================================================
  apiRouter.post('/gestao-cursos/panes/:id/receber-manutencao', async (req: Request, res: Response) => {
    const pool = getPool();
    await ensureGestaoCursosSchema(pool);
    const connection = await pool.getConnection();

    try {
      const { id } = req.params;
      const { manutencaoDescricao, cofreDestinoId, meafPassword, actor } = req.body || {};

      const meafUser = await verifyMeafMember(pool, actor);
      if (!meafUser) {
        connection.release();
        return res.status(403).json({
          error: 'Apenas usuários vinculados à unidade MEAF podem receber e registrar a manutenção de armas com pane.'
        });
      }

      if (!checkUserPassword(meafUser, String(meafPassword || ''), hashPassword)) {
        connection.release();
        return res.status(401).json({
          error: 'Senha do usuário MEAF inválida.'
        });
      }

      const cleanManutDesc = String(manutencaoDescricao || '').trim();
      if (!cleanManutDesc) {
        connection.release();
        return res.status(400).json({
          error: 'Informe a descrição da manutenção realizada na arma.'
        });
      }

      await connection.beginTransaction();

      const [paneRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_PANES_ARMAS WHERE ID_PANE = ? FOR UPDATE',
        [id]
      );
      if (!paneRows || paneRows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Registro de pane não encontrado.' });
      }
      const pane = paneRows[0];
      if (pane.STATUS_PANE === 'MANUTENCAO_CONCLUIDA') {
        await connection.rollback();
        connection.release();
        return res.status(409).json({ error: 'Esta pane já teve a manutenção concluída e registrada.' });
      }

      const [wRows]: any = await connection.query(
        'SELECT ID_ARMAS, COFRE_ID_ARMAS, LOCAL_ANTERIOR_COFRE_ID_ARMAS, TIROS_DISPARADOS_ARMAS FROM ARMAS WHERE ID_ARMAS = ? FOR UPDATE',
        [pane.ARMA_ID]
      );
      if (!wRows || wRows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Arma vinculada à pane não encontrada.' });
      }

      const targetCofreId = String(cofreDestinoId || wRows[0].LOCAL_ANTERIOR_COFRE_ID_ARMAS || wRows[0].COFRE_ID_ARMAS || '').trim() || null;
      const pendingShots = Number(pane.TIROS_ACUMULADOS_TOTAL || 0);

      // 1) Somar os tiros acumulados (ex: 20 da 1ª aula + 4 da aula em que deu pane = 24)
      const totalShotsAfter = await addShotsToWeapon(
        connection,
        pane.ARMA_ID,
        pendingShots,
        `Retorno pós-manutenção de pane (${pane.DEFEITO_TIPO}) em aula CFTP — ${pendingShots} disparos acumulados`,
        pane.PROFESSOR_RELATO_NOME,
        String(pane.PROFESSOR_RELATO_MASP || '')
      );

      // 2) Atualizar registro EM_ANDAMENTO existente em MANUTENCOES_ARMAS (ou criar caso seja pane legada)
      let maintId = String(pane.MANUTENCAO_ID_FK || '').trim();
      let existingMaint: any = null;
      if (maintId) {
        const [mRows]: any = await connection.query(
          'SELECT ID_MANUTENCOES_ARMAS FROM MANUTENCOES_ARMAS WHERE ID_MANUTENCOES_ARMAS = ? FOR UPDATE',
          [maintId]
        );
        existingMaint = mRows?.[0] || null;
      }
      if (!existingMaint) {
        const [openMaintRows]: any = await connection.query(
          `SELECT ID_MANUTENCOES_ARMAS FROM MANUTENCOES_ARMAS
           WHERE ARMA_ID_MANUTENCOES_ARMAS = ? AND STATUS_MANUTENCAO = 'EM_ANDAMENTO'
           ORDER BY DATA_ENVIO DESC LIMIT 1 FOR UPDATE`,
          [pane.ARMA_ID]
        );
        if (openMaintRows && openMaintRows.length > 0) {
          existingMaint = openMaintRows[0];
          maintId = existingMaint.ID_MANUTENCOES_ARMAS;
        }
      }

      if (existingMaint && maintId) {
        await connection.query(
          `UPDATE MANUTENCOES_ARMAS
           SET STATUS_MANUTENCAO = 'CONCLUIDA',
               DATA_RETORNO = CURDATE(),
               ARMEIRO_RETORNO_ID = ?,
               ARMEIRO_RETORNO_NOME = ?,
               DESCRICAO_RETORNO = ?,
               TIROS_NO_MOMENTO = ?,
               COFRE_ORIGINAL_ID = COALESCE(?, COFRE_ORIGINAL_ID)
           WHERE ID_MANUTENCOES_ARMAS = ?`,
          [
            meafUser.id,
            meafUser.name,
            cleanManutDesc,
            totalShotsAfter,
            targetCofreId,
            maintId
          ]
        );
      } else {
        maintId = `maint-pane-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const envioDesc = `Pane em aula CFTP (${pane.DEFEITO_TIPO})${pane.DEFEITO_DESCRICAO ? `: ${pane.DEFEITO_DESCRICAO}` : ''} • Relatado por Prof. ${pane.PROFESSOR_RELATO_NOME} (Caixa ${pane.CAIXA_NOME || 'N/I'})`;
        await connection.query(
          `INSERT INTO MANUTENCOES_ARMAS
            (ID_MANUTENCOES_ARMAS, ARMA_ID_MANUTENCOES_ARMAS, NUMERO_SERIE_ARMAS, TIPO_MANUTENCAO,
             DATA_ENVIO, ARMEIRO_ENVIO_ID, ARMEIRO_ENVIO_NOME, DESCRICAO_ENVIO,
             TIROS_NO_MOMENTO, STATUS_MANUTENCAO, DATA_RETORNO,
             ARMEIRO_RETORNO_ID, ARMEIRO_RETORNO_NOME, DESCRICAO_RETORNO, COFRE_ORIGINAL_ID)
           VALUES (?, ?, ?, 'Interna', CURDATE(), ?, ?, ?, ?, 'CONCLUIDA', CURDATE(), ?, ?, ?, ?)`,
          [
            maintId,
            pane.ARMA_ID,
            pane.NUMERO_SERIE_ARMA,
            pane.PROFESSOR_RELATO_ID || meafUser.id,
            pane.PROFESSOR_RELATO_NOME || meafUser.name,
            envioDesc.slice(0, 1000),
            totalShotsAfter,
            meafUser.id,
            meafUser.name,
            cleanManutDesc,
            targetCofreId
          ]
        );
      }

      // 3) Retornar a arma ao Cofre ('No Cofre'), SEM recolocar automaticamente na caixa
      await connection.query(
        `UPDATE ARMAS
         SET STATUS_ARMAS = 'No Cofre',
             COFRE_ID_ARMAS = COALESCE(?, COFRE_ID_ARMAS),
             LOCAL_ANTERIOR_COFRE_ID_ARMAS = NULL,
             OBSERVACAO_LOCALIZACAO_ARMAS = NULL,
             DATA_ULTIMA_MANUTENCAO_ARMAS = CURDATE(),
             RESPONSAVEL_ULTIMA_MANUTENCAO_ARMAS = ?
         WHERE ID_ARMAS = ?`,
        [targetCofreId, meafUser.name, pane.ARMA_ID]
      );

      // 4) Atualizar registro de pane
      await connection.query(
        `UPDATE GESTAO_CURSOS_PANES_ARMAS
         SET STATUS_PANE = 'MANUTENCAO_CONCLUIDA',
             RECEBIDA_MEAF_POR_ID = ?,
             RECEBIDA_MEAF_POR_NOME = ?,
             RECEBIDA_MEAF_EM = COALESCE(RECEBIDA_MEAF_EM, NOW()),
             MANUTENCAO_DESCRICAO = ?,
             MANUTENCAO_CONCLUIDA_EM = NOW(),
             MANUTENCAO_ID_FK = ?,
             COFRE_DESTINO_ID = ?
         WHERE ID_PANE = ?`,
        [meafUser.id, meafUser.name, cleanManutDesc, maintId, targetCofreId, id]
      );

      await connection.commit();
      connection.release();

      await insertAuditLog(
        'Cursos',
        'Manutenção',
        `Manutenção concluída na arma S/N ${pane.NUMERO_SERIE_ARMA} por ${meafUser.name}. Computados +${pendingShots} tiros acumulados (total: ${totalShotsAfter}). Arma retornada ao cofre (aguardando inclusão manual em caixa se desejado).`,
        meafUser,
        req.ip
      );

      return res.json({
        success: true,
        manutencaoId: maintId,
        tirosAdicionados: pendingShots,
        totalShotsAfter
      });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/panes/:id/receber-manutencao:', err);
      return res.status(500).json({ error: err.message || 'Erro ao registrar manutenção da arma.' });
    }
  });

  // ============================================================================
  // SESSÕES COMPARTILHADAS DE AULA (CHAMADA COM PRESENÇA PADRÃO + NOTAS DE PROVA)
  // ============================================================================

  interface ServerExamShotSpec {
    numeroTiro: number;
    notaMinima: number;
    notaMaxima: number;
    tempoSegundos: number;
    tempoRegra: 'ABAIXO' | 'ACIMA';
  }

  const sanitizeProvaTirosConfig = (raw: any): ServerExamShotSpec[] | null => {
    if (!Array.isArray(raw) || raw.length === 0) return null;
    const out: ServerExamShotSpec[] = [];
    for (let i = 0; i < Math.min(raw.length, 100); i++) {
      const s = raw[i];
      if (!s || typeof s !== 'object') continue;
      const nMin = Number(String(s.notaMinima ?? '').replace(',', '.'));
      const nMax = Number(String(s.notaMaxima ?? '').replace(',', '.'));
      const tSeg = Number(String(s.tempoSegundos ?? '').replace(',', '.'));
      const tRegra = String(s.tempoRegra || 'ABAIXO').toUpperCase().trim() === 'ACIMA' ? 'ACIMA' : 'ABAIXO';
      if (!Number.isFinite(nMin) || nMin < 0 || nMin > 1000) continue;
      if (!Number.isFinite(nMax) || nMax <= 0 || nMax > 1000 || nMax < nMin) continue;
      if (!Number.isFinite(tSeg) || tSeg <= 0 || tSeg > 3600) continue;
      out.push({
        numeroTiro: i + 1,
        notaMinima: Math.round(nMin * 100) / 100,
        notaMaxima: Math.round(nMax * 100) / 100,
        tempoSegundos: Math.round(tSeg * 100) / 100,
        tempoRegra: tRegra
      });
    }
    return out.length > 0 ? out : null;
  };

  const mapAulaAlunoRow = (r: any) => {
    const parsedTiros = safeJsonParse<any[]>(r.TIROS_LANCADOS_JSON, []);
    return {
      id: String(r.ID_REGISTRO),
      sessaoId: String(r.SESSAO_ID),
      alunoId: String(r.ALUNO_ID),
      alunoNome: String(r.ALUNO_NOME || ''),
      alunoMasp: r.ALUNO_MASP ? String(r.ALUNO_MASP) : undefined,
      presente: Number(r.PRESENTE) !== 0,
      justificativaFalta: r.JUSTIFICATIVA_FALTA ? String(r.JUSTIFICATIVA_FALTA) : undefined,
      notaProva: r.NOTA_PROVA !== null && r.NOTA_PROVA !== undefined ? Number(r.NOTA_PROVA) : null,
      aprovado: r.APROVADO !== null && r.APROVADO !== undefined ? Number(r.APROVADO) === 1 : null,
      tirosLancados: Array.isArray(parsedTiros) && parsedTiros.length > 0 ? parsedTiros : null,
      observacao: r.OBSERVACAO ? String(r.OBSERVACAO) : undefined,
      versao: Math.max(1, Number(r.VERSAO || 1)),
      presencaPorUserId: r.PRESENCA_POR_USER_ID ? String(r.PRESENCA_POR_USER_ID) : null,
      presencaPorNome: r.PRESENCA_POR_NOME ? String(r.PRESENCA_POR_NOME) : null,
      notaPorUserId: r.NOTA_POR_USER_ID ? String(r.NOTA_POR_USER_ID) : null,
      notaPorNome: r.NOTA_POR_NOME ? String(r.NOTA_POR_NOME) : null,
      atualizadoPorUserId: r.ATUALIZADO_POR_USER_ID ? String(r.ATUALIZADO_POR_USER_ID) : undefined,
      atualizadoPorNome: r.ATUALIZADO_POR_NOME ? String(r.ATUALIZADO_POR_NOME) : undefined,
      atualizadoEm: r.DATA_ATUALIZACAO ? new Date(r.DATA_ATUALIZACAO).toISOString() : undefined
    };
  };

  const mapAulaSessaoRow = (s: any, alunosRows: any[]) => {
    const parsedShotsCfg = sanitizeProvaTirosConfig(safeJsonParse<any>(s.PROVA_TIROS_CONFIG_JSON, null));
    return {
      id: String(s.ID_SESSAO),
      aulaChave: String(s.AULA_CHAVE),
      cursoId: s.CURSO_ID ? String(s.CURSO_ID) : undefined,
      cursoNome: s.CURSO_NOME ? String(s.CURSO_NOME) : undefined,
      turmaId: s.TURMA_ID ? String(s.TURMA_ID) : undefined,
      turmaCodigo: String(s.TURMA_CODIGO || ''),
      siglaDisciplina: s.SIGLA_DISCIPLINA ? String(s.SIGLA_DISCIPLINA) : undefined,
      numeroAula: Number(s.NUMERO_AULA || 1),
      dataAula: normalizeIsoDateOnly(s.DATA_AULA),
      horarioInicio: s.HORARIO_INICIO ? String(s.HORARIO_INICIO) : undefined,
      horarioFim: s.HORARIO_FIM ? String(s.HORARIO_FIM) : undefined,
      salaAula: s.SALA_AULA ? String(s.SALA_AULA) : undefined,
      avaliacaoTipo: (s.AVALIACAO_TIPO === 'PROVA_TIRO' || s.AVALIACAO_TIPO === 'RECUPERACAO'
        ? s.AVALIACAO_TIPO
        : 'NENHUMA') as 'NENHUMA' | 'PROVA_TIRO' | 'RECUPERACAO',
      notaMaxima: s.NOTA_MAXIMA !== null && s.NOTA_MAXIMA !== undefined ? Number(s.NOTA_MAXIMA) : null,
      notaMinima: s.NOTA_MINIMA !== null && s.NOTA_MINIMA !== undefined ? Number(s.NOTA_MINIMA) : null,
      provaTirosConfig: parsedShotsCfg,
      descricaoMapa: s.DESCRICAO_MAPA ? String(s.DESCRICAO_MAPA) : undefined,
      tituloMapa: s.TITULO_MAPA ? String(s.TITULO_MAPA) : undefined,
      status: (s.STATUS_SESSAO === 'ENCERRADA' ? 'ENCERRADA' : 'ABERTA') as 'ABERTA' | 'ENCERRADA',
      abertaPorUserId: String(s.ABERTA_POR_USER_ID || ''),
      abertaPorNome: String(s.ABERTA_POR_NOME || ''),
      abertaPorMasp: s.ABERTA_POR_MASP ? String(s.ABERTA_POR_MASP) : undefined,
      professoresConfirmados: s.PROFESSORES_CONFIRMADOS ? String(s.PROFESSORES_CONFIRMADOS) : undefined,
      abertaEm: s.ABERTA_EM ? new Date(s.ABERTA_EM).toISOString() : new Date().toISOString(),
      encerradaEm: s.ENCERRADA_EM ? new Date(s.ENCERRADA_EM).toISOString() : undefined,
      encerradaPorUserId: s.ENCERRADA_POR_USER_ID ? String(s.ENCERRADA_POR_USER_ID) : undefined,
      encerradaPorNome: s.ENCERRADA_POR_NOME ? String(s.ENCERRADA_POR_NOME) : undefined,
      alunos: alunosRows
        .map(mapAulaAlunoRow)
        .sort((a, b) => a.alunoNome.localeCompare(b.alunoNome, 'pt-BR'))
    };
  };

  // Identifica estritamente os alunos em recuperação para a mesma turma e disciplina
  // (somente quem ficou abaixo da nota mínima ou faltou/não teve aprovação na Prova de Tiro)
  const findRecoveryEligibleStudents = async (
    conn: any,
    cursoId: string,
    turmaCodigo: string,
    siglaDisciplina: string,
    excludeSessaoId?: string
  ): Promise<{
    hasPriorExam: boolean;
    students: Array<{ id: string; nome: string; masp: string }>;
    approvedIds: Set<string>;
  }> => {
    const targetTurmaKey = normalizeMatchKey(turmaCodigo);
    const targetSigla = normalizeText(siglaDisciplina);

    const [examSessions]: any = await conn.query(
      `SELECT ID_SESSAO, CURSO_ID, TURMA_CODIGO, SIGLA_DISCIPLINA, AVALIACAO_TIPO
       FROM GESTAO_CURSOS_AULA_SESSOES
       WHERE AVALIACAO_TIPO IN ('PROVA_TIRO', 'RECUPERACAO')`
    );

    const matchingProvaIds: string[] = [];
    const matchingAllEvalIds: string[] = [];

    for (const s of examSessions || []) {
      const sid = String(s.ID_SESSAO || '');
      if (!sid || (excludeSessaoId && sid === excludeSessaoId)) continue;
      if (cursoId && s.CURSO_ID && String(s.CURSO_ID) !== cursoId) continue;
      if (targetTurmaKey && normalizeMatchKey(s.TURMA_CODIGO) !== targetTurmaKey) continue;
      if (targetSigla && s.SIGLA_DISCIPLINA && normalizeText(s.SIGLA_DISCIPLINA) !== targetSigla) continue;

      matchingAllEvalIds.push(sid);
      if (String(s.AVALIACAO_TIPO) === 'PROVA_TIRO') {
        matchingProvaIds.push(sid);
      }
    }

    if (matchingProvaIds.length === 0) {
      return { hasPriorExam: false, students: [], approvedIds: new Set<string>() };
    }

    const placeholdersAll = matchingAllEvalIds.map(() => '?').join(',');
    const [allEvalRows]: any = await conn.query(
      `SELECT SESSAO_ID, ALUNO_ID, ALUNO_NOME, ALUNO_MASP, PRESENTE, NOTA_PROVA, APROVADO
       FROM GESTAO_CURSOS_AULA_ALUNOS
       WHERE SESSAO_ID IN (${placeholdersAll})`,
      matchingAllEvalIds
    );

    const approvedIds = new Set<string>();
    const candidatesMap = new Map<string, { id: string; nome: string; masp: string }>();
    const provaIdSet = new Set(matchingProvaIds);

    for (const row of allEvalRows || []) {
      const aid = String(row.ALUNO_ID || '').trim();
      if (!aid) continue;
      if (row.APROVADO !== null && row.APROVADO !== undefined && Number(row.APROVADO) === 1) {
        approvedIds.add(aid);
      }
      if (provaIdSet.has(String(row.SESSAO_ID))) {
        const isReproved = row.APROVADO !== null && row.APROVADO !== undefined && Number(row.APROVADO) === 0;
        const isAbsent = Number(row.PRESENTE) === 0;
        const isUngraded = row.NOTA_PROVA === null || row.NOTA_PROVA === undefined;
        if (isReproved || isAbsent || isUngraded) {
          if (!candidatesMap.has(aid)) {
            candidatesMap.set(aid, {
              id: aid,
              nome: String(row.ALUNO_NOME || '').trim(),
              masp: String(row.ALUNO_MASP || '').trim()
            });
          }
        }
      }
    }

    const eligible: Array<{ id: string; nome: string; masp: string }> = [];
    for (const [aid, st] of candidatesMap.entries()) {
      if (!approvedIds.has(aid)) {
        eligible.push(st);
      }
    }

    return { hasPriorExam: true, students: eligible, approvedIds };
  };

  const populateRecoveryStudentsInSession = async (
    conn: any,
    sessaoId: string,
    cursoId: string,
    turmaCodigo: string,
    siglaDisciplina: string
  ): Promise<{ inserted: number; hasPriorExam: boolean; eligibleCount: number }> => {
    const rec = await findRecoveryEligibleStudents(conn, cursoId, turmaCodigo, siglaDisciplina, sessaoId);
    let inserted = 0;
    for (const st of rec.students) {
      const regId = `gca-${crypto.randomUUID()}`;
      const [resInsert]: any = await conn.query(
        `INSERT IGNORE INTO GESTAO_CURSOS_AULA_ALUNOS
         (ID_REGISTRO, SESSAO_ID, ALUNO_ID, ALUNO_NOME, ALUNO_MASP, PRESENTE)
         VALUES (?, ?, ?, ?, ?, 1)`,
        [regId, sessaoId, st.id, st.nome, st.masp || null]
      );
      if (Number(resInsert?.affectedRows || 0) > 0) inserted++;
    }

    // Remove da lista de recuperação quem já foi aprovado na Prova de Tiro (caso não tenha nota lançada aqui ainda)
    if (rec.approvedIds.size > 0) {
      const approvedArr = Array.from(rec.approvedIds);
      const ph = approvedArr.map(() => '?').join(',');
      await conn.query(
        `DELETE FROM GESTAO_CURSOS_AULA_ALUNOS
         WHERE SESSAO_ID = ?
           AND ALUNO_ID IN (${ph})
           AND NOTA_PROVA IS NULL`,
        [sessaoId, ...approvedArr]
      );
    }

    return { inserted, hasPriorExam: rec.hasPriorExam, eligibleCount: rec.students.length };
  };

  const populateTurmaStudentsInSession = async (
    conn: any,
    sessaoId: string,
    cursoId: string,
    turmaId: string,
    turmaCodigo: string
  ): Promise<number> => {
    const targetTurmaKey = normalizeMatchKey(turmaCodigo);
    const matchedMap = new Map<string, { id: string; nome: string; masp: string }>();

    if (turmaId) {
      const [byTurmaId]: any = await conn.query(
        `SELECT ID_ALUNO_TURMA_CFTP, NOME_COMPLETO, MASP
         FROM ALUNOS_TURMA_CFTP
         WHERE TURMA_CFTP_ID = ?`,
        [turmaId]
      );
      for (const a of byTurmaId || []) {
        const id = String(a.ID_ALUNO_TURMA_CFTP || '').trim();
        if (id && !matchedMap.has(id)) {
          matchedMap.set(id, {
            id,
            nome: String(a.NOME_COMPLETO || '').trim(),
            masp: String(a.MASP || '').trim()
          });
        }
      }
    }

    if (matchedMap.size === 0 && targetTurmaKey) {
      let rows: any[] = [];
      if (cursoId) {
        const [byCurso]: any = await conn.query(
          `SELECT ID_ALUNO_TURMA_CFTP, NOME_COMPLETO, MASP, TURMA
           FROM ALUNOS_TURMA_CFTP
           WHERE CURSO_ID_ALUNO_TURMA_CFTP = ?`,
          [cursoId]
        );
        rows = byCurso || [];
      }
      if (rows.length === 0) {
        const [allStudents]: any = await conn.query(
          `SELECT ID_ALUNO_TURMA_CFTP, NOME_COMPLETO, MASP, TURMA
           FROM ALUNOS_TURMA_CFTP`
        );
        rows = allStudents || [];
      }
      for (const a of rows) {
        const aKey = normalizeMatchKey(a.TURMA);
        if (!aKey || aKey !== targetTurmaKey) continue;
        const id = String(a.ID_ALUNO_TURMA_CFTP || '').trim();
        if (id && !matchedMap.has(id)) {
          matchedMap.set(id, {
            id,
            nome: String(a.NOME_COMPLETO || '').trim(),
            masp: String(a.MASP || '').trim()
          });
        }
      }
    }

    let inserted = 0;
    for (const st of matchedMap.values()) {
      const regId = `gca-${crypto.randomUUID()}`;
      const [resInsert]: any = await conn.query(
        `INSERT IGNORE INTO GESTAO_CURSOS_AULA_ALUNOS
         (ID_REGISTRO, SESSAO_ID, ALUNO_ID, ALUNO_NOME, ALUNO_MASP, PRESENTE)
         VALUES (?, ?, ?, ?, ?, 1)`,
        [regId, sessaoId, st.id, st.nome, st.masp || null]
      );
      if (Number(resInsert?.affectedRows || 0) > 0) inserted++;
    }
    return inserted;
  };

  const loadHydratedSessao = async (conn: any, sessaoId: string) => {
    const [sRows]: any = await conn.query(
      'SELECT * FROM GESTAO_CURSOS_AULA_SESSOES WHERE ID_SESSAO = ? LIMIT 1',
      [sessaoId]
    );
    if (!sRows || sRows.length === 0) return null;
    const [aRows]: any = await conn.query(
      'SELECT * FROM GESTAO_CURSOS_AULA_ALUNOS WHERE SESSAO_ID = ? ORDER BY ALUNO_NOME ASC',
      [sessaoId]
    );
    return mapAulaSessaoRow(sRows[0], aRows || []);
  };

  apiRouter.get('/gestao-cursos/aulas-sessoes', async (_req: Request, res: Response) => {
    const pool = getPool();
    if (!pool) return res.status(503).json({ error: 'Banco de dados indisponível.' });
    try {
      await ensureGestaoCursosSchema(pool);
      const [sessoesRows]: any = await pool.query(
        `SELECT * FROM GESTAO_CURSOS_AULA_SESSOES
         ORDER BY DATA_AULA DESC, ABERTA_EM DESC
         LIMIT 500`
      );
      if (!sessoesRows || sessoesRows.length === 0) {
        return res.json([]);
      }
      const sessaoIds = sessoesRows.map((s: any) => String(s.ID_SESSAO));
      const placeholders = sessaoIds.map(() => '?').join(',');
      const [alunosRows]: any = await pool.query(
        `SELECT * FROM GESTAO_CURSOS_AULA_ALUNOS
         WHERE SESSAO_ID IN (${placeholders})
         ORDER BY ALUNO_NOME ASC`,
        sessaoIds
      );
      const alunosBySessao = new Map<string, any[]>();
      for (const a of alunosRows || []) {
        const sid = String(a.SESSAO_ID);
        if (!alunosBySessao.has(sid)) alunosBySessao.set(sid, []);
        alunosBySessao.get(sid)!.push(a);
      }
      const result = sessoesRows.map((s: any) =>
        mapAulaSessaoRow(s, alunosBySessao.get(String(s.ID_SESSAO)) || [])
      );
      return res.json(result);
    } catch (err: any) {
      console.error('Erro em GET /gestao-cursos/aulas-sessoes:', err);
      return res.status(500).json({ error: err.message || 'Erro ao carregar sessões de aula.' });
    }
  });

  apiRouter.post('/gestao-cursos/aulas-sessoes/abrir', async (req: Request, res: Response) => {
    const pool = getPool();
    if (!pool) return res.status(503).json({ error: 'Banco de dados indisponível.' });
    await ensureGestaoCursosSchema(pool);

    const {
      actor,
      aulaChave,
      cursoId,
      cursoNome,
      turmaId,
      turmaCodigo,
      siglaDisciplina,
      numeroAula,
      dataAula,
      horarioInicio,
      horarioFim,
      salaAula,
      avaliacaoTipo,
      notaMaxima,
      notaMinima,
      provaTirosConfig,
      descricaoMapa,
      tituloMapa,
      professoresConfirmados,
      professoresPrevistos,
      slotId,
      cursoModulo,
      cursoAno
    } = req.body || {};

    const cleanChave = String(aulaChave || '').trim().slice(0, 255);
    const cleanTurmaCodigo = String(turmaCodigo || '').trim().slice(0, 128);
    const cleanDataAula = normalizeIsoDateOnly(dataAula);
    if (!cleanChave || !cleanTurmaCodigo || !cleanDataAula) {
      return res.status(400).json({ error: 'Dados obrigatórios da aula ausentes (chave, turma ou data).' });
    }

    const actorUser = await fetchDbUser(pool, { id: actor?.id, masp: actor?.masp });
    if (!actorUser) {
      return res.status(401).json({ error: 'Usuário autenticado não encontrado.' });
    }

    const validExamType =
      avaliacaoTipo === 'PROVA_TIRO' || avaliacaoTipo === 'RECUPERACAO' ? avaliacaoTipo : 'NENHUMA';
    const sanitizedShotsCfg = validExamType !== 'NENHUMA' ? sanitizeProvaTirosConfig(provaTirosConfig) : null;
    const shotsMaxSum = sanitizedShotsCfg
      ? Math.round(sanitizedShotsCfg.reduce((acc, s) => acc + s.notaMaxima, 0) * 100) / 100
      : null;

    const parsedNotaMax =
      shotsMaxSum !== null
        ? shotsMaxSum
        : notaMaxima !== null && notaMaxima !== undefined && notaMaxima !== ''
          ? Number(notaMaxima)
          : null;
    const parsedNotaMin =
      notaMinima !== null && notaMinima !== undefined && notaMinima !== ''
        ? Number(notaMinima)
        : null;

    if (parsedNotaMax !== null && (!Number.isFinite(parsedNotaMax) || parsedNotaMax <= 0 || parsedNotaMax > 10000)) {
      return res.status(400).json({ error: 'Nota máxima da avaliação inválida.' });
    }
    if (parsedNotaMin !== null && (!Number.isFinite(parsedNotaMin) || parsedNotaMin < 0 || parsedNotaMin > 10000)) {
      return res.status(400).json({ error: 'Nota mínima de aprovação inválida.' });
    }

    const cleanCursoId = String(cursoId || '').trim().slice(0, 64);
    const cleanCursoNome = String(cursoNome || '').trim().slice(0, 255);
    const cleanTurmaId = String(turmaId || '').trim().slice(0, 64);
    const cleanSigla = String(siglaDisciplina || '').trim().slice(0, 64);
    const cleanNumAula = Math.max(1, Math.trunc(Number(numeroAula || 1)));
    const cleanHorarioInicio = String(horarioInicio || '').trim().slice(0, 16);
    const cleanHorarioFim = String(horarioFim || '').trim().slice(0, 16);
    const cleanSala = String(salaAula || '').trim().slice(0, 128);
    const cleanDescMapa = String(descricaoMapa || '').trim().slice(0, 4000);
    const cleanTituloMapa = String(tituloMapa || '').trim().slice(0, 255);
    const incomingProfs = String(professoresConfirmados || '').trim().slice(0, 1000);
    const shotsCfgJson = sanitizedShotsCfg ? JSON.stringify(sanitizedShotsCfg) : null;

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const [existingRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_AULA_SESSOES WHERE AULA_CHAVE = ? FOR UPDATE',
        [cleanChave]
      );

      // Bloqueio obrigatório:
      // 1) O professor só pode abrir uma nova aula após encerrar outra aula aberta no dia;
      // 2) A próxima aula do mesmo curso/disciplina só pode abrir quando a aula anterior já tiver sido encerrada!
      if (!existingRows || existingRows.length === 0) {
        const [openSameDayRows]: any = await connection.query(
          `SELECT ID_SESSAO, AULA_CHAVE, CURSO_ID, TURMA_CODIGO, SIGLA_DISCIPLINA, NUMERO_AULA, HORARIO_INICIO, ABERTA_POR_USER_ID, PROFESSORES_CONFIRMADOS
           FROM GESTAO_CURSOS_AULA_SESSOES
           WHERE STATUS_SESSAO = 'ABERTA' AND DATA_AULA = ? AND AULA_CHAVE <> ?
           FOR UPDATE`,
          [cleanDataAula, cleanChave]
        );
        const normActorName = String(actorUser.name || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toUpperCase()
          .replace(/\s+/g, ' ')
          .trim();
        const conflictingOpen = (openSameDayRows || []).find((row: any) => {
          if (String(row.ABERTA_POR_USER_ID || '').trim() === String(actorUser.id || '').trim()) {
            return true;
          }
          const profsList = String(row.PROFESSORES_CONFIRMADOS || '')
            .split(',')
            .map((p: string) =>
              p
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .toUpperCase()
                .replace(/\s+/g, ' ')
                .trim()
            )
            .filter(Boolean);
          return Boolean(normActorName && profsList.includes(normActorName));
        });
        if (conflictingOpen) {
          await connection.rollback();
          connection.release();
          return res.status(409).json({
            error: `Finalize a Aula ${conflictingOpen.NUMERO_AULA} (Turma ${conflictingOpen.TURMA_CODIGO}) antes de abrir outra aula.`,
            code: 'OUTRA_AULA_ABERTA'
          });
        }

        // Verifica se há aula ANTERIOR ainda ABERTA na mesma disciplina/curso do dia
        const earlierOpen = (openSameDayRows || []).find((row: any) => {
          const sameCourse = !cleanCursoId || !row.CURSO_ID || String(row.CURSO_ID) === cleanCursoId;
          const sameSigla = !cleanSigla || !row.SIGLA_DISCIPLINA || normalizeText(row.SIGLA_DISCIPLINA) === normalizeText(cleanSigla);
          if (!sameCourse || !sameSigla) return false;
          const rowStart = normalizeTimeHHMM(row.HORARIO_INICIO);
          const curStart = normalizeTimeHHMM(cleanHorarioInicio);
          if (rowStart && curStart && rowStart < curStart) return true;
          if (
            normalizeMatchKey(row.TURMA_CODIGO) === normalizeMatchKey(cleanTurmaCodigo) &&
            Number(row.NUMERO_AULA || 0) < cleanNumAula
          ) {
            return true;
          }
          return false;
        });
        if (earlierOpen) {
          await connection.rollback();
          connection.release();
          return res.status(409).json({
            error: `A aula anterior (Turma ${earlierOpen.TURMA_CODIGO} · Aula ${earlierOpen.NUMERO_AULA}${earlierOpen.HORARIO_INICIO ? ` · ${earlierOpen.HORARIO_INICIO}` : ''}) ainda não foi encerrada. A próxima aula só pode ser aberta após o fechamento da aula anterior.`,
            code: 'AULA_ANTERIOR_ABERTA'
          });
        }

        // PRIORIDADE MÁXIMA (LASTRO DE MATERIAIS, ARMAS E MUNIÇÕES):
        // Toda aula SÓ pode ser iniciada quando o professor recebeu (assinou recibo eletrônico)
        // todo o material, arma prevista, quantidade especificada de carregadores adicionais e munição prevista.
        const lessonRemParams: any[] = [cleanDataAula, cleanTurmaCodigo, cleanNumAula];
        let lessonRemWhere = `STATUS_REMESSA <> 'CANCELADA' AND COALESCE(TIPO_RECIBO, '') <> 'PANE_MANUTENCAO' AND DATA_AULA = ? AND TURMA_CODIGO = ? AND NUMERO_AULA = ?`;
        if (cleanCursoId) {
          lessonRemWhere += ` AND (CURSO_ID IS NULL OR CURSO_ID = '' OR CURSO_ID = ?)`;
          lessonRemParams.push(cleanCursoId);
        }
        if (cleanSigla) {
          lessonRemWhere += ` AND (SIGLA_DISCIPLINA IS NULL OR SIGLA_DISCIPLINA = '' OR UPPER(SIGLA_DISCIPLINA) = UPPER(?))`;
          lessonRemParams.push(cleanSigla);
        }
        const [allLessonRemRows]: any = await connection.query(
          `SELECT ID_REMESSA, PROTOCOLO, TIPO_RECIBO, STATUS_REMESSA FROM GESTAO_CURSOS_REMESSAS WHERE ${lessonRemWhere} FOR UPDATE`,
          lessonRemParams
        );

        const pendingRemRows = (allLessonRemRows || []).filter(
          (r: any) => String(r.STATUS_REMESSA) === 'AGUARDANDO_ASSINATURA_PROFESSOR'
        );
        if (pendingRemRows.length > 0) {
          await connection.rollback();
          connection.release();
          return res.status(409).json({
            error:
              'Esta aula possui armamentos, materiais ou munições destinados aguardando recebimento. O professor precisa assinar o recibo eletrônico antes de iniciar a aula.',
            code: 'MATERIAL_PENDENTE_RECEBIMENTO',
            pendingRemessaIds: pendingRemRows.map((r: any) => String(r.ID_REMESSA))
          });
        }

        const receivedRemRows = (allLessonRemRows || []).filter(
          (r: any) => String(r.STATUS_REMESSA) === 'EM_AULA' || String(r.STATUS_REMESSA) === 'AULA_INICIADA'
        );
        if (receivedRemRows.length === 0) {
          await connection.rollback();
          connection.release();
          return res.status(409).json({
            error:
              'A aula só pode ser iniciada após o recebimento (recibo eletrônico assinado) do material, arma e munição destinado para esta aula.',
            code: 'SEM_MATERIAL_RECEBIDO'
          });
        }

        // Validação granular dos requisitos previstos (arma prevista, carregadores adicionais e munição prevista)
        const reqPrev = req.body?.requisitosPrevistos;
        const receivedIds = receivedRemRows.map((r: any) => String(r.ID_REMESSA));
        const placeholders = receivedIds.map(() => '?').join(', ');

        if (reqPrev && typeof reqPrev === 'object') {
          const [recBoxesRows]: any = await connection.query(
            `SELECT CAIXA_NOME, ITENS_SNAPSHOT_JSON FROM GESTAO_CURSOS_REMESSA_CAIXAS
             WHERE REMESSA_ID IN (${placeholders}) AND COALESCE(DEVOLVIDA, 0) = 0`,
            receivedIds
          );
          const [recAmmoRows]: any = await connection.query(
            `SELECT CALIBRE_NOME, QUANTIDADE_ENVIADA FROM GESTAO_CURSOS_REMESSA_MUNICOES
             WHERE REMESSA_ID IN (${placeholders})`,
            receivedIds
          );

          let weaponsCount = 0;
          let weaponSpecMatched = false;
          let magazinesCount = 0;
          let ammoCount = 0;

          const weaponSpecs: any[] = Array.isArray(reqPrev.weaponSpecs) ? reqPrev.weaponSpecs : [];
          const expectedCals: string[] = Array.isArray(reqPrev.expectedCalibers) ? reqPrev.expectedCalibers : [];

          for (const rc of recBoxesRows || []) {
            const boxNameNorm = normalizeText(rc.CAIXA_NOME);
            const boxIsMag = boxNameNorm.includes('CARREGADOR') || boxNameNorm.includes('MAGAZINE');
            const items = safeJsonParse<any[]>(rc.ITENS_SNAPSHOT_JSON, []);
            for (const it of items) {
              if (it.retiradaPane) continue;
              const txt = normalizeText(
                [
                  it.weaponType,
                  it.weaponManufacturer,
                  it.weaponModel,
                  it.weaponCaliber,
                  it.materialNome,
                  it.materialTipoNome,
                  it.materialDescricaoCompleta,
                  it.descricaoSnapshot
                ]
                  .filter(Boolean)
                  .join(' ')
              );
              if (it.tipoItem === 'ARMA') {
                weaponsCount += Math.max(1, Math.trunc(Number(it.quantidade || 1)));
                if (weaponSpecs.length === 0 && expectedCals.length === 0) {
                  weaponSpecMatched = true;
                } else {
                  for (const sp of weaponSpecs) {
                    const spType = normalizeText(sp?.type);
                    const spModel = normalizeText(sp?.model);
                    const spCal = normalizeText(sp?.caliber);
                    const modelTokens = spModel
                      .split(/[\s\-_/]+/)
                      .filter((t) => t.length >= 2 && !['DE', 'DA', 'DO', 'COM', 'CAL', 'MM', 'PARA'].includes(t));
                    const typeOk = !spType || txt.includes(spType);
                    const modelOk = modelTokens.length === 0 || modelTokens.some((t) => txt.includes(t));
                    const calOk = !spCal || txt.includes(spCal.replace(/\s+/g, ''));
                    if (typeOk && (modelOk || calOk)) weaponSpecMatched = true;
                  }
                  if (!weaponSpecMatched && expectedCals.some((c) => txt.includes(normalizeText(c)))) {
                    weaponSpecMatched = true;
                  }
                }
              } else if (boxIsMag || txt.includes('CARREGADOR') || txt.includes('MAGAZINE')) {
                magazinesCount += Math.max(1, Math.trunc(Number(it.quantidade || 1)));
              }
            }
          }

          for (const am of recAmmoRows || []) {
            ammoCount += Math.max(0, Math.trunc(Number(am.QUANTIDADE_ENVIADA || 0)));
          }

          const missingReqs: string[] = [];
          if (reqPrev.requiresWeapon && (weaponsCount === 0 || !weaponSpecMatched)) {
            missingReqs.push(
              reqPrev.weaponSummaryLabel
                ? `Arma prevista (${String(reqPrev.weaponSummaryLabel).slice(0, 120)}) não recebida`
                : 'Arma prevista para a aula não recebida'
            );
          }
          const reqMags = Math.max(0, Math.trunc(Number(reqPrev.requiredMagazinesCount || 0)));
          if (reqPrev.requiresAdditionalMagazines && magazinesCount < Math.max(1, reqMags)) {
            missingReqs.push(
              `Carregadores adicionais previstos: mínimo ${Math.max(1, reqMags)} un. (recebidos: ${magazinesCount})`
            );
          }
          const reqAmmo = Math.max(0, Math.trunc(Number(reqPrev.municaoPrevista || 0)));
          if (reqPrev.requiresAmmo && ammoCount < Math.max(1, reqAmmo)) {
            missingReqs.push(
              `Munição prevista: mínimo ${Math.max(1, reqAmmo)} un. (recebidas: ${ammoCount})`
            );
          }

          if (missingReqs.length > 0) {
            await connection.rollback();
            connection.release();
            return res.status(409).json({
              error: `A aula não pode ser aberta sem receber os requisitos previstos: ${missingReqs.join('; ')}.`,
              code: 'REQUISITO_MATERIAL_NAO_ATENDIDO'
            });
          }
        }

        // Vincula explicitamente as remessas recebidas ao estado AULA_INICIADA para manter lastro íntegro
        await connection.query(
          `UPDATE GESTAO_CURSOS_REMESSAS
           SET STATUS_REMESSA = 'AULA_INICIADA',
               AULA_INICIADA_EM = COALESCE(AULA_INICIADA_EM, NOW()),
               AULA_INICIADA_POR_ID = COALESCE(AULA_INICIADA_POR_ID, ?)
           WHERE ID_REMESSA IN (${placeholders}) AND STATUS_REMESSA = 'EM_AULA'`,
          [actorUser.id, ...receivedIds]
        );
      }

      let sessaoId: string;
      let createdNew = false;

      if (existingRows && existingRows.length > 0) {
        const existing = existingRows[0];
        sessaoId = String(existing.ID_SESSAO);

        const mergedProfSet = new Set<string>();
        const pushNames = (raw?: string | null) => {
          String(raw || '')
            .split(/[,;]+/)
            .map((s) => s.trim())
            .filter(Boolean)
            .forEach((n) => mergedProfSet.add(n));
        };
        pushNames(existing.PROFESSORES_CONFIRMADOS);
        pushNames(incomingProfs);
        if (actorUser.name) mergedProfSet.add(actorUser.name);
        const mergedProfsStr = Array.from(mergedProfSet).join(', ').slice(0, 1000);

        await connection.query(
          `UPDATE GESTAO_CURSOS_AULA_SESSOES
           SET PROFESSORES_CONFIRMADOS = ?,
               AVALIACAO_TIPO = CASE WHEN AVALIACAO_TIPO = 'NENHUMA' AND ? <> 'NENHUMA' THEN ? ELSE AVALIACAO_TIPO END,
               NOTA_MAXIMA = COALESCE(?, NOTA_MAXIMA),
               NOTA_MINIMA = COALESCE(?, NOTA_MINIMA),
               PROVA_TIROS_CONFIG_JSON = COALESCE(?, PROVA_TIROS_CONFIG_JSON),
               DESCRICAO_MAPA = COALESCE(NULLIF(DESCRICAO_MAPA, ''), ?),
               TITULO_MAPA = COALESCE(NULLIF(TITULO_MAPA, ''), ?)
           WHERE ID_SESSAO = ?`,
          [
            mergedProfsStr || null,
            validExamType,
            validExamType,
            parsedNotaMax,
            parsedNotaMin,
            shotsCfgJson,
            cleanDescMapa || null,
            cleanTituloMapa || null,
            sessaoId
          ]
        );
      } else {
        const todayIso = getBrazilTodayIso();
        if (cleanDataAula < todayIso) {
          await connection.rollback();
          connection.release();
          return res.status(400).json({
            error: 'Não é possível abrir aulas de datas anteriores ao dia atual. Aulas passadas constam como encerradas.'
          });
        }

        sessaoId = `gcs-${crypto.randomUUID()}`;
        createdNew = true;
        const profListStr = incomingProfs || actorUser.name;

        await connection.query(
          `INSERT INTO GESTAO_CURSOS_AULA_SESSOES (
            ID_SESSAO, AULA_CHAVE, CURSO_ID, CURSO_NOME, TURMA_ID, TURMA_CODIGO,
            SIGLA_DISCIPLINA, NUMERO_AULA, DATA_AULA, HORARIO_INICIO, HORARIO_FIM, SALA_AULA,
            AVALIACAO_TIPO, NOTA_MAXIMA, NOTA_MINIMA, PROVA_TIROS_CONFIG_JSON, DESCRICAO_MAPA, TITULO_MAPA,
            STATUS_SESSAO, ABERTA_POR_USER_ID, ABERTA_POR_NOME, ABERTA_POR_MASP, PROFESSORES_CONFIRMADOS
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ABERTA', ?, ?, ?, ?)`,
          [
            sessaoId,
            cleanChave,
            cleanCursoId || null,
            cleanCursoNome || null,
            cleanTurmaId || null,
            cleanTurmaCodigo,
            cleanSigla || null,
            cleanNumAula,
            cleanDataAula,
            cleanHorarioInicio || null,
            cleanHorarioFim || null,
            cleanSala || null,
            validExamType,
            parsedNotaMax,
            parsedNotaMin,
            shotsCfgJson,
            cleanDescMapa || null,
            cleanTituloMapa || null,
            actorUser.id,
            actorUser.name,
            actorUser.masp || null,
            profListStr || null
          ]
        );
      }

      // Na aula de RECUPERAÇÃO, somente alunos em recuperação (abaixo da média ou faltosos na Prova de Tiro) podem participar.
      // Nas demais aulas, todos os alunos da turma recebem Presença como padrão.
      let insertedCount = 0;
      if (validExamType === 'RECUPERACAO') {
        const recResult = await populateRecoveryStudentsInSession(
          connection,
          sessaoId,
          cleanCursoId,
          cleanTurmaCodigo,
          cleanSigla
        );
        insertedCount = recResult.inserted;
      } else {
        insertedCount = await populateTurmaStudentsInSession(
          connection,
          sessaoId,
          cleanCursoId,
          cleanTurmaId,
          cleanTurmaCodigo
        );
      }

      // Se houve substituição pontual em "Confirmar Professores" ao abrir/atualizar a aula,
      // registra automaticamente no Histórico de Permutas (sem alterar a equipe!)
      const prevNamesArr: string[] = Array.isArray(professoresPrevistos)
        ? professoresPrevistos.map((n: unknown) => String(n || '').trim()).filter(Boolean)
        : String(professoresPrevistos || '')
            .split(/[,;]+/)
            .map((n) => n.trim())
            .filter(Boolean);
      const confNamesArr: string[] = String(incomingProfs || '')
        .split(/[,;]+/)
        .map((n) => n.trim())
        .filter(Boolean);

      if (prevNamesArr.length > 0 && confNamesArr.length > 0) {
        await recordLessonTeacherSwapsInPermutas(connection, {
          aulaChave: cleanChave,
          cursoId: cleanCursoId || null,
          cursoNome: cleanCursoNome || null,
          cursoModulo: cursoModulo ? String(cursoModulo).trim() : null,
          cursoAno: cursoAno ? Number(cursoAno) : null,
          turmaId: cleanTurmaId || null,
          turmaCodigo: cleanTurmaCodigo,
          siglaDisciplina: cleanSigla || null,
          numeroAula: cleanNumAula,
          dataAula: cleanDataAula,
          slotId: slotId ? String(slotId).trim() : null,
          horarioInicio: cleanHorarioInicio || null,
          horarioFim: cleanHorarioFim || null,
          salaAula: cleanSala || null,
          actorUser,
          previousNames: prevNamesArr,
          confirmedNames: confNamesArr
        });
      }

      // Registrar automaticamente as horas-aula dos professores presentes/confirmados na tabela GESTAO_CURSOS_HORAS_AULA
      try {
        const finalProfsForHoras = (confNamesArr.length > 0
          ? confNamesArr
          : String(incomingProfs || actorUser.name || '')
              .split(/[,;]+/)
              .map((n) => n.trim())
              .filter(Boolean));
        if (finalProfsForHoras.length > 0 && cleanDataAula) {
          const dtIso = String(cleanDataAula).slice(0, 10);
          let anoFolha = Number(dtIso.slice(0, 4)) || new Date().getFullYear();
          let mesFolha = Number(dtIso.slice(5, 7)) || (new Date().getMonth() + 1);
          try {
            const [fRows]: any = await connection.query(
              `SELECT ANO_GESTAO_CURSOS_FOLHA_CONFIG as ano, MES_GESTAO_CURSOS_FOLHA_CONFIG as mes
               FROM GESTAO_CURSOS_FOLHA_CONFIG
               WHERE DATA_INICIO_GESTAO_CURSOS_FOLHA_CONFIG <= ? AND DATA_FIM_GESTAO_CURSOS_FOLHA_CONFIG >= ?
               LIMIT 1`,
              [dtIso, dtIso]
            );
            if (fRows && fRows.length > 0) {
              anoFolha = Number(fRows[0].ano);
              mesFolha = Number(fRows[0].mes);
            }
          } catch {}

          const [allProfs]: any = await connection.query(
            `SELECT ID_USUARIOS as id, NOME_USUARIOS as name, MASP_USUARIOS as masp, SIGLA_PROFESSOR_USUARIOS as sigla
             FROM USUARIOS WHERE EH_PROFESSOR_USUARIOS = 1`
          );
          const normTxt = (v: any) =>
            String(v || '')
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toUpperCase()
              .trim();

          const horarioDesc = [cleanHorarioInicio, cleanHorarioFim].filter(Boolean).join(' - ') || null;
          const descAula = cleanTituloMapa || cleanDescMapa || `Aula ${cleanNumAula} (${cleanSigla || 'CFTP'})`;

          for (const pName of finalProfsForHoras) {
            const pNorm = normTxt(pName);
            if (!pNorm) continue;
            const matched = (allProfs || []).find((u: any) => {
              const uName = normTxt(u.name);
              const uSigla = normTxt(u.sigla);
              return uName === pNorm || (uSigla && uSigla === pNorm) || (uName && pNorm.includes(uName));
            });
            const profId = matched?.id ? String(matched.id) : `name-${pNorm.replace(/[^A-Z0-9]+/g, '_').slice(0, 40)}`;
            const profNome = matched?.name ? String(matched.name) : pName;
            const profMasp = matched?.masp ? String(matched.masp) : null;
            const haId = `ha-${String(sessaoId).slice(0, 32)}-${profId.slice(0, 24)}`.slice(0, 64);

            await connection.query(
              `INSERT INTO GESTAO_CURSOS_HORAS_AULA (
                 ID_GESTAO_CURSOS_HORAS_AULA, PROFESSOR_ID_GESTAO_CURSOS_HORAS_AULA, PROFESSOR_NOME_GESTAO_CURSOS_HORAS_AULA,
                 PROFESSOR_MASP_GESTAO_CURSOS_HORAS_AULA, MATERIA_GESTAO_CURSOS_HORAS_AULA, ORIGEM_GESTAO_CURSOS_HORAS_AULA,
                 DESCRICAO_AULA_GESTAO_CURSOS_HORAS_AULA, TURMA_GESTAO_CURSOS_HORAS_AULA, DATA_AULA_GESTAO_CURSOS_HORAS_AULA,
                 HORARIO_GESTAO_CURSOS_HORAS_AULA, DEPARTAMENTO_GESTAO_CURSOS_HORAS_AULA, CURSO_ID_GESTAO_CURSOS_HORAS_AULA,
                 CURSO_NOME_GESTAO_CURSOS_HORAS_AULA, HORAS_GESTAO_CURSOS_HORAS_AULA,
                 ANO_FOLHA_GESTAO_CURSOS_HORAS_AULA, MES_FOLHA_GESTAO_CURSOS_HORAS_AULA
               ) VALUES (?, ?, ?, ?, ?, 'CFTP', ?, ?, ?, ?, 'ACADEPOL', ?, ?, 2, ?, ?)
               ON DUPLICATE KEY UPDATE
                 PROFESSOR_NOME_GESTAO_CURSOS_HORAS_AULA = VALUES(PROFESSOR_NOME_GESTAO_CURSOS_HORAS_AULA),
                 ANO_FOLHA_GESTAO_CURSOS_HORAS_AULA = VALUES(ANO_FOLHA_GESTAO_CURSOS_HORAS_AULA),
                 MES_FOLHA_GESTAO_CURSOS_HORAS_AULA = VALUES(MES_FOLHA_GESTAO_CURSOS_HORAS_AULA)`,
              [
                haId,
                profId,
                profNome,
                profMasp,
                cleanSigla || 'MEAF',
                descAula.slice(0, 255),
                cleanTurmaCodigo || null,
                dtIso,
                horarioDesc,
                cleanCursoId || null,
                cleanCursoNome || null,
                anoFolha,
                mesFolha
              ]
            );

            if (matched?.id) {
              const [sumRows]: any = await connection.query(
                `SELECT COALESCE(SUM(HORAS_GESTAO_CURSOS_HORAS_AULA), 0) as total
                 FROM GESTAO_CURSOS_HORAS_AULA
                 WHERE PROFESSOR_ID_GESTAO_CURSOS_HORAS_AULA = ? AND ANO_FOLHA_GESTAO_CURSOS_HORAS_AULA = ?`,
                [matched.id, anoFolha]
              );
              const totalH = Number(sumRows?.[0]?.total || 0);
              await connection.query(
                'UPDATE USUARIOS SET HORA_AULA_TOTAL_USUARIOS = ? WHERE ID_USUARIOS = ?',
                [totalH, matched.id]
              );
            }
          }
        }
      } catch (haErr) {
        console.warn('Aviso ao registrar horas-aula na abertura da sessão:', haErr);
      }

      const sessao = await loadHydratedSessao(connection, sessaoId);
      await connection.commit();
      connection.release();

      if (createdNew) {
        await insertAuditLog(
          'Cursos',
          'Abertura de Aula',
          `Professor ${actorUser.name} abriu a Aula ${cleanNumAula} (${cleanSigla || 'CFTP'}) da Turma ${cleanTurmaCodigo} (${cleanDataAula}) com ${sessao?.alunos?.length || 0} aluno(s) marcados como Presente por padrão${validExamType !== 'NENHUMA' ? ` [${validExamType}]` : ''}.`,
          actorUser,
          req.ip
        );
      }

      return res.json({ success: true, createdNew, insertedCount, sessao });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/aulas-sessoes/abrir:', err);
      return res.status(500).json({ error: err.message || 'Erro ao abrir aula compartilhada.' });
    }
  });

  const isUserAuthorizedForLessonSession = async (
    conn: any,
    actorUser: VerifiedDbUser,
    sessaoRow: any
  ): Promise<boolean> => {
    const roleNorm = normalizeText(actorUser.role);
    if (
      roleNorm === 'ADMIN' ||
      roleNorm === 'SUPER ADMIN' ||
      actorUser.isCourseCoordinator ||
      isMeafUnitNameOrId(actorUser.unitId, actorUser.unitName)
    ) {
      return true;
    }

    if (String(sessaoRow.ABERTA_POR_USER_ID || '') === actorUser.id) return true;

    const actorNameNorm = normalizeText(actorUser.name);
    const confirmedNorm = normalizeText(sessaoRow.PROFESSORES_CONFIRMADOS);
    if (actorNameNorm && confirmedNorm && confirmedNorm.includes(actorNameNorm)) {
      return true;
    }

    const turmaKey = normalizeMatchKey(sessaoRow.TURMA_CODIGO);
    const siglaNorm = normalizeText(sessaoRow.SIGLA_DISCIPLINA);
    const cursoId = String(sessaoRow.CURSO_ID || '').trim();
    const dataAula = normalizeIsoDateOnly(sessaoRow.DATA_AULA);
    const numAula = Number(sessaoRow.NUMERO_AULA || 1);

    // Verifica se o usuário está na equipe designada daquela turma/matéria
    const [desigRows]: any = await conn.query(
      `SELECT d.TURMA, d.MATERIA, d.EQUIPE_01, d.EQUIPE_02, d.EQUIPE_03, d.EQUIPE_04, d.EQUIPE_05, d.EQUIPE_06,
              e.EQUIPE_01_ID, e.EQUIPE_02_ID, e.EQUIPE_03_ID, e.EQUIPE_04_ID, e.EQUIPE_05_ID, e.EQUIPE_06_ID
       FROM DESIGNACAO_EQUIPE_TURMA_CFTP d
       LEFT JOIN EQUIPE_PROFESSORES_CURSO_FORMACAO e ON e.ID_EQUIPE_CFTP = d.EQUIPE_ID
       WHERE (? = '' OR d.CURSO_ID_DESIGNACAO = ?)`,
      [cursoId, cursoId]
    );
    for (const d of desigRows || []) {
      if (turmaKey && normalizeMatchKey(d.TURMA) !== turmaKey) continue;
      if (siglaNorm && normalizeText(d.MATERIA) !== siglaNorm) continue;
      const ids = [d.EQUIPE_01_ID, d.EQUIPE_02_ID, d.EQUIPE_03_ID, d.EQUIPE_04_ID, d.EQUIPE_05_ID, d.EQUIPE_06_ID]
        .map((v) => String(v || '').trim())
        .filter(Boolean);
      if (ids.includes(actorUser.id)) return true;
      const names = [d.EQUIPE_01, d.EQUIPE_02, d.EQUIPE_03, d.EQUIPE_04, d.EQUIPE_05, d.EQUIPE_06]
        .map((v) => normalizeText(v))
        .filter(Boolean);
      if (actorNameNorm && names.includes(actorNameNorm)) return true;
    }

    // Verifica se o usuário consta em remessa vinculada a esta aula
    const [remRows]: any = await conn.query(
      `SELECT PROFESSOR_USER_ID, PROFESSOR_NOME, PROFESSORES_CONFIRMADOS, PROFESSORES_EQUIPE_NOMES, TURMA_CODIGO
       FROM GESTAO_CURSOS_REMESSAS
       WHERE STATUS_REMESSA <> 'CANCELADA'
         AND NUMERO_AULA = ?
         AND (? = '' OR DATE(DATA_AULA) = ?)`,
      [numAula, dataAula, dataAula]
    );
    for (const r of remRows || []) {
      if (turmaKey && normalizeMatchKey(r.TURMA_CODIGO) !== turmaKey) continue;
      if (String(r.PROFESSOR_USER_ID || '') === actorUser.id) return true;
      if (actorNameNorm && normalizeText(r.PROFESSOR_NOME) === actorNameNorm) return true;
      const joined = normalizeText(`${r.PROFESSORES_CONFIRMADOS || ''} ${r.PROFESSORES_EQUIPE_NOMES || ''}`);
      if (actorNameNorm && joined.includes(actorNameNorm)) return true;
    }

    return false;
  };

  apiRouter.patch('/gestao-cursos/aulas-sessoes/:sessaoId/alunos', async (req: Request, res: Response) => {
    const pool = getPool();
    if (!pool) return res.status(503).json({ error: 'Banco de dados indisponível.' });
    await ensureGestaoCursosSchema(pool);

    const { sessaoId } = req.params;
    const { actor, updates } = req.body || {};

    if (!sessaoId || !Array.isArray(updates) || updates.length === 0) {
      return res.status(400).json({ error: 'Nenhuma atualização de aluno informada.' });
    }
    if (updates.length > 250) {
      return res.status(400).json({ error: 'Limite de atualizações excedido.' });
    }

    const actorUser = await fetchDbUser(pool, { id: actor?.id, masp: actor?.masp });
    if (!actorUser) {
      return res.status(401).json({ error: 'Usuário autenticado não encontrado.' });
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [sRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_AULA_SESSOES WHERE ID_SESSAO = ? FOR UPDATE',
        [sessaoId]
      );
      if (!sRows || sRows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Sessão de aula não encontrada.' });
      }
      const sessaoRow = sRows[0];
      const authorized = await isUserAuthorizedForLessonSession(connection, actorUser, sessaoRow);
      if (!authorized) {
        await connection.rollback();
        connection.release();
        return res.status(403).json({
          error: 'Apenas professores vinculados a esta aula (ou coordenação) podem alterar frequência e notas.'
        });
      }
      if (String(sessaoRow.STATUS_SESSAO) !== 'ABERTA') {
        await connection.rollback();
        connection.release();
        return res.status(409).json({ error: 'Esta aula já foi encerrada e não aceita alterações.' });
      }

      const maxNota =
        sessaoRow.NOTA_MAXIMA !== null && sessaoRow.NOTA_MAXIMA !== undefined
          ? Number(sessaoRow.NOTA_MAXIMA)
          : 10000;
      const minNota =
        sessaoRow.NOTA_MINIMA !== null && sessaoRow.NOTA_MINIMA !== undefined
          ? Number(sessaoRow.NOTA_MINIMA)
          : null;
      const sessaoShotsCfg = sanitizeProvaTirosConfig(
        safeJsonParse<any>(sessaoRow.PROVA_TIROS_CONFIG_JSON, null)
      );
      const isRecoverySessao = String(sessaoRow.AVALIACAO_TIPO || '') === 'RECUPERACAO';

      let recoveryApprovedIds: Set<string> | null = null;
      if (isRecoverySessao) {
        const recCheck = await findRecoveryEligibleStudents(
          connection,
          String(sessaoRow.CURSO_ID || ''),
          String(sessaoRow.TURMA_CODIGO || ''),
          String(sessaoRow.SIGLA_DISCIPLINA || ''),
          sessaoId
        );
        recoveryApprovedIds = recCheck.approvedIds;
      }

      for (const item of updates) {
        const cleanAlunoId = String(item?.alunoId || '').trim();
        if (!cleanAlunoId) continue;

        // Bloqueia o registro do aluno na transação para impedir lançamentos simultâneos/duplicados por usuários diferentes
        const [alunoRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_AULA_ALUNOS WHERE SESSAO_ID = ? AND ALUNO_ID = ? FOR UPDATE',
          [sessaoId, cleanAlunoId]
        );
        if (!alunoRows || alunoRows.length === 0) continue;
        const existingRow = alunoRows[0];

        const isEditingGrade = Array.isArray(item.tirosLancados) || item.notaProva !== undefined;
        const isClearingGrade = !Array.isArray(item.tirosLancados) && item.notaProva !== undefined && (item.notaProva === null || item.notaProva === '');
        const isEditingAttendance = typeof item.presente === 'boolean' || item.justificativaFalta !== undefined;

        const currentVersao = Math.max(1, Number(existingRow.VERSAO || 1));
        if (item.expectedVersao !== undefined && Number(item.expectedVersao) !== currentVersao) {
          const freshSessao = await loadHydratedSessao(connection, sessaoId);
          await connection.rollback();
          connection.release();
          return res.status(409).json({
            error: `Os dados de ${existingRow.ALUNO_NOME || 'aluno'} foram atualizados por ${existingRow.ATUALIZADO_POR_NOME || 'outro professor'} em tempo real. A lista foi sincronizada automaticamente.`,
            conflict: true,
            sessao: freshSessao
          });
        }

        if (
          isEditingAttendance &&
          existingRow.PRESENCA_POR_USER_ID &&
          String(existingRow.PRESENCA_POR_USER_ID) !== String(actorUser.id)
        ) {
          const freshSessao = await loadHydratedSessao(connection, sessaoId);
          await connection.rollback();
          connection.release();
          return res.status(409).json({
            error: `A presença/falta de ${existingRow.ALUNO_NOME} já foi lançada por ${existingRow.PRESENCA_POR_NOME || 'outro professor'}. Não é permitido que dois usuários diferentes lancem ou alterem o mesmo registro.`,
            conflict: true,
            sessao: freshSessao
          });
        }

        if (
          isEditingGrade &&
          existingRow.NOTA_POR_USER_ID &&
          String(existingRow.NOTA_POR_USER_ID) !== String(actorUser.id)
        ) {
          const freshSessao = await loadHydratedSessao(connection, sessaoId);
          await connection.rollback();
          connection.release();
          return res.status(409).json({
            error: `A nota de ${existingRow.ALUNO_NOME} já foi lançada por ${existingRow.NOTA_POR_NOME || 'outro professor'}. Não é permitido que dois usuários diferentes lancem notas para o mesmo aluno.`,
            conflict: true,
            sessao: freshSessao
          });
        }

        if (
          isEditingGrade &&
          !isClearingGrade &&
          Number(existingRow.PRESENTE) === 0 &&
          existingRow.PRESENCA_POR_USER_ID &&
          String(existingRow.PRESENCA_POR_USER_ID) !== String(actorUser.id)
        ) {
          const freshSessao = await loadHydratedSessao(connection, sessaoId);
          await connection.rollback();
          connection.release();
          return res.status(409).json({
            error: `${existingRow.ALUNO_NOME} já foi marcado com FALTA por ${existingRow.PRESENCA_POR_NOME || 'outro professor'}. Não é permitido lançar nota sobre falta registrada por outro usuário.`,
            conflict: true,
            sessao: freshSessao
          });
        }

        const setClauses: string[] = [];
        const params: any[] = [];
        let forcePresentBecauseGraded = false;

        // Lançamento de nota tiro a tiro (recalculado autoritativamente no servidor)
        if (Array.isArray(item.tirosLancados)) {
          if (isRecoverySessao && recoveryApprovedIds && recoveryApprovedIds.has(cleanAlunoId)) {
            await connection.rollback();
            connection.release();
            return res.status(403).json({
              error: 'Este aluno já foi aprovado na Prova de Tiro e não pode realizar a aula de recuperação.'
            });
          }

          if (!sessaoShotsCfg || sessaoShotsCfg.length === 0) {
            await connection.rollback();
            connection.release();
            return res.status(400).json({
              error: 'Esta aula não possui configuração individual de tiros definida no Mapa de Aula.'
            });
          }

          if (item.tirosLancados.length !== sessaoShotsCfg.length) {
            await connection.rollback();
            connection.release();
            return res.status(400).json({
              error: `Informe os dados de todos os ${sessaoShotsCfg.length} tiro(s) previstos no Mapa de Aula.`
            });
          }

          const evaluatedShots: Array<{
            numeroTiro: number;
            notaInformada: number;
            tempoStatus: 'ABAIXO' | 'ACIMA';
            tempoValido: boolean;
            pontuacaoComputada: number;
          }> = [];
          let totalComputado = 0;

          for (let sIdx = 0; sIdx < sessaoShotsCfg.length; sIdx++) {
            const spec = sessaoShotsCfg[sIdx];
            const incoming =
              item.tirosLancados.find((t: any) => Number(t?.numeroTiro) === spec.numeroTiro) ||
              item.tirosLancados[sIdx];

            const rawNota = incoming?.notaInformada;
            if (rawNota === null || rawNota === undefined || String(rawNota).trim() === '') {
              await connection.rollback();
              connection.release();
              return res.status(400).json({
                error: `Informe a pontuação do ${spec.numeroTiro}º tiro (entre ${spec.notaMinima} e ${spec.notaMaxima}).`
              });
            }
            const parsedShotNota = Number(String(rawNota).replace(',', '.'));
            if (
              !Number.isFinite(parsedShotNota) ||
              parsedShotNota < spec.notaMinima ||
              parsedShotNota > spec.notaMaxima
            ) {
              await connection.rollback();
              connection.release();
              return res.status(400).json({
                error: `${spec.numeroTiro}º tiro com nota inválida (${rawNota}). Permitido de ${spec.notaMinima} a ${spec.notaMaxima}.`
              });
            }

            const rawTempoStatus = String(incoming?.tempoStatus || '').toUpperCase().trim();
            if (rawTempoStatus !== 'ABAIXO' && rawTempoStatus !== 'ACIMA') {
              await connection.rollback();
              connection.release();
              return res.status(400).json({
                error: `Informe se o ${spec.numeroTiro}º tiro ficou ABAIXO ou ACIMA do tempo (${spec.tempoSegundos}s).`
              });
            }

            const roundedShotNota = Math.round(parsedShotNota * 100) / 100;
            const tempoValido = rawTempoStatus === spec.tempoRegra;
            const pontuacaoComputada = tempoValido ? roundedShotNota : 0;
            totalComputado += pontuacaoComputada;

            evaluatedShots.push({
              numeroTiro: spec.numeroTiro,
              notaInformada: roundedShotNota,
              tempoStatus: rawTempoStatus,
              tempoValido,
              pontuacaoComputada
            });
          }

          const finalScore = Math.round(totalComputado * 100) / 100;
          setClauses.push('TIROS_LANCADOS_JSON = ?', 'NOTA_PROVA = ?', 'NOTA_POR_USER_ID = ?', 'NOTA_POR_NOME = ?');
          params.push(JSON.stringify(evaluatedShots), finalScore, actorUser.id, actorUser.name);

          if (minNota !== null) {
            setClauses.push('APROVADO = ?');
            params.push(finalScore >= minNota ? 1 : 0);
          } else {
            setClauses.push('APROVADO = NULL');
          }

          forcePresentBecauseGraded = true;
        } else if (item.notaProva !== undefined) {
          if (item.notaProva === null || item.notaProva === '') {
            setClauses.push(
              'NOTA_PROVA = NULL',
              'APROVADO = NULL',
              'TIROS_LANCADOS_JSON = NULL',
              'NOTA_POR_USER_ID = NULL',
              'NOTA_POR_NOME = NULL'
            );
          } else {
            if (isRecoverySessao && recoveryApprovedIds && recoveryApprovedIds.has(cleanAlunoId)) {
              await connection.rollback();
              connection.release();
              return res.status(403).json({
                error: 'Este aluno já foi aprovado na Prova de Tiro e não pode realizar a aula de recuperação.'
              });
            }
            const parsed = Number(String(item.notaProva).replace(',', '.'));
            if (!Number.isFinite(parsed) || parsed < 0 || parsed > maxNota) {
              await connection.rollback();
              connection.release();
              return res.status(400).json({
                error: `Nota inválida (${item.notaProva}). Informe um valor entre 0 e ${maxNota}.`
              });
            }
            const rounded = Math.round(parsed * 100) / 100;
            setClauses.push('NOTA_PROVA = ?', 'NOTA_POR_USER_ID = ?', 'NOTA_POR_NOME = ?');
            params.push(rounded, actorUser.id, actorUser.name);
            if (minNota !== null) {
              setClauses.push('APROVADO = ?');
              params.push(rounded >= minNota ? 1 : 0);
            } else {
              setClauses.push('APROVADO = NULL');
            }
            forcePresentBecauseGraded = true;
          }
        }

        if (forcePresentBecauseGraded) {
          setClauses.push('PRESENTE = 1', 'JUSTIFICATIVA_FALTA = NULL');
          if (!existingRow.PRESENCA_POR_USER_ID) {
            setClauses.push('PRESENCA_POR_USER_ID = ?', 'PRESENCA_POR_NOME = ?');
            params.push(actorUser.id, actorUser.name);
          }
        } else if (typeof item.presente === 'boolean') {
          setClauses.push('PRESENTE = ?', 'PRESENCA_POR_USER_ID = ?', 'PRESENCA_POR_NOME = ?');
          params.push(item.presente ? 1 : 0, actorUser.id, actorUser.name);
          if (item.presente && item.justificativaFalta === undefined) {
            setClauses.push('JUSTIFICATIVA_FALTA = NULL');
          }
        }

        if (!forcePresentBecauseGraded && item.justificativaFalta !== undefined) {
          const cleanJust = String(item.justificativaFalta || '').trim().slice(0, 300);
          setClauses.push('JUSTIFICATIVA_FALTA = ?');
          params.push(cleanJust || null);
          if (!existingRow.PRESENCA_POR_USER_ID && typeof item.presente !== 'boolean') {
            setClauses.push('PRESENCA_POR_USER_ID = ?', 'PRESENCA_POR_NOME = ?');
            params.push(actorUser.id, actorUser.name);
          }
        }

        if (item.observacao !== undefined) {
          const cleanObs = String(item.observacao || '').trim().slice(0, 300);
          setClauses.push('OBSERVACAO = ?');
          params.push(cleanObs || null);
        }

        if (setClauses.length === 0) continue;

        setClauses.push('VERSAO = COALESCE(VERSAO, 1) + 1', 'ATUALIZADO_POR_USER_ID = ?', 'ATUALIZADO_POR_NOME = ?');
        params.push(actorUser.id, actorUser.name, sessaoId, cleanAlunoId);

        await connection.query(
          `UPDATE GESTAO_CURSOS_AULA_ALUNOS
           SET ${setClauses.join(', ')}
           WHERE SESSAO_ID = ? AND ALUNO_ID = ?`,
          params
        );
      }

      const sessao = await loadHydratedSessao(connection, sessaoId);
      await connection.commit();
      connection.release();
      return res.json({ success: true, sessao });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em PATCH /gestao-cursos/aulas-sessoes/:sessaoId/alunos:', err);
      return res.status(500).json({ error: err.message || 'Erro ao atualizar frequência/notas dos alunos.' });
    }
  });

  apiRouter.post('/gestao-cursos/aulas-sessoes/:sessaoId/sincronizar-recuperacao', async (req: Request, res: Response) => {
    const pool = getPool();
    if (!pool) return res.status(503).json({ error: 'Banco de dados indisponível.' });
    await ensureGestaoCursosSchema(pool);

    const { sessaoId } = req.params;
    const { actor } = req.body || {};

    const actorUser = await fetchDbUser(pool, { id: actor?.id, masp: actor?.masp });
    if (!actorUser) {
      return res.status(401).json({ error: 'Usuário autenticado não encontrado.' });
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [sRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_AULA_SESSOES WHERE ID_SESSAO = ? FOR UPDATE',
        [sessaoId]
      );
      if (!sRows || sRows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Sessão de aula não encontrada.' });
      }
      const sessaoRow = sRows[0];
      const authorized = await isUserAuthorizedForLessonSession(connection, actorUser, sessaoRow);
      if (!authorized) {
        await connection.rollback();
        connection.release();
        return res.status(403).json({
          error: 'Apenas professores vinculados a esta aula (ou coordenação) podem sincronizar alunos.'
        });
      }
      if (String(sessaoRow.AVALIACAO_TIPO) !== 'RECUPERACAO') {
        await connection.rollback();
        connection.release();
        return res.status(400).json({ error: 'Sincronização de recuperação disponível apenas para aulas de Recuperação.' });
      }
      if (String(sessaoRow.STATUS_SESSAO) !== 'ABERTA') {
        await connection.rollback();
        connection.release();
        return res.status(409).json({ error: 'Esta aula já foi encerrada.' });
      }

      const recResult = await populateRecoveryStudentsInSession(
        connection,
        sessaoId,
        String(sessaoRow.CURSO_ID || ''),
        String(sessaoRow.TURMA_CODIGO || ''),
        String(sessaoRow.SIGLA_DISCIPLINA || '')
      );
      const sessao = await loadHydratedSessao(connection, sessaoId);
      await connection.commit();
      connection.release();
      return res.json({
        success: true,
        hasPriorExam: recResult.hasPriorExam,
        eligibleCount: recResult.eligibleCount,
        sessao
      });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/aulas-sessoes/:sessaoId/sincronizar-recuperacao:', err);
      return res.status(500).json({ error: err.message || 'Erro ao sincronizar alunos em recuperação.' });
    }
  });

  apiRouter.post('/gestao-cursos/aulas-sessoes/:sessaoId/encerrar', async (req: Request, res: Response) => {
    const pool = getPool();
    if (!pool) return res.status(503).json({ error: 'Banco de dados indisponível.' });
    await ensureGestaoCursosSchema(pool);

    const { sessaoId } = req.params;
    const { actor } = req.body || {};

    const actorUser = await fetchDbUser(pool, { id: actor?.id, masp: actor?.masp });
    if (!actorUser) {
      return res.status(401).json({ error: 'Usuário autenticado não encontrado.' });
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [sRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_AULA_SESSOES WHERE ID_SESSAO = ? FOR UPDATE',
        [sessaoId]
      );
      if (!sRows || sRows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Sessão de aula não encontrada.' });
      }
      const sessaoRow = sRows[0];
      const authorized = await isUserAuthorizedForLessonSession(connection, actorUser, sessaoRow);
      if (!authorized) {
        await connection.rollback();
        connection.release();
        return res.status(403).json({
          error: 'Apenas professores vinculados a esta aula (ou coordenação) podem encerrar a aula.'
        });
      }
      // PRIORIDADE MÁXIMA (LASTRO DE MATERIAIS, ARMAS E MUNIÇÕES):
      // A aula SÓ pode ser encerrada se todo o material, arma e munição vinculado tiver sido
      // devolvido ao Setor MEAF ou transferido mediante recibo eletrônico para outro professor.
      const sessaoDataIso = normalizeIsoDateOnly(sessaoRow.DATA_AULA);
      if (sessaoDataIso && sessaoRow.TURMA_CODIGO) {
        const checkParams: any[] = [sessaoDataIso, String(sessaoRow.TURMA_CODIGO), Number(sessaoRow.NUMERO_AULA || 1)];
        let checkWhere = `r.STATUS_REMESSA <> 'CANCELADA' AND r.DATA_AULA = ? AND r.TURMA_CODIGO = ? AND r.NUMERO_AULA = ?`;
        if (sessaoRow.CURSO_ID) {
          checkWhere += ` AND (r.CURSO_ID IS NULL OR r.CURSO_ID = '' OR r.CURSO_ID = ?)`;
          checkParams.push(String(sessaoRow.CURSO_ID));
        }
        if (sessaoRow.SIGLA_DISCIPLINA) {
          checkWhere += ` AND (r.SIGLA_DISCIPLINA IS NULL OR r.SIGLA_DISCIPLINA = '' OR UPPER(r.SIGLA_DISCIPLINA) = UPPER(?))`;
          checkParams.push(String(sessaoRow.SIGLA_DISCIPLINA));
        }
        const [lessonRems]: any = await connection.query(
          `SELECT r.ID_REMESSA, r.PROTOCOLO, r.STATUS_REMESSA, r.RECIBO_PENDENTE, r.DEVOLUCAO_ASSINADA_PROFESSOR_EM,
                  (SELECT COUNT(*) FROM GESTAO_CURSOS_REMESSAS c
                    WHERE c.REMESSA_ORIGEM_ID = r.ID_REMESSA AND c.STATUS_REMESSA <> 'CANCELADA') AS CHILD_HANDOVER_COUNT
           FROM GESTAO_CURSOS_REMESSAS r
           WHERE ${checkWhere}
           FOR UPDATE`,
          checkParams
        );

        const unreturnedRems = (lessonRems || []).filter((r: any) => {
          const st = String(r.STATUS_REMESSA || '');
          if (st === 'EM_AULA' || st === 'AULA_INICIADA' || st === 'AGUARDANDO_ASSINATURA_PROFESSOR') {
            return true;
          }
          if (st === 'AULA_ENCERRADA') {
            const hasHandover = Number(r.CHILD_HANDOVER_COUNT || 0) > 0;
            const hasReturnSign = Boolean(r.DEVOLUCAO_ASSINADA_PROFESSOR_EM);
            return !hasHandover && !hasReturnSign;
          }
          return false;
        });

        if (unreturnedRems.length > 0) {
          await connection.rollback();
          connection.release();
          return res.status(409).json({
            error:
              'A aula só pode ser fechada após devolver todo o material, arma e munição para o Setor MEAF ou transferir mediante recibo eletrônico para outro professor.',
            code: 'MATERIAL_NAO_DEVOLVIDO',
            unreturnedRemessaIds: unreturnedRems.map((r: any) => String(r.ID_REMESSA))
          });
        }

        const lessonRemIds = (lessonRems || []).map((r: any) => String(r.ID_REMESSA)).filter(Boolean);
        if (lessonRemIds.length > 0) {
          const [unreceiptedPanes]: any = await connection.query(
            `SELECT ID_PANE, NUMERO_SERIE_ARMA
             FROM GESTAO_CURSOS_PANES_ARMAS
             WHERE REMESSA_ID IN (${lessonRemIds.map(() => '?').join(',')})
               AND (RECIBO_PANE_REMESSA_ID IS NULL OR RECIBO_PANE_REMESSA_ID = '')
             LIMIT 5`,
            lessonRemIds
          );
          if ((unreceiptedPanes || []).length > 0) {
            await connection.rollback();
            connection.release();
            return res.status(409).json({
              error:
                'Existem armas registradas com PANE nesta aula que ainda não possuem guia/recibo separado destinado ao Setor MEAF. Conclua o encerramento gerando o recibo de manutenção.',
              code: 'PANE_SEM_RECIBO_MEAF'
            });
          }
        }
      }

      if (String(sessaoRow.STATUS_SESSAO) !== 'ENCERRADA') {
        await connection.query(
          `UPDATE GESTAO_CURSOS_AULA_SESSOES
           SET STATUS_SESSAO = 'ENCERRADA',
               ENCERRADA_EM = NOW(),
               ENCERRADA_POR_USER_ID = ?,
               ENCERRADA_POR_NOME = ?
           WHERE ID_SESSAO = ?`,
          [actorUser.id, actorUser.name, sessaoId]
        );
      }

      const sessao = await loadHydratedSessao(connection, sessaoId);
      await connection.commit();
      connection.release();

      await insertAuditLog(
        'Cursos',
        'Encerramento de Aula',
        `Professor ${actorUser.name} encerrou a Aula ${sessaoRow.NUMERO_AULA} (${sessaoRow.SIGLA_DISCIPLINA || 'CFTP'}) da Turma ${sessaoRow.TURMA_CODIGO}.`,
        actorUser,
        req.ip
      );

      return res.json({ success: true, sessao });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/aulas-sessoes/:sessaoId/encerrar:', err);
      return res.status(500).json({ error: err.message || 'Erro ao encerrar sessão de aula.' });
    }
  });

  apiRouter.patch('/gestao-cursos/aulas-sessoes/:sessaoId/professores', async (req: Request, res: Response) => {
    const pool = getPool();
    if (!pool) return res.status(503).json({ error: 'Banco de dados indisponível.' });
    await ensureGestaoCursosSchema(pool);

    const { sessaoId } = req.params;
    const {
      actor,
      professoresConfirmados,
      novoProfessorUserId,
      substituidoNome,
      professoresPrevistos
    } = req.body || {};

    const actorUser = await fetchDbUser(pool, { id: actor?.id, masp: actor?.masp });
    if (!actorUser) {
      return res.status(401).json({ error: 'Usuário autenticado não encontrado.' });
    }

    const normName = (v: unknown) =>
      String(v || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/\s+/g, ' ')
        .trim();

    const rawList: string[] = Array.isArray(professoresConfirmados)
      ? professoresConfirmados.map((n: unknown) => String(n || '').trim()).filter(Boolean)
      : String(professoresConfirmados || '')
          .split(',')
          .map((n) => n.trim())
          .filter(Boolean);

    // Deduplica mantendo ordem
    const dedupList: string[] = [];
    const seenNorm = new Set<string>();
    for (const nome of rawList) {
      const k = normName(nome);
      if (!k || seenNorm.has(k)) continue;
      seenNorm.add(k);
      dedupList.push(nome);
    }

    // Regra obrigatória: o usuário logado NÃO pode ser substituído nem removido da lista de professores presentes
    const actorNameNorm = normName(actorUser.name);
    if (!actorNameNorm || !seenNorm.has(actorNameNorm)) {
      return res.status(400).json({
        error: 'O usuário logado não pode ser substituído ou removido dos professores presentes.'
      });
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [sRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_AULA_SESSOES WHERE ID_SESSAO = ? FOR UPDATE',
        [sessaoId]
      );
      if (!sRows || sRows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Sessão de aula não encontrada.' });
      }
      const sessaoRow = sRows[0];
      if (String(sessaoRow.STATUS_SESSAO) !== 'ABERTA') {
        await connection.rollback();
        connection.release();
        return res.status(400).json({ error: 'Esta aula já foi encerrada.' });
      }

      const authorized = await isUserAuthorizedForLessonSession(connection, actorUser, sessaoRow);
      if (!authorized) {
        await connection.rollback();
        connection.release();
        return res.status(403).json({
          error: 'Apenas professores vinculados a esta aula podem atualizar os professores presentes.'
        });
      }

      let validatedNewProf: { id: string; name: string; masp: string } | null = null;
      // Se um novo professor foi selecionado para substituição/adição, valida no banco se é professor da academia vinculado à matéria
      if (novoProfessorUserId) {
        const [uRows]: any = await connection.query(
          `SELECT ID_USUARIOS as id, NOME_USUARIOS as name, MASP_USUARIOS as masp, EH_PROFESSOR_USUARIOS as isTeacher, DISCIPLINA_PROFESSOR_USUARIOS as teacherSubject
           FROM USUARIOS WHERE ID_USUARIOS = ? LIMIT 1`,
          [String(novoProfessorUserId).trim()]
        );
        if (!uRows || uRows.length === 0) {
          await connection.rollback();
          connection.release();
          return res.status(400).json({ error: 'Professor substituto não encontrado no sistema.' });
        }
        const subUser = uRows[0];
        if (!subUser.isTeacher) {
          await connection.rollback();
          connection.release();
          return res.status(400).json({
            error: `${subUser.name} não está cadastrado como professor da academia.`
          });
        }
        const targetSubj =
          normalizeSubjectCodeServer(actorUser.teacherSubject) ||
          normalizeSubjectCodeServer(sessaoRow.SIGLA_DISCIPLINA);
        const teacherSubj = normalizeSubjectCodeServer(subUser.teacherSubject);
        if (targetSubj && teacherSubj !== targetSubj) {
          await connection.rollback();
          connection.release();
          return res.status(400).json({
            error: `${subUser.name} não está vinculado à matéria ${targetSubj}.`
          });
        }
        validatedNewProf = {
          id: String(subUser.id),
          name: String(subUser.name),
          masp: String(subUser.masp || '')
        };
      }

      const previousConfirmedArr = String(sessaoRow.PROFESSORES_CONFIRMADOS || '')
        .split(/[,;]+/)
        .map((s: string) => s.trim())
        .filter(Boolean);
      const baselinePrevArr = Array.isArray(professoresPrevistos) && professoresPrevistos.length > 0
        ? professoresPrevistos.map((n: unknown) => String(n || '').trim()).filter(Boolean)
        : previousConfirmedArr;

      const joinedProfs = dedupList.join(', ').slice(0, 490);
      await connection.query(
        `UPDATE GESTAO_CURSOS_AULA_SESSOES
         SET PROFESSORES_CONFIRMADOS = ?
         WHERE ID_SESSAO = ?`,
        [joinedProfs, sessaoId]
      );

      // Sincroniza também nas remessas ativas da mesma aula (NUNCA altera a equipe!)
      const sessaoDataIso = normalizeIsoDateOnly(sessaoRow.DATA_AULA);
      if (sessaoDataIso && sessaoRow.TURMA_CODIGO) {
        const remParams: any[] = [joinedProfs, sessaoDataIso, String(sessaoRow.TURMA_CODIGO), Number(sessaoRow.NUMERO_AULA || 1)];
        let remWhere = `STATUS_REMESSA IN ('AGUARDANDO_ASSINATURA_PROFESSOR', 'EM_AULA', 'AULA_INICIADA') AND DATA_AULA = ? AND TURMA_CODIGO = ? AND NUMERO_AULA = ?`;
        if (sessaoRow.CURSO_ID) {
          remWhere += ` AND (CURSO_ID IS NULL OR CURSO_ID = '' OR CURSO_ID = ?)`;
          remParams.push(String(sessaoRow.CURSO_ID));
        }
        await connection.query(
          `UPDATE GESTAO_CURSOS_REMESSAS SET PROFESSORES_CONFIRMADOS = ? WHERE ${remWhere}`,
          remParams
        );
      }

      // Registra automaticamente no Histórico de Permutas qualquer troca pontual de professor desta aula
      await recordLessonTeacherSwapsInPermutas(connection, {
        aulaChave: String(sessaoRow.AULA_CHAVE),
        cursoId: sessaoRow.CURSO_ID ? String(sessaoRow.CURSO_ID) : null,
        cursoNome: sessaoRow.CURSO_NOME ? String(sessaoRow.CURSO_NOME) : null,
        turmaId: sessaoRow.TURMA_ID ? String(sessaoRow.TURMA_ID) : null,
        turmaCodigo: String(sessaoRow.TURMA_CODIGO),
        siglaDisciplina: sessaoRow.SIGLA_DISCIPLINA ? String(sessaoRow.SIGLA_DISCIPLINA) : null,
        numeroAula: Number(sessaoRow.NUMERO_AULA || 1),
        dataAula: sessaoDataIso,
        horarioInicio: sessaoRow.HORARIO_INICIO ? String(sessaoRow.HORARIO_INICIO) : null,
        horarioFim: sessaoRow.HORARIO_FIM ? String(sessaoRow.HORARIO_FIM) : null,
        salaAula: sessaoRow.SALA_AULA ? String(sessaoRow.SALA_AULA) : null,
        actorUser,
        previousNames: baselinePrevArr,
        confirmedNames: dedupList,
        explicitRemovedName: substituidoNome ? String(substituidoNome).trim() : null,
        explicitAddedUser: validatedNewProf
      });

      const sessao = await loadHydratedSessao(connection, sessaoId);
      await connection.commit();
      connection.release();

      await insertAuditLog(
        'Cursos',
        'Professores Presentes',
        `Professor ${actorUser.name} atualizou os professores presentes da Aula ${sessaoRow.NUMERO_AULA} (${sessaoRow.SIGLA_DISCIPLINA || 'CFTP'}) da Turma ${sessaoRow.TURMA_CODIGO}: ${joinedProfs}`,
        actorUser,
        req.ip
      );

      return res.json({ success: true, sessao });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em PATCH /gestao-cursos/aulas-sessoes/:sessaoId/professores:', err);
      return res.status(500).json({ error: err.message || 'Erro ao atualizar professores presentes.' });
    }
  });

  // =========================================================================
  // PERMUTAS E TROCAS DE PROFESSORES DE AULA
  // =========================================================================

  apiRouter.get('/gestao-cursos/permutas', async (_req: Request, res: Response) => {
    const pool = getPool();
    if (!pool) return res.status(503).json({ error: 'Banco de dados indisponível.' });
    await ensureGestaoCursosSchema(pool);

    try {
      await processIntempestivePermutas(pool);
      const [rows]: any = await pool.query(
        'SELECT * FROM GESTAO_CURSOS_PERMUTAS ORDER BY CRIADO_EM DESC, DATA_AULA DESC'
      );
      return res.json((rows || []).map(hydratePermutaRow));
    } catch (err: any) {
      console.error('Erro em GET /gestao-cursos/permutas:', err);
      return res.status(500).json({ error: err.message || 'Erro ao carregar permutas de aulas.' });
    }
  });

  // Helper server-side para verificar se um professor substituto já está na mesma aula
  // ou em outra aula no mesmo horário (CFTP, Curso Itinerante ou Permutas ativas)
  const parseTimeToMinutesServer = (raw?: string | null): number | null => {
    const m = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})/);
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  };

  const resolveSlotTimesServer = (rawHorario?: string | null): { start: string; end: string; slotId: string } => {
    const t = String(rawHorario || '').toLowerCase().replace(/\s+/g, '');
    if (t.includes('08:00') || t.includes('08h') || t === 'slot1' || t.includes('1º')) {
      return { start: '08:00', end: '09:40', slotId: 'slot1' };
    }
    if (t.includes('10:00') || t.includes('10h') || t === 'slot2' || t.includes('2º')) {
      return { start: '10:00', end: '11:40', slotId: 'slot2' };
    }
    if (t.includes('13:30') || t.includes('13h') || t === 'slot3' || t.includes('3º')) {
      return { start: '13:30', end: '15:10', slotId: 'slot3' };
    }
    if (t.includes('15:30') || t.includes('15h') || t === 'slot4' || t.includes('4º')) {
      return { start: '15:30', end: '17:10', slotId: 'slot4' };
    }
    const rangeMatch = String(rawHorario || '').match(/(\d{1,2}:\d{2})\s*[-–aAà]\s*(\d{1,2}:\d{2})/);
    if (rangeMatch) {
      return { start: rangeMatch[1].padStart(5, '0'), end: rangeMatch[2].padStart(5, '0'), slotId: 'custom' };
    }
    return { start: '08:00', end: '09:40', slotId: 'slot1' };
  };

  const timeRangesOverlapServer = (
    startA?: string | null,
    endA?: string | null,
    startB?: string | null,
    endB?: string | null,
    slotA?: string | null,
    slotB?: string | null
  ): boolean => {
    const sA = parseTimeToMinutesServer(startA);
    const eA = parseTimeToMinutesServer(endA);
    const sB = parseTimeToMinutesServer(startB);
    const eB = parseTimeToMinutesServer(endB);
    if (sA !== null && eA !== null && sB !== null && eB !== null) {
      return sA < eB && sB < eA;
    }
    if (sA !== null && sB !== null) {
      return Math.abs(sA - sB) < 90;
    }
    if (slotA && slotB) {
      return String(slotA).toLowerCase() === String(slotB).toLowerCase();
    }
    return true;
  };

  const normNameServer = (v?: string | null): string =>
    String(v || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/\s+/g, ' ')
      .trim();

  const normTurmaKeyServer = (v?: string | null): string =>
    String(v || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');

  const checkSubstituteLessonConflicts = async (
    connection: any,
    subUser: VerifiedDbUser,
    target: {
      aulaChave: string;
      dataAula: string;
      horarioInicio?: string | null;
      horarioFim?: string | null;
      slotId?: string | null;
      cursoId?: string | null;
      turmaCodigo?: string | null;
      siglaDisciplina?: string | null;
    },
    excludePermutaId?: string | null
  ): Promise<{ conflict: 'SAME_LESSON' | 'SAME_TIME' | null; message?: string }> => {
    const subId = String(subUser.id || '').trim();
    const subNorm = normNameServer(subUser.name);
    const matchesSub = (uid?: string | null, nome?: string | null): boolean => {
      if (uid && String(uid).trim() === subId) return true;
      if (nome && subNorm && normNameServer(nome) === subNorm) return true;
      return false;
    };

    const targetStart = target.horarioInicio || (target.slotId ? resolveSlotTimesServer(target.slotId).start : null);
    const targetEnd = target.horarioFim || (target.slotId ? resolveSlotTimesServer(target.slotId).end : null);

    // 1) Carregar permutas ativas/deferidas nesta data para considerar trocas efetivadas e reservas pendentes
    const [dayPermutas]: any = await connection.query(
      `SELECT ID_PERMUTA, AULA_CHAVE, STATUS_PERMUTA, DATA_AULA, SLOT_ID, HORARIO_INICIO, HORARIO_FIM,
              SOLICITANTE_USER_ID, SOLICITANTE_NOME, SUBSTITUTO_USER_ID, SUBSTITUTO_NOME, TURMA_CODIGO, NUMERO_AULA
       FROM GESTAO_CURSOS_PERMUTAS
       WHERE DATA_AULA = ? AND STATUS_PERMUTA IN ('PENDENTE', 'DEFERIDA')`,
      [target.dataAula]
    );

    const activeDayPermutas = (dayPermutas || []).filter(
      (p: any) => !excludePermutaId || String(p.ID_PERMUTA) !== String(excludePermutaId)
    );

    // 1A) Verificar se o substituto já assumiu (ou tem permuta pendente para assumir) a MESMA aula ou OUTRA aula no mesmo horário
    for (const p of activeDayPermutas) {
      if (matchesSub(p.SUBSTITUTO_USER_ID, p.SUBSTITUTO_NOME)) {
        if (String(p.AULA_CHAVE) === target.aulaChave) {
          return {
            conflict: 'SAME_LESSON',
            message: `${subUser.name} está na mesma aula.`
          };
        }
        if (
          timeRangesOverlapServer(
            targetStart,
            targetEnd,
            p.HORARIO_INICIO,
            p.HORARIO_FIM,
            target.slotId,
            p.SLOT_ID
          )
        ) {
          return {
            conflict: 'SAME_TIME',
            message: `${subUser.name} está em outra aula no mesmo horário (Turma ${p.TURMA_CODIGO}, Aula ${p.NUMERO_AULA}).`
          };
        }
      }
    }

    // Set de aulaChaves que o subUser JÁ cedeu via permuta DEFERIDA (não está mais naquela aula)
    const cededBySubKeys = new Set<string>();
    for (const p of activeDayPermutas) {
      if (String(p.STATUS_PERMUTA) === 'DEFERIDA' && matchesSub(p.SOLICITANTE_USER_ID, p.SOLICITANTE_NOME)) {
        cededBySubKeys.add(String(p.AULA_CHAVE));
      }
    }

    // 2) Verificar todas as aulas CFTP nesta data via CURSOS_ACADEMIA + HORARIO_MODULO_CFTP + DESIGNACAO + EQUIPE
    try {
      const [cftpCourses]: any = await connection.query(
        `SELECT ID_CURSOS_ACADEMIA, HORARIO_MODULO_CURSOS_ACADEMIA
         FROM CURSOS_ACADEMIA
         WHERE TIPO_CURSOS_ACADEMIA = 'Formação'`
      );
      const [desigsRows]: any = await connection.query(
        `SELECT d.CURSO_ID_DESIGNACAO_EQUIPE_CFTP AS CURSO_ID, d.TURMA, d.MATERIA,
                d.PRIMEIRA_AULA, d.ULTIMA_AULA, d.PRIMEIRA_AULA_TURMA, d.ULTIMA_AULA_TURMA,
                e.EQUIPE_01, e.EQUIPE_02, e.EQUIPE_03, e.EQUIPE_04, e.EQUIPE_05, e.EQUIPE_06,
                e.EQUIPE_01_ID, e.EQUIPE_02_ID, e.EQUIPE_03_ID, e.EQUIPE_04_ID, e.EQUIPE_05_ID, e.EQUIPE_06_ID
         FROM DESIGNACAO_EQUIPE_TURMA_CFTP d
         JOIN EQUIPE_PROFESSORES_CURSO_FORMACAO e ON e.ID_EQUIPE_PROFESSORES_CFTP = d.EQUIPE_ID`
      );
      const [hmcRows]: any = await connection.query(
        `SELECT CURSO_ID_HORARIO_MODULO_CFTP AS CURSO_ID, DATA_HORARIO_MODULO_CFTP AS DATA_VAL,
                HORARIO_HORARIO_MODULO_CFTP AS HORARIO_VAL, TURMA_HORARIO_MODULO_CFTP AS TURMA_VAL,
                SIGLA_HORARIO_MODULO_CFTP AS SIGLA_VAL, DISCIPLINA_HORARIO_MODULO_CFTP AS DISC_VAL
         FROM HORARIO_MODULO_CFTP`
      );

      const hmcByCourse = new Map<string, any[]>();
      for (const r of hmcRows || []) {
        const cid = String(r.CURSO_ID || '');
        if (!hmcByCourse.has(cid)) hmcByCourse.set(cid, []);
        hmcByCourse.get(cid)!.push({
          data: r.DATA_VAL,
          horario: r.HORARIO_VAL,
          turma: r.TURMA_VAL,
          sigla: r.SIGLA_VAL,
          disciplina: r.DISC_VAL
        });
      }

      const targetTurmaKey = normTurmaKeyServer(target.turmaCodigo);
      const targetSigla = normalizeSubjectCodeServer(target.siglaDisciplina);

      for (const course of cftpCourses || []) {
        const cid = String(course.ID_CURSOS_ACADEMIA || '');
        let sched = hmcByCourse.get(cid) || [];
        if (sched.length === 0 && course.HORARIO_MODULO_CURSOS_ACADEMIA) {
          sched = safeJsonParse<any[]>(course.HORARIO_MODULO_CURSOS_ACADEMIA, []);
        }
        if (!Array.isArray(sched) || sched.length === 0) continue;

        const courseDesigs = (desigsRows || []).filter((d: any) => String(d.CURSO_ID) === cid);

        for (const row of sched) {
          const iso = normalizeIsoDateOnly(row.data);
          if (iso !== target.dataAula) continue;

          const rowTurma = String(row.turma || '').trim();
          const rowTurmaKey = normTurmaKeyServer(rowTurma);
          const rowSigla = normalizeSubjectCodeServer(row.sigla || row.disciplina || '');
          if (!rowTurmaKey || !rowSigla) continue;

          const slotTimes = resolveSlotTimesServer(row.horario);

          const matchingDesig = courseDesigs.find((d: any) => {
            if (normTurmaKeyServer(d.TURMA) !== rowTurmaKey) return false;
            if (normalizeSubjectCodeServer(d.MATERIA) !== rowSigla) return false;
            const p1 = normalizeIsoDateOnly(d.PRIMEIRA_AULA || d.PRIMEIRA_AULA_TURMA);
            const p2 = normalizeIsoDateOnly(d.ULTIMA_AULA || d.ULTIMA_AULA_TURMA);
            if (p1 && iso < p1) return false;
            if (p2 && iso > p2) return false;
            return true;
          });
          if (!matchingDesig) continue;

          const subInTeam =
            matchesSub(matchingDesig.EQUIPE_01_ID, matchingDesig.EQUIPE_01) ||
            matchesSub(matchingDesig.EQUIPE_02_ID, matchingDesig.EQUIPE_02) ||
            matchesSub(matchingDesig.EQUIPE_03_ID, matchingDesig.EQUIPE_03) ||
            matchesSub(matchingDesig.EQUIPE_04_ID, matchingDesig.EQUIPE_04) ||
            matchesSub(matchingDesig.EQUIPE_05_ID, matchingDesig.EQUIPE_05) ||
            matchesSub(matchingDesig.EQUIPE_06_ID, matchingDesig.EQUIPE_06);

          if (!subInTeam) continue;

          // Checar se o subUser já cedeu esta aula específica via permuta DEFERIDA
          const rowKeyPrefix = `${cid}::${rowTurmaKey}::${rowSigla}::${iso}::${slotTimes.slotId}::`;
          let cededThisRow = false;
          cededBySubKeys.forEach((ck) => {
            if (ck.startsWith(rowKeyPrefix)) cededThisRow = true;
          });
          if (cededThisRow) continue;

          const isSameLesson =
            target.aulaChave.startsWith(rowKeyPrefix) ||
            ((!target.cursoId || cid === String(target.cursoId)) &&
              rowTurmaKey === targetTurmaKey &&
              (!targetSigla || rowSigla === targetSigla) &&
              timeRangesOverlapServer(
                targetStart,
                targetEnd,
                slotTimes.start,
                slotTimes.end,
                target.slotId,
                slotTimes.slotId
              ));

          if (isSameLesson) {
            return {
              conflict: 'SAME_LESSON',
              message: `${subUser.name} está na mesma aula.`
            };
          }

          if (
            timeRangesOverlapServer(
              targetStart,
              targetEnd,
              slotTimes.start,
              slotTimes.end,
              target.slotId,
              slotTimes.slotId
            )
          ) {
            return {
              conflict: 'SAME_TIME',
              message: `${subUser.name} está em outra aula no mesmo horário (Turma ${rowTurma}, ${slotTimes.start}–${slotTimes.end}).`
            };
          }
        }
      }
    } catch (cftpCheckErr) {
      console.warn('[permutas] Aviso ao verificar conflitos CFTP:', cftpCheckErr);
    }

    // 3) Verificar aulas de Cursos Itinerantes (TURMAS_CURSO + CURSOS_ACADEMIA) nesta data
    try {
      const [itinRows]: any = await connection.query(
        `SELECT tc.ID_TURMAS_CURSO, tc.CURSO_ID_TURMAS_CURSO, tc.NOME_CURSO_TURMAS_CURSO,
                tc.CODIGO_TURMAS_CURSO, tc.NUMERO_TURMA_TURMAS_CURSO,
                tc.IDS_PROFESSORES_TURMAS_CURSO, tc.PROFESSORES_IDS_TURMAS_CURSO, tc.NOME_PROFESSOR_TURMAS_CURSO,
                tc.PRIMEIRA_DATA_AULA_TURMAS_CURSO, tc.ULTIMA_DATA_AULA_TURMAS_CURSO,
                tc.DATA_PRIMEIRA_AULA_TURMAS_CURSO, tc.DATA_ULTIMA_AULA_TURMAS_CURSO,
                ca.DATAS_CURSOS_ACADEMIA, ca.DATA_INICIO_CURSOS_ACADEMIA, ca.DATA_FIM_CURSOS_ACADEMIA
         FROM TURMAS_CURSO tc
         LEFT JOIN CURSOS_ACADEMIA ca ON ca.ID_CURSOS_ACADEMIA = tc.CURSO_ID_TURMAS_CURSO`
      );

      for (const tc of itinRows || []) {
        const idsA = safeJsonParse<string[]>(tc.IDS_PROFESSORES_TURMAS_CURSO, []);
        const idsB = safeJsonParse<string[]>(tc.PROFESSORES_IDS_TURMAS_CURSO, []);
        const allTIds = [...(Array.isArray(idsA) ? idsA : []), ...(Array.isArray(idsB) ? idsB : [])].map(String);
        const subInItin =
          allTIds.includes(subId) || matchesSub(null, tc.NOME_PROFESSOR_TURMAS_CURSO);
        if (!subInItin) continue;

        const explicitDates = safeJsonParse<string[]>(tc.DATAS_CURSOS_ACADEMIA, [])
          .map((d) => normalizeIsoDateOnly(d))
          .filter(Boolean);
        const d1 = normalizeIsoDateOnly(
          tc.PRIMEIRA_DATA_AULA_TURMAS_CURSO ||
            tc.DATA_PRIMEIRA_AULA_TURMAS_CURSO ||
            tc.DATA_INICIO_CURSOS_ACADEMIA
        );
        const d2 = normalizeIsoDateOnly(
          tc.ULTIMA_DATA_AULA_TURMAS_CURSO ||
            tc.DATA_ULTIMA_AULA_TURMAS_CURSO ||
            tc.DATA_FIM_CURSOS_ACADEMIA
        );

        const activeOnDate =
          explicitDates.length > 0
            ? explicitDates.includes(target.dataAula)
            : Boolean(d1 && d2 && target.dataAula >= d1 && target.dataAula <= d2);
        if (!activeOnDate) continue;

        const itinKeyPrefix = `ITIN::${tc.CURSO_ID_TURMAS_CURSO || ''}::${tc.ID_TURMAS_CURSO}::`;
        let cededItin = false;
        cededBySubKeys.forEach((ck) => {
          if (ck.startsWith(itinKeyPrefix) && ck.includes(`::${target.dataAula}::`)) cededItin = true;
        });
        if (cededItin) continue;

        if (target.aulaChave.startsWith(itinKeyPrefix)) {
          return {
            conflict: 'SAME_LESSON',
            message: `${subUser.name} está na mesma aula.`
          };
        }
        if (timeRangesOverlapServer(targetStart, targetEnd, '08:00', '17:00', target.slotId, 'slot1')) {
          return {
            conflict: 'SAME_TIME',
            message: `${subUser.name} está em outra aula no mesmo horário (${tc.NOME_CURSO_TURMAS_CURSO || 'Curso Itinerante'}).`
          };
        }
      }
    } catch (itinCheckErr) {
      console.warn('[permutas] Aviso ao verificar conflitos Curso Itinerante:', itinCheckErr);
    }

    return { conflict: null };
  };

  apiRouter.post('/gestao-cursos/permutas', async (req: Request, res: Response) => {
    let connection: any = null;
    try {
      const pool = getPool();
      if (!pool) return res.status(503).json({ error: 'Banco de dados indisponível.' });
      await ensureGestaoCursosSchema(pool);

      const {
        actor,
        password,
        substitutoUserId,
        tipoCurso,
        departamentoId,
        departamentoNome,
        periodoAula,
        postoSolicitante,
        modoSubstituicao01,
        professor02PromovidoUserId,
        professor02PromovidoNome,
        postoSubstituto,
        cursoId,
        cursoNome,
        cursoModulo,
        cursoAno,
        turmaId,
        turmaCodigo,
        siglaDisciplina,
        disciplinaNome,
        numeroAula,
        dataAula,
        slotId,
        horarioInicio,
        horarioFim,
        salaAula,
        aulaChave,
        motivo
      } = req.body || {};

      const actorUser = await fetchDbUser(pool, { id: actor?.id, masp: actor?.masp });
      if (!actorUser) {
        return res.status(401).json({ error: 'Usuário solicitante não encontrado.' });
      }

      if (!checkUserPassword(actorUser, String(password || ''), hashPassword)) {
        return res.status(401).json({ error: 'Senha eletrônica incorreta. Confirme sua senha para solicitar a permuta.' });
      }

      const cleanSubId = String(substitutoUserId || '').trim();
      if (!cleanSubId) {
        return res.status(400).json({ error: 'Selecione o professor substituto que assumirá a aula.' });
      }
      if (cleanSubId === actorUser.id) {
        return res.status(400).json({ error: 'Você não pode solicitar permuta consigo mesmo.' });
      }

      const subUser = await fetchDbUser(pool, { id: cleanSubId });
      if (!subUser) {
        return res.status(404).json({ error: 'Professor substituto não encontrado no sistema.' });
      }
      if (!subUser.isTeacher) {
        return res.status(400).json({ error: `${subUser.name} não está cadastrado como professor da academia de polícia.` });
      }

      const requesterSubj =
        normalizeSubjectCodeServer(actorUser.teacherSubject) || normalizeSubjectCodeServer(siglaDisciplina);
      const subSubj = normalizeSubjectCodeServer(subUser.teacherSubject);
      if (requesterSubj && subSubj !== requesterSubj) {
        return res.status(400).json({
          error: `${subUser.name} não está vinculado à matéria ${requesterSubj} do professor solicitante.`
        });
      }

      // Validação da hierarquia numérica de professores (01, 02, 03, 04)
      const cleanPostoSolicitante = normalizeTeacherLevelGc(postoSolicitante || actorUser.teacherLevel || '03');
      let cleanModo01: 'SUBSTITUIR_01' | 'PROMOVER_02' | null = null;
      let cleanProf02Id: string | null = null;
      let cleanProf02Nome: string | null = null;
      let requiredPostForSub: '01' | '02' | '03' | '04' = cleanPostoSolicitante;

      if (cleanPostoSolicitante === '01') {
        cleanModo01 = modoSubstituicao01 === 'PROMOVER_02' ? 'PROMOVER_02' : 'SUBSTITUIR_01';
        if (cleanModo01 === 'PROMOVER_02') {
          cleanProf02Nome = String(professor02PromovidoNome || '').trim().slice(0, 255) || null;
          cleanProf02Id = professor02PromovidoUserId ? String(professor02PromovidoUserId).trim().slice(0, 64) : null;
          if (!cleanProf02Nome) {
            return res.status(400).json({
              error: 'Informe qual professor 02 da aula assumirá como 01 para liberar a vaga de 02.'
            });
          }
          requiredPostForSub = '02';
        } else {
          requiredPostForSub = '01';
        }
      } else if (postoSubstituto) {
        requiredPostForSub = normalizeTeacherLevelGc(postoSubstituto);
      }

      if (!canLevelAssumePostGc(subUser.teacherLevel, requiredPostForSub)) {
        return res.status(400).json({
          error: `O professor ${subUser.name} possui numérica ${subUser.teacherLevel} e não pode assumir o posto ${requiredPostForSub}. Regra: 01 assume 01–04; 02 assume 02–04; 03 assume 03–04; 04 assume 04.`
        });
      }

      const cleanTipoCurso: 'FORMACAO' | 'ITINERANTE' =
        String(tipoCurso || '').trim().toUpperCase() === 'ITINERANTE' ? 'ITINERANTE' : 'FORMACAO';
      const cleanDataAula = normalizeIsoDateOnly(dataAula);
      const cleanTurmaCodigo = String(turmaCodigo || '').trim().slice(0, 128);
      const cleanNumAula = Math.max(1, Math.trunc(Number(numeroAula || 1)));
      const cleanSigla = String(siglaDisciplina || requesterSubj || '').trim().slice(0, 64);
      const cleanAulaChave = String(aulaChave || '').trim().slice(0, 255);
      const cleanHorarioInicio = horarioInicio ? String(horarioInicio).trim().slice(0, 16) : null;
      const cleanHorarioFim = horarioFim ? String(horarioFim).trim().slice(0, 16) : null;
      const cleanPeriodo = derivePeriodoAulaServer(cleanHorarioInicio, periodoAula);

      if (!cleanDataAula || !cleanTurmaCodigo || !cleanAulaChave) {
        return res.status(400).json({ error: 'Dados obrigatórios da aula ausentes para solicitação de permuta.' });
      }

      // Impedir permuta em aulas que já começaram ou foram encerradas (horário de Brasília)
      const nowBr = getBrazilNowDateTimeKey();
      const todayBr = nowBr.slice(0, 10);
      if (cleanDataAula < todayBr) {
        return res.status(400).json({ error: 'Não é possível solicitar permuta para uma aula cuja data já passou.' });
      }
      if (cleanHorarioInicio) {
        const hMatch = cleanHorarioInicio.match(/^(\d{1,2}):(\d{2})/);
        if (hMatch) {
          const lessonStartKey = `${cleanDataAula} ${hMatch[1].padStart(2, '0')}:${hMatch[2]}`;
          if (lessonStartKey <= nowBr) {
            return res.status(400).json({ error: 'Esta aula já iniciou e não aceita novas solicitações de permuta.' });
          }
        }
      }

      const [closedSess]: any = await pool.query(
        `SELECT STATUS_SESSAO FROM GESTAO_CURSOS_AULA_SESSOES WHERE AULA_CHAVE = ? AND STATUS_SESSAO = 'ENCERRADA' LIMIT 1`,
        [cleanAulaChave]
      );
      if (closedSess && closedSess.length > 0) {
        return res.status(400).json({ error: 'Esta aula já foi encerrada e não aceita solicitações de permuta.' });
      }

      connection = await pool.getConnection();
      await connection.beginTransaction();

      // Impede permuta com professor que já está na mesma aula OU em outra aula no mesmo horário
      const conflictCheck = await checkSubstituteLessonConflicts(connection, subUser, {
        aulaChave: cleanAulaChave,
        dataAula: cleanDataAula,
        horarioInicio: cleanHorarioInicio,
        horarioFim: cleanHorarioFim,
        slotId: slotId ? String(slotId).trim() : null,
        cursoId: cursoId ? String(cursoId).trim() : null,
        turmaCodigo: cleanTurmaCodigo,
        siglaDisciplina: cleanSigla
      });
      if (conflictCheck.conflict) {
        await connection.rollback();
        connection.release();
        connection = null;
        return res.status(409).json({
          error:
            conflictCheck.message ||
            (conflictCheck.conflict === 'SAME_LESSON'
              ? `${subUser.name} está na mesma aula.`
              : `${subUser.name} está em outra aula no mesmo horário.`),
          code: conflictCheck.conflict === 'SAME_LESSON' ? 'MESMA_AULA' : 'MESMO_HORARIO'
        });
      }

      // Impede permuta duplicada pendente ou devolvida do mesmo solicitante na mesma aula
      const [dupRows]: any = await connection.query(
        `SELECT ID_PERMUTA, PROTOCOLO FROM GESTAO_CURSOS_PERMUTAS
         WHERE AULA_CHAVE = ? AND SOLICITANTE_USER_ID = ? AND STATUS_PERMUTA IN ('PENDENTE', 'DEVOLVIDA_CORRECAO')
         FOR UPDATE`,
        [cleanAulaChave, actorUser.id]
      );
      if (dupRows && dupRows.length > 0) {
        await connection.rollback();
        connection.release();
        connection = null;
        return res.status(409).json({
          error: `Já existe uma solicitação de permuta em aberto (${dupRows[0].PROTOCOLO}) para você nesta aula.`
        });
      }

      const { modulo, ano, cursoNomeResolved } = await resolveCourseModuloAndAno(
        connection,
        cursoId ? String(cursoId).trim() : null,
        cursoNome ? String(cursoNome).trim() : null,
        cleanDataAula,
        cursoModulo ? String(cursoModulo).trim() : null,
        cursoAno
      );

      const idPermuta = `gcp-${crypto.randomUUID()}`;
      const protocolo = `PRM-${new Date().getFullYear()}-${String(Math.floor(100000 + Math.random() * 900000))}`;
      const nowIso = new Date().toISOString();
      const solicitanteHash = makeSignatureHash(
        protocolo,
        actorUser.id,
        actorUser.masp || '',
        'PERMUTA_SOLICITANTE',
        nowIso
      );

      await connection.query(
        `INSERT INTO GESTAO_CURSOS_PERMUTAS (
          ID_PERMUTA, PROTOCOLO, TIPO_PERMUTA, TIPO_CURSO, STATUS_PERMUTA,
          CURSO_ID, CURSO_NOME, CURSO_MODULO, CURSO_ANO,
          DEPARTAMENTO_ID, DEPARTAMENTO_NOME,
          TURMA_ID, TURMA_CODIGO, SIGLA_DISCIPLINA, DISCIPLINA_NOME,
          NUMERO_AULA, DATA_AULA, SLOT_ID, HORARIO_INICIO, HORARIO_FIM, PERIODO_AULA, SALA_AULA, AULA_CHAVE,
          SOLICITANTE_USER_ID, SOLICITANTE_NOME, SOLICITANTE_MASP,
          POSTO_SOLICITANTE, MODO_SUBSTITUICAO_01, PROFESSOR_02_PROMOVIDO_USER_ID, PROFESSOR_02_PROMOVIDO_NOME,
          SUBSTITUTO_USER_ID, SUBSTITUTO_NOME, SUBSTITUTO_MASP, POSTO_SUBSTITUTO,
          MOTIVO, ASSINATURA_SOLICITANTE_HASH, ASSINATURA_SOLICITANTE_EM
        ) VALUES (?, ?, 'PERMUTA', ?, 'PENDENTE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
        [
          idPermuta,
          protocolo,
          cleanTipoCurso,
          cursoId ? String(cursoId).trim().slice(0, 64) : null,
          cursoNomeResolved ? cursoNomeResolved.slice(0, 255) : cursoNome ? String(cursoNome).trim().slice(0, 255) : null,
          modulo ? modulo.slice(0, 128) : null,
          ano || null,
          departamentoId ? String(departamentoId).trim().slice(0, 64) : null,
          departamentoNome ? String(departamentoNome).trim().slice(0, 255) : null,
          turmaId ? String(turmaId).trim().slice(0, 64) : null,
          cleanTurmaCodigo,
          cleanSigla || null,
          disciplinaNome ? String(disciplinaNome).trim().slice(0, 255) : cleanSigla || null,
          cleanNumAula,
          cleanDataAula,
          slotId ? String(slotId).trim().slice(0, 32) : null,
          cleanHorarioInicio,
          cleanHorarioFim,
          cleanPeriodo,
          salaAula ? String(salaAula).trim().slice(0, 128) : null,
          cleanAulaChave,
          actorUser.id,
          actorUser.name.slice(0, 255),
          actorUser.masp || null,
          cleanPostoSolicitante,
          cleanModo01,
          cleanProf02Id,
          cleanProf02Nome,
          subUser.id,
          subUser.name.slice(0, 255),
          subUser.masp || null,
          requiredPostForSub,
          motivo ? String(motivo).trim().slice(0, 1000) : null,
          solicitanteHash
        ]
      );

      const [savedRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_PERMUTAS WHERE ID_PERMUTA = ?',
        [idPermuta]
      );
      await connection.commit();
      connection.release();
      connection = null;

      const permuta = hydratePermutaRow(savedRows[0]);
      const extraDesc =
        cleanModo01 === 'PROMOVER_02' && cleanProf02Nome
          ? ` (Prof 02 ${cleanProf02Nome} assume como 01 e ${subUser.name} assume como 02)`
          : ` (Posto ${requiredPostForSub})`;
      await insertAuditLog(
        'Cursos',
        'Solicitação de Permuta',
        `Professor ${actorUser.name} [Posto ${cleanPostoSolicitante}] solicitou permuta (${protocolo} — ${cleanTipoCurso === 'ITINERANTE' ? 'Curso Itinerante' : 'CFTP'}) da Aula ${cleanNumAula} (${cleanSigla}) da Turma ${cleanTurmaCodigo} (${cleanDataAula}, ${cleanPeriodo}) com ${subUser.name}${extraDesc}.`,
        actorUser,
        req.ip
      );

      return res.json({ success: true, permuta });
    } catch (err: any) {
      if (connection) {
        try {
          await connection.rollback();
        } catch {}
        try {
          connection.release();
        } catch {}
      }
      console.error('Erro em POST /gestao-cursos/permutas:', err);
      return res.status(500).json({ error: err.message || 'Erro ao registrar solicitação de permuta.' });
    }
  });

  // Ciência de Permuta em 1 clique (Joinha — Armeiro / Administrador / Geral — sem exigência de senha)
  apiRouter.post('/gestao-cursos/permutas/:id/ciente', async (req: Request, res: Response) => {
    const pool = getPool();
    if (!pool) return res.status(503).json({ error: 'Banco de dados indisponível.' });
    await ensureGestaoCursosSchema(pool);
    await processIntempestivePermutas(pool);

    const { id } = req.params;
    const { actor } = req.body || {};

    const actorUser = await fetchDbUser(pool, { id: actor?.id, masp: actor?.masp });
    if (!actorUser) {
      return res.status(401).json({ error: 'Usuário autenticado não encontrado.' });
    }
    if (!isPermutaManagerRole(actorUser)) {
      return res.status(403).json({
        error: 'Apenas usuários com perfil Armeiro ou Administrador podem registrar ciência de permuta.'
      });
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_PERMUTAS WHERE ID_PERMUTA = ? FOR UPDATE',
        [id]
      );
      if (!rows || rows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Permuta não encontrada.' });
      }
      const perm = rows[0];
      if (String(perm.STATUS_PERMUTA) !== 'PENDENTE') {
        await connection.rollback();
        connection.release();
        return res.status(400).json({
          error:
            Number(perm.DEFERIDA_INTEMPESTIVIDADE || 0) === 1
              ? 'A aula já começou e esta permuta foi deferida automaticamente por intempestividade da recusa.'
              : `Esta permuta já está com status ${perm.STATUS_PERMUTA}.`
        });
      }

      const nowIso = new Date().toISOString();
      const cienteHash = makeSignatureHash(
        String(perm.PROTOCOLO),
        actorUser.id,
        actorUser.masp || '',
        'PERMUTA_CIENTE_CHEFIA',
        nowIso
      );

      await connection.query(
        `UPDATE GESTAO_CURSOS_PERMUTAS
         SET STATUS_PERMUTA = 'DEFERIDA',
             TIPO_DEFERIMENTO = 'CIENTE_CHEFIA',
             DEFERIDA_INTEMPESTIVIDADE = 0,
             ASSINATURA_MEAF_USER_ID = ?,
             ASSINATURA_MEAF_NOME = ?,
             ASSINATURA_MEAF_MASP = ?,
             ASSINATURA_MEAF_HASH = ?,
             ASSINATURA_MEAF_EM = CURRENT_TIMESTAMP
         WHERE ID_PERMUTA = ?`,
        [actorUser.id, actorUser.name.slice(0, 255), actorUser.masp || null, cienteHash, id]
      );

      const [updatedRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_PERMUTAS WHERE ID_PERMUTA = ?',
        [id]
      );
      await connection.commit();
      connection.release();

      const updatedPerm = hydratePermutaRow(updatedRows[0]);
      await insertAuditLog(
        'Cursos',
        'Ciência de Permuta (Deferida)',
        `${actorUser.name} registrou ciência e deferiu a permuta ${updatedPerm.protocolo} (${updatedPerm.solicitanteNome} → ${updatedPerm.substitutoNome}, Turma ${updatedPerm.turmaCodigo}).`,
        actorUser,
        req.ip
      );
      return res.json({ success: true, permuta: updatedPerm });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/permutas/:id/ciente:', err);
      return res.status(500).json({ error: err.message || 'Erro ao registrar ciência na permuta.' });
    }
  });

  // Recusar Permuta (X Vermelho) -> Devolver para correção (até 250 chars) OU Indeferir definitivamente
  apiRouter.post('/gestao-cursos/permutas/:id/recusar', async (req: Request, res: Response) => {
    const pool = getPool();
    if (!pool) return res.status(503).json({ error: 'Banco de dados indisponível.' });
    await ensureGestaoCursosSchema(pool);
    await processIntempestivePermutas(pool);

    const { id } = req.params;
    const { actor, modo, motivo } = req.body || {};

    const actorUser = await fetchDbUser(pool, { id: actor?.id, masp: actor?.masp });
    if (!actorUser) {
      return res.status(401).json({ error: 'Usuário autenticado não encontrado.' });
    }
    if (!isPermutaManagerRole(actorUser)) {
      return res.status(403).json({
        error: 'Apenas usuários com perfil Armeiro ou Administrador podem recusar ou devolver permutas.'
      });
    }

    const cleanModo: 'DEVOLVER' | 'INDEFERIR' =
      String(modo || 'DEVOLVER').trim().toUpperCase() === 'INDEFERIR' ? 'INDEFERIR' : 'DEVOLVER';
    const rawMotivo = String(motivo || '').trim();
    if (!rawMotivo) {
      return res.status(400).json({
        error:
          cleanModo === 'DEVOLVER'
            ? 'Descreva em até 250 caracteres o que deseja que seja alterado na solicitação.'
            : 'Informe o motivo da recusa/indeferimento da permuta.'
      });
    }
    if (rawMotivo.length > 250) {
      return res.status(400).json({ error: 'O texto de justificativa/correção deve ter no máximo 250 caracteres.' });
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_PERMUTAS WHERE ID_PERMUTA = ? FOR UPDATE',
        [id]
      );
      if (!rows || rows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Permuta não encontrada.' });
      }
      const perm = rows[0];
      if (String(perm.STATUS_PERMUTA) !== 'PENDENTE') {
        await connection.rollback();
        connection.release();
        return res.status(400).json({
          error:
            Number(perm.DEFERIDA_INTEMPESTIVIDADE || 0) === 1
              ? 'A aula já começou e esta permuta foi deferida automaticamente por intempestividade da recusa.'
              : `Esta permuta já está com status ${perm.STATUS_PERMUTA}.`
        });
      }

      if (cleanModo === 'DEVOLVER') {
        await connection.query(
          `UPDATE GESTAO_CURSOS_PERMUTAS
           SET STATUS_PERMUTA = 'DEVOLVIDA_CORRECAO',
               DEVOLVIDA_POR_USER_ID = ?,
               DEVOLVIDA_POR_NOME = ?,
               DEVOLVIDA_MOTIVO = ?,
               DEVOLVIDA_EM = CURRENT_TIMESTAMP
           WHERE ID_PERMUTA = ?`,
          [actorUser.id, actorUser.name.slice(0, 255), rawMotivo, id]
        );
      } else {
        await connection.query(
          `UPDATE GESTAO_CURSOS_PERMUTAS
           SET STATUS_PERMUTA = 'INDEFERIDA',
               INDEFERIDA_POR_USER_ID = ?,
               INDEFERIDA_POR_NOME = ?,
               INDEFERIDA_MOTIVO = ?,
               INDEFERIDA_EM = CURRENT_TIMESTAMP
           WHERE ID_PERMUTA = ?`,
          [actorUser.id, actorUser.name.slice(0, 255), rawMotivo, id]
        );
      }

      const [updatedRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_PERMUTAS WHERE ID_PERMUTA = ?',
        [id]
      );
      await connection.commit();
      connection.release();

      const updatedPerm = hydratePermutaRow(updatedRows[0]);
      await insertAuditLog(
        'Cursos',
        cleanModo === 'DEVOLVER' ? 'Permuta Devolvida para Correção' : 'Permuta Indeferida',
        `${actorUser.name} ${cleanModo === 'DEVOLVER' ? 'devolveu para correção' : 'indeferiu'} a permuta ${updatedPerm.protocolo} (${updatedPerm.solicitanteNome} → ${updatedPerm.substitutoNome}, Turma ${updatedPerm.turmaCodigo}). Observação: ${rawMotivo}`,
        actorUser,
        req.ip
      );
      return res.json({ success: true, permuta: updatedPerm });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/permutas/:id/recusar:', err);
      return res.status(500).json({ error: err.message || 'Erro ao processar recusa da permuta.' });
    }
  });

  // Aplicar correção em permuta devolvida e assinar novamente (por solicitante ou substituto)
  apiRouter.post('/gestao-cursos/permutas/:id/corrigir', async (req: Request, res: Response) => {
    const pool = getPool();
    if (!pool) return res.status(503).json({ error: 'Banco de dados indisponível.' });
    await ensureGestaoCursosSchema(pool);

    const { id } = req.params;
    const {
      actor,
      password,
      substitutoUserId,
      postoSolicitante,
      modoSubstituicao01,
      professor02PromovidoUserId,
      professor02PromovidoNome,
      postoSubstituto,
      motivo
    } = req.body || {};

    const actorUser = await fetchDbUser(pool, { id: actor?.id, masp: actor?.masp });
    if (!actorUser) {
      return res.status(401).json({ error: 'Usuário autenticado não encontrado.' });
    }
    if (!checkUserPassword(actorUser, String(password || ''), hashPassword)) {
      return res.status(401).json({ error: 'Senha eletrônica incorreta. Confirme sua senha para assinar a correção.' });
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_PERMUTAS WHERE ID_PERMUTA = ? FOR UPDATE',
        [id]
      );
      if (!rows || rows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Permuta não encontrada.' });
      }
      const perm = rows[0];
      if (String(perm.STATUS_PERMUTA) !== 'DEVOLVIDA_CORRECAO') {
        await connection.rollback();
        connection.release();
        return res.status(400).json({
          error: 'Apenas permutas devolvidas para correção podem ser editadas e reenviadas.'
        });
      }

      const isSolicitante = String(perm.SOLICITANTE_USER_ID || '') === actorUser.id;
      const isSubstitutoAtual = String(perm.SUBSTITUTO_USER_ID || '') === actorUser.id;
      if (!isSolicitante && !isSubstitutoAtual) {
        await connection.rollback();
        connection.release();
        return res.status(403).json({
          error: 'Apenas um dos professores envolvidos na permuta pode aplicar a correção.'
        });
      }

      const targetSubId = String(substitutoUserId || perm.SUBSTITUTO_USER_ID || '').trim();
      if (!targetSubId) {
        await connection.rollback();
        connection.release();
        return res.status(400).json({ error: 'Selecione o professor substituto.' });
      }
      if (targetSubId === String(perm.SOLICITANTE_USER_ID || '')) {
        await connection.rollback();
        connection.release();
        return res.status(400).json({ error: 'O professor substituto não pode ser o mesmo que o solicitante.' });
      }

      const subUser = await fetchDbUser(pool, { id: targetSubId });
      if (!subUser || !subUser.isTeacher) {
        await connection.rollback();
        connection.release();
        return res.status(400).json({ error: 'Professor substituto inválido ou não cadastrado como professor.' });
      }

      const reqSubj = normalizeSubjectCodeServer(perm.SIGLA_DISCIPLINA || actorUser.teacherSubject);
      const subSubj = normalizeSubjectCodeServer(subUser.teacherSubject);
      if (reqSubj && subSubj !== reqSubj) {
        await connection.rollback();
        connection.release();
        return res.status(400).json({
          error: `${subUser.name} não está vinculado à matéria ${reqSubj}.`
        });
      }

      const cleanPostoSol = normalizeTeacherLevelGc(postoSolicitante || perm.POSTO_SOLICITANTE || '03');
      let cleanModo01: 'SUBSTITUIR_01' | 'PROMOVER_02' | null = null;
      let cleanProf02Id: string | null = null;
      let cleanProf02Nome: string | null = null;
      let requiredPostSub: '01' | '02' | '03' | '04' = cleanPostoSol;

      if (cleanPostoSol === '01') {
        cleanModo01 =
          modoSubstituicao01 === 'PROMOVER_02'
            ? 'PROMOVER_02'
            : modoSubstituicao01 === 'SUBSTITUIR_01'
            ? 'SUBSTITUIR_01'
            : perm.MODO_SUBSTITUICAO_01 === 'PROMOVER_02'
            ? 'PROMOVER_02'
            : 'SUBSTITUIR_01';
        if (cleanModo01 === 'PROMOVER_02') {
          cleanProf02Nome =
            String(professor02PromovidoNome || perm.PROFESSOR_02_PROMOVIDO_NOME || '').trim().slice(0, 255) || null;
          cleanProf02Id =
            String(professor02PromovidoUserId || perm.PROFESSOR_02_PROMOVIDO_USER_ID || '').trim().slice(0, 64) || null;
          if (!cleanProf02Nome) {
            await connection.rollback();
            connection.release();
            return res.status(400).json({ error: 'Informe qual professor 02 assumirá a aula como 01.' });
          }
          requiredPostSub = '02';
        } else {
          requiredPostSub = '01';
        }
      } else if (postoSubstituto) {
        requiredPostSub = normalizeTeacherLevelGc(postoSubstituto);
      }

      if (!canLevelAssumePostGc(subUser.teacherLevel, requiredPostSub)) {
        await connection.rollback();
        connection.release();
        return res.status(400).json({
          error: `O professor ${subUser.name} possui numérica ${subUser.teacherLevel} e não pode assumir o posto ${requiredPostSub}.`
        });
      }

      // Impede indicar professor que já está na mesma aula ou em outra aula no mesmo horário
      const conflictCheck = await checkSubstituteLessonConflicts(
        connection,
        subUser,
        {
          aulaChave: String(perm.AULA_CHAVE || ''),
          dataAula: normalizeIsoDateOnly(perm.DATA_AULA),
          horarioInicio: perm.HORARIO_INICIO ? String(perm.HORARIO_INICIO) : null,
          horarioFim: perm.HORARIO_FIM ? String(perm.HORARIO_FIM) : null,
          slotId: perm.SLOT_ID ? String(perm.SLOT_ID) : null,
          cursoId: perm.CURSO_ID ? String(perm.CURSO_ID) : null,
          turmaCodigo: perm.TURMA_CODIGO ? String(perm.TURMA_CODIGO) : null,
          siglaDisciplina: perm.SIGLA_DISCIPLINA ? String(perm.SIGLA_DISCIPLINA) : null
        },
        String(id)
      );
      if (conflictCheck.conflict) {
        await connection.rollback();
        connection.release();
        return res.status(409).json({
          error:
            conflictCheck.message ||
            (conflictCheck.conflict === 'SAME_LESSON'
              ? `${subUser.name} está na mesma aula.`
              : `${subUser.name} está em outra aula no mesmo horário.`),
          code: conflictCheck.conflict === 'SAME_LESSON' ? 'MESMA_AULA' : 'MESMO_HORARIO'
        });
      }

      const nowIso = new Date().toISOString();
      const newHash = makeSignatureHash(
        String(perm.PROTOCOLO),
        actorUser.id,
        actorUser.masp || '',
        'PERMUTA_CORRECAO',
        nowIso
      );
      const subChanged = String(perm.SUBSTITUTO_USER_ID || '') !== subUser.id;
      const cleanMotivo = motivo !== undefined ? String(motivo || '').trim().slice(0, 1000) || null : perm.MOTIVO;

      const setClauses = [
        "STATUS_PERMUTA = 'PENDENTE'",
        'POSTO_SOLICITANTE = ?',
        'MODO_SUBSTITUICAO_01 = ?',
        'PROFESSOR_02_PROMOVIDO_USER_ID = ?',
        'PROFESSOR_02_PROMOVIDO_NOME = ?',
        'SUBSTITUTO_USER_ID = ?',
        'SUBSTITUTO_NOME = ?',
        'SUBSTITUTO_MASP = ?',
        'POSTO_SUBSTITUTO = ?',
        'MOTIVO = ?',
        'CORRIGIDA_POR_USER_ID = ?',
        'CORRIGIDA_POR_NOME = ?',
        'CORRIGIDA_EM = CURRENT_TIMESTAMP'
      ];
      const setParams: any[] = [
        cleanPostoSol,
        cleanModo01,
        cleanProf02Id,
        cleanProf02Nome,
        subUser.id,
        subUser.name.slice(0, 255),
        subUser.masp || null,
        requiredPostSub,
        cleanMotivo,
        actorUser.id,
        actorUser.name.slice(0, 255)
      ];

      if (isSolicitante) {
        setClauses.push('ASSINATURA_SOLICITANTE_HASH = ?', 'ASSINATURA_SOLICITANTE_EM = CURRENT_TIMESTAMP');
        setParams.push(newHash);
        if (subChanged) {
          setClauses.push('ASSINATURA_SUBSTITUTO_HASH = NULL', 'ASSINATURA_SUBSTITUTO_EM = NULL');
        }
      } else {
        setClauses.push('ASSINATURA_SUBSTITUTO_HASH = ?', 'ASSINATURA_SUBSTITUTO_EM = CURRENT_TIMESTAMP');
        setParams.push(newHash);
      }

      setParams.push(id);
      await connection.query(
        `UPDATE GESTAO_CURSOS_PERMUTAS SET ${setClauses.join(', ')} WHERE ID_PERMUTA = ?`,
        setParams
      );

      const [updatedRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_PERMUTAS WHERE ID_PERMUTA = ?',
        [id]
      );
      await connection.commit();
      connection.release();

      const updatedPerm = hydratePermutaRow(updatedRows[0]);
      await insertAuditLog(
        'Cursos',
        'Permuta Corrigida e Reenviada',
        `${actorUser.name} aplicou a correção e assinou novamente a permuta ${updatedPerm.protocolo} (${updatedPerm.solicitanteNome} → ${updatedPerm.substitutoNome}, Turma ${updatedPerm.turmaCodigo}).`,
        actorUser,
        req.ip
      );
      return res.json({ success: true, permuta: updatedPerm });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/permutas/:id/corrigir:', err);
      return res.status(500).json({ error: err.message || 'Erro ao aplicar correção na permuta.' });
    }
  });

  // Excluir solicitação de permuta (mantida no histórico como INDEFERIDA com o motivo)
  apiRouter.post('/gestao-cursos/permutas/:id/excluir', async (req: Request, res: Response) => {
    const pool = getPool();
    if (!pool) return res.status(503).json({ error: 'Banco de dados indisponível.' });
    await ensureGestaoCursosSchema(pool);

    const { id } = req.params;
    const { actor, password, motivo } = req.body || {};

    const actorUser = await fetchDbUser(pool, { id: actor?.id, masp: actor?.masp });
    if (!actorUser) {
      return res.status(401).json({ error: 'Usuário autenticado não encontrado.' });
    }
    if (!checkUserPassword(actorUser, String(password || ''), hashPassword)) {
      return res.status(401).json({ error: 'Senha eletrônica incorreta.' });
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_PERMUTAS WHERE ID_PERMUTA = ? FOR UPDATE',
        [id]
      );
      if (!rows || rows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Permuta não encontrada.' });
      }
      const perm = rows[0];
      const isInvolved =
        String(perm.SOLICITANTE_USER_ID || '') === actorUser.id ||
        String(perm.SUBSTITUTO_USER_ID || '') === actorUser.id;
      if (!isInvolved) {
        await connection.rollback();
        connection.release();
        return res.status(403).json({
          error: 'Apenas um dos professores envolvidos pode excluir esta solicitação de permuta.'
        });
      }
      if (String(perm.STATUS_PERMUTA) !== 'DEVOLVIDA_CORRECAO' && String(perm.STATUS_PERMUTA) !== 'PENDENTE') {
        await connection.rollback();
        connection.release();
        return res.status(400).json({
          error: `Esta permuta já está com status ${perm.STATUS_PERMUTA} e não pode ser excluída.`
        });
      }

      const userReason = String(motivo || '').trim().slice(0, 250);
      const returnReason = perm.DEVOLVIDA_MOTIVO ? String(perm.DEVOLVIDA_MOTIVO).trim() : '';
      const combinedReason = userReason
        ? returnReason
          ? `Excluída por ${actorUser.name}: ${userReason} (Devolução anterior: ${returnReason})`
          : `Excluída por ${actorUser.name}: ${userReason}`
        : returnReason
        ? `Solicitação excluída por ${actorUser.name} após devolução (${returnReason})`
        : `Solicitação excluída por ${actorUser.name}`;

      await connection.query(
        `UPDATE GESTAO_CURSOS_PERMUTAS
         SET STATUS_PERMUTA = 'INDEFERIDA',
             EXCLUIDA_POR_USER_ID = ?,
             EXCLUIDA_POR_NOME = ?,
             EXCLUIDA_EM = CURRENT_TIMESTAMP,
             INDEFERIDA_POR_USER_ID = ?,
             INDEFERIDA_POR_NOME = ?,
             INDEFERIDA_MOTIVO = ?,
             INDEFERIDA_EM = CURRENT_TIMESTAMP
         WHERE ID_PERMUTA = ?`,
        [
          actorUser.id,
          actorUser.name.slice(0, 255),
          actorUser.id,
          actorUser.name.slice(0, 255),
          combinedReason.slice(0, 1000),
          id
        ]
      );

      const [updatedRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_PERMUTAS WHERE ID_PERMUTA = ?',
        [id]
      );
      await connection.commit();
      connection.release();

      const updatedPerm = hydratePermutaRow(updatedRows[0]);
      await insertAuditLog(
        'Cursos',
        'Permuta Excluída (Arquivada como Indeferida)',
        `${actorUser.name} excluiu a solicitação de permuta ${updatedPerm.protocolo} (${updatedPerm.solicitanteNome} → ${updatedPerm.substitutoNome}). Registrada no histórico como INDEFERIDA. Motivo: ${combinedReason}`,
        actorUser,
        req.ip
      );
      return res.json({ success: true, permuta: updatedPerm });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/permutas/:id/excluir:', err);
      return res.status(500).json({ error: err.message || 'Erro ao excluir solicitação de permuta.' });
    }
  });

  apiRouter.post('/gestao-cursos/permutas/:id/assinar', async (req: Request, res: Response) => {
    const pool = getPool();
    if (!pool) return res.status(503).json({ error: 'Banco de dados indisponível.' });
    await ensureGestaoCursosSchema(pool);
    await processIntempestivePermutas(pool);

    const { id } = req.params;
    const { actor, password, acao, motivoIndeferimento } = req.body || {};

    const actorUser = await fetchDbUser(pool, { id: actor?.id, masp: actor?.masp });
    if (!actorUser) {
      return res.status(401).json({ error: 'Usuário autenticado não encontrado.' });
    }

    if (!checkUserPassword(actorUser, String(password || ''), hashPassword)) {
      return res.status(401).json({ error: 'Senha eletrônica incorreta.' });
    }

    const cleanAcao = String(acao || 'ASSINAR').trim().toUpperCase() === 'INDEFERIR' ? 'INDEFERIR' : 'ASSINAR';

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_PERMUTAS WHERE ID_PERMUTA = ? FOR UPDATE',
        [id]
      );
      if (!rows || rows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ error: 'Permuta não encontrada.' });
      }
      const perm = rows[0];
      if (String(perm.STATUS_PERMUTA) !== 'PENDENTE') {
        await connection.rollback();
        connection.release();
        return res.status(400).json({
          error: `Esta permuta já está com status ${perm.STATUS_PERMUTA} e não aceita novas assinaturas.`
        });
      }

      const isSubstituto = String(perm.SUBSTITUTO_USER_ID || '') === actorUser.id;
      const isManager = isPermutaManagerRole(actorUser);
      if (!isSubstituto && !isManager) {
        await connection.rollback();
        connection.release();
        return res.status(403).json({
          error: 'Apenas o professor substituto indicado ou um Armeiro/Administrador pode responder esta permuta.'
        });
      }

      const nowIso = new Date().toISOString();

      if (cleanAcao === 'INDEFERIR') {
        const cleanMotivo = String(motivoIndeferimento || '').trim().slice(0, 1000);
        if (!cleanMotivo) {
          await connection.rollback();
          connection.release();
          return res.status(400).json({ error: 'Informe o motivo do indeferimento.' });
        }
        await connection.query(
          `UPDATE GESTAO_CURSOS_PERMUTAS
           SET STATUS_PERMUTA = 'INDEFERIDA',
               INDEFERIDA_POR_USER_ID = ?,
               INDEFERIDA_POR_NOME = ?,
               INDEFERIDA_MOTIVO = ?,
               INDEFERIDA_EM = CURRENT_TIMESTAMP
           WHERE ID_PERMUTA = ?`,
          [actorUser.id, actorUser.name.slice(0, 255), cleanMotivo, id]
        );

        const [updatedRows]: any = await connection.query(
          'SELECT * FROM GESTAO_CURSOS_PERMUTAS WHERE ID_PERMUTA = ?',
          [id]
        );
        await connection.commit();
        connection.release();

        const updatedPerm = hydratePermutaRow(updatedRows[0]);
        await insertAuditLog(
          'Cursos',
          'Permuta Indeferida',
          `${actorUser.name} recusou/indeferiu a permuta ${updatedPerm.protocolo} (${updatedPerm.solicitanteNome} → ${updatedPerm.substitutoNome}, Turma ${updatedPerm.turmaCodigo}). Motivo: ${cleanMotivo}`,
          actorUser,
          req.ip
        );
        return res.json({ success: true, permuta: updatedPerm });
      }

      // Ação ASSINAR (substituto confirma ciência/aceite da substituição; validação final ocorre via Ciência de Permuta)
      const subHash = perm.ASSINATURA_SUBSTITUTO_HASH ? String(perm.ASSINATURA_SUBSTITUTO_HASH) : null;
      if (!isSubstituto || subHash) {
        await connection.rollback();
        connection.release();
        return res.status(400).json({
          error: 'Sua assinatura de substituto já foi registrada ou esta permuta aguarda ciência do setor.'
        });
      }

      const newSubHash = makeSignatureHash(
        String(perm.PROTOCOLO),
        actorUser.id,
        actorUser.masp || '',
        'PERMUTA_SUBSTITUTO',
        nowIso
      );

      await connection.query(
        `UPDATE GESTAO_CURSOS_PERMUTAS
         SET ASSINATURA_SUBSTITUTO_HASH = ?, ASSINATURA_SUBSTITUTO_EM = CURRENT_TIMESTAMP
         WHERE ID_PERMUTA = ?`,
        [newSubHash, id]
      );

      const [updatedRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_PERMUTAS WHERE ID_PERMUTA = ?',
        [id]
      );
      await connection.commit();
      connection.release();

      const updatedPerm = hydratePermutaRow(updatedRows[0]);
      await insertAuditLog(
        'Cursos',
        'Assinatura de Permuta (Substituto)',
        `${actorUser.name} assinou eletronicamente como substituto na permuta ${updatedPerm.protocolo} (${updatedPerm.solicitanteNome} → ${updatedPerm.substitutoNome}, Turma ${updatedPerm.turmaCodigo}). Aguardando ciência do setor.`,
        actorUser,
        req.ip
      );
      return res.json({ success: true, permuta: updatedPerm });
    } catch (err: any) {
      try {
        await connection.rollback();
      } catch {}
      connection.release();
      console.error('Erro em POST /gestao-cursos/permutas/:id/assinar:', err);
      return res.status(500).json({ error: err.message || 'Erro ao assinar permuta.' });
    }
  });

  const toIsoDateOnly = (val: any): string => {
    if (!val) return '';
    if (val instanceof Date && !isNaN(val.getTime())) {
      const y = val.getUTCFullYear();
      const m = String(val.getUTCMonth() + 1).padStart(2, '0');
      const d = String(val.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    const s = String(val).trim();
    const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
    return iso ? iso[1] : '';
  };

  apiRouter.get('/gestao-cursos/horas-aula', async (_req: Request, res: Response) => {
    try {
      const pool = getPool();
      const [rows]: any = await pool.query(
        `SELECT *, DATE_FORMAT(DATA_AULA_GESTAO_CURSOS_HORAS_AULA, '%Y-%m-%d') as data_aula_iso
         FROM GESTAO_CURSOS_HORAS_AULA
         ORDER BY DATA_AULA_GESTAO_CURSOS_HORAS_AULA DESC`
      );
      const mapped = rows.map((r: any) => ({
        id: r.ID_GESTAO_CURSOS_HORAS_AULA,
        professorId: r.PROFESSOR_ID_GESTAO_CURSOS_HORAS_AULA,
        professorNome: r.PROFESSOR_NOME_GESTAO_CURSOS_HORAS_AULA,
        professorMasp: r.PROFESSOR_MASP_GESTAO_CURSOS_HORAS_AULA,
        materia: r.MATERIA_GESTAO_CURSOS_HORAS_AULA,
        origem: r.ORIGEM_GESTAO_CURSOS_HORAS_AULA,
        descricaoAula: r.DESCRICAO_AULA_GESTAO_CURSOS_HORAS_AULA,
        turma: r.TURMA_GESTAO_CURSOS_HORAS_AULA,
        dataAula: r.data_aula_iso || toIsoDateOnly(r.DATA_AULA_GESTAO_CURSOS_HORAS_AULA),
        horario: r.HORARIO_GESTAO_CURSOS_HORAS_AULA,
        departamento: r.DEPARTAMENTO_GESTAO_CURSOS_HORAS_AULA,
        cursoId: r.CURSO_ID_GESTAO_CURSOS_HORAS_AULA,
        cursoNome: r.CURSO_NOME_GESTAO_CURSOS_HORAS_AULA,
        horas: Number(r.HORAS_GESTAO_CURSOS_HORAS_AULA || 2),
        anoFolha: Number(r.ANO_FOLHA_GESTAO_CURSOS_HORAS_AULA || new Date().getFullYear()),
        mesFolha: Number(r.MES_FOLHA_GESTAO_CURSOS_HORAS_AULA || (new Date().getMonth() + 1)),
        criadoEm: r.CRIADO_EM_GESTAO_CURSOS_HORAS_AULA
      }));
      return res.json(mapped);
    } catch (err: any) {
      console.error('Erro em GET /gestao-cursos/horas-aula:', err);
      return res.status(500).json({ error: err.message || 'Erro ao carregar horas-aula.' });
    }
  });

  let folhaAuditSchemaEnsured = false;
  const ensureFolhaAuditSchema = async (pool: any): Promise<void> => {
    if (folhaAuditSchemaEnsured) return;
    try {
      const cols: Array<[string, string]> = [
        ['HORAS_AULA_MES_GESTAO_CURSOS_FOLHA_CONFIG', 'INT NOT NULL DEFAULT 36'],
        ['HORAS_AULA_ANO_GESTAO_CURSOS_FOLHA_CONFIG', 'INT NOT NULL DEFAULT 240'],
        ['CRIADO_POR_ID', 'VARCHAR(64) DEFAULT NULL'],
        ['CRIADO_POR_NOME', 'VARCHAR(255) DEFAULT NULL'],
        ['CRIADO_POR_MASP', 'VARCHAR(32) DEFAULT NULL'],
        ['ATUALIZADO_POR_ID', 'VARCHAR(64) DEFAULT NULL'],
        ['ATUALIZADO_POR_NOME', 'VARCHAR(255) DEFAULT NULL'],
        ['ATUALIZADO_POR_MASP', 'VARCHAR(32) DEFAULT NULL']
      ];
      for (const [col, def] of cols) {
        try {
          await pool.query(`ALTER TABLE GESTAO_CURSOS_FOLHA_CONFIG ADD COLUMN \`${col}\` ${def}`);
        } catch (err: any) {
          if (err?.code !== 'ER_DUP_FIELDNAME') throw err;
        }
      }

      await pool.query(`
        CREATE TABLE IF NOT EXISTS \`GESTAO_CURSOS_FOLHA_PARAMETROS_ANUAIS\` (
          \`ID_PARAMETRO\` VARCHAR(64) NOT NULL,
          \`ANO\` INT NOT NULL,
          \`HORAS_AULA_MES\` INT NOT NULL DEFAULT 36,
          \`HORAS_AULA_ANO\` INT NOT NULL DEFAULT 240,
          \`CRIADO_POR_ID\` VARCHAR(64) DEFAULT NULL,
          \`CRIADO_POR_NOME\` VARCHAR(255) DEFAULT NULL,
          \`CRIADO_POR_MASP\` VARCHAR(32) DEFAULT NULL,
          \`ATUALIZADO_POR_ID\` VARCHAR(64) DEFAULT NULL,
          \`ATUALIZADO_POR_NOME\` VARCHAR(255) DEFAULT NULL,
          \`ATUALIZADO_POR_MASP\` VARCHAR(32) DEFAULT NULL,
          \`CRIADO_EM\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`ATUALIZADO_EM\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`ID_PARAMETRO\`),
          UNIQUE KEY \`uk_folha_param_ano\` (\`ANO\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS \`GESTAO_CURSOS_FOLHA_CONFIG_HISTORICO\` (
          \`ID_HISTORICO\` VARCHAR(64) NOT NULL,
          \`FOLHA_CONFIG_ID\` VARCHAR(64) NOT NULL,
          \`ANO\` INT NOT NULL,
          \`MES\` INT NOT NULL,
          \`OPERACAO\` VARCHAR(32) NOT NULL,
          \`DIA_FECHAMENTO_ANTERIOR\` INT DEFAULT NULL,
          \`DATA_INICIO_ANTERIOR\` DATE DEFAULT NULL,
          \`DATA_FIM_ANTERIOR\` DATE DEFAULT NULL,
          \`DIA_FECHAMENTO_NOVO\` INT DEFAULT NULL,
          \`DATA_INICIO_NOVO\` DATE DEFAULT NULL,
          \`DATA_FIM_NOVO\` DATE DEFAULT NULL,
          \`HORAS_AULA_MES_ANTERIOR\` INT DEFAULT NULL,
          \`HORAS_AULA_ANO_ANTERIOR\` INT DEFAULT NULL,
          \`HORAS_AULA_MES_NOVO\` INT DEFAULT NULL,
          \`HORAS_AULA_ANO_NOVO\` INT DEFAULT NULL,
          \`ATUALIZADO_POR_ID\` VARCHAR(64) DEFAULT NULL,
          \`ATUALIZADO_POR_NOME\` VARCHAR(255) DEFAULT NULL,
          \`ATUALIZADO_POR_MASP\` VARCHAR(32) DEFAULT NULL,
          \`IP_ORIGEM\` VARCHAR(64) DEFAULT NULL,
          \`CRIADO_EM\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (\`ID_HISTORICO\`),
          KEY \`idx_folha_hist_ano_mes\` (\`ANO\`, \`MES\`, \`CRIADO_EM\`),
          KEY \`idx_folha_hist_config\` (\`FOLHA_CONFIG_ID\`),
          KEY \`idx_folha_hist_autor\` (\`ATUALIZADO_POR_ID\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      const histCols: Array<[string, string]> = [
        ['HORAS_AULA_MES_ANTERIOR', 'INT DEFAULT NULL'],
        ['HORAS_AULA_ANO_ANTERIOR', 'INT DEFAULT NULL'],
        ['HORAS_AULA_MES_NOVO', 'INT DEFAULT NULL'],
        ['HORAS_AULA_ANO_NOVO', 'INT DEFAULT NULL']
      ];
      for (const [col, def] of histCols) {
        try {
          await pool.query(`ALTER TABLE GESTAO_CURSOS_FOLHA_CONFIG_HISTORICO ADD COLUMN \`${col}\` ${def}`);
        } catch (err: any) {
          if (err?.code !== 'ER_DUP_FIELDNAME') throw err;
        }
      }
      try {
        await pool.query(`
          ALTER TABLE GESTAO_CURSOS_FOLHA_CONFIG_HISTORICO
            MODIFY COLUMN \`DIA_FECHAMENTO_NOVO\` INT DEFAULT NULL,
            MODIFY COLUMN \`DATA_INICIO_NOVO\` DATE DEFAULT NULL,
            MODIFY COLUMN \`DATA_FIM_NOVO\` DATE DEFAULT NULL
        `);
      } catch {}

      folhaAuditSchemaEnsured = true;
    } catch (err) {
      console.warn('Aviso ao garantir schema de auditoria da folha:', err);
    }
  };

  apiRouter.get('/gestao-cursos/folha-config', async (_req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensureFolhaAuditSchema(pool);
      const [rows]: any = await pool.query(
        `SELECT *,
           DATE_FORMAT(DATA_INICIO_GESTAO_CURSOS_FOLHA_CONFIG, '%Y-%m-%d') as data_inicio_iso,
           DATE_FORMAT(DATA_FIM_GESTAO_CURSOS_FOLHA_CONFIG, '%Y-%m-%d') as data_fim_iso
         FROM GESTAO_CURSOS_FOLHA_CONFIG
         ORDER BY ANO_GESTAO_CURSOS_FOLHA_CONFIG DESC, MES_GESTAO_CURSOS_FOLHA_CONFIG DESC`
      );
      const mapped = rows.map((r: any) => ({
        id: r.ID_GESTAO_CURSOS_FOLHA_CONFIG,
        ano: Number(r.ANO_GESTAO_CURSOS_FOLHA_CONFIG),
        mes: Number(r.MES_GESTAO_CURSOS_FOLHA_CONFIG),
        diaFechamento: Number(r.DIA_FECHAMENTO_GESTAO_CURSOS_FOLHA_CONFIG || 25),
        dataInicio: r.data_inicio_iso || toIsoDateOnly(r.DATA_INICIO_GESTAO_CURSOS_FOLHA_CONFIG),
        dataFim: r.data_fim_iso || toIsoDateOnly(r.DATA_FIM_GESTAO_CURSOS_FOLHA_CONFIG),
        horasAulaMes: Number(r.HORAS_AULA_MES_GESTAO_CURSOS_FOLHA_CONFIG || 36),
        horasAulaAno: Number(r.HORAS_AULA_ANO_GESTAO_CURSOS_FOLHA_CONFIG || 240),
        criadoPorId: r.CRIADO_POR_ID || null,
        criadoPorNome: r.CRIADO_POR_NOME || null,
        criadoPorMasp: r.CRIADO_POR_MASP || null,
        atualizadoPorId: r.ATUALIZADO_POR_ID || null,
        atualizadoPorNome: r.ATUALIZADO_POR_NOME || null,
        atualizadoPorMasp: r.ATUALIZADO_POR_MASP || null,
        criadoEm: r.CRIADO_EM_GESTAO_CURSOS_FOLHA_CONFIG,
        atualizadoEm: r.ATUALIZADO_EM_GESTAO_CURSOS_FOLHA_CONFIG
      }));
      return res.json(mapped);
    } catch (err: any) {
      console.error('Erro em GET /gestao-cursos/folha-config:', err);
      return res.status(500).json({ error: err.message || 'Erro ao carregar configuração de folha.' });
    }
  });

  apiRouter.get('/gestao-cursos/folha-limites', async (_req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensureFolhaAuditSchema(pool);
      const [rows]: any = await pool.query(
        `SELECT *
         FROM GESTAO_CURSOS_FOLHA_PARAMETROS_ANUAIS
         ORDER BY ANO DESC`
      );
      const mapped = (rows || []).map((r: any) => ({
        id: r.ID_PARAMETRO,
        ano: Number(r.ANO),
        horasAulaMes: Number(r.HORAS_AULA_MES || 36),
        horasAulaAno: Number(r.HORAS_AULA_ANO || 240),
        criadoPorId: r.CRIADO_POR_ID || null,
        criadoPorNome: r.CRIADO_POR_NOME || null,
        criadoPorMasp: r.CRIADO_POR_MASP || null,
        atualizadoPorId: r.ATUALIZADO_POR_ID || null,
        atualizadoPorNome: r.ATUALIZADO_POR_NOME || null,
        atualizadoPorMasp: r.ATUALIZADO_POR_MASP || null,
        criadoEm: r.CRIADO_EM || null,
        atualizadoEm: r.ATUALIZADO_EM || null
      }));
      return res.json(mapped);
    } catch (err: any) {
      console.error('Erro em GET /gestao-cursos/folha-limites:', err);
      return res.status(500).json({ error: err.message || 'Erro ao carregar limites anuais de horas-aula.' });
    }
  });

  apiRouter.post('/gestao-cursos/folha-limites', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensureFolhaAuditSchema(pool);
      const { ano, horasAulaMes, horasAulaAno, actor } = req.body || {};
      let dbActor: any = null;
      if (actor) {
        dbActor = await fetchDbUser(pool, { id: actor.id, masp: actor.masp });
        if (!dbActor || !isUnrestrictedAdminDbUser(dbActor)) {
          return res.status(403).json({ error: 'Apenas Administrador da Academia de Polícia ou perfil Geral pode alterar os limites de horas-aula.' });
        }
      }
      const fAno = Number(ano || new Date().getFullYear());
      const fHorasMes = Math.round(Number(horasAulaMes));
      const fHorasAno = Math.round(Number(horasAulaAno));
      if (!Number.isInteger(fAno) || fAno < 2000 || fAno > 2100) {
        return res.status(400).json({ error: 'Ano de competência inválido.' });
      }
      if (!Number.isFinite(fHorasMes) || fHorasMes < 1 || fHorasMes > 744) {
        return res.status(400).json({ error: 'Informe um limite válido de horas-aula por mês (entre 1 e 744).' });
      }
      if (!Number.isFinite(fHorasAno) || fHorasAno < fHorasMes || fHorasAno > 8760) {
        return res.status(400).json({ error: 'O limite anual de horas-aula deve ser maior ou igual ao limite mensal (máximo 8760).' });
      }

      const actorId = dbActor?.id || actor?.id || null;
      const actorNome = dbActor?.name || actor?.name || null;
      const actorMasp = dbActor?.masp || actor?.masp || null;

      const [prevRows]: any = await pool.query(
        `SELECT ID_PARAMETRO as id, HORAS_AULA_MES as horasMes, HORAS_AULA_ANO as horasAno
         FROM GESTAO_CURSOS_FOLHA_PARAMETROS_ANUAIS
         WHERE ANO = ?
         LIMIT 1`,
        [fAno]
      );
      const prevRow = prevRows?.[0] || null;
      const paramId = prevRow?.id || `folha_param_${fAno}`;

      await pool.query(
        `INSERT INTO GESTAO_CURSOS_FOLHA_PARAMETROS_ANUAIS (
           ID_PARAMETRO, ANO, HORAS_AULA_MES, HORAS_AULA_ANO,
           CRIADO_POR_ID, CRIADO_POR_NOME, CRIADO_POR_MASP,
           ATUALIZADO_POR_ID, ATUALIZADO_POR_NOME, ATUALIZADO_POR_MASP,
           ATUALIZADO_EM
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
         ON DUPLICATE KEY UPDATE
           HORAS_AULA_MES = VALUES(HORAS_AULA_MES),
           HORAS_AULA_ANO = VALUES(HORAS_AULA_ANO),
           ATUALIZADO_POR_ID = VALUES(ATUALIZADO_POR_ID),
           ATUALIZADO_POR_NOME = VALUES(ATUALIZADO_POR_NOME),
           ATUALIZADO_POR_MASP = VALUES(ATUALIZADO_POR_MASP),
           ATUALIZADO_EM = NOW()`,
        [
          paramId,
          fAno,
          fHorasMes,
          fHorasAno,
          actorId,
          actorNome,
          actorMasp,
          actorId,
          actorNome,
          actorMasp
        ]
      );

      // Mantém todas as competências mensais daquele ano sincronizadas com os novos limites
      await pool.query(
        `UPDATE GESTAO_CURSOS_FOLHA_CONFIG
         SET HORAS_AULA_MES_GESTAO_CURSOS_FOLHA_CONFIG = ?,
             HORAS_AULA_ANO_GESTAO_CURSOS_FOLHA_CONFIG = ?
         WHERE ANO_GESTAO_CURSOS_FOLHA_CONFIG = ?`,
        [fHorasMes, fHorasAno, fAno]
      );

      // Registra no histórico imutável de auditoria da folha
      try {
        const histId = `fhist_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`.slice(0, 64);
        const ipOrigem = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim().slice(0, 64) || null;
        await pool.query(
          `INSERT INTO GESTAO_CURSOS_FOLHA_CONFIG_HISTORICO (
             ID_HISTORICO, FOLHA_CONFIG_ID, ANO, MES, OPERACAO,
             HORAS_AULA_MES_ANTERIOR, HORAS_AULA_ANO_ANTERIOR,
             HORAS_AULA_MES_NOVO, HORAS_AULA_ANO_NOVO,
             ATUALIZADO_POR_ID, ATUALIZADO_POR_NOME, ATUALIZADO_POR_MASP, IP_ORIGEM, CRIADO_EM
           ) VALUES (?, ?, ?, 0, 'ALTERAR_LIMITES', ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
          [
            histId,
            paramId,
            fAno,
            prevRow ? Number(prevRow.horasMes) : 36,
            prevRow ? Number(prevRow.horasAno) : 240,
            fHorasMes,
            fHorasAno,
            actorId,
            actorNome,
            actorMasp,
            ipOrigem
          ]
        );
      } catch (histErr) {
        console.warn('Aviso ao gravar histórico de auditoria dos limites da folha:', histErr);
      }

      const [savedRows]: any = await pool.query(
        `SELECT * FROM GESTAO_CURSOS_FOLHA_PARAMETROS_ANUAIS WHERE ANO = ? LIMIT 1`,
        [fAno]
      );
      const sr = savedRows?.[0];
      const savedParam = sr
        ? {
            id: sr.ID_PARAMETRO,
            ano: Number(sr.ANO),
            horasAulaMes: Number(sr.HORAS_AULA_MES),
            horasAulaAno: Number(sr.HORAS_AULA_ANO),
            criadoPorId: sr.CRIADO_POR_ID || null,
            criadoPorNome: sr.CRIADO_POR_NOME || null,
            criadoPorMasp: sr.CRIADO_POR_MASP || null,
            atualizadoPorId: sr.ATUALIZADO_POR_ID || null,
            atualizadoPorNome: sr.ATUALIZADO_POR_NOME || null,
            atualizadoPorMasp: sr.ATUALIZADO_POR_MASP || null,
            criadoEm: sr.CRIADO_EM || null,
            atualizadoEm: sr.ATUALIZADO_EM || null
          }
        : {
            id: paramId,
            ano: fAno,
            horasAulaMes: fHorasMes,
            horasAulaAno: fHorasAno,
            criadoPorId: actorId,
            criadoPorNome: actorNome,
            criadoPorMasp: actorMasp,
            atualizadoPorId: actorId,
            atualizadoPorNome: actorNome,
            atualizadoPorMasp: actorMasp,
            atualizadoEm: new Date().toISOString()
          };

      return res.json({ success: true, parametro: savedParam });
    } catch (err: any) {
      console.error('Erro em POST /gestao-cursos/folha-limites:', err);
      return res.status(500).json({ error: err.message || 'Erro ao salvar limites de horas-aula.' });
    }
  });

  apiRouter.get('/gestao-cursos/folha-config/historico', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensureFolhaAuditSchema(pool);
      const { ano, mes } = req.query;
      const params: any[] = [];
      let sql = `
        SELECT *,
          DATE_FORMAT(DATA_INICIO_ANTERIOR, '%Y-%m-%d') as data_inicio_ant_iso,
          DATE_FORMAT(DATA_FIM_ANTERIOR, '%Y-%m-%d') as data_fim_ant_iso,
          DATE_FORMAT(DATA_INICIO_NOVO, '%Y-%m-%d') as data_inicio_novo_iso,
          DATE_FORMAT(DATA_FIM_NOVO, '%Y-%m-%d') as data_fim_novo_iso
        FROM GESTAO_CURSOS_FOLHA_CONFIG_HISTORICO
        WHERE 1=1
      `;
      if (ano) {
        sql += ' AND ANO = ?';
        params.push(Number(ano));
      }
      if (mes) {
        sql += ' AND MES = ?';
        params.push(Number(mes));
      }
      sql += ' ORDER BY CRIADO_EM DESC LIMIT 1000';
      const [rows]: any = await pool.query(sql, params);
      const mapped = (rows || []).map((r: any) => ({
        id: r.ID_HISTORICO,
        folhaConfigId: r.FOLHA_CONFIG_ID,
        ano: Number(r.ANO),
        mes: Number(r.MES),
        operacao:
          r.OPERACAO === 'ALTERAR_LIMITES'
            ? 'ALTERAR_LIMITES'
            : r.OPERACAO === 'EDITAR'
            ? 'EDITAR'
            : 'CRIAR',
        diaFechamentoAnterior: r.DIA_FECHAMENTO_ANTERIOR != null ? Number(r.DIA_FECHAMENTO_ANTERIOR) : null,
        dataInicioAnterior: r.data_inicio_ant_iso || toIsoDateOnly(r.DATA_INICIO_ANTERIOR) || null,
        dataFimAnterior: r.data_fim_ant_iso || toIsoDateOnly(r.DATA_FIM_ANTERIOR) || null,
        diaFechamentoNovo: r.DIA_FECHAMENTO_NOVO != null ? Number(r.DIA_FECHAMENTO_NOVO) : null,
        dataInicioNovo: r.data_inicio_novo_iso || toIsoDateOnly(r.DATA_INICIO_NOVO) || null,
        dataFimNovo: r.data_fim_novo_iso || toIsoDateOnly(r.DATA_FIM_NOVO) || null,
        horasAulaMesAnterior: r.HORAS_AULA_MES_ANTERIOR != null ? Number(r.HORAS_AULA_MES_ANTERIOR) : null,
        horasAulaAnoAnterior: r.HORAS_AULA_ANO_ANTERIOR != null ? Number(r.HORAS_AULA_ANO_ANTERIOR) : null,
        horasAulaMesNovo: r.HORAS_AULA_MES_NOVO != null ? Number(r.HORAS_AULA_MES_NOVO) : null,
        horasAulaAnoNovo: r.HORAS_AULA_ANO_NOVO != null ? Number(r.HORAS_AULA_ANO_NOVO) : null,
        atualizadoPorId: r.ATUALIZADO_POR_ID || null,
        atualizadoPorNome: r.ATUALIZADO_POR_NOME || null,
        atualizadoPorMasp: r.ATUALIZADO_POR_MASP || null,
        ipOrigem: r.IP_ORIGEM || null,
        criadoEm: r.CRIADO_EM
      }));
      return res.json(mapped);
    } catch (err: any) {
      console.error('Erro em GET /gestao-cursos/folha-config/historico:', err);
      return res.status(500).json({ error: err.message || 'Erro ao carregar histórico do fechamento da folha.' });
    }
  });

  apiRouter.post('/gestao-cursos/horas-aula', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      const {
        id, professorId, professorNome, professorMasp, materia, origem,
        descricaoAula, turma, dataAula, horario, departamento, cursoId, cursoNome,
        horas, anoFolha, mesFolha
      } = req.body || {};

      if (!professorId || !dataAula) {
        return res.status(400).json({ error: 'Professor e data da aula são obrigatórios.' });
      }
      const rowId = id || `ha_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const cleanDate = String(dataAula).slice(0, 10);
      const cleanOrigem = String(origem || 'CFTP').toUpperCase() === 'ITINERANTE' ? 'ITINERANTE' : 'CFTP';
      const cleanDept = cleanOrigem === 'CFTP' ? 'ACADEPOL' : String(departamento || 'ACADEPOL');
      const numHoras = Math.max(1, Number(horas || 2));

      // Determina ano/mês da folha a partir de GESTAO_CURSOS_FOLHA_CONFIG se não informado
      let fAno = Number(anoFolha || 0);
      let fMes = Number(mesFolha || 0);
      if (!fAno || !fMes) {
        const [cfgRows]: any = await pool.query(
          `SELECT ANO_GESTAO_CURSOS_FOLHA_CONFIG as ano, MES_GESTAO_CURSOS_FOLHA_CONFIG as mes
           FROM GESTAO_CURSOS_FOLHA_CONFIG
           WHERE ? BETWEEN DATA_INICIO_GESTAO_CURSOS_FOLHA_CONFIG AND DATA_FIM_GESTAO_CURSOS_FOLHA_CONFIG
           LIMIT 1`,
          [cleanDate]
        );
        if (cfgRows && cfgRows.length > 0) {
          fAno = Number(cfgRows[0].ano);
          fMes = Number(cfgRows[0].mes);
        } else {
          const dt = new Date(`${cleanDate}T12:00:00`);
          fAno = dt.getFullYear();
          fMes = dt.getMonth() + 1;
        }
      }

      await pool.query(
        `INSERT INTO GESTAO_CURSOS_HORAS_AULA (
           ID_GESTAO_CURSOS_HORAS_AULA, PROFESSOR_ID_GESTAO_CURSOS_HORAS_AULA, PROFESSOR_NOME_GESTAO_CURSOS_HORAS_AULA,
           PROFESSOR_MASP_GESTAO_CURSOS_HORAS_AULA, MATERIA_GESTAO_CURSOS_HORAS_AULA, ORIGEM_GESTAO_CURSOS_HORAS_AULA,
           DESCRICAO_AULA_GESTAO_CURSOS_HORAS_AULA, TURMA_GESTAO_CURSOS_HORAS_AULA, DATA_AULA_GESTAO_CURSOS_HORAS_AULA,
           HORARIO_GESTAO_CURSOS_HORAS_AULA, DEPARTAMENTO_GESTAO_CURSOS_HORAS_AULA, CURSO_ID_GESTAO_CURSOS_HORAS_AULA,
           CURSO_NOME_GESTAO_CURSOS_HORAS_AULA, HORAS_GESTAO_CURSOS_HORAS_AULA,
           ANO_FOLHA_GESTAO_CURSOS_HORAS_AULA, MES_FOLHA_GESTAO_CURSOS_HORAS_AULA
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           HORAS_GESTAO_CURSOS_HORAS_AULA = VALUES(HORAS_GESTAO_CURSOS_HORAS_AULA),
           ANO_FOLHA_GESTAO_CURSOS_HORAS_AULA = VALUES(ANO_FOLHA_GESTAO_CURSOS_HORAS_AULA),
           MES_FOLHA_GESTAO_CURSOS_HORAS_AULA = VALUES(MES_FOLHA_GESTAO_CURSOS_HORAS_AULA)`,
        [
          rowId, professorId, professorNome || '', professorMasp || null, materia || 'MEAF', cleanOrigem,
          descricaoAula || null, turma || null, cleanDate, horario || null, cleanDept,
          cursoId || null, cursoNome || null, numHoras, fAno, fMes
        ]
      );

      // Atualiza somatória anual atual na tabela USUARIOS
      try {
        const [sumRows]: any = await pool.query(
          `SELECT COALESCE(SUM(HORAS_GESTAO_CURSOS_HORAS_AULA), 0) as total
           FROM GESTAO_CURSOS_HORAS_AULA
           WHERE PROFESSOR_ID_GESTAO_CURSOS_HORAS_AULA = ? AND ANO_FOLHA_GESTAO_CURSOS_HORAS_AULA = ?`,
          [professorId, fAno]
        );
        const total = Number(sumRows?.[0]?.total || 0);
        await pool.query('UPDATE USUARIOS SET HORA_AULA_TOTAL_USUARIOS = ? WHERE ID_USUARIOS = ?', [total, professorId]);
      } catch {}

      return res.json({ success: true, id: rowId, anoFolha: fAno, mesFolha: fMes });
    } catch (err: any) {
      console.error('Erro em POST /gestao-cursos/horas-aula:', err);
      return res.status(500).json({ error: err.message || 'Erro ao registrar hora-aula.' });
    }
  });

  apiRouter.post('/gestao-cursos/folha-config', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensureFolhaAuditSchema(pool);
      const { id, ano, mes, diaFechamento, dataInicio, dataFim, horasAulaMes, horasAulaAno, actor } = req.body;
      let dbActor: any = null;
      if (actor) {
        dbActor = await fetchDbUser(pool, { id: actor.id, masp: actor.masp });
        if (!dbActor || !isUnrestrictedAdminDbUser(dbActor)) {
          return res.status(403).json({ error: 'Apenas Administrador da Academia de Polícia ou perfil Geral pode configurar o fechamento da folha.' });
        }
      }
      const fAno = Number(ano || new Date().getFullYear());
      const fMes = Number(mes || 1);
      if (!Number.isInteger(fAno) || fAno < 2000 || fAno > 2100 || !Number.isInteger(fMes) || fMes < 1 || fMes > 12) {
        return res.status(400).json({ error: 'Ano ou mês de competência inválido.' });
      }
      const fInicio = String(dataInicio || '').trim().slice(0, 10);
      const fFim = String(dataFim || '').trim().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fInicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fFim)) {
        return res.status(400).json({ error: 'Informe datas inicial e final válidas (AAAA-MM-DD).' });
      }
      if (fInicio > fFim) {
        return res.status(400).json({ error: 'A data inicial do período não pode ser maior que a data final.' });
      }
      const fimDay = Number(fFim.slice(8, 10));
      const fDia = Math.min(31, Math.max(1, fimDay || Number(diaFechamento || 25)));
      const cfgId = id || `folha_${fAno}_${fMes}`;

      const actorId = dbActor?.id || actor?.id || null;
      const actorNome = dbActor?.name || actor?.name || null;
      const actorMasp = dbActor?.masp || actor?.masp || null;

      // Resolve limites anuais vigentes para este ano (parâmetro anual -> payload -> padrão 36/240)
      const [paramRows]: any = await pool.query(
        `SELECT HORAS_AULA_MES as horasMes, HORAS_AULA_ANO as horasAno
         FROM GESTAO_CURSOS_FOLHA_PARAMETROS_ANUAIS
         WHERE ANO = ?
         LIMIT 1`,
        [fAno]
      );
      const paramRow = paramRows?.[0] || null;
      const fHorasMes =
        horasAulaMes != null && Number(horasAulaMes) >= 1
          ? Math.round(Number(horasAulaMes))
          : Number(paramRow?.horasMes || 36);
      const fHorasAno =
        horasAulaAno != null && Number(horasAulaAno) >= fHorasMes
          ? Math.round(Number(horasAulaAno))
          : Math.max(fHorasMes, Number(paramRow?.horasAno || 240));

      // Carrega estado anterior para trilha imutável de auditoria multi-ano
      const [prevRows]: any = await pool.query(
        `SELECT ID_GESTAO_CURSOS_FOLHA_CONFIG as id,
           DIA_FECHAMENTO_GESTAO_CURSOS_FOLHA_CONFIG as dia,
           DATE_FORMAT(DATA_INICIO_GESTAO_CURSOS_FOLHA_CONFIG, '%Y-%m-%d') as data_inicio_iso,
           DATE_FORMAT(DATA_FIM_GESTAO_CURSOS_FOLHA_CONFIG, '%Y-%m-%d') as data_fim_iso,
           HORAS_AULA_MES_GESTAO_CURSOS_FOLHA_CONFIG as horas_mes,
           HORAS_AULA_ANO_GESTAO_CURSOS_FOLHA_CONFIG as horas_ano
         FROM GESTAO_CURSOS_FOLHA_CONFIG
         WHERE ANO_GESTAO_CURSOS_FOLHA_CONFIG = ? AND MES_GESTAO_CURSOS_FOLHA_CONFIG = ?
         LIMIT 1`,
        [fAno, fMes]
      );
      const prevRow = prevRows?.[0] || null;
      const effectiveCfgId = prevRow?.id || cfgId;

      // Garante registro anual em GESTAO_CURSOS_FOLHA_PARAMETROS_ANUAIS para este ano
      await pool.query(
        `INSERT IGNORE INTO GESTAO_CURSOS_FOLHA_PARAMETROS_ANUAIS (
           ID_PARAMETRO, ANO, HORAS_AULA_MES, HORAS_AULA_ANO,
           CRIADO_POR_ID, CRIADO_POR_NOME, CRIADO_POR_MASP,
           ATUALIZADO_POR_ID, ATUALIZADO_POR_NOME, ATUALIZADO_POR_MASP
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `folha_param_${fAno}`,
          fAno,
          fHorasMes,
          fHorasAno,
          actorId,
          actorNome,
          actorMasp,
          actorId,
          actorNome,
          actorMasp
        ]
      );

      await pool.query(
        `INSERT INTO GESTAO_CURSOS_FOLHA_CONFIG (
           ID_GESTAO_CURSOS_FOLHA_CONFIG, ANO_GESTAO_CURSOS_FOLHA_CONFIG, MES_GESTAO_CURSOS_FOLHA_CONFIG,
           DIA_FECHAMENTO_GESTAO_CURSOS_FOLHA_CONFIG, DATA_INICIO_GESTAO_CURSOS_FOLHA_CONFIG, DATA_FIM_GESTAO_CURSOS_FOLHA_CONFIG,
           HORAS_AULA_MES_GESTAO_CURSOS_FOLHA_CONFIG, HORAS_AULA_ANO_GESTAO_CURSOS_FOLHA_CONFIG,
           CRIADO_POR_ID, CRIADO_POR_NOME, CRIADO_POR_MASP,
           ATUALIZADO_POR_ID, ATUALIZADO_POR_NOME, ATUALIZADO_POR_MASP,
           ATUALIZADO_EM_GESTAO_CURSOS_FOLHA_CONFIG
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
         ON DUPLICATE KEY UPDATE
           DIA_FECHAMENTO_GESTAO_CURSOS_FOLHA_CONFIG = VALUES(DIA_FECHAMENTO_GESTAO_CURSOS_FOLHA_CONFIG),
           DATA_INICIO_GESTAO_CURSOS_FOLHA_CONFIG = VALUES(DATA_INICIO_GESTAO_CURSOS_FOLHA_CONFIG),
           DATA_FIM_GESTAO_CURSOS_FOLHA_CONFIG = VALUES(DATA_FIM_GESTAO_CURSOS_FOLHA_CONFIG),
           HORAS_AULA_MES_GESTAO_CURSOS_FOLHA_CONFIG = VALUES(HORAS_AULA_MES_GESTAO_CURSOS_FOLHA_CONFIG),
           HORAS_AULA_ANO_GESTAO_CURSOS_FOLHA_CONFIG = VALUES(HORAS_AULA_ANO_GESTAO_CURSOS_FOLHA_CONFIG),
           ATUALIZADO_POR_ID = VALUES(ATUALIZADO_POR_ID),
           ATUALIZADO_POR_NOME = VALUES(ATUALIZADO_POR_NOME),
           ATUALIZADO_POR_MASP = VALUES(ATUALIZADO_POR_MASP),
           ATUALIZADO_EM_GESTAO_CURSOS_FOLHA_CONFIG = NOW()`,
        [
          effectiveCfgId,
          fAno,
          fMes,
          fDia,
          fInicio,
          fFim,
          fHorasMes,
          fHorasAno,
          actorId,
          actorNome,
          actorMasp,
          actorId,
          actorNome,
          actorMasp
        ]
      );

      // Registra no histórico imutável de fechamento da folha para auditoria multi-ano
      try {
        const histId = `fhist_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`.slice(0, 64);
        const operacao = prevRow ? 'EDITAR' : 'CRIAR';
        const ipOrigem = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim().slice(0, 64) || null;
        await pool.query(
          `INSERT INTO GESTAO_CURSOS_FOLHA_CONFIG_HISTORICO (
             ID_HISTORICO, FOLHA_CONFIG_ID, ANO, MES, OPERACAO,
             DIA_FECHAMENTO_ANTERIOR, DATA_INICIO_ANTERIOR, DATA_FIM_ANTERIOR,
             DIA_FECHAMENTO_NOVO, DATA_INICIO_NOVO, DATA_FIM_NOVO,
             HORAS_AULA_MES_ANTERIOR, HORAS_AULA_ANO_ANTERIOR,
             HORAS_AULA_MES_NOVO, HORAS_AULA_ANO_NOVO,
             ATUALIZADO_POR_ID, ATUALIZADO_POR_NOME, ATUALIZADO_POR_MASP, IP_ORIGEM, CRIADO_EM
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
          [
            histId,
            effectiveCfgId,
            fAno,
            fMes,
            operacao,
            prevRow ? Number(prevRow.dia) : null,
            prevRow ? (prevRow.data_inicio_iso || null) : null,
            prevRow ? (prevRow.data_fim_iso || null) : null,
            fDia,
            fInicio,
            fFim,
            prevRow ? Number(prevRow.horas_mes || 36) : null,
            prevRow ? Number(prevRow.horas_ano || 240) : null,
            fHorasMes,
            fHorasAno,
            actorId,
            actorNome,
            actorMasp,
            ipOrigem
          ]
        );
      } catch (histErr) {
        console.warn('Aviso ao gravar histórico de auditoria do fechamento da folha:', histErr);
      }

      // Recalcula o mês/ano de folha das horas-aula dentro desse intervalo
      try {
        await pool.query(
          `UPDATE GESTAO_CURSOS_HORAS_AULA
           SET ANO_FOLHA_GESTAO_CURSOS_HORAS_AULA = ?, MES_FOLHA_GESTAO_CURSOS_HORAS_AULA = ?
           WHERE DATA_AULA_GESTAO_CURSOS_HORAS_AULA BETWEEN ? AND ?`,
          [fAno, fMes, fInicio, fFim]
        );
      } catch {}

      const [savedRows]: any = await pool.query(
        `SELECT *,
           DATE_FORMAT(DATA_INICIO_GESTAO_CURSOS_FOLHA_CONFIG, '%Y-%m-%d') as data_inicio_iso,
           DATE_FORMAT(DATA_FIM_GESTAO_CURSOS_FOLHA_CONFIG, '%Y-%m-%d') as data_fim_iso
         FROM GESTAO_CURSOS_FOLHA_CONFIG
         WHERE ANO_GESTAO_CURSOS_FOLHA_CONFIG = ? AND MES_GESTAO_CURSOS_FOLHA_CONFIG = ?
         LIMIT 1`,
        [fAno, fMes]
      );
      const sr = savedRows?.[0];
      const savedConfig = sr
        ? {
            id: sr.ID_GESTAO_CURSOS_FOLHA_CONFIG,
            ano: Number(sr.ANO_GESTAO_CURSOS_FOLHA_CONFIG),
            mes: Number(sr.MES_GESTAO_CURSOS_FOLHA_CONFIG),
            diaFechamento: Number(sr.DIA_FECHAMENTO_GESTAO_CURSOS_FOLHA_CONFIG || fDia),
            dataInicio: sr.data_inicio_iso || fInicio,
            dataFim: sr.data_fim_iso || fFim,
            horasAulaMes: Number(sr.HORAS_AULA_MES_GESTAO_CURSOS_FOLHA_CONFIG || fHorasMes),
            horasAulaAno: Number(sr.HORAS_AULA_ANO_GESTAO_CURSOS_FOLHA_CONFIG || fHorasAno),
            criadoPorId: sr.CRIADO_POR_ID || null,
            criadoPorNome: sr.CRIADO_POR_NOME || null,
            criadoPorMasp: sr.CRIADO_POR_MASP || null,
            atualizadoPorId: sr.ATUALIZADO_POR_ID || null,
            atualizadoPorNome: sr.ATUALIZADO_POR_NOME || null,
            atualizadoPorMasp: sr.ATUALIZADO_POR_MASP || null,
            criadoEm: sr.CRIADO_EM_GESTAO_CURSOS_FOLHA_CONFIG,
            atualizadoEm: sr.ATUALIZADO_EM_GESTAO_CURSOS_FOLHA_CONFIG
          }
        : {
            id: effectiveCfgId,
            ano: fAno,
            mes: fMes,
            diaFechamento: fDia,
            dataInicio: fInicio,
            dataFim: fFim,
            horasAulaMes: fHorasMes,
            horasAulaAno: fHorasAno,
            criadoPorId: actorId,
            criadoPorNome: actorNome,
            criadoPorMasp: actorMasp,
            atualizadoPorId: actorId,
            atualizadoPorNome: actorNome,
            atualizadoPorMasp: actorMasp,
            atualizadoEm: new Date().toISOString()
          };

      return res.json({ success: true, id: savedConfig.id, config: savedConfig });
    } catch (err: any) {
      console.error('Erro em POST /gestao-cursos/folha-config:', err);
      return res.status(500).json({ error: err.message || 'Erro ao salvar configuração de folha.' });
    }
  });
}
