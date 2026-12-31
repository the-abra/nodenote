<?php
declare(strict_types=1);

// Shared HTTP bootstrap, CORS whitelist, gzip output, config loader and JSON helpers.
if (!ob_get_level() && extension_loaded('zlib') && !ini_get('zlib.output_compression')) {
    ob_start('ob_gzhandler');
}

set_exception_handler(static function (Throwable $e): void {
    if (!headers_sent()) {
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');
        header('Referrer-Policy: no-referrer');
    }
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'server_error'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
});

function load_config(): array
{
    $path = __DIR__ . '/../config.php';
    if (!is_file($path)) {
        json_out(['ok' => false, 'error' => 'config_missing', 'message' => 'Copy config.example.php to config.php on the server.'], 500);
    }
    $cfg = require $path;
    if (!is_array($cfg)) {
        json_out(['ok' => false, 'error' => 'config_invalid'], 500);
    }
    return $cfg;
}

function apply_cors(array $cfg): void
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $allowed = $cfg['cors_origins'] ?? [];
    if ($origin && in_array($origin, $allowed, true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
        header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Auth-Token');
        header('Access-Control-Max-Age: 86400');
    }
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

function json_out(array $payload, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function read_json_body(array $cfg): array
{
    $max = (int)($cfg['max_payload_bytes'] ?? 4 * 1024 * 1024);
    $len = (int)($_SERVER['CONTENT_LENGTH'] ?? 0);
    if ($len > $max) {
        json_out(['ok' => false, 'error' => 'payload_too_large'], 413);
    }
    $raw = file_get_contents('php://input', false, null, 0, $max + 1);
    if ($raw === false || strlen($raw) > $max) {
        json_out(['ok' => false, 'error' => 'payload_too_large'], 413);
    }
    if (trim($raw) === '') {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        json_out(['ok' => false, 'error' => 'invalid_json'], 400);
    }
    return $data;
}

function normalize_username(string $raw): string
{
    $clean = strtolower(trim($raw));
    if (!preg_match('/^[a-z0-9_.-]{3,32}$/', $clean)) {
        json_out(['ok' => false, 'error' => 'invalid_username'], 400);
    }
    return $clean;
}

function valid_cipher_payload($payload): ?array
{
    if (!is_array($payload)) {
        return null;
    }
    $iv = $payload['iv'] ?? '';
    $ct = $payload['ct'] ?? '';
    if (!is_string($iv) || !is_string($ct) || $ct === '' || !preg_match('/^[A-Za-z0-9+\/=_-]{12,32}$/', $iv)) {
        return null;
    }
    return ['iv' => $iv, 'ct' => $ct];
}

function now_ms(): int
{
    return (int)round(microtime(true) * 1000);
}
