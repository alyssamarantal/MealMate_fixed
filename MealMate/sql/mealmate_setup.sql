-- mealmate_setup.sql  -  run ONCE in phpMyAdmin (SQL tab) or MySQL Workbench, with the `mealmate` database selected.
-- Safe to run again: every statement checks first.

USE mealmate;

-- 1) Tables used by the Budget Planner (php/planner.php)
CREATE TABLE IF NOT EXISTS planner_settings (
  user_id      INT NOT NULL PRIMARY KEY,
  total_budget DECIMAL(10,2) NOT NULL DEFAULT 0,
  extra_spent  DECIMAL(10,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS planner_meals (
  meal_id     INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  meal_name   VARCHAR(150) NOT NULL,
  ingredients TEXT NULL,
  cost        DECIMAL(10,2) NOT NULL DEFAULT 0,
  INDEX (user_id)
);

-- 2) Columns used by the Messages page (php/Admin_messages.php, php/contact.php)
DROP PROCEDURE IF EXISTS add_column_if_missing;
DELIMITER $$
CREATE PROCEDURE add_column_if_missing(IN tbl VARCHAR(64), IN col VARCHAR(64), IN definition VARCHAR(255))
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = tbl AND COLUMN_NAME = col) THEN
    SET @sql = CONCAT('ALTER TABLE `', tbl, '` ADD COLUMN `', col, '` ', definition);
    PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
  END IF;
END$$
DELIMITER ;

CALL add_column_if_missing('contact_messages', 'topic',   "VARCHAR(30) NOT NULL DEFAULT 'Other'");
CALL add_column_if_missing('contact_messages', 'is_read', 'TINYINT(1) NOT NULL DEFAULT 0');
CALL add_column_if_missing('contact_messages', 'user_id', 'INT NULL');
DROP PROCEDURE add_column_if_missing;

-- 3) "Beyond the minimum": a VIEW (join + aggregation) and a stored PROCEDURE the dashboard can reuse
CREATE OR REPLACE VIEW v_recipe_summary AS
SELECT r.recipe_id,
       r.recipe_name,
       COALESCE(c.category_name, 'Uncategorized') AS category,
       r.estimated_cost,
       r.servings,
       ROUND(r.estimated_cost / NULLIF(r.servings, 0), 2) AS cost_per_serving,
       COUNT(ri.ingredient_id) AS ingredient_count
FROM recipes r
LEFT JOIN categories c         ON c.category_id = r.category_id
LEFT JOIN recipe_ingredients ri ON ri.recipe_id = r.recipe_id
GROUP BY r.recipe_id, r.recipe_name, c.category_name, r.estimated_cost, r.servings;

DROP PROCEDURE IF EXISTS sp_pantry_expiring;
DELIMITER $$
CREATE PROCEDURE sp_pantry_expiring(IN p_user INT, IN p_days INT)
BEGIN
  SELECT i.ingredient_name, p.quantity, p.unit, p.expiration_date,
         DATEDIFF(p.expiration_date, CURDATE()) AS days_left
  FROM pantry_inventory p
  JOIN ingredients i ON i.ingredient_id = p.ingredient_id
  WHERE p.user_id = p_user
    AND p.expiration_date IS NOT NULL
    AND p.expiration_date <= DATE_ADD(CURDATE(), INTERVAL p_days DAY)
  ORDER BY p.expiration_date;
END$$
DELIMITER ;
