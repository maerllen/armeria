-- Migration: Adiciona o campo PERFIL_VIATURA em VIATURAS_UNIDADE
-- Valores permitidos: 'Caracterizada' ou 'Descaracterizada' (padrão: 'Caracterizada')
-- Script idempotente: pode ser executado com segurança mesmo se a coluna já existir.

SET @col_exists := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'VIATURAS_UNIDADE'
    AND COLUMN_NAME = 'PERFIL_VIATURA'
);

SET @sql_add := IF(
  @col_exists = 0,
  "ALTER TABLE `VIATURAS_UNIDADE` ADD COLUMN `PERFIL_VIATURA` VARCHAR(24) NOT NULL DEFAULT 'Caracterizada' AFTER `DESCRICAO_VIATURA`",
  "SELECT 'Coluna PERFIL_VIATURA já existe em VIATURAS_UNIDADE' AS status"
);

PREPARE stmt FROM @sql_add;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Garante que registros antigos/inválidos recebam o valor padrão
UPDATE `VIATURAS_UNIDADE`
SET `PERFIL_VIATURA` = 'Caracterizada'
WHERE `PERFIL_VIATURA` IS NULL
   OR `PERFIL_VIATURA` NOT IN ('Caracterizada', 'Descaracterizada');
