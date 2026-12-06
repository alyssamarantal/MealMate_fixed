<?php
// contact.php - receives the Contact Us form and saves it for the admin
require "db.php";   // gives $conn, session_start() and json_out()

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    json_out(["success" => false, "error" => "POST only."], 405);
}

$name    = trim($_POST["name"] ?? "");
$email   = trim($_POST["email"] ?? "");
$message = trim($_POST["message"] ?? "");
$topic   = trim($_POST["topic"] ?? "Other");

$allowedTopics = ["Suggestion", "Recipe request", "Problem", "Other"];
if (!in_array($topic, $allowedTopics, true)) {
    $topic = "Other";
}

if ($name === "" || $message === "" || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    json_out(["success" => false, "error" => "Please fill in all fields correctly."], 400);
}

// Message length: not too short (one letter is not a message) and not too long
$length = text_len($message);
if ($length < 10) {
    json_out(["success" => false, "error" => "Your message is too short. Please write at least 10 characters."], 400);
}
if ($length > 1000) {
    json_out(["success" => false, "error" => "Your message is too long. Please keep it under 1000 characters."], 400);
}

// If the sender is logged in, remember their account
$userId = !empty($_SESSION["user_id"]) ? (int)$_SESSION["user_id"] : null;

try {
    $stmt = $conn->prepare(
        "INSERT INTO contact_messages (name, email, message, topic, user_id) VALUES (?, ?, ?, ?, ?)"
    );
    $stmt->bind_param("ssssi", $name, $email, $message, $topic, $userId);
    $stmt->execute();
    $stmt->close();
} catch (mysqli_sql_exception $e) {
    json_out(["success" => false, "error" => "Could not save your message: " . $e->getMessage()], 500);
}

json_out(["success" => true]);