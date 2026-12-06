<?php
// Admin_dashboard.php - admin-only overview numbers for Admin_dashboard.html
//   GET -> counts, chart data, most-used ingredients and the latest messages
require __DIR__ . '/db.php';   // gives $conn, session_start(), json_out()

// ---- admins only ----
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

// Each block runs on its own, so one missing table or column never blanks the whole dashboard.
$out = [
    'success' => true,
    'counts' => ['recipes' => 0, 'ingredients' => 0, 'users' => 0, 'unread' => 0, 'avgCost' => 0],
    'recipesByCategory' => [],
    'ingredientsByCategory' => [],
    'topIngredients' => [],
    'latestMessages' => [],
    'warnings' => [],
];

$one = static function (mysqli $c, string $sql) {
    $row = $c->query($sql)->fetch_assoc();
    return $row ? array_values($row)[0] : 0;
};

try {
    $out['counts']['recipes']     = (int)$one($conn, "SELECT COUNT(*) FROM recipes");
    $out['counts']['avgCost']     = round((float)$one($conn, "SELECT AVG(estimated_cost) FROM recipes"), 2);
    $out['recipesByCategory'] = $conn->query("
        SELECT COALESCE(c.category_name, 'Uncategorised') AS label, COUNT(*) AS total
        FROM recipes r
        LEFT JOIN categories c ON c.category_id = r.category_id
        GROUP BY label
        ORDER BY total DESC
    ")->fetch_all(MYSQLI_ASSOC);
} catch (mysqli_sql_exception $e) { $out['warnings'][] = 'Recipes: ' . $e->getMessage(); }

try {
    $out['counts']['ingredients'] = (int)$one($conn, "SELECT COUNT(*) FROM ingredients");
    $out['ingredientsByCategory'] = $conn->query("
        SELECT COALESCE(NULLIF(TRIM(category), ''), 'Uncategorised') AS label, COUNT(*) AS total
        FROM ingredients
        GROUP BY label
        ORDER BY total DESC
    ")->fetch_all(MYSQLI_ASSOC);
    $out['topIngredients'] = $conn->query("
        SELECT i.ingredient_name AS name, COUNT(*) AS total
        FROM recipe_ingredients ri
        JOIN ingredients i ON i.ingredient_id = ri.ingredient_id
        GROUP BY i.ingredient_id, i.ingredient_name
        ORDER BY total DESC, name
        LIMIT 5
    ")->fetch_all(MYSQLI_ASSOC);
} catch (mysqli_sql_exception $e) { $out['warnings'][] = 'Ingredients: ' . $e->getMessage(); }

try {
    $out['counts']['users'] = (int)$one($conn, "SELECT COUNT(*) FROM users WHERE role <> 'admin'");
} catch (mysqli_sql_exception $e) { $out['warnings'][] = 'Users: ' . $e->getMessage(); }

try {
    // same column detection as Admin_messages.php, so it works with the table you already have
    $pk = null; $dateCol = null; $hasRead = false;
    foreach ($conn->query("SHOW COLUMNS FROM contact_messages")->fetch_all(MYSQLI_ASSOC) as $c) {
        if ($c['Key'] === 'PRI' && $pk === null) $pk = $c['Field'];
        if ($dateCol === null && preg_match('/timestamp|datetime|date/i', $c['Type'])) $dateCol = $c['Field'];
        if ($c['Field'] === 'is_read') $hasRead = true;
    }
    if ($pk !== null && $hasRead) {
        $pkq   = '`' . str_replace('`', '', $pk) . '`';
        $dateq = $dateCol ? '`' . str_replace('`', '', $dateCol) . '`' : 'NULL';
        $out['counts']['unread'] = (int)$one($conn, "SELECT COUNT(*) FROM contact_messages WHERE is_read = 0");
        $rows = $conn->query("
            SELECT $pkq AS id, name, topic, message, is_read, $dateq AS sent_at
            FROM contact_messages
            ORDER BY $pkq DESC
            LIMIT 5
        ")->fetch_all(MYSQLI_ASSOC);
        foreach ($rows as &$r) { $r['is_read'] = (int)$r['is_read']; }
        unset($r);
        $out['latestMessages'] = $rows;
    } else {
        $out['warnings'][] = 'Messages: run messages_setup.sql once in phpMyAdmin.';
    }
} catch (mysqli_sql_exception $e) { $out['warnings'][] = 'Messages: ' . $e->getMessage(); }

json_out($out);