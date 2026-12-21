-- ============================================================================
-- MIGRAÇÃO v4 — POP OPERACIONAL (GERÊNCIA / APOIO / CANIL / AEROTÁTICO)
--               E SINOPSES DE OPERAÇÕES (POLICIAL, CAT E CANIL)
-- Script idempotente para MySQL 8+ (pode ser reexecutado com segurança)
-- ============================================================================

DELIMITER $$

DROP PROCEDURE IF EXISTS sp_add_col_if_missing_v4 $$
CREATE PROCEDURE sp_add_col_if_missing_v4(
  IN p_table VARCHAR(128),
  IN p_col VARCHAR(128),
  IN p_def VARCHAR(512)
)
BEGIN
  IF EXISTS (
    SELECT 1
    FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = p_table
  ) AND NOT EXISTS (
    SELECT 1
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = p_table
      AND COLUMN_NAME = p_col
  ) THEN
    SET @sql = CONCAT('ALTER TABLE `', p_table, '` ADD COLUMN `', p_col, '` ', p_def);
    PREPARE stmt FROM @sql;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;
  END IF;
END $$

-- ----------------------------------------------------------------------------
-- 1. POPS_OPERACIONAIS:
--    - Autoridade responsável pela operação (visível no início do briefing)
--    - Pernoite único ou separado por departamento (isolamento entre deptos)
--    - Emprego de unidade canina & Apoio aerotático (com liberação 24h vs voo+2h)
--    - Pernoite de aeronave e pontos táticos aéreos salvos no mapa
--    - Contatos logísticos adicionais do POP de Apoio (depto / unidade / alvo / chefe)
--    - Local de encerramento selecionado pelo POP de Apoio
-- ----------------------------------------------------------------------------
CALL sp_add_col_if_missing_v4('POPS_OPERACIONAIS', 'AUTORIDADE_RESPONSAVEL_JSON', 'LONGTEXT NULL') $$
CALL sp_add_col_if_missing_v4('POPS_OPERACIONAIS', 'PERNOITE_MODO', 'VARCHAR(30) NOT NULL DEFAULT ''UNICO''') $$
CALL sp_add_col_if_missing_v4('POPS_OPERACIONAIS', 'PERNOITE_POR_DEPARTAMENTO_JSON', 'LONGTEXT NULL') $$
CALL sp_add_col_if_missing_v4('POPS_OPERACIONAIS', 'EMPREGO_CANINO', 'TINYINT(1) NOT NULL DEFAULT 0') $$
CALL sp_add_col_if_missing_v4('POPS_OPERACIONAIS', 'APOIO_AEROTATICO', 'TINYINT(1) NOT NULL DEFAULT 0') $$
CALL sp_add_col_if_missing_v4('POPS_OPERACIONAIS', 'LIBERAR_COORDENADAS_AEREO_24H', 'TINYINT(1) NOT NULL DEFAULT 0') $$
CALL sp_add_col_if_missing_v4('POPS_OPERACIONAIS', 'PERNOITE_AERONAVE_JSON', 'LONGTEXT NULL') $$
CALL sp_add_col_if_missing_v4('POPS_OPERACIONAIS', 'PONTOS_TATICOS_AEREO_JSON', 'LONGTEXT NULL') $$
CALL sp_add_col_if_missing_v4('POPS_OPERACIONAIS', 'CONTATOS_LOGISTICA_APOIO_JSON', 'LONGTEXT NULL') $$
CALL sp_add_col_if_missing_v4('POPS_OPERACIONAIS', 'LOCAL_ENCERRAMENTO_SELECIONADO_ID', 'VARCHAR(100) NULL') $$

-- ----------------------------------------------------------------------------
-- 2. RELATORIOS_OPERACOES_POLICIAL / CAT / CANIL:
--    - Encerramento fora das unidades pré-definidas do POP (motivo até 300 chars)
--    - Alteração justificada de datas/horários em relação ao POP (motivo até 300 chars)
-- ----------------------------------------------------------------------------
CALL sp_add_col_if_missing_v4('RELATORIOS_OPERACOES_POLICIAL', 'LOCAL_ENCERRAMENTO_NAO_LISTADO', 'TINYINT(1) NOT NULL DEFAULT 0') $$
CALL sp_add_col_if_missing_v4('RELATORIOS_OPERACOES_POLICIAL', 'LOCAL_ENCERRAMENTO_MOTIVO_OUTRO', 'VARCHAR(300) NULL') $$
CALL sp_add_col_if_missing_v4('RELATORIOS_OPERACOES_POLICIAL', 'HORARIOS_DIFERENTES_POP', 'TINYINT(1) NOT NULL DEFAULT 0') $$
CALL sp_add_col_if_missing_v4('RELATORIOS_OPERACOES_POLICIAL', 'MOTIVO_ALTERACAO_HORARIOS_POP', 'VARCHAR(300) NULL') $$

CALL sp_add_col_if_missing_v4('RELATORIOS_OPERACOES_CAT', 'LOCAL_ENCERRAMENTO_NAO_LISTADO', 'TINYINT(1) NOT NULL DEFAULT 0') $$
CALL sp_add_col_if_missing_v4('RELATORIOS_OPERACOES_CAT', 'LOCAL_ENCERRAMENTO_MOTIVO_OUTRO', 'VARCHAR(300) NULL') $$
CALL sp_add_col_if_missing_v4('RELATORIOS_OPERACOES_CAT', 'HORARIOS_DIFERENTES_POP', 'TINYINT(1) NOT NULL DEFAULT 0') $$
CALL sp_add_col_if_missing_v4('RELATORIOS_OPERACOES_CAT', 'MOTIVO_ALTERACAO_HORARIOS_POP', 'VARCHAR(300) NULL') $$

CALL sp_add_col_if_missing_v4('RELATORIOS_OPERACOES_CANIL', 'LOCAL_ENCERRAMENTO_NAO_LISTADO', 'TINYINT(1) NOT NULL DEFAULT 0') $$
CALL sp_add_col_if_missing_v4('RELATORIOS_OPERACOES_CANIL', 'LOCAL_ENCERRAMENTO_MOTIVO_OUTRO', 'VARCHAR(300) NULL') $$
CALL sp_add_col_if_missing_v4('RELATORIOS_OPERACOES_CANIL', 'HORARIOS_DIFERENTES_POP', 'TINYINT(1) NOT NULL DEFAULT 0') $$
CALL sp_add_col_if_missing_v4('RELATORIOS_OPERACOES_CANIL', 'MOTIVO_ALTERACAO_HORARIOS_POP', 'VARCHAR(300) NULL') $$

DROP PROCEDURE IF EXISTS sp_add_col_if_missing_v4 $$
DELIMITER ;
