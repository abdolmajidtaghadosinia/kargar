<?php
declare(strict_types=1);

/**
 * Minimal .env loader — shared PHP hosting rarely lets you set real
 * process env vars, so we read a plain `.env` file (KEY=VALUE per line)
 * from the project root once and expose it via Env::get().
 */
final class Env
{
    private static ?array $values = null;

    public static function load(): void
    {
        if (self::$values !== null) {
            return;
        }
        self::$values = [];

        $path = dirname(__DIR__) . '/.env';
        if (is_file($path)) {
            $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [];
            foreach ($lines as $line) {
                $line = trim($line);
                if ($line === '' || str_starts_with($line, '#')) {
                    continue;
                }
                $eq = strpos($line, '=');
                if ($eq === false) {
                    continue;
                }
                $key = trim(substr($line, 0, $eq));
                $val = trim(substr($line, $eq + 1));
                $val = trim($val, "\"'");
                self::$values[$key] = $val;
            }
        }
    }

    public static function get(string $key, ?string $default = null): ?string
    {
        self::load();
        if (isset(self::$values[$key]) && self::$values[$key] !== '') {
            return self::$values[$key];
        }
        $env = getenv($key);
        if ($env !== false && $env !== '') {
            return $env;
        }
        return $default;
    }
}
