<?php
declare(strict_types=1);

/**
 * Port of the result-screen merge logic from `renderVals()` in the
 * design: prefers the chat-computed claim breakdown when available,
 * otherwise falls back to the direct-form fields. Fully deterministic.
 */
final class DocumentBuilder
{
    /** True if the chat/form combo has enough info to generate a document (mirrors generateDoc()'s `can`). */
    public static function canGenerate(array $chatData, array $form, bool $ready): bool
    {
        $nameOk = (!empty($chatData['name']) && trim($chatData['name']) !== '')
            || (!empty($form['name']) && trim($form['name']) !== '');
        $calcOk = Persian::toNum($chatData['salary'] ?? 0) > 0 && !empty($chatData['claims'] ?? []);
        $amountOk = Persian::toNum($form['amount'] ?? '') > 0;

        return $ready || $calcOk || ($nameOk && $amountOk);
    }

    public static function build(array $chatData, array $form): array
    {
        $built = ClaimsCalculator::build($chatData);
        $usingChatCalc = count($built['items']) > 0;

        $previewTotal = (Persian::toNum($chatData['salary'] ?? 0) > 0 && !empty($chatData['claims'] ?? []))
            ? $built['total']
            : null;

        $amountVal = $form['amount'] ?? '';
        if ($amountVal === '' && $previewTotal !== null) {
            $amountVal = Persian::fa($previewTotal);
        }

        $finalTotal = $usingChatCalc ? $built['total'] : Persian::toNum($amountVal);

        $docItemsChat = array_map(static fn(array $it) => [
            't' => $it['t'],
            'sub' => $it['sub'],
            'amtfa' => Persian::fa($it['amt']) . ' تومان',
        ], $built['items']);

        $docType = trim((string) ($form['docType'] ?? ''));

        $finalItems = $usingChatCalc
            ? $docItemsChat
            : (Persian::toNum($amountVal) > 0 ? [[
                't' => $docType !== '' ? $docType : 'مطالبات کارگری',
                'sub' => 'مبلغ ثبت‌شده از طریق فرم مستقیم',
                'amtfa' => Persian::fa(Persian::toNum($amountVal)) . ' تومان',
            ]] : []);

        $articlesChat = ClaimsCalculator::articlesFor($chatData['claims'] ?? []);
        $finalArticles = $usingChatCalc ? $articlesChat : [
            'مستند به قانون کار جمهوری اسلامی ایران و مقررات تأمین اجتماعی',
            'مادهٔ ۱۵۷ قانون کار — رسیدگی در هیأت تشخیص ادارهٔ کار',
        ];

        $employerVal = trim((string) ($form['employer'] ?? '')) !== ''
            ? $form['employer']
            : (string) ($chatData['employer'] ?? '');
        $nameVal = trim((string) ($form['name'] ?? '')) !== ''
            ? $form['name']
            : (string) ($chatData['name'] ?? '');

        $chatName = (string) ($chatData['name'] ?? '');
        $chatEmployer = (string) ($chatData['employer'] ?? '');
        $finalName = trim($chatName) !== '' ? $chatName : ($nameVal !== '' ? $nameVal : '—');
        $finalEmployer = trim($chatEmployer) !== '' ? $chatEmployer : ($employerVal !== '' ? $employerVal : '—');

        $hasDetailed = !empty($chatData['years']) && Persian::toNum($chatData['salary'] ?? 0) > 0;

        return [
            'docTitle' => $docType !== '' ? $docType : 'دادخواست',
            'docName' => $finalName,
            'docEmployer' => $finalEmployer,
            'docYears' => Persian::fa((int) ($chatData['years'] ?? 0)),
            'docSalaryFa' => Persian::fa(Persian::toNum($chatData['salary'] ?? 0)) . ' تومان',
            'docContract' => (string) ($chatData['contract'] ?? '—') ?: '—',
            'docTotalFa' => Persian::fa($finalTotal) . ' تومان',
            'docTotal' => $finalTotal,
            'docItems' => $finalItems,
            'articles' => $finalArticles,
            'hasDetailedNarrative' => $hasDetailed,
            'claimsList' => ClaimsCalculator::claimsList($chatData['claims'] ?? []),
            'narrativeKind' => $hasDetailed ? 'detailed' : 'basic',
        ];
    }
}
