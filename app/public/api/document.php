<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';

$sessionId = current_session_id();
$repo = repo();
$caseRow = $repo->getOrCreateActiveCase($sessionId);
$caseId = (int) $caseRow['id'];

function form_from_case(array $caseRow): array
{
    return [
        'docType' => $caseRow['form_doc_type'] ?? '',
        'name' => $caseRow['form_name'] ?? '',
        'employer' => $caseRow['form_employer'] ?? '',
        'amount' => $caseRow['form_amount'] ?? '',
        'notes' => $caseRow['form_notes'] ?? '',
    ];
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $body = json_input();
    $form = [
        'docType' => trim((string) ($body['docType'] ?? '')),
        'name' => trim((string) ($body['name'] ?? '')),
        'employer' => trim((string) ($body['employer'] ?? '')),
        'amount' => trim((string) ($body['amount'] ?? '')),
        'notes' => trim((string) ($body['notes'] ?? '')),
    ];

    $repo->updateCase($caseId, [
        'form_doc_type' => $form['docType'] ?: null,
        'form_name' => $form['name'] ?: null,
        'form_employer' => $form['employer'] ?: null,
        'form_amount' => $form['amount'] ?: null,
        'form_notes' => $form['notes'] ?: null,
    ]);
    $caseRow = $repo->getCaseById($caseId);
    $chatData = CaseRepository::dataFromRow($caseRow);
    $ready = $caseRow['status'] === 'ready';

    if (!DocumentBuilder::canGenerate($chatData, $form, $ready)) {
        json_error('برای ساخت سند، «نام» و «مبلغ مطالبه» را وارد کن یا با دستیار گفتگو کن', 422);
    }

    if (!$ready) {
        $repo->updateCase($caseId, ['status' => 'ready']);
        $caseRow = $repo->getCaseById($caseId);
    }

    $doc = DocumentBuilder::build($chatData, $form);
    $repo->saveDocument($caseId, [
        'docType' => $doc['docTitle'],
        'docName' => $doc['docName'],
        'docEmployer' => $doc['docEmployer'],
        'total' => $doc['docTotal'],
        'items' => $doc['docItems'],
        'articles' => $doc['articles'],
        'claimsList' => $doc['claimsList'],
        'narrativeKind' => $doc['narrativeKind'],
    ]);

    json_ok(['document' => $doc]);
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $chatData = CaseRepository::dataFromRow($caseRow);
    $form = form_from_case($caseRow);
    $ready = $caseRow['status'] === 'ready';

    if (!DocumentBuilder::canGenerate($chatData, $form, $ready)) {
        json_error('هنوز سندی آماده نشده است', 404);
    }

    json_ok(['document' => DocumentBuilder::build($chatData, $form)]);
}

json_error('متد نامعتبر است', 405);
