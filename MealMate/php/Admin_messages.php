<?php
// Admin_messages.php - admin-only: read, mark as read, and delete the messages users sent
// through the Contact Us form. (Run messages_setup.sql once first.)
require __DIR__ . '/db.php';   // gives $conn (mysqli), session_start() and json_out()

// ---- Only logged-in admins get past this point ----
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

try {
    // Find the table's id column and its date column (so this works with the table you already have)
    $pk = null;
    $dateCol = null;
    $hasNewColumns = false;
    foreach ($conn->query("SHOW COLUMNS FROM contact_messages")->fetch_all(MYSQLI_ASSOC) as $c) {
        if ($c['Key'] === 'PRI' && $pk === null) $pk = $c['Field'];
        if ($dateCol === null && preg_match('/timestamp|datetime|date/i', $c['Type'])) $dateCol = $c['Field'];
        if ($c['Field'] === 'is_read') $hasNewColumns = true;
    }
    if ($pk === null || !$hasNewColumns) {
        json_out(['success' => false, 'setup_needed' => true,
                  'error' => 'Setup needed: run messages_setup.sql once in phpMyAdmin (SQL tab), then reload this page.'], 500);
    }
    $pkq   = '`' . str_replace('`', '', $pk) . '`';
    $dateq = $dateCol ? '`' . str_replace('`', '', $dateCol) . '`' : "NULL";

    // ---- QUICK UNREAD COUNT (for the badge in the admin menus) ----
    if ($_SERVER['REQUEST_METHOD'] === 'GET' && isset($_GET['unread'])) {
        $n = (int)$conn->query("SELECT COUNT(*) AS n FROM contact_messages WHERE is_read = 0")->fetch_assoc()['n'];
        json_out(['success' => true, 'unread' => $n]);
    }

    // ---- LIST ----
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        $rows = $conn->query("
            SELECT $pkq AS id, name, email, message, topic, is_read, user_id, $dateq AS sent_at
            FROM contact_messages
            ORDER BY $pkq DESC
        ")->fetch_all(MYSQLI_ASSOC);

        $unread = 0;
        foreach ($rows as &$r) {
            $r['id'] = (int)$r['id'];
            $r['is_read'] = (int)$r['is_read'];
            $r['user_id'] = $r['user_id'] === null ? null : (int)$r['user_id'];
            if ($r['is_read'] === 0) $unread++;
        }
        unset($r);

        json_out(['success' => true, 'messages' => $rows, 'unread' => $unread]);
    }

    $in = json_decode(file_get_contents('php://input'), true) ?: [];
    $action = $in['action'] ?? '';
    $id = (int)($in['id'] ?? 0);

    if ($action === 'mark') {
        $isRead = !empty($in['is_read']) ? 1 : 0;
        $st = $conn->prepare("UPDATE contact_messages SET is_read = ? WHERE $pkq = ?");
        $st->bind_param("ii", $isRead, $id);
        $st->execute(); $st->close();
        json_out(['success' => true]);
    }

    if ($action === 'mark_all_read') {
        $conn->query("UPDATE contact_messages SET is_read = 1");
        json_out(['success' => true]);
    }

    if ($action === 'delete') {
        $st = $conn->prepare("DELETE FROM contact_messages WHERE $pkq = ?");
        $st->bind_param("i", $id);
        $st->execute(); $st->close();
        json_out(['success' => true]);
    }

    json_out(['success' => false, 'error' => 'Unknown action.']);

} catch (mysqli_sql_exception $e) {
    if (in_array($e->getCode(), [1146, 1054], true)) {
        json_out(['success' => false, 'setup_needed' => true,
                  'error' => 'Setup needed: run messages_setup.sql once in phpMyAdmin (SQL tab), then reload this page.'], 500);
    }
    json_out(['success' => false, 'error' => 'Database error: ' . $e->getMessage()], 500);
}