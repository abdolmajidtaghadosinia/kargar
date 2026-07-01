<?php
declare(strict_types=1);

/**
 * Persian digit / number helpers — ports of the design's fa(), toNum(),
 * normDigits(), toFaDigits() helpers so PHP and JS agree byte-for-byte.
 */
final class Persian
{
    private const ASCII_TO_FA = ['0' => '۰', '1' => '۱', '2' => '۲', '3' => '۳', '4' => '۴', '5' => '۵', '6' => '۶', '7' => '۷', '8' => '۸', '9' => '۹'];
    private const FA_MAP = ['۰' => '0', '۱' => '1', '۲' => '2', '۳' => '3', '۴' => '4', '۵' => '5', '۶' => '6', '۷' => '7', '۸' => '8', '۹' => '9'];
    private const AR_MAP = ['٠' => '0', '١' => '1', '٢' => '2', '٣' => '3', '٤' => '4', '٥' => '5', '٦' => '6', '٧' => '7', '٨' => '8', '٩' => '9'];

    public static function toFaDigits(string $s): string
    {
        return strtr($s, self::ASCII_TO_FA);
    }

    /** Normalize Persian/Arabic-Indic digits to plain ASCII digits, strip everything else. */
    public static function normDigits(?string $s): string
    {
        if ($s === null) {
            return '';
        }
        $s = strtr($s, self::FA_MAP);
        $s = strtr($s, self::AR_MAP);
        return preg_replace('/[^0-9]/', '', $s) ?? '';
    }

    /** Coerce any user-entered string/number (possibly Persian digits) to an int. */
    public static function toNum(mixed $s): int
    {
        if (is_int($s)) {
            return $s;
        }
        if (is_float($s)) {
            return (int) round($s);
        }
        if ($s === null) {
            return 0;
        }
        $digits = self::normDigits((string) $s);
        return $digits === '' ? 0 : (int) $digits;
    }

    /** fa-IR style grouped number with Eastern Arabic-Indic digits, e.g. 12000000 -> "۱۲٬۰۰۰٬۰۰۰" */
    public static function fa(int|float $n): string
    {
        $n = (int) round($n);
        $grouped = number_format($n, 0, '.', '٬');
        return self::toFaDigits($grouped);
    }
}
