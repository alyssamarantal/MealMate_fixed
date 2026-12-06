
<?php
// pantry.php - list / add / update / delete pantry items
// for the logged-in user.

require __DIR__ . '/db.php';

// ==========================================
// 1. CHECK LOGGED-IN USER
// ==========================================

$uid = $_SESSION['user_id'] ?? $_SESSION['id'] ?? null;

if (!$uid) {
    json_out([
        'success' => false,
        'error' => 'Please log in.'
    ], 401);
}

$uid = (int)$uid;


// ==========================================
// 2. FIND OR CREATE INGREDIENT
// ==========================================

function getIngredientId(
    mysqli $conn,
    string $name,
    string $category,
    string $unit
): int {

    $st = $conn->prepare("
        SELECT ingredient_id
        FROM ingredients
        WHERE LOWER(ingredient_name) = LOWER(?)
        LIMIT 1
    ");

    $st->bind_param("s", $name);
    $st->execute();

    $row = $st->get_result()->fetch_assoc();
    $st->close();

    if ($row) {

        $id = (int)$row['ingredient_id'];

        $up = $conn->prepare("
            UPDATE ingredients
            SET category = ?
            WHERE ingredient_id = ?
        ");

        $up->bind_param("si", $category, $id);
        $up->execute();
        $up->close();

        return $id;
    }

    $st = $conn->prepare("
        INSERT INTO ingredients
            (ingredient_name, default_unit, category)
        VALUES (?, ?, ?)
    ");

    $st->bind_param("sss", $name, $unit, $category);
    $st->execute();

    $id = (int)$conn->insert_id;

    $st->close();

    return $id;
}


// ==========================================
// 3. VALIDATE EXPIRATION DATE
// ==========================================

function validateExpirationDate(?string $expirationDate): void {

    // Expiration date is optional.
    if ($expirationDate === null || $expirationDate === '') {
        return;
    }

    // Check correct YYYY-MM-DD format.
    $dateObject = DateTime::createFromFormat(
        '!Y-m-d',
        $expirationDate
    );

    $dateErrors = DateTime::getLastErrors();

    $validDate = $dateObject !== false
        && $dateObject->format('Y-m-d') === $expirationDate
        && (
            $dateErrors === false ||
            (
                $dateErrors['warning_count'] === 0 &&
                $dateErrors['error_count'] === 0
            )
        );

    if (!$validDate) {
        json_out([
            'success' => false,
            'error' => 'Please enter a valid expiration date.'
        ], 400);
    }

    // Compare against today's date using the server's timezone.
    $today = date('Y-m-d');

    if ($expirationDate < $today) {
        json_out([
            'success' => false,
            'error' => 'Past dates are not allowed. Please select today or a future date.'
        ], 400);
    }
}


try {

    // ==========================================
    // 4. LIST PANTRY ITEMS
    // ==========================================

    if ($_SERVER['REQUEST_METHOD'] === 'GET') {

        $st = $conn->prepare("
            SELECT
                p.pantry_id AS id,
                i.ingredient_name AS name,
                COALESCE(i.category, 'Other') AS category,
                p.quantity,
                p.unit,
                p.expiration_date
            FROM pantry_inventory p
            JOIN ingredients i
                ON i.ingredient_id = p.ingredient_id
            WHERE p.user_id = ?
            ORDER BY p.updated_at DESC
        ");

        $st->bind_param("i", $uid);
        $st->execute();

        $items = $st->get_result()->fetch_all(MYSQLI_ASSOC);

        $st->close();

        json_out([
            'success' => true,
            'items' => $items
        ]);
    }


    // ==========================================
    // 5. RECEIVE JSON REQUEST
    // ==========================================

    $in = json_decode(
        file_get_contents('php://input'),
        true
    ) ?: [];

    $action = $in['action'] ?? '';


    // ==========================================
    // 6. DELETE PANTRY ITEM
    // ==========================================

    if ($action === 'delete') {

        $id = (int)($in['id'] ?? 0);

        $st = $conn->prepare("
            DELETE FROM pantry_inventory
            WHERE pantry_id = ?
              AND user_id = ?
        ");

        $st->bind_param("ii", $id, $uid);
        $st->execute();
        $st->close();

        json_out([
            'success' => true
        ]);
    }


    // ==========================================
    // 7. GET AND VALIDATE INPUT
    // ==========================================

    $name = trim($in['name'] ?? '');
    $category = trim($in['category'] ?? '');
    $quantity = $in['quantity'] ?? '';
    $unit = trim($in['unit'] ?? '');

    $exp = !empty($in['expiration_date'])
        ? trim($in['expiration_date'])
        : null;


    // Validate required fields.
    if (
        $name === '' ||
        $category === '' ||
        $unit === '' ||
        !is_numeric($quantity) ||
        $quantity <= 0
    ) {

        json_out([
            'success' => false,
            'error' => 'Please complete all required fields.'
        ], 400);
    }

    // IMPORTANT: Validate expiration date before
    // creating or updating any ingredient records.

    validateExpirationDate($exp);

    $quantity = (float)$quantity;


    // ==========================================
    // 8. FIND OR CREATE INGREDIENT
    // ==========================================

    $ingredientId = getIngredientId(
        $conn,
        $name,
        $category,
        $unit
    );


    // ==========================================
    // 9. ADD PANTRY ITEM
    // ==========================================

    if ($action === 'add') {

        // Check if the ingredient already exists
        // in this user's pantry.

        $st = $conn->prepare("
            SELECT
                pantry_id,
                quantity,
                unit,
                expiration_date
            FROM pantry_inventory
            WHERE user_id = ?
              AND ingredient_id = ?
        ");

        $st->bind_param("ii", $uid, $ingredientId);
        $st->execute();

        $existing = $st->get_result()->fetch_assoc();

        $st->close();


        if ($existing) {

            // Prevent merging different units.
            if (strcasecmp($existing['unit'], $unit) !== 0) {

                json_out([
                    'success' => false,
                    'error' => "$name is already in your pantry in {$existing['unit']}. Edit that item instead, or use the same unit."
                ], 400);
            }

            // Add the new quantity to the existing quantity.
            $newQty = round(
                (float)$existing['quantity'] + $quantity,
                2
            );

            // Preserve the existing expiration date
            // unless the new valid date is earlier.
            $newExp = $existing['expiration_date'];

            if (
                $exp !== null &&
                ($newExp === null || $exp < $newExp)
            ) {
                $newExp = $exp;
            }

            $pid = (int)$existing['pantry_id'];

            $st = $conn->prepare("
                UPDATE pantry_inventory
                SET quantity = ?,
                    expiration_date = ?
                WHERE pantry_id = ?
                  AND user_id = ?
            ");

            $st->bind_param(
                "dsii",
                $newQty,
                $newExp,
                $pid,
                $uid
            );

            $st->execute();
            $st->close();

            json_out([
                'success' => true,
                'id' => $pid,
                'merged' => true
            ]);
        }


        // Insert a new pantry item.
        $st = $conn->prepare("
            INSERT INTO pantry_inventory
                (user_id, ingredient_id, quantity, unit, expiration_date)
            VALUES (?, ?, ?, ?, ?)
        ");

        $st->bind_param(
            "iidss",
            $uid,
            $ingredientId,
            $quantity,
            $unit,
            $exp
        );

        $st->execute();

        $newId = (int)$conn->insert_id;

        $st->close();

        json_out([
            'success' => true,
            'id' => $newId,
            'merged' => false
        ]);
    }


    // ==========================================
    // 10. UPDATE PANTRY ITEM
    // ==========================================

    if ($action === 'update') {

        $pid = (int)($in['id'] ?? 0);

        // Check whether another row already contains
        // the same ingredient.

        $st = $conn->prepare("
            SELECT pantry_id
            FROM pantry_inventory
            WHERE user_id = ?
              AND ingredient_id = ?
              AND pantry_id <> ?
        ");

        $st->bind_param(
            "iii",
            $uid,
            $ingredientId,
            $pid
        );

        $st->execute();

        $clash = $st->get_result()->fetch_assoc();

        $st->close();


        if ($clash) {

            json_out([
                'success' => false,
                'error' => "$name is already in your pantry. Edit that item instead."
            ], 400);
        }


        // Update the existing pantry item.
        $st = $conn->prepare("
            UPDATE pantry_inventory
            SET ingredient_id = ?,
                quantity = ?,
                unit = ?,
                expiration_date = ?
            WHERE pantry_id = ?
              AND user_id = ?
        ");

        $st->bind_param(
            "idssii",
            $ingredientId,
            $quantity,
            $unit,
            $exp,
            $pid,
            $uid
        );

        $st->execute();
        $st->close();

        json_out([
            'success' => true
        ]);
    }


    // ==========================================
    // 11. UNKNOWN ACTION
    // ==========================================

    json_out([
        'success' => false,
        'error' => 'Unknown action.'
    ], 400);


} catch (mysqli_sql_exception $e) {

    if ($e->getCode() === 1062) {

        json_out([
            'success' => false,
            'error' => 'That ingredient is already in your pantry.'
        ], 400);
    }

    json_out([
        'success' => false,
        'error' => 'Database error: ' . $e->getMessage()
    ], 500);
}
