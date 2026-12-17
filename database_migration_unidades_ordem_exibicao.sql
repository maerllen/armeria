-- ============================================================================
-- MIGRAÇÃO SQL — ORDEM DE EXIBIÇÃO DAS UNIDADES (ORDEM_EXIBICAO_UNIDADES)
-- Compatível com MySQL 8+ e MariaDB 10+ (100% idempotente)
-- ============================================================================
-- Objetivo:
-- Adicionar a coluna ORDEM_EXIBICAO_UNIDADES na tabela UNIDADES para armazenar
-- a ordem de visualização definida no módulo Departamentos e Unidades e
-- replicada automaticamente em Usuários (Unidades) e Relatórios por Unidade.
-- ============================================================================

DELIMITER $$

DROP PROCEDURE IF EXISTS sp_migrar_unidades_ordem_exibicao$$

CREATE PROCEDURE sp_migrar_unidades_ordem_exibicao()
BEGIN
  DECLARE v_db VARCHAR(128);
  SET v_db = DATABASE();

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = v_db
      AND TABLE_NAME = 'UNIDADES'
      AND COLUMN_NAME = 'ORDEM_EXIBICAO_UNIDADES'
  ) THEN
    ALTER TABLE `UNIDADES`
      ADD COLUMN `ORDEM_EXIBICAO_UNIDADES` INT NOT NULL DEFAULT 0
      AFTER `POSSUI_CANIL_UNIDADES`;
  END IF;
END$$

DELIMITER ;

CALL sp_migrar_unidades_ordem_exibicao();
DROP PROCEDURE IF EXISTS sp_migrar_unidades_ordem_exibicao;
