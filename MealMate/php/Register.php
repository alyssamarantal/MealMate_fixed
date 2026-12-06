<?php
// register.php - creates a new account
// The "Full name" box is saved in the users.username column.
require "db.php";

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    json_out(["success" => false, "error" => "POST only."], 405);
}

$username = trim($_POST["name"] ?? "");
$email    = strtolower(trim($_POST["email"] ?? ""));
$password = $_POST["password"] ?? "";
$confirm  = $_POST["confirm"] ?? "";

if ($username === "" || text_len($username) > 50) {
    json_out(["success" => false, "error" => "Please enter your name (up to 50 characters)."], 400);
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 100) {
    json_out(["success" => false, "error" => "Please enter a valid email address."], 400);
}
if (strlen($password) < 8) {
    json_out(["success" => false, "error" => "Password must be at least 8 characters."], 400);
}
if ($password !== $confirm) {
    json_out(["success" => false, "error" => "Passwords do not match."], 400);
}

// Is the email already used?
$check = $conn->prepare("SELECT user_id FROM users WHERE email = ?");
$check->bind_param("s", $email);
$check->execute();
$check->store_result();
if ($check->num_rows > 0) {
    json_out(["success" => false, "error" => "That email is already registered. Try logging in."], 409);
}
$check->close();

// Is the name already used? (username must be unique in your table)
$check = $conn->prepare("SELECT user_id FROM users WHERE username = ?");
$check->bind_param("s", $username);
$check->execute();
$check->store_result();
if ($check->num_rows > 0) {
    json_out(["success" => false, "error" => "That name is already taken. Please add a middle initial or a number."], 409);
}
$check->close();

// Scramble the password (never store the real one), then save the user
$hash = password_hash($password, PASSWORD_DEFAULT);

try {
    $stmt = $conn->prepare("INSERT INTO users (username, email, password) VALUES (?, ?, ?)");
    $stmt->bind_param("sss", $username, $email, $hash);
    $stmt->execute();
} catch (mysqli_sql_exception $e) {
    if ($e->getCode() == 1062) {   // duplicate (two people registering at the same moment)
        json_out(["success" => false, "error" => "That name or email is already registered."], 409);
    }
    throw $e;
}

// Log the new user in right away, so they don't have to type their details again
$newId = $conn->insert_id;
session_regenerate_id(true);
$_SESSION["user_id"]   = $newId;
$_SESSION["user_name"] = $username;

json_out(["success" => true, "name" => $username]);