<?php
// Admin_ingredients.php - admin-only CRUD for the ingredients table
//   GET            -> list (with how many recipes / pantry rows use each ingredient)
//   POST {action:"save",   id?, name, category, default_unit}  -> create (no id) or update (id)
//   POST {action:"delete", id}                                 -> delete (blocked if still in use)
require __DIR__ . '/db.php';   // gives $conn, session_start(), json_out()

// ---- admins only ----
$uid = $_SESSION['user_id'] ?? null;
if (!$uid) {
    json_out(['success' => false, 'error' => 'Please log in.'], 401);
}
$st = $conn->prepare("SELECT role FROM users WHERE user_id = ?");
$uidInt = (int)$uid;
$st->bind_param("i", $uidInt);
$st->execute();
$me = $st->get_result()->fetch_assoc();
$st->close();
if (!$me || $me['role'] !== 'admin') {
    json_out(['success' => false, 'error' => 'Admins only.'], 403);
}

try {
    // ---- READ (JOIN-free counts with sub-selects = aggregation per row) ----
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        $rows = $conn->query("
            SELECT i.ingredient_id AS id,
                   i.ingredient_name AS name,
                   COALESCE(i.category, '') AS category,
                   COALESCE(i.default_unit, '') AS default_unit,
                   (SELECT COUNT(*) FROM recipe_ingredients ri WHERE ri.ingredient_id = i.ingredient_id) AS recipe_count,
                   (SELECT COUNT(*) FROM pantry_inventory p   WHERE p.ingredient_id  = i.ingredient_id) AS pantry_count
            FROM ingredients i
            ORDER BY i.ingredient_name
        ")->fetch_all(MYSQLI_ASSOC);
        foreach ($rows as &$r) {
            $r['id'] = (int)$r['id'];
            $r['recipe_count'] = (int)$r['recipe_count'];
            $r['pantry_count'] = (int)$r['pantry_count'];
        }
        unset($r);
        json_out(['success' => true, 'ingredients' => $rows]);
    }

    $in = json_decode(file_get_contents('php://input'), true) ?: [];
    $action = $in['action'] ?? '';

    // ---- DELETE ----
    if ($action === 'delete') {
        $id = (int)($in['id'] ?? 0);

        $st = $conn->prepare("
            SELECT (SELECT COUNT(*) FROM recipe_ingredients WHERE ingredient_id = ?) AS r,
                   (SELECT COUNT(*) FROM pantry_inventory   WHERE ingredient_id = ?) AS p
        ");
        $st->bind_param("ii", $id, $id);
        $st->execute();
        $use = $st->get_result()->fetch_assoc();
        $st->close();
        if ((int)$use['r'] > 0 || (int)$use['p'] > 0) {
            json_out(['success' => false,
                      'error' => "Can't delete: it is used in {$use['r']} recipe(s) and {$use['p']} pantry item(s)."], 409);
        }

        $st = $conn->prepare("DELETE FROM ingredients WHERE ingredient_id = ?");
        $st->bind_param("i", $id);
        $st->execute();
        $st->close();
        json_out(['success' => true]);
    }

    // ---- CREATE / UPDATE ----
    if ($action === 'save') {
        $id       = (int)($in['id'] ?? 0);
        $name     = trim($in['name'] ?? '');
        $category = trim($in['category'] ?? '');
        $unit     = trim($in['default_unit'] ?? '');

        if ($name === '' || text_len($name) > 100) {
            json_out(['success' => false, 'error' => 'Please enter an ingredient name (up to 100 characters).'], 400);
        }
        if ($unit === '' || text_len($unit) > 20) {
            json_out(['success' => false, 'error' => 'Please enter a default unit (for example: kg, pcs, tbsp).'], 400);
        }
        if (text_len($category) > 50) {
            json_out(['success' => false, 'error' => 'Category is too long (50 characters max).'], 400);
        }
        $categoryOrNull = $category === '' ? null : $category;

        // same name already used by a different ingredient?
        $st = $conn->prepare("SELECT ingredient_id FROM ingredients WHERE LOWER(ingredient_name) = LOWER(?) AND ingredient_id <> ?");
        $st->bind_param("si", $name, $id);
        $st->execute();
        $dup = $st->get_result()->fetch_assoc();
        $st->close();
        if ($dup) {
            json_out(['success' => false, 'error' => "\"$name\" already exists."], 409);
        }

        if ($id > 0) {
            $st = $conn->prepare("UPDATE ingredients SET ingredient_name = ?, category = ?, default_unit = ? WHERE ingredient_id = ?");
            $st->bind_param("sssi", $name, $categoryOrNull, $unit, $id);
            $st->execute();
            $st->close();
            json_out(['success' => true, 'id' => $id]);
        }

        $st = $conn->prepare("INSERT INTO ingredients (ingredient_name, category, default_unit) VALUES (?, ?, ?)");
        $st->bind_param("sss", $name, $categoryOrNull, $unit);
        $st->execute();
        $newId = (int)$conn->insert_id;
        $st->close();
        json_out(['success' => true, 'id' => $newId]);
    }

    json_out(['success' => false, 'error' => 'Unknown action.'], 400);

} catch (mysqli_sql_exception $e) {
    json_out(['success' => false, 'error' => 'Database error: ' . $e->getMessage()], 500);
}
