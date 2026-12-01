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
  departmentId: string;
  unitId: string;
  unitName: string;
  isCourseCoordinator: boolean;
  passwordHash: string;
}

async function fetchDbUser(pool: any, identifier: { id?: string; masp?: string }): Promise<VerifiedDbUser | null> {
  const cleanId = String(identifier.id || '').trim();
  const cleanMasp = String(identifier.masp || '').replace(/\D/g, '').trim();
  if (!cleanId && !cleanMasp) return null;

  const whereClause = cleanId ? 'u.ID_USUARIOS = ?' : 'u.MASP_USUARIOS = ?';
  const param = cleanId || cleanMasp;

  const [rows]: any = await pool.query(
    `SELECT
       u.ID_USUARIOS as id,
       u.NOME_USUARIOS as name,
       u.MASP_USUARIOS as masp,
       u.PERFIL_USUARIOS as role,
       u.DEPARTAMENTO_ID_USUARIOS as departmentId,
       u.UNIDADE_ID_USUARIOS as unitId,
       u.COORDENADOR_CURSO_USUARIOS as isCourseCoordinator,
       u.SENHA_USUARIOS as passwordHash,
       un.NOME_UNIDADES as unitName
     FROM USUARIOS u
     LEFT JOIN UNIDADES un ON un.ID_UNIDADES = u.UNIDADE_ID_USUARIOS
     WHERE ${whereClause}
     LIMIT 1`,
    [param]
  );

  if (!rows || rows.length === 0) return null;
  const r = rows[0];
  return {
    id: String(r.id),
    name: String(r.name || ''),
    masp: String(r.masp || ''),
    role: String(r.role || 'Policial'),
    departmentId: String(r.departmentId || ''),
    unitId: String(r.unitId || ''),
    unitName: String(r.unitName || ''),
    isCourseCoordinator: Boolean(r.isCourseCoordinator),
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

async function verifyMeafCoordinator(pool: any, actor: any): Promise<VerifiedDbUser | null> {
  if (!actor) return null;
  const dbUser = await fetchDbUser(pool, { id: actor.id, masp: actor.masp });
  if (!dbUser) return null;
  if (!dbUser.isCourseCoordinator) return null;
  if (!isMeafUnitNameOrId(dbUser.unitId, dbUser.unitName)) return null;
  return dbUser;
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
          ASSINATURA_PROFESSOR_HASH as assinaturaProfessorHash,
          ASSINATURA_PROFESSOR_EM as assinaturaProfessorEm,
          AULA_INICIADA_EM as aulaIniciadaEm,
          AULA_FECHADA_EM as aulaFechadaEm,
          DEVOLUCAO_ASSINADA_PROFESSOR_EM as devolucaoAssinadaProfessorEm,
          DEVOLUCAO_ASSINADA_COFRE_EM as devolucaoAssinadaCofreEm,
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
          QUANTIDADE_UTILIZADA as quantidadeUtilizada,
          QUANTIDADE_SOBRA_DEVOLVIDA as quantidadeSobraDevolvida,
          DEBITADA_COFRE as debitadaCofre,
          COFRE_DEVOLUCAO_ID as cofreDevolucaoId,
          DATA_DEBITO as dataDebito,
          DATA_DEVOLUCAO as dataDevolucao
        FROM GESTAO_CURSOS_REMESSA_MUNICOES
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
          quantidadeUtilizada: Number(rm.quantidadeUtilizada || 0),
          quantidadeSobraDevolvida: Number(rm.quantidadeSobraDevolvida || 0),
          debitadaCofre: Boolean(rm.debitadaCofre)
        });
        munMap.set(rm.remessaId, list);
      }

      const mapped = (remessasRows || []).map((r: any) => ({
        ...r,
        quantidadeAlunos: Number(r.quantidadeAlunos || 0),
        numeroAula: Number(r.numeroAula || 1),
        caixas: caixasMap.get(r.id) || [],
        municoes: munMap.get(r.id) || []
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

      const selectedCaixaIds: string[] = Array.isArray(caixaIds)
        ? Array.from(new Set(caixaIds.map((id: any) => String(id || '').trim()).filter(Boolean)))
        : [];
      const selectedMunicoes: Array<{
        estoqueMunicaoId: string;
        quantidadeEnviada: number;
        quantidadePrevista?: number;
      }> = Array.isArray(municoes)
        ? municoes
            .map((m: any) => ({
              estoqueMunicaoId: String(m?.estoqueMunicaoId || '').trim(),
              quantidadeEnviada: Math.trunc(Number(m?.quantidadeEnviada || 0)),
              quantidadePrevista: Math.trunc(Number(m?.quantidadePrevista || m?.quantidadeEnviada || 0))
            }))
            .filter(m => m.estoqueMunicaoId && m.quantidadeEnviada > 0)
        : [];

      if (selectedCaixaIds.length === 0 && selectedMunicoes.length === 0) {
        connection.release();
        return res.status(400).json({
          error: 'Selecione ao menos uma caixa (armas ou materiais) ou um lote de munição do Cofre Munições.'
        });
      }

      await connection.beginTransaction();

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
          connection.release();
          return res.status(404).json({ error: `Caixa não encontrada (${cId}).` });
        }
        const box = cRows[0];
        if (box.STATUS_CAIXA !== 'No Cofre') {
          await connection.rollback();
          connection.release();
          return res.status(409).json({
            error: `A caixa "${box.NOME_CAIXA}" não está disponível no cofre (status atual: ${box.STATUS_CAIXA}).`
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
          connection.release();
          return res.status(400).json({ error: `A caixa "${box.NOME_CAIXA}" está vazia.` });
        }

        const snapshotArr: any[] = [];
        for (const it of boxItems) {
          if (it.tipoItem === 'ARMA') {
            if (it.weaponStatus !== 'No Cofre') {
              await connection.rollback();
              connection.release();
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
              connection.release();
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

      // Validar munições selecionadas (sem debitar ainda — debita na assinatura do professor!)
      const munRowsToInsert: any[] = [];
      for (const mReq of selectedMunicoes) {
        const [stRows]: any = await connection.query(
          `SELECT
             e.ID_ESTOQUE_MUNICOES as id,
             e.CALIBRE_ID_ESTOQUE_MUNICOES as calibreId,
             e.COFRE_ID_ESTOQUE_MUNICOES as cofreId,
             e.UNIDADE_ID_ESTOQUE_MUNICOES as unitId,
             e.QUANTIDADE_ESTOQUE_MUNICOES as quantidade,
             e.FABRICANTE_ESTOQUE_MUNICOES as fabricante,
             e.LOTE_MUNICAO_ESTOQUE_MUNICOES as lote,
             e.TIPO_MUNICAO_ESTOQUE_MUNICOES as tipoMunicao,
             cal.NOME_CALIBRES as calibreNome,
             cof.CODIGO_COFRES as cofreCodigo,
             un.NOME_UNIDADES as unitName
           FROM ESTOQUE_MUNICOES e
           LEFT JOIN CALIBRES cal ON cal.ID_CALIBRES = e.CALIBRE_ID_ESTOQUE_MUNICOES
           LEFT JOIN COFRES cof ON cof.ID_COFRES = e.COFRE_ID_ESTOQUE_MUNICOES
           LEFT JOIN UNIDADES un ON un.ID_UNIDADES = e.UNIDADE_ID_ESTOQUE_MUNICOES
           WHERE e.ID_ESTOQUE_MUNICOES = ?`,
          [mReq.estoqueMunicaoId]
        );
        if (!stRows || stRows.length === 0) {
          await connection.rollback();
          connection.release();
          return res.status(400).json({ error: 'Estoque de munição selecionado não encontrado.' });
        }
        const st = stRows[0];
        if (!isMeafUnitNameOrId(st.unitId, st.unitName)) {
          await connection.rollback();
          connection.release();
          return res.status(400).json({
            error: `O estoque de munição (${st.calibreNome}) selecionado não pertence à unidade MEAF.`
          });
        }
        if (Number(st.quantidade || 0) < mReq.quantidadeEnviada) {
          await connection.rollback();
          connection.release();
          return res.status(400).json({
            error: `Saldo insuficiente de munição ${st.calibreNome} no cofre ${st.cofreCodigo || ''} (disponível: ${st.quantidade}, solicitado: ${mReq.quantidadeEnviada}).`
          });
        }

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
          quantidadeEnviada: mReq.quantidadeEnviada
        });
      }

      const equipeNomesFinal = String(professoresEquipeNomes || '').trim() || professor.name;

      await connection.query(
        `INSERT INTO GESTAO_CURSOS_REMESSAS
          (ID_REMESSA, PROTOCOLO, TIPO_CURSO, CURSO_ID, CURSO_NOME, TURMA_ID, TURMA_CODIGO, QUANTIDADE_ALUNOS,
           PLANO_AULA_ID, PLANO_AULA_NOME, NUMERO_AULA, TITULO_AULA, CLASSIFICACAO_AULA,
           UNIDADE_ID, DEPARTAMENTO_ID, STATUS_REMESSA,
           REMETENTE_USER_ID, REMETENTE_NOME, REMETENTE_MASP, ASSINATURA_REMETENTE_HASH, ASSINATURA_REMETENTE_EM,
           PROFESSOR_USER_ID, PROFESSOR_NOME, PROFESSOR_MASP, PROFESSORES_EQUIPE_NOMES, OBSERVACOES)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'AGUARDANDO_ASSINATURA_PROFESSOR', ?, ?, ?, ?, NOW(), ?, ?, ?, ?, ?)`,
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
             FABRICANTE, LOTE, TIPO_MUNICAO, QUANTIDADE_PREVISTA, QUANTIDADE_ENVIADA, DEBITADA_COFRE)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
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
            mr.quantidadeEnviada
          ]
        );
      }

      await connection.commit();
      connection.release();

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
      const { professorMasp, professorPassword } = req.body || {};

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

      const cleanMaspInput = String(professorMasp || '').replace(/\D/g, '').trim();
      const cleanProfMasp = String(professor.masp || '').replace(/\D/g, '').trim();
      if (cleanMaspInput && cleanProfMasp && cleanMaspInput !== cleanProfMasp) {
        await connection.rollback();
        connection.release();
        return res.status(403).json({
          error: `O MASP informado não corresponde ao professor designado (${professor.name}).`
        });
      }

      if (!checkUserPassword(professor, String(professorPassword || ''), hashPassword)) {
        await connection.rollback();
        connection.release();
        return res.status(401).json({
          error: 'Senha do professor incorreta. A movimentação só ocorre após assinatura eletrônica válida dos dois envolvidos.'
        });
      }

      const profDisplayNames = String(rem.PROFESSORES_EQUIPE_NOMES || professor.name).trim();
      const turmaLabel = String(rem.TURMA_CODIGO || '').trim();

      // 1) Processar caixas (Armas e Materiais)
      const [rcRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_REMESSA_CAIXAS WHERE REMESSA_ID = ?',
        [id]
      );

      for (const rc of rcRows || []) {
        const snapshotItems = safeJsonParse<any[]>(rc.ITENS_SNAPSHOT_JSON, []);

        for (const it of snapshotItems) {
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
            if (wRows[0].STATUS_ARMAS !== 'No Cofre') {
              await connection.rollback();
              connection.release();
              return res.status(409).json({
                error: `Arma S/N ${wRows[0].NUMERO_SERIE_ARMAS} não está mais "No Cofre" (status: ${wRows[0].STATUS_ARMAS}).`
              });
            }

            const locNote = `Em Aula | Turma: ${turmaLabel} | Professores: ${profDisplayNames} | Caixa: ${rc.CAIXA_NOME} | Prot.: ${rem.PROTOCOLO}`;
            await connection.query(
              `UPDATE ARMAS
               SET STATUS_ARMAS = 'Em Aula',
                   OBSERVACAO_LOCALIZACAO_ARMAS = ?,
                   LOCAL_ANTERIOR_COFRE_ID_ARMAS = COALESCE(COFRE_ID_ARMAS, LOCAL_ANTERIOR_COFRE_ID_ARMAS)
               WHERE ID_ARMAS = ?`,
              [locNote.slice(0, 490), it.armaId]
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
            const disp = Number(m.QUANTIDADE_DISPONIVEL_MATERIAIS || 0);
            if (disp < qty) {
              await connection.rollback();
              connection.release();
              return res.status(409).json({
                error: `Saldo insuficiente de "${m.NOME_MATERIAIS}" no Cofre de Materiais (disponível: ${disp}, necessário: ${qty}).`
              });
            }

            const entryNote = `Turma: ${turmaLabel} | Professores: ${profDisplayNames} | Caixa: ${rc.CAIXA_NOME} (${qty} un.)`;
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

        await connection.query(
          `UPDATE GESTAO_CURSOS_CAIXAS
           SET STATUS_CAIXA = 'Em Aula', REMESSA_ATIVA_ID = ?, TURMA_ATUAL = ?, PROFESSORES_ATUAIS = ?
           WHERE ID_CAIXA = ?`,
          [id, turmaLabel, profDisplayNames.slice(0, 490), rc.CAIXA_ID]
        );
      }

      // 2) Debitar munições do Cofre Munições (somente agora que os 2 assinaram!)
      const [rmRows]: any = await connection.query(
        'SELECT * FROM GESTAO_CURSOS_REMESSA_MUNICOES WHERE REMESSA_ID = ?',
        [id]
      );

      for (const rm of rmRows || []) {
        const qtyToDeduct = Math.max(0, Math.trunc(Number(rm.QUANTIDADE_ENVIADA || 0)));
        if (qtyToDeduct <= 0) continue;

        const [stRows]: any = await connection.query(
          `SELECT ID_ESTOQUE_MUNICOES, QUANTIDADE_ESTOQUE_MUNICOES, CALIBRE_ID_ESTOQUE_MUNICOES,
                  COFRE_ID_ESTOQUE_MUNICOES, DEPARTAMENTO_ID_ESTOQUE_MUNICOES, UNIDADE_ID_ESTOQUE_MUNICOES,
                  FABRICANTE_ESTOQUE_MUNICOES, TIPO_MUNICAO_ESTOQUE_MUNICOES, PESO_MUNICAO_ESTOQUE_MUNICOES,
                  LOTE_MUNICAO_ESTOQUE_MUNICOES, ANO_FABRICACAO_ESTOQUE_MUNICOES, DESTINACAO_ESTOQUE_MUNICOES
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
        try {
          await connection.query(
            `INSERT INTO MOVIMENTACOES_MUNICOES
              (ID_MOVIMENTACOES_MUNICOES, CALIBRE_ID_MOVIMENTACOES_MUNICOES, COFRE_ID_MOVIMENTACOES_MUNICOES,
               UNIDADE_ID_MOVIMENTACOES_MUNICOES, DEPARTAMENTO_ID_MOVIMENTACOES_MUNICOES,
               TIPO_MOVIMENTACOES_MUNICOES, QUANTIDADE_MOVIMENTACOES_MUNICOES,
               DESTINATARIO_OU_MOTIVO_MOVIMENTACOES_MUNICOES,
               FABRICANTE_MOVIMENTACOES_MUNICOES, TIPO_MUNICAO_MOVIMENTACOES_MUNICOES,
               PESO_MUNICAO_MOVIMENTACOES_MUNICOES, LOTE_MUNICAO_MOVIMENTACOES_MUNICOES,
               ANO_FABRICACAO_MOVIMENTACOES_MUNICOES, DESTINACAO_MOVIMENTACOES_MUNICOES,
               RESPONSAVEL_TIPO_MOVIMENTACOES_MUNICOES, RESPONSAVEL_USUARIO_ID_MOVIMENTACOES_MUNICOES,
               RESPONSAVEL_NOME_MOVIMENTACOES_MUNICOES, RESPONSAVEL_MASP_MOVIMENTACOES_MUNICOES,
               USUARIO_ID_MOVIMENTACOES_MUNICOES, NOME_USUARIO_MOVIMENTACOES_MUNICOES,
               OBSERVACAO_MOVIMENTACOES_MUNICOES, DATA_CRIACAO_MOVIMENTACOES_MUNICOES)
             VALUES (?, ?, ?, ?, ?, 'Saída', ?, ?, ?, ?, ?, ?, ?, ?, 'SISTEMA', ?, ?, ?, ?, ?, ?, NOW())`,
            [
              ammoMovId,
              st.CALIBRE_ID_ESTOQUE_MUNICOES,
              st.COFRE_ID_ESTOQUE_MUNICOES,
              st.UNIDADE_ID_ESTOQUE_MUNICOES || rem.UNIDADE_ID,
              st.DEPARTAMENTO_ID_ESTOQUE_MUNICOES || rem.DEPARTAMENTO_ID,
              qtyToDeduct,
              motivo.slice(0, 250),
              st.FABRICANTE_ESTOQUE_MUNICOES || null,
              st.TIPO_MUNICAO_ESTOQUE_MUNICOES || null,
              st.PESO_MUNICAO_ESTOQUE_MUNICOES || null,
              st.LOTE_MUNICAO_ESTOQUE_MUNICOES || null,
              st.ANO_FABRICACAO_ESTOQUE_MUNICOES || null,
              st.DESTINACAO_ESTOQUE_MUNICOES || null,
              professor.id,
              professor.name,
              professor.masp,
              rem.REMETENTE_USER_ID,
              rem.REMETENTE_NOME,
              `Protocolo ${rem.PROTOCOLO} • Dupla assinatura confirmada`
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
}
