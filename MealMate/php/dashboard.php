
<?php
// dashboard.php
// Retrieves the logged-in user's pantry and budget planner information.

require __DIR__ . '/db.php';

// Use the same user ID handling as planner.php
$uid = $_SESSION['user_id'] ?? $_SESSION['id'] ?? null;

if (!$uid) {
    json_out([
        'success' => false,
        'error' => 'Please log in to see your dashboard.'
    ], 401);
}

if (($_SESSION['role'] ?? 'user') === 'admin') {
    json_out([
        'success' => false,
        'error' => 'Admins use the admin dashboard.'
    ], 403);
}

$uid = (int)$uid;

// Find an existing database column using possible names.
$pickColumn = static function (array $columns, array $candidates) {
    $lower = [];

    foreach ($columns as $column) {
        $lower[strtolower($column)] = $column;
    }

    foreach ($candidates as $candidate) {
        if (isset($lower[strtolower($candidate)])) {
            return $lower[strtolower($candidate)];
        }
    }

    return null;
};

// Safely quote database column names.
$quoteColumn = static function ($column) {
    return '`' . str_replace('`', '', $column) . '`';
};

try {
    $out = [
        'success' => true,
        'name' => $_SESSION['user_name'] ?? '',
        'pantryCount' => 0,
        'pantryByCategory' => [],
        'expiring' => [],
        'planner' => [
            'budget' => 0,
            'extra' => 0,
            'meals' => 0,
            'planned' => 0
        ]
    ];

    // ==========================================
    // 1. PANTRY COUNT
    // ==========================================

    $st = $conn->prepare("
        SELECT COUNT(*) AS n
        FROM pantry_inventory
        WHERE user_id = ?
    ");

    $st->bind_param("i", $uid);
    $st->execute();

    $row = $st->get_result()->fetch_assoc();

    $out['pantryCount'] = (int)$row['n'];

    $st->close();

    // ==========================================
    // 2. PANTRY BY CATEGORY
    // ==========================================

    $st = $conn->prepare("
        SELECT
            COALESCE(i.category, 'Other') AS label,
            COUNT(*) AS total
        FROM pantry_inventory p
        JOIN ingredients i
            ON i.ingredient_id = p.ingredient_id
        WHERE p.user_id = ?
        GROUP BY COALESCE(i.category, 'Other')
        ORDER BY total DESC
    ");

    $st->bind_param("i", $uid);
    $st->execute();

    $out['pantryByCategory'] =
        $st->get_result()->fetch_all(MYSQLI_ASSOC);

    $st->close();

    // ==========================================
    // 3. EXPIRING PANTRY ITEMS
    // ==========================================

    $st = $conn->prepare("
        SELECT
            i.ingredient_name AS name,
            p.quantity,
            p.unit,
            p.expiration_date,
            DATEDIFF(p.expiration_date, CURDATE()) AS days_left
        FROM pantry_inventory p
        JOIN ingredients i
            ON i.ingredient_id = p.ingredient_id
        WHERE p.user_id = ?
          AND p.expiration_date IS NOT NULL
          AND p.expiration_date <= DATE_ADD(CURDATE(), INTERVAL 7 DAY)
        ORDER BY p.expiration_date
        LIMIT 10
    ");

    $st->bind_param("i", $uid);
    $st->execute();

    $out['expiring'] =
        $st->get_result()->fetch_all(MYSQLI_ASSOC);

    $st->close();

    // ==========================================
    // 4. BUDGET PLANNER
    // ==========================================

    try {

        // Get actual column names from planner tables.
        $mealColumns = array_column(
            $conn->query("SHOW COLUMNS FROM planner_meals")
                ->fetch_all(MYSQLI_ASSOC),
            'Field'
        );

        $settingColumns = array_column(
            $conn->query("SHOW COLUMNS FROM planner_settings")
                ->fetch_all(MYSQLI_ASSOC),
            'Field'
        );

        // Detect planner_meals columns.
        $mealUser = $pickColumn(
            $mealColumns,
            ['user_id']
        );

        $mealName = $pickColumn(
            $mealColumns,
            ['meal_name', 'name', 'recipe_name', 'meal', 'title']
        );

        $mealCost = $pickColumn(
            $mealColumns,
            ['cost', 'estimated_cost', 'meal_cost', 'price', 'amount', 'total_cost']
        );

        // Detect planner_settings columns.
        $settingUser = $pickColumn(
            $settingColumns,
            ['user_id']
        );

        $settingBudget = $pickColumn(
            $settingColumns,
            ['total_budget', 'budget', 'budget_amount', 'monthly_budget', 'weekly_budget']
        );

        $settingExtra = $pickColumn(
            $settingColumns,
            ['extra_spent', 'spent_amount', 'amount_spent', 'spent', 'extra']
        );

        // Make sure the required columns exist.
        if (
            !$mealUser ||
            !$mealName ||
            !$mealCost ||
            !$settingUser ||
            !$settingBudget
        ) {
            throw new Exception(
                'The planner database columns could not be identified. ' .
                'Please check planner_meals and planner_settings.'
            );
        }

        // ------------------------------------------
        // GET TOTAL BUDGET AND EXTRA SPENDING
        // ------------------------------------------

        $budgetSQL = "
            SELECT
                COALESCE(" . $quoteColumn($settingBudget) . ", 0) AS budget,
                " . (
                    $settingExtra
                        ? "COALESCE(" . $quoteColumn($settingExtra) . ", 0)"
                        : "0"
                ) . " AS extra
            FROM planner_settings
            WHERE " . $quoteColumn($settingUser) . " = ?
            LIMIT 1
        ";

        $st = $conn->prepare($budgetSQL);
        $st->bind_param("i", $uid);
        $st->execute();

        $budgetRow = $st->get_result()->fetch_assoc();

        if ($budgetRow) {
            $out['planner']['budget'] =
                (float)$budgetRow['budget'];

            $out['planner']['extra'] =
                (float)$budgetRow['extra'];
        }

        $st->close();

        // ------------------------------------------
        // GET NUMBER OF MEALS AND TOTAL MEAL COST
        // ------------------------------------------

        $mealSQL = "
            SELECT
                COUNT(*) AS meal_count,
                COALESCE(SUM(" . $quoteColumn($mealCost) . "), 0) AS total_cost
            FROM planner_meals
            WHERE " . $quoteColumn($mealUser) . " = ?
        ";

        $st = $conn->prepare($mealSQL);
        $st->bind_param("i", $uid);
        $st->execute();

        $mealRow = $st->get_result()->fetch_assoc();

        $out['planner']['meals'] =
            (int)$mealRow['meal_count'];

        $out['planner']['planned'] =
            (float)$mealRow['total_cost'];

        $st->close();

    } catch (Throwable $plannerError) {

        // Keep the dashboard working even if planner tables
        // have not been installed or their structure is incorrect.
        $out['planner']['error'] = $plannerError->getMessage();
    }

    // ==========================================
    // 5. RETURN DASHBOARD DATA
    // ==========================================

    json_out($out);

} catch (Throwable $e) {

    json_out([
        'success' => false,
        'error' => 'Dashboard error: ' . $e->getMessage()
    ], 500);
}
