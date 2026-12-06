<?php
// recipes.php - public: list of the recipes the admin marked "Public" (used by recipes.html)
require __DIR__ . '/db.php';   // gives $conn (mysqli) and json_out()

try {
    $recipes = $conn->query("
        SELECT r.recipe_id AS id, r.recipe_name AS name, c.category_name AS category,
               r.description, r.instructions, r.estimated_cost,
               r.servings, r.preparation_time, r.image
        FROM recipes r
        LEFT JOIN categories c ON c.category_id = r.category_id
        WHERE r.is_public = 1
        ORDER BY r.recipe_id DESC
    ")->fetch_all(MYSQLI_ASSOC);

    $rows = $conn->query("
        SELECT ri.recipe_id, i.ingredient_name AS name, COALESCE(NULLIF(TRIM(i.category), ''), 'Other') AS food_group,
               ri.quantity, ri.unit
        FROM recipe_ingredients ri
        JOIN ingredients i ON i.ingredient_id = ri.ingredient_id
        JOIN recipes r ON r.recipe_id = ri.recipe_id
        WHERE r.is_public = 1
        ORDER BY i.ingredient_name
    ")->fetch_all(MYSQLI_ASSOC);

    // Pantry essentials: assumed to be in every kitchen, so they are not shown as ingredients to pick
    $stapleWords = ['salt', 'oil', 'cooking oil', 'vegetable oil', 'water'];
    // Order of the food-group dropdowns (same list as the pantry's category menu)
    $groups = ['Vegetables', 'Fruits', 'Meat', 'Seafood', 'Canned goods', 'Dairy', 'Grains', 'Condiments'];

    $byRecipe = [];
    $staples = [];
    foreach ($rows as $row) {
        $isStaple = in_array(strtolower(trim($row['name'])), $stapleWords, true);
        if ($isStaple) { $staples[strtolower(trim($row['name']))] = trim($row['name']); }
        $byRecipe[$row['recipe_id']][] = [
            'name' => $row['name'], 'quantity' => (float)$row['quantity'], 'unit' => $row['unit'],
            'group' => $row['food_group'], 'is_staple' => $isStaple ? 1 : 0
        ];
        // any category the admin made up still gets its own dropdown
        if ($row['food_group'] !== 'Other' && !in_array($row['food_group'], $groups, true)) { $groups[] = $row['food_group']; }
    }
    foreach ($recipes as &$r) {
        $r['ingredients'] = $byRecipe[$r['id']] ?? [];
    }
    unset($r);

    json_out(['success' => true, 'recipes' => $recipes, 'groups' => $groups, 'staples' => array_values($staples)]);

} catch (mysqli_sql_exception $e) {
    json_out(['success' => false, 'error' => 'Database error: ' . $e->getMessage()], 500);
}