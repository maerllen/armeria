-- ============================================================================
-- ATUALIZAÇÃO DE CRIADOR — HISTÓRICO IMPORTADO (RELATORIOS_OPERACOES_POLICIAL)
-- Compatível com MySQL 5.7 / 8.0+ e MariaDB 10.3+
-- ============================================================================
-- Altera os registros importados via planilha (ORIGEM_IMPORTACAO = 'IMPORTACAO_HISTORICO_XLSX')
-- cujo criador atual seja:
--   CRIADOR_ID   = 'usr-1784915190348'
--   CRIADOR_NOME = 'Maerllen Cezar de Carvalho Lima'
--   CRIADOR_MASP = '1255748'
-- Para:
--   CRIADOR_ID   = 'usr-1784915439577'
--   CRIADOR_NOME = 'Bruno Gomes Roscoe'
--   CRIADOR_MASP = '14124994'
-- ============================================================================

-- (Opcional) Conferir quantos registros serão afetados antes de executar:
-- SELECT COUNT(*) AS total_registros_afetados
-- FROM `RELATORIOS_OPERACOES_POLICIAL`
-- WHERE `ORIGEM_IMPORTACAO` = 'IMPORTACAO_HISTORICO_XLSX'
--   AND `CRIADOR_ID` = 'usr-1784915190348';

START TRANSACTION;

UPDATE `RELATORIOS_OPERACOES_POLICIAL`
SET
  `CRIADOR_ID` = 'usr-1784915439577',
  `CRIADOR_NOME` = 'Bruno Gomes Roscoe',
  `CRIADOR_MASP` = '14124994',
  `CRIADOR_CARGO` = COALESCE(
    (SELECT `CARGO_USUARIOS` FROM `USUARIOS` WHERE `ID_USUARIOS` = 'usr-1784915439577' LIMIT 1),
    `CRIADOR_CARGO`
  )
WHERE `ORIGEM_IMPORTACAO` = 'IMPORTACAO_HISTORICO_XLSX'
  AND (
    `CRIADOR_ID` = 'usr-1784915190348'
    OR (
      `CRIADOR_NOME` = 'Maerllen Cezar de Carvalho Lima'
      AND REPLACE(REPLACE(`CRIADOR_MASP`, '-', ''), '.', '') = '1255748'
    )
  );

COMMIT;

-- Conferência pós-atualização:
SELECT
  `CRIADOR_ID`,
  `CRIADOR_NOME`,
  `CRIADOR_MASP`,
  COUNT(*) AS total_importados
FROM `RELATORIOS_OPERACOES_POLICIAL`
WHERE `ORIGEM_IMPORTACAO` = 'IMPORTACAO_HISTORICO_XLSX'
GROUP BY `CRIADOR_ID`, `CRIADOR_NOME`, `CRIADOR_MASP`;
