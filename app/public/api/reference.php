<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    json_error('فقط GET مجاز است', 405);
}

$pdo = Database::pdo();

$laws = $pdo->query(
    'SELECT article_no AS n, title AS t, description AS d FROM laws ORDER BY sort_order ASC'
)->fetchAll();

$docTypes = $pdo->query(
    'SELECT title AS t, description AS d FROM doc_types ORDER BY sort_order ASC'
)->fetchAll();

$eduTopics = $pdo->query(
    'SELECT title FROM edu_topics ORDER BY sort_order ASC'
)->fetchAll(PDO::FETCH_COLUMN);

json_ok(['laws' => $laws, 'docTypes' => $docTypes, 'eduTopics' => $eduTopics]);
