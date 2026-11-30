-- ============================================================================
-- MIGRAÇÃO SQL — PLANOS DE AULA CFTP, CATÁLOGO DE ARMAS E VÍNCULO NO CFTP
-- Sistema ARMARIA / Polícia Civil de Minas Gerais (ACADEPOL)
-- Compatível com MariaDB 10.4+ / 11.x (Hostinger) e MySQL 8.0+ (UTF8MB4)
-- Seguro para reaplicação (idempotente — não apaga dados existentes)
-- ============================================================================
-- Alterações incluídas:
-- 1. Tabela PLANOS_AULA:
--    - Garante a existência da tabela completa.
--    - Adiciona MATERIA_PLANOS_AULA (MEAF, TAP, DP).
--    - Amplia CARREIRA_PLANOS_AULA para TEXT NOT NULL (suporte a múltiplas carreiras).
--    - Adiciona CARREIRAS_PLANOS_AULA (JSON com lista de carreiras selecionadas).
--    - Adiciona DATA_VIGENTE_PLANOS_AULA (VARCHAR(10), armazena Ano Vigente AAAA).
--    - Adiciona CRIADO_POR_ID e CRIADO_POR_NOME para autoria/auditoria.
--    - Garante DADOS_AULAS_PLANOS_AULA como JSON/LONGTEXT comportando, em cada aula:
--        * name (Nome da Aula)
--        * title (Título da Aula)
--        * description (Descrição da Aula, até 600 caracteres)
--        * environment ('SALA_DE_AULA' | 'ESTANDE')
--        * rangeActivityType ('MANEJO' | 'TIRO')
--        * weapons[] (múltiplas armas da unidade Academia de Polícia Civil, MEAF)
--        * shotsPerStudent / instructorShots (tiros por aluno e professor)
-- 2. Tabela PLANOS_AULA_CFTP_ARMAS:
--    - Catálogo auxiliar de armas (Tipo de Arma, Calibre, Modelo) cadastradas
--      diretamente no formulário de Plano de Aula CFTP.
-- 3. Tabela CURSOS_ACADEMIA:
--    - Adiciona PLANO_AULA_ID_CURSOS_ACADEMIA e PLANO_AULA_NOME_CURSOS_ACADEMIA
--      para vincular o Plano de Aula obrigatório a cada curso CFTP.
-- 4. Normalização retroativa segura dos registros já existentes.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Garantir tabela PLANOS_AULA e colunas necessárias
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `PLANOS_AULA` (
  `ID_PLANOS_AULA` VARCHAR(64) NOT NULL,
  `NOME_PLANOS_AULA` VARCHAR(255) NOT NULL,
  `MATERIA_PLANOS_AULA` VARCHAR(32) NOT NULL DEFAULT 'MEAF',
  `CARREIRA_PLANOS_AULA` TEXT NOT NULL,
  `CARREIRAS_PLANOS_AULA` JSON DEFAULT NULL,
  `ANO_PLANOS_AULA` INT NOT NULL,
  `DATA_VIGENTE_PLANOS_AULA` VARCHAR(10) DEFAULT NULL,
  `TIPO_PLANOS_AULA` VARCHAR(64) NOT NULL,
  `CODIGO_TURMA_PLANOS_AULA` VARCHAR(64) DEFAULT NULL,
  `QUANTIDADE_AULAS_PLANOS_AULA` INT NOT NULL DEFAULT 1,
  `DADOS_AULAS_PLANOS_AULA` JSON NOT NULL,
  `DEPARTAMENTO_ID_PLANOS_AULA` VARCHAR(64) DEFAULT NULL,
  `UNIDADE_ID_PLANOS_AULA` VARCHAR(64) DEFAULT NULL,
  `CRIADO_POR_ID` VARCHAR(64) DEFAULT NULL,
  `CRIADO_POR_NOME` VARCHAR(255) DEFAULT NULL,
  `DATA_CRIACAO_PLANOS_AULA` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`ID_PLANOS_AULA`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1.1 MATERIA_PLANOS_AULA
SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'PLANOS_AULA'
     AND COLUMN_NAME = 'MATERIA_PLANOS_AULA'
);
SET @sql_stmt := IF(
  @col_exists = 0,
  "ALTER TABLE `PLANOS_AULA` ADD COLUMN `MATERIA_PLANOS_AULA` VARCHAR(32) NOT NULL DEFAULT 'MEAF' AFTER `NOME_PLANOS_AULA`",
  'SELECT 1'
);
PREPARE stmt FROM @sql_stmt;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 1.2 Ampliar CARREIRA_PLANOS_AULA para TEXT NOT NULL (suporta múltiplas carreiras)
ALTER TABLE `PLANOS_AULA`
  MODIFY COLUMN `CARREIRA_PLANOS_AULA` TEXT NOT NULL;

-- 1.3 CARREIRAS_PLANOS_AULA (JSON)
SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'PLANOS_AULA'
     AND COLUMN_NAME = 'CARREIRAS_PLANOS_AULA'
);
SET @sql_stmt := IF(
  @col_exists = 0,
  'ALTER TABLE `PLANOS_AULA` ADD COLUMN `CARREIRAS_PLANOS_AULA` JSON DEFAULT NULL AFTER `CARREIRA_PLANOS_AULA`',
  'SELECT 1'
);
PREPARE stmt FROM @sql_stmt;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 1.4 DATA_VIGENTE_PLANOS_AULA (armazena Ano Vigente AAAA ou data legada)
SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'PLANOS_AULA'
     AND COLUMN_NAME = 'DATA_VIGENTE_PLANOS_AULA'
);
SET @sql_stmt := IF(
  @col_exists = 0,
  'ALTER TABLE `PLANOS_AULA` ADD COLUMN `DATA_VIGENTE_PLANOS_AULA` VARCHAR(10) DEFAULT NULL AFTER `ANO_PLANOS_AULA`',
  'SELECT 1'
);
PREPARE stmt FROM @sql_stmt;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 1.5 CRIADO_POR_ID
SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'PLANOS_AULA'
     AND COLUMN_NAME = 'CRIADO_POR_ID'
);
SET @sql_stmt := IF(
  @col_exists = 0,
  'ALTER TABLE `PLANOS_AULA` ADD COLUMN `CRIADO_POR_ID` VARCHAR(64) DEFAULT NULL AFTER `UNIDADE_ID_PLANOS_AULA`',
  'SELECT 1'
);
PREPARE stmt FROM @sql_stmt;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 1.6 CRIADO_POR_NOME
SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'PLANOS_AULA'
     AND COLUMN_NAME = 'CRIADO_POR_NOME'
);
SET @sql_stmt := IF(
  @col_exists = 0,
  'ALTER TABLE `PLANOS_AULA` ADD COLUMN `CRIADO_POR_NOME` VARCHAR(255) DEFAULT NULL AFTER `CRIADO_POR_ID`',
  'SELECT 1'
);
PREPARE stmt FROM @sql_stmt;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 1.7 Índice por Matéria em PLANOS_AULA
SET @idx_exists := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'PLANOS_AULA'
     AND INDEX_NAME = 'idx_planos_aula_materia'
);
SET @sql_stmt := IF(
  @idx_exists = 0,
  'ALTER TABLE `PLANOS_AULA` ADD INDEX `idx_planos_aula_materia` (`MATERIA_PLANOS_AULA`, `ANO_PLANOS_AULA`)',
  'SELECT 1'
);
PREPARE stmt FROM @sql_stmt;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ----------------------------------------------------------------------------
-- 2. Tabela PLANOS_AULA_CFTP_ARMAS (catálogo de armas do Plano de Aula CFTP)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `PLANOS_AULA_CFTP_ARMAS` (
  `ID_ARMA` VARCHAR(64) NOT NULL,
  `TIPO_ARMA` VARCHAR(80) NOT NULL,
  `CALIBRE` VARCHAR(80) NOT NULL,
  `MODELO` VARCHAR(120) NOT NULL,
  `CRIADO_POR_ID` VARCHAR(64) DEFAULT NULL,
  `CRIADO_POR_NOME` VARCHAR(255) DEFAULT NULL,
  `DATA_CRIACAO` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`ID_ARMA`),
  UNIQUE KEY `uq_plano_arma_spec` (`TIPO_ARMA`, `CALIBRE`, `MODELO`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. Colunas de vínculo do Plano de Aula na tabela CURSOS_ACADEMIA (CFTP)
-- ----------------------------------------------------------------------------
SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'CURSOS_ACADEMIA'
     AND COLUMN_NAME = 'PLANO_AULA_ID_CURSOS_ACADEMIA'
);
SET @sql_stmt := IF(
  @col_exists = 0,
  'ALTER TABLE `CURSOS_ACADEMIA` ADD COLUMN `PLANO_AULA_ID_CURSOS_ACADEMIA` VARCHAR(64) DEFAULT NULL AFTER `HORARIO_ARQUIVO_NOME_CURSOS_ACADEMIA`',
  'SELECT 1'
);
PREPARE stmt FROM @sql_stmt;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'CURSOS_ACADEMIA'
     AND COLUMN_NAME = 'PLANO_AULA_NOME_CURSOS_ACADEMIA'
);
SET @sql_stmt := IF(
  @col_exists = 0,
  'ALTER TABLE `CURSOS_ACADEMIA` ADD COLUMN `PLANO_AULA_NOME_CURSOS_ACADEMIA` VARCHAR(255) DEFAULT NULL AFTER `PLANO_AULA_ID_CURSOS_ACADEMIA`',
  'SELECT 1'
);
PREPARE stmt FROM @sql_stmt;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @idx_exists := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'CURSOS_ACADEMIA'
     AND INDEX_NAME = 'idx_cursos_academia_plano_aula'
);
SET @sql_stmt := IF(
  @idx_exists = 0,
  'ALTER TABLE `CURSOS_ACADEMIA` ADD INDEX `idx_cursos_academia_plano_aula` (`PLANO_AULA_ID_CURSOS_ACADEMIA`)',
  'SELECT 1'
);
PREPARE stmt FROM @sql_stmt;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ----------------------------------------------------------------------------
-- 4. Normalização retroativa segura dos registros existentes em PLANOS_AULA
-- ----------------------------------------------------------------------------
UPDATE `PLANOS_AULA`
   SET `MATERIA_PLANOS_AULA` = 'MEAF'
 WHERE `MATERIA_PLANOS_AULA` IS NULL OR TRIM(`MATERIA_PLANOS_AULA`) = '';

UPDATE `PLANOS_AULA`
   SET `DATA_VIGENTE_PLANOS_AULA` = LEFT(TRIM(`DATA_VIGENTE_PLANOS_AULA`), 4)
 WHERE `DATA_VIGENTE_PLANOS_AULA` IS NOT NULL
   AND LENGTH(TRIM(`DATA_VIGENTE_PLANOS_AULA`)) > 4
   AND LEFT(TRIM(`DATA_VIGENTE_PLANOS_AULA`), 4) REGEXP '^[0-9]{4}$';

UPDATE `PLANOS_AULA`
   SET `DATA_VIGENTE_PLANOS_AULA` = CAST(`ANO_PLANOS_AULA` AS CHAR(4))
 WHERE (`DATA_VIGENTE_PLANOS_AULA` IS NULL OR TRIM(`DATA_VIGENTE_PLANOS_AULA`) = '')
   AND `ANO_PLANOS_AULA` BETWEEN 1900 AND 2100;

UPDATE `PLANOS_AULA`
   SET `CARREIRAS_PLANOS_AULA` = JSON_ARRAY(TRIM(`CARREIRA_PLANOS_AULA`))
 WHERE `CARREIRAS_PLANOS_AULA` IS NULL
   AND `CARREIRA_PLANOS_AULA` IS NOT NULL
   AND TRIM(`CARREIRA_PLANOS_AULA`) <> ''
   AND INSTR(`CARREIRA_PLANOS_AULA`, ',') = 0;

-- ============================================================================
-- FIM DA MIGRAÇÃO SQL — PLANOS DE AULA CFTP
-- ============================================================================
