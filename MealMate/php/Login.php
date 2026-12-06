<?php
// login.php - checks email + password and starts a session
require "db.php";

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    json_out(["success" => false, "error" => "POST only."], 405);
}

$email    = strtolower(trim($_POST["email"] ?? ""));
$password = $_POST["password"] ?? "";
$remember = !empty($_POST["remember"]);

if ($email === "" || $password === "") {
    json_out(["success" => false, "error" => "Please enter your email and password."], 400);
}

$stmt = $conn->prepare("SELECT user_id, username, password, role FROM users WHERE email = ?");
$stmt->bind_param("s", $email);
$stmt->execute();
$stmt->bind_result($id, $username, $hash, $role);
$found = $stmt->fetch();
$stmt->close();

if (!$found || !password_verify($password, $hash)) {
    json_out(["success" => false, "error" => "Incorrect email or password."], 401);
}

session_regenerate_id(true);
$_SESSION["user_id"]   = $id;
$_SESSION["user_name"] = $username;
$_SESSION["role"]      = $role;

// "Remember me"
if ($remember) {
    setcookie(session_name(), session_id(), [
        "expires"  => time() + 30 * 24 * 60 * 60,
        "path"     => "/",
        "httponly" => true,
        "samesite" => "Lax"
    ]);
}

json_out([
    "success"  => true,
    "name"     => $username,
    "role"     => $role,
    "redirect" => ($role === "admin") ? "Admin_recipes.html" : "index.html"
]);