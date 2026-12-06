<?php
// logout.php - ends the session
require "db.php";

$_SESSION = [];
if (ini_get("session.use_cookies")) {
    setcookie(session_name(), "", time() - 3600, "/");
}
session_destroy();

json_out(["success" => true]);