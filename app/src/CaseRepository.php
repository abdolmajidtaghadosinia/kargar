<?php
declare(strict_types=1);

/**
 * Persistence for the anonymous demo session, its in-progress case
 * (chat + form intake data) and the chat transcript.
 */
final class CaseRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function ensureSession(string $sessionId): void
    {
        $stmt = $this->pdo->prepare('SELECT id FROM sessions WHERE id = ?');
        $stmt->execute([$sessionId]);
        if ($stmt->fetchColumn() === false) {
            $ins = $this->pdo->prepare('INSERT INTO sessions (id) VALUES (?)');
            $ins->execute([$sessionId]);
        }
    }

    /** One active case per session, created lazily — mirrors the prototype's single in-memory state. */
    public function getOrCreateActiveCase(string $sessionId): array
    {
        $this->ensureSession($sessionId);

        $stmt = $this->pdo->prepare(
            'SELECT * FROM cases WHERE session_id = ? ORDER BY id DESC LIMIT 1'
        );
        $stmt->execute([$sessionId]);
        $row = $stmt->fetch();
        if ($row) {
            return $row;
        }

        $ins = $this->pdo->prepare(
            'INSERT INTO cases (session_id, step, status, claims_json, docs_json) VALUES (?, 0, "in_progress", "[]", "[]")'
        );
        $ins->execute([$sessionId]);
        $id = (int) $this->pdo->lastInsertId();

        return $this->getCaseById($id);
    }

    public function getCaseById(int $id): array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM cases WHERE id = ?');
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        if (!$row) {
            throw new RuntimeException('case not found');
        }
        return $row;
    }

    public function updateCase(int $caseId, array $patch): void
    {
        if (!$patch) {
            return;
        }
        $sets = [];
        $values = [];
        foreach ($patch as $col => $val) {
            $sets[] = "`{$col}` = ?";
            $values[] = $val;
        }
        $values[] = $caseId;
        $sql = 'UPDATE cases SET ' . implode(', ', $sets) . ' WHERE id = ?';
        $this->pdo->prepare($sql)->execute($values);
    }

    public function addMessage(int $caseId, string $role, string $text, ?string $stepField = null): void
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO messages (case_id, role, text, step_field) VALUES (?, ?, ?, ?)'
        );
        $stmt->execute([$caseId, $role, $text, $stepField]);
    }

    /** @return list<array{role:string,text:string}> */
    public function getMessages(int $caseId): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT role, text FROM messages WHERE case_id = ? ORDER BY id ASC'
        );
        $stmt->execute([$caseId]);
        return $stmt->fetchAll();
    }

    public function messageCount(int $caseId): int
    {
        $stmt = $this->pdo->prepare('SELECT COUNT(*) FROM messages WHERE case_id = ?');
        $stmt->execute([$caseId]);
        return (int) $stmt->fetchColumn();
    }

    /** @return list<array{text:string,step_field:?string}> user-authored answers, in order, with the field they answered. */
    public function getUserAnsweredFields(int $caseId): array
    {
        $stmt = $this->pdo->prepare(
            "SELECT text, step_field FROM messages WHERE case_id = ? AND role = 'user' ORDER BY id ASC"
        );
        $stmt->execute([$caseId]);
        return $stmt->fetchAll();
    }

    /** Decode a `cases` row into the flat associative array the calculator/chat engine expect. */
    public static function dataFromRow(array $row): array
    {
        return [
            'name' => $row['name'],
            'employer' => $row['employer'],
            'years' => $row['years'] !== null ? (int) $row['years'] : null,
            'salary' => $row['salary'] !== null ? (int) $row['salary'] : null,
            'claims' => json_decode($row['claims_json'] ?? '[]', true) ?: [],
            'unpaidMonths' => $row['unpaid_months'] !== null ? (int) $row['unpaid_months'] : null,
            'contract' => $row['contract'],
            'docs' => json_decode($row['docs_json'] ?? '[]', true) ?: [],
        ];
    }

    public function saveSupportMessage(?string $sessionId, string $message): void
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO support_messages (session_id, message) VALUES (?, ?)'
        );
        $stmt->execute([$sessionId, $message]);
    }

    public function saveDocument(int $caseId, array $doc): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO documents (case_id, doc_type, doc_name, doc_employer, total_amount, items_json, articles_json, claims_list, narrative_kind)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            $caseId,
            $doc['docType'],
            $doc['docName'],
            $doc['docEmployer'],
            $doc['total'],
            json_encode($doc['items'], JSON_UNESCAPED_UNICODE),
            json_encode($doc['articles'], JSON_UNESCAPED_UNICODE),
            $doc['claimsList'],
            $doc['narrativeKind'],
        ]);
        return (int) $this->pdo->lastInsertId();
    }
}
