-- ============================================================================
-- MIGRAÇÃO SQL — MÓDULO DEPARTAMENTOS E UNIDADES:
--   • DEPARTAMENTOS: Cidade, Estado (UF), Tipo de Estrutura
--     ('PADRAO', 'REGIONAL', 'DIVISAO', 'COORDENACAO') e indicador de Aeronaves
--   • UNIDADES: Vínculo hierárquico (PARENT_UNIDADE_ID), Tipo organizacional
--     ('DEPARTAMENTO', 'REGIONAL', 'DIVISAO', 'COORDENACAO', 'UNIDADE'),
--     Sigla, Cidade, Estado (UF) e indicador de Aeronaves
--   • USUARIOS: Nível de vínculo organizacional (NIVEL_VINCULO_USUARIOS)
--     permitindo lotação em Departamento, Regional, Divisão, Coordenação ou Unidade
--   • Migração COE: COE passa a ser Departamento do tipo 'COORDENACAO' (com
--     aeronaves) e COC, CORE, CAP e CAT passam a ser Coordenadorias (mantendo
--     todos os IDs, usuários, armamentos, cofres, munições, viaturas, aeronaves
--     e relatórios existentes intactos)
--   • ACADEMIA DE POLÍCIA mantida na estrutura padrão ('PADRAO')
-- Compatível com MySQL 5.7 / 8.0+ e MariaDB 10.3+ (100% idempotente)
-- ============================================================================

DELIMITER $$

DROP PROCEDURE IF EXISTS `sp_migrar_departamentos_unidades`$$

CREATE PROCEDURE `sp_migrar_departamentos_unidades`()
BEGIN
  -- --------------------------------------------------------------------------
  -- 1. DEPARTAMENTOS — Cidade, Estado (UF), Tipo de Estrutura e Aeronaves
  -- --------------------------------------------------------------------------
  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'DEPARTAMENTOS'
  ) > 0 THEN
    IF (
      SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'DEPARTAMENTOS'
        AND COLUMN_NAME = 'CIDADE_DEPARTAMENTOS'
    ) = 0 THEN
      ALTER TABLE `DEPARTAMENTOS`
        ADD COLUMN `CIDADE_DEPARTAMENTOS` VARCHAR(120) DEFAULT NULL AFTER `CODIGO_DEPARTAMENTOS`;
    END IF;

    IF (
      SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'DEPARTAMENTOS'
        AND COLUMN_NAME = 'ESTADO_DEPARTAMENTOS'
    ) = 0 THEN
      ALTER TABLE `DEPARTAMENTOS`
        ADD COLUMN `ESTADO_DEPARTAMENTOS` VARCHAR(2) DEFAULT NULL AFTER `CIDADE_DEPARTAMENTOS`;
    END IF;

    IF (
      SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'DEPARTAMENTOS'
        AND COLUMN_NAME = 'TIPO_ESTRUTURA_DEPARTAMENTOS'
    ) = 0 THEN
      ALTER TABLE `DEPARTAMENTOS`
        ADD COLUMN `TIPO_ESTRUTURA_DEPARTAMENTOS` VARCHAR(32) NOT NULL DEFAULT 'PADRAO' AFTER `ESTADO_DEPARTAMENTOS`;
    END IF;

    IF (
      SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'DEPARTAMENTOS'
        AND COLUMN_NAME = 'POSSUI_AERONAVES_DEPARTAMENTOS'
    ) = 0 THEN
      ALTER TABLE `DEPARTAMENTOS`
        ADD COLUMN `POSSUI_AERONAVES_DEPARTAMENTOS` TINYINT(1) NOT NULL DEFAULT 0 AFTER `TIPO_ESTRUTURA_DEPARTAMENTOS`;
    END IF;
  END IF;

  -- --------------------------------------------------------------------------
  -- 2. UNIDADES — Hierarquia (Regional, Divisão, Coordenação, Unidade, Sede)
  -- --------------------------------------------------------------------------
  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'UNIDADES'
  ) > 0 THEN
    IF (
      SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'UNIDADES'
        AND COLUMN_NAME = 'PARENT_UNIDADE_ID'
    ) = 0 THEN
      ALTER TABLE `UNIDADES`
        ADD COLUMN `PARENT_UNIDADE_ID` VARCHAR(64) DEFAULT NULL AFTER `DEPARTAMENTO_ID_UNIDADES`;
    END IF;

    IF (
      SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'UNIDADES'
        AND COLUMN_NAME = 'TIPO_UNIDADE'
    ) = 0 THEN
      ALTER TABLE `UNIDADES`
        ADD COLUMN `TIPO_UNIDADE` VARCHAR(32) NOT NULL DEFAULT 'UNIDADE' AFTER `PARENT_UNIDADE_ID`;
    END IF;

    IF (
      SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'UNIDADES'
        AND COLUMN_NAME = 'SIGLA_UNIDADES'
    ) = 0 THEN
      ALTER TABLE `UNIDADES`
        ADD COLUMN `SIGLA_UNIDADES` VARCHAR(64) DEFAULT NULL AFTER `NOME_UNIDADES`;
    END IF;

    IF (
      SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'UNIDADES'
        AND COLUMN_NAME = 'CIDADE_UNIDADES'
    ) = 0 THEN
      ALTER TABLE `UNIDADES`
        ADD COLUMN `CIDADE_UNIDADES` VARCHAR(120) DEFAULT NULL AFTER `SIGLA_UNIDADES`;
    END IF;

    IF (
      SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'UNIDADES'
        AND COLUMN_NAME = 'ESTADO_UNIDADES'
    ) = 0 THEN
      ALTER TABLE `UNIDADES`
        ADD COLUMN `ESTADO_UNIDADES` VARCHAR(2) DEFAULT NULL AFTER `CIDADE_UNIDADES`;
    END IF;

    IF (
      SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'UNIDADES'
        AND COLUMN_NAME = 'POSSUI_AERONAVES_UNIDADES'
    ) = 0 THEN
      ALTER TABLE `UNIDADES`
        ADD COLUMN `POSSUI_AERONAVES_UNIDADES` TINYINT(1) NOT NULL DEFAULT 0 AFTER `ESTADO_UNIDADES`;
    END IF;

    IF (
      SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'UNIDADES'
        AND INDEX_NAME = 'idx_unidades_parent'
    ) = 0 THEN
      CREATE INDEX `idx_unidades_parent`
        ON `UNIDADES` (`PARENT_UNIDADE_ID`);
    END IF;

    IF (
      SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'UNIDADES'
        AND INDEX_NAME = 'idx_unidades_tipo'
    ) = 0 THEN
      CREATE INDEX `idx_unidades_tipo`
        ON `UNIDADES` (`TIPO_UNIDADE`);
    END IF;
  END IF;

  -- --------------------------------------------------------------------------
  -- 3. USUARIOS — Nível de Vínculo Organizacional
  -- --------------------------------------------------------------------------
  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'USUARIOS'
  ) > 0 THEN
    IF (
      SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'USUARIOS'
        AND COLUMN_NAME = 'NIVEL_VINCULO_USUARIOS'
    ) = 0 THEN
      ALTER TABLE `USUARIOS`
        ADD COLUMN `NIVEL_VINCULO_USUARIOS` VARCHAR(32) NOT NULL DEFAULT 'UNIDADE' AFTER `UNIDADE_ID_USUARIOS`;
    END IF;

    IF (
      SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'USUARIOS'
        AND INDEX_NAME = 'idx_usuarios_nivel_vinculo'
    ) = 0 THEN
      CREATE INDEX `idx_usuarios_nivel_vinculo`
        ON `USUARIOS` (`NIVEL_VINCULO_USUARIOS`);
    END IF;
  END IF;

  -- --------------------------------------------------------------------------
  -- 4. MIGRAÇÃO COE — Departamento (COORDENACAO) e Coordenadorias COC, CORE, CAP, CAT
  --    Preserva todos os IDs, usuários, patrimônio, viaturas, aeronaves e relatórios
  -- --------------------------------------------------------------------------
  UPDATE `DEPARTAMENTOS`
  SET `TIPO_ESTRUTURA_DEPARTAMENTOS` = 'COORDENACAO',
      `POSSUI_AERONAVES_DEPARTAMENTOS` = 1,
      `CODIGO_DEPARTAMENTOS` = COALESCE(NULLIF(TRIM(`CODIGO_DEPARTAMENTOS`), ''), 'COE'),
      `CIDADE_DEPARTAMENTOS` = COALESCE(NULLIF(TRIM(`CIDADE_DEPARTAMENTOS`), ''), 'Belo Horizonte'),
      `ESTADO_DEPARTAMENTOS` = COALESCE(NULLIF(TRIM(`ESTADO_DEPARTAMENTOS`), ''), 'MG')
  WHERE `ID_DEPARTAMENTOS` = 'dept-coe'
     OR UPPER(TRIM(COALESCE(`CODIGO_DEPARTAMENTOS`, ''))) IN ('COE', 'DOE-COE');

  -- Converte COC, CORE, CAP e CAT para Coordenadorias da COE mantendo seus IDs originais
  UPDATE `UNIDADES` un
  INNER JOIN `DEPARTAMENTOS` d ON d.`ID_DEPARTAMENTOS` = un.`DEPARTAMENTO_ID_UNIDADES`
  SET un.`TIPO_UNIDADE` = 'COORDENACAO',
      un.`PARENT_UNIDADE_ID` = NULL,
      un.`SIGLA_UNIDADES` = COALESCE(NULLIF(TRIM(un.`SIGLA_UNIDADES`), ''), UPPER(TRIM(un.`NOME_UNIDADES`))),
      un.`POSSUI_AERONAVES_UNIDADES` = CASE
        WHEN UPPER(TRIM(un.`NOME_UNIDADES`)) = 'CAT' THEN 1
        ELSE un.`POSSUI_AERONAVES_UNIDADES`
      END
  WHERE (
      d.`ID_DEPARTAMENTOS` = 'dept-coe'
      OR UPPER(TRIM(COALESCE(d.`CODIGO_DEPARTAMENTOS`, ''))) IN ('COE', 'DOE-COE')
    )
    AND UPPER(TRIM(un.`NOME_UNIDADES`)) IN ('COC', 'CORE', 'CAP', 'CAT');

  -- Converte o registro sede COE ('unit-coe-insp' / 'COE') para tipo DEPARTAMENTO
  -- mantendo todos os usuários, armas, cofres, munições e viaturas da COE vinculados
  UPDATE `UNIDADES` un
  INNER JOIN `DEPARTAMENTOS` d ON d.`ID_DEPARTAMENTOS` = un.`DEPARTAMENTO_ID_UNIDADES`
  SET un.`TIPO_UNIDADE` = 'DEPARTAMENTO',
      un.`PARENT_UNIDADE_ID` = NULL,
      un.`SIGLA_UNIDADES` = 'COE'
  WHERE (
      d.`ID_DEPARTAMENTOS` = 'dept-coe'
      OR UPPER(TRIM(COALESCE(d.`CODIGO_DEPARTAMENTOS`, ''))) IN ('COE', 'DOE-COE')
    )
    AND (
      un.`ID_UNIDADES` = 'unit-coe-insp'
      OR UPPER(TRIM(un.`NOME_UNIDADES`)) IN ('COE', 'INSPETORIA COE')
    );

  -- Atualiza nível de vínculo dos usuários das Coordenadorias (COC, CORE, CAP, CAT)
  UPDATE `USUARIOS` u
  INNER JOIN `UNIDADES` un ON un.`ID_UNIDADES` = u.`UNIDADE_ID_USUARIOS`
  SET u.`NIVEL_VINCULO_USUARIOS` = 'COORDENACAO',
      u.`DEPARTAMENTO_ID_USUARIOS` = un.`DEPARTAMENTO_ID_UNIDADES`
  WHERE un.`TIPO_UNIDADE` = 'COORDENACAO';

  -- Atualiza nível de vínculo dos usuários lotados diretamente no Departamento COE
  UPDATE `USUARIOS` u
  INNER JOIN `UNIDADES` un ON un.`ID_UNIDADES` = u.`UNIDADE_ID_USUARIOS`
  SET u.`NIVEL_VINCULO_USUARIOS` = 'DEPARTAMENTO',
      u.`DEPARTAMENTO_ID_USUARIOS` = un.`DEPARTAMENTO_ID_UNIDADES`
  WHERE un.`TIPO_UNIDADE` = 'DEPARTAMENTO';

  -- --------------------------------------------------------------------------
  -- 5. ACADEMIA DE POLÍCIA — Mantida na estrutura padrão ('PADRAO')
  -- --------------------------------------------------------------------------
  UPDATE `DEPARTAMENTOS`
  SET `TIPO_ESTRUTURA_DEPARTAMENTOS` = 'PADRAO'
  WHERE `ID_DEPARTAMENTOS` = 'dept-acad'
     OR UPPER(`NOME_DEPARTAMENTOS`) LIKE '%ACADEMIA DE POLICIA%'
     OR UPPER(`NOME_DEPARTAMENTOS`) LIKE '%ACADEMIA DE POLÍCIA%'
     OR UPPER(COALESCE(`CODIGO_DEPARTAMENTOS`, '')) LIKE '%ACADEPOL%';
END$$

DELIMITER ;

CALL `sp_migrar_departamentos_unidades`();
DROP PROCEDURE IF EXISTS `sp_migrar_departamentos_unidades`;
