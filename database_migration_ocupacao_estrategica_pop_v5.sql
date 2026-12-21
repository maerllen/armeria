-- ============================================================================
-- MIGRACAO v5: OCUPACAO ESTRATEGICA, GERENCIAR POPS, CHEFIAS DE EQUIPE/UNIDADE
-- Totalmente idempotente (MySQL / MariaDB)
-- ============================================================================

-- Helper procedure para adicionar coluna apenas se nao existir
DROP PROCEDURE IF EXISTS add_col_if_missing_v5;
DELIMITER $$
CREATE PROCEDURE add_col_if_missing_v5(
  IN p_table VARCHAR(64),
  IN p_col VARCHAR(64),
  IN p_def TEXT
)
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = p_table
      AND COLUMN_NAME = p_col
  ) THEN
    SET @ddl = CONCAT('ALTER TABLE `', p_table, '` ADD COLUMN `', p_col, '` ', p_def);
    PREPARE stmt FROM @ddl;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;
  END IF;
END$$
DELIMITER ;

-- 1. USUARIOS: Ocupacao Estrategica e permissao Gerenciar POPs
CALL add_col_if_missing_v5('USUARIOS', 'OCUPACAO_ESTRATEGICA', 'VARCHAR(80) DEFAULT NULL');
CALL add_col_if_missing_v5('USUARIOS', 'GERENCIAR_POPS', 'TINYINT(1) NOT NULL DEFAULT 0');

-- 2. EQUIPES_UNIDADE: Chefe de Equipe e 2o Chefe de Equipe
CALL add_col_if_missing_v5('EQUIPES_UNIDADE', 'CHEFE_EQUIPE_ID', 'VARCHAR(64) DEFAULT NULL');
CALL add_col_if_missing_v5('EQUIPES_UNIDADE', 'CHEFE_EQUIPE_NOME', 'VARCHAR(255) DEFAULT NULL');
CALL add_col_if_missing_v5('EQUIPES_UNIDADE', 'SEGUNDO_CHEFE_EQUIPE_ID', 'VARCHAR(64) DEFAULT NULL');
CALL add_col_if_missing_v5('EQUIPES_UNIDADE', 'SEGUNDO_CHEFE_EQUIPE_NOME', 'VARCHAR(255) DEFAULT NULL');

-- 3. UNIDADES: Delegado Titular, Subinspetor, Coordenador e Subcoordenador
CALL add_col_if_missing_v5('UNIDADES', 'DELEGADO_TITULAR_ID', 'VARCHAR(64) DEFAULT NULL');
CALL add_col_if_missing_v5('UNIDADES', 'DELEGADO_TITULAR_NOME', 'VARCHAR(255) DEFAULT NULL');
CALL add_col_if_missing_v5('UNIDADES', 'SUBINSPETOR_ID', 'VARCHAR(64) DEFAULT NULL');
CALL add_col_if_missing_v5('UNIDADES', 'SUBINSPETOR_NOME', 'VARCHAR(255) DEFAULT NULL');
CALL add_col_if_missing_v5('UNIDADES', 'COORDENADOR_ID', 'VARCHAR(64) DEFAULT NULL');
CALL add_col_if_missing_v5('UNIDADES', 'COORDENADOR_NOME', 'VARCHAR(255) DEFAULT NULL');
CALL add_col_if_missing_v5('UNIDADES', 'SUBCOORDENADOR_ID', 'VARCHAR(64) DEFAULT NULL');
CALL add_col_if_missing_v5('UNIDADES', 'SUBCOORDENADOR_NOME', 'VARCHAR(255) DEFAULT NULL');

-- 4. DEPARTAMENTOS: Chefe de Departamento, Coordenadores e Inspetor
CALL add_col_if_missing_v5('DEPARTAMENTOS', 'CHEFE_DEPARTAMENTO_ID', 'VARCHAR(64) DEFAULT NULL');
CALL add_col_if_missing_v5('DEPARTAMENTOS', 'CHEFE_DEPARTAMENTO_NOME', 'VARCHAR(255) DEFAULT NULL');
CALL add_col_if_missing_v5('DEPARTAMENTOS', 'COORDENADOR_ID', 'VARCHAR(64) DEFAULT NULL');
CALL add_col_if_missing_v5('DEPARTAMENTOS', 'COORDENADOR_NOME', 'VARCHAR(255) DEFAULT NULL');
CALL add_col_if_missing_v5('DEPARTAMENTOS', 'SUBCOORDENADOR_ID', 'VARCHAR(64) DEFAULT NULL');
CALL add_col_if_missing_v5('DEPARTAMENTOS', 'SUBCOORDENADOR_NOME', 'VARCHAR(255) DEFAULT NULL');
CALL add_col_if_missing_v5('DEPARTAMENTOS', 'COORDENADOR_OPERACIONAL_ID', 'VARCHAR(64) DEFAULT NULL');
CALL add_col_if_missing_v5('DEPARTAMENTOS', 'COORDENADOR_OPERACIONAL_NOME', 'VARCHAR(255) DEFAULT NULL');
CALL add_col_if_missing_v5('DEPARTAMENTOS', 'COORDENADOR_ADMINISTRATIVO_ID', 'VARCHAR(64) DEFAULT NULL');
CALL add_col_if_missing_v5('DEPARTAMENTOS', 'COORDENADOR_ADMINISTRATIVO_NOME', 'VARCHAR(255) DEFAULT NULL');
CALL add_col_if_missing_v5('DEPARTAMENTOS', 'INSPETOR_ID', 'VARCHAR(64) DEFAULT NULL');
CALL add_col_if_missing_v5('DEPARTAMENTOS', 'INSPETOR_NOME', 'VARCHAR(255) DEFAULT NULL');

DROP PROCEDURE IF EXISTS add_col_if_missing_v5;
