<?php
// me.php - tells the pages whether someone is logged in (used for the nav bar and the budget planner)
require "db.php";

if (!empty($_SESSION["user_id"])) {
    json_out([
        "loggedIn" => true,
        "id"       => (int) $_SESSION["user_id"],
        "name"     => $_SESSION["user_name"] ?? "",
        "role"     => $_SESSION["role"] ?? "user"
    ]);
}

json_out(["loggedIn" => false]);
