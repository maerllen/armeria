-- Migration: Suporte a binômios (duplas de plantão) em escalas patrimoniais individuais
-- Idempotente: só adiciona a coluna caso ela ainda não exista em PLANTAO_ESCALAS.

SET @col_exists := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'PLANTAO_ESCALAS'
    AND COLUMN_NAME = 'BINOMIOS_JSON'
);

SET @sql := IF(
  @col_exists = 0,
  'ALTER TABLE `PLANTAO_ESCALAS` ADD COLUMN `BINOMIOS_JSON` LONGTEXT DEFAULT NULL AFTER `SUBSTITUTO_USER_ID`',
  'SELECT "Coluna BINOMIOS_JSON já existe em PLANTAO_ESCALAS" AS status'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
