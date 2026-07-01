<?php
declare(strict_types=1);

/**
 * Port of the design's scripted 8-question intake (`questions` array,
 * `nextIndex`/`advance`/`commit`/`finalize`/`fillDemo` in the .dc.html).
 * The question order, field names, option lists and branching logic
 * are 100% deterministic and unchanged from the design. The only thing
 * AvalAI (gpt-5.5-nano) is used for is *phrasing* each assistant
 * message — it never decides what to ask next or computes amounts.
 */
final class ChatEngine
{
    public const QUESTIONS = [
        [
            'field' => 'name', 'type' => 'text',
            'q' => 'برای شروع، اسم و نام خانوادگی‌ات رو بنویس. (روی دادخواست درج می‌شه)',
            'ph' => 'مثلاً: امیر سودبخش',
        ],
        [
            'field' => 'employer', 'type' => 'text',
            'q' => 'اسم کارفرما یا شرکتی که اونجا کار می‌کردی چیه؟',
            'ph' => 'مثلاً: شرکت پویا صنعت',
        ],
        [
            'field' => 'years', 'type' => 'chips',
            'q' => 'چند سال اونجا کار کردی؟',
            'opts' => [
                ['v' => 1, 'l' => '۱ سال'], ['v' => 2, 'l' => '۲ سال'], ['v' => 3, 'l' => '۳ سال'],
                ['v' => 4, 'l' => '۴ سال'], ['v' => 5, 'l' => '۵ سال'], ['v' => 6, 'l' => 'بیش از ۵ سال'],
            ],
        ],
        [
            'field' => 'salary', 'type' => 'number',
            'q' => 'آخرین حقوق ماهانه‌ات حدوداً چقدر بود؟ (به تومان)',
            'ph' => 'مثلاً: ۱۲۰۰۰۰۰۰',
        ],
        [
            'field' => 'claims', 'type' => 'multi',
            'q' => 'چه مطالباتی داری که پرداخت نشده؟ هر چی هست انتخاب کن.',
            'opts' => [
                ['v' => 'sanavat', 'l' => 'سنوات / پایان کار'], ['v' => 'eidi', 'l' => 'عیدی و پاداش'],
                ['v' => 'morakhasi', 'l' => 'مانده مرخصی'], ['v' => 'ezafe', 'l' => 'اضافه‌کاری'],
                ['v' => 'maoq', 'l' => 'حقوق معوق'],
            ],
        ],
        [
            'field' => 'unpaidMonths', 'type' => 'chips',
            'q' => 'چند ماه از حقوقت پرداخت نشده؟',
            'when' => ['field' => 'claims', 'includes' => 'maoq'],
            'opts' => [
                ['v' => 1, 'l' => '۱ ماه'], ['v' => 2, 'l' => '۲ ماه'], ['v' => 3, 'l' => '۳ ماه'],
                ['v' => 4, 'l' => '۴ ماه'], ['v' => 6, 'l' => '۶ ماه'], ['v' => 8, 'l' => 'بیشتر'],
            ],
        ],
        [
            'field' => 'contract', 'type' => 'chips',
            'q' => 'قراردادت کتبی بود یا شفاهی؟',
            'opts' => [
                ['v' => 'کتبی', 'l' => 'کتبی بود'], ['v' => 'شفاهی', 'l' => 'شفاهی بود'], ['v' => 'بدون قرارداد', 'l' => 'قرارداد نداشتم'],
            ],
        ],
        [
            'field' => 'docs', 'type' => 'multi',
            'q' => 'کدوم مدارک رو در دسترس داری؟ (پرونده‌ات رو قوی‌تر می‌کنه)',
            'opts' => [
                ['v' => 'فیش حقوقی', 'l' => 'فیش حقوقی'], ['v' => 'سابقهٔ بیمه', 'l' => 'سابقهٔ بیمه'],
                ['v' => 'شاهد', 'l' => 'شاهد'], ['v' => 'پیامک/قرارداد', 'l' => 'پیامک یا قرارداد'],
                ['v' => 'ندارم', 'l' => 'فعلاً ندارم'],
            ],
        ],
    ];

    private const GREETING_FALLBACK = 'سلام، خوش اومدی. من دستیار حقوقی هوشمند کارگرم و کنارتم تا حقت رو بگیری. چند سؤال کوتاه می‌پرسم و بعد یک سند رسمی برات آماده می‌کنم — رایگان و محرمانه.';

    public function __construct(private AvalAiClient $ai)
    {
    }

    public static function isVisible(array $question, array $data): bool
    {
        $when = $question['when'] ?? null;
        if (!$when) {
            return true;
        }
        $fieldVal = $data[$when['field']] ?? [];
        if (!is_array($fieldVal)) {
            return false;
        }
        return in_array($when['includes'], $fieldVal, true);
    }

    public static function nextIndex(int $from, array $data): int
    {
        $i = $from + 1;
        $count = count(self::QUESTIONS);
        while ($i < $count) {
            if (self::isVisible(self::QUESTIONS[$i], $data)) {
                return $i;
            }
            $i++;
        }
        return $count;
    }

    public static function visibleTotal(array $data): int
    {
        $n = 0;
        foreach (self::QUESTIONS as $q) {
            if (self::isVisible($q, $data)) {
                $n++;
            }
        }
        return $n;
    }

    /** Validate + normalize a raw answer against its question definition. Throws on invalid input. */
    public static function normalizeAnswer(array $question, mixed $rawValue): array
    {
        $type = $question['type'];

        if ($type === 'text') {
            $val = trim((string) $rawValue);
            if ($val === '') {
                throw new InvalidArgumentException('empty answer');
            }
            return ['value' => $val, 'display' => $val];
        }

        if ($type === 'number') {
            $n = Persian::toNum($rawValue);
            if ($n <= 0) {
                throw new InvalidArgumentException('invalid number');
            }
            return ['value' => $n, 'display' => Persian::fa($n) . ' تومان'];
        }

        if ($type === 'chips') {
            $opts = $question['opts'];
            $match = null;
            foreach ($opts as $o) {
                if ((string) $o['v'] === (string) $rawValue) {
                    $match = $o;
                    break;
                }
            }
            if (!$match) {
                throw new InvalidArgumentException('invalid chip option');
            }
            return ['value' => $match['v'], 'display' => $match['l']];
        }

        if ($type === 'multi') {
            $opts = $question['opts'];
            $rawList = is_array($rawValue) ? $rawValue : [];
            $values = [];
            $labels = [];
            foreach ($opts as $o) {
                if (in_array((string) $o['v'], array_map('strval', $rawList), true)) {
                    $values[] = $o['v'];
                    $labels[] = $o['l'];
                }
            }
            if (!$values) {
                throw new InvalidArgumentException('select at least one option');
            }
            return ['value' => $values, 'display' => implode('، ', $labels)];
        }

        throw new InvalidArgumentException('unknown question type');
    }

    public function greeting(): string
    {
        $text = $this->ai->chat([
            ['role' => 'system', 'content' => $this->systemPersona()],
            ['role' => 'user', 'content' => "این پیام خوش‌آمدگویی اول گفتگو است. با لحن گرم و کوتاه (حداکثر ۲ جمله) به کاربر خوش‌آمد بگو، خودت رو معرفی کن، و بگو که چند سؤال کوتاه می‌پرسی تا یک سند رسمی رایگان و محرمانه برایش آماده کنی. متن مرجع (برای الهام گرفتن، نه کپی کلمه‌به‌کلمه): «" . self::GREETING_FALLBACK . '»'],
        ], 0.8, 160);

        return $text ?? self::GREETING_FALLBACK;
    }

    public function phraseQuestion(array $question, array $answeredPairs): string
    {
        $context = $this->contextSummary($answeredPairs);
        $optionsNote = in_array($question['type'], ['chips', 'multi'], true)
            ? ' توجه: گزینه‌های پاسخ به‌صورت دکمه زیر پیام نمایش داده می‌شوند، پس خودت گزینه‌ها را در متن نام نبر و فقط سؤال را با لحن خودمونی بپرس.'
            : '';

        $text = $this->ai->chat([
            ['role' => 'system', 'content' => $this->systemPersona()],
            ['role' => 'user', 'content' =>
                "تا اینجای گفتگو:\n{$context}\n\n" .
                "حالا باید دقیقاً همین سؤال را (با همین معنا و همین اطلاعاتی که می‌خواهد) بپرسی، فقط با کلمات و لحن خودت و در صورت امکان با اشاره‌ای کوتاه و طبیعی به پاسخ قبلی کاربر برای حفظ پیوستگی گفتگو. سؤال مرجع: «{$question['q']}»{$optionsNote} پاسخت فقط همان یک پیام کوتاه (حداکثر ۲ جمله) باشد، بدون توضیح اضافه و بدون گیومه.",
            ],
        ], 0.7, 160);

        return $text ?? $question['q'];
    }

    public function summary(int $total, array $data): string
    {
        $totalFa = Persian::fa($total) . ' تومان';
        $fallback = 'تموم شد. بر اساس اطلاعاتت، مجموع مطالبات قانونی تو حدود «' . $totalFa . '» برآورد شد و یک سند رسمی برات آماده کردم. می‌تونی ببینی، ویرایش کنی و دانلودش کنی.';

        $text = $this->ai->chat([
            ['role' => 'system', 'content' => $this->systemPersona()],
            ['role' => 'user', 'content' =>
                "گفتگو تمام شد و مبلغ مجموع مطالبات قانونی کاربر دقیقاً «{$totalFa}» محاسبه شده است (این عدد را عیناً و دقیق در پیام بیاور، تغییرش نده و گرد نکن). یک پیام پایانی گرم و کوتاه (حداکثر ۲ تا ۳ جمله) بنویس که: تمام‌شدن گفتگو را اعلام کند، همین مبلغ را به‌عنوان برآورد مطالبات قانونی بگوید، و بگوید سند رسمی آماده شده و کاربر می‌تواند آن را ببیند، ویرایش کند و دانلود کند. متن مرجع: «{$fallback}»",
            ],
        ], 0.7, 220);

        if ($text && str_contains($text, $totalFa)) {
            return $text;
        }
        return $fallback;
    }

    private function contextSummary(array $answeredPairs): string
    {
        if (!$answeredPairs) {
            return '(هنوز سؤالی پاسخ داده نشده — این اولین سؤال است)';
        }
        $lines = [];
        foreach ($answeredPairs as $p) {
            $lines[] = "- {$p['q']} ← {$p['display']}";
        }
        return implode("\n", $lines);
    }

    private function systemPersona(): string
    {
        return 'تو «دستیار حقوقی هوشمند کارگر» هستی، دستیار گفتگومحور یک اپ ایرانی برای کارگران (محصول خانهٔ کارگر). ' .
            'با لحنی گرم، صمیمی، محترمانه، ساده و فارسی روان (نه رسمی و اداری) صحبت می‌کن. ' .
            'در هر نوبت فقط دقیقاً یک پیام کوتاه می‌نویسی؛ هرگز سؤال یا اطلاعات اضافه‌ای غیر از آنچه از تو خواسته می‌شود نپرس و عدد یا مبلغی که به تو داده نشده حدس نزن.';
    }
}
