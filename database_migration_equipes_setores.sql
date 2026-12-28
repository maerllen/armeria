-- ============================================================================
-- MIGRAÇÃO: EQUIPES E SETORES (HIERARQUIA DE SETOR -> EQUIPES NA UNIDADE)
-- Compatível com MySQL 8+ (idempotente)
-- ============================================================================

SET @col_tipo_exists := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'EQUIPES_UNIDADE'
    AND COLUMN_NAME = 'TIPO_CADASTRO'
);

SET @sql_add_tipo := IF(
  @col_tipo_exists = 0,
  "ALTER TABLE `EQUIPES_UNIDADE` ADD COLUMN `TIPO_CADASTRO` VARCHAR(20) NOT NULL DEFAULT 'EQUIPE' AFTER `NOME_EQUIPE`",
  'SELECT 1'
);
PREPARE stmt_add_tipo FROM @sql_add_tipo;
EXECUTE stmt_add_tipo;
DEALLOCATE PREPARE stmt_add_tipo;

SET @col_setor_pai_exists := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'EQUIPES_UNIDADE'
    AND COLUMN_NAME = 'SETOR_PAI_ID'
);

SET @sql_add_setor_pai := IF(
  @col_setor_pai_exists = 0,
  'ALTER TABLE `EQUIPES_UNIDADE` ADD COLUMN `SETOR_PAI_ID` VARCHAR(64) DEFAULT NULL AFTER `TIPO_CADASTRO`',
  'SELECT 1'
);
PREPARE stmt_add_setor_pai FROM @sql_add_setor_pai;
EXECUTE stmt_add_setor_pai;
DEALLOCATE PREPARE stmt_add_setor_pai;

SET @idx_setor_pai_exists := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'EQUIPES_UNIDADE'
    AND INDEX_NAME = 'idx_equipe_setor_pai'
);

SET @sql_add_idx_setor_pai := IF(
  @idx_setor_pai_exists = 0,
  'ALTER TABLE `EQUIPES_UNIDADE` ADD KEY `idx_equipe_setor_pai` (`SETOR_PAI_ID`)',
  'SELECT 1'
);
PREPARE stmt_add_idx_setor_pai FROM @sql_add_idx_setor_pai;
EXECUTE stmt_add_idx_setor_pai;
DEALLOCATE PREPARE stmt_add_idx_setor_pai;

UPDATE `EQUIPES_UNIDADE`
SET `TIPO_CADASTRO` = 'EQUIPE'
WHERE `TIPO_CADASTRO` IS NULL OR `TIPO_CADASTRO` NOT IN ('EQUIPE', 'SETOR');
