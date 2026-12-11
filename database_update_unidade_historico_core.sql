-- ============================================================================
-- ATUALIZAÇÃO DE UNIDADE — HISTÓRICO IMPORTADO (RELATORIOS_OPERACOES_POLICIAL)
-- Compatível com MySQL 5.7 / 8.0+ e MariaDB 10.3+
-- ============================================================================
-- Altera os dados das colunas:
--   UNIDADE_ID:   'unit-coe-insp' -> 'unit-1784915385197'
--   UNIDADE_NOME: 'COE'           -> 'CORE'
-- Onde:
--   ORIGEM_IMPORTACAO = 'IMPORTACAO_HISTORICO_XLSX'
-- ============================================================================

SET SQL_SAFE_UPDATES = 0;

START TRANSACTION;

UPDATE `RELATORIOS_OPERACOES_POLICIAL`
SET
  `UNIDADE_ID` = 'unit-1784915385197',
  `UNIDADE_NOME` = 'CORE'
WHERE `ORIGEM_IMPORTACAO` = 'IMPORTACAO_HISTORICO_XLSX'
  AND `UNIDADE_ID` = 'unit-coe-insp'
  AND `UNIDADE_NOME` = 'COE';

COMMIT;

SET SQL_SAFE_UPDATES = 1;

-- Conferência pós-atualização:
SELECT
  `UNIDADE_ID`,
  `UNIDADE_NOME`,
  COUNT(*) AS total_registros
FROM `RELATORIOS_OPERACOES_POLICIAL`
WHERE `ORIGEM_IMPORTACAO` = 'IMPORTACAO_HISTORICO_XLSX'
GROUP BY `UNIDADE_ID`, `UNIDADE_NOME`;
