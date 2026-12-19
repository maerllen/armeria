-- ============================================================================
-- MIGRAÇÃO DE BANCO DE DADOS — MÓDULO OPERAÇÕES, POP V2 E ENDEREÇO DA UNIDADE
-- Script MySQL idempotente (pode ser executado com segurança múltiplas vezes).
-- ============================================================================

DELIMITER $$

DROP PROCEDURE IF EXISTS sp_add_col_if_not_exists_op_v2 $$
CREATE PROCEDURE sp_add_col_if_not_exists_op_v2(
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
-- 1. UNIDADES: Endereço completo e coordenadas da base para cálculo de distâncias
-- ----------------------------------------------------------------------------
CALL sp_add_col_if_not_exists_op_v2('UNIDADES', 'ENDERECO_UNIDADES', 'VARCHAR(400) DEFAULT NULL AFTER `SIGLA_UNIDADES`') $$
CALL sp_add_col_if_not_exists_op_v2('UNIDADES', 'LAT_UNIDADES', 'DOUBLE DEFAULT NULL AFTER `ESTADO_UNIDADES`') $$
CALL sp_add_col_if_not_exists_op_v2('UNIDADES', 'LNG_UNIDADES', 'DOUBLE DEFAULT NULL AFTER `LAT_UNIDADES`') $$

-- ----------------------------------------------------------------------------
-- 2. POPS_OPERACIONAIS: Locais de Encerramento, Contato para Logística e controle
--    de conclusão de operação para regra de encerramento Apoio -> Gerência
-- ----------------------------------------------------------------------------
CALL sp_add_col_if_not_exists_op_v2('POPS_OPERACIONAIS', 'LOCAIS_ENCERRAMENTO_JSON', 'LONGTEXT DEFAULT NULL AFTER `AEROPORTOS_HELIPORTOS_JSON`') $$
CALL sp_add_col_if_not_exists_op_v2('POPS_OPERACIONAIS', 'CONTATO_LOGISTICA_JSON', 'LONGTEXT DEFAULT NULL AFTER `LOCAIS_ENCERRAMENTO_JSON`') $$
CALL sp_add_col_if_not_exists_op_v2('POPS_OPERACIONAIS', 'OPERACAO_CONCLUIDA', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER `RELATORIO_OPERACAO_TIPO`') $$

-- ----------------------------------------------------------------------------
-- 3. RELATORIOS_OPERACOES_POLICIAL: Término, Retorno à Base, Local de Encerramento,
--    Distância Percorrida (km), Detalhamento de Trechos e Tempo Integral Disponível
-- ----------------------------------------------------------------------------
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_POLICIAL', 'DATA_TERMINO_OPERACAO', 'VARCHAR(10) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_POLICIAL', 'HORA_TERMINO_OPERACAO', 'VARCHAR(5) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_POLICIAL', 'DATA_RETORNO_BASE', 'VARCHAR(10) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_POLICIAL', 'HORA_RETORNO_BASE', 'VARCHAR(5) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_POLICIAL', 'LOCAL_ENCERRAMENTO_JSON', 'LONGTEXT DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_POLICIAL', 'DISTANCIA_PERCORRIDA_KM', 'DOUBLE DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_POLICIAL', 'DISTANCIA_SUGERIDA_KM', 'DOUBLE DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_POLICIAL', 'DISTANCIA_DETALHES_JSON', 'LONGTEXT DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_POLICIAL', 'TEMPO_VIAGEM_INTEGRAL_MIN', 'INT DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_POLICIAL', 'HORAS_DISPONIVEIS_OPERACAO', 'VARCHAR(32) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_POLICIAL', 'POP_ID', 'VARCHAR(64) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_POLICIAL', 'POP_CODIGO', 'VARCHAR(40) DEFAULT NULL') $$

-- ----------------------------------------------------------------------------
-- 4. RELATORIOS_OPERACOES_CAT: Mesmos campos de encerramento, distância e tempo integral
-- ----------------------------------------------------------------------------
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CAT', 'DATA_TERMINO_OPERACAO', 'VARCHAR(10) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CAT', 'HORA_TERMINO_OPERACAO', 'VARCHAR(5) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CAT', 'DATA_RETORNO_BASE', 'VARCHAR(10) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CAT', 'HORA_RETORNO_BASE', 'VARCHAR(5) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CAT', 'LOCAL_ENCERRAMENTO_JSON', 'LONGTEXT DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CAT', 'DISTANCIA_PERCORRIDA_KM', 'DOUBLE DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CAT', 'DISTANCIA_SUGERIDA_KM', 'DOUBLE DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CAT', 'DISTANCIA_DETALHES_JSON', 'LONGTEXT DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CAT', 'TEMPO_VIAGEM_INTEGRAL_MIN', 'INT DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CAT', 'HORAS_DISPONIVEIS_OPERACAO', 'VARCHAR(32) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CAT', 'POP_ID', 'VARCHAR(64) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CAT', 'POP_CODIGO', 'VARCHAR(40) DEFAULT NULL') $$

-- ----------------------------------------------------------------------------
-- 5. RELATORIOS_OPERACOES_CANIL: Saída base, término, retorno à base, local de
--    encerramento, distância percorrida (km) e tempo integral disponível
-- ----------------------------------------------------------------------------
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CANIL', 'DATA_SAIDA_BASE', 'VARCHAR(10) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CANIL', 'HORA_SAIDA_BASE', 'VARCHAR(5) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CANIL', 'DATA_TERMINO_OPERACAO', 'VARCHAR(10) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CANIL', 'HORA_TERMINO_OPERACAO', 'VARCHAR(5) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CANIL', 'DATA_RETORNO_BASE', 'VARCHAR(10) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CANIL', 'HORA_RETORNO_BASE', 'VARCHAR(5) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CANIL', 'LOCAL_ENCERRAMENTO_JSON', 'LONGTEXT DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CANIL', 'DISTANCIA_PERCORRIDA_KM', 'DOUBLE DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CANIL', 'DISTANCIA_SUGERIDA_KM', 'DOUBLE DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CANIL', 'DISTANCIA_DETALHES_JSON', 'LONGTEXT DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CANIL', 'TEMPO_VIAGEM_INTEGRAL_MIN', 'INT DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CANIL', 'HORAS_DISPONIVEIS_OPERACAO', 'VARCHAR(32) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CANIL', 'POP_ID', 'VARCHAR(64) DEFAULT NULL') $$
CALL sp_add_col_if_not_exists_op_v2('RELATORIOS_OPERACOES_CANIL', 'POP_CODIGO', 'VARCHAR(40) DEFAULT NULL') $$

DROP PROCEDURE IF EXISTS sp_add_col_if_not_exists_op_v2 $$

DELIMITER ;
