<?php
// planner.php - loads / saves the Budget Planner for the logged-in user
//   meals            -> table planner_meals
//   budget + spent   -> table planner_settings
// It looks at the real column names of those two tables, so it works with the tables you already have.
require __DIR__ . '/db.php';   // gives $conn (mysqli), session_start() and json_out()

$uid = $_SESSION['user_id'] ?? $_SESSION['id'] ?? null;
if (!$uid) {
    json_out(['success' => false, 'error' => 'Please log in.'], 401);
}
$uid = (int)$uid;

// first existing column from a list of possible names (case-insensitive)
function pick(array $cols, array $candidates) {
    $lower = [];
    foreach ($cols as $c) $lower[strtolower($c)] = $c;
    foreach ($candidates as $cand) {
        if (isset($lower[$cand])) return $lower[$cand];
    }
    return null;
}
function q($col) { return '`' . str_replace('`', '', $col) . '`'; }

try {
    $mealCols = array_column($conn->query("SHOW COLUMNS FROM planner_meals")->fetch_all(MYSQLI_ASSOC), 'Field');
    $setCols  = array_column($conn->query("SHOW COLUMNS FROM planner_settings")->fetch_all(MYSQLI_ASSOC), 'Field');

    // planner_meals
    $mUser = pick($mealCols, ['user_id']);
    $mName = pick($mealCols, ['meal_name', 'name', 'recipe_name', 'meal', 'title']);
    $mIng  = pick($mealCols, ['ingredients', 'ingredient_list', 'ingredient']);
    $mCost = pick($mealCols, ['cost', 'estimated_cost', 'meal_cost', 'price', 'amount', 'total_cost']);
    $mId   = pick($mealCols, ['meal_id', 'planner_meal_id', 'id']);

    // planner_settings
    $sUser   = pick($setCols, ['user_id']);
    $sBudget = pick($setCols, ['total_budget', 'budget', 'budget_amount', 'monthly_budget', 'weekly_budget']);
    $sExtra  = pick($setCols, ['extra_spent', 'spent_amount', 'amount_spent', 'spent', 'extra']);

    if (!$mUser || !$mName || !$mCost || !$sUser || !$sBudget) {
        json_out([
            'success' => false,
            'error'   => 'Column names not recognised. planner_meals has: ' . implode(', ', $mealCols) .
                         ' | planner_settings has: ' . implode(', ', $setCols)
        ], 500);
    }

    // ---------- LOAD ----------
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        $budget = 0.0;
        $extra  = 0.0;

        $sql = "SELECT " . q($sBudget) . " AS b" . ($sExtra ? ", " . q($sExtra) . " AS e" : "") .
               " FROM planner_settings WHERE " . q($sUser) . " = ? LIMIT 1";
        $st = $conn->prepare($sql);
        $st->bind_param("i", $uid);
        $st->execute();
        $row = $st->get_result()->fetch_assoc();
        $st->close();
        if ($row) {
            $budget = (float)$row['b'];
            $extra  = $sExtra ? (float)$row['e'] : 0.0;
        }

        $sql = "SELECT " . q($mName) . " AS n, " . ($mIng ? q($mIng) : "''") . " AS i, " . q($mCost) . " AS c" .
               " FROM planner_meals WHERE " . q($mUser) . " = ?" . ($mId ? " ORDER BY " . q($mId) . " ASC" : "");
        $st = $conn->prepare($sql);
        $st->bind_param("i", $uid);
        $st->execute();
        $meals = [];
        foreach ($st->get_result()->fetch_all(MYSQLI_ASSOC) as $m) {
            $meals[] = ['name' => $m['n'], 'ingredients' => $m['i'] ?? '', 'cost' => (float)$m['c']];
        }
        $st->close();

        json_out(['success' => true, 'budget' => $budget, 'extraSpent' => $extra, 'meals' => $meals]);
    }

    // ---------- SAVE ----------
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $in = json_decode(file_get_contents('php://input'), true);
        if (!is_array($in)) {
            json_out(['success' => false, 'error' => 'Invalid data.'], 400);
        }
        $budget = max(0, (float)($in['budget'] ?? 0));
        $extra  = max(0, (float)($in['extraSpent'] ?? 0));
        $meals  = is_array($in['meals'] ?? null) ? $in['meals'] : [];

        $conn->begin_transaction();

        // settings: update this user's row, or create it
        $st = $conn->prepare("SELECT 1 FROM planner_settings WHERE " . q($sUser) . " = ? LIMIT 1");
        $st->bind_param("i", $uid);
        $st->execute();
        $exists = (bool)$st->get_result()->fetch_row();
        $st->close();

        if ($exists) {
            if ($sExtra) {
                $st = $conn->prepare("UPDATE planner_settings SET " . q($sBudget) . " = ?, " . q($sExtra) . " = ? WHERE " . q($sUser) . " = ?");
                $st->bind_param("ddi", $budget, $extra, $uid);
            } else {
                $st = $conn->prepare("UPDATE planner_settings SET " . q($sBudget) . " = ? WHERE " . q($sUser) . " = ?");
                $st->bind_param("di", $budget, $uid);
            }
        } else {
            if ($sExtra) {
                $st = $conn->prepare("INSERT INTO planner_settings (" . q($sUser) . ", " . q($sBudget) . ", " . q($sExtra) . ") VALUES (?, ?, ?)");
                $st->bind_param("idd", $uid, $budget, $extra);
            } else {
                $st = $conn->prepare("INSERT INTO planner_settings (" . q($sUser) . ", " . q($sBudget) . ") VALUES (?, ?)");
                $st->bind_param("id", $uid, $budget);
            }
        }
        $st->execute();
        $st->close();

        // meals: replace this user's list with the one the page sent
        $st = $conn->prepare("DELETE FROM planner_meals WHERE " . q($mUser) . " = ?");
        $st->bind_param("i", $uid);
        $st->execute();
        $st->close();

        if ($mIng) {
            $st = $conn->prepare("INSERT INTO planner_meals (" . q($mUser) . ", " . q($mName) . ", " . q($mIng) . ", " . q($mCost) . ") VALUES (?, ?, ?, ?)");
        } else {
            $st = $conn->prepare("INSERT INTO planner_meals (" . q($mUser) . ", " . q($mName) . ", " . q($mCost) . ") VALUES (?, ?, ?)");
        }
        foreach ($meals as $m) {
            $name = trim((string)($m['name'] ?? ''));
            $ing  = trim((string)($m['ingredients'] ?? ''));
            $cost = (float)($m['cost'] ?? 0);
            if ($name === '' || $cost <= 0) continue;
            if ($mIng) $st->bind_param("issd", $uid, $name, $ing, $cost);
            else       $st->bind_param("isd", $uid, $name, $cost);
            $st->execute();
        }
        $st->close();

        $conn->commit();
        json_out(['success' => true]);
    }

    json_out(['success' => false, 'error' => 'Unsupported request.'], 405);

} catch (mysqli_sql_exception $e) {
    json_out(['success' => false, 'error' => 'Database error: ' . $e->getMessage()], 500);
}