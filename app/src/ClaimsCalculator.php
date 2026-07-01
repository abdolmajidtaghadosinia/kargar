<?php
declare(strict_types=1);

/**
 * Deterministic port of the design's `build(data)` method — claim
 * amounts are computed in code, never by the AI, since this feeds a
 * legal document. Keep in lockstep with Labor-Law-Assistant.dc.html.
 */
final class ClaimsCalculator
{
    public const CLAIM_LABELS = [
        'sanavat'   => 'سنوات و پایان کار',
        'eidi'      => 'عیدی و پاداش',
        'morakhasi' => 'مانده مرخصی',
        'ezafe'     => 'اضافه‌کاری',
        'maoq'      => 'حقوق معوق',
    ];

    /**
     * @param array{salary?:mixed,years?:mixed,unpaidMonths?:mixed,claims?:array} $data
     * @return array{items: list<array{t:string,sub:string,amt:int,est?:bool}>, total:int}
     */
    public static function build(array $data): array
    {
        $salary = Persian::toNum($data['salary'] ?? 0);
        $years = (int) ($data['years'] ?? 0);
        $unpaidMonths = (int) ($data['unpaidMonths'] ?? 0);
        $daily = (int) round($salary / 30);
        $hourly = (int) round($salary / 192);
        $claims = $data['claims'] ?? [];

        $items = [];

        if (in_array('sanavat', $claims, true)) {
            $items[] = [
                't' => 'سنوات و مزایای پایان کار',
                'sub' => 'مادهٔ ۲۴ — یک ماه آخرین مزد برای هر سال خدمت (' . Persian::fa($years) . ' سال)',
                'amt' => (int) round($salary * $years),
            ];
        }
        if (in_array('eidi', $claims, true)) {
            $items[] = [
                't' => 'عیدی و پاداش سال آخر',
                'sub' => 'قانون عیدی مصوب ۱۳۷۰ — معادل دو ماه مزد',
                'amt' => (int) round($salary * 2),
            ];
        }
        if (in_array('morakhasi', $claims, true)) {
            $items[] = [
                't' => 'مانده مرخصی استفاده‌نشده',
                'sub' => 'مادهٔ ۶۴ — برآورد ۹ روز مزد',
                'amt' => (int) round($daily * 9),
                'est' => true,
            ];
        }
        if (in_array('ezafe', $claims, true)) {
            $items[] = [
                't' => 'اضافه‌کاری پرداخت‌نشده',
                'sub' => 'مادهٔ ۵۹ — برآورد ۸۰ ساعت با نرخ ۱۴۰٪',
                'amt' => (int) round($hourly * 1.4 * 80),
                'est' => true,
            ];
        }
        if (in_array('maoq', $claims, true)) {
            $items[] = [
                't' => 'حقوق معوق',
                'sub' => 'مادهٔ ۳۷ — ' . Persian::fa($unpaidMonths) . ' ماه حقوق پرداخت‌نشده',
                'amt' => (int) round($salary * $unpaidMonths),
            ];
        }

        $total = array_sum(array_column($items, 'amt'));

        return ['items' => $items, 'total' => $total];
    }

    /** @return list<string> the legal article citations matching the selected claims, in design order */
    public static function articlesFor(array $claims): array
    {
        $out = [];
        if (in_array('sanavat', $claims, true)) {
            $out[] = 'مادهٔ ۲۴ قانون کار — مزایای پایان کار و سنوات خدمت';
        }
        if (in_array('eidi', $claims, true)) {
            $out[] = 'قانون عیدی و پاداش کارگران، مصوب ۱۳۷۰';
        }
        if (in_array('morakhasi', $claims, true)) {
            $out[] = 'مادهٔ ۶۴ قانون کار — مرخصی استحقاقی سالانه';
        }
        if (in_array('ezafe', $claims, true)) {
            $out[] = 'مادهٔ ۵۹ قانون کار — فوق‌العادهٔ اضافه‌کاری';
        }
        if (in_array('maoq', $claims, true)) {
            $out[] = 'مادهٔ ۳۷ قانون کار — موعد پرداخت مزد';
        }
        $out[] = 'مادهٔ ۱۵۷ قانون کار — رسیدگی در هیأت تشخیص';
        return $out;
    }

    /** @param list<string> $claims */
    public static function claimsList(array $claims): string
    {
        $labels = array_filter(array_map(
            static fn(string $c) => self::CLAIM_LABELS[$c] ?? null,
            $claims
        ));
        return $labels ? implode('، ', $labels) : 'حقوق و مزایای قانونی';
    }
}
