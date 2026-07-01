<?php
declare(strict_types=1);

require_once __DIR__ . '/_bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_error('فقط POST مجاز است', 405);
}

$body = json_input();
$action = $body['action'] ?? '';
$sessionId = current_session_id();
$repo = repo();
$engine = chat_engine();

$caseRow = $repo->getOrCreateActiveCase($sessionId);
$caseId = (int) $caseRow['id'];

if ($action === 'init') {
    if ($repo->messageCount($caseId) === 0) {
        $greeting = $engine->greeting();
        $repo->addMessage($caseId, 'assistant', $greeting);

        $firstQuestion = ChatEngine::QUESTIONS[0];
        $firstText = $engine->phraseQuestion($firstQuestion, []);
        $repo->addMessage($caseId, 'assistant', $firstText, $firstQuestion['field']);
        $repo->updateCase($caseId, ['step' => 0]);
        $caseRow = $repo->getCaseById($caseId);
    }
    json_ok(case_state_payload($caseRow));
}

if ($action === 'answer') {
    if ($caseRow['status'] === 'ready') {
        json_error('گفتگو قبلاً تمام شده است', 409);
    }

    $step = (int) $caseRow['step'];
    $question = ChatEngine::QUESTIONS[$step] ?? null;
    $field = (string) ($body['field'] ?? '');

    if (!$question || $question['field'] !== $field) {
        json_error('سؤال با مرحلهٔ فعلی گفتگو همخوانی ندارد', 409);
    }

    try {
        $normalized = ChatEngine::normalizeAnswer($question, $body['value'] ?? null);
    } catch (InvalidArgumentException $e) {
        json_error('پاسخ نامعتبر است', 422);
    }

    $repo->addMessage($caseId, 'user', $normalized['display'], $field);

    $patch = match ($field) {
        'name' => ['name' => $normalized['value']],
        'employer' => ['employer' => $normalized['value']],
        'years' => ['years' => $normalized['value']],
        'salary' => ['salary' => $normalized['value']],
        'claims' => ['claims_json' => json_encode($normalized['value'], JSON_UNESCAPED_UNICODE)],
        'unpaidMonths' => ['unpaid_months' => $normalized['value']],
        'contract' => ['contract' => $normalized['value']],
        'docs' => ['docs_json' => json_encode($normalized['value'], JSON_UNESCAPED_UNICODE)],
        default => [],
    };
    if ($patch) {
        $repo->updateCase($caseId, $patch);
    }
    $caseRow = $repo->getCaseById($caseId);
    $data = CaseRepository::dataFromRow($caseRow);

    $nextIndex = ChatEngine::nextIndex($step, $data);

    if ($nextIndex < count(ChatEngine::QUESTIONS)) {
        $nextQuestion = ChatEngine::QUESTIONS[$nextIndex];
        $nextText = $engine->phraseQuestion($nextQuestion, answered_pairs($caseId));
        $repo->addMessage($caseId, 'assistant', $nextText, $nextQuestion['field']);
        $repo->updateCase($caseId, ['step' => $nextIndex]);
    } else {
        $total = ClaimsCalculator::build($data)['total'];
        $summaryText = $engine->summary($total, $data);
        $repo->addMessage($caseId, 'assistant', $summaryText);
        $repo->updateCase($caseId, ['step' => $nextIndex, 'status' => 'ready']);
    }

    $caseRow = $repo->getCaseById($caseId);
    json_ok(case_state_payload($caseRow));
}

if ($action === 'quick_fill') {
    $sample = [
        'name' => 'امیر سودبخش',
        'employer' => 'شرکت پویا صنعت',
        'years' => 4,
        'salary' => 12000000,
        'claims' => ['sanavat', 'eidi', 'morakhasi', 'maoq'],
        'unpaid_months' => 3,
        'contract' => 'کتبی',
        'docs' => ['فیش حقوقی', 'سابقهٔ بیمه'],
    ];

    $repo->updateCase($caseId, [
        'name' => $sample['name'],
        'employer' => $sample['employer'],
        'years' => $sample['years'],
        'salary' => $sample['salary'],
        'claims_json' => json_encode($sample['claims'], JSON_UNESCAPED_UNICODE),
        'unpaid_months' => $sample['unpaid_months'],
        'contract' => $sample['contract'],
        'docs_json' => json_encode($sample['docs'], JSON_UNESCAPED_UNICODE),
        'step' => count(ChatEngine::QUESTIONS) - 1,
        'status' => 'ready',
    ]);
    $repo->addMessage($caseId, 'user', '(تکمیل سریع با دادهٔ نمونه)');

    $caseRow = $repo->getCaseById($caseId);
    $data = CaseRepository::dataFromRow($caseRow);
    $total = ClaimsCalculator::build($data)['total'];
    $summaryText = $engine->summary($total, $data);
    $repo->addMessage($caseId, 'assistant', $summaryText);

    $caseRow = $repo->getCaseById($caseId);
    json_ok(case_state_payload($caseRow));
}

json_error('عملیات نامعتبر است', 400);
