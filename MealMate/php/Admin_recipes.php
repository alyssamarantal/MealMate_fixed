<?php
// admin_recipes.php - admin-only: list / save (add or edit) / delete recipes
require __DIR__ . '/db.php';   // gives $conn (mysqli), session_start() and json_out()

// ASSUMPTION: your categories table is  categories(category_id, category_name).
// If yours is named differently, change it in the two queries marked [CATEGORIES] below.

// ---- 1. Only logged-in admins get past this point ----
$uid = $_SESSION['user_id'] ?? $_SESSION['id'] ?? null;
if (!$uid) {
    json_out(['success' => false, 'error' => 'Please log in.'], 401);
}
$uid = (int)$uid;

$st = $conn->prepare("SELECT role FROM users WHERE user_id = ?");
$st->bind_param("i", $uid);
$st->execute();
$me = $st->get_result()->fetch_assoc();
$st->close();
if (!$me || $me['role'] !== 'admin') {
    json_out(['success' => false, 'error' => 'Admins only.'], 403);
}

// Find an ingredient by name, or create it
function getIngredientId(mysqli $conn, string $name, string $unit): int {
    $st = $conn->prepare("SELECT ingredient_id FROM ingredients WHERE LOWER(ingredient_name) = LOWER(?) LIMIT 1");
    $st->bind_param("s", $name);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if ($row) return (int)$row['ingredient_id'];

    $st = $conn->prepare("INSERT INTO ingredients (ingredient_name, default_unit) VALUES (?, ?)");
    $st->bind_param("ss", $name, $unit);
    $st->execute();
    $id = (int)$conn->insert_id;
    $st->close();
    return $id;
}

try {

    // ---- 2. LIST ----
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        $recipes = $conn->query("
            SELECT r.recipe_id AS id, r.recipe_name AS name, r.category_id,
                   c.category_name AS category,                      -- [CATEGORIES]
                   r.description, r.instructions, r.estimated_cost,
                   r.servings, r.preparation_time, r.is_public, r.image
            FROM recipes r
            LEFT JOIN categories c ON c.category_id = r.category_id  -- [CATEGORIES]
            ORDER BY r.recipe_id DESC
        ")->fetch_all(MYSQLI_ASSOC);

        $rows = $conn->query("
            SELECT ri.recipe_id, i.ingredient_name AS name, ri.quantity, ri.unit
            FROM recipe_ingredients ri
            JOIN ingredients i ON i.ingredient_id = ri.ingredient_id
            ORDER BY i.ingredient_name
        ")->fetch_all(MYSQLI_ASSOC);

        $byRecipe = [];
        foreach ($rows as $r) {
            $byRecipe[$r['recipe_id']][] = [
                'name' => $r['name'], 'quantity' => (float)$r['quantity'], 'unit' => $r['unit']
            ];
        }
        foreach ($recipes as &$r) {
            $r['ingredients'] = $byRecipe[$r['id']] ?? [];
            $r['is_public'] = (int)$r['is_public'];
        }
        unset($r);

        $categories = $conn->query(
            "SELECT category_id AS id, category_name AS name FROM categories ORDER BY category_name"  // [CATEGORIES]
        )->fetch_all(MYSQLI_ASSOC);

        $names = array_column(
            $conn->query("SELECT ingredient_name FROM ingredients ORDER BY ingredient_name")->fetch_all(MYSQLI_ASSOC),
            'ingredient_name'
        );

        json_out(['success' => true, 'recipes' => $recipes, 'categories' => $categories, 'ingredient_names' => $names]);
    }

    $in = json_decode(file_get_contents('php://input'), true) ?: [];
    $action = $in['action'] ?? '';

    // ---- 3. DELETE ----
    if ($action === 'delete') {
        $id = (int)($in['id'] ?? 0);
        $conn->begin_transaction();
        $st = $conn->prepare("DELETE FROM recipe_ingredients WHERE recipe_id = ?");
        $st->bind_param("i", $id); $st->execute(); $st->close();
        $st = $conn->prepare("DELETE FROM recipes WHERE recipe_id = ?");
        $st->bind_param("i", $id); $st->execute(); $st->close();
        $conn->commit();
        json_out(['success' => true]);
    }

    // ---- 4. SAVE (add or edit) ----
    if ($action === 'save') {
        $id          = (int)($in['id'] ?? 0);
        $name        = trim($in['name'] ?? '');
        $categoryId  = (int)($in['category_id'] ?? 0);
        $description = trim($in['description'] ?? '');
        $description = $description === '' ? null : $description;
        $instructions = trim($in['instructions'] ?? '');
        $cost        = $in['estimated_cost'] ?? '';
        $servings    = (int)($in['servings'] ?? 0);
        $prep        = $in['preparation_time'] ?? '';
        $isPublic    = !empty($in['is_public']) ? 1 : 0;
        $image       = trim($in['image'] ?? '');
        $image       = $image === '' ? null : $image;
        $ingredients = is_array($in['ingredients'] ?? null) ? $in['ingredients'] : [];

        if ($name === '' || $categoryId <= 0 || $instructions === '') {
            json_out(['success' => false, 'error' => 'Name, category and instructions are required.']);
        }
        if (!is_numeric($cost) || $cost < 0 || $servings < 1 || !is_numeric($prep) || $prep < 0) {
            json_out(['success' => false, 'error' => 'Please check the cost, servings and preparation time.']);
        }
        $cost = (float)$cost;
        $prep = (int)$prep;

        // Clean the ingredient list
        $clean = [];
        foreach ($ingredients as $ing) {
            $n = trim($ing['name'] ?? '');
            $q = $ing['quantity'] ?? '';
            $u = trim($ing['unit'] ?? '');
            if ($n === '' || !is_numeric($q) || $q <= 0 || $u === '') {
                json_out(['success' => false, 'error' => 'Every ingredient needs a name, quantity and unit.']);
            }
            $clean[] = ['name' => $n, 'quantity' => (float)$q, 'unit' => $u];
        }
        if (!$clean) {
            json_out(['success' => false, 'error' => 'Add at least one ingredient.']);
        }

        $conn->begin_transaction();

        if ($id > 0) {
            $st = $conn->prepare("UPDATE recipes
                SET category_id=?, recipe_name=?, description=?, instructions=?, estimated_cost=?,
                    servings=?, preparation_time=?, is_public=?, image=?
                WHERE recipe_id=?");
            $st->bind_param("isssdiiisi", $categoryId, $name, $description, $instructions, $cost,
                            $servings, $prep, $isPublic, $image, $id);
            $st->execute(); $st->close();

            $st = $conn->prepare("DELETE FROM recipe_ingredients WHERE recipe_id = ?");
            $st->bind_param("i", $id); $st->execute(); $st->close();
        } else {
            $st = $conn->prepare("INSERT INTO recipes
                (user_id, category_id, recipe_name, description, instructions, estimated_cost,
                 servings, preparation_time, is_public, image)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
            $st->bind_param("iisssdiiis", $uid, $categoryId, $name, $description, $instructions, $cost,
                            $servings, $prep, $isPublic, $image);
            $st->execute();
            $id = (int)$conn->insert_id;
            $st->close();
        }

        $seen = [];
        $st = $conn->prepare("INSERT INTO recipe_ingredients (recipe_id, ingredient_id, quantity, unit) VALUES (?, ?, ?, ?)");
        foreach ($clean as $ing) {
            $ingId = getIngredientId($conn, $ing['name'], $ing['unit']);
            if (isset($seen[$ingId])) continue;      // same ingredient listed twice: keep the first
            $seen[$ingId] = true;
            $st->bind_param("iids", $id, $ingId, $ing['quantity'], $ing['unit']);
            $st->execute();
        }
        $st->close();

        $conn->commit();
        json_out(['success' => true, 'id' => $id]);
    }

    json_out(['success' => false, 'error' => 'Unknown action.']);

} catch (mysqli_sql_exception $e) {
    try { $conn->rollback(); } catch (Throwable $t) { /* ignore */ }
    json_out(['success' => false, 'error' => 'Database error: ' . $e->getMessage()], 500);
}