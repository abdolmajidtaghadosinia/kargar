<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_error('فقط POST مجاز است', 405);
}

$body = json_input();
$message = trim((string) ($body['message'] ?? ''));

if ($message === '') {
    json_error('پیام نمی‌تواند خالی باشد', 422);
}

repo()->saveSupportMessage(current_session_id(), $message);

json_ok();
