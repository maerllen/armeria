-- ============================================================================
-- MIGRAÇÃO POP v6: Gestores Auxiliares com Plenos Poderes, Blocos de Alvos
-- (Prioridade Pessoa / Imóvel, Múltiplos Endereços, Veículos Alvo, Inteligência
-- Tática) e Isolamento de POP de Apoio por Unidade
-- ============================================================================
-- Script idempotente para MySQL 5.7+ / 8.0+ / MariaDB 10.3+
-- ============================================================================

SET @db_name = DATABASE();

-- 1. Coluna GESTORES_AUXILIARES_JSON em POPS_OPERACIONAIS
SET @col_exists = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = @db_name
    AND TABLE_NAME = 'POPS_OPERACIONAIS'
    AND COLUMN_NAME = 'GESTORES_AUXILIARES_JSON'
);

SET @sql_stmt = IF(
  @col_exists = 0,
  'ALTER TABLE `POPS_OPERACIONAIS` ADD COLUMN `GESTORES_AUXILIARES_JSON` LONGTEXT DEFAULT NULL AFTER `AUTORIDADE_RESPONSAVEL_JSON`',
  'SELECT ''Coluna GESTORES_AUXILIARES_JSON ja existe'' AS info'
);

PREPARE stmt FROM @sql_stmt;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 2. Índice auxiliar para consulta consolidada por POP de referência e departamento
SET @idx_exists = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.STATISTICS
  WHERE TABLE_SCHEMA = @db_name
    AND TABLE_NAME = 'POPS_OPERACIONAIS'
    AND INDEX_NAME = 'idx_pops_ref_dept'
);

SET @sql_idx = IF(
  @idx_exists = 0,
  'ALTER TABLE `POPS_OPERACIONAIS` ADD INDEX `idx_pops_ref_dept` (`POP_REFERENCIA_ID`, `DEPARTAMENTO_CRIADOR_ID`, `UNIDADE_CRIADORA_ID`)',
  'SELECT ''Indice idx_pops_ref_dept ja existe'' AS info'
);

PREPARE stmt_idx FROM @sql_idx;
EXECUTE stmt_idx;
DEALLOCATE PREPARE stmt_idx;

-- Nota: Os novos campos estruturados dos Alvos (prioridadeAlvo, enderecosAdicionais,
-- veiculos, inteligenciaTatica com arma suspeita/certeza, interesse de apreensao,
-- vulnerabilidades e caracteristicas do imovel) sao persistidos automaticamente
-- dentro da coluna JSON existente `ALVOS_JSON` (LONGTEXT), mantendo compatibilidade
-- integral com todos os POPs ja cadastrados.
