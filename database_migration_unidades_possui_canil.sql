-- ============================================================================
-- MIGRAÇÃO SQL — UNIDADES E DEPARTAMENTOS COM CANIL (POSSUI_CANIL)
-- Compatível com MySQL 8+ e MariaDB 10+ (100% idempotente)
-- ============================================================================
-- Objetivo:
-- 1. Adicionar a coluna POSSUI_CANIL_DEPARTAMENTOS na tabela DEPARTAMENTOS
--    (espelhando a lógica de POSSUI_AERONAVES_DEPARTAMENTOS).
-- 2. Adicionar a coluna POSSUI_CANIL_UNIDADES na tabela UNIDADES
--    (espelhando a lógica de POSSUI_AERONAVES_UNIDADES).
-- 3. Realizar backfill seguro e idempotente marcando o departamento COE /
--    Coordenação de Operações Estratégicas (e departamentos com unidades COC /
--    Canil) com POSSUI_CANIL_DEPARTAMENTOS = 1, e as unidades COC /
--    Coordenação Com Cães / Canil com POSSUI_CANIL_UNIDADES = 1.
-- 4. Garantir índices por UNIDADE_ID nas tabelas do módulo Canil e Relatórios
--    do Canil para isolamento rápido e seguro dos dados por unidade.
-- ============================================================================

DELIMITER $$

DROP PROCEDURE IF EXISTS sp_migrar_unidades_possui_canil$$

CREATE PROCEDURE sp_migrar_unidades_possui_canil()
BEGIN
  DECLARE v_db VARCHAR(128);
  SET v_db = DATABASE();

  -- 1. Adiciona coluna POSSUI_CANIL_DEPARTAMENTOS em DEPARTAMENTOS
  IF EXISTS (
    SELECT 1 FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = v_db AND TABLE_NAME = 'DEPARTAMENTOS'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = v_db
      AND TABLE_NAME = 'DEPARTAMENTOS'
      AND COLUMN_NAME = 'POSSUI_CANIL_DEPARTAMENTOS'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = v_db
        AND TABLE_NAME = 'DEPARTAMENTOS'
        AND COLUMN_NAME = 'POSSUI_AERONAVES_DEPARTAMENTOS'
    ) THEN
      ALTER TABLE `DEPARTAMENTOS`
        ADD COLUMN `POSSUI_CANIL_DEPARTAMENTOS` TINYINT(1) NOT NULL DEFAULT 0
        AFTER `POSSUI_AERONAVES_DEPARTAMENTOS`;
    ELSE
      ALTER TABLE `DEPARTAMENTOS`
        ADD COLUMN `POSSUI_CANIL_DEPARTAMENTOS` TINYINT(1) NOT NULL DEFAULT 0;
    END IF;
  END IF;

  -- 2. Adiciona coluna POSSUI_CANIL_UNIDADES em UNIDADES
  IF EXISTS (
    SELECT 1 FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = v_db AND TABLE_NAME = 'UNIDADES'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = v_db
      AND TABLE_NAME = 'UNIDADES'
      AND COLUMN_NAME = 'POSSUI_CANIL_UNIDADES'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = v_db
        AND TABLE_NAME = 'UNIDADES'
        AND COLUMN_NAME = 'POSSUI_AERONAVES_UNIDADES'
    ) THEN
      ALTER TABLE `UNIDADES`
        ADD COLUMN `POSSUI_CANIL_UNIDADES` TINYINT(1) NOT NULL DEFAULT 0
        AFTER `POSSUI_AERONAVES_UNIDADES`;
    ELSE
      ALTER TABLE `UNIDADES`
        ADD COLUMN `POSSUI_CANIL_UNIDADES` TINYINT(1) NOT NULL DEFAULT 0;
    END IF;
  END IF;

  -- 3. Backfill: marca unidades COC / Coordenação Com Cães / Canil com POSSUI_CANIL_UNIDADES = 1
  IF EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = v_db
      AND TABLE_NAME = 'UNIDADES'
      AND COLUMN_NAME = 'POSSUI_CANIL_UNIDADES'
  ) THEN
    UPDATE `UNIDADES`
    SET `POSSUI_CANIL_UNIDADES` = 1
    WHERE `POSSUI_CANIL_UNIDADES` = 0
      AND (
        UPPER(TRIM(COALESCE(`SIGLA_UNIDADES`, ''))) = 'COC'
        OR UPPER(TRIM(COALESCE(`NOME_UNIDADES`, ''))) = 'COC'
        OR UPPER(COALESCE(`NOME_UNIDADES`, '')) LIKE '%COORDENACAO COM CAES%'
        OR UPPER(COALESCE(`NOME_UNIDADES`, '')) LIKE '%COORDENAÇÃO COM CÃES%'
        OR UPPER(COALESCE(`NOME_UNIDADES`, '')) LIKE '%OPERACOES COM CAES%'
        OR UPPER(COALESCE(`NOME_UNIDADES`, '')) LIKE '%OPERAÇÕES COM CÃES%'
        OR UPPER(COALESCE(`NOME_UNIDADES`, '')) LIKE '%COM CAES%'
        OR UPPER(COALESCE(`NOME_UNIDADES`, '')) LIKE '%COM CÃES%'
        OR UPPER(COALESCE(`NOME_UNIDADES`, '')) LIKE '%CANIL%'
      );
  END IF;

  -- 4. Backfill: marca departamento COE / Coordenação de Operações Estratégicas
  --    e qualquer departamento que já possua unidade com canil
  IF EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = v_db
      AND TABLE_NAME = 'DEPARTAMENTOS'
      AND COLUMN_NAME = 'POSSUI_CANIL_DEPARTAMENTOS'
  ) THEN
    UPDATE `DEPARTAMENTOS`
    SET `POSSUI_CANIL_DEPARTAMENTOS` = 1
    WHERE `POSSUI_CANIL_DEPARTAMENTOS` = 0
      AND (
        `ID_DEPARTAMENTOS` = 'dept-coe'
        OR UPPER(TRIM(COALESCE(`CODIGO_DEPARTAMENTOS`, ''))) IN ('COE', 'DOE-COE')
        OR UPPER(COALESCE(`NOME_DEPARTAMENTOS`, '')) LIKE '%(COE)%'
        OR UPPER(COALESCE(`NOME_DEPARTAMENTOS`, '')) LIKE '%OPERACOES ESTRATEGICAS%'
        OR UPPER(COALESCE(`NOME_DEPARTAMENTOS`, '')) LIKE '%OPERAÇÕES ESTRATÉGICAS%'
        OR `ID_DEPARTAMENTOS` IN (
          SELECT DISTINCT `DEPARTAMENTO_ID_UNIDADES`
          FROM `UNIDADES`
          WHERE `POSSUI_CANIL_UNIDADES` = 1
            AND `DEPARTAMENTO_ID_UNIDADES` IS NOT NULL
            AND `DEPARTAMENTO_ID_UNIDADES` <> ''
        )
      );
  END IF;

  -- 5. Índices auxiliares para consultas filtradas por unidade no módulo Canil e Relatórios
  IF EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = v_db AND TABLE_NAME = 'UNIDADES' AND COLUMN_NAME = 'POSSUI_CANIL_UNIDADES'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = v_db AND TABLE_NAME = 'UNIDADES' AND INDEX_NAME = 'idx_unidades_possui_canil'
  ) THEN
    ALTER TABLE `UNIDADES` ADD INDEX `idx_unidades_possui_canil` (`POSSUI_CANIL_UNIDADES`);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = v_db AND TABLE_NAME = 'CANIS_FISICOS' AND COLUMN_NAME = 'UNIDADE_ID_CANIL'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = v_db AND TABLE_NAME = 'CANIS_FISICOS' AND INDEX_NAME = 'idx_canis_fisicos_unidade'
  ) THEN
    ALTER TABLE `CANIS_FISICOS` ADD INDEX `idx_canis_fisicos_unidade` (`UNIDADE_ID_CANIL`);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = v_db AND TABLE_NAME = 'CACHORROS_CANIL' AND COLUMN_NAME = 'UNIDADE_ID_CACHORRO'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = v_db AND TABLE_NAME = 'CACHORROS_CANIL' AND INDEX_NAME = 'idx_cachorros_canil_unidade'
  ) THEN
    ALTER TABLE `CACHORROS_CANIL` ADD INDEX `idx_cachorros_canil_unidade` (`UNIDADE_ID_CACHORRO`);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = v_db AND TABLE_NAME = 'PRODUTOS_VETERINARIOS' AND COLUMN_NAME = 'UNIDADE_ID_PRODUTO'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = v_db AND TABLE_NAME = 'PRODUTOS_VETERINARIOS' AND INDEX_NAME = 'idx_produtos_vet_unidade'
  ) THEN
    ALTER TABLE `PRODUTOS_VETERINARIOS` ADD INDEX `idx_produtos_vet_unidade` (`UNIDADE_ID_PRODUTO`);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = v_db AND TABLE_NAME = 'MOVIMENTACOES_VETERINARIAS' AND COLUMN_NAME = 'UNIDADE_ID_MOV_VET'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = v_db AND TABLE_NAME = 'MOVIMENTACOES_VETERINARIAS' AND INDEX_NAME = 'idx_mov_vet_unidade'
  ) THEN
    ALTER TABLE `MOVIMENTACOES_VETERINARIAS` ADD INDEX `idx_mov_vet_unidade` (`UNIDADE_ID_MOV_VET`);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = v_db AND TABLE_NAME = 'RELATORIOS_TREINAMENTO_CANIL' AND COLUMN_NAME = 'UNIDADE_ID_REL_TREIN_CANIL'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = v_db AND TABLE_NAME = 'RELATORIOS_TREINAMENTO_CANIL' AND INDEX_NAME = 'idx_rel_trein_canil_unidade'
  ) THEN
    ALTER TABLE `RELATORIOS_TREINAMENTO_CANIL` ADD INDEX `idx_rel_trein_canil_unidade` (`UNIDADE_ID_REL_TREIN_CANIL`);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = v_db AND TABLE_NAME = 'RELATORIOS_OPERACOES_CANIL' AND COLUMN_NAME = 'UNIDADE_ID_REL_OP_CANIL'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = v_db AND TABLE_NAME = 'RELATORIOS_OPERACOES_CANIL' AND INDEX_NAME = 'idx_rel_op_canil_unidade'
  ) THEN
    ALTER TABLE `RELATORIOS_OPERACOES_CANIL` ADD INDEX `idx_rel_op_canil_unidade` (`UNIDADE_ID_REL_OP_CANIL`);
  END IF;
END$$

CALL sp_migrar_unidades_possui_canil()$$

DROP PROCEDURE IF EXISTS sp_migrar_unidades_possui_canil$$

DELIMITER ;
