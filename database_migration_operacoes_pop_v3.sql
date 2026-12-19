-- ============================================================================
-- MIGRAÇÃO DE BANCO DE DADOS — FLUXO DE POP DE APOIO POR UNIDADES,
-- SIGILO PRÉ-BRIEFING (+30 MIN) E PRAZO DE 96H PARA CHEGADA NA BASE
-- Script MySQL idempotente (pode ser executado com segurança múltiplas vezes).
--
-- Observações sobre estruturas JSON já existentes:
--   * POPS_OPERACIONAIS.ALVOS_JSON já armazena as equipes por alvo (PopAlvoEquipe),
--     incluindo agora quantidadePoliciais, viaturas designadas pela unidade,
--     membros designados e metadados de designação.
--   * Os campos novos abaixo registram a auditoria do preenchimento da data/hora
--     de chegada na base em até 96 horas após salvar a sinopse e encerrar o POP.
-- ============================================================================

DELIMITER $$

DROP PROCEDURE IF EXISTS sp_add_col_if_not_exists_op_v3 $$
CREATE PROCEDURE sp_add_col_if_not_exists_op_v3(
  IN p_table VARCHAR(128),
  IN p_column VARCHAR(128),
  IN p_definition TEXT
)
BEGIN
  IF EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = p_table
  ) AND NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = p_table AND COLUMN_NAME = p_column
  ) THEN
    SET @sql_stmt = CONCAT('ALTER TABLE `', p_table, '` ADD COLUMN `', p_column, '` ', p_definition);
    PREPARE stmt FROM @sql_stmt;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;
  END IF;
END $$

-- ----------------------------------------------------------------------------
-- 1. RELATORIOS_OPERACOES_POLICIAL: Auditoria de chegada na base (prazo 96h)
-- ----------------------------------------------------------------------------
CALL sp_add_col_if_not_exists_op_v3('RELATORIOS_OPERACOES_POLICIAL', 'RETORNO_BASE_ATUALIZADO_EM', 'TIMESTAMP NULL DEFAULT NULL AFTER `HORA_RETORNO_BASE`') $$
CALL sp_add_col_if_not_exists_op_v3('RELATORIOS_OPERACOES_POLICIAL', 'RETORNO_BASE_ATUALIZADO_POR_ID', 'VARCHAR(64) DEFAULT NULL AFTER `RETORNO_BASE_ATUALIZADO_EM`') $$
CALL sp_add_col_if_not_exists_op_v3('RELATORIOS_OPERACOES_POLICIAL', 'RETORNO_BASE_ATUALIZADO_POR_NOME', 'VARCHAR(200) DEFAULT NULL AFTER `RETORNO_BASE_ATUALIZADO_POR_ID`') $$

-- ----------------------------------------------------------------------------
-- 2. RELATORIOS_OPERACOES_CAT: Auditoria de chegada na base (prazo 96h)
-- ----------------------------------------------------------------------------
CALL sp_add_col_if_not_exists_op_v3('RELATORIOS_OPERACOES_CAT', 'RETORNO_BASE_ATUALIZADO_EM', 'TIMESTAMP NULL DEFAULT NULL AFTER `HORA_RETORNO_BASE`') $$
CALL sp_add_col_if_not_exists_op_v3('RELATORIOS_OPERACOES_CAT', 'RETORNO_BASE_ATUALIZADO_POR_ID', 'VARCHAR(64) DEFAULT NULL AFTER `RETORNO_BASE_ATUALIZADO_EM`') $$
CALL sp_add_col_if_not_exists_op_v3('RELATORIOS_OPERACOES_CAT', 'RETORNO_BASE_ATUALIZADO_POR_NOME', 'VARCHAR(200) DEFAULT NULL AFTER `RETORNO_BASE_ATUALIZADO_POR_ID`') $$

-- ----------------------------------------------------------------------------
-- 3. RELATORIOS_OPERACOES_CANIL: Auditoria de chegada na base (prazo 96h)
-- ----------------------------------------------------------------------------
CALL sp_add_col_if_not_exists_op_v3('RELATORIOS_OPERACOES_CANIL', 'RETORNO_BASE_ATUALIZADO_EM', 'TIMESTAMP NULL DEFAULT NULL AFTER `HORA_RETORNO_BASE`') $$
CALL sp_add_col_if_not_exists_op_v3('RELATORIOS_OPERACOES_CANIL', 'RETORNO_BASE_ATUALIZADO_POR_ID', 'VARCHAR(64) DEFAULT NULL AFTER `RETORNO_BASE_ATUALIZADO_EM`') $$
CALL sp_add_col_if_not_exists_op_v3('RELATORIOS_OPERACOES_CANIL', 'RETORNO_BASE_ATUALIZADO_POR_NOME', 'VARCHAR(200) DEFAULT NULL AFTER `RETORNO_BASE_ATUALIZADO_POR_ID`') $$

DROP PROCEDURE IF EXISTS sp_add_col_if_not_exists_op_v3 $$

DELIMITER ;
