<?php
declare(strict_types=1);

error_reporting(E_ALL);
ini_set('display_errors', '0');

header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/../../src/Env.php';
require_once __DIR__ . '/../../src/Database.php';
require_once __DIR__ . '/../../src/Persian.php';
require_once __DIR__ . '/../../src/AvalAiClient.php';
require_once __DIR__ . '/../../src/ClaimsCalculator.php';
require_once __DIR__ . '/../../src/ChatEngine.php';
require_once __DIR__ . '/../../src/DocumentBuilder.php';
require_once __DIR__ . '/../../src/CaseRepository.php';

session_set_cookie_params([
    'lifetime' => 60 * 60 * 24 * 30,
    'path' => '/',
    'samesite' => 'Lax',
]);
session_start();

if (empty($_SESSION['session_id'])) {
    $_SESSION['session_id'] = bin2hex(random_bytes(16));
}

function current_session_id(): string
{
    return $_SESSION['session_id'];
}

function json_input(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || $raw === '') {
        return [];
    }
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function json_ok(array $data = []): never
{
    echo json_encode(['ok' => true] + $data, JSON_UNESCAPED_UNICODE);
    exit;
}

function json_error(string $message, int $status = 400): never
{
    http_response_code($status);
    echo json_encode(['ok' => false, 'error' => $message], JSON_UNESCAPED_UNICODE);
    exit;
}

function repo(): CaseRepository
{
    static $repo = null;
    if ($repo === null) {
        $repo = new CaseRepository(Database::pdo());
    }
    return $repo;
}

function chat_engine(): ChatEngine
{
    static $engine = null;
    if ($engine === null) {
        $engine = new ChatEngine(new AvalAiClient());
    }
    return $engine;
}

function find_question(string $field): ?array
{
    foreach (ChatEngine::QUESTIONS as $q) {
        if ($q['field'] === $field) {
            return $q;
        }
    }
    return null;
}

/** @return list<array{q:string,display:string}> */
function answered_pairs(int $caseId): array
{
    $rows = repo()->getUserAnsweredFields($caseId);
    $pairs = [];
    foreach ($rows as $r) {
        $q = $r['step_field'] ? find_question($r['step_field']) : null;
        if ($q) {
            $pairs[] = ['q' => $q['q'], 'display' => $r['text']];
        }
    }
    return $pairs;
}

function case_state_payload(array $caseRow): array
{
    $data = CaseRepository::dataFromRow($caseRow);
    $messages = repo()->getMessages((int) $caseRow['id']);
    $ready = $caseRow['status'] === 'ready';
    $step = (int) $caseRow['step'];
    $currentQuestion = (!$ready && isset(ChatEngine::QUESTIONS[$step])) ? ChatEngine::QUESTIONS[$step] : null;

    return [
        'caseId' => (int) $caseRow['id'],
        'messages' => array_map(
            static fn(array $m) => ['role' => $m['role'] === 'assistant' ? 'a' : 'u', 'text' => $m['text']],
            $messages
        ),
        'step' => $step,
        'ready' => $ready,
        'data' => $data,
        'currentQuestion' => $currentQuestion,
        'visibleTotal' => ChatEngine::visibleTotal($data),
        'answeredCount' => count(array_filter($messages, static fn($m) => $m['role'] === 'user')),
        'form' => [
            'docType' => $caseRow['form_doc_type'],
            'name' => $caseRow['form_name'],
            'employer' => $caseRow['form_employer'],
            'amount' => $caseRow['form_amount'],
            'notes' => $caseRow['form_notes'],
        ],
    ];
}

set_exception_handler(static function (Throwable $e): void {
    error_log('Unhandled: ' . $e->getMessage() . "\n" . $e->getTraceAsString());
    json_error('خطای داخلی سرور رخ داد. لطفاً دوباره تلاش کن.', 500);
});
