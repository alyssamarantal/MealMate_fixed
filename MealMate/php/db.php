<?php
// db.php - the connection to MySQL
$host = "localhost";
$user = "root";
$pass = "12345678";            // <-- put your MySQL password between the quotes
$name = "mealmate";
$port = 3306;

session_start();

function json_out($data, $code = 200) {
    http_response_code($code);
    header("Content-Type: application/json");
    echo json_encode($data);
    exit;
}

function text_len($s) {
    return function_exists("mb_strlen") ? mb_strlen($s, "UTF-8") : strlen($s);
}

mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

try {
    $conn = new mysqli($host, $user, $pass, $name, $port);
    $conn->set_charset("utf8mb4");
} catch (mysqli_sql_exception $e) {
    http_response_code(500);
    header("Content-Type: application/json");
    echo json_encode([
        "success" => false,
        "error" => "Database connection failed: " . $e->getMessage()
    ]);
    exit;
}