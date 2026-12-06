<?php
// upload_recipe_image.php - admin-only: saves a recipe photo and returns its path
require __DIR__ . '/db.php';   // gives $conn, session_start() and json_out()

// ---- 1. Only logged-in admins ----
$uid = $_SESSION['user_id'] ?? null;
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

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_out(['success' => false, 'error' => 'POST only.'], 405);
}

// ---- 2. Check the uploaded file ----
if (!isset($_FILES['image']) || $_FILES['image']['error'] !== UPLOAD_ERR_OK) {
    $code = $_FILES['image']['error'] ?? UPLOAD_ERR_NO_FILE;
    $msg = ($code === UPLOAD_ERR_INI_SIZE || $code === UPLOAD_ERR_FORM_SIZE)
        ? 'That photo is too big.'
        : 'No photo was received. Please try again.';
    json_out(['success' => false, 'error' => $msg]);
}

$file = $_FILES['image'];
if ($file['size'] > 2 * 1024 * 1024) {
    json_out(['success' => false, 'error' => 'That photo is too big. Please choose one under 2 MB.']);
}

// Look at the real file contents, not just the name (a .jpg name can hide anything)
$info = @getimagesize($file['tmp_name']);
$allowed = [
    IMAGETYPE_JPEG => 'jpg',
    IMAGETYPE_PNG  => 'png',
    IMAGETYPE_WEBP => 'webp'
];
if (!$info || !isset($allowed[$info[2]])) {
    json_out(['success' => false, 'error' => 'Please upload a JPG, PNG or WEBP picture.']);
}
$ext = $allowed[$info[2]];

// ---- 3. Save it in images/recipes/ with a random name ----
$folder = dirname(__DIR__) . '/images/recipes';
if (!is_dir($folder) && !mkdir($folder, 0775, true)) {
    json_out(['success' => false, 'error' => 'Could not create the images/recipes folder.'], 500);
}

$filename = 'recipe_' . date('Ymd_His') . '_' . bin2hex(random_bytes(4)) . '.' . $ext;
if (!move_uploaded_file($file['tmp_name'], $folder . '/' . $filename)) {
    json_out(['success' => false, 'error' => 'Could not save the photo.'], 500);
}

// This path is what gets stored in recipes.image
json_out(['success' => true, 'path' => 'images/recipes/' . $filename]);