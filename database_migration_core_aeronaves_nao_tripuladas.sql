-- ============================================================================
-- MIGRAÇÃO SQL — RELATÓRIO DE OPERAÇÕES CORE (AERONAVES NÃO TRIPULADAS,
-- PILOTOS POR MASP, EQUIPES EMPREGADAS E SINCRONIZAÇÃO DE OPERADORES)
-- Compatível com MySQL 5.7 / 8.0+ e MariaDB 10.3+ (100% idempotente)
-- ============================================================================
-- Objetivo:
--   Garantir todas as colunas, índices e registros auxiliares necessários
--   para o funcionamento completo do módulo Relatórios (Relatório de Operações
--   da CORE e demais unidades):
--     1. RELATORIOS_OPERACOES_POLICIAL:
--          • DETALHES_ADICIONAIS_JSON (armazena aeronavesNaoTripuladas com
--            vínculo aos materiais do cofre da unidade e piloto selecionado
--            pelo MASP, além de mandados e gerenciamento de crise)
--          • UTILIZOU_DRONE (indicador 0/1 atualizado ao salvar/editar)
--          • Demais colunas estruturadas do Relatório de Operações CORE
--          • Índice idx_rel_op_pol_drone para filtros e estatísticas
--     2. MATERIAIS / TIPOS_MATERIAIS / COFRES:
--          • Garante COFRE_ID_MATERIAIS e índice por unidade/cofre para busca
--            das aeronaves não tripuladas cadastradas no cofre da unidade
--          • Cadastra o tipo de material "Aeronave não tripulada" caso ainda
--            não exista em TIPOS_MATERIAIS
--     3. USUARIOS / EQUIPES_UNIDADE / EQUIPES_UNIDADE_MEMBROS:
--          • Garante NUMERO_OPERADOR_USUARIOS e índices por MASP e por
--            unidade + nº de operador (busca de piloto de qualquer unidade
--            pelo MASP e resgate automático de operadores históricos)
--          • Garante ORDEM_EXIBICAO em EQUIPES_UNIDADE e tabela de membros
-- ============================================================================

DELIMITER $$

DROP PROCEDURE IF EXISTS `sp_core_migrar_aeronaves_nao_tripuladas`$$

CREATE PROCEDURE `sp_core_migrar_aeronaves_nao_tripuladas`()
BEGIN
  -- --------------------------------------------------------------------------
  -- 1. RELATORIOS_OPERACOES_POLICIAL — Colunas obrigatórias e índice de drone
  -- --------------------------------------------------------------------------
  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'RELATORIOS_OPERACOES_POLICIAL'
      AND COLUMN_NAME = 'DATA_SAIDA_BASE'
  ) = 0 THEN
    ALTER TABLE `RELATORIOS_OPERACOES_POLICIAL`
      ADD COLUMN `DATA_SAIDA_BASE` VARCHAR(10) DEFAULT NULL AFTER `ID_REL_OP_POL`;
  END IF;

  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'RELATORIOS_OPERACOES_POLICIAL'
      AND COLUMN_NAME = 'ACIONAMENTO_OBSERVACOES'
  ) = 0 THEN
    ALTER TABLE `RELATORIOS_OPERACOES_POLICIAL`
      ADD COLUMN `ACIONAMENTO_OBSERVACOES` VARCHAR(250) DEFAULT NULL AFTER `ACIONAMENTO_OUTROS_DESC`;
  END IF;

  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'RELATORIOS_OPERACOES_POLICIAL'
      AND COLUMN_NAME = 'TIPOS_ATENDIMENTO_JSON'
  ) = 0 THEN
    ALTER TABLE `RELATORIOS_OPERACOES_POLICIAL`
      ADD COLUMN `TIPOS_ATENDIMENTO_JSON` LONGTEXT DEFAULT NULL AFTER `TIPO_ATENDIMENTO`;
  END IF;

  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'RELATORIOS_OPERACOES_POLICIAL'
      AND COLUMN_NAME = 'REDS'
  ) = 0 THEN
    ALTER TABLE `RELATORIOS_OPERACOES_POLICIAL`
      ADD COLUMN `REDS` VARCHAR(25) DEFAULT NULL AFTER `SINOPSE`;
  END IF;

  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'RELATORIOS_OPERACOES_POLICIAL'
      AND COLUMN_NAME = 'EQUIPES_EMPREGADAS_JSON'
  ) = 0 THEN
    ALTER TABLE `RELATORIOS_OPERACOES_POLICIAL`
      ADD COLUMN `EQUIPES_EMPREGADAS_JSON` LONGTEXT DEFAULT NULL AFTER `REDS`;
  END IF;

  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'RELATORIOS_OPERACOES_POLICIAL'
      AND COLUMN_NAME = 'DETALHES_ADICIONAIS_JSON'
  ) = 0 THEN
    ALTER TABLE `RELATORIOS_OPERACOES_POLICIAL`
      ADD COLUMN `DETALHES_ADICIONAIS_JSON` LONGTEXT DEFAULT NULL AFTER `EQUIPES_EMPREGADAS_JSON`;
  END IF;

  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'RELATORIOS_OPERACOES_POLICIAL'
      AND COLUMN_NAME = 'HOUVE_FLAGRANTE'
  ) = 0 THEN
    ALTER TABLE `RELATORIOS_OPERACOES_POLICIAL`
      ADD COLUMN `HOUVE_FLAGRANTE` TINYINT(1) DEFAULT NULL AFTER `DETALHES_ADICIONAIS_JSON`;
  END IF;

  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'RELATORIOS_OPERACOES_POLICIAL'
      AND COLUMN_NAME = 'UTILIZOU_DRONE'
  ) = 0 THEN
    ALTER TABLE `RELATORIOS_OPERACOES_POLICIAL`
      ADD COLUMN `UTILIZOU_DRONE` TINYINT(1) DEFAULT NULL AFTER `HOUVE_FLAGRANTE`;
  END IF;

  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'RELATORIOS_OPERACOES_POLICIAL'
      AND COLUMN_NAME = 'QUANTIDADE_OBITOS'
  ) = 0 THEN
    ALTER TABLE `RELATORIOS_OPERACOES_POLICIAL`
      ADD COLUMN `QUANTIDADE_OBITOS` INT NOT NULL DEFAULT 0 AFTER `HOUVE_OBITO`;
  END IF;

  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'RELATORIOS_OPERACOES_POLICIAL'
      AND COLUMN_NAME = 'MESMA_SINOPSE_OBITO'
  ) = 0 THEN
    ALTER TABLE `RELATORIOS_OPERACOES_POLICIAL`
      ADD COLUMN `MESMA_SINOPSE_OBITO` TINYINT(1) NOT NULL DEFAULT 1 AFTER `QUANTIDADE_OBITOS`;
  END IF;

  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'RELATORIOS_OPERACOES_POLICIAL'
      AND COLUMN_NAME = 'SINOPSES_OBITOS_JSON'
  ) = 0 THEN
    ALTER TABLE `RELATORIOS_OPERACOES_POLICIAL`
      ADD COLUMN `SINOPSES_OBITOS_JSON` LONGTEXT DEFAULT NULL AFTER `SINOPSE_OBITO`;
  END IF;

  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'RELATORIOS_OPERACOES_POLICIAL'
      AND COLUMN_NAME = 'OPERADORES_RAW_HISTORICO'
  ) = 0 THEN
    ALTER TABLE `RELATORIOS_OPERACOES_POLICIAL`
      ADD COLUMN `OPERADORES_RAW_HISTORICO` TEXT DEFAULT NULL;
  END IF;

  -- Índice para consultas rápidas de operações com emprego de aeronaves não tripuladas
  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'RELATORIOS_OPERACOES_POLICIAL'
      AND INDEX_NAME = 'idx_rel_op_pol_drone'
  ) = 0 THEN
    CREATE INDEX `idx_rel_op_pol_drone`
      ON `RELATORIOS_OPERACOES_POLICIAL` (`UNIDADE_ID`, `UTILIZOU_DRONE`, `DATA_OPERACAO`);
  END IF;

  -- --------------------------------------------------------------------------
  -- 2. MATERIAIS / TIPOS_MATERIAIS — Vínculo com cofre da unidade e tipo padrão
  -- --------------------------------------------------------------------------
  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'MATERIAIS'
  ) > 0 THEN
    IF (
      SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'MATERIAIS'
        AND COLUMN_NAME = 'COFRE_ID_MATERIAIS'
    ) = 0 THEN
      ALTER TABLE `MATERIAIS`
        ADD COLUMN `COFRE_ID_MATERIAIS` VARCHAR(64) DEFAULT NULL AFTER `LOCAL_GUARDA_MATERIAIS`;
    END IF;

    IF (
      SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'MATERIAIS'
        AND INDEX_NAME = 'idx_materiais_unidade_cofre'
    ) = 0 THEN
      CREATE INDEX `idx_materiais_unidade_cofre`
        ON `MATERIAIS` (`UNIDADE_ID_MATERIAIS`, `COFRE_ID_MATERIAIS`);
    END IF;
  END IF;

  -- Garantir o tipo de material "Aeronave não tripulada" em TIPOS_MATERIAIS
  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'TIPOS_MATERIAIS'
  ) > 0 THEN
    IF (
      SELECT COUNT(*) FROM `TIPOS_MATERIAIS`
      WHERE LOWER(TRIM(`NOME_TIPOS_MATERIAIS`)) IN (
        'aeronave não tripulada',
        'aeronaves não tripuladas',
        'aeronave nao tripulada',
        'aeronaves nao tripuladas'
      )
    ) = 0 THEN
      INSERT INTO `TIPOS_MATERIAIS` (
        `ID_TIPOS_MATERIAIS`,
        `NOME_TIPOS_MATERIAIS`,
        `DESCRICAO_TIPOS_MATERIAIS`,
        `CATEGORIA_TIPOS_MATERIAIS`,
        `EH_CONSUMIVEL_TIPOS_MATERIAIS`,
        `DATA_CRIACAO_TIPOS_MATERIAIS`
      ) VALUES (
        'tipo-mat-aeronave-nao-tripulada',
        'Aeronave não tripulada',
        'Drones / RPAs / VANTs utilizados em operações policiais',
        'Operacional',
        0,
        NOW()
      );
    END IF;
  END IF;

  -- --------------------------------------------------------------------------
  -- 3. USUARIOS — Número de operador e índices para busca de piloto por MASP
  -- --------------------------------------------------------------------------
  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'USUARIOS'
      AND COLUMN_NAME = 'NUMERO_OPERADOR_USUARIOS'
  ) = 0 THEN
    ALTER TABLE `USUARIOS`
      ADD COLUMN `NUMERO_OPERADOR_USUARIOS` VARCHAR(10) DEFAULT NULL;
  END IF;

  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'USUARIOS'
      AND INDEX_NAME = 'idx_usuarios_masp'
  ) = 0 THEN
    CREATE INDEX `idx_usuarios_masp`
      ON `USUARIOS` (`MASP_USUARIOS`);
  END IF;

  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'USUARIOS'
      AND INDEX_NAME = 'idx_usuarios_unidade_num_op'
  ) = 0 THEN
    CREATE INDEX `idx_usuarios_unidade_num_op`
      ON `USUARIOS` (`UNIDADE_ID_USUARIOS`, `NUMERO_OPERADOR_USUARIOS`);
  END IF;

  -- --------------------------------------------------------------------------
  -- 4. EQUIPES_UNIDADE e EQUIPES_UNIDADE_MEMBROS — Ordem de exibição e membros
  -- --------------------------------------------------------------------------
  CREATE TABLE IF NOT EXISTS `EQUIPES_UNIDADE` (
    `ID_EQUIPE_UNIDADE` VARCHAR(64) NOT NULL,
    `NOME_EQUIPE` VARCHAR(120) NOT NULL,
    `DEPARTAMENTO_ID` VARCHAR(64) DEFAULT NULL,
    `UNIDADE_ID` VARCHAR(64) NOT NULL,
    `ATIVA` TINYINT(1) NOT NULL DEFAULT 1,
    `ORDEM_EXIBICAO` INT NOT NULL DEFAULT 0,
    `CRIADO_POR_ID` VARCHAR(64) DEFAULT NULL,
    `CRIADO_POR_NOME` VARCHAR(255) DEFAULT NULL,
    `DATA_CRIACAO` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `DATA_ATUALIZACAO` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`ID_EQUIPE_UNIDADE`),
    KEY `idx_equipe_unidade` (`UNIDADE_ID`),
    KEY `idx_equipe_departamento` (`DEPARTAMENTO_ID`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

  IF (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'EQUIPES_UNIDADE'
      AND COLUMN_NAME = 'ORDEM_EXIBICAO'
  ) = 0 THEN
    ALTER TABLE `EQUIPES_UNIDADE`
      ADD COLUMN `ORDEM_EXIBICAO` INT NOT NULL DEFAULT 0 AFTER `ATIVA`;
  END IF;

  CREATE TABLE IF NOT EXISTS `EQUIPES_UNIDADE_MEMBROS` (
    `ID_MEMBRO` VARCHAR(64) NOT NULL,
    `EQUIPE_ID` VARCHAR(64) NOT NULL,
    `UNIDADE_ID` VARCHAR(64) NOT NULL,
    `USUARIO_ID` VARCHAR(64) NOT NULL,
    `EXTERNO` TINYINT(1) NOT NULL DEFAULT 0,
    `DATA_CRIACAO` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`ID_MEMBRO`),
    UNIQUE KEY `uk_equipe_membro` (`EQUIPE_ID`, `USUARIO_ID`),
    KEY `idx_equipe_membro_usuario` (`USUARIO_ID`),
    KEY `idx_equipe_membro_unidade` (`UNIDADE_ID`),
    KEY `idx_equipe_membro_equipe` (`EQUIPE_ID`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
END$$

DELIMITER ;

CALL `sp_core_migrar_aeronaves_nao_tripuladas`();
DROP PROCEDURE IF EXISTS `sp_core_migrar_aeronaves_nao_tripuladas`;
