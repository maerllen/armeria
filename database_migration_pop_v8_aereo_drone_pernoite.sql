-- ============================================================================
-- MIGRATION POP v8: Sugestão de Cidade para Pernoite Aéreo
-- Idempotente — segura para execução repetida em MySQL 5.7+ / 8.0+
-- ============================================================================

SET @col_exists := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'POPS_OPERACIONAIS'
    AND COLUMN_NAME = 'CIDADE_SUGESTAO_PERNOITE_AEREO_JSON'
);

SET @sql := IF(
  @col_exists = 0,
  'ALTER TABLE POPS_OPERACIONAIS ADD COLUMN CIDADE_SUGESTAO_PERNOITE_AEREO_JSON JSON NULL AFTER PERNOITE_AERONAVE_JSON',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
