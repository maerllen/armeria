-- ============================================================================
-- Migração de Banco de Dados: Fluxo de Materiais, Armas, Munições e Panes entre Aulas
-- Compatível com MySQL 8.0+ / MariaDB 10.4+ (idempotente)
-- ============================================================================
-- O que esta migração garante:
-- 1. Coluna RECIBO_PANE_REMESSA_ID na tabela GESTAO_CURSOS_PANES_ARMAS para
--    vincular cada arma com pane ao recibo separado (TIPO_RECIBO = 'PANE_MANUTENCAO')
--    destinado ao Setor MEAF.
-- 2. Índice idx_gc_pane_recibo_remessa para consultas rápidas de panes sem recibo
--    e rastreamento de manutenção no encerramento das aulas.
-- 3. Garantia de tamanho mínimo VARCHAR(32) na coluna TIPO_RECIBO da tabela
--    GESTAO_CURSOS_REMESSAS para comportar 'PANE_MANUTENCAO'.
-- ============================================================================

DROP PROCEDURE IF EXISTS sp_migrar_fluxo_materiais_panes_aulas;

DELIMITER //

CREATE PROCEDURE sp_migrar_fluxo_materiais_panes_aulas()
BEGIN
  DECLARE v_table_exists INT DEFAULT 0;
  DECLARE v_col_exists INT DEFAULT 0;
  DECLARE v_idx_exists INT DEFAULT 0;
  DECLARE v_tipo_recibo_len INT DEFAULT 0;

  -- 1. Atualiza GESTAO_CURSOS_PANES_ARMAS (se a tabela já existir)
  SELECT COUNT(*)
    INTO v_table_exists
    FROM INFORMATION_SCHEMA.TABLES
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'GESTAO_CURSOS_PANES_ARMAS';

  IF v_table_exists > 0 THEN
    -- Adiciona coluna RECIBO_PANE_REMESSA_ID se não existir
    SELECT COUNT(*)
      INTO v_col_exists
      FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'GESTAO_CURSOS_PANES_ARMAS'
       AND COLUMN_NAME = 'RECIBO_PANE_REMESSA_ID';

    IF v_col_exists = 0 THEN
      ALTER TABLE GESTAO_CURSOS_PANES_ARMAS
        ADD COLUMN RECIBO_PANE_REMESSA_ID VARCHAR(64) DEFAULT NULL
        COMMENT 'ID da remessa/recibo separado (PANE_MANUTENCAO) destinado ao Setor MEAF';
    END IF;

    -- Adiciona índice idx_gc_pane_recibo_remessa se não existir
    SELECT COUNT(*)
      INTO v_idx_exists
      FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'GESTAO_CURSOS_PANES_ARMAS'
       AND INDEX_NAME = 'idx_gc_pane_recibo_remessa';

    IF v_idx_exists = 0 THEN
      ALTER TABLE GESTAO_CURSOS_PANES_ARMAS
        ADD INDEX idx_gc_pane_recibo_remessa (RECIBO_PANE_REMESSA_ID);
    END IF;
  END IF;

  -- 2. Garante que GESTAO_CURSOS_REMESSAS.TIPO_RECIBO comporte 'PANE_MANUTENCAO' (>= 32 chars)
  SELECT COUNT(*)
    INTO v_table_exists
    FROM INFORMATION_SCHEMA.TABLES
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'GESTAO_CURSOS_REMESSAS';

  IF v_table_exists > 0 THEN
    SELECT COALESCE(CHARACTER_MAXIMUM_LENGTH, 0)
      INTO v_tipo_recibo_len
      FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'GESTAO_CURSOS_REMESSAS'
       AND COLUMN_NAME = 'TIPO_RECIBO';

    IF v_tipo_recibo_len > 0 AND v_tipo_recibo_len < 32 THEN
      ALTER TABLE GESTAO_CURSOS_REMESSAS
        MODIFY COLUMN TIPO_RECIBO VARCHAR(32) NOT NULL DEFAULT 'PADRAO';
    END IF;
  END IF;
END //

DELIMITER ;

CALL sp_migrar_fluxo_materiais_panes_aulas();
DROP PROCEDURE IF EXISTS sp_migrar_fluxo_materiais_panes_aulas;
