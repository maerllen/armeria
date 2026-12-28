import crypto from 'crypto';
import type { Router, Request, Response } from 'express';
import {
  isInspetorOcupacao,
  isCoordenadorOuSubcoordenadorOcupacao,
  sanitizeOcupacaoEstrategica
} from '../types';

export interface PopRoutesDeps {
  getPool: () => any;
  insertAuditLog: (
    module: string,
    action: string,
    details: string,
    actor?: any,
    ip?: string
  ) => Promise<void>;
}

let popTablesEnsured = false;

export async function ensurePopTables(pool: any): Promise<void> {
  if (popTablesEnsured) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`POPS_OPERACIONAIS\` (
        \`ID_POP\` VARCHAR(64) NOT NULL,
        \`TIPO_POP\` ENUM('GERENCIA', 'APOIO') NOT NULL DEFAULT 'GERENCIA',
        \`IS_PADRAO\` TINYINT(1) NOT NULL DEFAULT 0,
        \`TITULO_POP\` VARCHAR(200) DEFAULT NULL,
        \`CODIGO_UNICO\` VARCHAR(40) DEFAULT NULL,
        \`ANO_REFERENCIA\` INT NOT NULL,
        \`MES_REFERENCIA\` INT NOT NULL,
        \`SEQUENCIAL_ANO\` INT DEFAULT NULL,
        \`STATUS_POP\` ENUM('ABERTO', 'ENCERRADO') NOT NULL DEFAULT 'ABERTO',
        \`POP_REFERENCIA_ID\` VARCHAR(64) DEFAULT NULL,
        \`POP_REFERENCIA_CODIGO\` VARCHAR(40) DEFAULT NULL,
        \`UNIDADE_CRIADORA_ID\` VARCHAR(64) NOT NULL,
        \`UNIDADE_CRIADORA_NOME\` VARCHAR(255) NOT NULL,
        \`DEPARTAMENTO_CRIADOR_ID\` VARCHAR(64) DEFAULT NULL,
        \`DEPARTAMENTO_CRIADOR_NOME\` VARCHAR(255) DEFAULT NULL,
        \`CRIADOR_ID\` VARCHAR(64) NOT NULL,
        \`CRIADOR_NOME\` VARCHAR(255) NOT NULL,
        \`CRIADOR_MASP\` VARCHAR(32) NOT NULL DEFAULT '',
        \`CRIADOR_CARGO\` VARCHAR(128) DEFAULT NULL,
        \`DATA_BRIEFING\` VARCHAR(10) DEFAULT NULL,
        \`HORA_BRIEFING\` VARCHAR(5) DEFAULT NULL,
        \`CIDADE_BRIEFING\` VARCHAR(160) DEFAULT NULL,
        \`ESTADO_BRIEFING\` VARCHAR(4) DEFAULT 'MG',
        \`ENDERECO_BRIEFING\` VARCHAR(400) DEFAULT NULL,
        \`BRIEFING_LAT\` DOUBLE DEFAULT NULL,
        \`BRIEFING_LNG\` DOUBLE DEFAULT NULL,
        \`DATA_SAIDA_UNIDADE\` VARCHAR(10) DEFAULT NULL,
        \`HORA_SAIDA_UNIDADE\` VARCHAR(5) DEFAULT NULL,
        \`CIDADE_OPERACAO_DESCONHECIDA\` TINYINT(1) NOT NULL DEFAULT 0,
        \`CIDADES_OPERACAO_JSON\` LONGTEXT DEFAULT NULL,
        \`DEPARTAMENTOS_OPERACAO_JSON\` LONGTEXT DEFAULT NULL,
        \`CIDADES_PERNOITE_JSON\` LONGTEXT DEFAULT NULL,
        \`HOSPEDAGENS_JSON\` LONGTEXT DEFAULT NULL,
        \`HOSPITAIS_JSON\` LONGTEXT DEFAULT NULL,
        \`CLINICAS_VETERINARIAS_JSON\` LONGTEXT DEFAULT NULL,
        \`AEROPORTOS_HELIPORTOS_JSON\` LONGTEXT DEFAULT NULL,
        \`LOCAIS_ENCERRAMENTO_JSON\` LONGTEXT DEFAULT NULL,
        \`CONTATO_LOGISTICA_JSON\` LONGTEXT DEFAULT NULL,
        \`PREVE_APOIO\` TINYINT(1) NOT NULL DEFAULT 0,
        \`APOIO_MESMO_DEPARTAMENTO\` TINYINT(1) NOT NULL DEFAULT 0,
        \`APOIO_OUTROS_DEPARTAMENTOS\` TINYINT(1) NOT NULL DEFAULT 0,
        \`UNIDADES_APOIO_JSON\` LONGTEXT DEFAULT NULL,
        \`DEPARTAMENTOS_APOIO_JSON\` LONGTEXT DEFAULT NULL,
        \`ALVOS_JSON\` LONGTEXT DEFAULT NULL,
        \`ORIGEM_DEMANDA\` VARCHAR(60) DEFAULT NULL,
        \`ORIGEM_DEMANDA_DESCRICAO\` VARCHAR(500) DEFAULT NULL,
        \`TIPO_DEMANDA\` VARCHAR(500) DEFAULT NULL,
        \`TIPOS_DEMANDA_JSON\` LONGTEXT DEFAULT NULL,
        \`ESCOLTA_MATERIAL_SUBTIPO\` VARCHAR(80) DEFAULT NULL,
        \`EQUIPES_UNIDADE_JSON\` LONGTEXT DEFAULT NULL,
        \`VIATURAS_JSON\` LONGTEXT DEFAULT NULL,
        \`AERONAVES_JSON\` LONGTEXT DEFAULT NULL,
        \`INFORMACOES_COMPLEMENTARES\` TEXT DEFAULT NULL,
        \`OBSERVACOES\` TEXT DEFAULT NULL,
        \`RELATORIO_OPERACAO_ID\` VARCHAR(64) DEFAULT NULL,
        \`RELATORIO_OPERACAO_TIPO\` VARCHAR(32) DEFAULT NULL,
        \`OPERACAO_CONCLUIDA\` TINYINT(1) NOT NULL DEFAULT 0,
        \`ENCERRADO_EM\` DATETIME DEFAULT NULL,
        \`ENCERRADO_POR_ID\` VARCHAR(64) DEFAULT NULL,
        \`ENCERRADO_POR_NOME\` VARCHAR(255) DEFAULT NULL,
        \`DATA_CRIACAO\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`DATA_ATUALIZACAO\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`ID_POP\`),
        UNIQUE KEY \`uq_pops_codigo_unico\` (\`CODIGO_UNICO\`),
        KEY \`idx_pops_tipo_status\` (\`TIPO_POP\`, \`STATUS_POP\`),
        KEY \`idx_pops_ano_mes\` (\`ANO_REFERENCIA\`, \`MES_REFERENCIA\`),
        KEY \`idx_pops_unidade_criadora\` (\`UNIDADE_CRIADORA_ID\`),
        KEY \`idx_pops_criador\` (\`CRIADOR_ID\`),
        KEY \`idx_pops_referencia_codigo\` (\`POP_REFERENCIA_CODIGO\`),
        KEY \`idx_pops_padrao\` (\`IS_PADRAO\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`POPS_SEQUENCIA_ANUAL\` (
        \`ANO\` INT NOT NULL,
        \`ULTIMO_NUMERO\` INT NOT NULL DEFAULT 0,
        \`DATA_ATUALIZACAO\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`ANO\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`GOOGLE_MAPS_API_QUOTA_MENSAL\` (
        \`ANO_MES\` CHAR(7) NOT NULL,
        \`SKU_KEY\` VARCHAR(48) NOT NULL,
        \`USADO\` INT NOT NULL DEFAULT 0,
        \`LIMITE_SEGURO\` INT NOT NULL,
        \`LIMITE_GRATUITO_GOOGLE\` INT NOT NULL,
        \`ATUALIZADO_EM\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`ANO_MES\`, \`SKU_KEY\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Migração idempotente de colunas adicionadas em POPS_OPERACIONAIS
    try {
      const [colRows]: any = await pool.query(
        `SELECT COLUMN_NAME, CHARACTER_MAXIMUM_LENGTH
         FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'POPS_OPERACIONAIS'`
      );
      const existingPopCols = new Set((colRows || []).map((c: any) => String(c.COLUMN_NAME || '').toUpperCase()));
      if (!existingPopCols.has('TIPOS_DEMANDA_JSON')) {
        await pool.query(
          'ALTER TABLE `POPS_OPERACIONAIS` ADD COLUMN `TIPOS_DEMANDA_JSON` LONGTEXT DEFAULT NULL AFTER `TIPO_DEMANDA`'
        );
      }
      if (!existingPopCols.has('LOCAIS_ENCERRAMENTO_JSON')) {
        await pool.query(
          'ALTER TABLE `POPS_OPERACIONAIS` ADD COLUMN `LOCAIS_ENCERRAMENTO_JSON` LONGTEXT DEFAULT NULL AFTER `AEROPORTOS_HELIPORTOS_JSON`'
        );
      }
      if (!existingPopCols.has('CONTATO_LOGISTICA_JSON')) {
        await pool.query(
          'ALTER TABLE `POPS_OPERACIONAIS` ADD COLUMN `CONTATO_LOGISTICA_JSON` LONGTEXT DEFAULT NULL AFTER `LOCAIS_ENCERRAMENTO_JSON`'
        );
      }
      if (!existingPopCols.has('OPERACAO_CONCLUIDA')) {
        await pool.query(
          'ALTER TABLE `POPS_OPERACIONAIS` ADD COLUMN `OPERACAO_CONCLUIDA` TINYINT(1) NOT NULL DEFAULT 0 AFTER `RELATORIO_OPERACAO_TIPO`'
        );
      }
      const v4PopCols: Array<[string, string]> = [
        ['AUTORIDADE_RESPONSAVEL_JSON', 'LONGTEXT DEFAULT NULL'],
        ['GESTORES_AUXILIARES_JSON', 'LONGTEXT DEFAULT NULL'],
        ['PERNOITE_MODO', "VARCHAR(30) NOT NULL DEFAULT 'UNICO'"],
        ['PERNOITE_POR_DEPARTAMENTO_JSON', 'LONGTEXT DEFAULT NULL'],
        ['EMPREGO_CANINO', 'TINYINT(1) NOT NULL DEFAULT 0'],
        ['APOIO_AEROTATICO', 'TINYINT(1) NOT NULL DEFAULT 0'],
        ['LIBERAR_COORDENADAS_AEREO_24H', 'TINYINT(1) NOT NULL DEFAULT 0'],
        ['PERNOITE_AERONAVE_JSON', 'LONGTEXT DEFAULT NULL'],
        ['PONTOS_TATICOS_AEREO_JSON', 'LONGTEXT DEFAULT NULL'],
        ['CIDADE_SUGESTAO_PERNOITE_AEREO_JSON', 'LONGTEXT DEFAULT NULL'],
        ['CONTATOS_LOGISTICA_APOIO_JSON', 'LONGTEXT DEFAULT NULL'],
        ['LOCAL_ENCERRAMENTO_SELECIONADO_ID', 'VARCHAR(100) DEFAULT NULL'],
        ['BRIEFING_NA_PROPRIA_UNIDADE', 'TINYINT(1) NOT NULL DEFAULT 0'],
        ['GRUPOS_HOSPEDAGEM_JSON', 'LONGTEXT DEFAULT NULL'],
        ['SINOPSE_ENCERRAMENTO', 'VARCHAR(200) DEFAULT NULL'],
        ['RESUMO_ENCERRAMENTO_JSON', 'LONGTEXT DEFAULT NULL']
      ];
      for (const [col, def] of v4PopCols) {
        if (!existingPopCols.has(col)) {
          await pool.query(`ALTER TABLE \`POPS_OPERACIONAIS\` ADD COLUMN \`${col}\` ${def}`);
        }
      }
      try {
        const [idxRows]: any = await pool.query(
          `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'POPS_OPERACIONAIS' AND INDEX_NAME = 'idx_pops_ref_dept'`
        );
        if (Number(idxRows?.[0]?.cnt || 0) === 0) {
          await pool.query(
            'CREATE INDEX `idx_pops_ref_dept` ON `POPS_OPERACIONAIS` (`TIPO_POP`, `POP_REFERENCIA_ID`, `DEPARTAMENTO_CRIADOR_ID`, `UNIDADE_CRIADORA_ID`)'
          );
        }
      } catch (_) {
        // Ignore if index already exists
      }
      const tipoCol = (colRows || []).find((c: any) => String(c.COLUMN_NAME || '').toUpperCase() === 'TIPO_DEMANDA');
      if (tipoCol && Number(tipoCol.CHARACTER_MAXIMUM_LENGTH || 0) < 500) {
        await pool.query(
          'ALTER TABLE `POPS_OPERACIONAIS` MODIFY COLUMN `TIPO_DEMANDA` VARCHAR(500) DEFAULT NULL'
        );
      }
    } catch (_) {
      // Ignore if already up to date
    }

    const reportTables = [
      'RELATORIOS_OPERACOES_POLICIAL',
      'RELATORIOS_OPERACOES_CAT',
      'RELATORIOS_OPERACOES_CANIL'
    ];
    for (const tbl of reportTables) {
      try {
        const [tblRows]: any = await pool.query(
          `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
          [tbl]
        );
        if (Number(tblRows?.[0]?.cnt || 0) === 0) continue;

        const baseExtraCols: Array<[string, string]> = [
          ['POP_ID', 'VARCHAR(64) DEFAULT NULL'],
          ['POP_CODIGO', 'VARCHAR(40) DEFAULT NULL'],
          ['DATA_TERMINO_OPERACAO', 'VARCHAR(10) DEFAULT NULL'],
          ['HORA_TERMINO_OPERACAO', 'VARCHAR(5) DEFAULT NULL'],
          ['DATA_RETORNO_BASE', 'VARCHAR(10) DEFAULT NULL'],
          ['HORA_RETORNO_BASE', 'VARCHAR(5) DEFAULT NULL'],
          ['LOCAL_ENCERRAMENTO_JSON', 'LONGTEXT DEFAULT NULL'],
          ['LOCAL_ENCERRAMENTO_NAO_LISTADO', 'TINYINT(1) NOT NULL DEFAULT 0'],
          ['LOCAL_ENCERRAMENTO_MOTIVO_OUTRO', 'VARCHAR(300) DEFAULT NULL'],
          ['HORARIOS_DIFERENTES_POP', 'TINYINT(1) NOT NULL DEFAULT 0'],
          ['MOTIVO_ALTERACAO_HORARIOS_POP', 'VARCHAR(300) DEFAULT NULL'],
          ['DISTANCIA_PERCORRIDA_KM', 'DOUBLE DEFAULT NULL'],
          ['DISTANCIA_SUGERIDA_KM', 'DOUBLE DEFAULT NULL'],
          ['DISTANCIA_DETALHES_JSON', 'LONGTEXT DEFAULT NULL'],
          ['TEMPO_VIAGEM_INTEGRAL_MIN', 'INT DEFAULT NULL'],
          ['HORAS_DISPONIVEIS_OPERACAO', 'VARCHAR(32) DEFAULT NULL']
        ];
        if (tbl === 'RELATORIOS_OPERACOES_CANIL') {
          baseExtraCols.push(
            ['DATA_SAIDA_BASE', 'VARCHAR(10) DEFAULT NULL'],
            ['HORA_SAIDA_BASE', 'VARCHAR(5) DEFAULT NULL']
          );
        }

        const [existingCols]: any = await pool.query(
          `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
          [tbl]
        );
        const colSet = new Set((existingCols || []).map((c: any) => String(c.COLUMN_NAME || '').toUpperCase()));

        for (const [col, def] of baseExtraCols) {
          if (!colSet.has(col)) {
            await pool.query(`ALTER TABLE \`${tbl}\` ADD COLUMN \`${col}\` ${def}`);
          }
        }
      } catch (_) {
        // Ignore if table not yet initialized
      }
    }

    popTablesEnsured = true;
  } catch (err) {
    console.error('[POP] Erro ao garantir tabelas POP:', err);
  }
}

function safeJsonParse<T>(raw: any, fallback: T): T {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw as T;
  try {
    const parsed = JSON.parse(String(raw));
    return (parsed ?? fallback) as T;
  } catch {
    return fallback;
  }
}

function getBrasiliaYearMonth(dateIso?: string | null): { ano: number; mes: number } {
  const clean = String(dateIso || '').trim();
  const match = clean.match(/^(\d{4})-(\d{2})/);
  if (match) {
    const ano = Number(match[1]);
    const mes = Number(match[2]);
    if (ano >= 2000 && ano <= 2100 && mes >= 1 && mes <= 12) {
      return { ano, mes };
    }
  }
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit'
    }).formatToParts(new Date());
    const ano = Number(parts.find(p => p.type === 'year')?.value || new Date().getFullYear());
    const mes = Number(parts.find(p => p.type === 'month')?.value || new Date().getMonth() + 1);
    return { ano, mes };
  } catch {
    const now = new Date();
    return { ano: now.getFullYear(), mes: now.getMonth() + 1 };
  }
}

function randomUppercaseLetters(len: number): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

async function generateUniquePopCode(
  pool: any,
  ano: number
): Promise<{ codigoUnico: string; sequencialAno: number }> {
  await pool.query(
    `INSERT INTO POPS_SEQUENCIA_ANUAL (ANO, ULTIMO_NUMERO)
     VALUES (?, 1)
     ON DUPLICATE KEY UPDATE ULTIMO_NUMERO = LAST_INSERT_ID(ULTIMO_NUMERO + 1)`,
    [ano]
  );
  const [seqRows]: any = await pool.query('SELECT LAST_INSERT_ID() AS seq');
  let seq = Number(seqRows?.[0]?.seq || 0);
  if (!seq) {
    const [curRows]: any = await pool.query(
      'SELECT ULTIMO_NUMERO AS seq FROM POPS_SEQUENCIA_ANUAL WHERE ANO = ? LIMIT 1',
      [ano]
    );
    seq = Number(curRows?.[0]?.seq || 1);
  }

  const seqPadded = String(seq).padStart(6, '0');
  for (let attempt = 0; attempt < 25; attempt++) {
    const suffix = randomUppercaseLetters(5);
    const candidate = `${ano}-${seqPadded}-${suffix}`;
    const [exists]: any = await pool.query(
      'SELECT ID_POP FROM POPS_OPERACIONAIS WHERE CODIGO_UNICO = ? LIMIT 1',
      [candidate]
    );
    if (!exists || exists.length === 0) {
      return { codigoUnico: candidate, sequencialAno: seq };
    }
  }
  const fallback = `${ano}-${seqPadded}-${randomUppercaseLetters(5)}`;
  return { codigoUnico: fallback, sequencialAno: seq };
}

function mapPopRow(r: any) {
  return {
    id: r.ID_POP,
    tipoPop: r.TIPO_POP || 'GERENCIA',
    isPadrao: Boolean(r.IS_PADRAO),
    tituloPop: r.TITULO_POP || '',
    codigoUnico: r.CODIGO_UNICO || null,
    anoReferencia: Number(r.ANO_REFERENCIA || new Date().getFullYear()),
    mesReferencia: Number(r.MES_REFERENCIA || new Date().getMonth() + 1),
    sequencialAno: r.SEQUENCIAL_ANO != null ? Number(r.SEQUENCIAL_ANO) : null,
    status: r.STATUS_POP || 'ABERTO',
    popReferenciaId: r.POP_REFERENCIA_ID || null,
    popReferenciaCodigo: r.POP_REFERENCIA_CODIGO || null,
    unidadeCriadoraId: r.UNIDADE_CRIADORA_ID || '',
    unidadeCriadoraNome: r.UNIDADE_CRIADORA_NOME || '',
    departamentoCriadorId: r.DEPARTAMENTO_CRIADOR_ID || '',
    departamentoCriadorNome: r.DEPARTAMENTO_CRIADOR_NOME || '',
    criadorId: r.CRIADOR_ID || '',
    criadorNome: r.CRIADOR_NOME || '',
    criadorMasp: r.CRIADOR_MASP || '',
    criadorCargo: r.CRIADOR_CARGO || '',
    autoridadeResponsavel: safeJsonParse(r.AUTORIDADE_RESPONSAVEL_JSON, null),
    gestoresAuxiliares: safeJsonParse(r.GESTORES_AUXILIARES_JSON, []),
    dataBriefing: r.DATA_BRIEFING || '',
    horaBriefing: r.HORA_BRIEFING || '',
    cidadeBriefing: r.CIDADE_BRIEFING || '',
    estadoBriefing: r.ESTADO_BRIEFING || 'MG',
    enderecoBriefing: r.ENDERECO_BRIEFING || '',
    briefingNaPropriaUnidade: Boolean(r.BRIEFING_NA_PROPRIA_UNIDADE),
    briefingLat: r.BRIEFING_LAT != null ? Number(r.BRIEFING_LAT) : null,
    briefingLng: r.BRIEFING_LNG != null ? Number(r.BRIEFING_LNG) : null,
    dataSaidaUnidade: r.DATA_SAIDA_UNIDADE || '',
    horaSaidaUnidade: r.HORA_SAIDA_UNIDADE || '',
    cidadeOperacaoDesconhecida: Boolean(r.CIDADE_OPERACAO_DESCONHECIDA),
    cidadesOperacao: safeJsonParse(r.CIDADES_OPERACAO_JSON, []),
    departamentosOperacao: safeJsonParse(r.DEPARTAMENTOS_OPERACAO_JSON, []),
    pernoiteModo: r.PERNOITE_MODO === 'POR_DEPARTAMENTO' ? 'POR_DEPARTAMENTO' : 'UNICO',
    gruposHospedagem: safeJsonParse(r.GRUPOS_HOSPEDAGEM_JSON, []),
    pernoitePorDepartamento: safeJsonParse(r.PERNOITE_POR_DEPARTAMENTO_JSON, []),
    cidadesPernoite: safeJsonParse(r.CIDADES_PERNOITE_JSON, []),
    hospedagens: safeJsonParse(r.HOSPEDAGENS_JSON, []),
    empregoCanino: Boolean(r.EMPREGO_CANINO),
    apoioAerotatico: Boolean(r.APOIO_AEROTATICO),
    liberarCoordenadasAereo24h: Boolean(r.LIBERAR_COORDENADAS_AEREO_24H),
    hospitais: safeJsonParse(r.HOSPITAIS_JSON, []),
    clinicasVeterinarias: safeJsonParse(r.CLINICAS_VETERINARIAS_JSON, []),
    aeroportosHeliportos: safeJsonParse(r.AEROPORTOS_HELIPORTOS_JSON, []),
    pernoiteAeronave: safeJsonParse(r.PERNOITE_AERONAVE_JSON, []),
    pontosTaticosAereo: safeJsonParse(r.PONTOS_TATICOS_AEREO_JSON, []),
    cidadeSugestaoPernoiteAereo: safeJsonParse(r.CIDADE_SUGESTAO_PERNOITE_AEREO_JSON, null),
    locaisEncerramento: normalizeLocaisEncerramento(safeJsonParse(r.LOCAIS_ENCERRAMENTO_JSON, [])),
    localEncerramentoSelecionadoId: r.LOCAL_ENCERRAMENTO_SELECIONADO_ID || null,
    contatoLogistica: safeJsonParse(r.CONTATO_LOGISTICA_JSON, null),
    contatosLogisticaApoio: safeJsonParse(r.CONTATOS_LOGISTICA_APOIO_JSON, []),
    preveApoio: Boolean(r.PREVE_APOIO),
    apoioMesmoDepartamento: Boolean(r.APOIO_MESMO_DEPARTAMENTO),
    apoioOutrosDepartamentos: Boolean(r.APOIO_OUTROS_DEPARTAMENTOS),
    unidadesApoio: safeJsonParse(r.UNIDADES_APOIO_JSON, []),
    departamentosApoio: safeJsonParse(r.DEPARTAMENTOS_APOIO_JSON, []),
    alvos: safeJsonParse(r.ALVOS_JSON, []),
    origemDemanda: r.ORIGEM_DEMANDA || '',
    origemDemandaDescricao: r.ORIGEM_DEMANDA_DESCRICAO || '',
    ...(() => {
      const parsedTipos = safeJsonParse<string[]>(r.TIPOS_DEMANDA_JSON, [])
        .map(t => String(t || '').trim())
        .filter(Boolean);
      const legacyTipo = String(r.TIPO_DEMANDA || '').trim();
      const tiposDemanda =
        parsedTipos.length > 0
          ? parsedTipos
          : legacyTipo
          ? legacyTipo.split(',').map(s => s.trim()).filter(Boolean)
          : [];
      return {
        tiposDemanda,
        tipoDemanda: tiposDemanda.join(', ') || legacyTipo
      };
    })(),
    escoltaMaterialSubtipo: r.ESCOLTA_MATERIAL_SUBTIPO || '',
    equipesUnidade: safeJsonParse(r.EQUIPES_UNIDADE_JSON, []),
    viaturas: safeJsonParse(r.VIATURAS_JSON, []),
    aeronaves: safeJsonParse(r.AERONAVES_JSON, []),
    informacoesComplementares: r.INFORMACOES_COMPLEMENTARES || '',
    observacoes: r.OBSERVACOES || '',
    operacaoConcluida: Boolean(r.OPERACAO_CONCLUIDA),
    relatorioOperacaoId: r.RELATORIO_OPERACAO_ID || null,
    relatorioOperacaoTipo: r.RELATORIO_OPERACAO_TIPO || null,
    encerradoEm: r.ENCERRADO_EM ? new Date(r.ENCERRADO_EM).toISOString() : null,
    encerradoPorId: r.ENCERRADO_POR_ID || null,
    encerradoPorNome: r.ENCERRADO_POR_NOME || null,
    sinopseEncerramento: r.SINOPSE_ENCERRAMENTO || null,
    resumoEncerramento: safeJsonParse(r.RESUMO_ENCERRAMENTO_JSON, null),
    createdAt: r.DATA_CRIACAO ? new Date(r.DATA_CRIACAO).toISOString() : new Date().toISOString(),
    updatedAt: r.DATA_ATUALIZACAO ? new Date(r.DATA_ATUALIZACAO).toISOString() : undefined
  };
}

function normalizeLocaisEncerramento(raw: any[]): any[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((loc: any) => {
    const rawTipos = Array.isArray(loc?.tiposDescricao)
      ? loc.tiposDescricao.map((t: any) => String(t || '').trim()).filter(Boolean)
      : [];
    const fallbackSingle = String(loc?.tipoDescricao || loc?.descricaoTipo || '').trim();
    const tiposDescricao =
      rawTipos.length > 0
        ? Array.from(new Set(rawTipos))
        : fallbackSingle
        ? [fallbackSingle]
        : ['Todos'];
    return {
      ...loc,
      tiposDescricao,
      tipoDescricao: tiposDescricao[0],
      descricaoTipo: tiposDescricao[0]
    };
  });
}

function syncPernoitePorDepartamentoFromGrupos(
  grupos: any[],
  unidadesApoio: any[],
  departamentosApoio: any[],
  existingEntries: any[]
): any[] {
  const safeGrupos = Array.isArray(grupos) ? grupos : [];
  if (safeGrupos.length === 0) {
    return Array.isArray(existingEntries) ? existingEntries : [];
  }
  const grupoById = new Map<string, any>();
  for (const g of safeGrupos) {
    if (g?.id) grupoById.set(String(g.id), g);
  }

  const byDept = new Map<string, any>();
  for (const entry of Array.isArray(existingEntries) ? existingEntries : []) {
    if (entry?.departmentId && !entry?.grupoHospedagemId) {
      byDept.set(String(entry.departmentId), entry);
    }
  }

  for (const dept of Array.isArray(departamentosApoio) ? departamentosApoio : []) {
    const gid = String(dept?.grupoHospedagemId || '').trim();
    if (!gid || !dept?.departmentId) continue;
    const grp = grupoById.get(gid);
    if (!grp) continue;
    const cidades = grp.cidade?.municipio ? [grp.cidade] : [];
    byDept.set(String(dept.departmentId), {
      departmentId: String(dept.departmentId),
      departmentName: String(dept.departmentName || ''),
      departmentSigla: dept.departmentSigla || undefined,
      grupoHospedagemId: gid,
      cidade: grp.cidade || null,
      cidadesPernoite: cidades,
      hospedagens: Array.isArray(grp.hospedagens) ? grp.hospedagens : []
    });
  }

  for (const u of Array.isArray(unidadesApoio) ? unidadesApoio : []) {
    const gid = String(u?.grupoHospedagemId || '').trim();
    const deptId = String(u?.departmentId || '').trim();
    if (!gid || !deptId || byDept.has(deptId)) continue;
    const grp = grupoById.get(gid);
    if (!grp) continue;
    const cidades = grp.cidade?.municipio ? [grp.cidade] : [];
    byDept.set(deptId, {
      departmentId: deptId,
      departmentName: String(u.departmentName || ''),
      grupoHospedagemId: gid,
      cidade: grp.cidade || null,
      cidadesPernoite: cidades,
      hospedagens: Array.isArray(grp.hospedagens) ? grp.hospedagens : []
    });
  }

  return Array.from(byDept.values());
}

const UNIT_ONLY_OCUPACOES = new Set([
  'subinspetor',
  'sub inspetor',
  'chefe de equipe',
  '2º chefe de equipe',
  '2o chefe de equipe',
  'delegado titular'
]);

function isActorDepartmentWidePopManager(actorCtx: PopActorContext): boolean {
  if (actorCtx.isGeral) return true;
  if (!actorCtx.hasMultiUnitScope) return false;
  const normOcup = normalizeUnitLabel(actorCtx.ocupacaoEstrategica || '');
  if (normOcup && UNIT_ONLY_OCUPACOES.has(normOcup)) return false;
  return true;
}

async function validateSupportTeamAssignments(
  pool: any,
  actorCtx: PopActorContext,
  alvos: any[],
  explicitOwnerUnitId?: string | null
): Promise<{ valid: boolean; error?: string }> {
  if (actorCtx.isGeral) return { valid: true };

  const deptWide = isActorDepartmentWidePopManager(actorCtx);
  const unitIdsToVerify = new Set<string>();
  const cleanExplicitOwner = String(explicitOwnerUnitId || '').trim();

  if (cleanExplicitOwner) {
    if (!deptWide && actorCtx.unitId && cleanExplicitOwner !== actorCtx.unitId) {
      return {
        valid: false,
        error:
          'Acesso negado: usuário vinculado apenas à sua própria unidade não pode criar POP de Apoio para outra unidade.'
      };
    }
    unitIdsToVerify.add(cleanExplicitOwner);
  }

  for (const alvo of Array.isArray(alvos) ? alvos : []) {
    for (const eq of getAllAlvoEquipes(alvo)) {
      if (!eq) continue;
      if (eq.origem === 'EXTERNO') {
        return {
          valid: false,
          error: 'Em POP de Apoio não é permitido designar departamentos externos.'
        };
      }
      const eqUnitId = String(eq.unitId || '').trim();
      if (!eqUnitId) continue;

      if (!deptWide && actorCtx.unitId && eqUnitId !== actorCtx.unitId) {
        return {
          valid: false,
          error:
            'Acesso negado: seu privilégio permite designar apenas equipes da sua unidade vinculada neste POP de Apoio.'
        };
      }
      unitIdsToVerify.add(eqUnitId);
    }
  }

  if (unitIdsToVerify.size > 0 && actorCtx.departmentId) {
    const ids = Array.from(unitIdsToVerify);
    const placeholders = ids.map(() => '?').join(',');
    const [uRows]: any = await pool.query(
      `SELECT ID_UNIDADES, NOME_UNIDADES, DEPARTAMENTO_ID_UNIDADES FROM UNIDADES WHERE ID_UNIDADES IN (${placeholders})`,
      ids
    );
    const unitMap = new Map<string, any>();
    for (const r of uRows || []) {
      unitMap.set(String(r.ID_UNIDADES), r);
    }
    for (const uid of ids) {
      const uRec = unitMap.get(uid);
      if (uRec && String(uRec.DEPARTAMENTO_ID_UNIDADES || '').trim() !== actorCtx.departmentId) {
        return {
          valid: false,
          error: `Acesso negado: a unidade "${uRec.NOME_UNIDADES || uid}" pertence a outro departamento. Você só pode designar equipes do seu próprio departamento/unidade.`
        };
      }
    }
  }

  return { valid: true };
}

function parseFlightHoursToMinutes(val?: string | null): number {
  const s = String(val || '').trim();
  if (!s) return 0;
  const match = s.match(/^(\d+):(\d{1,2})/);
  if (match) {
    return Number(match[1]) * 60 + Number(match[2]);
  }
  const num = Number(s.replace(',', '.'));
  return Number.isFinite(num) && num > 0 ? Math.round(num * 60) : 0;
}

async function computePopEncerramentoResumo(pool: any, gerenciaPop: any): Promise<any> {
  const [apoioRows]: any = await pool.query(
    `SELECT * FROM POPS_OPERACIONAIS
     WHERE TIPO_POP = 'APOIO'
       AND (POP_REFERENCIA_ID = ? OR (POP_REFERENCIA_CODIGO IS NOT NULL AND ? IS NOT NULL AND UPPER(POP_REFERENCIA_CODIGO) = UPPER(?)))
     ORDER BY DATA_CRIACAO ASC`,
    [gerenciaPop.id, gerenciaPop.codigoUnico || null, gerenciaPop.codigoUnico || null]
  );
  const childApoios = (apoioRows || []).map(mapPopRow);
  const allPops = [gerenciaPop, ...childApoios];
  const allPopIds = allPops.map(p => p.id).filter(Boolean);

  const polReports: any[] = [];
  const catReports: any[] = [];
  const canilReports: any[] = [];

  if (allPopIds.length > 0) {
    const placeholders = allPopIds.map(() => '?').join(',');
    try {
      const [rows]: any = await pool.query(
        `SELECT * FROM RELATORIOS_OPERACOES_POLICIAL WHERE POP_ID IN (${placeholders})`,
        allPopIds
      );
      if (Array.isArray(rows)) polReports.push(...rows);
    } catch {}
    try {
      const [rows]: any = await pool.query(
        `SELECT * FROM RELATORIOS_OPERACOES_CAT WHERE POP_ID IN (${placeholders})`,
        allPopIds
      );
      if (Array.isArray(rows)) catReports.push(...rows);
    } catch {}
    try {
      const [rows]: any = await pool.query(
        `SELECT * FROM RELATORIOS_OPERACOES_CANIL WHERE POP_ID IN (${placeholders})`,
        allPopIds
      );
      if (Array.isArray(rows)) canilReports.push(...rows);
    } catch {}
  }

  const officerSet = new Set<string>();
  const vehicleSet = new Set<string>();
  const aircraftSet = new Set<string>();
  let fallbackOfficerCount = 0;
  let totalAnimais = 0;
  let tempoVooTotalMin = 0;
  let distanciaTotalKm = 0;

  const presosDetalhes: any[] = [];
  const materiaisApreendidos: any[] = [];
  let extraPresosCount = 0;

  const addOfficer = (item: any) => {
    const key = String(item?.userId || item?.id || item?.masp || item?.name || item?.nome || '').trim().toLowerCase();
    if (key) officerSet.add(key);
  };
  const addVehicle = (v: any) => {
    const key = String(v?.placa || v?.id || v?.descricao || (typeof v === 'string' ? v : '')).trim().toUpperCase();
    if (key) vehicleSet.add(key);
  };
  const addAircraft = (a: any) => {
    const key = String(a?.prefixo || a?.id || a?.descricao || (typeof a === 'string' ? a : '')).trim().toUpperCase();
    if (key) aircraftSet.add(key);
  };

  const distanciasPorUnidade: any[] = [];

  for (const p of allPops) {
    const unitOfficers = new Set<string>();
    const unitVehicles = new Set<string>();
    const unitAircraft = new Set<string>();
    let unitAnimais = 0;
    let unitFallbackOfficers = 0;

    for (const eq of Array.isArray(p.equipesUnidade) ? p.equipesUnidade : []) {
      for (const m of Array.isArray(eq?.membros) ? eq.membros : []) {
        addOfficer(m);
        const k = String(m?.userId || m?.masp || m?.name || '').trim().toLowerCase();
        if (k) unitOfficers.add(k);
      }
    }
    for (const v of Array.isArray(p.viaturas) ? p.viaturas : []) {
      addVehicle(v);
      const k = String(v?.placa || v?.id || v?.descricao || '').trim().toUpperCase();
      if (k) unitVehicles.add(k);
    }
    for (const a of Array.isArray(p.aeronaves) ? p.aeronaves : []) {
      addAircraft(a);
      const k = String(a?.prefixo || a?.id || a?.descricao || '').trim().toUpperCase();
      if (k) unitAircraft.add(k);
    }
    for (const alvo of Array.isArray(p.alvos) ? p.alvos : []) {
      if (alvo?.guia?.userId || alvo?.guia?.name) {
        addOfficer(alvo.guia);
      }
      for (const eq of getAllAlvoEquipes(alvo)) {
        const mems = Array.isArray(eq?.membros) ? eq.membros : [];
        if (mems.length > 0) {
          for (const m of mems) {
            addOfficer(m);
            const k = String(m?.userId || m?.masp || m?.name || '').trim().toLowerCase();
            if (k) unitOfficers.add(k);
          }
        } else if (Number(eq?.quantidadePoliciais || 0) > 0) {
          unitFallbackOfficers += Number(eq.quantidadePoliciais);
        }
        if (Number(eq?.quantidadeCaes || 0) > 0) {
          unitAnimais += Number(eq.quantidadeCaes);
        }
        for (const v of Array.isArray(eq?.viaturas) ? eq.viaturas : []) {
          addVehicle(v);
          const k = String(v?.placa || v?.id || v?.descricao || '').trim().toUpperCase();
          if (k) unitVehicles.add(k);
        }
      }
    }

    // Relatórios vinculados diretamente a este POP
    const pPol = polReports.filter(r => String(r.POP_ID || '') === p.id);
    const pCat = catReports.filter(r => String(r.POP_ID || '') === p.id);
    const pCanil = canilReports.filter(r => String(r.POP_ID || '') === p.id);

    let unitKm = 0;
    let unitVooMin = 0;
    let relId: string | null = p.relatorioOperacaoId || null;
    let relTipo: string | null = p.relatorioOperacaoTipo || null;

    for (const r of pPol) {
      relId = relId || r.ID_REL_OP_POL;
      relTipo = relTipo || 'POLICIAL';
      const km = Number(r.DISTANCIA_PERCORRIDA_KM ?? r.DISTANCIA_SUGERIDA_KM ?? 0);
      if (Number.isFinite(km) && km > 0) unitKm += km;
      for (const op of safeJsonParse<any[]>(r.OPERADORES_JSON, [])) {
        addOfficer(op);
        const k = String(op?.userId || op?.id || op?.masp || op?.name || op?.nome || '').trim().toLowerCase();
        if (k) unitOfficers.add(k);
      }
      for (const v of safeJsonParse<any[]>(r.VIATURAS_JSON, [])) {
        addVehicle(v);
        const k = String(v?.placa || v?.id || v?.descricao || '').trim().toUpperCase();
        if (k) unitVehicles.add(k);
      }
      const qtdPresosHist = Number(r.QUANTIDADE_PRESOS_HISTORICO || 0);
      if (qtdPresosHist > 0) extraPresosCount += qtdPresosHist;

      const det = safeJsonParse<any>(r.DETALHES_ADICIONAIS_JSON, null);
      if (det && typeof det === 'object') {
        const presosList = Array.isArray(det.presos)
          ? det.presos
          : Array.isArray(det.conduzidos)
          ? det.conduzidos
          : [];
        for (const pr of presosList) {
          presosDetalhes.push({
            id: `pr-${presosDetalhes.length + 1}`,
            nome: String(pr?.nome || pr?.name || 'Conduzido').trim(),
            cpf: pr?.cpf ? String(pr.cpf) : undefined,
            tipoPrisao: pr?.tipoPrisao || (r.HOUVE_FLAGRANTE ? 'FLAGRANTE' : 'MANDADO'),
            alvoLabel: pr?.alvoLabel || r.MUNICIPIO_OPERACAO || '',
            observacao: pr?.observacao || ''
          });
        }
        const matList = Array.isArray(det.materiaisApreendidos)
          ? det.materiaisApreendidos
          : Array.isArray(det.apreensoes)
          ? det.apreensoes
          : [];
        for (const m of matList) {
          materiaisApreendidos.push({
            id: `mat-${materiaisApreendidos.length + 1}`,
            categoria: m?.categoria || 'OUTRO',
            descricao: String(m?.descricao || m?.nome || m?.item || 'Material apreendido').trim(),
            quantidade: Math.max(1, Number(m?.quantidade || 1)),
            unidadeMedida: m?.unidadeMedida || 'un',
            alvoLabel: m?.alvoLabel || r.MUNICIPIO_OPERACAO || ''
          });
        }
      }
    }

    for (const r of pCat) {
      relId = relId || r.ID_REL_OP_CAT;
      relTipo = relTipo || 'CAT';
      const km = Number(r.DISTANCIA_PERCORRIDA_KM ?? r.DISTANCIA_SUGERIDA_KM ?? 0);
      if (Number.isFinite(km) && km > 0) unitKm += km;
      const vooMin = parseFlightHoursToMinutes(r.HORAS_TOTAIS_VOO);
      unitVooMin += vooMin;
      for (const a of safeJsonParse<any[]>(r.AERONAVES_JSON, [])) {
        addAircraft(a);
        const k = String(a?.prefixo || a?.id || a?.descricao || '').trim().toUpperCase();
        if (k) unitAircraft.add(k);
      }
      for (const op of [
        ...safeJsonParse<any[]>(r.OPERADORES_JSON, []),
        ...safeJsonParse<any[]>(r.TRIPULANTES_OPERACIONAIS_JSON, []),
        ...safeJsonParse<any[]>(r.EQUIPE_SOLO_JSON, [])
      ]) {
        addOfficer(op);
        const k = String(op?.userId || op?.id || op?.masp || op?.name || op?.nome || '').trim().toLowerCase();
        if (k) unitOfficers.add(k);
      }
      for (const v of safeJsonParse<any[]>(r.VIATURAS_JSON, [])) {
        addVehicle(v);
        const k = String(v?.placa || v?.id || v?.descricao || '').trim().toUpperCase();
        if (k) unitVehicles.add(k);
      }
      if (r.PARTICIPOU_CAPTURA_LOCALIZACAO) {
        for (const cap of safeJsonParse<any[]>(r.CAPTURAS_LOCALIZACOES_JSON, [])) {
          if (cap?.nome || cap?.descricao) {
            presosDetalhes.push({
              id: `pr-cat-${presosDetalhes.length + 1}`,
              nome: String(cap.nome || cap.descricao || 'Capturado (Apoio Aéreo)').trim(),
              tipoPrisao: 'MANDADO',
              alvoLabel: r.MUNICIPIO_OPERACAO || 'Apoio Aéreo'
            });
          }
        }
      }
    }

    for (const r of pCanil) {
      relId = relId || r.ID_REL_OPERACAO;
      relTipo = relTipo || 'CANIL';
      const km = Number(r.DISTANCIA_PERCORRIDA_KM ?? r.DISTANCIA_SUGERIDA_KM ?? 0);
      if (Number.isFinite(km) && km > 0) unitKm += km;
      const ops = safeJsonParse<any[]>(r.OPERADORES_JSON, []);
      for (const op of ops) {
        addOfficer(op);
        const k = String(op?.userId || op?.id || op?.masp || op?.name || op?.nome || '').trim().toLowerCase();
        if (k) unitOfficers.add(k);
        if (op?.caoNome || op?.caoId || op?.nomeCao) {
          unitAnimais += 1;
        }
      }
      for (const v of safeJsonParse<any[]>(r.VIATURAS_JSON, [])) {
        addVehicle(v);
        const k = String(v?.placa || v?.id || v?.descricao || '').trim().toUpperCase();
        if (k) unitVehicles.add(k);
      }
      if (r.MATERIAL_ENCONTRADO) {
        for (const m of safeJsonParse<any[]>(r.MATERIAIS_ENCONTRADOS_JSON, [])) {
          materiaisApreendidos.push({
            id: `mat-canil-${materiaisApreendidos.length + 1}`,
            categoria: m?.tipo === 'Droga' || /drog|maconh|coca|crack/i.test(String(m?.descricao || m?.nome || ''))
              ? 'DROGA'
              : /arma|pistola|rev|fuzil/i.test(String(m?.descricao || m?.nome || ''))
              ? 'ARMA_FOGO'
              : /muni/i.test(String(m?.descricao || m?.nome || ''))
              ? 'MUNICAO'
              : 'OUTRO',
            descricao: String(m?.descricao || m?.nome || m?.tipo || 'Material localizado (Canil)').trim(),
            quantidade: Math.max(1, Number(m?.quantidade || 1)),
            unidadeMedida: m?.unidade || 'un',
            alvoLabel: r.COMARCA || 'Canil'
          });
        }
      }
    }

    fallbackOfficerCount += unitFallbackOfficers;
    totalAnimais += unitAnimais;
    tempoVooTotalMin += unitVooMin;
    distanciaTotalKm += unitKm;

    distanciasPorUnidade.push({
      unidadeNome: p.unidadeCriadoraNome || 'Unidade',
      popTipo: p.tipoPop === 'GERENCIA' ? 'GERENCIA' : 'APOIO',
      distanciaKm: Math.round(unitKm * 10) / 10,
      tempoVooMin: unitVooMin,
      policiais: unitOfficers.size > 0 ? unitOfficers.size : unitFallbackOfficers,
      viaturas: unitVehicles.size,
      aeronaves: unitAircraft.size,
      animais: unitAnimais,
      relatorioId: relId,
      relatorioTipo: relTipo
    });
  }

  const totalPoliciais = Math.max(officerSet.size, officerSet.size + (officerSet.size === 0 ? fallbackOfficerCount : 0));
  const totalViaturas = vehicleSet.size;
  const totalAeronaves = aircraftSet.size > 0 ? aircraftSet.size : gerenciaPop.apoioAerotatico ? 1 : 0;
  if (totalAnimais === 0 && gerenciaPop.empregoCanino) {
    totalAnimais = 1;
  }

  // Cálculo estimado de hospedagens (a partir de gruposHospedagem ou hospedagens)
  const hospedagensResumo: any[] = [];
  let gastoHospedagem = 0;
  const gruposHosp = Array.isArray(gerenciaPop.gruposHospedagem) ? gerenciaPop.gruposHospedagem : [];
  if (gerenciaPop.pernoiteModo === 'POR_DEPARTAMENTO' && gruposHosp.length > 0) {
    const perGroupOfficers = Math.max(1, Math.round((totalPoliciais || 4) / gruposHosp.length));
    for (const g of gruposHosp) {
      const diariaUnit = Number(g?.custoEstimadoDiaria || 0);
      const diarias = Math.max(1, Number(g?.quantidadeDiarias || 1));
      const subtotal = Math.round(diariaUnit * diarias * perGroupOfficers * 100) / 100;
      gastoHospedagem += subtotal;
      hospedagensResumo.push({
        grupoOuLocal: g.nome || g.cidade?.municipio || 'Grupo de Hospedagem',
        cidade: g.cidade?.municipio ? `${g.cidade.municipio}/${g.cidade.uf || 'MG'}` : '',
        diariaUnitaria: diariaUnit,
        diarias,
        policiaisHospedados: perGroupOfficers,
        subtotal
      });
    }
  } else if (Array.isArray(gerenciaPop.hospedagens) && gerenciaPop.hospedagens.length > 0) {
    const firstH = gerenciaPop.hospedagens[0];
    hospedagensResumo.push({
      grupoOuLocal: firstH?.nome || 'Hospedagem Única',
      cidade: firstH?.cidade || gerenciaPop.cidadesPernoite?.[0]?.municipio || '',
      diariaUnitaria: 0,
      diarias: 1,
      policiaisHospedados: totalPoliciais || 0,
      subtotal: 0
    });
  }

  const hasLodging =
    gruposHosp.length > 0 ||
    (Array.isArray(gerenciaPop.cidadesPernoite) && gerenciaPop.cidadesPernoite.length > 0) ||
    (Array.isArray(gerenciaPop.hospedagens) && gerenciaPop.hospedagens.length > 0);
  const valorDiariaAlimentacaoRef = hasLodging ? 90 : 45;
  const gastoAlimentacao = totalPoliciais > 0 ? Math.round(totalPoliciais * valorDiariaAlimentacaoRef * 100) / 100 : 0;
  const gastoCombustivel = distanciaTotalKm > 0 ? Math.round(distanciaTotalKm * 0.85 * 100) / 100 : 0;
  const gastoVoo = tempoVooTotalMin > 0 ? Math.round((tempoVooTotalMin / 60) * 4500 * 100) / 100 : 0;
  const outrosGastos = 0;
  const custoTotalEstimado =
    Math.round((gastoHospedagem + gastoAlimentacao + gastoCombustivel + gastoVoo + outrosGastos) * 100) / 100;

  // Alvos e taxa de sucesso
  const alvosList = Array.isArray(gerenciaPop.alvos) ? gerenciaPop.alvos : [];
  const alvosResultados = alvosList.map((a: any, idx: number) => {
    const nomesPessoas = (Array.isArray(a?.pessoas) ? a.pessoas : [])
      .map((p: any) => String(p?.nome || '').trim())
      .filter(Boolean)
      .join(', ');
    return {
      alvoId: String(a?.id || `alvo-${idx + 1}`),
      label: nomesPessoas ? `Alvo #${idx + 1} — ${nomesPessoas}` : `Alvo #${idx + 1} — ${a?.endereco || 'Endereço'}`,
      endereco: a?.endereco || '',
      cidade: a?.cidade ? `${a.cidade}${a.uf ? `/${a.uf}` : ''}` : '',
      cumprido: true,
      presosNoAlvo: 0,
      materiaisNoAlvo: '',
      observacao: ''
    };
  });

  const totalAlvosPrevistos = alvosResultados.length;
  const totalAlvosCumpridos = alvosResultados.filter((a: any) => a.cumprido).length;
  const taxaSucessoPercent =
    totalAlvosPrevistos > 0 ? Math.round((totalAlvosCumpridos / totalAlvosPrevistos) * 1000) / 10 : 100;
  const totalPresos = Math.max(presosDetalhes.length, extraPresosCount);

  return {
    sinopse: gerenciaPop.sinopseEncerramento || '',
    totalPresos,
    presosDetalhes,
    materiaisApreendidos,
    totalPoliciais,
    totalViaturas,
    totalAeronaves,
    totalAnimais,
    tempoVooTotalMin,
    distanciaTotalKm: Math.round(distanciaTotalKm * 10) / 10,
    distanciasPorUnidade,
    gastoHospedagem,
    gastoAlimentacao,
    gastoCombustivel,
    gastoVoo,
    outrosGastos,
    custoTotalEstimado,
    hospedagensResumo,
    valorDiariaAlimentacaoRef,
    alvosResultados,
    totalAlvosPrevistos,
    totalAlvosCumpridos,
    taxaSucessoPercent,
    relatoriosVinculadosCount: polReports.length + catReports.length + canilReports.length,
    popsApoioEncerradosCount: childApoios.filter(a => a.status === 'ENCERRADO').length,
    geradoEm: new Date().toISOString()
  };
}

function mergeClosingSummary(baseline: any, incoming: any, sinopse: string): any {
  const src = incoming && typeof incoming === 'object' ? incoming : {};
  const presosDetalhes = Array.isArray(src.presosDetalhes) ? src.presosDetalhes : baseline.presosDetalhes || [];
  const materiaisApreendidos = Array.isArray(src.materiaisApreendidos)
    ? src.materiaisApreendidos
    : baseline.materiaisApreendidos || [];
  const alvosResultados = Array.isArray(src.alvosResultados)
    ? src.alvosResultados
    : baseline.alvosResultados || [];
  const totalAlvosPrevistos = alvosResultados.length;
  const totalAlvosCumpridos = alvosResultados.filter((a: any) => Boolean(a?.cumprido)).length;
  const taxaSucessoPercent =
    totalAlvosPrevistos > 0 ? Math.round((totalAlvosCumpridos / totalAlvosPrevistos) * 1000) / 10 : 100;

  const num = (v: any, fb: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : fb;
  };
  const intNum = (v: any, fb: number) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n >= 0 ? n : fb;
  };

  const gastoHospedagem = num(src.gastoHospedagem, baseline.gastoHospedagem || 0);
  const gastoAlimentacao = num(src.gastoAlimentacao, baseline.gastoAlimentacao || 0);
  const gastoCombustivel = num(src.gastoCombustivel, baseline.gastoCombustivel || 0);
  const gastoVoo = num(src.gastoVoo, baseline.gastoVoo || 0);
  const outrosGastos = num(src.outrosGastos, baseline.outrosGastos || 0);
  const custoTotalEstimado =
    Math.round((gastoHospedagem + gastoAlimentacao + gastoCombustivel + gastoVoo + outrosGastos) * 100) / 100;

  const totalPresos = Math.max(
    intNum(src.totalPresos, baseline.totalPresos || 0),
    presosDetalhes.length
  );

  return {
    ...baseline,
    sinopse,
    totalPresos,
    presosDetalhes,
    materiaisApreendidos,
    totalPoliciais: intNum(src.totalPoliciais, baseline.totalPoliciais || 0),
    totalViaturas: intNum(src.totalViaturas, baseline.totalViaturas || 0),
    totalAeronaves: intNum(src.totalAeronaves, baseline.totalAeronaves || 0),
    totalAnimais: intNum(src.totalAnimais, baseline.totalAnimais || 0),
    tempoVooTotalMin: intNum(src.tempoVooTotalMin, baseline.tempoVooTotalMin || 0),
    distanciaTotalKm: num(src.distanciaTotalKm, baseline.distanciaTotalKm || 0),
    distanciasPorUnidade: Array.isArray(src.distanciasPorUnidade)
      ? src.distanciasPorUnidade
      : baseline.distanciasPorUnidade || [],
    hospedagensResumo: Array.isArray(src.hospedagensResumo)
      ? src.hospedagensResumo
      : baseline.hospedagensResumo || [],
    valorDiariaAlimentacaoRef: num(src.valorDiariaAlimentacaoRef, baseline.valorDiariaAlimentacaoRef || 0),
    gastoHospedagem,
    gastoAlimentacao,
    gastoCombustivel,
    gastoVoo,
    outrosGastos,
    custoTotalEstimado,
    alvosResultados,
    totalAlvosPrevistos,
    totalAlvosCumpridos,
    taxaSucessoPercent,
    geradoEm: new Date().toISOString()
  };
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

function estimateFlightMinutes(distanceKm: number, aircraftType?: string): number {
  const speedKmh = String(aircraftType || '').toLowerCase().includes('avi') ? 300 : 210;
  return Math.max(1, Math.round((distanceKm / speedKmh) * 60));
}

function normalizeUnitLabel(str?: string | null): string {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

async function resolveUnitCapabilities(
  pool: any,
  unitId?: string | null,
  fallbackDeptId?: string | null
): Promise<{
  hasAircraft: boolean;
  hasCanil: boolean;
  departmentId: string;
  deptName: string;
  deptCode: string;
  unitLat: number | null;
  unitLng: number | null;
}> {
  const cleanId = String(unitId || '').trim();
  const cleanFallbackDept = String(fallbackDeptId || '').trim();

  if (cleanId) {
    try {
      const [rows]: any = await pool.query(
        `SELECT
           u.ID_UNIDADES AS unitId,
           u.NOME_UNIDADES AS unitName,
           u.SIGLA_UNIDADES AS unitSigla,
           u.DEPARTAMENTO_ID_UNIDADES AS departmentId,
           u.POSSUI_AERONAVES_UNIDADES AS unitAircraft,
           u.POSSUI_CANIL_UNIDADES AS unitCanil,
           u.LAT_UNIDADES AS unitLat,
           u.LNG_UNIDADES AS unitLng,
           d.NOME_DEPARTAMENTOS AS deptName,
           d.CODIGO_DEPARTAMENTOS AS deptCode,
           d.POSSUI_AERONAVES_DEPARTAMENTOS AS deptAircraft,
           d.POSSUI_CANIL_DEPARTAMENTOS AS deptCanil
         FROM UNIDADES u
         LEFT JOIN DEPARTAMENTOS d ON d.ID_DEPARTAMENTOS = u.DEPARTAMENTO_ID_UNIDADES
         WHERE u.ID_UNIDADES = ?
         LIMIT 1`,
        [cleanId]
      );
      const row = rows?.[0];
      if (row) {
        const normName = normalizeUnitLabel(row.unitName);
        const normSigla = normalizeUnitLabel(row.unitSigla);
        const isLegacyCat =
          normSigla === 'CAT' ||
          normName.includes('AEROTATICA') ||
          normName.includes('AEROTACTICA');
        const isLegacyCoc =
          normSigla === 'COC' ||
          normName.includes('COM CAES') ||
          normName.includes('CANIL');

        const hasAircraft =
          isLegacyCat || (Boolean(row.unitAircraft) && Boolean(row.deptAircraft !== 0));
        const hasCanil =
          isLegacyCoc || (Boolean(row.unitCanil) && Boolean(row.deptCanil !== 0));

        return {
          hasAircraft,
          hasCanil,
          departmentId: String(row.departmentId || cleanFallbackDept || '').trim(),
          deptName: String(row.deptName || '').trim(),
          deptCode: String(row.deptCode || '').trim(),
          unitLat: row.unitLat != null && Number.isFinite(Number(row.unitLat)) ? Number(row.unitLat) : null,
          unitLng: row.unitLng != null && Number.isFinite(Number(row.unitLng)) ? Number(row.unitLng) : null
        };
      }
    } catch {
      // fallback abaixo
    }
  }

  if (cleanFallbackDept) {
    try {
      const [dRows]: any = await pool.query(
        `SELECT
           ID_DEPARTAMENTOS AS departmentId,
           NOME_DEPARTAMENTOS AS deptName,
           CODIGO_DEPARTAMENTOS AS deptCode,
           POSSUI_AERONAVES_DEPARTAMENTOS AS deptAircraft,
           POSSUI_CANIL_DEPARTAMENTOS AS deptCanil
         FROM DEPARTAMENTOS
         WHERE ID_DEPARTAMENTOS = ?
         LIMIT 1`,
        [cleanFallbackDept]
      );
      const dRow = dRows?.[0];
      if (dRow) {
        return {
          hasAircraft: Boolean(dRow.deptAircraft),
          hasCanil: Boolean(dRow.deptCanil),
          departmentId: String(dRow.departmentId || cleanFallbackDept).trim(),
          deptName: String(dRow.deptName || '').trim(),
          deptCode: String(dRow.deptCode || '').trim(),
          unitLat: null,
          unitLng: null
        };
      }
    } catch {
      // fallback vazio
    }
  }

  return {
    hasAircraft: false,
    hasCanil: false,
    departmentId: cleanFallbackDept,
    deptName: '',
    deptCode: '',
    unitLat: null,
    unitLng: null
  };
}

interface PopActorContext {
  userId: string;
  unitId: string;
  departmentId: string;
  deptName: string;
  deptCode: string;
  hasAircraft: boolean;
  hasCanil: boolean;
  unitLat: number | null;
  unitLng: number | null;
  isGeral: boolean;
  isDeptAdminOrArmeiro: boolean;
  ocupacaoEstrategica: string | null;
  gerenciarPops: boolean;
  isInspetor: boolean;
  isCoordenadorOuSub: boolean;
  canManagePops: boolean;
  nivelVinculo: string;
  managementScope: string;
  hasMultiUnitScope: boolean;
}

async function resolvePopActorContext(
  pool: any,
  input: {
    userId?: string | null;
    unitId?: string | null;
    departmentId?: string | null;
    role?: string | null;
    roles?: string[] | null;
  }
): Promise<PopActorContext> {
  const cleanUserId = String(input.userId || '').trim();
  let effectiveUnitId = String(input.unitId || '').trim();
  let effectiveDeptId = String(input.departmentId || '').trim();
  const roleSet = new Set<string>();
  let ocupacaoEstrategica: string | null = null;
  let gerenciarPops = false;
  let nivelVinculo = 'UNIDADE';
  let managementScope = 'unit';

  const addRole = (r?: string | null) => {
    const clean = String(r || '').trim().toLowerCase();
    if (clean) roleSet.add(clean);
  };

  // Busca autoritativa no banco quando userId estiver presente
  let foundDbUser = false;
  if (cleanUserId) {
    try {
      const [uRows]: any = await pool.query(
        `SELECT
           ID_USUARIOS,
           PERFIL_USUARIOS,
           ROLES_USUARIOS,
           UNIDADE_ID_USUARIOS,
           DEPARTAMENTO_ID_USUARIOS,
           NIVEL_VINCULO_USUARIOS,
           ABRANGENCIA_GESTAO_USUARIOS,
           OCUPACAO_ESTRATEGICA,
           GERENCIAR_POPS
         FROM USUARIOS
         WHERE ID_USUARIOS = ?
         LIMIT 1`,
        [cleanUserId]
      );
      const u = uRows?.[0];
      if (u) {
        foundDbUser = true;
        addRole(u.PERFIL_USUARIOS);
        const parsedRoles = safeJsonParse<string[]>(u.ROLES_USUARIOS, []);
        if (Array.isArray(parsedRoles)) {
          for (const r of parsedRoles) addRole(r);
        }
        if (!effectiveUnitId && u.UNIDADE_ID_USUARIOS) {
          effectiveUnitId = String(u.UNIDADE_ID_USUARIOS).trim();
        }
        if (!effectiveDeptId && u.DEPARTAMENTO_ID_USUARIOS) {
          effectiveDeptId = String(u.DEPARTAMENTO_ID_USUARIOS).trim();
        }
        nivelVinculo = String(u.NIVEL_VINCULO_USUARIOS || 'UNIDADE').trim().toUpperCase() || 'UNIDADE';
        managementScope = String(u.ABRANGENCIA_GESTAO_USUARIOS || 'unit').trim().toLowerCase() || 'unit';
        ocupacaoEstrategica = sanitizeOcupacaoEstrategica(u.OCUPACAO_ESTRATEGICA);
        gerenciarPops = Boolean(u.GERENCIAR_POPS);
      }
    } catch {
      try {
        const [uRows]: any = await pool.query(
          `SELECT ID_USUARIOS, PERFIL_USUARIOS, ROLES_USUARIOS, UNIDADE_ID_USUARIOS, DEPARTAMENTO_ID_USUARIOS
           FROM USUARIOS WHERE ID_USUARIOS = ? LIMIT 1`,
          [cleanUserId]
        );
        const u = uRows?.[0];
        if (u) {
          foundDbUser = true;
          addRole(u.PERFIL_USUARIOS);
          const parsedRoles = safeJsonParse<string[]>(u.ROLES_USUARIOS, []);
          if (Array.isArray(parsedRoles)) {
            for (const r of parsedRoles) addRole(r);
          }
          if (!effectiveUnitId && u.UNIDADE_ID_USUARIOS) {
            effectiveUnitId = String(u.UNIDADE_ID_USUARIOS).trim();
          }
          if (!effectiveDeptId && u.DEPARTAMENTO_ID_USUARIOS) {
            effectiveDeptId = String(u.DEPARTAMENTO_ID_USUARIOS).trim();
          }
        }
      } catch {
        // mantém fallback controlado
      }
    }
  }

  // Se usuário não foi encontrado na tabela (ex.: chamadas administrativas/testes), considera role informada
  if (!foundDbUser) {
    addRole(input.role);
    if (Array.isArray(input.roles)) {
      for (const r of input.roles) addRole(r);
    }
  }

  const caps = await resolveUnitCapabilities(pool, effectiveUnitId, effectiveDeptId);
  const resolvedDeptId = caps.departmentId || effectiveDeptId;

  // Verifica se o usuário também está cadastrado como Coordenador / Subcoordenador na unidade ou departamento
  let isUnitOrDeptCoordByRecord = false;
  if (cleanUserId && effectiveUnitId) {
    try {
      const [uLeadRows]: any = await pool.query(
        'SELECT COORDENADOR_ID, SUBCOORDENADOR_ID FROM UNIDADES WHERE ID_UNIDADES = ? LIMIT 1',
        [effectiveUnitId]
      );
      if (uLeadRows && uLeadRows[0]) {
        if (
          String(uLeadRows[0].COORDENADOR_ID || '') === cleanUserId ||
          String(uLeadRows[0].SUBCOORDENADOR_ID || '') === cleanUserId
        ) {
          isUnitOrDeptCoordByRecord = true;
        }
      }
    } catch {}
  }

  const isGeral = roleSet.has('geral');
  const isDeptAdminOrArmeiro =
    isGeral || roleSet.has('administrador') || roleSet.has('armeiro');
  const isInspetor = isInspetorOcupacao(ocupacaoEstrategica);
  const isCoordenadorOuSub =
    isCoordenadorOuSubcoordenadorOcupacao(ocupacaoEstrategica) || isUnitOrDeptCoordByRecord;
  const canManagePops = isGeral || gerenciarPops || isInspetor;

  const normOcup = normalizeUnitLabel(ocupacaoEstrategica || '');
  const isUnitOnlyOcup = Boolean(normOcup && UNIT_ONLY_OCUPACOES.has(normOcup));
  const hasMultiUnitScope = Boolean(
    isGeral ||
      (!isUnitOnlyOcup &&
        (isInspetor ||
          managementScope === 'department' ||
          managementScope === 'all' ||
          managementScope === 'division' ||
          ['DEPARTAMENTO', 'SEDE_COORDENADORIA', 'DIVISAO', 'REGIONAL'].includes(nivelVinculo) ||
          (!effectiveUnitId && Boolean(resolvedDeptId))))
  );

  return {
    userId: cleanUserId,
    unitId: effectiveUnitId,
    departmentId: resolvedDeptId,
    deptName: caps.deptName,
    deptCode: caps.deptCode,
    hasAircraft: caps.hasAircraft,
    hasCanil: caps.hasCanil,
    unitLat: caps.unitLat,
    unitLng: caps.unitLng,
    isGeral,
    isDeptAdminOrArmeiro,
    ocupacaoEstrategica,
    gerenciarPops,
    isInspetor,
    isCoordenadorOuSub,
    canManagePops,
    nivelVinculo,
    managementScope,
    hasMultiUnitScope
  };
}

function matchesDepartmentRef(
  refDeptId?: string | null,
  refDeptName?: string | null,
  viewerDeptId?: string | null,
  viewerDeptName?: string | null,
  viewerDeptCode?: string | null
): boolean {
  const cleanViewerId = String(viewerDeptId || '').trim();
  const cleanRefId = String(refDeptId || '').trim();
  if (cleanViewerId && cleanRefId && cleanViewerId === cleanRefId) return true;

  const normRefName = normalizeUnitLabel(refDeptName);
  if (!normRefName) return false;
  const normViewerName = normalizeUnitLabel(viewerDeptName);
  const normViewerCode = normalizeUnitLabel(viewerDeptCode);
  if (normViewerName && (normRefName === normViewerName || normRefName.includes(normViewerName))) {
    return true;
  }
  if (normViewerCode && normViewerCode.length >= 2) {
    if (
      normRefName === normViewerCode ||
      normRefName.includes(`(${normViewerCode})`) ||
      normRefName.split(/[\s/\-(),]+/).includes(normViewerCode)
    ) {
      return true;
    }
  }
  return false;
}

function getAllAlvoEquipes(alvo: any): any[] {
  const base = Array.isArray(alvo?.equipes) ? alvo.equipes : [];
  const extra = Array.isArray(alvo?.enderecosAdicionais)
    ? alvo.enderecosAdicionais.flatMap((addr: any) =>
        Array.isArray(addr?.equipes) ? addr.equipes : []
      )
    : [];
  return [...base, ...extra];
}

function getAllAlvoGuias(alvo: any): any[] {
  const out: any[] = [];
  if (alvo?.guia) out.push(alvo.guia);
  if (Array.isArray(alvo?.enderecosAdicionais)) {
    for (const addr of alvo.enderecosAdicionais) {
      if (addr?.guia) out.push(addr.guia);
    }
  }
  return out;
}

function isUserFullPowerManagerOnPop(
  pop: any,
  actor: { userId?: string | null; isGeral?: boolean },
  parentGerenciaPop?: any | null
): boolean {
  if (actor?.isGeral) return true;
  const uid = String(actor?.userId || '').trim();
  if (!uid) return false;

  const checkGerencia = (gPop: any): boolean => {
    if (!gPop) return false;
    if (String(gPop.criadorId || '').trim() === uid) return true;
    if (gPop.autoridadeResponsavel?.userId && String(gPop.autoridadeResponsavel.userId).trim() === uid) {
      return true;
    }
    if (
      Array.isArray(gPop.gestoresAuxiliares) &&
      gPop.gestoresAuxiliares.some((g: any) => String(g?.userId || '').trim() === uid)
    ) {
      return true;
    }
    return false;
  };

  if (pop?.tipoPop === 'GERENCIA') {
    return checkGerencia(pop);
  }
  if (parentGerenciaPop && checkGerencia(parentGerenciaPop)) {
    return true;
  }
  // Fallback when Support POP stores inherited autoridadeResponsavel/gestoresAuxiliares
  if (pop?.autoridadeResponsavel?.userId && String(pop.autoridadeResponsavel.userId).trim() === uid) {
    return true;
  }
  if (
    Array.isArray(pop?.gestoresAuxiliares) &&
    pop.gestoresAuxiliares.some((g: any) => String(g?.userId || '').trim() === uid)
  ) {
    return true;
  }
  return false;
}

function getPopLinkStatus(
  pop: any,
  unitId?: string | null,
  departmentId?: string | null,
  deptName?: string | null,
  deptCode?: string | null
): { unitLinked: boolean; departmentLinked: boolean } {
  const cleanUnit = String(unitId || '').trim();
  const cleanDept = String(departmentId || '').trim();
  let unitLinked = false;
  let departmentLinked = false;

  if (cleanUnit && pop.unidadeCriadoraId === cleanUnit) {
    unitLinked = true;
  }
  if (
    cleanUnit &&
    Array.isArray(pop.unidadesApoio) &&
    pop.unidadesApoio.some((u: any) => u?.unitId === cleanUnit)
  ) {
    unitLinked = true;
  }
  if (
    Array.isArray(pop.alvos) &&
    pop.alvos.some((a: any) =>
      getAllAlvoEquipes(a).some((eq: any) => cleanUnit && eq?.unitId === cleanUnit)
    )
  ) {
    unitLinked = true;
  }

  if (
    matchesDepartmentRef(
      pop.departamentoCriadorId,
      pop.departamentoCriadorNome,
      cleanDept,
      deptName,
      deptCode
    )
  ) {
    departmentLinked = true;
  }
  if (
    !departmentLinked &&
    Array.isArray(pop.departamentosApoio) &&
    pop.departamentosApoio.some((d: any) =>
      matchesDepartmentRef(d?.departmentId, d?.departmentName, cleanDept, deptName, deptCode)
    )
  ) {
    departmentLinked = true;
  }
  if (
    !departmentLinked &&
    Array.isArray(pop.departamentosOperacao) &&
    pop.departamentosOperacao.some((dName: any) =>
      matchesDepartmentRef('', String(dName || ''), cleanDept, deptName, deptCode)
    )
  ) {
    departmentLinked = true;
  }
  if (
    !departmentLinked &&
    Array.isArray(pop.alvos) &&
    pop.alvos.some((a: any) =>
      getAllAlvoEquipes(a).some((eq: any) =>
        matchesDepartmentRef(eq?.departmentId, eq?.departmentName, cleanDept, deptName, deptCode)
      )
    )
  ) {
    departmentLinked = true;
  }

  return { unitLinked, departmentLinked };
}

function isUnitLinkedToPop(
  pop: any,
  unitId?: string | null,
  departmentId?: string | null,
  deptName?: string | null,
  deptCode?: string | null
): boolean {
  const { unitLinked, departmentLinked } = getPopLinkStatus(
    pop,
    unitId,
    departmentId,
    deptName,
    deptCode
  );
  return unitLinked || departmentLinked;
}

function doesPopReferenceUnit(
  pop: any,
  unitId?: string | null,
  parentGerenciaPop?: any | null
): boolean {
  const cleanUnit = String(unitId || '').trim();
  if (!cleanUnit) return false;
  if (String(pop.unidadeCriadoraId || '').trim() === cleanUnit) return true;
  if (
    Array.isArray(pop.unidadesApoio) &&
    pop.unidadesApoio.some((u: any) => String(u?.unitId || '').trim() === cleanUnit)
  ) {
    return true;
  }
  if (
    Array.isArray(pop.equipesUnidade) &&
    pop.equipesUnidade.some((eq: any) => String(eq?.unitId || '').trim() === cleanUnit)
  ) {
    return true;
  }
  if (
    Array.isArray(pop.alvos) &&
    pop.alvos.some((a: any) =>
      getAllAlvoEquipes(a).some((eq: any) => String(eq?.unitId || '').trim() === cleanUnit)
    )
  ) {
    return true;
  }
  if (parentGerenciaPop) {
    if (
      Array.isArray(parentGerenciaPop.unidadesApoio) &&
      parentGerenciaPop.unidadesApoio.some((u: any) => String(u?.unitId || '').trim() === cleanUnit)
    ) {
      return true;
    }
    if (
      Array.isArray(parentGerenciaPop.alvos) &&
      parentGerenciaPop.alvos.some((a: any) =>
        getAllAlvoEquipes(a).some((eq: any) => String(eq?.unitId || '').trim() === cleanUnit)
      )
    ) {
      return true;
    }
  }
  return false;
}

function isUserParticipantInPop(pop: any, userId?: string | null): boolean {
  const cleanUser = String(userId || '').trim();
  if (!cleanUser) return false;
  if (pop.criadorId === cleanUser) return true;
  if (pop.contatoLogistica?.userId && String(pop.contatoLogistica.userId) === cleanUser) return true;
  if (pop.contatoLogisticaApoio?.userId && String(pop.contatoLogisticaApoio.userId) === cleanUser) return true;
  if (
    Array.isArray(pop.contatosLogisticaApoio) &&
    pop.contatosLogisticaApoio.some((c: any) => String(c?.userId || '') === cleanUser)
  ) {
    return true;
  }
  if (pop.autoridadeResponsavel?.userId && String(pop.autoridadeResponsavel.userId) === cleanUser) return true;
  if (
    Array.isArray(pop.gestoresAuxiliares) &&
    pop.gestoresAuxiliares.some((g: any) => String(g?.userId || '') === cleanUser)
  ) {
    return true;
  }
  if (
    Array.isArray(pop.equipesUnidade) &&
    pop.equipesUnidade.some(
      (eq: any) => Array.isArray(eq?.membros) && eq.membros.some((m: any) => m?.userId === cleanUser)
    )
  ) {
    return true;
  }
  if (
    Array.isArray(pop.alvos) &&
    pop.alvos.some(
      (a: any) =>
        getAllAlvoGuias(a).some((g: any) => String(g?.userId || '') === cleanUser) ||
        getAllAlvoEquipes(a).some(
          (eq: any) => Array.isArray(eq?.membros) && eq.membros.some((m: any) => m?.userId === cleanUser)
        )
    )
  ) {
    return true;
  }
  return false;
}

function isUserInDesignatedTeamOnPop(pop: any, userId?: string | null): boolean {
  const cleanUser = String(userId || '').trim();
  if (!cleanUser) return false;
  if (
    Array.isArray(pop.equipesUnidade) &&
    pop.equipesUnidade.some(
      (eq: any) =>
        Array.isArray(eq?.membros) &&
        eq.membros.some((m: any) => String(m?.userId || '').trim() === cleanUser)
    )
  ) {
    return true;
  }
  if (
    Array.isArray(pop.alvos) &&
    pop.alvos.some((a: any) =>
      getAllAlvoEquipes(a).some(
        (eq: any) =>
          Array.isArray(eq?.membros) &&
          eq.membros.some((m: any) => String(m?.userId || '').trim() === cleanUser)
      )
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Verifica se o POP (ou os slots de uma unidade específica no POP) já possui
 * policiais nominalmente designados — momento em que a visibilidade se restringe
 * exclusivamente aos citados (além de gestores autorizados).
 */
function hasNamedMembersInPop(pop: any, unitIdFilter?: string | null): boolean {
  const cleanUnit = String(unitIdFilter || '').trim();
  if (!cleanUnit) {
    if (
      Array.isArray(pop.equipesUnidade) &&
      pop.equipesUnidade.some((eq: any) => Array.isArray(eq?.membros) && eq.membros.length > 0)
    ) {
      return true;
    }
    if (
      Array.isArray(pop.alvos) &&
      pop.alvos.some((a: any) =>
        getAllAlvoEquipes(a).some((eq: any) => Array.isArray(eq?.membros) && eq.membros.length > 0)
      )
    ) {
      return true;
    }
    return false;
  }

  // Se filtrou por unidade: verifica equipes daquela unidade nos alvos e, se for a unidade criadora, em equipesUnidade
  const matchingTargetSlots: any[] = [];
  for (const a of Array.isArray(pop.alvos) ? pop.alvos : []) {
    for (const eq of getAllAlvoEquipes(a)) {
      if (String(eq?.unitId || '').trim() === cleanUnit) {
        matchingTargetSlots.push(eq);
      }
    }
  }
  if (matchingTargetSlots.length > 0) {
    if (matchingTargetSlots.some((eq: any) => Array.isArray(eq?.membros) && eq.membros.length > 0)) {
      return true;
    }
  }
  if (
    String(pop.unidadeCriadoraId || '').trim() === cleanUnit &&
    Array.isArray(pop.equipesUnidade) &&
    pop.equipesUnidade.some((eq: any) => Array.isArray(eq?.membros) && eq.membros.length > 0)
  ) {
    return true;
  }
  return false;
}

function isDirectCanilUnitLinkedToPop(pop: any, actorCtx: PopActorContext, parentGerenciaPop?: any | null): boolean {
  if (!actorCtx.hasCanil || !actorCtx.unitId) return false;
  const hasCanineEmployment = Boolean(pop.empregoCanino || parentGerenciaPop?.empregoCanino);
  if (!hasCanineEmployment) return false;
  const cleanUnit = actorCtx.unitId;
  if (
    Array.isArray(pop.unidadesApoio) &&
    pop.unidadesApoio.some((u: any) => String(u?.unitId || '').trim() === cleanUnit)
  ) {
    return true;
  }
  if (
    Array.isArray(pop.alvos) &&
    pop.alvos.some((a: any) =>
      getAllAlvoEquipes(a).some((eq: any) => String(eq?.unitId || '').trim() === cleanUnit)
    )
  ) {
    return true;
  }
  return false;
}

function canActorViewPop(
  pop: any,
  actorCtx: PopActorContext,
  parentGerenciaPop?: any | null
): { allowed: boolean; reason?: string } {
  if (isUserFullPowerManagerOnPop(pop, actorCtx, parentGerenciaPop)) {
    return { allowed: true };
  }
  if (actorCtx.userId && pop.criadorId === actorCtx.userId) return { allowed: true };

  // Usuários nominalmente citados no POP (membros, guias, contato de logística, autoridade, gestores auxiliares) sempre podem visualizar
  if (actorCtx.userId && isUserParticipantInPop(pop, actorCtx.userId)) {
    return { allowed: true };
  }

  const link = getPopLinkStatus(
    pop,
    actorCtx.unitId,
    actorCtx.departmentId,
    actorCtx.deptName,
    actorCtx.deptCode
  );
  const isOriginUnit = Boolean(actorCtx.unitId && pop.unidadeCriadoraId === actorCtx.unitId);
  const isCreatorDept = matchesDepartmentRef(
    pop.departamentoCriadorId,
    pop.departamentoCriadorNome,
    actorCtx.departmentId,
    actorCtx.deptName,
    actorCtx.deptCode
  );

  // Regra estrita para usuário SEM o privilégio "Gerenciar POPs":
  // - Em POP de Gerência: visualiza EXCLUSIVAMENTE os POPs em que está vinculado como membro da equipe/participante.
  // - Em POP de Apoio ABERTO destinado à sua unidade: todos os usuários da unidade podem visualizar ENQUANTO a equipe
  //   ainda NÃO foi designada (para preencher equipe, viatura e data/hora de saída).
  //   Assim que a equipe for designada, SOMENTE os integrantes da equipe (e gestores autorizados) mantêm acesso.
  if (!actorCtx.canManagePops) {
    if (
      pop.tipoPop === 'APOIO' &&
      pop.status === 'ABERTO' &&
      actorCtx.unitId &&
      (isOriginUnit || link.unitLinked)
    ) {
      if (!hasNamedMembersInPop(pop, actorCtx.unitId)) {
        return { allowed: true };
      }
      return {
        allowed: false,
        reason:
          'A equipe deste POP de Apoio já foi designada. A visualização e movimentação agora são exclusivas dos policiais designados na equipe e gestores autorizados.'
      };
    }
    return {
      allowed: false,
      reason:
        'Acesso restrito: usuários sem o privilégio "Gerenciar POPs" visualizam exclusivamente os POPs em que estão vinculados como membros da equipe.'
    };
  }

  if (pop.tipoPop === 'GERENCIA') {
    // 1. Unidade criadora do POP de Gerência
    if (isOriginUnit) {
      return { allowed: true };
    }

    // 2. Exceção direta para Unidade de Canil selecionada para apoio canino
    if (isDirectCanilUnitLinkedToPop(pop, actorCtx)) {
      if (actorCtx.isCoordenadorOuSub || actorCtx.canManagePops) {
        return { allowed: true };
      }
      return {
        allowed: false,
        reason: 'O POP de Gerência para apoio de Canil é recebido pelo Coordenador/Subcoordenador da unidade de Canil para criação do POP de Apoio.'
      };
    }

    // 3. Unidade explicitamente marcada no POP de Gerência:
    // Cada unidade marcada faz seu próprio POP de Apoio (gestor, coordenador/sub ou admin/armeiro da unidade)
    if (link.unitLinked) {
      if (actorCtx.canManagePops || actorCtx.isCoordenadorOuSub || actorCtx.isDeptAdminOrArmeiro) {
        return { allowed: true };
      }
      return {
        allowed: false,
        reason: 'Acesso restrito: somente gestores/coordenadores/administradores da unidade marcada podem consultar este POP de Gerência e criar o POP de Apoio da unidade.'
      };
    }

    // 4. Departamento citado (sem unidade específica):
    // SOMENTE usuários com permissão "Gerenciar POPs" ou ocupação de Inspetor podem ver e distribuir
    if (link.departmentLinked) {
      if (actorCtx.canManagePops) {
        return { allowed: true };
      }
      return {
        allowed: false,
        reason: 'Acesso restrito: somente Inspetores ou usuários com a permissão "Gerenciar POPs" do departamento vinculado podem consultar este POP de Gerência e distribuir o apoio às unidades.'
      };
    }

    return {
      allowed: false,
      reason: 'Acesso negado: sua unidade/departamento não está vinculado a este POP de referência.'
    };
  }

  // POP DE APOIO — ISOLAMENTO ESTRITO POR UNIDADE
  // Uma unidade NÃO enxerga o POP de Apoio de outra unidade mesmo que pertençam ao mesmo departamento.
  // Somente Inspetores e gestores departamentais com abrangência multiunidade e "Gerenciar POPs" vinculados ao departamento
  // (além dos gestores plenos do POP de Gerência) enxergam todos os POPs de Apoio do departamento.
  if (isCreatorDept && actorCtx.canManagePops && actorCtx.hasMultiUnitScope) {
    return { allowed: true };
  }

  // Unidade dona do POP de Apoio (unidadeCriadoraId)
  if (isOriginUnit) {
    if (actorCtx.canManagePops || (actorCtx.hasCanil && actorCtx.isCoordenadorOuSub)) {
      return { allowed: true };
    }
    if (hasNamedMembersInPop(pop, actorCtx.unitId)) {
      return {
        allowed: false,
        reason: 'Este POP de Apoio já teve os policiais da unidade designados e está visível apenas aos policiais citados.'
      };
    }
    return { allowed: true };
  }

  // Unidade explicitamente designada nos alvos/unidades deste POP de Apoio específico
  if (link.unitLinked) {
    if (actorCtx.canManagePops) {
      return { allowed: true };
    }
    if (hasNamedMembersInPop(pop, actorCtx.unitId)) {
      return {
        allowed: false,
        reason: 'A equipe da sua unidade já foi nominalmente definida neste POP de Apoio; a visualização agora é exclusiva dos policiais citados.'
      };
    }
    return { allowed: true };
  }

  return {
    allowed: false,
    reason: 'Acesso restrito: cada unidade visualiza apenas o seu próprio POP de Apoio.'
  };
}

export async function closePopByOperationReport(
  pool: any,
  popId: string,
  relatorioOperacaoTipo: 'POLICIAL' | 'CAT' | 'CANIL',
  relatorioOperacaoId: string,
  actor?: any
): Promise<{
  closed: boolean;
  parentGerenciaClosed?: boolean;
  allSupportsClosed?: boolean;
  waitingSupportCount?: number;
  pendingSupportUnits?: string[];
  pop?: any;
  message?: string;
}> {
  const cleanPopId = String(popId || '').trim();
  if (!cleanPopId) return { closed: false };

  await ensurePopTables(pool);
  const [rows]: any = await pool.query(
    'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
    [cleanPopId]
  );
  if (!rows || rows.length === 0) return { closed: false };

  const pop = mapPopRow(rows[0]);
  const actorId = String(actor?.id || '').trim() || null;
  const actorName = String(actor?.name || '').trim() || null;

  if (pop.tipoPop === 'GERENCIA') {
    const [openApoios]: any = await pool.query(
      `SELECT ID_POP, UNIDADE_CRIADORA_NOME, TITULO_POP
       FROM POPS_OPERACIONAIS
       WHERE TIPO_POP = 'APOIO'
         AND STATUS_POP = 'ABERTO'
         AND (POP_REFERENCIA_ID = ? OR (POP_REFERENCIA_CODIGO IS NOT NULL AND ? IS NOT NULL AND UPPER(POP_REFERENCIA_CODIGO) = UPPER(?)))`,
      [pop.id, pop.codigoUnico || null, pop.codigoUnico || null]
    );
    const pendingList: string[] = (openApoios || []).map(
      (r: any) => String(r.UNIDADE_CRIADORA_NOME || r.TITULO_POP || r.ID_POP)
    );

    if (pendingList.length > 0) {
      await pool.query(
        `UPDATE POPS_OPERACIONAIS
         SET RELATORIO_OPERACAO_ID = ?,
             RELATORIO_OPERACAO_TIPO = ?,
             OPERACAO_CONCLUIDA = 1
         WHERE ID_POP = ?`,
        [relatorioOperacaoId, relatorioOperacaoTipo, pop.id]
      );
      const [refreshed]: any = await pool.query(
        'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
        [pop.id]
      );
      return {
        closed: false,
        waitingSupportCount: pendingList.length,
        pendingSupportUnits: pendingList,
        pop: refreshed?.[0] ? mapPopRow(refreshed[0]) : pop,
        message: `Relatório de operação vinculado ao POP de Gerência (${pop.codigoUnico || pop.id}). O POP de Gerência permanecerá aberto até o encerramento de ${pendingList.length} POP(s) de Apoio pendente(s): ${pendingList.join(', ')}.`
      };
    }

    const autoResumo = await computePopEncerramentoResumo(pool, pop);
    const autoSinopse = String(autoResumo?.sinopse || `Operação encerrada via relatório (${relatorioOperacaoTipo}).`)
      .trim()
      .slice(0, 200);
    autoResumo.sinopse = autoSinopse;

    await pool.query(
      `UPDATE POPS_OPERACIONAIS
       SET STATUS_POP = 'ENCERRADO',
           OPERACAO_CONCLUIDA = 1,
           RELATORIO_OPERACAO_ID = ?,
           RELATORIO_OPERACAO_TIPO = ?,
           SINOPSE_ENCERRAMENTO = COALESCE(SINOPSE_ENCERRAMENTO, ?),
           RESUMO_ENCERRAMENTO_JSON = ?,
           ENCERRADO_EM = CURRENT_TIMESTAMP,
           ENCERRADO_POR_ID = ?,
           ENCERRADO_POR_NOME = ?
       WHERE ID_POP = ?`,
      [
        relatorioOperacaoId,
        relatorioOperacaoTipo,
        autoSinopse,
        JSON.stringify(autoResumo),
        actorId,
        actorName,
        pop.id
      ]
    );
    const [refreshed]: any = await pool.query(
      'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
      [pop.id]
    );
    return {
      closed: true,
      pop: refreshed?.[0] ? mapPopRow(refreshed[0]) : pop,
      message: `POP de Gerência ${pop.codigoUnico || pop.id} encerrado automaticamente com consolidação sistêmica.`
    };
  }

  // TIPO_POP === 'APOIO': encerra este POP de apoio e libera o POP de Gerência quando todos os apoios forem encerrados
  await pool.query(
    `UPDATE POPS_OPERACIONAIS
     SET STATUS_POP = 'ENCERRADO',
         OPERACAO_CONCLUIDA = 1,
         RELATORIO_OPERACAO_ID = ?,
         RELATORIO_OPERACAO_TIPO = ?,
         ENCERRADO_EM = CURRENT_TIMESTAMP,
         ENCERRADO_POR_ID = ?,
         ENCERRADO_POR_NOME = ?
     WHERE ID_POP = ?`,
    [relatorioOperacaoId, relatorioOperacaoTipo, actorId, actorName, pop.id]
  );

  let parentGerenciaReadyToClose = false;
  if (pop.popReferenciaId || pop.popReferenciaCodigo) {
    const [parentRows]: any = await pool.query(
      `SELECT * FROM POPS_OPERACIONAIS
       WHERE TIPO_POP = 'GERENCIA'
         AND (ID_POP = ? OR (CODIGO_UNICO IS NOT NULL AND ? IS NOT NULL AND UPPER(CODIGO_UNICO) = UPPER(?)))
       LIMIT 1`,
      [pop.popReferenciaId || '', pop.popReferenciaCodigo || null, pop.popReferenciaCodigo || null]
    );
    if (parentRows && parentRows[0]) {
      const parentPop = mapPopRow(parentRows[0]);
      if (parentPop.status === 'ABERTO') {
        const [remainingRows]: any = await pool.query(
          `SELECT COUNT(*) AS cnt
           FROM POPS_OPERACIONAIS
           WHERE TIPO_POP = 'APOIO'
             AND STATUS_POP = 'ABERTO'
             AND (POP_REFERENCIA_ID = ? OR (POP_REFERENCIA_CODIGO IS NOT NULL AND ? IS NOT NULL AND UPPER(POP_REFERENCIA_CODIGO) = UPPER(?)))`,
          [parentPop.id, parentPop.codigoUnico || null, parentPop.codigoUnico || null]
        );
        if (Number(remainingRows?.[0]?.cnt || 0) === 0) {
          // Marca o POP de Gerência como pronto para encerramento definitivo (com sinopse <= 200 chars e consolidação sistêmica)
          await pool.query(
            `UPDATE POPS_OPERACIONAIS
             SET OPERACAO_CONCLUIDA = 1
             WHERE ID_POP = ?`,
            [parentPop.id]
          );
          parentGerenciaReadyToClose = true;
        }
      }
    }
  }

  const [refreshed]: any = await pool.query(
    'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
    [pop.id]
  );
  return {
    closed: true,
    parentGerenciaClosed: false,
    allSupportsClosed: parentGerenciaReadyToClose,
    pop: refreshed?.[0] ? mapPopRow(refreshed[0]) : pop,
    message: parentGerenciaReadyToClose
      ? `POP de Apoio encerrado! Todos os POPs de apoio foram concluídos — o POP de Gerência (${pop.popReferenciaCodigo || ''}) está liberado para encerramento final com sinopse (máx. 200 caracteres) e consolidação sistêmica.`
      : `POP de Apoio encerrado automaticamente.`
  };
}

function enrichTargetsWithFlightMetrics(pop: any): any[] {
  const refPoint =
    pop.aeroportosHeliportos?.[0]?.lat != null && pop.aeroportosHeliportos?.[0]?.lng != null
      ? { lat: Number(pop.aeroportosHeliportos[0].lat), lng: Number(pop.aeroportosHeliportos[0].lng) }
      : pop.briefingLat != null && pop.briefingLng != null
      ? { lat: Number(pop.briefingLat), lng: Number(pop.briefingLng) }
      : null;

  const firstAircraftType = pop.aeronaves?.[0]?.tipo || 'Helicóptero';

  return (pop.alvos || []).map((alvo: any) => {
    if (refPoint && alvo?.lat != null && alvo?.lng != null) {
      const distKm = haversineKm(refPoint.lat, refPoint.lng, Number(alvo.lat), Number(alvo.lng));
      const flightMin = estimateFlightMinutes(distKm, firstAircraftType);
      return {
        ...alvo,
        distanciaReferenciaKm: distKm,
        tempoVooAproximadoMin: flightMin
      };
    }
    return alvo;
  });
}

function formatBrasiliaDateTime(ms: number): string {
  try {
    const dt = new Date(ms);
    const datePart = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(dt);
    const timePart = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(dt);
    return `${datePart} às ${timePart}`;
  } catch {
    return new Date(ms).toISOString();
  }
}

function computeBriefingUnlockInfo(
  dataBriefing?: string | null,
  horaBriefing?: string | null
): {
  briefingMs: number | null;
  briefingLabel: string | null;
  briefingStarted: boolean;
  unlocked: boolean;
  unlockMs: number | null;
  unlockLabel: string | null;
} {
  const cleanDate = String(dataBriefing || '').trim().slice(0, 10);
  const cleanTime = String(horaBriefing || '').trim().slice(0, 5);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) || !/^\d{2}:\d{2}$/.test(cleanTime)) {
    return {
      briefingMs: null,
      briefingLabel: 'Início do briefing',
      briefingStarted: false,
      unlocked: false,
      unlockMs: null,
      unlockLabel: '30 min após o horário do briefing'
    };
  }
  const briefingMs = Date.parse(`${cleanDate}T${cleanTime}:00-03:00`);
  if (!Number.isFinite(briefingMs)) {
    return {
      briefingMs: null,
      briefingLabel: 'Início do briefing',
      briefingStarted: false,
      unlocked: false,
      unlockMs: null,
      unlockLabel: '30 min após o horário do briefing'
    };
  }
  const unlockMs = briefingMs + 30 * 60 * 1000;
  const briefingLabel = formatBrasiliaDateTime(briefingMs);
  const unlockLabel = formatBrasiliaDateTime(unlockMs);
  const now = Date.now();
  return {
    briefingMs,
    briefingLabel,
    briefingStarted: now >= briefingMs,
    unlocked: now >= unlockMs,
    unlockMs,
    unlockLabel
  };
}

function computePairwiseTargetDistances(
  alvos: any[]
): Array<{ alvoAId: string; alvoBId: string; distanciaKm: number; tempoVooMin: number }> {
  const list = Array.isArray(alvos) ? alvos : [];
  const pairs: Array<{ alvoAId: string; alvoBId: string; distanciaKm: number; tempoVooMin: number }> = [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!a?.id || a.lat == null || a.lng == null) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (!b?.id || b.lat == null || b.lng == null) continue;
      const straight = haversineKm(Number(a.lat), Number(a.lng), Number(b.lat), Number(b.lng));
      const roadKm = Math.round(straight * 1.25 * 10) / 10;
      const tempoVooMin = estimateFlightMinutes(straight);
      pairs.push({
        alvoAId: String(a.id),
        alvoBId: String(b.id),
        distanciaKm: roadKm,
        tempoVooMin
      });
    }
  }
  return pairs;
}

function maskAlvoForEmbargo(
  alvo: any,
  unlockLabel: string | null,
  options?: { preserveBriefingDistance?: boolean; briefingLat?: number | null; briefingLng?: number | null }
) {
  const pessoasRaw = Array.isArray(alvo?.pessoas) ? alvo.pessoas : [];
  const periculosidades =
    pessoasRaw.length > 0
      ? pessoasRaw.map((p: any) => p?.grauRisco || 'MEDIO')
      : ['MEDIO'];
  const maskedPessoas = pessoasRaw.map((p: any, idx: number) => ({
    id: p?.id || `sig-${idx + 1}`,
    nome: `Alvo #${idx + 1} (Sigiloso)`,
    cpf: '',
    grauRisco: p?.grauRisco || 'MEDIO',
    fotosAlvo: []
  }));
  const extraRaw = Array.isArray(alvo?.enderecosAdicionais) ? alvo.enderecosAdicionais : [];
  const maskedEnderecosAdicionais = extraRaw.map((addr: any, idx: number) => ({
    id: addr?.id || `sig-addr-${idx + 1}`,
    rotulo: `Endereço Adicional #${idx + 2} (Sigiloso)`,
    endereco: 'Endereço sigiloso (liberado 30 min após o briefing)',
    cidade: '',
    uf: '',
    lat: null,
    lng: null,
    possuiMandadoBusca: undefined,
    solicitarApoioCanino: Boolean(addr?.solicitarApoioCanino),
    informacoesComplementares: '',
    guia: null,
    fotosImovel: [],
    veiculos: [],
    equipes: Array.isArray(addr?.equipes) ? addr.equipes : [],
    sigiloso: true
  }));
  let distBriefingKm: number | null = null;
  let tempoBriefingMin: number | null = null;
  if (options?.preserveBriefingDistance) {
    if (alvo?.distanciaBriefingKm != null) {
      distBriefingKm = Number(alvo.distanciaBriefingKm);
      tempoBriefingMin = alvo?.tempoBriefingMin != null ? Number(alvo.tempoBriefingMin) : null;
    } else if (
      alvo?.lat != null &&
      alvo?.lng != null &&
      options?.briefingLat != null &&
      options?.briefingLng != null
    ) {
      const straight = haversineKm(
        Number(options.briefingLat),
        Number(options.briefingLng),
        Number(alvo.lat),
        Number(alvo.lng)
      );
      distBriefingKm = Math.round(straight * 1.25 * 10) / 10;
      tempoBriefingMin = Math.max(1, Math.round((distBriefingKm / 55) * 60));
    }
  }
  return {
    id: alvo.id,
    prioridadeAlvo: alvo?.prioridadeAlvo === 'PESSOA' ? 'PESSOA' : 'IMOVEL',
    endereco: 'Endereço sigiloso (liberado 30 min após o briefing)',
    cidade: '',
    uf: '',
    lat: null,
    lng: null,
    possuiMandadoBusca: undefined,
    solicitarApoioCanino: Boolean(alvo?.solicitarApoioCanino),
    informacoesComplementares: '',
    guia: null,
    fotosImovel: [],
    veiculos: [],
    enderecosAdicionais: maskedEnderecosAdicionais,
    pessoas: maskedPessoas,
    equipes: Array.isArray(alvo?.equipes) ? alvo.equipes : [],
    sigiloso: true,
    desbloqueioEm: unlockLabel,
    quantidadeAlvosNoEndereco: Math.max(1, pessoasRaw.length),
    quantidadeEnderecos: 1 + maskedEnderecosAdicionais.length,
    periculosidades,
    distanciaBriefingKm: distBriefingKm,
    tempoBriefingMin,
    distanciasHospitais: [],
    distanciasVeterinarias: [],
    distanciaReferenciaKm: null,
    tempoVooAproximadoMin: null
  };
}

function mergeReferenceIntelIntoSupportAlvos(supportAlvos: any[], refAlvos: any[]): any[] {
  const refList = Array.isArray(refAlvos) ? refAlvos : [];
  const supList = Array.isArray(supportAlvos) ? supportAlvos : [];
  if (refList.length === 0) return supList;

  const refById = new Map<string, any>();
  for (const ra of refList) {
    if (ra?.id) refById.set(String(ra.id), ra);
  }

  return supList.map((sa: any, idx: number) => {
    const refMatch = (sa?.id && refById.get(String(sa.id))) || refList[idx] || null;
    if (!refMatch) return sa;
    // Em POP de Apoio, bloqueia equipes externas (somente unidade própria / departamento do apoio)
    const cleanEquipes = (Array.isArray(sa?.equipes) ? sa.equipes : []).filter(
      (eq: any) => eq && eq.origem !== 'EXTERNO'
    );
    const supExtraById = new Map<string, any>();
    for (const ea of Array.isArray(sa?.enderecosAdicionais) ? sa.enderecosAdicionais : []) {
      if (ea?.id) supExtraById.set(String(ea.id), ea);
    }
    const mergedEnderecosAdicionais = (Array.isArray(refMatch?.enderecosAdicionais)
      ? refMatch.enderecosAdicionais
      : []
    ).map((refAddr: any, aIdx: number) => {
      const supAddr =
        (refAddr?.id && supExtraById.get(String(refAddr.id))) ||
        (Array.isArray(sa?.enderecosAdicionais) ? sa.enderecosAdicionais[aIdx] : null);
      const cleanAddrEquipes = (Array.isArray(supAddr?.equipes) ? supAddr.equipes : []).filter(
        (eq: any) => eq && eq.origem !== 'EXTERNO'
      );
      return {
        ...refAddr,
        equipes: cleanAddrEquipes
      };
    });
    return {
      ...refMatch,
      id: refMatch.id || sa.id,
      equipes: cleanEquipes,
      ...(mergedEnderecosAdicionais.length > 0 ? { enderecosAdicionais: mergedEnderecosAdicionais } : {})
    };
  });
}

function consolidateSupportTeamsIntoGerenciaPop(gerenciaPop: any, childApoios: any[]): any {
  if (!Array.isArray(childApoios) || childApoios.length === 0) return gerenciaPop;
  const baseAlvos = Array.isArray(gerenciaPop.alvos) ? gerenciaPop.alvos : [];
  if (baseAlvos.length === 0) return gerenciaPop;

  const mergeEquipeList = (baseEq: any[], extraSources: Array<{ apoio: any; equipes: any[] }>) => {
    const out = Array.isArray(baseEq) ? [...baseEq] : [];
    const seen = new Set(out.map((e: any) => String(e?.id || '')));
    for (const { apoio, equipes } of extraSources) {
      const designated = (Array.isArray(equipes) ? equipes : []).filter(
        (eq: any) =>
          eq &&
          (eq.unitId ||
            (Array.isArray(eq.membros) && eq.membros.length > 0) ||
            (Array.isArray(eq.viaturas) && eq.viaturas.length > 0) ||
            Number(eq.quantidadePoliciais || 0) > 0)
      );
      for (const eq of designated) {
        const taggedId = `apoio-${apoio.id}-${eq.id || eq.unitId || 'eq'}`;
        if (seen.has(taggedId)) continue;
        seen.add(taggedId);
        out.push({
          ...eq,
          id: taggedId,
          departmentId: eq.departmentId || apoio.departamentoCriadorId || '',
          departmentName: eq.departmentName || apoio.departamentoCriadorNome || '',
          popApoioId: apoio.id
        });
      }
    }
    return out;
  };

  const enrichedAlvos = baseAlvos.map((alvo: any, alvoIdx: number) => {
    const primarySources: Array<{ apoio: any; equipes: any[] }> = [];
    const matchedPairs: Array<{ apoio: any; alvo: any }> = [];

    for (const apoio of childApoios) {
      const apoioAlvos = Array.isArray(apoio.alvos) ? apoio.alvos : [];
      const matchingApoioAlvo =
        apoioAlvos.find((aa: any) => aa?.id && alvo?.id && String(aa.id) === String(alvo.id)) ||
        (apoioAlvos.length === baseAlvos.length ? apoioAlvos[alvoIdx] : null);
      if (!matchingApoioAlvo) continue;
      matchedPairs.push({ apoio, alvo: matchingApoioAlvo });
      if (Array.isArray(matchingApoioAlvo.equipes)) {
        primarySources.push({ apoio, equipes: matchingApoioAlvo.equipes });
      }
    }

    const enrichedEnderecosAdicionais = Array.isArray(alvo?.enderecosAdicionais)
      ? alvo.enderecosAdicionais.map((addr: any, addrIdx: number) => {
          const addrSources: Array<{ apoio: any; equipes: any[] }> = [];
          for (const pair of matchedPairs) {
            const supAddrs = Array.isArray(pair.alvo?.enderecosAdicionais)
              ? pair.alvo.enderecosAdicionais
              : [];
            const matchAddr =
              supAddrs.find((sa: any) => sa?.id && addr?.id && String(sa.id) === String(addr.id)) ||
              (supAddrs.length === alvo.enderecosAdicionais.length ? supAddrs[addrIdx] : null);
            if (matchAddr && Array.isArray(matchAddr.equipes)) {
              addrSources.push({ apoio: pair.apoio, equipes: matchAddr.equipes });
            }
          }
          return {
            ...addr,
            equipes: mergeEquipeList(addr?.equipes || [], addrSources)
          };
        })
      : alvo?.enderecosAdicionais;

    return {
      ...alvo,
      equipes: mergeEquipeList(alvo?.equipes || [], primarySources),
      ...(enrichedEnderecosAdicionais ? { enderecosAdicionais: enrichedEnderecosAdicionais } : {})
    };
  });

  return {
    ...gerenciaPop,
    alvos: enrichedAlvos
  };
}

function sanitizePopTargetsForViewer(
  pop: any,
  viewerUnitId: string,
  viewerDeptId: string,
  viewerUserId: string,
  viewerHasAircraft: boolean,
  isGeral: boolean,
  viewerDeptName?: string,
  viewerDeptCode?: string,
  isDeptAdminOrArmeiro?: boolean,
  parentGerenciaPop?: any | null,
  extraCtx?: {
    hasCanil?: boolean;
    unitLat?: number | null;
    unitLng?: number | null;
    canManagePops?: boolean;
    isCoordenadorOuSub?: boolean;
    hasMultiUnitScope?: boolean;
  }
) {
  const viewerHasCanil = Boolean(extraCtx?.hasCanil);
  const viewerUnitLat = extraCtx?.unitLat ?? null;
  const viewerUnitLng = extraCtx?.unitLng ?? null;
  const viewerCanManagePops = Boolean(isGeral || extraCtx?.canManagePops);
  const viewerIsCoordOuSub = Boolean(extraCtx?.isCoordenadorOuSub);
  const viewerHasMultiUnitScope = Boolean(isGeral || extraCtx?.hasMultiUnitScope);

  const isFullPowerManager = isUserFullPowerManagerOnPop(
    pop,
    { userId: viewerUserId, isGeral },
    parentGerenciaPop
  );

  const gerenciaOriginUnitId =
    pop.tipoPop === 'GERENCIA'
      ? String(pop.unidadeCriadoraId || '').trim()
      : String(parentGerenciaPop?.unidadeCriadoraId || '').trim();

  const isGerenciaOriginUnit = Boolean(
    isFullPowerManager || (gerenciaOriginUnitId && viewerUnitId && gerenciaOriginUnitId === viewerUnitId)
  );

  // Calcula desbloqueio do sigilo:
  // - Criador, Delegado Chefe (autoridadeResponsavel) e Gestores Auxiliares: acesso irrestrito imediato
  // - Autoridade responsável: no início do briefing
  // - Alvos, cidades, hospitais, vet e encerramento (padrão): 30 min após briefing
  // - Apoio aerotático: 24h antes (se autorizado) OU (tempo de voo da base + 2h) antes do briefing
  const effectiveBriefingDate = pop.dataBriefing || parentGerenciaPop?.dataBriefing || '';
  const effectiveBriefingTime = pop.horaBriefing || parentGerenciaPop?.horaBriefing || '';
  const effectiveBriefingLat = pop.briefingLat ?? parentGerenciaPop?.briefingLat ?? null;
  const effectiveBriefingLng = pop.briefingLng ?? parentGerenciaPop?.briefingLng ?? null;
  const unlockInfo = computeBriefingUnlockInfo(effectiveBriefingDate, effectiveBriefingTime);

  const link = getPopLinkStatus(pop, viewerUnitId, viewerDeptId, viewerDeptName, viewerDeptCode);
  const isParticipant = Boolean(viewerUserId && isUserParticipantInPop(pop, viewerUserId));

  // Métricas e janela de liberação exclusiva para unidade Aerotática vinculada
  let distanciaBaseBriefingKm: number | null = null;
  let tempoVooBaseBriefingMin: number | null = null;
  if (
    viewerUnitLat != null &&
    viewerUnitLng != null &&
    effectiveBriefingLat != null &&
    effectiveBriefingLng != null
  ) {
    const straightKm = haversineKm(
      Number(viewerUnitLat),
      Number(viewerUnitLng),
      Number(effectiveBriefingLat),
      Number(effectiveBriefingLng)
    );
    distanciaBaseBriefingKm = straightKm;
    tempoVooBaseBriefingMin = estimateFlightMinutes(straightKm, pop.aeronaves?.[0]?.tipo || 'Helicóptero');
  }

  const popHasAerotatico = Boolean(pop.apoioAerotatico || parentGerenciaPop?.apoioAerotatico);
  const liberarAereo24h = Boolean(
    pop.liberarCoordenadasAereo24h || parentGerenciaPop?.liberarCoordenadasAereo24h
  );
  const isAerotaticoLinked = Boolean(
    viewerHasAircraft && (link.unitLinked || link.departmentLinked || isParticipant || pop.tipoPop === 'APOIO')
  );

  let aeroUnlocked = false;
  let aerotaticoDesbloqueioEm: string | null = null;
  let aerotaticoMotivoDesbloqueio: string | null = null;
  if (isAerotaticoLinked && !isGerenciaOriginUnit) {
    if (unlockInfo.briefingMs != null) {
      if (liberarAereo24h) {
        const aeroMs = unlockInfo.briefingMs - 24 * 60 * 60 * 1000;
        aeroUnlocked = Date.now() >= aeroMs;
        aerotaticoDesbloqueioEm = formatBrasiliaDateTime(aeroMs);
        aerotaticoMotivoDesbloqueio = 'Liberação antecipada (24h antes do briefing)';
      } else {
        const flightOffsetMin = tempoVooBaseBriefingMin != null ? tempoVooBaseBriefingMin : 60;
        const totalBeforeMin = flightOffsetMin + 120;
        const aeroMs = unlockInfo.briefingMs - totalBeforeMin * 60 * 1000;
        aeroUnlocked = Date.now() >= aeroMs;
        aerotaticoDesbloqueioEm = formatBrasiliaDateTime(aeroMs);
        aerotaticoMotivoDesbloqueio = `2h antes do briefing + ${flightOffsetMin} min de voo estimado da base`;
      }
    } else if (popHasAerotatico && liberarAereo24h) {
      aeroUnlocked = true;
      aerotaticoMotivoDesbloqueio = 'Liberação antecipada para unidade aerotática';
    }
  }

  const canSeeFullTargetIntel = isFullPowerManager || isGerenciaOriginUnit || unlockInfo.unlocked || aeroUnlocked;
  const canSeeAutoridade = isFullPowerManager || isGerenciaOriginUnit || unlockInfo.briefingStarted || aeroUnlocked;
  const canSeeHospitaisEVet = isFullPowerManager || isGerenciaOriginUnit || unlockInfo.unlocked || aeroUnlocked;
  const canSeeLocaisEncerramento = isFullPowerManager || isGerenciaOriginUnit || unlockInfo.unlocked;

  // Determina quais alvos são visíveis para este visualizador (compartimentação por unidade/departamento)
  let visibleAlvos: any[] = [];
  const isPopCreatorUnit = Boolean(viewerUnitId && pop.unidadeCriadoraId === viewerUnitId);
  const isSupportDeptManager = Boolean(
    pop.tipoPop === 'APOIO' &&
      viewerCanManagePops &&
      viewerHasMultiUnitScope &&
      matchesDepartmentRef(
        pop.departamentoCriadorId,
        pop.departamentoCriadorNome,
        viewerDeptId,
        viewerDeptName,
        viewerDeptCode
      )
  );

  const isCanilLinked = Boolean(
    viewerHasCanil &&
      (pop.empregoCanino || parentGerenciaPop?.empregoCanino) &&
      (link.unitLinked || link.departmentLinked || isParticipant || isPopCreatorUnit)
  );

  if (isFullPowerManager || isPopCreatorUnit || isSupportDeptManager) {
    visibleAlvos =
      viewerHasAircraft && canSeeFullTargetIntel
        ? enrichTargetsWithFlightMetrics(pop)
        : [...(pop.alvos || [])];
  } else if (isAerotaticoLinked) {
    visibleAlvos = canSeeFullTargetIntel
      ? enrichTargetsWithFlightMetrics(pop)
      : [...(pop.alvos || [])];
  } else if (isCanilLinked) {
    visibleAlvos = (pop.alvos || []).filter((alvo: any) => {
      if (alvo?.solicitarApoioCanino) return true;
      if (
        Array.isArray(alvo?.enderecosAdicionais) &&
        alvo.enderecosAdicionais.some((addr: any) => Boolean(addr?.solicitarApoioCanino))
      ) {
        return true;
      }
      if (viewerUserId && getAllAlvoGuias(alvo).some((g: any) => String(g?.userId || '') === viewerUserId)) {
        return true;
      }
      return getAllAlvoEquipes(alvo).some((eq: any) => {
        if (viewerUnitId && eq?.unitId === viewerUnitId) return true;
        if (viewerUserId && Array.isArray(eq?.membros) && eq.membros.some((m: any) => m?.userId === viewerUserId)) {
          return true;
        }
        return matchesDepartmentRef(eq?.departmentId, eq?.departmentName, viewerDeptId, viewerDeptName, viewerDeptCode);
      });
    });
  } else {
    visibleAlvos = (pop.alvos || []).filter((alvo: any) => {
      if (viewerUserId && getAllAlvoGuias(alvo).some((g: any) => String(g?.userId || '') === viewerUserId)) {
        return true;
      }
      return getAllAlvoEquipes(alvo).some((eq: any) => {
        if (viewerUnitId && eq?.unitId === viewerUnitId) return true;
        if (
          viewerUserId &&
          Array.isArray(eq?.membros) &&
          eq.membros.some((m: any) => m?.userId === viewerUserId)
        ) {
          return true;
        }
        if (pop.tipoPop === 'APOIO') {
          return false;
        }
        const deptMatch = matchesDepartmentRef(
          eq?.departmentId,
          eq?.departmentName,
          viewerDeptId,
          viewerDeptName,
          viewerDeptCode
        );
        if (!deptMatch) return false;
        return !eq?.unitId || Boolean(isDeptAdminOrArmeiro);
      });
    });
  }

  // Sigilo entre departamentos nas equipes de um mesmo alvo até 30 min após o início do briefing:
  // Antes da liberação do sigilo, apoiadores NÃO visualizam equipes/unidades de OUTROS departamentos no mesmo alvo.
  if (!unlockInfo.unlocked && !isFullPowerManager && !isGerenciaOriginUnit) {
    const keepSameDeptOrSelfEq = (eq: any) => {
      if (viewerUnitId && eq?.unitId === viewerUnitId) return true;
      if (
        viewerUserId &&
        Array.isArray(eq?.membros) &&
        eq.membros.some((m: any) => m?.userId === viewerUserId)
      ) {
        return true;
      }
      return matchesDepartmentRef(
        eq?.departmentId,
        eq?.departmentName,
        viewerDeptId,
        viewerDeptName,
        viewerDeptCode
      );
    };
    visibleAlvos = visibleAlvos.map((alvo: any) => ({
      ...alvo,
      equipes: (alvo.equipes || []).filter(keepSameDeptOrSelfEq),
      ...(Array.isArray(alvo?.enderecosAdicionais)
        ? {
            enderecosAdicionais: alvo.enderecosAdicionais.map((addr: any) => ({
              ...addr,
              equipes: (addr.equipes || []).filter(keepSameDeptOrSelfEq)
            }))
          }
        : {})
    }));
  }

  // Para usuário de unidade operacional em POP de Apoio (não gestor pleno/criador/gestor dept/aerotático), filtra equipes do alvo para mostrar somente a da sua unidade
  if (
    pop.tipoPop === 'APOIO' &&
    !isFullPowerManager &&
    !isPopCreatorUnit &&
    !isSupportDeptManager &&
    !isAerotaticoLinked &&
    viewerUnitId
  ) {
    const keepEq = (eq: any) =>
      eq?.unitId === viewerUnitId ||
      (viewerUserId &&
        Array.isArray(eq?.membros) &&
        eq.membros.some((m: any) => m?.userId === viewerUserId));
    visibleAlvos = visibleAlvos.map((alvo: any) => ({
      ...alvo,
      equipes: (alvo.equipes || []).filter(keepEq),
      ...(Array.isArray(alvo?.enderecosAdicionais)
        ? {
            enderecosAdicionais: alvo.enderecosAdicionais.map((addr: any) => ({
              ...addr,
              equipes: (addr.equipes || []).filter(keepEq)
            }))
          }
        : {})
    }));
  }

  // Calcula distâncias (rodoviária e tempo de voo) entre pares de alvos ANTES de mascarar
  const distanciasEntreAlvos = computePairwiseTargetDistances(visibleAlvos);

  const effectiveUnlockLabel =
    isAerotaticoLinked && aerotaticoDesbloqueioEm
      ? aerotaticoDesbloqueioEm
      : unlockInfo.unlockLabel;

  const finalAlvos = canSeeFullTargetIntel
    ? visibleAlvos.map((a: any) => ({
        ...a,
        prioridadeAlvo: a?.prioridadeAlvo === 'PESSOA' ? 'PESSOA' : 'IMOVEL',
        sigiloso: false,
        desbloqueioEm: null,
        quantidadeAlvosNoEndereco: Math.max(1, Array.isArray(a?.pessoas) ? a.pessoas.length : 0),
        quantidadeEnderecos: 1 + (Array.isArray(a?.enderecosAdicionais) ? a.enderecosAdicionais.length : 0),
        periculosidades:
          Array.isArray(a?.pessoas) && a.pessoas.length > 0
            ? a.pessoas.map((p: any) => p?.grauRisco || 'MEDIO')
            : ['MEDIO']
      }))
    : visibleAlvos.map((a: any) =>
        maskAlvoForEmbargo(a, effectiveUnlockLabel, {
          preserveBriefingDistance: isCanilLinked || isAerotaticoLinked,
          briefingLat: effectiveBriefingLat,
          briefingLng: effectiveBriefingLng
        })
      );

  // Isolamento de Pernoite por Departamento / Grupos de Hospedagem: gestores plenos e unidade criadora veem todos; demais veem só seu grupo/departamento
  const effectivePernoiteModo =
    (parentGerenciaPop?.pernoiteModo || pop.pernoiteModo) === 'POR_DEPARTAMENTO'
      ? 'POR_DEPARTAMENTO'
      : 'UNICO';
  const rawGruposHospedagem: any[] =
    Array.isArray(pop.gruposHospedagem) && pop.gruposHospedagem.length > 0
      ? pop.gruposHospedagem
      : Array.isArray(parentGerenciaPop?.gruposHospedagem)
      ? parentGerenciaPop.gruposHospedagem
      : [];
  const rawPernoitePorDept: any[] = Array.isArray(pop.pernoitePorDepartamento) && pop.pernoitePorDepartamento.length > 0
    ? pop.pernoitePorDepartamento
    : Array.isArray(parentGerenciaPop?.pernoitePorDepartamento)
    ? parentGerenciaPop.pernoitePorDepartamento
    : [];

  let finalGruposHospedagem = rawGruposHospedagem;
  let finalPernoitePorDepartamento = rawPernoitePorDept;
  let finalCidadesPernoite = Array.isArray(pop.cidadesPernoite) ? pop.cidadesPernoite : [];
  let finalHospedagens = Array.isArray(pop.hospedagens) ? pop.hospedagens : [];

  if (!isGerenciaOriginUnit && !isFullPowerManager && effectivePernoiteModo === 'POR_DEPARTAMENTO') {
    const sourceUnidadesApoio = Array.isArray(parentGerenciaPop?.unidadesApoio)
      ? parentGerenciaPop.unidadesApoio
      : Array.isArray(pop.unidadesApoio)
      ? pop.unidadesApoio
      : [];
    const sourceDeptApoio = Array.isArray(parentGerenciaPop?.departamentosApoio)
      ? parentGerenciaPop.departamentosApoio
      : Array.isArray(pop.departamentosApoio)
      ? pop.departamentosApoio
      : [];

    const assignedGroupIds = new Set<string>();
    for (const u of sourceUnidadesApoio) {
      if (viewerUnitId && u?.unitId === viewerUnitId && u?.grupoHospedagemId) {
        assignedGroupIds.add(String(u.grupoHospedagemId));
      }
    }
    for (const d of sourceDeptApoio) {
      if (
        d?.grupoHospedagemId &&
        matchesDepartmentRef(d?.departmentId, d?.departmentName, viewerDeptId, viewerDeptName, viewerDeptCode)
      ) {
        assignedGroupIds.add(String(d.grupoHospedagemId));
      }
    }

    const matchedEntries = rawPernoitePorDept.filter((entry: any) =>
      matchesDepartmentRef(
        entry?.departmentId,
        entry?.departmentName,
        viewerDeptId,
        viewerDeptName,
        viewerDeptCode
      )
    );
    for (const e of matchedEntries) {
      if (e?.grupoHospedagemId) assignedGroupIds.add(String(e.grupoHospedagemId));
    }

    const matchedGroups = rawGruposHospedagem.filter((g: any) => assignedGroupIds.has(String(g?.id || '')));
    finalGruposHospedagem = matchedGroups;
    finalPernoitePorDepartamento = matchedEntries;

    if (matchedGroups.length > 0 || matchedEntries.length > 0) {
      const cityList: any[] = [];
      const lodgList: any[] = [];
      for (const g of matchedGroups) {
        if (g?.cidade?.municipio) cityList.push(g.cidade);
        if (Array.isArray(g?.hospedagens)) lodgList.push(...g.hospedagens);
      }
      for (const e of matchedEntries) {
        if (e?.cidade?.municipio) cityList.push(e.cidade);
        if (Array.isArray(e?.cidadesPernoite)) cityList.push(...e.cidadesPernoite);
        if (Array.isArray(e?.hospedagens)) lodgList.push(...e.hospedagens);
      }
      const uniqueCities = new Map<string, any>();
      for (const c of cityList) {
        if (c?.municipio) {
          uniqueCities.set(`${normalizeUnitLabel(c.municipio)}-${String(c.uf || '').toUpperCase()}`, c);
        }
      }
      finalCidadesPernoite = Array.from(uniqueCities.values());
      const mergedLodg = new Map<string, any>();
      for (const h of lodgList) {
        if (h?.id) mergedLodg.set(String(h.id), h);
      }
      if (pop.tipoPop === 'GERENCIA') {
        finalHospedagens = Array.from(mergedLodg.values());
      } else {
        const allowedCities = new Set(
          finalCidadesPernoite.map((c: any) => normalizeUnitLabel(c.municipio))
        );
        const ownValid = (Array.isArray(pop.hospedagens) ? pop.hospedagens : []).filter(
          (h: any) => !h?.cidade || allowedCities.size === 0 || allowedCities.has(normalizeUnitLabel(h.cidade))
        );
        for (const h of ownValid) {
          if (h?.id) mergedLodg.set(String(h.id), h);
        }
        finalHospedagens = Array.from(mergedLodg.values());
      }
    } else {
      finalCidadesPernoite = [];
      if (pop.tipoPop === 'GERENCIA') finalHospedagens = [];
    }
  }

  // Permissões exatas para a UI (espelhadas e validadas também nas rotas de escrita)
  const hasUnitTargetSlot = Boolean(
    viewerUnitId &&
      (pop.alvos || []).some((a: any) =>
        getAllAlvoEquipes(a).some((eq: any) => eq?.unitId === viewerUnitId)
      )
  );

  const isDirectCanilGerenciaLink = Boolean(
    pop.tipoPop === 'GERENCIA' &&
      viewerHasCanil &&
      pop.empregoCanino &&
      link.unitLinked
  );

  const supportTargetUnitId = viewerUnitId || String(pop.unidadeCriadoraId || '').trim();
  const supportTeamAlreadyDesignated =
    pop.tipoPop === 'APOIO' && hasNamedMembersInPop(pop, supportTargetUnitId);
  const isInDesignatedTeam = Boolean(viewerUserId && isUserInDesignatedTeamOnPop(pop, viewerUserId));
  const isAuthorizedSupportEditor =
    isFullPowerManager ||
    Boolean(viewerUserId && pop.criadorId === viewerUserId) ||
    isSupportDeptManager ||
    Boolean(viewerHasCanil && isPopCreatorUnit && (viewerIsCoordOuSub || viewerCanManagePops));

  const viewerCanMoveSupportPop =
    pop.tipoPop === 'APOIO' &&
    pop.status === 'ABERTO' &&
    (isAuthorizedSupportEditor ||
      (supportTeamAlreadyDesignated
        ? isInDesignatedTeam
        : hasUnitTargetSlot || isPopCreatorUnit));

  const viewerCanEditFull =
    pop.status === 'ABERTO' &&
    (pop.tipoPop === 'GERENCIA'
      ? isFullPowerManager || (isPopCreatorUnit && (viewerCanManagePops || pop.criadorId === viewerUserId))
      : isAuthorizedSupportEditor);

  const viewerCanCreateApoio =
    pop.status === 'ABERTO' &&
    pop.tipoPop === 'GERENCIA' &&
    !isPopCreatorUnit &&
    !isFullPowerManager &&
    (isGeral ||
      (isDirectCanilGerenciaLink
        ? viewerIsCoordOuSub || viewerCanManagePops
        : link.unitLinked
        ? viewerCanManagePops || viewerIsCoordOuSub || Boolean(isDeptAdminOrArmeiro)
        : link.departmentLinked && viewerCanManagePops));

  const viewerCanDesignateUnitTeam = viewerCanMoveSupportPop;

  const viewerCanClosePop =
    pop.status === 'ABERTO' &&
    (pop.tipoPop === 'GERENCIA'
      ? isFullPowerManager || (isPopCreatorUnit && (viewerCanManagePops || pop.criadorId === viewerUserId))
      : viewerCanMoveSupportPop);

  const viewerCanViewDeptConsolidated =
    pop.tipoPop === 'GERENCIA'
      ? isFullPowerManager ||
        (viewerCanManagePops && viewerHasMultiUnitScope && (link.departmentLinked || link.unitLinked || isPopCreatorUnit))
      : isFullPowerManager || isSupportDeptManager;

  const effectiveGestoresAuxiliares =
    Array.isArray(pop.gestoresAuxiliares) && pop.gestoresAuxiliares.length > 0
      ? pop.gestoresAuxiliares
      : Array.isArray(parentGerenciaPop?.gestoresAuxiliares)
      ? parentGerenciaPop.gestoresAuxiliares
      : [];

  return {
    ...pop,
    autoridadeResponsavel: canSeeAutoridade
      ? pop.autoridadeResponsavel || parentGerenciaPop?.autoridadeResponsavel || null
      : null,
    gestoresAuxiliares: canSeeAutoridade ? effectiveGestoresAuxiliares : [],
    autoridadeSigilosa: !canSeeAutoridade && Boolean(pop.autoridadeResponsavel || parentGerenciaPop?.autoridadeResponsavel),
    autoridadeDesbloqueioEm: canSeeAutoridade ? null : unlockInfo.briefingLabel,
    cidadesOperacao: canSeeFullTargetIntel ? pop.cidadesOperacao || [] : [],
    cidadesOperacaoSigilosas: !canSeeFullTargetIntel,
    pernoiteModo: effectivePernoiteModo,
    gruposHospedagem: finalGruposHospedagem,
    pernoitePorDepartamento: finalPernoitePorDepartamento,
    cidadesPernoite: finalCidadesPernoite,
    hospedagens: finalHospedagens,
    hospitais: canSeeHospitaisEVet ? pop.hospitais || [] : [],
    clinicasVeterinarias: canSeeHospitaisEVet ? pop.clinicasVeterinarias || [] : [],
    hospitaisSigilosos: !canSeeHospitaisEVet,
    locaisEncerramento: canSeeLocaisEncerramento ? pop.locaisEncerramento || [] : [],
    locaisEncerramentoSigilosos: !canSeeLocaisEncerramento,
    alvosSigilosos: !canSeeFullTargetIntel,
    desbloqueioSigiloEm: canSeeFullTargetIntel ? null : effectiveUnlockLabel,
    desbloqueioAereoEm: isAerotaticoLinked ? aerotaticoDesbloqueioEm : null,
    supportTeamAlreadyDesignated,
    distanciasEntreAlvos,
    tempoVooBaseBriefingMin,
    distanciaBaseBriefingKm,
    aerotaticoDesbloqueioEm: isAerotaticoLinked ? aerotaticoDesbloqueioEm : null,
    aerotaticoMotivoDesbloqueio: isAerotaticoLinked ? aerotaticoMotivoDesbloqueio : null,
    viewerIsAerotatico: isAerotaticoLinked,
    viewerIsCanil: isCanilLinked,
    viewerIsFullPowerManager: isFullPowerManager,
    viewerCanViewDeptConsolidated,
    gerenciaCriadoraUnidadeId: gerenciaOriginUnitId || null,
    viewerCanEditFull,
    viewerCanCreateApoio,
    viewerCanDesignateUnitTeam,
    viewerCanClosePop,
    alvos: finalAlvos
  };
}

function formatPriceLevelLabel(priceLevel?: string, priceRange?: any): string {
  if (priceRange?.startPrice?.units || priceRange?.endPrice?.units) {
    const curr = priceRange?.startPrice?.currencyCode || priceRange?.endPrice?.currencyCode || 'BRL';
    const prefix = curr === 'BRL' ? 'R$' : curr;
    const start = priceRange?.startPrice?.units;
    const end = priceRange?.endPrice?.units;
    if (start && end) return `${prefix} ${start} – ${prefix} ${end}`;
    if (start) return `A partir de ${prefix} ${start}`;
    if (end) return `Até ${prefix} ${end}`;
  }
  switch (priceLevel) {
    case 'PRICE_LEVEL_FREE':
      return 'Gratuito';
    case 'PRICE_LEVEL_INEXPENSIVE':
      return '$ • Econômico';
    case 'PRICE_LEVEL_MODERATE':
      return '$$ • Moderado';
    case 'PRICE_LEVEL_EXPENSIVE':
      return '$$$ • Alto';
    case 'PRICE_LEVEL_VERY_EXPENSIVE':
      return '$$$$ • Premium';
    default:
      return 'Consultar tarifa';
  }
}

let legacyGeocodeDenied = false;

function getMapsApiKey(): string {
  const candidates = [
    process.env.GOOGLE_MAPS_API_KEY,
    process.env.VITE_GOOGLE_MAPS_API_KEY,
    process.env.MAPS_API_KEY,
    process.env.GOOGLE_API_KEY
  ];
  for (const raw of candidates) {
    const val = String(raw || '').trim();
    if (
      val.length >= 15 &&
      !/^(your_|placeholder|changeme|example)/i.test(val)
    ) {
      return val;
    }
  }
  return '';
}

const BR_STATE_TO_UF: Record<string, string> = {
  acre: 'AC',
  alagoas: 'AL',
  amapa: 'AP',
  amazonas: 'AM',
  bahia: 'BA',
  ceara: 'CE',
  'distrito federal': 'DF',
  'espirito santo': 'ES',
  goias: 'GO',
  maranhao: 'MA',
  'mato grosso': 'MT',
  'mato grosso do sul': 'MS',
  'minas gerais': 'MG',
  para: 'PA',
  paraiba: 'PB',
  parana: 'PR',
  pernambuco: 'PE',
  piaui: 'PI',
  'rio de janeiro': 'RJ',
  'rio grande do norte': 'RN',
  'rio grande do sul': 'RS',
  rondonia: 'RO',
  roraima: 'RR',
  'santa catarina': 'SC',
  'sao paulo': 'SP',
  sergipe: 'SE',
  tocantins: 'TO'
};

function resolveBrazilianUf(stateRaw?: string): string {
  const clean = String(stateRaw || '').trim();
  if (!clean) return '';
  if (clean.length === 2) return clean.toUpperCase();
  const norm = clean
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return BR_STATE_TO_UF[norm] || clean;
}

function formatNominatimAddress(row: any, fallbackQuery = ''): {
  formattedAddress: string;
  road: string;
  houseNumber: string;
  suburb: string;
  city: string;
  state: string;
  postcode: string;
} {
  const addr = row?.address || {};
  const road = String(
    addr.road ||
      addr.pedestrian ||
      addr.residential ||
      addr.avenue ||
      addr.highway ||
      addr.footway ||
      addr.path ||
      addr.amenity ||
      row?.name ||
      ''
  ).trim();
  const houseNumber = String(addr.house_number || '').trim();
  const suburb = String(
    addr.suburb || addr.neighbourhood || addr.quarter || addr.city_district || addr.village || ''
  ).trim();
  const city = String(
    addr.city || addr.town || addr.municipality || addr.county || addr.village || ''
  ).trim();
  const state = resolveBrazilianUf(addr['ISO3166-2-lvl4']?.split('-')[1] || addr.state || '');
  const postcode = String(addr.postcode || '').trim();

  const parts: string[] = [];
  if (road) {
    parts.push(houseNumber ? `${road}, ${houseNumber}` : road);
  }
  if (suburb && suburb.toLowerCase() !== road.toLowerCase() && suburb.toLowerCase() !== city.toLowerCase()) {
    parts.push(suburb);
  }
  if (city) {
    parts.push(state ? `${city} - ${state}` : city);
  } else if (state) {
    parts.push(state);
  }
  if (postcode) {
    parts.push(`CEP ${postcode}`);
  }

  const formattedAddress = parts.length > 0 ? parts.join(', ') : String(row?.display_name || fallbackQuery);
  return { formattedAddress, road, houseNumber, suburb, city, state, postcode };
}

async function geocodeViaNominatim(
  address: string,
  cidade = '',
  uf = '',
  limit = 5
): Promise<
  Array<{
    lat: number;
    lng: number;
    formattedAddress: string;
    road?: string;
    houseNumber?: string;
    suburb?: string;
    city?: string;
    state?: string;
    postcode?: string;
  }>
> {
  const cleanAddr = String(address || '').trim().slice(0, 300);
  const cleanCity = String(cidade || '').trim().slice(0, 120);
  const cleanUf = String(uf || '').trim().toUpperCase().slice(0, 4);
  const maxItems = Math.max(1, Math.min(5, Number(limit) || 5));
  if (!cleanAddr) return [];

  const parseRows = (rows: any[], fallback: string) => {
    const out: Array<{
      lat: number;
      lng: number;
      formattedAddress: string;
      road?: string;
      houseNumber?: string;
      suburb?: string;
      city?: string;
      state?: string;
      postcode?: string;
    }> = [];
    const seen = new Set<string>();
    for (const r of rows) {
      if (r?.lat == null || r?.lon == null) continue;
      const lat = Number(r.lat);
      const lng = Number(r.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const fmt = formatNominatimAddress(r, fallback);
      const key = `${lat.toFixed(5)},${lng.toFixed(5)}|${fmt.formattedAddress.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ lat, lng, ...fmt });
      if (out.length >= maxItems) break;
    }
    return out;
  };

  const fetchNominatim = async (params: URLSearchParams, fallback: string) => {
    const url = `https://nominatim.openstreetmap.org/search?${params.toString()}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'ArmeriaPCMG-POP/1.0 (+https://efapp.com.br)',
        'Accept-Language': 'pt-BR,pt;q=0.9'
      },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return [];
    const rows: any = await res.json().catch(() => []);
    return Array.isArray(rows) ? parseRows(rows, fallback) : [];
  };

  try {
    // 1. Consulta completa textual
    const p1 = new URLSearchParams({
      format: 'json',
      addressdetails: '1',
      countrycodes: 'br',
      limit: String(maxItems),
      q: cleanAddr
    });
    const direct = await fetchNominatim(p1, cleanAddr);
    if (direct.length > 0) return direct;

    // 2. Consulta estruturada (logradouro + cidade + UF) quando cidade foi informada
    if (cleanCity) {
      const streetOnly = cleanAddr
        .replace(new RegExp(cleanCity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '')
        .replace(/\bBrasil\b/gi, '')
        .replace(new RegExp(`\\b${cleanUf}\\b`, 'gi'), '')
        .replace(/[,\s-]+$/g, '')
        .trim();
      if (streetOnly) {
        const p2 = new URLSearchParams({
          format: 'json',
          addressdetails: '1',
          countrycodes: 'br',
          limit: String(maxItems),
          street: streetOnly,
          city: cleanCity,
          ...(cleanUf ? { state: cleanUf } : {}),
          country: 'Brasil'
        });
        const structured = await fetchNominatim(p2, cleanAddr);
        if (structured.length > 0) return structured;
      }
    }

    // 3. Fallback simplificado removendo complementos/números muito específicos
    const simplified = cleanAddr
      .replace(/\b(apt|apto|apartamento|bloco|bl|sala|sl|casa|cs|fundos|andar|lote|lt|quadra|qd|compl|complemento)\.?\s*[\w-]+/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (simplified && simplified !== cleanAddr) {
      const p3 = new URLSearchParams({
        format: 'json',
        addressdetails: '1',
        countrycodes: 'br',
        limit: String(maxItems),
        q: simplified
      });
      const retry = await fetchNominatim(p3, simplified);
      if (retry.length > 0) return retry;
    }
  } catch (_) {
    // Ignore transient network errors
  }
  return [];
}

async function reverseGeocodeViaNominatim(
  lat: number,
  lng: number
): Promise<{ formattedAddress: string; cidade: string; uf: string } | null> {
  try {
    const params = new URLSearchParams({
      format: 'json',
      addressdetails: '1',
      zoom: '18',
      lat: String(lat),
      lon: String(lng)
    });
    const url = `https://nominatim.openstreetmap.org/reverse?${params.toString()}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'ArmeriaPCMG-POP/1.0 (+https://efapp.com.br)',
        'Accept-Language': 'pt-BR,pt;q=0.9'
      },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return null;
    const data: any = await res.json().catch(() => null);
    if (!data || data.error) return null;
    const fmt = formatNominatimAddress(data, `${lat.toFixed(6)}, ${lng.toFixed(6)}`);
    return {
      formattedAddress: fmt.formattedAddress,
      cidade: fmt.city,
      uf: fmt.state
    };
  } catch {
    return null;
  }
}

async function searchPlacesViaNominatim(
  category: string,
  cidade: string,
  uf: string,
  customQuery?: string
): Promise<any[]> {
  const termsByCategory: Record<string, string[]> = {
    lodging: [`hotel ${cidade} ${uf} Brasil`, `pousada ${cidade} ${uf} Brasil`],
    hospital: [`hospital ${cidade} ${uf} Brasil`, `UPA pronto socorro ${cidade} ${uf} Brasil`],
    veterinary: [`clinica veterinaria ${cidade} ${uf} Brasil`, `veterinario ${cidade} ${uf} Brasil`],
    airport: [`aeroporto ${cidade} ${uf} Brasil`, `aerodromo ${cidade} ${uf} Brasil`],
    heliport: [`heliporto ${cidade} ${uf} Brasil`, `heliponto ${cidade} ${uf} Brasil`]
  };

  const queries = customQuery
    ? [customQuery]
    : termsByCategory[category] || [`${category} ${cidade} ${uf} Brasil`];

  const seen = new Set<string>();
  const results: any[] = [];

  for (const q of queries) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=br&limit=8&q=${encodeURIComponent(
        q
      )}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'ArmeriaPCMG-POP/1.0 (+https://efapp.com.br)',
          'Accept-Language': 'pt-BR,pt;q=0.9'
        },
        signal: AbortSignal.timeout(8000)
      });
      if (!res.ok) continue;
      const rows: any = await res.json().catch(() => []);
      if (!Array.isArray(rows)) continue;

      for (const row of rows) {
        const lat = row?.lat != null ? Number(row.lat) : null;
        const lng = row?.lon != null ? Number(row.lon) : null;
        if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const key = `${row.place_id || ''}|${lat.toFixed(4)},${lng.toFixed(4)}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const displayName = String(row.display_name || '');
        const shortName = String(row.name || displayName.split(',')[0] || 'Local').trim();
        const dirUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

        results.push({
          id: `osm-${row.place_id || Date.now()}-${results.length}`,
          nome: shortName,
          endereco: displayName,
          cidade,
          uf,
          lat,
          lng,
          rating: null,
          userRatingCount: null,
          priceLevel: '',
          precoEstimado: category === 'lodging' ? 'Consultar tarifa' : '',
          telefone: '',
          mapsUri: dirUrl,
          directionsUri: dirUrl,
          primaryType: String(row.type || category),
          types: [String(row.type || category)],
          manual: false
        });
        if (results.length >= 10) break;
      }
      if (results.length >= 10) break;
    } catch (_) {
      // Continue with next query
    }
  }

  return results;
}

// ============================================================================
// PROTEÇÃO ANTI-CUSTOS GOOGLE MAPS PLATFORM (COTA MENSAL GRATUITA POR SKU)
// Bloqueia novas chamadas externas automaticamente aos 85% da franquia gratuita
// mensal da Google Maps Platform para impedir qualquer cobrança inesperada.
// ============================================================================
type MapsQuotaSkuKey = 'PLACES_ENTERPRISE' | 'PLACES_PRO' | 'GEOCODING' | 'ROUTES_MATRIX';

interface MapsSkuConfig {
  key: MapsQuotaSkuKey;
  label: string;
  unitLabel: string;
  googleFreeMonthly: number;
  defaultSafeLimit: number;
  maxAllowedSafeLimit: number;
  envVar: string;
}

const MAPS_SKU_CONFIGS: Record<MapsQuotaSkuKey, MapsSkuConfig> = {
  PLACES_ENTERPRISE: {
    key: 'PLACES_ENTERPRISE',
    label: 'Busca de Hospedagens (avaliações e preços)',
    unitLabel: 'buscas',
    googleFreeMonthly: 1000,
    defaultSafeLimit: 850,
    maxAllowedSafeLimit: 950,
    envVar: 'MAPS_FREE_LIMIT_PLACES_ENTERPRISE'
  },
  PLACES_PRO: {
    key: 'PLACES_PRO',
    label: 'Busca de Hospitais, Clínicas e Aeródromos',
    unitLabel: 'buscas',
    googleFreeMonthly: 5000,
    defaultSafeLimit: 4250,
    maxAllowedSafeLimit: 4750,
    envVar: 'MAPS_FREE_LIMIT_PLACES_PRO'
  },
  GEOCODING: {
    key: 'GEOCODING',
    label: 'Geocodificação de Endereços',
    unitLabel: 'consultas',
    googleFreeMonthly: 10000,
    defaultSafeLimit: 8500,
    maxAllowedSafeLimit: 9500,
    envVar: 'MAPS_FREE_LIMIT_GEOCODING'
  },
  ROUTES_MATRIX: {
    key: 'ROUTES_MATRIX',
    label: 'Cálculo de Rotas e Distâncias',
    unitLabel: 'elementos',
    googleFreeMonthly: 5000,
    defaultSafeLimit: 4250,
    maxAllowedSafeLimit: 4750,
    envVar: 'MAPS_FREE_LIMIT_ROUTES_MATRIX'
  }
};

export interface MapsSkuQuotaStatus {
  sku: MapsQuotaSkuKey;
  label: string;
  unitLabel: string;
  anoMes: string;
  used: number;
  safeLimit: number;
  googleFreeMonthly: number;
  remaining: number;
  percentUsed: number;
  status: 'OK' | 'ALERTA' | 'BLOQUEADO';
}

const inMemoryQuotaCounters = new Map<string, number>();
const shortRequestDedup = new Map<string, { expiresAt: number; payload: any }>();
const DEDUP_TTL_MS = 60_000;

function getSafeLimitForSku(sku: MapsQuotaSkuKey): number {
  const cfg = MAPS_SKU_CONFIGS[sku];
  const rawEnv = Number(process.env[cfg.envVar]);
  if (Number.isFinite(rawEnv) && rawEnv >= 1) {
    return Math.min(Math.floor(rawEnv), cfg.maxAllowedSafeLimit);
  }
  return cfg.defaultSafeLimit;
}

function getCurrentAnoMesBrasilia(): string {
  const { ano, mes } = getBrasiliaYearMonth();
  return `${ano}-${String(mes).padStart(2, '0')}`;
}

function buildQuotaStatus(
  sku: MapsQuotaSkuKey,
  anoMes: string,
  used: number
): MapsSkuQuotaStatus {
  const cfg = MAPS_SKU_CONFIGS[sku];
  const safeLimit = getSafeLimitForSku(sku);
  const clampedUsed = Math.max(0, Math.floor(used));
  const remaining = Math.max(0, safeLimit - clampedUsed);
  const percentUsed = safeLimit > 0 ? Math.min(100, Math.round((clampedUsed / safeLimit) * 100)) : 100;
  const status: 'OK' | 'ALERTA' | 'BLOQUEADO' =
    remaining <= 0 ? 'BLOQUEADO' : percentUsed >= 80 ? 'ALERTA' : 'OK';
  return {
    sku,
    label: cfg.label,
    unitLabel: cfg.unitLabel,
    anoMes,
    used: clampedUsed,
    safeLimit,
    googleFreeMonthly: cfg.googleFreeMonthly,
    remaining,
    percentUsed,
    status
  };
}

function getDedupHit<T>(key: string): T | null {
  const now = Date.now();
  const hit = shortRequestDedup.get(key);
  if (hit && hit.expiresAt > now) {
    return hit.payload as T;
  }
  if (hit) shortRequestDedup.delete(key);
  return null;
}

function setDedupHit(key: string, payload: any): void {
  const now = Date.now();
  if (shortRequestDedup.size >= 200) {
    for (const [k, v] of shortRequestDedup.entries()) {
      if (v.expiresAt <= now) shortRequestDedup.delete(k);
    }
    if (shortRequestDedup.size >= 200) {
      const firstKey = shortRequestDedup.keys().next().value;
      if (firstKey) shortRequestDedup.delete(firstKey);
    }
  }
  shortRequestDedup.set(key, { expiresAt: now + DEDUP_TTL_MS, payload });
}

async function getAllMapsQuotaStatuses(pool: any): Promise<{
  anoMes: string;
  items: MapsSkuQuotaStatus[];
  overallStatus: 'OK' | 'ALERTA' | 'BLOQUEADO';
}> {
  const anoMes = getCurrentAnoMesBrasilia();
  const dbCounts = new Map<string, number>();

  if (pool) {
    try {
      await ensurePopTables(pool);
      const [rows]: any = await pool.query(
        'SELECT SKU_KEY, USADO FROM GOOGLE_MAPS_API_QUOTA_MENSAL WHERE ANO_MES = ?',
        [anoMes]
      );
      for (const r of rows || []) {
        dbCounts.set(String(r.SKU_KEY), Number(r.USADO || 0));
      }
    } catch (_) {
      // Fallback to in-memory counter if DB read fails
    }
  }

  const keys: MapsQuotaSkuKey[] = ['PLACES_ENTERPRISE', 'PLACES_PRO', 'GEOCODING', 'ROUTES_MATRIX'];
  const items = keys.map(sku => {
    const memKey = `${anoMes}:${sku}`;
    const used = Math.max(dbCounts.get(sku) ?? 0, inMemoryQuotaCounters.get(memKey) ?? 0);
    inMemoryQuotaCounters.set(memKey, used);
    return buildQuotaStatus(sku, anoMes, used);
  });

  const overallStatus: 'OK' | 'ALERTA' | 'BLOQUEADO' = items.some(i => i.status === 'BLOQUEADO')
    ? 'BLOQUEADO'
    : items.some(i => i.status === 'ALERTA')
    ? 'ALERTA'
    : 'OK';

  return { anoMes, items, overallStatus };
}

async function reserveMapsQuota(
  pool: any,
  sku: MapsQuotaSkuKey,
  costUnits = 1
): Promise<{ allowed: boolean; quota: MapsSkuQuotaStatus }> {
  const units = Math.max(1, Math.floor(costUnits));
  const anoMes = getCurrentAnoMesBrasilia();
  const cfg = MAPS_SKU_CONFIGS[sku];
  const safeLimit = getSafeLimitForSku(sku);
  const memKey = `${anoMes}:${sku}`;

  if (pool) {
    try {
      await ensurePopTables(pool);
      await pool.query(
        `INSERT IGNORE INTO GOOGLE_MAPS_API_QUOTA_MENSAL
           (ANO_MES, SKU_KEY, USADO, LIMITE_SEGURO, LIMITE_GRATUITO_GOOGLE)
         VALUES (?, ?, 0, ?, ?)`,
        [anoMes, sku, safeLimit, cfg.googleFreeMonthly]
      );
      await pool.query(
        `UPDATE GOOGLE_MAPS_API_QUOTA_MENSAL
         SET LIMITE_SEGURO = ?, LIMITE_GRATUITO_GOOGLE = ?
         WHERE ANO_MES = ? AND SKU_KEY = ?`,
        [safeLimit, cfg.googleFreeMonthly, anoMes, sku]
      );
      const [upd]: any = await pool.query(
        `UPDATE GOOGLE_MAPS_API_QUOTA_MENSAL
         SET USADO = USADO + ?
         WHERE ANO_MES = ? AND SKU_KEY = ? AND (USADO + ?) <= LIMITE_SEGURO`,
        [units, anoMes, sku, units]
      );
      const [rows]: any = await pool.query(
        'SELECT USADO FROM GOOGLE_MAPS_API_QUOTA_MENSAL WHERE ANO_MES = ? AND SKU_KEY = ? LIMIT 1',
        [anoMes, sku]
      );
      const currentUsed = Number(rows?.[0]?.USADO ?? 0);
      inMemoryQuotaCounters.set(memKey, currentUsed);
      const allowed = Number(upd?.affectedRows || 0) > 0;
      return { allowed, quota: buildQuotaStatus(sku, anoMes, currentUsed) };
    } catch (_) {
      // Fall through to in-memory enforcement so quota is NEVER bypassed
    }
  }

  const currentMem = inMemoryQuotaCounters.get(memKey) ?? 0;
  if (currentMem + units > safeLimit) {
    return { allowed: false, quota: buildQuotaStatus(sku, anoMes, currentMem) };
  }
  const nextMem = currentMem + units;
  inMemoryQuotaCounters.set(memKey, nextMem);
  return { allowed: true, quota: buildQuotaStatus(sku, anoMes, nextMem) };
}

export function registerPopRoutes(apiRouter: Router, deps: PopRoutesDeps): void {
  const { getPool, insertAuditLog } = deps;

  // ============================================================================
  // GOOGLE MAPS PLATFORM — STATUS DA COTA GRATUITA MENSAL & PROXY SERVER-SIDE
  // ============================================================================

  apiRouter.get('/pop/maps-quota', async (_req: Request, res: Response) => {
    try {
      const pool = getPool();
      const summary = await getAllMapsQuotaStatuses(pool);
      return res.json(summary);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao consultar cota gratuita de mapas.' });
    }
  });

  apiRouter.post('/pop/google-places', async (req: Request, res: Response) => {
    try {
      const apiKey = getMapsApiKey();
      const category = String(req.body?.category || 'lodging').trim().toLowerCase().slice(0, 40);
      const cidade = String(req.body?.cidade || '').trim().slice(0, 120);
      const uf = String(req.body?.uf || 'MG').trim().toUpperCase().slice(0, 4);
      const customQuery = String(req.body?.query || '').trim().slice(0, 240);

      if (!cidade && !customQuery) {
        return res.status(400).json({ error: 'Informe a cidade para realizar a busca.', places: [] });
      }

      const dedupKey = `places|${category}|${cidade.toLowerCase()}|${uf}|${customQuery.toLowerCase()}`;
      const cachedHit = getDedupHit<{ places: any[]; quota?: MapsSkuQuotaStatus; source?: string }>(dedupKey);
      if (cachedHit) {
        return res.json(cachedHit);
      }

      // Hospedagem precisa de avaliação e faixa de preço (Places Enterprise: 1.000 grátis/mês).
      // Hospitais, clínicas veterinárias, aeroportos e heliportos usam apenas campos Pro (5.000 grátis/mês).
      const isLodgingEnterprise = category === 'lodging';
      const skuKey: MapsQuotaSkuKey = isLodgingEnterprise ? 'PLACES_ENTERPRISE' : 'PLACES_PRO';

      let quotaInfo: MapsSkuQuotaStatus | undefined;
      let quotaBlocked = false;

      if (apiKey) {
        const pool = getPool();
        const quotaCheck = await reserveMapsQuota(pool, skuKey, 1);
        quotaInfo = quotaCheck.quota;
        if (!quotaCheck.allowed) {
          quotaBlocked = true;
        } else {
          let textQuery = customQuery;
          let includedType: string | undefined;

          if (!textQuery) {
            if (category === 'lodging') {
              textQuery = `hotel pousada hospedagem airbnb albergue em ${cidade}, ${uf}, Brasil`;
              includedType = 'lodging';
            } else if (category === 'hospital') {
              textQuery = `hospital pronto socorro UPA clinica medica em ${cidade}, ${uf}, Brasil`;
              includedType = 'hospital';
            } else if (category === 'veterinary') {
              textQuery = `clinica veterinaria hospital veterinario em ${cidade}, ${uf}, Brasil`;
              includedType = 'veterinary_care';
            } else if (category === 'airport') {
              textQuery = `aeroporto aerodromo pista de pouso em ${cidade}, ${uf}, Brasil`;
              includedType = 'airport';
            } else if (category === 'heliport') {
              textQuery = `heliporto heliponto em ${cidade}, ${uf}, Brasil`;
            } else {
              textQuery = `${category} em ${cidade}, ${uf}, Brasil`;
            }
          }

          const payload: Record<string, any> = {
            textQuery,
            languageCode: 'pt-BR',
            regionCode: 'BR',
            maxResultCount: 10
          };
          if (includedType) {
            payload.includedType = includedType;
          }

          const fieldMask = isLodgingEnterprise
            ? [
                'places.id',
                'places.displayName',
                'places.formattedAddress',
                'places.location',
                'places.rating',
                'places.userRatingCount',
                'places.priceLevel',
                'places.priceRange',
                'places.googleMapsUri',
                'places.googleMapsLinks.directionsUri',
                'places.nationalPhoneNumber',
                'places.primaryType',
                'places.types'
              ].join(',')
            : [
                'places.id',
                'places.displayName',
                'places.formattedAddress',
                'places.location',
                'places.googleMapsUri',
                'places.googleMapsLinks.directionsUri',
                'places.primaryType',
                'places.types'
              ].join(',');

          try {
            const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Goog-Api-Key': apiKey,
                'X-Goog-FieldMask': fieldMask
              },
              body: JSON.stringify(payload),
              signal: AbortSignal.timeout(10000)
            });

            const data: any = await response.json().catch(() => ({}));
            if (response.ok) {
              const rawPlaces = Array.isArray(data?.places) ? data.places : [];
              const places = rawPlaces.map((p: any) => {
                const lat = p?.location?.latitude != null ? Number(p.location.latitude) : null;
                const lng = p?.location?.longitude != null ? Number(p.location.longitude) : null;
                const fallbackDir =
                  lat != null && lng != null
                    ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
                    : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                        p?.formattedAddress || p?.displayName?.text || ''
                      )}`;

                return {
                  id: String(p?.id || `gp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
                  nome: String(p?.displayName?.text || 'Local sem nome'),
                  endereco: String(p?.formattedAddress || ''),
                  cidade,
                  uf,
                  lat,
                  lng,
                  rating: p?.rating != null ? Number(p.rating) : null,
                  userRatingCount: p?.userRatingCount != null ? Number(p.userRatingCount) : null,
                  priceLevel: p?.priceLevel || '',
                  precoEstimado: isLodgingEnterprise
                    ? formatPriceLevelLabel(p?.priceLevel, p?.priceRange)
                    : '',
                  telefone: p?.nationalPhoneNumber || '',
                  mapsUri: p?.googleMapsUri || fallbackDir,
                  directionsUri: p?.googleMapsLinks?.directionsUri || fallbackDir,
                  primaryType: p?.primaryType || '',
                  types: Array.isArray(p?.types) ? p.types : [],
                  manual: false
                };
              });

              const responseBody = { places, quota: quotaInfo, source: 'google_places' };
              setDedupHit(dedupKey, responseBody);
              return res.json(responseBody);
            }
          } catch (_) {
            // Falls through to free OpenStreetMap fallback below
          }
        }
      }

      // Fallback gratuito via OpenStreetMap Nominatim (sem custos e sem chave de API)
      const osmPlaces = await searchPlacesViaNominatim(category, cidade, uf, customQuery);
      const fallbackBody = {
        places: osmPlaces,
        quotaBlocked,
        quota: quotaInfo,
        source: 'openstreetmap'
      };
      if (osmPlaces.length > 0) {
        setDedupHit(dedupKey, fallbackBody);
      }
      return res.json(fallbackBody);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro interno na busca de locais.', places: [] });
    }
  });

  apiRouter.post('/pop/geocode', async (req: Request, res: Response) => {
    try {
      const apiKey = getMapsApiKey();
      const address = String(req.body?.address || '').trim().slice(0, 300);
      const cidade = String(req.body?.cidade || '').trim().slice(0, 120);
      const uf = String(req.body?.uf || '').trim().toUpperCase().slice(0, 4);
      const limit = Math.max(1, Math.min(5, Number(req.body?.limit) || 5));

      if (!address) {
        return res.status(400).json({ error: 'Informe um endereço para geocodificação.' });
      }

      const fullQuery = [
        address,
        cidade && !address.toLowerCase().includes(cidade.toLowerCase()) ? cidade : '',
        uf && !new RegExp(`\\b${uf}\\b`, 'i').test(address) ? uf : '',
        !address.toLowerCase().includes('brasil') ? 'Brasil' : ''
      ]
        .filter(Boolean)
        .join(', ');

      const dedupKey = `geocode|${fullQuery.toLowerCase()}|${limit}`;
      const cachedHit = getDedupHit<any>(dedupKey);
      if (cachedHit) {
        return res.json(cachedHit);
      }

      const pool = getPool();
      let quotaInfo: MapsSkuQuotaStatus | undefined;
      let quotaBlocked = false;

      if (apiKey) {
        // 1. Tenta Google Geocoding API (somente se ainda não foi negada no projeto e houver cota gratuita)
        if (!legacyGeocodeDenied) {
          const geoQuota = await reserveMapsQuota(pool, 'GEOCODING', 1);
          quotaInfo = geoQuota.quota;
          if (!geoQuota.allowed) {
            quotaBlocked = true;
          } else {
            try {
              const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
                fullQuery
              )}&region=br&language=pt-BR&key=${encodeURIComponent(apiKey)}`;
              const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
              const data: any = await response.json().catch(() => ({}));

              if (data?.status === 'REQUEST_DENIED') {
                legacyGeocodeDenied = true;
              } else if (data?.status === 'OK' && Array.isArray(data?.results) && data.results.length > 0) {
                const candidates = data.results.slice(0, limit).map((item: any) => ({
                  lat: Number(item.geometry?.location?.lat),
                  lng: Number(item.geometry?.location?.lng),
                  formattedAddress: String(item.formatted_address || fullQuery)
                }));
                const first = candidates[0];
                const resultBody = {
                  lat: first.lat,
                  lng: first.lng,
                  formattedAddress: first.formattedAddress,
                  candidates,
                  source: 'google_geocoding',
                  quota: geoQuota.quota
                };
                setDedupHit(dedupKey, resultBody);
                return res.json(resultBody);
              }
            } catch (_) {
              // Fall through to Places Pro / Nominatim
            }
          }
        }

        // 2. Fallback via Places API (New) Text Search Pro (somente dentro da cota gratuita)
        const placesFallbackQuota = await reserveMapsQuota(pool, 'PLACES_PRO', 1);
        quotaInfo = placesFallbackQuota.quota;
        if (!placesFallbackQuota.allowed) {
          quotaBlocked = true;
        } else {
          try {
            const placesRes = await fetch('https://places.googleapis.com/v1/places:searchText', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Goog-Api-Key': apiKey,
                'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.location'
              },
              body: JSON.stringify({
                textQuery: fullQuery,
                languageCode: 'pt-BR',
                regionCode: 'BR',
                maxResultCount: limit
              }),
              signal: AbortSignal.timeout(8000)
            });
            const placesData: any = await placesRes.json().catch(() => ({}));
            const rawPlaces = Array.isArray(placesData?.places) ? placesData.places : [];
            const candidates = rawPlaces
              .filter((p: any) => p?.location?.latitude != null && p?.location?.longitude != null)
              .map((p: any) => {
                const disp = String(p?.displayName?.text || '').trim();
                const fmt = String(p?.formattedAddress || '').trim();
                const fullLabel =
                  disp && fmt && !fmt.toLowerCase().includes(disp.toLowerCase())
                    ? `${disp} — ${fmt}`
                    : fmt || disp || fullQuery;
                return {
                  lat: Number(p.location.latitude),
                  lng: Number(p.location.longitude),
                  formattedAddress: fullLabel
                };
              });
            if (candidates.length > 0) {
              const first = candidates[0];
              const resultBody = {
                lat: first.lat,
                lng: first.lng,
                formattedAddress: first.formattedAddress,
                candidates,
                source: 'google_places',
                quota: placesFallbackQuota.quota
              };
              setDedupHit(dedupKey, resultBody);
              return res.json(resultBody);
            }
          } catch (_) {
            // Fall through to free OpenStreetMap Nominatim
          }
        }
      }

      // 3. Fallback gratuito OpenStreetMap Nominatim (funciona mesmo sem chave Google Maps ou com cota pausada)
      const osmHits = await geocodeViaNominatim(fullQuery, cidade, uf, limit);
      if (osmHits.length > 0) {
        const first = osmHits[0];
        const resultBody = {
          lat: first.lat,
          lng: first.lng,
          formattedAddress: first.formattedAddress,
          candidates: osmHits,
          source: 'openstreetmap',
          quotaBlocked,
          quota: quotaInfo
        };
        setDedupHit(dedupKey, resultBody);
        return res.json(resultBody);
      }

      return res.status(404).json({
        error: 'Endereço não localizado. Verifique o logradouro/cidade ou marque o ponto exato no mapa.',
        quotaBlocked,
        quota: quotaInfo
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao geocodificar endereço.' });
    }
  });

  apiRouter.post('/pop/reverse-geocode', async (req: Request, res: Response) => {
    try {
      const lat = Number(req.body?.lat);
      const lng = Number(req.body?.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return res.status(400).json({ error: 'Coordenadas inválidas.' });
      }

      const dedupKey = `revgeo|${lat.toFixed(5)},${lng.toFixed(5)}`;
      const cached = getDedupHit<any>(dedupKey);
      if (cached) return res.json(cached);

      const hit = await reverseGeocodeViaNominatim(lat, lng);
      const body = hit
        ? { ...hit, lat, lng, source: 'openstreetmap' }
        : {
            formattedAddress: `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
            cidade: '',
            uf: '',
            lat,
            lng,
            source: 'coordinates'
          };
      setDedupHit(dedupKey, body);
      return res.json(body);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao consultar endereço do ponto.' });
    }
  });

  apiRouter.post('/pop/route-distance', async (req: Request, res: Response) => {
    try {
      const apiKey = getMapsApiKey();
      const destination = req.body?.destination;
      const rawOrigins = Array.isArray(req.body?.origins) ? req.body.origins : [];
      // Limita a 25 origens por requisição para proteger a cota de elementos (origins × destinations)
      const origins = rawOrigins
        .filter((o: any) => o && o.lat != null && o.lng != null && Number.isFinite(Number(o.lat)) && Number.isFinite(Number(o.lng)))
        .slice(0, 25);

      if (
        !destination ||
        destination.lat == null ||
        destination.lng == null ||
        !Number.isFinite(Number(destination.lat)) ||
        !Number.isFinite(Number(destination.lng))
      ) {
        return res.status(400).json({ error: 'Coordenadas de destino (briefing) são obrigatórias.' });
      }
      if (origins.length === 0) {
        return res.json({ results: [] });
      }

      const destLat = Number(destination.lat);
      const destLng = Number(destination.lng);

      const dedupKey = `routes|${destLat.toFixed(4)},${destLng.toFixed(4)}|${origins
        .map((o: any) => `${o.id}:${Number(o.lat).toFixed(4)},${Number(o.lng).toFixed(4)}`)
        .join(';')}`;
      const cachedHit = getDedupHit<any>(dedupKey);
      if (cachedHit) {
        return res.json(cachedHit);
      }

      let quotaBlocked = false;
      let routeQuotaInfo: MapsSkuQuotaStatus | undefined;

      // Cálculo de distância/tempo via Routes API (New) computeRouteMatrix (somente dentro da cota gratuita)
      if (apiKey) {
        const pool = getPool();
        const routeQuota = await reserveMapsQuota(pool, 'ROUTES_MATRIX', origins.length);
        routeQuotaInfo = routeQuota.quota;
        if (!routeQuota.allowed) {
          quotaBlocked = true;
        } else {
          try {
            const matrixBody = {
              origins: origins.map((o: any) => ({
                waypoint: {
                  location: {
                    latLng: { latitude: Number(o.lat), longitude: Number(o.lng) }
                  }
                }
              })),
              destinations: [
                {
                  waypoint: {
                    location: {
                      latLng: { latitude: destLat, longitude: destLng }
                    }
                  }
                }
              ],
              travelMode: 'DRIVE',
              routingPreference: 'TRAFFIC_UNAWARE'
            };

            const matrixRes = await fetch(
              'https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix',
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'X-Goog-Api-Key': apiKey,
                  'X-Goog-FieldMask': 'originIndex,destinationIndex,distanceMeters,duration,condition'
                },
                body: JSON.stringify(matrixBody)
              }
            );

            if (matrixRes.ok) {
              const matrixData: any = await matrixRes.json().catch(() => []);
              if (Array.isArray(matrixData) && matrixData.length > 0) {
                const results = origins.map((o: any, idx: number) => {
                  const entry = matrixData.find((m: any) => Number(m.originIndex) === idx);
                  if (entry && entry.distanceMeters != null) {
                    const distKm = Math.round((Number(entry.distanceMeters) / 1000) * 10) / 10;
                    const durSec = parseInt(String(entry.duration || '0').replace(/[^0-9]/g, ''), 10) || 0;
                    const durMin = Math.max(1, Math.round(durSec / 60));
                    return { id: o.id, distanciaKm: distKm, tempoMin: durMin, source: 'routes_api' };
                  }
                  const straightKm = haversineKm(Number(o.lat), Number(o.lng), destLat, destLng);
                  return {
                    id: o.id,
                    distanciaKm: straightKm,
                    tempoMin: Math.max(1, Math.round((straightKm / 50) * 60)),
                    source: 'estimate'
                  };
                });
                const body = { results, quotaBlocked: false, quota: routeQuotaInfo };
                setDedupHit(dedupKey, body);
                return res.json(body);
              }
            }
          } catch (_) {
            // Falls back below to geodesic estimate
          }
        }
      }

      const fallbackResults = origins.map((o: any) => {
        const straightKm = haversineKm(Number(o.lat), Number(o.lng), destLat, destLng);
        const roadFactorKm = Math.round(straightKm * 1.25 * 10) / 10;
        return {
          id: o.id,
          distanciaKm: roadFactorKm,
          tempoMin: Math.max(1, Math.round((roadFactorKm / 45) * 60)),
          source: 'estimate'
        };
      });
      return res.json({ results: fallbackResults, quotaBlocked, quota: routeQuotaInfo });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao calcular distâncias.' });
    }
  });

  // ============================================================================
  // CRUD DE POPs + LOOKUP COM RESTRIÇÃO DE ACESSO POR UNIDADE
  // ============================================================================

  apiRouter.get('/pops', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensurePopTables(pool);

      const viewerUnitId = String(req.query.unitId || '').trim();
      const viewerDeptId = String(req.query.departmentId || '').trim();
      const viewerUserId = String(req.query.userId || '').trim();
      const viewerRole = String(req.query.role || '').trim();
      const citedOnly = String(req.query.citedOnly || '').trim() === '1' || String(req.query.citedOnly || '').trim() === 'true';
      const statusFilter = String(req.query.status || '').trim().toUpperCase();

      const actorCtx = await resolvePopActorContext(pool, {
        userId: viewerUserId,
        unitId: viewerUnitId,
        departmentId: viewerDeptId,
        role: viewerRole
      });

      const [rows]: any = await pool.query(
        `SELECT * FROM POPS_OPERACIONAIS ORDER BY ANO_REFERENCIA DESC, MES_REFERENCIA DESC, DATA_CRIACAO DESC`
      );
      const rawPops = (rows || []).map(mapPopRow);

      // Map parent Gerência POPs by ID and by CODIGO_UNICO for inheritance, team consolidation & open-support counts
      const gerenciaById = new Map<string, any>();
      const gerenciaByCode = new Map<string, any>();
      const openApoiosByGerenciaId = new Map<string, number>();
      const childApoiosByGerenciaId = new Map<string, any[]>();

      for (const p of rawPops) {
        if (p.tipoPop === 'GERENCIA') {
          gerenciaById.set(p.id, p);
          if (p.codigoUnico) gerenciaByCode.set(String(p.codigoUnico).toUpperCase(), p);
        }
      }

      for (const p of rawPops) {
        if (p.tipoPop === 'APOIO') {
          const parent =
            (p.popReferenciaId && gerenciaById.get(p.popReferenciaId)) ||
            (p.popReferenciaCodigo && gerenciaByCode.get(String(p.popReferenciaCodigo).toUpperCase())) ||
            null;
          if (parent) {
            const arr = childApoiosByGerenciaId.get(parent.id) || [];
            arr.push(p);
            childApoiosByGerenciaId.set(parent.id, arr);
            if (p.status === 'ABERTO') {
              openApoiosByGerenciaId.set(parent.id, (openApoiosByGerenciaId.get(parent.id) || 0) + 1);
            }
          }
        }
      }

      const parentByPopId = new Map<string, any>();

      const allPops = rawPops.map((p: any) => {
        if (p.tipoPop === 'GERENCIA') {
          const consolidated = consolidateSupportTeamsIntoGerenciaPop(
            p,
            childApoiosByGerenciaId.get(p.id) || []
          );
          return {
            ...consolidated,
            apoiosAbertosCount: openApoiosByGerenciaId.get(p.id) || 0
          };
        }
        // POP de Apoio herda dados de referência reais do POP de Gerência (briefing, hospitais, vet, locais, contato e intel de alvos)
        const parent =
          (p.popReferenciaId && gerenciaById.get(p.popReferenciaId)) ||
          (p.popReferenciaCodigo && gerenciaByCode.get(String(p.popReferenciaCodigo).toUpperCase())) ||
          null;
        if (!parent) return p;
        parentByPopId.set(p.id, parent);
        return {
          ...p,
          autoridadeResponsavel: parent.autoridadeResponsavel || p.autoridadeResponsavel || null,
          gestoresAuxiliares:
            Array.isArray(parent.gestoresAuxiliares) && parent.gestoresAuxiliares.length > 0
              ? parent.gestoresAuxiliares
              : p.gestoresAuxiliares || [],
          dataBriefing: parent.dataBriefing || p.dataBriefing,
          horaBriefing: parent.horaBriefing || p.horaBriefing,
          cidadeBriefing: parent.cidadeBriefing || p.cidadeBriefing,
          estadoBriefing: parent.estadoBriefing || p.estadoBriefing,
          enderecoBriefing: parent.enderecoBriefing || p.enderecoBriefing,
          briefingLat: parent.briefingLat ?? p.briefingLat,
          briefingLng: parent.briefingLng ?? p.briefingLng,
          cidadesOperacao:
            Array.isArray(parent.cidadesOperacao) && parent.cidadesOperacao.length > 0
              ? parent.cidadesOperacao
              : p.cidadesOperacao || [],
          hospitais:
            Array.isArray(parent.hospitais) && parent.hospitais.length > 0
              ? parent.hospitais
              : p.hospitais || [],
          clinicasVeterinarias:
            Array.isArray(parent.clinicasVeterinarias) && parent.clinicasVeterinarias.length > 0
              ? parent.clinicasVeterinarias
              : p.clinicasVeterinarias || [],
          contatoLogistica: p.contatoLogistica || parent.contatoLogistica || null,
          locaisEncerramento:
            Array.isArray(p.locaisEncerramento) && p.locaisEncerramento.length > 0
              ? p.locaisEncerramento
              : Array.isArray(parent.locaisEncerramento)
              ? parent.locaisEncerramento
              : [],
          alvos: mergeReferenceIntelIntoSupportAlvos(p.alvos || [], parent.alvos || [])
        };
      });

      const visible = allPops
        .filter((pop: any) => {
          if (statusFilter && pop.status !== statusFilter) return false;
          if (citedOnly) {
            if (!actorCtx.userId && !actorCtx.unitId) return false;
            // Não listar POP que já possui sinopse/relatório vinculado
            if (pop.relatorioOperacaoId) return false;
            const userIsParticipant = Boolean(actorCtx.userId && isUserParticipantInPop(pop, actorCtx.userId));
            const unitIsReferenced = Boolean(
              actorCtx.unitId && doesPopReferenceUnit(pop, actorCtx.unitId, parentByPopId.get(pop.id) || null)
            );
            if (!userIsParticipant && !unitIsReferenced) return false;
            // Se for POP de Gerência de outra unidade e a unidade já possui POP de Apoio próprio vinculado a ele, prioriza o POP de Apoio
            if (
              pop.tipoPop === 'GERENCIA' &&
              !actorCtx.isGeral &&
              actorCtx.unitId &&
              pop.unidadeCriadoraId !== actorCtx.unitId
            ) {
              const childApoios = childApoiosByGerenciaId.get(pop.id) || [];
              const unitAlreadyHasApoioPop = childApoios.some(
                (child: any) =>
                  String(child?.unidadeCriadoraId || '').trim() === actorCtx.unitId ||
                  doesPopReferenceUnit(child, actorCtx.unitId)
              );
              if (unitAlreadyHasApoioPop) return false;
            }
            return true;
          }
          if (actorCtx.isGeral) return true;
          const access = canActorViewPop(pop, actorCtx, parentByPopId.get(pop.id) || null);
          return access.allowed;
        })
        .map((pop: any) =>
          sanitizePopTargetsForViewer(
            pop,
            actorCtx.unitId,
            actorCtx.departmentId,
            actorCtx.userId,
            actorCtx.hasAircraft,
            actorCtx.isGeral,
            actorCtx.deptName,
            actorCtx.deptCode,
            actorCtx.isDeptAdminOrArmeiro,
            parentByPopId.get(pop.id) || null,
            {
              hasCanil: actorCtx.hasCanil,
              unitLat: actorCtx.unitLat,
              unitLng: actorCtx.unitLng,
              canManagePops: actorCtx.canManagePops,
              isCoordenadorOuSub: actorCtx.isCoordenadorOuSub,
              hasMultiUnitScope: actorCtx.hasMultiUnitScope
            }
          )
        );

      return res.json(visible);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao listar POPs.' });
    }
  });

  apiRouter.get('/pops/lookup/:codigo', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensurePopTables(pool);

      const codigo = String(req.params.codigo || '').trim().toUpperCase();
      const viewerUnitId = String(req.query.unitId || '').trim();
      const viewerDeptId = String(req.query.departmentId || '').trim();
      const viewerUserId = String(req.query.userId || '').trim();
      const viewerRole = String(req.query.role || '').trim();

      if (!codigo) {
        return res.status(400).json({ error: 'Informe o código único do POP.' });
      }

      const [rows]: any = await pool.query(
        'SELECT * FROM POPS_OPERACIONAIS WHERE UPPER(CODIGO_UNICO) = ? LIMIT 1',
        [codigo]
      );
      if (!rows || rows.length === 0) {
        return res.status(404).json({ error: `Nenhum POP encontrado com o código "${codigo}".` });
      }

      let pop = mapPopRow(rows[0]);
      // Consolida equipes de POPs de Apoio vinculados caso seja POP de Gerência
      if (pop.tipoPop === 'GERENCIA') {
        const [apoioRows]: any = await pool.query(
          `SELECT * FROM POPS_OPERACIONAIS
           WHERE TIPO_POP = 'APOIO'
             AND (POP_REFERENCIA_ID = ? OR (POP_REFERENCIA_CODIGO IS NOT NULL AND UPPER(POP_REFERENCIA_CODIGO) = UPPER(?)))`,
          [pop.id, pop.codigoUnico || '']
        );
        if (apoioRows && apoioRows.length > 0) {
          pop = consolidateSupportTeamsIntoGerenciaPop(pop, apoioRows.map(mapPopRow));
        }
      }

      const actorCtx = await resolvePopActorContext(pool, {
        userId: viewerUserId,
        unitId: viewerUnitId,
        departmentId: viewerDeptId,
        role: viewerRole
      });
      const access = canActorViewPop(pop, actorCtx, null);
      if (!access.allowed) {
        return res.status(403).json({
          error:
            access.reason ||
            'Acesso negado: sua unidade/departamento não está vinculado a este POP de referência.'
        });
      }

      const sanitized = sanitizePopTargetsForViewer(
        pop,
        actorCtx.unitId,
        actorCtx.departmentId,
        actorCtx.userId,
        actorCtx.hasAircraft,
        actorCtx.isGeral,
        actorCtx.deptName,
        actorCtx.deptCode,
        actorCtx.isDeptAdminOrArmeiro,
        null,
        {
          hasCanil: actorCtx.hasCanil,
          unitLat: actorCtx.unitLat,
          unitLng: actorCtx.unitLng,
          canManagePops: actorCtx.canManagePops,
          isCoordenadorOuSub: actorCtx.isCoordenadorOuSub,
          hasMultiUnitScope: actorCtx.hasMultiUnitScope
        }
      );
      return res.json({
        pop: sanitized,
        viewerHasAircraft: actorCtx.hasAircraft,
        viewerHasCanil: actorCtx.hasCanil
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao consultar POP pelo código.' });
    }
  });

  apiRouter.post('/pops', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensurePopTables(pool);

      const b = req.body || {};
      const actor = b.actor || {};
      const tipoPop = b.tipoPop === 'APOIO' ? 'APOIO' : 'GERENCIA';
      const isPadrao = tipoPop === 'GERENCIA' ? Boolean(b.isPadrao) : false;

      const unidadeCriadoraId = String(b.unidadeCriadoraId || actor.unitId || '').trim();
      const unidadeCriadoraNome = String(b.unidadeCriadoraNome || 'Unidade').trim().slice(0, 255);
      const departamentoCriadorId = String(b.departamentoCriadorId || actor.departmentId || '').trim() || null;
      const departamentoCriadorNome = String(b.departamentoCriadorNome || '').trim().slice(0, 255) || null;
      const criadorId = String(b.criadorId || actor.id || '').trim();
      const criadorNome = String(b.criadorNome || actor.name || '').trim();
      const criadorMasp = String(b.criadorMasp || actor.masp || '').trim();
      const criadorCargo = String(b.criadorCargo || actor.cargo || '').trim() || null;

      if (!criadorId || !criadorNome) {
        return res.status(400).json({ error: 'Usuário responsável pela criação do POP não identificado.' });
      }
      if (!unidadeCriadoraId) {
        return res.status(400).json({ error: 'Unidade responsável pelo POP não identificada.' });
      }

      const creatorCtx = await resolvePopActorContext(pool, {
        userId: criadorId,
        unitId: unidadeCriadoraId,
        departmentId: departamentoCriadorId,
        role: actor.activeRole || actor.role,
        roles: Array.isArray(actor.roles) ? actor.roles : undefined
      });

      if (tipoPop === 'GERENCIA' && !creatorCtx.canManagePops) {
        return res.status(403).json({
          error:
            'Acesso negado: apenas usuários com permissão "Gerenciar POPs" ou ocupação estratégica de Inspetor podem criar um POP de Gerência.'
        });
      }

      const refDate = b.dataBriefing || b.dataSaidaUnidade || '';
      const { ano, mes } = getBrasiliaYearMonth(refDate);

      let codigoUnico: string | null = null;
      let sequencialAno: number | null = null;
      if (tipoPop === 'GERENCIA') {
        const gen = await generateUniquePopCode(pool, ano);
        codigoUnico = gen.codigoUnico;
        sequencialAno = gen.sequencialAno;
      }

      // Validação de referência caso POP de Apoio informe código de POP de Gerência
      let popReferenciaId: string | null = b.popReferenciaId ? String(b.popReferenciaId).trim() : null;
      const popReferenciaCodigo: string | null = b.popReferenciaCodigo
        ? String(b.popReferenciaCodigo).trim().toUpperCase()
        : null;

      let inheritedLocaisEncerramento: any[] = Array.isArray(b.locaisEncerramento) ? b.locaisEncerramento : [];
      let inheritedContatoLogistica: any = b.contatoLogistica || null;
      let refPopForSupport: any = null;

      if (tipoPop === 'APOIO' && (popReferenciaCodigo || popReferenciaId)) {
        const [refRows]: any = await pool.query(
          popReferenciaCodigo
            ? 'SELECT * FROM POPS_OPERACIONAIS WHERE UPPER(CODIGO_UNICO) = ? LIMIT 1'
            : 'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
          [popReferenciaCodigo || popReferenciaId]
        );
        if (refRows && refRows[0]) {
          const refPop = mapPopRow(refRows[0]);
          const link = getPopLinkStatus(
            refPop,
            creatorCtx.unitId,
            creatorCtx.departmentId,
            creatorCtx.deptName,
            creatorCtx.deptCode
          );
          const directCanil = isDirectCanilUnitLinkedToPop(refPop, creatorCtx);
          let canCreateSupport = false;
          let denyReason = 'Sua unidade/departamento não está vinculado ao POP de referência informado.';

          if (creatorCtx.isGeral || isUserFullPowerManagerOnPop(refPop, creatorCtx, null)) {
            canCreateSupport = true;
          } else if (directCanil) {
            if (creatorCtx.isCoordenadorOuSub || creatorCtx.canManagePops) {
              canCreateSupport = true;
            } else {
              denyReason =
                'Acesso restrito ao Canil: apenas o Coordenador, Subcoordenador do Canil ou usuário com permissão "Gerenciar POPs" pode gerar o POP de Apoio do Canil.';
            }
          } else if (link.unitLinked) {
            if (
              creatorCtx.canManagePops ||
              creatorCtx.isCoordenadorOuSub ||
              creatorCtx.isDeptAdminOrArmeiro
            ) {
              canCreateSupport = true;
            } else {
              denyReason =
                'Acesso restrito: somente gestores, coordenadores ou administradores da unidade marcada podem gerar o POP de Apoio desta unidade.';
            }
          } else if (link.departmentLinked) {
            if (creatorCtx.canManagePops) {
              canCreateSupport = true;
            } else {
              denyReason =
                'Acesso restrito: apenas usuários do departamento vinculado com permissão "Gerenciar POPs" ou ocupação de Inspetor podem gerar o POP de Apoio a partir deste POP de referência.';
            }
          }

          if (!canCreateSupport) {
            return res.status(403).json({ error: denyReason });
          }
          refPopForSupport = refPop;
          popReferenciaId = refPop.id;
          if (inheritedLocaisEncerramento.length === 0 && Array.isArray(refPop.locaisEncerramento)) {
            inheritedLocaisEncerramento = refPop.locaisEncerramento;
          }
          if (!inheritedContatoLogistica && refPop.contatoLogistica) {
            inheritedContatoLogistica = refPop.contatoLogistica;
          }
        }
      } else if (tipoPop === 'APOIO' && !creatorCtx.canManagePops) {
        return res.status(403).json({
          error:
            'Acesso negado: apenas usuários com permissão "Gerenciar POPs" ou ocupação de Inspetor podem criar um POP de Apoio avulso.'
        });
      }

      const sanitizeGestoresAuxiliares = (list: any): any[] => {
        if (!Array.isArray(list)) return [];
        const seen = new Set<string>();
        const out: any[] = [];
        for (const item of list) {
          const uid = String(item?.userId || '').trim();
          if (!uid || seen.has(uid)) continue;
          seen.add(uid);
          out.push({
            userId: uid,
            name: String(item?.name || '').trim().slice(0, 160),
            masp: String(item?.masp || '').trim().slice(0, 40),
            cargo: String(item?.cargo || '').trim().slice(0, 120),
            telefone: String(item?.telefone || '').trim().slice(0, 40) || undefined,
            unitId: String(item?.unitId || '').trim() || undefined,
            unitName: String(item?.unitName || '').trim().slice(0, 160) || undefined,
            departmentId: String(item?.departmentId || '').trim() || undefined,
            departmentName: String(item?.departmentName || '').trim().slice(0, 160) || undefined
          });
        }
        return out;
      };

      const finalTituloPop = refPopForSupport
        ? refPopForSupport.tituloPop || null
        : String(b.tituloPop || '').trim().slice(0, 200) || null;
      const finalDepartamentosOperacao = refPopForSupport
        ? Array.isArray(refPopForSupport.departamentosOperacao)
          ? refPopForSupport.departamentosOperacao
          : []
        : Array.isArray(b.departamentosOperacao)
        ? b.departamentosOperacao
        : [];
      const finalAutoridadeResponsavel = refPopForSupport
        ? refPopForSupport.autoridadeResponsavel || null
        : b.autoridadeResponsavel || null;
      const finalGestoresAuxiliares = refPopForSupport
        ? sanitizeGestoresAuxiliares(refPopForSupport.gestoresAuxiliares)
        : sanitizeGestoresAuxiliares(b.gestoresAuxiliares);
      const finalDataBriefing = refPopForSupport
        ? refPopForSupport.dataBriefing || null
        : String(b.dataBriefing || '').trim().slice(0, 10) || null;
      const finalHoraBriefing = refPopForSupport
        ? refPopForSupport.horaBriefing || null
        : String(b.horaBriefing || '').trim().slice(0, 5) || null;
      const finalCidadeBriefing = refPopForSupport
        ? refPopForSupport.cidadeBriefing || null
        : String(b.cidadeBriefing || '').trim().slice(0, 160) || null;
      const finalEstadoBriefing = refPopForSupport
        ? refPopForSupport.estadoBriefing || 'MG'
        : String(b.estadoBriefing || 'MG').trim().toUpperCase().slice(0, 4) || 'MG';
      const finalEnderecoBriefing = refPopForSupport
        ? refPopForSupport.enderecoBriefing || null
        : String(b.enderecoBriefing || '').trim().slice(0, 400) || null;
      const finalBriefingLat = refPopForSupport
        ? refPopForSupport.briefingLat ?? null
        : b.briefingLat != null && b.briefingLat !== ''
        ? Number(b.briefingLat)
        : null;
      const finalBriefingLng = refPopForSupport
        ? refPopForSupport.briefingLng ?? null
        : b.briefingLng != null && b.briefingLng !== ''
        ? Number(b.briefingLng)
        : null;
      const finalCidadesOperacao = refPopForSupport
        ? Array.isArray(refPopForSupport.cidadesOperacao)
          ? refPopForSupport.cidadesOperacao
          : []
        : Array.isArray(b.cidadesOperacao)
        ? b.cidadesOperacao
        : [];
      const finalHospitais = refPopForSupport
        ? Array.isArray(refPopForSupport.hospitais)
          ? refPopForSupport.hospitais
          : []
        : Array.isArray(b.hospitais)
        ? b.hospitais
        : [];
      const finalClinicasVet = refPopForSupport
        ? Array.isArray(refPopForSupport.clinicasVeterinarias)
          ? refPopForSupport.clinicasVeterinarias
          : []
        : Array.isArray(b.clinicasVeterinarias)
        ? b.clinicasVeterinarias
        : [];
      const finalLocaisEncerramento = refPopForSupport
        ? Array.isArray(refPopForSupport.locaisEncerramento)
          ? refPopForSupport.locaisEncerramento
          : []
        : inheritedLocaisEncerramento;
      const finalContatoLogistica = refPopForSupport
        ? refPopForSupport.contatoLogistica || null
        : inheritedContatoLogistica;
      const finalContatosLogisticaApoio = Array.isArray(b.contatosLogisticaApoio)
        ? b.contatosLogisticaApoio
        : [];
      const finalLocalEncerramentoSelecionadoId =
        String(b.localEncerramentoSelecionadoId || '').trim().slice(0, 100) || null;

      const finalPernoiteModo = refPopForSupport
        ? refPopForSupport.pernoiteModo === 'POR_DEPARTAMENTO'
          ? 'POR_DEPARTAMENTO'
          : 'UNICO'
        : b.pernoiteModo === 'POR_DEPARTAMENTO'
        ? 'POR_DEPARTAMENTO'
        : 'UNICO';
      const finalBriefingNaPropriaUnidade = refPopForSupport
        ? Boolean(refPopForSupport.briefingNaPropriaUnidade)
        : Boolean(b.briefingNaPropriaUnidade);
      const finalGruposHospedagem = refPopForSupport
        ? Array.isArray(refPopForSupport.gruposHospedagem)
          ? refPopForSupport.gruposHospedagem
          : []
        : Array.isArray(b.gruposHospedagem)
        ? b.gruposHospedagem
        : [];
      const finalPernoitePorDepartamento = refPopForSupport
        ? Array.isArray(refPopForSupport.pernoitePorDepartamento)
          ? refPopForSupport.pernoitePorDepartamento
          : []
        : syncPernoitePorDepartamentoFromGrupos(
            finalGruposHospedagem,
            Array.isArray(b.unidadesApoio) ? b.unidadesApoio : [],
            Array.isArray(b.departamentosApoio) ? b.departamentosApoio : [],
            Array.isArray(b.pernoitePorDepartamento) ? b.pernoitePorDepartamento : []
          );

      const rawAlvos = refPopForSupport
        ? mergeReferenceIntelIntoSupportAlvos(
            Array.isArray(b.alvos) ? b.alvos : [],
            refPopForSupport.alvos || []
          )
        : Array.isArray(b.alvos)
        ? b.alvos
        : [];
      const finalAlvos = rawAlvos.map((a: any) => ({
        ...a,
        prioridadeAlvo: a?.prioridadeAlvo === 'PESSOA' ? 'PESSOA' : 'IMOVEL',
        informacoesComplementares: String(a?.informacoesComplementares || '').trim().slice(0, 300),
        solicitarApoioCanino: Boolean(a?.solicitarApoioCanino)
      }));

      const requestedUnidadeDestinoId =
        tipoPop === 'APOIO' ? String(b.unidadeDestinoId || '').trim() : '';

      if (tipoPop === 'APOIO') {
        const supValidation = await validateSupportTeamAssignments(
          pool,
          creatorCtx,
          finalAlvos,
          requestedUnidadeDestinoId || unidadeCriadoraId
        );
        if (!supValidation.valid) {
          return res.status(403).json({ error: supValidation.error });
        }
      }

      const finalEmpregoCanino = refPopForSupport
        ? Boolean(refPopForSupport.empregoCanino)
        : Boolean(
            b.empregoCanino ||
              finalAlvos.some(
                (a: any) =>
                  Boolean(a?.solicitarApoioCanino) ||
                  (Array.isArray(a?.enderecosAdicionais) &&
                    a.enderecosAdicionais.some((addr: any) => Boolean(addr?.solicitarApoioCanino)))
              ) ||
              (Array.isArray(b.unidadesApoio) && b.unidadesApoio.some((u: any) => Boolean(u?.hasCanil)))
          );
      const finalApoioAerotatico = refPopForSupport
        ? Boolean(refPopForSupport.apoioAerotatico)
        : Boolean(
            b.apoioAerotatico ||
              (Array.isArray(b.unidadesApoio) && b.unidadesApoio.some((u: any) => Boolean(u?.hasAircraft)))
          );
      const finalLiberarCoordenadasAereo24h = refPopForSupport
        ? Boolean(refPopForSupport.liberarCoordenadasAereo24h)
        : Boolean(b.liberarCoordenadasAereo24h);

      if (tipoPop === 'GERENCIA' && !isPadrao && finalEmpregoCanino && finalClinicasVet.length === 0) {
        return res.status(400).json({
          error:
            'Foi marcado emprego de unidade canina neste POP de Gerência. Informe ao menos uma Clínica Veterinária de Referência (busca ou marcação no mapa).'
        });
      }

      // Auto-sincroniza unidadesApoio com todas as unidades atribuídas nos alvos (primário + endereços adicionais)
      const unidadesApoioMap = new Map<string, any>();
      for (const u of Array.isArray(b.unidadesApoio) ? b.unidadesApoio : []) {
        if (u?.unitId) unidadesApoioMap.set(String(u.unitId), u);
      }
      const targetUnitsAssignedMap = new Map<string, any>();
      if (tipoPop === 'APOIO') {
        for (const alvo of finalAlvos) {
          for (const eq of getAllAlvoEquipes(alvo)) {
            if (eq?.unitId) {
              const uid = String(eq.unitId);
              const unitEntry = {
                unitId: uid,
                unitName: String(eq.unitName || 'Unidade'),
                unitSigla: eq.unitSigla || undefined,
                departmentId: String(eq.departmentId || departamentoCriadorId || ''),
                departmentName: String(eq.departmentName || departamentoCriadorNome || '')
              };
              if (!unidadesApoioMap.has(uid)) unidadesApoioMap.set(uid, unitEntry);
              if (!targetUnitsAssignedMap.has(uid)) targetUnitsAssignedMap.set(uid, unitEntry);
            }
          }
        }
      }
      const finalUnidadesApoio = Array.from(unidadesApoioMap.values());

      const finalOrigemDemanda = refPopForSupport
        ? refPopForSupport.origemDemanda || null
        : String(b.origemDemanda || '').trim().slice(0, 60) || null;
      const finalOrigemDemandaDesc = refPopForSupport
        ? refPopForSupport.origemDemandaDescricao || null
        : String(b.origemDemandaDescricao || '').trim().slice(0, 500) || null;
      const tiposDemandaList: string[] = refPopForSupport
        ? Array.isArray(refPopForSupport.tiposDemanda)
          ? refPopForSupport.tiposDemanda
          : []
        : Array.isArray(b.tiposDemanda)
        ? b.tiposDemanda.map((x: any) => String(x || '').trim()).filter(Boolean)
        : String(b.tipoDemanda || '').trim()
        ? String(b.tipoDemanda).split(',').map((s: string) => s.trim()).filter(Boolean)
        : [];
      const tipoDemandaJoined = tiposDemandaList.join(', ').slice(0, 500) || null;
      const finalEscoltaSubtipo = refPopForSupport
        ? refPopForSupport.escoltaMaterialSubtipo || null
        : String(b.escoltaMaterialSubtipo || '').trim().slice(0, 80) || null;
      const finalInformacoesComplementares = refPopForSupport
        ? refPopForSupport.informacoesComplementares || null
        : String(b.informacoesComplementares || '').trim() || null;

      const sanitizeCidadeSugestaoAereo = (raw: any) => {
        if (!raw || typeof raw !== 'object') return null;
        const municipio = String(raw.municipio || raw.cidade || '').trim().slice(0, 120);
        if (!municipio) return null;
        const uf = String(raw.uf || 'MG').trim().toUpperCase().slice(0, 2) || 'MG';
        return { uf, municipio };
      };
      const canCreatorEditAircraftPlan = Boolean(creatorCtx.hasAircraft || creatorCtx.isGeral);
      const finalCidadeSugestaoPernoiteAereo = refPopForSupport
        ? refPopForSupport.cidadeSugestaoPernoiteAereo || null
        : sanitizeCidadeSugestaoAereo(b.cidadeSugestaoPernoiteAereo);
      const finalAeroportosHeliportos = canCreatorEditAircraftPlan
        ? Array.isArray(b.aeroportosHeliportos)
          ? b.aeroportosHeliportos
          : []
        : refPopForSupport && Array.isArray(refPopForSupport.aeroportosHeliportos)
        ? refPopForSupport.aeroportosHeliportos
        : [];
      const finalPernoiteAeronave = canCreatorEditAircraftPlan
        ? Array.isArray(b.pernoiteAeronave)
          ? b.pernoiteAeronave
          : refPopForSupport && Array.isArray(refPopForSupport.pernoiteAeronave)
          ? refPopForSupport.pernoiteAeronave
          : []
        : refPopForSupport && Array.isArray(refPopForSupport.pernoiteAeronave)
        ? refPopForSupport.pernoiteAeronave
        : [];
      const finalPontosTaticosAereo = canCreatorEditAircraftPlan
        ? Array.isArray(b.pontosTaticosAereo)
          ? b.pontosTaticosAereo
          : refPopForSupport && Array.isArray(refPopForSupport.pontosTaticosAereo)
          ? refPopForSupport.pontosTaticosAereo
          : []
        : refPopForSupport && Array.isArray(refPopForSupport.pontosTaticosAereo)
        ? refPopForSupport.pontosTaticosAereo
        : [];
      const finalAeronaves = canCreatorEditAircraftPlan
        ? Array.isArray(b.aeronaves)
          ? b.aeronaves
          : []
        : [];

      const insertOnePop = async (overrides: {
        popId: string;
        ownerUnitId: string;
        ownerUnitName: string;
        ownerDeptId: string | null;
        ownerDeptName: string | null;
        alvosForRow: any[];
        unidadesApoioForRow: any[];
      }) => {
        await pool.query(
          `INSERT INTO POPS_OPERACIONAIS (
            ID_POP, TIPO_POP, IS_PADRAO, TITULO_POP, CODIGO_UNICO,
            ANO_REFERENCIA, MES_REFERENCIA, SEQUENCIAL_ANO, STATUS_POP,
            POP_REFERENCIA_ID, POP_REFERENCIA_CODIGO,
            UNIDADE_CRIADORA_ID, UNIDADE_CRIADORA_NOME,
            DEPARTAMENTO_CRIADOR_ID, DEPARTAMENTO_CRIADOR_NOME,
            CRIADOR_ID, CRIADOR_NOME, CRIADOR_MASP, CRIADOR_CARGO,
            AUTORIDADE_RESPONSAVEL_JSON, GESTORES_AUXILIARES_JSON,
            DATA_BRIEFING, HORA_BRIEFING, CIDADE_BRIEFING, ESTADO_BRIEFING,
            ENDERECO_BRIEFING, BRIEFING_NA_PROPRIA_UNIDADE, BRIEFING_LAT, BRIEFING_LNG,
            DATA_SAIDA_UNIDADE, HORA_SAIDA_UNIDADE, CIDADE_OPERACAO_DESCONHECIDA,
            CIDADES_OPERACAO_JSON, DEPARTAMENTOS_OPERACAO_JSON,
            PERNOITE_MODO, GRUPOS_HOSPEDAGEM_JSON, PERNOITE_POR_DEPARTAMENTO_JSON,
            CIDADES_PERNOITE_JSON, HOSPEDAGENS_JSON,
            EMPREGO_CANINO, APOIO_AEROTATICO, LIBERAR_COORDENADAS_AEREO_24H,
            HOSPITAIS_JSON, CLINICAS_VETERINARIAS_JSON, AEROPORTOS_HELIPORTOS_JSON,
            PERNOITE_AERONAVE_JSON, PONTOS_TATICOS_AEREO_JSON, CIDADE_SUGESTAO_PERNOITE_AEREO_JSON,
            LOCAIS_ENCERRAMENTO_JSON, LOCAL_ENCERRAMENTO_SELECIONADO_ID,
            CONTATO_LOGISTICA_JSON, CONTATOS_LOGISTICA_APOIO_JSON,
            PREVE_APOIO, APOIO_MESMO_DEPARTAMENTO, APOIO_OUTROS_DEPARTAMENTOS,
            UNIDADES_APOIO_JSON, DEPARTAMENTOS_APOIO_JSON, ALVOS_JSON,
            ORIGEM_DEMANDA, ORIGEM_DEMANDA_DESCRICAO, TIPO_DEMANDA, TIPOS_DEMANDA_JSON, ESCOLTA_MATERIAL_SUBTIPO,
            EQUIPES_UNIDADE_JSON, VIATURAS_JSON, AERONAVES_JSON,
            INFORMACOES_COMPLEMENTARES, OBSERVACOES
          ) VALUES (
            ?, ?, ?, ?, ?,
            ?, ?, ?, 'ABERTO',
            ?, ?,
            ?, ?,
            ?, ?,
            ?, ?, ?, ?,
            ?, ?,
            ?, ?, ?, ?,
            ?, ?, ?, ?,
            ?, ?, ?,
            ?, ?,
            ?, ?, ?,
            ?, ?,
            ?, ?, ?,
            ?, ?, ?,
            ?, ?, ?,
            ?, ?,
            ?, ?,
            ?, ?, ?,
            ?, ?, ?,
            ?, ?, ?, ?, ?,
            ?, ?, ?,
            ?, ?
          )`,
          [
            overrides.popId,
            tipoPop,
            isPadrao ? 1 : 0,
            finalTituloPop,
            codigoUnico,
            ano,
            mes,
            sequencialAno,
            popReferenciaId,
            popReferenciaCodigo || refPopForSupport?.codigoUnico || null,
            overrides.ownerUnitId,
            overrides.ownerUnitName,
            overrides.ownerDeptId,
            overrides.ownerDeptName,
            criadorId,
            criadorNome,
            criadorMasp,
            criadorCargo,
            finalAutoridadeResponsavel ? JSON.stringify(finalAutoridadeResponsavel) : null,
            JSON.stringify(finalGestoresAuxiliares),
            finalDataBriefing,
            finalHoraBriefing,
            finalCidadeBriefing,
            finalEstadoBriefing,
            finalEnderecoBriefing,
            finalBriefingNaPropriaUnidade ? 1 : 0,
            finalBriefingLat,
            finalBriefingLng,
            String(b.dataSaidaUnidade || '').trim().slice(0, 10) || null,
            String(b.horaSaidaUnidade || '').trim().slice(0, 5) || null,
            b.cidadeOperacaoDesconhecida ? 1 : 0,
            JSON.stringify(finalCidadesOperacao),
            JSON.stringify(finalDepartamentosOperacao),
            finalPernoiteModo,
            JSON.stringify(finalGruposHospedagem),
            JSON.stringify(finalPernoitePorDepartamento),
            JSON.stringify(Array.isArray(b.cidadesPernoite) ? b.cidadesPernoite : []),
            JSON.stringify(Array.isArray(b.hospedagens) ? b.hospedagens : []),
            finalEmpregoCanino ? 1 : 0,
            finalApoioAerotatico ? 1 : 0,
            finalLiberarCoordenadasAereo24h ? 1 : 0,
            JSON.stringify(finalHospitais),
            JSON.stringify(finalClinicasVet),
            JSON.stringify(finalAeroportosHeliportos),
            JSON.stringify(finalPernoiteAeronave),
            JSON.stringify(finalPontosTaticosAereo),
            finalCidadeSugestaoPernoiteAereo ? JSON.stringify(finalCidadeSugestaoPernoiteAereo) : null,
            JSON.stringify(normalizeLocaisEncerramento(finalLocaisEncerramento)),
            finalLocalEncerramentoSelecionadoId,
            finalContatoLogistica ? JSON.stringify(finalContatoLogistica) : null,
            JSON.stringify(finalContatosLogisticaApoio),
            b.preveApoio ? 1 : 0,
            b.apoioMesmoDepartamento ? 1 : 0,
            b.apoioOutrosDepartamentos ? 1 : 0,
            JSON.stringify(overrides.unidadesApoioForRow),
            JSON.stringify(Array.isArray(b.departamentosApoio) ? b.departamentosApoio : []),
            JSON.stringify(overrides.alvosForRow),
            finalOrigemDemanda,
            finalOrigemDemandaDesc,
            tipoDemandaJoined,
            JSON.stringify(tiposDemandaList),
            finalEscoltaSubtipo,
            JSON.stringify(Array.isArray(b.equipesUnidade) ? b.equipesUnidade : []),
            JSON.stringify(Array.isArray(b.viaturas) ? b.viaturas : []),
            JSON.stringify(finalAeronaves),
            finalInformacoesComplementares,
            String(b.observacoes || '').trim() || null
          ]
        );
      };

      const filterAlvosForUnit = (alvosList: any[], targetUnitId: string) =>
        alvosList
          .map((alvo: any) => {
            const ownPrimary = (Array.isArray(alvo?.equipes) ? alvo.equipes : []).filter(
              (eq: any) => String(eq?.unitId || '') === targetUnitId
            );
            const ownExtra = Array.isArray(alvo?.enderecosAdicionais)
              ? alvo.enderecosAdicionais.map((addr: any) => ({
                  ...addr,
                  equipes: (Array.isArray(addr?.equipes) ? addr.equipes : []).filter(
                    (eq: any) => String(eq?.unitId || '') === targetUnitId
                  )
                }))
              : undefined;
            const hasAny =
              ownPrimary.length > 0 ||
              (Array.isArray(ownExtra) && ownExtra.some((ad: any) => (ad.equipes || []).length > 0));
            if (!hasAny) return null;
            return {
              ...alvo,
              equipes: ownPrimary,
              ...(ownExtra ? { enderecosAdicionais: ownExtra } : {})
            };
          })
          .filter(Boolean);

      // ISOLAMENTO POR UNIDADE EM POP DE APOIO:
      // Se 2+ unidades distintas forem atribuídas num único envio, gera automaticamente 1 POP de Apoio isolado por unidade.
      // Se exatamente 1 unidade distinta for atribuída nos alvos, vincula a propriedade do POP de Apoio diretamente a ela.
      const distinctAssignedUnits = Array.from(targetUnitsAssignedMap.values());
      const createdIds: string[] = [];

      if (tipoPop === 'APOIO' && distinctAssignedUnits.length >= 2) {
        for (let idx = 0; idx < distinctAssignedUnits.length; idx++) {
          const u = distinctAssignedUnits[idx];
          const unitPopId = `POP-${Date.now()}-${idx + 1}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
          const unitAlvos = filterAlvosForUnit(finalAlvos, u.unitId);
          await insertOnePop({
            popId: unitPopId,
            ownerUnitId: u.unitId,
            ownerUnitName: String(u.unitName || 'Unidade').slice(0, 255),
            ownerDeptId: u.departmentId || departamentoCriadorId,
            ownerDeptName: (u.departmentName || departamentoCriadorNome || '').slice(0, 255) || null,
            alvosForRow: unitAlvos,
            unidadesApoioForRow: [u]
          });
          createdIds.push(unitPopId);
        }
        await insertAuditLog(
          'Operações',
          'Criar POPs de Apoio por Unidade',
          `${createdIds.length} POPs de Apoio isolados criados (${distinctAssignedUnits.map(u => u.unitName).join(', ')})`,
          actor,
          req.ip
        );
      } else {
        let singleAssignedUnit =
          tipoPop === 'APOIO' && distinctAssignedUnits.length === 1 ? distinctAssignedUnits[0] : null;
        if (tipoPop === 'APOIO' && !singleAssignedUnit && requestedUnidadeDestinoId) {
          try {
            const [destRows]: any = await pool.query(
              `SELECT u.ID_UNIDADES, u.NOME_UNIDADES, u.DEPARTAMENTO_ID_UNIDADES, d.NOME_DEPARTAMENTOS
               FROM UNIDADES u
               LEFT JOIN DEPARTAMENTOS d ON d.ID_DEPARTAMENTOS = u.DEPARTAMENTO_ID_UNIDADES
               WHERE u.ID_UNIDADES = ?
               LIMIT 1`,
              [requestedUnidadeDestinoId]
            );
            if (destRows && destRows[0]) {
              singleAssignedUnit = {
                unitId: String(destRows[0].ID_UNIDADES),
                unitName: String(destRows[0].NOME_UNIDADES || 'Unidade'),
                departmentId: String(destRows[0].DEPARTAMENTO_ID_UNIDADES || departamentoCriadorId || ''),
                departmentName: String(destRows[0].NOME_DEPARTAMENTOS || departamentoCriadorNome || '')
              };
            }
          } catch {}
        }
        const id = `POP-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        await insertOnePop({
          popId: id,
          ownerUnitId: singleAssignedUnit ? singleAssignedUnit.unitId : unidadeCriadoraId,
          ownerUnitName: singleAssignedUnit
            ? String(singleAssignedUnit.unitName || unidadeCriadoraNome).slice(0, 255)
            : unidadeCriadoraNome,
          ownerDeptId: singleAssignedUnit?.departmentId || departamentoCriadorId,
          ownerDeptName:
            (singleAssignedUnit?.departmentName || departamentoCriadorNome || '').slice(0, 255) || null,
          alvosForRow: finalAlvos,
          unidadesApoioForRow: singleAssignedUnit ? [singleAssignedUnit] : finalUnidadesApoio
        });
        createdIds.push(id);
        await insertAuditLog(
          'Operações',
          `Criar POP (${tipoPop})`,
          `POP ${codigoUnico || id} criado pela unidade ${singleAssignedUnit?.unitName || unidadeCriadoraNome}`,
          actor,
          req.ip
        );
      }

      const sanitizedList: any[] = [];
      for (const cid of createdIds) {
        const [createdRows]: any = await pool.query(
          'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
          [cid]
        );
        if (createdRows && createdRows[0]) {
          const createdPop = mapPopRow(createdRows[0]);
          sanitizedList.push(
            sanitizePopTargetsForViewer(
              createdPop,
              creatorCtx.unitId,
              creatorCtx.departmentId,
              creatorCtx.userId,
              creatorCtx.hasAircraft,
              creatorCtx.isGeral,
              creatorCtx.deptName,
              creatorCtx.deptCode,
              creatorCtx.isDeptAdminOrArmeiro,
              refPopForSupport,
              {
                hasCanil: creatorCtx.hasCanil,
                unitLat: creatorCtx.unitLat,
                unitLng: creatorCtx.unitLng,
                canManagePops: creatorCtx.canManagePops,
                isCoordenadorOuSub: creatorCtx.isCoordenadorOuSub,
                hasMultiUnitScope: creatorCtx.hasMultiUnitScope
              }
            )
          );
        }
      }

      const primary = sanitizedList[0];
      if (sanitizedList.length > 1) {
        return res.status(201).json({ ...primary, createdPops: sanitizedList });
      }
      return res.status(201).json(primary);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao criar POP.' });
    }
  });

  apiRouter.put('/pops/:id', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensurePopTables(pool);

      const { id } = req.params;
      const b = req.body || {};
      const actor = b.actor || {};

      const [existingRows]: any = await pool.query(
        'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
        [id]
      );
      if (!existingRows || existingRows.length === 0) {
        return res.status(404).json({ error: 'POP não encontrado.' });
      }
      const existing = mapPopRow(existingRows[0]);
      const actorCtx = await resolvePopActorContext(pool, {
        userId: actor.id,
        unitId: actor.unitId,
        departmentId: actor.departmentId,
        role: actor.activeRole || actor.role,
        roles: Array.isArray(actor.roles) ? actor.roles : undefined
      });

      if (existing.status === 'ENCERRADO' && !actorCtx.isGeral) {
        return res.status(400).json({ error: 'Este POP já foi encerrado e não pode mais ser editado.' });
      }

      // Se POP de Apoio vinculado a POP de Gerência, busca o POP de Gerência pai antes de validar poderes plenos
      let parentRefPop: any = null;
      if (existing.tipoPop === 'APOIO' && (existing.popReferenciaId || existing.popReferenciaCodigo)) {
        const [pRows]: any = await pool.query(
          `SELECT * FROM POPS_OPERACIONAIS
           WHERE TIPO_POP = 'GERENCIA'
             AND (ID_POP = ? OR (CODIGO_UNICO IS NOT NULL AND ? IS NOT NULL AND UPPER(CODIGO_UNICO) = UPPER(?)))
           LIMIT 1`,
          [existing.popReferenciaId || '', existing.popReferenciaCodigo || null, existing.popReferenciaCodigo || null]
        );
        if (pRows && pRows[0]) {
          parentRefPop = mapPopRow(pRows[0]);
        }
      }

      const isFullPower = isUserFullPowerManagerOnPop(existing, actorCtx, parentRefPop);

      // Validação autoritativa de permissão de edição
      if (existing.tipoPop === 'GERENCIA') {
        const canEditGerencia =
          isFullPower ||
          (actorCtx.unitId === existing.unidadeCriadoraId &&
            (actorCtx.canManagePops || (actorCtx.userId && actorCtx.userId === existing.criadorId)));
        if (!canEditGerencia) {
          return res.status(403).json({
            error:
              'Apenas o criador, o Delegado Chefe, gestores auxiliares designados ou usuários com permissão "Gerenciar POPs" da unidade criadora podem editar este POP de Gerência.'
          });
        }
      } else {
        const isSupportOwner =
          isFullPower ||
          (actorCtx.userId && actorCtx.userId === existing.criadorId) ||
          (existing.departamentoCriadorId &&
            existing.departamentoCriadorId === actorCtx.departmentId &&
            actorCtx.canManagePops &&
            isActorDepartmentWidePopManager(actorCtx)) ||
          (actorCtx.hasCanil &&
            actorCtx.unitId &&
            actorCtx.unitId === existing.unidadeCriadoraId &&
            (actorCtx.isCoordenadorOuSub || actorCtx.canManagePops));
        if (!isSupportOwner) {
          return res.status(403).json({
            error:
              'Apenas o criador/gestor do POP de Apoio pode alterar sua estrutura. Para designar equipe e viatura da sua unidade, utilize "Designar Equipe e Viatura".'
          });
        }
      }

      const nextTituloPop = parentRefPop
        ? parentRefPop.tituloPop || existing.tituloPop || null
        : String(b.tituloPop ?? existing.tituloPop ?? '').trim().slice(0, 200) || null;
      const nextDepartamentosOperacao = parentRefPop
        ? parentRefPop.departamentosOperacao || existing.departamentosOperacao || []
        : Array.isArray(b.departamentosOperacao)
        ? b.departamentosOperacao
        : existing.departamentosOperacao;
      const nextAutoridadeResponsavel = parentRefPop
        ? parentRefPop.autoridadeResponsavel ?? existing.autoridadeResponsavel ?? null
        : b.autoridadeResponsavel !== undefined
        ? b.autoridadeResponsavel || null
        : existing.autoridadeResponsavel || null;
      const nextGestoresAuxiliares = parentRefPop
        ? Array.isArray(parentRefPop.gestoresAuxiliares)
          ? parentRefPop.gestoresAuxiliares
          : existing.gestoresAuxiliares || []
        : Array.isArray(b.gestoresAuxiliares)
        ? b.gestoresAuxiliares
            .filter((g: any) => g && g.userId)
            .map((g: any) => ({
              userId: String(g.userId).trim(),
              name: String(g.name || '').trim().slice(0, 160),
              masp: String(g.masp || '').trim().slice(0, 40),
              cargo: String(g.cargo || '').trim().slice(0, 120),
              telefone: String(g.telefone || '').trim().slice(0, 40) || undefined,
              unitId: String(g.unitId || '').trim() || undefined,
              unitName: String(g.unitName || '').trim().slice(0, 160) || undefined,
              departmentId: String(g.departmentId || '').trim() || undefined,
              departmentName: String(g.departmentName || '').trim().slice(0, 160) || undefined
            }))
        : existing.gestoresAuxiliares || [];

      const nextDataBriefing = parentRefPop
        ? parentRefPop.dataBriefing || existing.dataBriefing || null
        : String(b.dataBriefing ?? existing.dataBriefing ?? '').trim().slice(0, 10) || null;
      const nextHoraBriefing = parentRefPop
        ? parentRefPop.horaBriefing || existing.horaBriefing || null
        : String(b.horaBriefing ?? existing.horaBriefing ?? '').trim().slice(0, 5) || null;
      const nextCidadeBriefing = parentRefPop
        ? parentRefPop.cidadeBriefing || existing.cidadeBriefing || null
        : String(b.cidadeBriefing ?? existing.cidadeBriefing ?? '').trim().slice(0, 160) || null;
      const nextEstadoBriefing = parentRefPop
        ? parentRefPop.estadoBriefing || existing.estadoBriefing || 'MG'
        : String(b.estadoBriefing ?? existing.estadoBriefing ?? 'MG').trim().toUpperCase().slice(0, 4) || 'MG';
      const nextEnderecoBriefing = parentRefPop
        ? parentRefPop.enderecoBriefing || existing.enderecoBriefing || null
        : String(b.enderecoBriefing ?? existing.enderecoBriefing ?? '').trim().slice(0, 400) || null;
      const nextBriefingLat = parentRefPop
        ? parentRefPop.briefingLat ?? existing.briefingLat ?? null
        : b.briefingLat !== undefined
        ? b.briefingLat != null && b.briefingLat !== ''
          ? Number(b.briefingLat)
          : null
        : existing.briefingLat;
      const nextBriefingLng = parentRefPop
        ? parentRefPop.briefingLng ?? existing.briefingLng ?? null
        : b.briefingLng !== undefined
        ? b.briefingLng != null && b.briefingLng !== ''
          ? Number(b.briefingLng)
          : null
        : existing.briefingLng;
      const nextCidadesOperacao = parentRefPop
        ? parentRefPop.cidadesOperacao || existing.cidadesOperacao || []
        : Array.isArray(b.cidadesOperacao)
        ? b.cidadesOperacao
        : existing.cidadesOperacao;
      const nextHospitais = parentRefPop
        ? parentRefPop.hospitais || existing.hospitais || []
        : Array.isArray(b.hospitais)
        ? b.hospitais
        : existing.hospitais;
      const nextClinicasVet = parentRefPop
        ? parentRefPop.clinicasVeterinarias || existing.clinicasVeterinarias || []
        : Array.isArray(b.clinicasVeterinarias)
        ? b.clinicasVeterinarias
        : existing.clinicasVeterinarias;
      const nextLocaisEncerramento = parentRefPop
        ? parentRefPop.locaisEncerramento || existing.locaisEncerramento || []
        : Array.isArray(b.locaisEncerramento)
        ? b.locaisEncerramento
        : existing.locaisEncerramento || [];
      const nextLocalEncerramentoSelecionadoId =
        b.localEncerramentoSelecionadoId !== undefined
          ? String(b.localEncerramentoSelecionadoId || '').trim().slice(0, 100) || null
          : existing.localEncerramentoSelecionadoId || null;
      const nextContatoLogistica = parentRefPop
        ? parentRefPop.contatoLogistica || existing.contatoLogistica || null
        : b.contatoLogistica !== undefined
        ? b.contatoLogistica || null
        : existing.contatoLogistica || null;
      const nextContatosLogisticaApoio = Array.isArray(b.contatosLogisticaApoio)
        ? b.contatosLogisticaApoio
        : existing.contatosLogisticaApoio || [];
      const nextBriefingNaPropriaUnidade = parentRefPop
        ? Boolean(parentRefPop.briefingNaPropriaUnidade)
        : b.briefingNaPropriaUnidade !== undefined
        ? Boolean(b.briefingNaPropriaUnidade)
        : Boolean(existing.briefingNaPropriaUnidade);
      const nextPernoiteModo = parentRefPop
        ? parentRefPop.pernoiteModo === 'POR_DEPARTAMENTO'
          ? 'POR_DEPARTAMENTO'
          : 'UNICO'
        : b.pernoiteModo !== undefined
        ? b.pernoiteModo === 'POR_DEPARTAMENTO'
          ? 'POR_DEPARTAMENTO'
          : 'UNICO'
        : existing.pernoiteModo || 'UNICO';
      const nextGruposHospedagem = parentRefPop
        ? parentRefPop.gruposHospedagem || existing.gruposHospedagem || []
        : Array.isArray(b.gruposHospedagem)
        ? b.gruposHospedagem
        : existing.gruposHospedagem || [];
      const nextPernoitePorDepartamento = parentRefPop
        ? parentRefPop.pernoitePorDepartamento || existing.pernoitePorDepartamento || []
        : syncPernoitePorDepartamentoFromGrupos(
            nextGruposHospedagem,
            Array.isArray(b.unidadesApoio) ? b.unidadesApoio : existing.unidadesApoio || [],
            Array.isArray(b.departamentosApoio) ? b.departamentosApoio : existing.departamentosApoio || [],
            Array.isArray(b.pernoitePorDepartamento)
              ? b.pernoitePorDepartamento
              : existing.pernoitePorDepartamento || []
          );

      const rawNextAlvos = parentRefPop
        ? mergeReferenceIntelIntoSupportAlvos(
            Array.isArray(b.alvos) ? b.alvos : existing.alvos || [],
            parentRefPop.alvos || existing.alvos || []
          )
        : Array.isArray(b.alvos)
        ? b.alvos
        : existing.alvos;
      const nextAlvos = (rawNextAlvos || []).map((a: any) => ({
        ...a,
        prioridadeAlvo: a?.prioridadeAlvo === 'PESSOA' ? 'PESSOA' : 'IMOVEL',
        informacoesComplementares: String(a?.informacoesComplementares || '').trim().slice(0, 300),
        solicitarApoioCanino: Boolean(a?.solicitarApoioCanino)
      }));

      if (existing.tipoPop === 'APOIO') {
        const supValidation = await validateSupportTeamAssignments(pool, actorCtx, nextAlvos);
        if (!supValidation.valid) {
          return res.status(403).json({ error: supValidation.error });
        }
      }

      const nextEmpregoCanino = parentRefPop
        ? Boolean(parentRefPop.empregoCanino)
        : b.empregoCanino !== undefined
        ? Boolean(b.empregoCanino)
        : Boolean(
            existing.empregoCanino ||
              nextAlvos.some(
                (a: any) =>
                  Boolean(a?.solicitarApoioCanino) ||
                  (Array.isArray(a?.enderecosAdicionais) &&
                    a.enderecosAdicionais.some((addr: any) => Boolean(addr?.solicitarApoioCanino)))
              )
          );
      const nextApoioAerotatico = parentRefPop
        ? Boolean(parentRefPop.apoioAerotatico)
        : b.apoioAerotatico !== undefined
        ? Boolean(b.apoioAerotatico)
        : Boolean(existing.apoioAerotatico);
      const nextLiberarCoordenadasAereo24h = parentRefPop
        ? Boolean(parentRefPop.liberarCoordenadasAereo24h)
        : b.liberarCoordenadasAereo24h !== undefined
        ? Boolean(b.liberarCoordenadasAereo24h)
        : Boolean(existing.liberarCoordenadasAereo24h);

      if (
        existing.tipoPop === 'GERENCIA' &&
        !(b.isPadrao ?? existing.isPadrao) &&
        nextEmpregoCanino &&
        nextClinicasVet.length === 0
      ) {
        return res.status(400).json({
          error:
            'Foi marcado emprego de unidade canina neste POP de Gerência. Informe ao menos uma Clínica Veterinária de Referência.'
        });
      }

      const nextUnidadesMap = new Map<string, any>();
      for (const u of Array.isArray(b.unidadesApoio) ? b.unidadesApoio : existing.unidadesApoio || []) {
        if (u?.unitId) nextUnidadesMap.set(String(u.unitId), u);
      }
      if (existing.tipoPop === 'APOIO') {
        for (const alvo of nextAlvos || []) {
          for (const eq of getAllAlvoEquipes(alvo)) {
            if (eq?.unitId && !nextUnidadesMap.has(String(eq.unitId))) {
              nextUnidadesMap.set(String(eq.unitId), {
                unitId: String(eq.unitId),
                unitName: String(eq.unitName || 'Unidade'),
                unitSigla: eq.unitSigla || undefined,
                departmentId: String(eq.departmentId || existing.departamentoCriadorId || ''),
                departmentName: String(eq.departmentName || existing.departamentoCriadorNome || '')
              });
            }
          }
        }
      }
      const nextUnidadesApoio = Array.from(nextUnidadesMap.values());

      const refDate = nextDataBriefing || b.dataSaidaUnidade || existing.dataSaidaUnidade || '';
      const { ano, mes } = refDate ? getBrasiliaYearMonth(refDate) : { ano: existing.anoReferencia, mes: existing.mesReferencia };

      const nextOrigemDemanda = parentRefPop
        ? parentRefPop.origemDemanda || existing.origemDemanda || null
        : String(b.origemDemanda ?? existing.origemDemanda ?? '').trim().slice(0, 60) || null;
      const nextOrigemDemandaDesc = parentRefPop
        ? parentRefPop.origemDemandaDescricao || existing.origemDemandaDescricao || null
        : String(b.origemDemandaDescricao ?? existing.origemDemandaDescricao ?? '').trim().slice(0, 500) || null;
      const tiposDemandaList: string[] = parentRefPop
        ? Array.isArray(parentRefPop.tiposDemanda)
          ? parentRefPop.tiposDemanda
          : existing.tiposDemanda || []
        : Array.isArray(b.tiposDemanda)
        ? b.tiposDemanda.map((x: any) => String(x || '').trim()).filter(Boolean)
        : b.tipoDemanda !== undefined
        ? String(b.tipoDemanda || '').split(',').map((s: string) => s.trim()).filter(Boolean)
        : Array.isArray(existing.tiposDemanda)
        ? existing.tiposDemanda
        : [];
      const tipoDemandaJoined = tiposDemandaList.join(', ').slice(0, 500) || null;
      const nextEscoltaSubtipo = parentRefPop
        ? parentRefPop.escoltaMaterialSubtipo || existing.escoltaMaterialSubtipo || null
        : String(b.escoltaMaterialSubtipo ?? existing.escoltaMaterialSubtipo ?? '').trim().slice(0, 80) || null;
      const nextInformacoesComplementares = parentRefPop
        ? parentRefPop.informacoesComplementares || existing.informacoesComplementares || null
        : String(b.informacoesComplementares ?? existing.informacoesComplementares ?? '').trim() || null;

      const canActorEditAircraftPlan = Boolean(actorCtx.hasAircraft || actorCtx.isGeral);
      const nextCidadeSugestaoPernoiteAereo = parentRefPop
        ? parentRefPop.cidadeSugestaoPernoiteAereo || existing.cidadeSugestaoPernoiteAereo || null
        : b.cidadeSugestaoPernoiteAereo !== undefined
        ? (() => {
            const raw = b.cidadeSugestaoPernoiteAereo;
            if (!raw || typeof raw !== 'object') return null;
            const municipio = String(raw.municipio || raw.cidade || '').trim().slice(0, 120);
            if (!municipio) return null;
            const uf = String(raw.uf || 'MG').trim().toUpperCase().slice(0, 2) || 'MG';
            return { uf, municipio };
          })()
        : existing.cidadeSugestaoPernoiteAereo || null;

      const nextAeroportosHeliportos = canActorEditAircraftPlan
        ? Array.isArray(b.aeroportosHeliportos)
          ? b.aeroportosHeliportos
          : existing.aeroportosHeliportos || []
        : existing.aeroportosHeliportos || [];
      const nextPernoiteAeronave = canActorEditAircraftPlan
        ? Array.isArray(b.pernoiteAeronave)
          ? b.pernoiteAeronave
          : existing.pernoiteAeronave || []
        : existing.pernoiteAeronave || [];
      const nextPontosTaticosAereo = canActorEditAircraftPlan
        ? Array.isArray(b.pontosTaticosAereo)
          ? b.pontosTaticosAereo
          : existing.pontosTaticosAereo || []
        : existing.pontosTaticosAereo || [];
      const nextAeronaves = canActorEditAircraftPlan
        ? Array.isArray(b.aeronaves)
          ? b.aeronaves
          : existing.aeronaves || []
        : existing.aeronaves || [];

      await pool.query(
        `UPDATE POPS_OPERACIONAIS SET
          IS_PADRAO = ?,
          TITULO_POP = ?,
          ANO_REFERENCIA = ?,
          MES_REFERENCIA = ?,
          POP_REFERENCIA_ID = ?,
          POP_REFERENCIA_CODIGO = ?,
          AUTORIDADE_RESPONSAVEL_JSON = ?,
          GESTORES_AUXILIARES_JSON = ?,
          DATA_BRIEFING = ?,
          HORA_BRIEFING = ?,
          CIDADE_BRIEFING = ?,
          ESTADO_BRIEFING = ?,
          ENDERECO_BRIEFING = ?,
          BRIEFING_NA_PROPRIA_UNIDADE = ?,
          BRIEFING_LAT = ?,
          BRIEFING_LNG = ?,
          DATA_SAIDA_UNIDADE = ?,
          HORA_SAIDA_UNIDADE = ?,
          CIDADE_OPERACAO_DESCONHECIDA = ?,
          CIDADES_OPERACAO_JSON = ?,
          DEPARTAMENTOS_OPERACAO_JSON = ?,
          PERNOITE_MODO = ?,
          GRUPOS_HOSPEDAGEM_JSON = ?,
          PERNOITE_POR_DEPARTAMENTO_JSON = ?,
          CIDADES_PERNOITE_JSON = ?,
          HOSPEDAGENS_JSON = ?,
          EMPREGO_CANINO = ?,
          APOIO_AEROTATICO = ?,
          LIBERAR_COORDENADAS_AEREO_24H = ?,
          HOSPITAIS_JSON = ?,
          CLINICAS_VETERINARIAS_JSON = ?,
          AEROPORTOS_HELIPORTOS_JSON = ?,
          PERNOITE_AERONAVE_JSON = ?,
          PONTOS_TATICOS_AEREO_JSON = ?,
          CIDADE_SUGESTAO_PERNOITE_AEREO_JSON = ?,
          LOCAIS_ENCERRAMENTO_JSON = ?,
          LOCAL_ENCERRAMENTO_SELECIONADO_ID = ?,
          CONTATO_LOGISTICA_JSON = ?,
          CONTATOS_LOGISTICA_APOIO_JSON = ?,
          PREVE_APOIO = ?,
          APOIO_MESMO_DEPARTAMENTO = ?,
          APOIO_OUTROS_DEPARTAMENTOS = ?,
          UNIDADES_APOIO_JSON = ?,
          DEPARTAMENTOS_APOIO_JSON = ?,
          ALVOS_JSON = ?,
          ORIGEM_DEMANDA = ?,
          ORIGEM_DEMANDA_DESCRICAO = ?,
          TIPO_DEMANDA = ?,
          TIPOS_DEMANDA_JSON = ?,
          ESCOLTA_MATERIAL_SUBTIPO = ?,
          EQUIPES_UNIDADE_JSON = ?,
          VIATURAS_JSON = ?,
          AERONAVES_JSON = ?,
          INFORMACOES_COMPLEMENTARES = ?,
          OBSERVACOES = ?
        WHERE ID_POP = ?`,
        [
          existing.tipoPop === 'GERENCIA' && b.isPadrao ? 1 : 0,
          nextTituloPop,
          ano,
          mes,
          b.popReferenciaId !== undefined ? b.popReferenciaId || null : existing.popReferenciaId,
          b.popReferenciaCodigo !== undefined
            ? String(b.popReferenciaCodigo || '').trim().toUpperCase() || null
            : existing.popReferenciaCodigo,
          nextAutoridadeResponsavel ? JSON.stringify(nextAutoridadeResponsavel) : null,
          JSON.stringify(nextGestoresAuxiliares),
          nextDataBriefing,
          nextHoraBriefing,
          nextCidadeBriefing,
          nextEstadoBriefing,
          nextEnderecoBriefing,
          nextBriefingNaPropriaUnidade ? 1 : 0,
          nextBriefingLat,
          nextBriefingLng,
          String(b.dataSaidaUnidade ?? existing.dataSaidaUnidade ?? '').trim().slice(0, 10) || null,
          String(b.horaSaidaUnidade ?? existing.horaSaidaUnidade ?? '').trim().slice(0, 5) || null,
          b.cidadeOperacaoDesconhecida !== undefined
            ? b.cidadeOperacaoDesconhecida
              ? 1
              : 0
            : existing.cidadeOperacaoDesconhecida
            ? 1
            : 0,
          JSON.stringify(nextCidadesOperacao),
          JSON.stringify(nextDepartamentosOperacao),
          nextPernoiteModo,
          JSON.stringify(nextGruposHospedagem),
          JSON.stringify(nextPernoitePorDepartamento),
          JSON.stringify(Array.isArray(b.cidadesPernoite) ? b.cidadesPernoite : existing.cidadesPernoite),
          JSON.stringify(Array.isArray(b.hospedagens) ? b.hospedagens : existing.hospedagens),
          nextEmpregoCanino ? 1 : 0,
          nextApoioAerotatico ? 1 : 0,
          nextLiberarCoordenadasAereo24h ? 1 : 0,
          JSON.stringify(nextHospitais),
          JSON.stringify(nextClinicasVet),
          JSON.stringify(nextAeroportosHeliportos),
          JSON.stringify(nextPernoiteAeronave),
          JSON.stringify(nextPontosTaticosAereo),
          nextCidadeSugestaoPernoiteAereo ? JSON.stringify(nextCidadeSugestaoPernoiteAereo) : null,
          JSON.stringify(normalizeLocaisEncerramento(nextLocaisEncerramento)),
          nextLocalEncerramentoSelecionadoId,
          nextContatoLogistica ? JSON.stringify(nextContatoLogistica) : null,
          JSON.stringify(nextContatosLogisticaApoio),
          b.preveApoio !== undefined ? (b.preveApoio ? 1 : 0) : existing.preveApoio ? 1 : 0,
          b.apoioMesmoDepartamento !== undefined
            ? b.apoioMesmoDepartamento
              ? 1
              : 0
            : existing.apoioMesmoDepartamento
            ? 1
            : 0,
          b.apoioOutrosDepartamentos !== undefined
            ? b.apoioOutrosDepartamentos
              ? 1
              : 0
            : existing.apoioOutrosDepartamentos
            ? 1
            : 0,
          JSON.stringify(nextUnidadesApoio),
          JSON.stringify(Array.isArray(b.departamentosApoio) ? b.departamentosApoio : existing.departamentosApoio),
          JSON.stringify(nextAlvos),
          nextOrigemDemanda,
          nextOrigemDemandaDesc,
          tipoDemandaJoined,
          JSON.stringify(tiposDemandaList),
          nextEscoltaSubtipo,
          JSON.stringify(Array.isArray(b.equipesUnidade) ? b.equipesUnidade : existing.equipesUnidade),
          JSON.stringify(Array.isArray(b.viaturas) ? b.viaturas : existing.viaturas),
          JSON.stringify(nextAeronaves),
          nextInformacoesComplementares,
          String(b.observacoes ?? existing.observacoes ?? '').trim() || null,
          id
        ]
      );

      await insertAuditLog(
        'Operações',
        'Atualizar POP',
        `POP ${existing.codigoUnico || id} atualizado`,
        actor,
        req.ip
      );

      const [updatedRows]: any = await pool.query(
        'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
        [id]
      );
      return res.json(
        sanitizePopTargetsForViewer(
          mapPopRow(updatedRows[0]),
          actorCtx.unitId,
          actorCtx.departmentId,
          actorCtx.userId,
          actorCtx.hasAircraft,
          actorCtx.isGeral,
          actorCtx.deptName,
          actorCtx.deptCode,
          actorCtx.isDeptAdminOrArmeiro,
          parentRefPop,
          {
            hasCanil: actorCtx.hasCanil,
            unitLat: actorCtx.unitLat,
            unitLng: actorCtx.unitLng,
            canManagePops: actorCtx.canManagePops,
            isCoordenadorOuSub: actorCtx.isCoordenadorOuSub,
            hasMultiUnitScope: actorCtx.hasMultiUnitScope
          }
        )
      );
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao atualizar POP.' });
    }
  });

  // ============================================================================
  // DESIGNAÇÃO DE EQUIPE E VIATURA POR UNIDADE PARTICIPANTE EM POP DE APOIO
  // Qualquer usuário (qualquer perfil) da unidade atribuída pode designar a equipe
  // e a(s) viatura(s) respeitando a quantidade de policiais exigida pelo criador do POP de Apoio
  // ============================================================================
  apiRouter.put('/pops/:id/designar-equipe-unidade', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensurePopTables(pool);

      const { id } = req.params;
      const b = req.body || {};
      const actor = b.actor || {};
      const assignments = Array.isArray(b.assignments) ? b.assignments : [];

      if (!actor?.id) {
        return res.status(401).json({ error: 'Usuário não identificado.' });
      }

      const [existingRows]: any = await pool.query(
        'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
        [id]
      );
      if (!existingRows || existingRows.length === 0) {
        return res.status(404).json({ error: 'POP não encontrado.' });
      }
      const existing = mapPopRow(existingRows[0]);
      if (existing.tipoPop !== 'APOIO') {
        return res.status(400).json({ error: 'Esta ação é exclusiva para POP de Apoio.' });
      }

      const actorCtx = await resolvePopActorContext(pool, {
        userId: actor.id,
        unitId: actor.unitId,
        departmentId: actor.departmentId,
        role: actor.activeRole || actor.role,
        roles: Array.isArray(actor.roles) ? actor.roles : undefined
      });

      if (existing.status === 'ENCERRADO' && !actorCtx.isGeral) {
        return res.status(400).json({ error: 'Este POP de Apoio já foi encerrado.' });
      }

      let parentRefPopPre: any = null;
      if (existing.popReferenciaId || existing.popReferenciaCodigo) {
        const [pRows]: any = await pool.query(
          `SELECT * FROM POPS_OPERACIONAIS
           WHERE TIPO_POP = 'GERENCIA'
             AND (ID_POP = ? OR (CODIGO_UNICO IS NOT NULL AND ? IS NOT NULL AND UPPER(CODIGO_UNICO) = UPPER(?)))
           LIMIT 1`,
          [existing.popReferenciaId || '', existing.popReferenciaCodigo || null, existing.popReferenciaCodigo || null]
        );
        if (pRows && pRows[0]) parentRefPopPre = mapPopRow(pRows[0]);
      }

      const isSupportDeptManager =
        isUserFullPowerManagerOnPop(existing, actorCtx, parentRefPopPre) ||
        (actorCtx.userId && actorCtx.userId === existing.criadorId) ||
        (existing.departamentoCriadorId &&
          existing.departamentoCriadorId === actorCtx.departmentId &&
          actorCtx.canManagePops &&
          isActorDepartmentWidePopManager(actorCtx)) ||
        (actorCtx.hasCanil &&
          actorCtx.unitId &&
          actorCtx.unitId === existing.unidadeCriadoraId &&
          (actorCtx.isCoordenadorOuSub || actorCtx.canManagePops));

      // Trava pós-designação: assim que a equipe da unidade for designada neste POP de Apoio,
      // SOMENTE os integrantes da equipe designada ou gestores autorizados podem movimentar suas informações.
      const lockCheckUnitId = actorCtx.unitId || String(existing.unidadeCriadoraId || '').trim();
      const teamAlreadyDesignated = hasNamedMembersInPop(existing, lockCheckUnitId);
      const isInDesignatedTeam = isUserInDesignatedTeamOnPop(existing, actorCtx.userId);
      if (teamAlreadyDesignated && !isSupportDeptManager && !isInDesignatedTeam) {
        return res.status(403).json({
          error:
            'A equipe deste POP de Apoio já foi designada. Somente os integrantes da equipe designada ou gestores autorizados podem movimentar ou alterar estas informações.'
        });
      }

      const topDataSaidaUnidade =
        b.dataSaidaUnidade !== undefined
          ? String(b.dataSaidaUnidade || '').trim().slice(0, 10) || null
          : undefined;
      const topHoraSaidaUnidade =
        b.horaSaidaUnidade !== undefined
          ? String(b.horaSaidaUnidade || '').trim().slice(0, 5) || null
          : undefined;

      // Mapeia assignments por alvoId + equipeId
      const assignMap = new Map<string, any>();
      for (const a of assignments) {
        if (a?.alvoId && a?.equipeId) {
          assignMap.set(`${String(a.alvoId)}::${String(a.equipeId)}`, a);
        }
      }

      // Fallback para POP de Apoio sem slots pré-alocados por alvo: permite designar equipe da unidade, viaturas e saída diretamente
      const directEquipesUnidade = Array.isArray(b.equipesUnidade) ? b.equipesUnidade : null;
      const directViaturas = Array.isArray(b.viaturas) ? b.viaturas : null;
      if (assignMap.size === 0 && directEquipesUnidade) {
        const isOwnerUnit = Boolean(actorCtx.unitId && actorCtx.unitId === existing.unidadeCriadoraId);
        if (!isSupportDeptManager && !isOwnerUnit) {
          return res.status(403).json({
            error: 'Acesso negado: somente usuários da unidade destinatária ou gestores autorizados podem designar a equipe deste POP de Apoio.'
          });
        }
        const cleanEquipesUnidade = directEquipesUnidade
          .map((eq: any, idx: number) => ({
            id: String(eq?.id || `eq-unit-${Date.now()}-${idx}`).trim(),
            nome: String(eq?.nome || eq?.equipeNome || existing.unidadeCriadoraNome || 'Equipe').trim(),
            membros: (Array.isArray(eq?.membros) ? eq.membros : [])
              .filter((m: any) => m && m.userId)
              .map((m: any) => ({
                userId: String(m.userId).trim(),
                name: String(m.name || '').trim(),
                masp: String(m.masp || '').trim(),
                cargo: String(m.cargo || '').trim()
              }))
          }))
          .filter((eq: any) => eq.membros.length > 0);
        if (cleanEquipesUnidade.length === 0) {
          return res.status(400).json({ error: 'Selecione ao menos um integrante para a equipe da unidade.' });
        }
        const cleanDirectViaturas = (directViaturas || [])
          .filter((v: any) => v && v.placa)
          .map((v: any) => ({
            id: String(v.id || `vtr-${v.placa}`).trim(),
            placa: String(v.placa).trim(),
            descricao: String(v.descricao || '').trim()
          }));
        const nextDataSaida =
          topDataSaidaUnidade !== undefined ? topDataSaidaUnidade : existing.dataSaidaUnidade || null;
        const nextHoraSaida =
          topHoraSaidaUnidade !== undefined ? topHoraSaidaUnidade : existing.horaSaidaUnidade || null;

        await pool.query(
          `UPDATE POPS_OPERACIONAIS
           SET EQUIPES_UNIDADE_JSON = ?, VIATURAS_JSON = ?, DATA_SAIDA_UNIDADE = ?, HORA_SAIDA_UNIDADE = ?
           WHERE ID_POP = ?`,
          [
            JSON.stringify(cleanEquipesUnidade),
            JSON.stringify(cleanDirectViaturas),
            nextDataSaida,
            nextHoraSaida,
            id
          ]
        );
        await insertAuditLog(
          'Operações',
          'Designar Equipe em POP de Apoio',
          `Equipe da unidade, viatura e saída designadas no POP de Apoio ${existing.popReferenciaCodigo || existing.id}`,
          actor,
          req.ip
        );
        const [refreshedDirect]: any = await pool.query(
          'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
          [id]
        );
        return res.json(
          sanitizePopTargetsForViewer(
            mapPopRow(refreshedDirect[0]),
            actorCtx.unitId,
            actorCtx.departmentId,
            actorCtx.userId,
            actorCtx.hasAircraft,
            actorCtx.isGeral,
            actorCtx.deptName,
            actorCtx.deptCode,
            actorCtx.isDeptAdminOrArmeiro,
            parentRefPopPre,
            {
              hasCanil: actorCtx.hasCanil,
              unitLat: actorCtx.unitLat,
              unitLng: actorCtx.unitLng,
              canManagePops: actorCtx.canManagePops,
              isCoordenadorOuSub: actorCtx.isCoordenadorOuSub,
              hasMultiUnitScope: actorCtx.hasMultiUnitScope
            }
          )
        );
      }

      if (assignMap.size === 0) {
        return res.status(400).json({ error: 'Nenhuma designação de equipe informada.' });
      }

      let updatedSlotsCount = 0;
      let firstSlotDataSaida: string | null = null;
      let firstSlotHoraSaida: string | null = null;
      const nowIso = new Date().toISOString();

      const applySlotPatch = (alvoId: string, eq: any) => {
        const key = `${String(alvoId)}::${String(eq.id)}`;
        const patch = assignMap.get(key);
        if (!patch) return eq;

        if (!isSupportDeptManager && (!actorCtx.unitId || String(eq.unitId || '') !== actorCtx.unitId)) {
          throw Object.assign(
            new Error('Acesso negado: você só pode designar equipe e viatura para alvos atribuídos à sua unidade.'),
            { statusCode: 403 }
          );
        }

        const cleanMembros = (Array.isArray(patch.membros) ? patch.membros : [])
          .filter((m: any) => m && m.userId)
          .map((m: any) => ({
            userId: String(m.userId).trim(),
            name: String(m.name || '').trim(),
            masp: String(m.masp || '').trim(),
            cargo: String(m.cargo || '').trim()
          }));

        const requiredQty = Number(eq.quantidadePoliciais || 0);
        if (requiredQty > 0 && cleanMembros.length !== requiredQty) {
          throw Object.assign(
            new Error(
              `A unidade ${eq.unitName || 'participante'} precisa designar exatamente ${requiredQty} policial(is) neste alvo (selecionados: ${cleanMembros.length}).`
            ),
            { statusCode: 400 }
          );
        }

        const cleanViaturas = (Array.isArray(patch.viaturas) ? patch.viaturas : [])
          .filter((v: any) => v && v.placa)
          .map((v: any) => ({
            id: String(v.id || `vtr-${v.placa}`).trim(),
            placa: String(v.placa).trim(),
            descricao: String(v.descricao || '').trim()
          }));

        const slotDataSaida =
          patch.dataSaidaUnidade !== undefined
            ? String(patch.dataSaidaUnidade || '').trim().slice(0, 10) || undefined
            : topDataSaidaUnidade !== undefined
            ? topDataSaidaUnidade || undefined
            : eq.dataSaidaUnidade;
        const slotHoraSaida =
          patch.horaSaidaUnidade !== undefined
            ? String(patch.horaSaidaUnidade || '').trim().slice(0, 5) || undefined
            : topHoraSaidaUnidade !== undefined
            ? topHoraSaidaUnidade || undefined
            : eq.horaSaidaUnidade;

        if (!firstSlotDataSaida && slotDataSaida) firstSlotDataSaida = slotDataSaida;
        if (!firstSlotHoraSaida && slotHoraSaida) firstSlotHoraSaida = slotHoraSaida;

        updatedSlotsCount++;
        return {
          ...eq,
          equipeUnidadeId: patch.equipeUnidadeId !== undefined ? String(patch.equipeUnidadeId || '') : eq.equipeUnidadeId,
          equipeNome:
            patch.equipeNome !== undefined && String(patch.equipeNome).trim()
              ? String(patch.equipeNome).trim()
              : eq.equipeNome || eq.unitName || 'Equipe',
          membros: cleanMembros,
          viaturas: cleanViaturas,
          ...(slotDataSaida ? { dataSaidaUnidade: slotDataSaida } : {}),
          ...(slotHoraSaida ? { horaSaidaUnidade: slotHoraSaida } : {}),
          equipeDesignadaEm: nowIso,
          equipeDesignadaPorId: actorCtx.userId || String(actor.id || ''),
          equipeDesignadaPorNome: String(actor.name || '').trim()
        };
      };

      const updatedAlvos = (existing.alvos || []).map((alvo: any) => ({
        ...alvo,
        equipes: (alvo.equipes || []).map((eq: any) => applySlotPatch(alvo.id, eq)),
        ...(Array.isArray(alvo?.enderecosAdicionais)
          ? {
              enderecosAdicionais: alvo.enderecosAdicionais.map((addr: any) => ({
                ...addr,
                equipes: (addr.equipes || []).map((eq: any) => applySlotPatch(alvo.id, eq))
              }))
            }
          : {})
      }));

      if (updatedSlotsCount === 0) {
        return res.status(403).json({
          error: 'Nenhum alvo compatível encontrado para designação pela sua unidade neste POP de Apoio.'
        });
      }

      // Sincroniza viaturas de topo com todas as viaturas designadas nos alvos (primário + adicionais)
      const vtrMap = new Map<string, any>();
      for (const v of Array.isArray(existing.viaturas) ? existing.viaturas : []) {
        if (v?.placa) vtrMap.set(String(v.placa).toUpperCase(), v);
      }
      for (const a of updatedAlvos) {
        for (const eq of getAllAlvoEquipes(a)) {
          for (const v of eq.viaturas || []) {
            if (v?.placa) vtrMap.set(String(v.placa).toUpperCase(), v);
          }
        }
      }

      const nextDataSaidaUnidade =
        topDataSaidaUnidade !== undefined
          ? topDataSaidaUnidade
          : firstSlotDataSaida || existing.dataSaidaUnidade || null;
      const nextHoraSaidaUnidade =
        topHoraSaidaUnidade !== undefined
          ? topHoraSaidaUnidade
          : firstSlotHoraSaida || existing.horaSaidaUnidade || null;

      await pool.query(
        `UPDATE POPS_OPERACIONAIS
         SET ALVOS_JSON = ?, VIATURAS_JSON = ?, DATA_SAIDA_UNIDADE = ?, HORA_SAIDA_UNIDADE = ?
         WHERE ID_POP = ?`,
        [
          JSON.stringify(updatedAlvos),
          JSON.stringify(Array.from(vtrMap.values())),
          nextDataSaidaUnidade,
          nextHoraSaidaUnidade,
          id
        ]
      );

      await insertAuditLog(
        'Operações',
        'Designar Equipe em POP de Apoio',
        `Equipe e viatura designadas no POP de Apoio ${existing.popReferenciaCodigo || existing.id} (${updatedSlotsCount} alocação(ões))`,
        actor,
        req.ip
      );

      let parentRefPop: any = null;
      if (existing.popReferenciaId || existing.popReferenciaCodigo) {
        const [pRows]: any = await pool.query(
          `SELECT * FROM POPS_OPERACIONAIS
           WHERE TIPO_POP = 'GERENCIA'
             AND (ID_POP = ? OR (CODIGO_UNICO IS NOT NULL AND ? IS NOT NULL AND UPPER(CODIGO_UNICO) = UPPER(?)))
           LIMIT 1`,
          [existing.popReferenciaId || '', existing.popReferenciaCodigo || null, existing.popReferenciaCodigo || null]
        );
        if (pRows && pRows[0]) parentRefPop = mapPopRow(pRows[0]);
      }

      const [refreshed]: any = await pool.query(
        'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
        [id]
      );
      return res.json(
        sanitizePopTargetsForViewer(
          mapPopRow(refreshed[0]),
          actorCtx.unitId,
          actorCtx.departmentId,
          actorCtx.userId,
          actorCtx.hasAircraft,
          actorCtx.isGeral,
          actorCtx.deptName,
          actorCtx.deptCode,
          actorCtx.isDeptAdminOrArmeiro,
          parentRefPop,
          {
            hasCanil: actorCtx.hasCanil,
            unitLat: actorCtx.unitLat,
            unitLng: actorCtx.unitLng,
            canManagePops: actorCtx.canManagePops,
            isCoordenadorOuSub: actorCtx.isCoordenadorOuSub,
            hasMultiUnitScope: actorCtx.hasMultiUnitScope
          }
        )
      );
    } catch (err: any) {
      const code = Number(err?.statusCode) || 500;
      return res.status(code).json({ error: err?.message || 'Erro ao salvar designação de equipe e viatura.' });
    }
  });

  // ============================================================================
  // ROTA DEDICADA: UNIDADE AEROTÁTICA SALVA PONTOS TÁTICOS E LOCAIS DE POUSO NO MAPA
  // ============================================================================
  apiRouter.put('/pops/:id/pontos-taticos-aereo', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensurePopTables(pool);

      const { id } = req.params;
      const b = req.body || {};
      const actor = b.actor || {};

      const [existingRows]: any = await pool.query(
        'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
        [id]
      );
      if (!existingRows || existingRows.length === 0) {
        return res.status(404).json({ error: 'POP não encontrado.' });
      }
      const existing = mapPopRow(existingRows[0]);
      const actorCtx = await resolvePopActorContext(pool, {
        userId: actor.id,
        unitId: actor.unitId,
        departmentId: actor.departmentId,
        role: actor.activeRole || actor.role,
        roles: Array.isArray(actor.roles) ? actor.roles : undefined
      });

      const link = getPopLinkStatus(
        existing,
        actorCtx.unitId,
        actorCtx.departmentId,
        actorCtx.deptName,
        actorCtx.deptCode
      );
      const isAllowed =
        actorCtx.isGeral ||
        (actorCtx.hasAircraft &&
          (link.unitLinked ||
            link.departmentLinked ||
            existing.unidadeCriadoraId === actorCtx.unitId));

      if (!isAllowed) {
        return res.status(403).json({
          error: 'Acesso negado: apenas unidades aerotáticas vinculadas ao POP podem gerenciar pontos táticos aéreos.'
        });
      }

      const validTypes = new Set([
        'POUSO_EMERGENCIA',
        'EMBARQUE_FERIDOS',
        'EXTRACAO_EMERGENCIA',
        'HOSPITAL_APOIO',
        'VETERINARIA_APOIO',
        'PERNOITE_AERONAVE',
        'PONTO_OPERACIONAL'
      ]);
      const cleanPoints = (Array.isArray(b.pontosTaticosAereo) ? b.pontosTaticosAereo : [])
        .filter((p: any) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)))
        .map((p: any) => ({
          id: String(p.id || `pt-aero-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`).trim(),
          tipo: validTypes.has(String(p.tipo)) ? String(p.tipo) : 'PONTO_OPERACIONAL',
          nome: String(p.nome || 'Ponto Tático').trim().slice(0, 160),
          endereco: String(p.endereco || '').trim().slice(0, 300),
          observacao: String(p.observacao || '').trim().slice(0, 300),
          lat: Number(Number(p.lat).toFixed(6)),
          lng: Number(Number(p.lng).toFixed(6)),
          criadoPorId: String(p.criadoPorId || actorCtx.userId || actor.id || '').trim(),
          criadoPorNome: String(p.criadoPorNome || actor.name || '').trim(),
          criadoEm: p.criadoEm || new Date().toISOString()
        }));

      const sanitizeLocalAereoList = (arr: any[], defaultTipo: string) =>
        arr
          .filter((x: any) => x && typeof x === 'object' && String(x.nome || '').trim())
          .map((x: any) => ({
            id: String(x.id || `air-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`).trim(),
            nome: String(x.nome || '').trim().slice(0, 180),
            tipo: String(x.tipo || defaultTipo).trim().slice(0, 40),
            endereco: String(x.endereco || '').trim().slice(0, 300),
            lat: Number.isFinite(Number(x.lat)) ? Number(Number(x.lat).toFixed(6)) : null,
            lng: Number.isFinite(Number(x.lng)) ? Number(Number(x.lng).toFixed(6)) : null,
            observacao: String(x.observacao || '').trim().slice(0, 300) || undefined,
            origem: x.origem === 'GOOGLE' ? 'GOOGLE' : 'MANUAL'
          }));

      const nextAeroportos = Array.isArray(b.aeroportosHeliportos)
        ? sanitizeLocalAereoList(b.aeroportosHeliportos, 'HELIPONTO')
        : existing.aeroportosHeliportos || [];
      const nextPernoiteAeronave = Array.isArray(b.pernoiteAeronave)
        ? sanitizeLocalAereoList(b.pernoiteAeronave, 'PERNOITE_AERONAVE')
        : existing.pernoiteAeronave || [];

      await pool.query(
        `UPDATE POPS_OPERACIONAIS
         SET PONTOS_TATICOS_AEREO_JSON = ?,
             AEROPORTOS_HELIPORTOS_JSON = ?,
             PERNOITE_AERONAVE_JSON = ?
         WHERE ID_POP = ?`,
        [
          JSON.stringify(cleanPoints),
          JSON.stringify(nextAeroportos),
          JSON.stringify(nextPernoiteAeronave),
          id
        ]
      );

      await insertAuditLog(
        'Operações',
        'Atualizar Pontos Táticos Aéreos (POP)',
        `Pontos táticos aéreos atualizados no POP ${existing.codigoUnico || existing.popReferenciaCodigo || id} (${cleanPoints.length} ponto(s))`,
        actor,
        req.ip
      );

      let parentRefPop: any = null;
      if (existing.tipoPop === 'APOIO' && (existing.popReferenciaId || existing.popReferenciaCodigo)) {
        const [pRows]: any = await pool.query(
          `SELECT * FROM POPS_OPERACIONAIS
           WHERE TIPO_POP = 'GERENCIA'
             AND (ID_POP = ? OR (CODIGO_UNICO IS NOT NULL AND ? IS NOT NULL AND UPPER(CODIGO_UNICO) = UPPER(?)))
           LIMIT 1`,
          [existing.popReferenciaId || '', existing.popReferenciaCodigo || null, existing.popReferenciaCodigo || null]
        );
        if (pRows && pRows[0]) parentRefPop = mapPopRow(pRows[0]);
      }

      const [refreshed]: any = await pool.query(
        'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
        [id]
      );
      return res.json(
        sanitizePopTargetsForViewer(
          mapPopRow(refreshed[0]),
          actorCtx.unitId,
          actorCtx.departmentId,
          actorCtx.userId,
          actorCtx.hasAircraft,
          actorCtx.isGeral,
          actorCtx.deptName,
          actorCtx.deptCode,
          actorCtx.isDeptAdminOrArmeiro,
          parentRefPop,
          {
            hasCanil: actorCtx.hasCanil,
            unitLat: actorCtx.unitLat,
            unitLng: actorCtx.unitLng,
            canManagePops: actorCtx.canManagePops,
            isCoordenadorOuSub: actorCtx.isCoordenadorOuSub,
            hasMultiUnitScope: actorCtx.hasMultiUnitScope
          }
        )
      );
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao salvar pontos táticos aéreos.' });
    }
  });

  apiRouter.get('/pops/:id/encerramento-resumo', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensurePopTables(pool);

      const { id } = req.params;
      const [rows]: any = await pool.query(
        'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
        [id]
      );
      if (!rows || rows.length === 0) {
        return res.status(404).json({ error: 'POP não encontrado.' });
      }
      const existingPop = mapPopRow(rows[0]);
      if (existingPop.tipoPop !== 'GERENCIA') {
        return res.status(400).json({ error: 'A consolidação sistêmica de encerramento é exclusiva do POP de Gerência.' });
      }

      const actorCtx = await resolvePopActorContext(pool, {
        userId: String(req.query.userId || '').trim(),
        unitId: String(req.query.unitId || '').trim(),
        departmentId: String(req.query.departmentId || '').trim(),
        role: String(req.query.role || '').trim()
      });

      const isFullPower = isUserFullPowerManagerOnPop(existingPop, actorCtx, null);
      const isOriginManager =
        Boolean(actorCtx.unitId && actorCtx.unitId === existingPop.unidadeCriadoraId) &&
        (actorCtx.canManagePops || existingPop.criadorId === actorCtx.userId);
      if (!isFullPower && !isOriginManager) {
        return res.status(403).json({
          error: 'Acesso negado: somente a unidade gerenciadora ou gestores designados podem consolidar e encerrar este POP.'
        });
      }

      const [openApoios]: any = await pool.query(
        `SELECT ID_POP, UNIDADE_CRIADORA_NOME, TITULO_POP
         FROM POPS_OPERACIONAIS
         WHERE TIPO_POP = 'APOIO'
           AND STATUS_POP = 'ABERTO'
           AND (POP_REFERENCIA_ID = ? OR (POP_REFERENCIA_CODIGO IS NOT NULL AND ? IS NOT NULL AND UPPER(POP_REFERENCIA_CODIGO) = UPPER(?)))`,
        [existingPop.id, existingPop.codigoUnico || null, existingPop.codigoUnico || null]
      );
      const pendingSupportUnits = (openApoios || []).map((r: any) =>
        String(r.UNIDADE_CRIADORA_NOME || r.TITULO_POP || r.ID_POP)
      );
      const resumoSugerido =
        existingPop.resumoEncerramento || (await computePopEncerramentoResumo(pool, existingPop));

      return res.json({
        pop: existingPop,
        canClose: pendingSupportUnits.length === 0,
        pendingSupportCount: pendingSupportUnits.length,
        pendingSupportUnits,
        resumoSugerido
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao calcular resumo sistêmico de encerramento.' });
    }
  });

  apiRouter.post('/pops/:id/encerrar', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensurePopTables(pool);

      const { id } = req.params;
      const actor = req.body?.actor || {};
      const [rows]: any = await pool.query(
        'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
        [id]
      );
      if (!rows || rows.length === 0) {
        return res.status(404).json({ error: 'POP não encontrado.' });
      }
      const existingPop = mapPopRow(rows[0]);

      const actorCtx = await resolvePopActorContext(pool, {
        userId: actor.id,
        unitId: actor.unitId,
        departmentId: actor.departmentId,
        role: actor.activeRole || actor.role,
        roles: Array.isArray(actor.roles) ? actor.roles : undefined
      });

      // Departamento/unidade de apoio NÃO pode encerrar POP de Gerência gerado por outra unidade (exceto gestores plenos)
      if (existingPop.tipoPop === 'GERENCIA') {
        const isFullPower = isUserFullPowerManagerOnPop(existingPop, actorCtx, null);
        if (!isFullPower && actorCtx.unitId !== existingPop.unidadeCriadoraId) {
          return res.status(403).json({
            error:
              'Acesso negado: apenas a unidade criadora ou gestores designados podem encerrar este POP de Gerência. Utilize a opção "Criar POP de Apoio".'
          });
        }

        // Regra estrita: NÃO é possível encerrar POP de Gerência antes de encerrar todos os POPs de Apoio vinculados
        const [openApoios]: any = await pool.query(
          `SELECT ID_POP, UNIDADE_CRIADORA_NOME, TITULO_POP
           FROM POPS_OPERACIONAIS
           WHERE TIPO_POP = 'APOIO'
             AND STATUS_POP = 'ABERTO'
             AND (POP_REFERENCIA_ID = ? OR (POP_REFERENCIA_CODIGO IS NOT NULL AND ? IS NOT NULL AND UPPER(POP_REFERENCIA_CODIGO) = UPPER(?)))`,
          [existingPop.id, existingPop.codigoUnico || null, existingPop.codigoUnico || null]
        );
        if (openApoios && openApoios.length > 0) {
          const pendingNames = openApoios
            .map((r: any) => String(r.UNIDADE_CRIADORA_NOME || r.TITULO_POP || r.ID_POP))
            .join(', ');
          return res.status(400).json({
            error: `Não é possível encerrar este POP de Gerência antes de encerrar todos os POPs de Apoio vinculados (${openApoios.length} pendente(s): ${pendingNames}).`,
            pendingSupportCount: openApoios.length,
            pendingSupportUnits: openApoios.map((r: any) => String(r.UNIDADE_CRIADORA_NOME || r.ID_POP))
          });
        }

        const rawSinopse = String(
          req.body?.sinopseEncerramento ?? req.body?.resumoEncerramento?.sinopse ?? ''
        ).trim();
        if (!rawSinopse) {
          return res.status(400).json({
            error: 'Informe a sinopse de encerramento da operação (máximo de 200 caracteres).'
          });
        }
        if (rawSinopse.length > 200) {
          return res.status(400).json({
            error: `A sinopse de encerramento ultrapassou o limite de 200 caracteres (${rawSinopse.length}/200).`
          });
        }

        const baselineResumo = await computePopEncerramentoResumo(pool, existingPop);
        const finalResumo = mergeClosingSummary(baselineResumo, req.body?.resumoEncerramento, rawSinopse);

        await pool.query(
          `UPDATE POPS_OPERACIONAIS
           SET STATUS_POP = 'ENCERRADO',
               OPERACAO_CONCLUIDA = 1,
               SINOPSE_ENCERRAMENTO = ?,
               RESUMO_ENCERRAMENTO_JSON = ?,
               ENCERRADO_EM = CURRENT_TIMESTAMP,
               ENCERRADO_POR_ID = ?,
               ENCERRADO_POR_NOME = ?
           WHERE ID_POP = ?`,
          [
            rawSinopse,
            JSON.stringify(finalResumo),
            String(actor.id || '').trim() || null,
            String(actor.name || '').trim() || null,
            id
          ]
        );
      } else {
        let parentRefPopForClose: any = null;
        if (existingPop.popReferenciaId || existingPop.popReferenciaCodigo) {
          const [pRows]: any = await pool.query(
            `SELECT * FROM POPS_OPERACIONAIS
             WHERE TIPO_POP = 'GERENCIA'
               AND (ID_POP = ? OR (CODIGO_UNICO IS NOT NULL AND ? IS NOT NULL AND UPPER(CODIGO_UNICO) = UPPER(?)))
             LIMIT 1`,
            [
              existingPop.popReferenciaId || '',
              existingPop.popReferenciaCodigo || null,
              existingPop.popReferenciaCodigo || null
            ]
          );
          if (pRows && pRows[0]) parentRefPopForClose = mapPopRow(pRows[0]);
        }
        const isFullPowerClose = isUserFullPowerManagerOnPop(existingPop, actorCtx, parentRefPopForClose);
        const isAuthorizedCloseMgr =
          isFullPowerClose ||
          Boolean(actorCtx.userId && actorCtx.userId === existingPop.criadorId) ||
          Boolean(
            existingPop.departamentoCriadorId &&
              existingPop.departamentoCriadorId === actorCtx.departmentId &&
              actorCtx.canManagePops &&
              isActorDepartmentWidePopManager(actorCtx)
          ) ||
          Boolean(
            actorCtx.hasCanil &&
              actorCtx.unitId &&
              actorCtx.unitId === existingPop.unidadeCriadoraId &&
              (actorCtx.isCoordenadorOuSub || actorCtx.canManagePops)
          );
        const closeLink = getPopLinkStatus(
          existingPop,
          actorCtx.unitId,
          actorCtx.departmentId,
          actorCtx.deptName,
          actorCtx.deptCode
        );
        const isOwnerUnit = Boolean(actorCtx.unitId && actorCtx.unitId === existingPop.unidadeCriadoraId);
        const closeLockUnitId = actorCtx.unitId || String(existingPop.unidadeCriadoraId || '').trim();
        const teamAlreadyDesignated = hasNamedMembersInPop(existingPop, closeLockUnitId);
        const isInDesignatedTeam = isUserInDesignatedTeamOnPop(existingPop, actorCtx.userId);

        if (!isAuthorizedCloseMgr) {
          if (teamAlreadyDesignated) {
            if (!isInDesignatedTeam) {
              return res.status(403).json({
                error:
                  'A equipe deste POP de Apoio já foi designada. Somente os integrantes da equipe designada ou gestores autorizados podem encerrar ou movimentar este POP.'
              });
            }
          } else if (!isOwnerUnit && !closeLink.unitLinked) {
            return res.status(403).json({
              error:
                'Acesso negado: apenas usuários da unidade vinculada ou gestores autorizados podem encerrar este POP de Apoio.'
            });
          }
        }

        await pool.query(
          `UPDATE POPS_OPERACIONAIS
           SET STATUS_POP = 'ENCERRADO',
               OPERACAO_CONCLUIDA = 1,
               ENCERRADO_EM = CURRENT_TIMESTAMP,
               ENCERRADO_POR_ID = ?,
               ENCERRADO_POR_NOME = ?
           WHERE ID_POP = ?`,
          [String(actor.id || '').trim() || null, String(actor.name || '').trim() || null, id]
        );
      }

      // Se era um POP de Apoio, verificar se todos os POPs de Apoio do POP de Gerência foram encerrados
      // Quando todos forem encerrados, sinaliza OPERACAO_CONCLUIDA = 1 no POP de Gerência para o gestor finalizá-lo com a sinopse (<= 200 chars)
      let allSupportsClosed = false;
      if (existingPop.tipoPop === 'APOIO' && (existingPop.popReferenciaId || existingPop.popReferenciaCodigo)) {
        const [parentRows]: any = await pool.query(
          `SELECT * FROM POPS_OPERACIONAIS
           WHERE TIPO_POP = 'GERENCIA'
             AND (ID_POP = ? OR (CODIGO_UNICO IS NOT NULL AND ? IS NOT NULL AND UPPER(CODIGO_UNICO) = UPPER(?)))
           LIMIT 1`,
          [existingPop.popReferenciaId || '', existingPop.popReferenciaCodigo || null, existingPop.popReferenciaCodigo || null]
        );
        if (parentRows && parentRows[0]) {
          const parentPop = mapPopRow(parentRows[0]);
          if (parentPop.status === 'ABERTO') {
            const [remaining]: any = await pool.query(
              `SELECT COUNT(*) AS cnt FROM POPS_OPERACIONAIS
               WHERE TIPO_POP = 'APOIO' AND STATUS_POP = 'ABERTO'
                 AND (POP_REFERENCIA_ID = ? OR (POP_REFERENCIA_CODIGO IS NOT NULL AND ? IS NOT NULL AND UPPER(POP_REFERENCIA_CODIGO) = UPPER(?)))`,
              [parentPop.id, parentPop.codigoUnico || null, parentPop.codigoUnico || null]
            );
            if (Number(remaining?.[0]?.cnt || 0) === 0) {
              await pool.query(
                `UPDATE POPS_OPERACIONAIS
                 SET OPERACAO_CONCLUIDA = 1
                 WHERE ID_POP = ?`,
                [parentPop.id]
              );
              allSupportsClosed = true;
            }
          }
        }
      }

      const [updated]: any = await pool.query(
        'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
        [id]
      );
      const pop = mapPopRow(updated[0]);
      const parentGerenciaClosed = false;

      await insertAuditLog(
        'Operações',
        'Encerrar POP',
        `POP ${pop.codigoUnico || pop.id} encerrado${allSupportsClosed ? ' (todos os POPs de apoio encerrados; Gerência liberada para fechamento)' : ''}`,
        actor,
        req.ip
      );

      return res.json({ ...pop, parentGerenciaClosed, allSupportsClosed });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao encerrar POP.' });
    }
  });

  apiRouter.post('/pops/:id/vincular-relatorio', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensurePopTables(pool);

      const { id } = req.params;
      const relatorioOperacaoId = String(req.body?.relatorioOperacaoId || '').trim();
      const relatorioOperacaoTipo = String(req.body?.relatorioOperacaoTipo || 'POLICIAL').trim().toUpperCase();

      if (!relatorioOperacaoId) {
        return res.status(400).json({ error: 'ID do relatório de operação é obrigatório.' });
      }

      await pool.query(
        `UPDATE POPS_OPERACIONAIS
         SET RELATORIO_OPERACAO_ID = ?, RELATORIO_OPERACAO_TIPO = ?
         WHERE ID_POP = ?`,
        [relatorioOperacaoId, relatorioOperacaoTipo, id]
      );

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao vincular relatório ao POP.' });
    }
  });

  apiRouter.delete('/pops/:id', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensurePopTables(pool);

      const { id } = req.params;
      const actor = req.body?.actor || {};

      const [rows]: any = await pool.query(
        'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
        [id]
      );
      if (!rows || rows.length === 0) {
        return res.status(404).json({ error: 'POP não encontrado.' });
      }
      const pop = mapPopRow(rows[0]);
      const actorCtx = await resolvePopActorContext(pool, {
        userId: actor.id,
        unitId: actor.unitId,
        departmentId: actor.departmentId,
        role: actor.activeRole || actor.role,
        roles: Array.isArray(actor.roles) ? actor.roles : undefined
      });

      if (pop.status === 'ENCERRADO' && !actorCtx.isGeral) {
        return res.status(400).json({ error: 'Não é possível excluir um POP já encerrado.' });
      }

      let parentGerencia: any = null;
      if (pop.tipoPop === 'APOIO' && (pop.popReferenciaId || pop.popReferenciaCodigo)) {
        const [pRows]: any = await pool.query(
          `SELECT * FROM POPS_OPERACIONAIS
           WHERE TIPO_POP = 'GERENCIA'
             AND (ID_POP = ? OR (CODIGO_UNICO IS NOT NULL AND ? IS NOT NULL AND UPPER(CODIGO_UNICO) = UPPER(?)))
           LIMIT 1`,
          [pop.popReferenciaId || '', pop.popReferenciaCodigo || null, pop.popReferenciaCodigo || null]
        );
        if (pRows && pRows[0]) parentGerencia = mapPopRow(pRows[0]);
      }

      const isFullPower = isUserFullPowerManagerOnPop(pop, actorCtx, parentGerencia);
      const isDeptManagerOfSupport =
        pop.tipoPop === 'APOIO' &&
        actorCtx.canManagePops &&
        matchesDepartmentRef(
          pop.departamentoCriadorId,
          pop.departamentoCriadorNome,
          actorCtx.departmentId,
          actorCtx.deptName,
          actorCtx.deptCode
        );
      const isOwner =
        isFullPower ||
        (actorCtx.userId && pop.criadorId === actorCtx.userId) ||
        isDeptManagerOfSupport ||
        (pop.tipoPop === 'GERENCIA' && actorCtx.canManagePops && actorCtx.unitId === pop.unidadeCriadoraId);

      if (!isOwner) {
        return res.status(403).json({
          error: 'Acesso negado: você não possui permissão para excluir este POP.'
        });
      }

      await pool.query('DELETE FROM POPS_OPERACIONAIS WHERE ID_POP = ?', [id]);
      await insertAuditLog(
        'Relatórios',
        'Excluir POP',
        `POP ${pop.codigoUnico || pop.id} excluído`,
        actor,
        req.ip
      );
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao excluir POP.' });
    }
  });

  // ============================================================================
  // VISÃO CONSOLIDADA POR DEPARTAMENTO (EXCLUSIVO INSPETOR / GERENCIAR POPs / GESTORES PLENOS)
  // Agrupa todos os POPs de Apoio do departamento vinculados ao POP de Gerência,
  // separados por unidade de forma clara e organizada.
  // ============================================================================
  apiRouter.get('/pops/:id/consolidado', async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      await ensurePopTables(pool);

      const { id } = req.params;
      const actorCtx = await resolvePopActorContext(pool, {
        userId: String(req.query.userId || '').trim(),
        unitId: String(req.query.unitId || '').trim(),
        departmentId: String(req.query.departmentId || '').trim(),
        role: String(req.query.role || '').trim()
      });

      const [rows]: any = await pool.query(
        'SELECT * FROM POPS_OPERACIONAIS WHERE ID_POP = ? LIMIT 1',
        [id]
      );
      if (!rows || rows.length === 0) {
        return res.status(404).json({ error: 'POP não encontrado.' });
      }
      const targetPop = mapPopRow(rows[0]);

      let gerenciaPop: any = targetPop;
      if (targetPop.tipoPop === 'APOIO') {
        if (targetPop.popReferenciaId || targetPop.popReferenciaCodigo) {
          const [gRows]: any = await pool.query(
            `SELECT * FROM POPS_OPERACIONAIS
             WHERE TIPO_POP = 'GERENCIA'
               AND (ID_POP = ? OR (CODIGO_UNICO IS NOT NULL AND ? IS NOT NULL AND UPPER(CODIGO_UNICO) = UPPER(?)))
             LIMIT 1`,
            [
              targetPop.popReferenciaId || '',
              targetPop.popReferenciaCodigo || null,
              targetPop.popReferenciaCodigo || null
            ]
          );
          if (gRows && gRows[0]) {
            gerenciaPop = mapPopRow(gRows[0]);
          }
        }
      }

      const isFullPower = isUserFullPowerManagerOnPop(gerenciaPop, actorCtx, null);
      const gerenciaLink = getPopLinkStatus(
        gerenciaPop,
        actorCtx.unitId,
        actorCtx.departmentId,
        actorCtx.deptName,
        actorCtx.deptCode
      );
      const isDeptLinkedManager =
        actorCtx.canManagePops &&
        (gerenciaLink.departmentLinked ||
          gerenciaLink.unitLinked ||
          (targetPop.tipoPop === 'APOIO' &&
            matchesDepartmentRef(
              targetPop.departamentoCriadorId,
              targetPop.departamentoCriadorNome,
              actorCtx.departmentId,
              actorCtx.deptName,
              actorCtx.deptCode
            )));

      if (!isFullPower && !isDeptLinkedManager) {
        return res.status(403).json({
          error:
            'Acesso restrito: somente Inspetores, usuários com permissão "Gerenciar POPs" do departamento vinculado ou gestores plenos do POP de Gerência podem visualizar o consolidado de unidades.'
        });
      }

      const [apoioRows]: any = await pool.query(
        `SELECT * FROM POPS_OPERACIONAIS
         WHERE TIPO_POP = 'APOIO'
           AND (POP_REFERENCIA_ID = ? OR (POP_REFERENCIA_CODIGO IS NOT NULL AND ? IS NOT NULL AND UPPER(POP_REFERENCIA_CODIGO) = UPPER(?)))
         ORDER BY UNIDADE_CRIADORA_NOME ASC, DATA_CRIACAO ASC`,
        [gerenciaPop.id, gerenciaPop.codigoUnico || null, gerenciaPop.codigoUnico || null]
      );

      const allChildApoios = (apoioRows || []).map(mapPopRow).map((p: any) => ({
        ...p,
        autoridadeResponsavel: gerenciaPop.autoridadeResponsavel || p.autoridadeResponsavel || null,
        gestoresAuxiliares:
          Array.isArray(gerenciaPop.gestoresAuxiliares) && gerenciaPop.gestoresAuxiliares.length > 0
            ? gerenciaPop.gestoresAuxiliares
            : p.gestoresAuxiliares || [],
        dataBriefing: gerenciaPop.dataBriefing || p.dataBriefing,
        horaBriefing: gerenciaPop.horaBriefing || p.horaBriefing,
        cidadeBriefing: gerenciaPop.cidadeBriefing || p.cidadeBriefing,
        estadoBriefing: gerenciaPop.estadoBriefing || p.estadoBriefing,
        enderecoBriefing: gerenciaPop.enderecoBriefing || p.enderecoBriefing,
        briefingLat: gerenciaPop.briefingLat ?? p.briefingLat,
        briefingLng: gerenciaPop.briefingLng ?? p.briefingLng,
        cidadesOperacao:
          Array.isArray(gerenciaPop.cidadesOperacao) && gerenciaPop.cidadesOperacao.length > 0
            ? gerenciaPop.cidadesOperacao
            : p.cidadesOperacao || [],
        hospitais:
          Array.isArray(gerenciaPop.hospitais) && gerenciaPop.hospitais.length > 0
            ? gerenciaPop.hospitais
            : p.hospitais || [],
        clinicasVeterinarias:
          Array.isArray(gerenciaPop.clinicasVeterinarias) && gerenciaPop.clinicasVeterinarias.length > 0
            ? gerenciaPop.clinicasVeterinarias
            : p.clinicasVeterinarias || [],
        contatoLogistica: p.contatoLogistica || gerenciaPop.contatoLogistica || null,
        locaisEncerramento:
          Array.isArray(p.locaisEncerramento) && p.locaisEncerramento.length > 0
            ? p.locaisEncerramento
            : Array.isArray(gerenciaPop.locaisEncerramento)
            ? gerenciaPop.locaisEncerramento
            : [],
        alvos: mergeReferenceIntelIntoSupportAlvos(p.alvos || [], gerenciaPop.alvos || [])
      }));

      const scope: 'ALL_DEPARTMENTS' | 'DEPARTMENT' = isFullPower ? 'ALL_DEPARTMENTS' : 'DEPARTMENT';
      const scopedApoios = isFullPower
        ? allChildApoios
        : allChildApoios.filter((a: any) =>
            matchesDepartmentRef(
              a.departamentoCriadorId,
              a.departamentoCriadorNome,
              actorCtx.departmentId,
              actorCtx.deptName,
              actorCtx.deptCode
            )
          );

      const consolidatedGerencia = consolidateSupportTeamsIntoGerenciaPop(gerenciaPop, scopedApoios);
      const sanitizedGerencia = sanitizePopTargetsForViewer(
        consolidatedGerencia,
        actorCtx.unitId,
        actorCtx.departmentId,
        actorCtx.userId,
        actorCtx.hasAircraft,
        actorCtx.isGeral,
        actorCtx.deptName,
        actorCtx.deptCode,
        actorCtx.isDeptAdminOrArmeiro,
        null,
        {
          hasCanil: actorCtx.hasCanil,
          unitLat: actorCtx.unitLat,
          unitLng: actorCtx.unitLng,
          canManagePops: actorCtx.canManagePops,
          isCoordenadorOuSub: actorCtx.isCoordenadorOuSub,
          hasMultiUnitScope: actorCtx.hasMultiUnitScope
        }
      );

      const sanitizedApoios = scopedApoios.map((ap: any) =>
        sanitizePopTargetsForViewer(
          ap,
          actorCtx.unitId,
          actorCtx.departmentId,
          actorCtx.userId,
          actorCtx.hasAircraft,
          actorCtx.isGeral,
          actorCtx.deptName,
          actorCtx.deptCode,
          actorCtx.isDeptAdminOrArmeiro,
          gerenciaPop,
          {
            hasCanil: actorCtx.hasCanil,
            unitLat: actorCtx.unitLat,
            unitLng: actorCtx.unitLng,
            canManagePops: actorCtx.canManagePops,
            isCoordenadorOuSub: actorCtx.isCoordenadorOuSub,
            hasMultiUnitScope: actorCtx.hasMultiUnitScope
          }
        )
      );

      // Agrupa por unidade criadora de forma clara e fácil de entender
      const unitMap = new Map<
        string,
        { unitId: string; unitName: string; departmentId: string; departmentName: string; pops: any[] }
      >();
      for (const ap of sanitizedApoios) {
        const uid = String(ap.unidadeCriadoraId || ap.id);
        if (!unitMap.has(uid)) {
          unitMap.set(uid, {
            unitId: uid,
            unitName: ap.unidadeCriadoraNome || 'Unidade',
            departmentId: ap.departamentoCriadorId || '',
            departmentName: ap.departamentoCriadorNome || '',
            pops: []
          });
        }
        unitMap.get(uid)!.pops.push(ap);
      }

      return res.json({
        scope,
        departmentId: scope === 'DEPARTMENT' ? actorCtx.departmentId : null,
        departmentName: scope === 'DEPARTMENT' ? actorCtx.deptName || null : null,
        gerenciaPop: sanitizedGerencia,
        apoiosPorUnidade: Array.from(unitMap.values()),
        totalApoios: sanitizedApoios.length,
        totalApoiosAbertos: sanitizedApoios.filter((a: any) => a.status === 'ABERTO').length,
        totalApoiosEncerrados: sanitizedApoios.filter((a: any) => a.status === 'ENCERRADO').length
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao carregar POP consolidado do departamento.' });
    }
  });
}
