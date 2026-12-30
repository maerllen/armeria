-- ============================================================================
-- MIGRAÇÃO DE BANCO DE DADOS — MÁSCARA GLOBAL DE MASP (x.xxx.xxx-x / xxx.xxx-x)
-- ============================================================================
-- Objetivo:
--   Padronizar todos os valores de MASP gravados nas tabelas do sistema para o
--   formato com máscara:
--     • 8 dígitos: x.xxx.xxx-x  (ex.: 12557480 -> 1.255.748-0)
--     • 7 dígitos: xxx.xxx-x    (ex.: 1255748  -> 125.574-8)
--
-- Regras de segurança e preservação:
--   1. NÃO altera SENHA_USUARIOS (a senha de primeiro acesso permanece
--      exclusivamente com os números do MASP, sem pontos nem traço).
--   2. NÃO altera CPFs de 11 dígitos (ex.: CERTIFICADOS.CPF_MASP_CERTIFICADOS),
--      valores vazios, '000000' ou registros que não possuam 7 ou 8 dígitos.
--   3. Idempotente: pode ser executado múltiplas vezes com segurança.
--   4. Compatível com MySQL 5.7+, MySQL 8.0+ e MariaDB 10.x (Hostinger/phpMyAdmin).
-- ============================================================================

SET NAMES utf8mb4;

DROP PROCEDURE IF EXISTS `migrar_mascara_masp_global`;

DELIMITER //

CREATE PROCEDURE `migrar_mascara_masp_global`()
BEGIN
  DECLARE v_done INT DEFAULT 0;
  DECLARE v_table VARCHAR(128);
  DECLARE v_col VARCHAR(128);

  DECLARE cur_masp_cols CURSOR FOR
    SELECT TABLE_NAME, COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND UPPER(COLUMN_NAME) LIKE '%MASP%'
      AND UPPER(COLUMN_NAME) NOT LIKE '%SENHA%'
      AND UPPER(COLUMN_NAME) NOT LIKE '%PASSWORD%'
      AND DATA_TYPE IN ('varchar', 'char', 'text', 'mediumtext', 'longtext')
      AND (
        DATA_TYPE IN ('text', 'mediumtext', 'longtext')
        OR COALESCE(CHARACTER_MAXIMUM_LENGTH, 0) >= 12
      )
    ORDER BY TABLE_NAME, ORDINAL_POSITION;

  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;

  OPEN cur_masp_cols;

  read_loop: LOOP
    FETCH cur_masp_cols INTO v_table, v_col;
    IF v_done = 1 THEN
      LEAVE read_loop;
    END IF;

    -- 1) Converte MASPs com 8 dígitos para x.xxx.xxx-x
    SET @sql_8 := CONCAT(
      'UPDATE IGNORE `', v_table, '` ',
      'SET `', v_col, '` = CONCAT(',
        'SUBSTRING(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(`', v_col, '`), ''.'', ''''), ''-'', ''''), ''/'', ''''), '' '', ''''), 1, 1), ''.'', ',
        'SUBSTRING(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(`', v_col, '`), ''.'', ''''), ''-'', ''''), ''/'', ''''), '' '', ''''), 2, 3), ''.'', ',
        'SUBSTRING(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(`', v_col, '`), ''.'', ''''), ''-'', ''''), ''/'', ''''), '' '', ''''), 5, 3), ''-'', ',
        'SUBSTRING(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(`', v_col, '`), ''.'', ''''), ''-'', ''''), ''/'', ''''), '' '', ''''), 8, 1)',
      ') ',
      'WHERE `', v_col, '` IS NOT NULL ',
      'AND REPLACE(REPLACE(REPLACE(REPLACE(TRIM(`', v_col, '`), ''.'', ''''), ''-'', ''''), ''/'', ''''), '' '', '''') REGEXP ''^[0-9]{8}$'' ',
      'AND `', v_col, '` <> CONCAT(',
        'SUBSTRING(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(`', v_col, '`), ''.'', ''''), ''-'', ''''), ''/'', ''''), '' '', ''''), 1, 1), ''.'', ',
        'SUBSTRING(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(`', v_col, '`), ''.'', ''''), ''-'', ''''), ''/'', ''''), '' '', ''''), 2, 3), ''.'', ',
        'SUBSTRING(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(`', v_col, '`), ''.'', ''''), ''-'', ''''), ''/'', ''''), '' '', ''''), 5, 3), ''-'', ',
        'SUBSTRING(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(`', v_col, '`), ''.'', ''''), ''-'', ''''), ''/'', ''''), '' '', ''''), 8, 1)',
      ')'
    );
    PREPARE stmt8 FROM @sql_8;
    EXECUTE stmt8;
    DEALLOCATE PREPARE stmt8;

    -- 2) Converte MASPs com 7 dígitos para xxx.xxx-x
    SET @sql_7 := CONCAT(
      'UPDATE IGNORE `', v_table, '` ',
      'SET `', v_col, '` = CONCAT(',
        'SUBSTRING(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(`', v_col, '`), ''.'', ''''), ''-'', ''''), ''/'', ''''), '' '', ''''), 1, 3), ''.'', ',
        'SUBSTRING(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(`', v_col, '`), ''.'', ''''), ''-'', ''''), ''/'', ''''), '' '', ''''), 4, 3), ''-'', ',
        'SUBSTRING(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(`', v_col, '`), ''.'', ''''), ''-'', ''''), ''/'', ''''), '' '', ''''), 7, 1)',
      ') ',
      'WHERE `', v_col, '` IS NOT NULL ',
      'AND REPLACE(REPLACE(REPLACE(REPLACE(TRIM(`', v_col, '`), ''.'', ''''), ''-'', ''''), ''/'', ''''), '' '', '''') REGEXP ''^[0-9]{7}$'' ',
      'AND `', v_col, '` <> CONCAT(',
        'SUBSTRING(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(`', v_col, '`), ''.'', ''''), ''-'', ''''), ''/'', ''''), '' '', ''''), 1, 3), ''.'', ',
        'SUBSTRING(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(`', v_col, '`), ''.'', ''''), ''-'', ''''), ''/'', ''''), '' '', ''''), 4, 3), ''-'', ',
        'SUBSTRING(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(`', v_col, '`), ''.'', ''''), ''-'', ''''), ''/'', ''''), '' '', ''''), 7, 1)',
      ')'
    );
    PREPARE stmt7 FROM @sql_7;
    EXECUTE stmt7;
    DEALLOCATE PREPARE stmt7;
  END LOOP;

  CLOSE cur_masp_cols;
END //

DELIMITER ;

CALL `migrar_mascara_masp_global`();

DROP PROCEDURE IF EXISTS `migrar_mascara_masp_global`;

-- Verificação opcional (descomente para conferir uma amostra após executar):
-- SELECT ID_USUARIOS, NOME_USUARIOS, MASP_USUARIOS FROM USUARIOS LIMIT 20;
