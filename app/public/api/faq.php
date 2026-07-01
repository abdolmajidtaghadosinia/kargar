<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    json_error('فقط GET مجاز است', 405);
}

$pdo = Database::pdo();

$cats = $pdo->query('SELECT `key`, label FROM faq_categories ORDER BY sort_order ASC')->fetchAll();

$items = $pdo->query(
    'SELECT i.id, i.category_key AS cat, c.label AS catLabel, i.question AS q, i.answer AS a
     FROM faq_items i JOIN faq_categories c ON c.`key` = i.category_key
     ORDER BY i.sort_order ASC'
)->fetchAll();

json_ok(['categories' => $cats, 'items' => $items]);
