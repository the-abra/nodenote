<?php
declare(strict_types=1);

// Token authentication, password verification and lightweight DB rate limiting.
function extract_bearer_token(array $body): string
{
    $auth = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (preg_match('/^Bearer\s+([a-f0-9]{64})$/i', trim($auth), $m)) {
        return strtolower($m[1]);
    }
    $header = trim((string)($_SERVER['HTTP_X_AUTH_TOKEN'] ?? ''));
    if (preg_match('/^[a-f0-9]{64}$/i', $header)) {
        return strtolower($header);
    }
    $fallback = trim((string)($body['token'] ?? ''));
    if (preg_match('/^[a-f0-9]{64}$/i', $fallback)) {
        return strtolower($fallback);
    }
    return '';
}

function issue_session(PDO $pdo, array $cfg, int $userId): string
{
    $token = bin2hex(random_bytes(32));
    $hash = hash('sha256', $token);
    $now = now_ms();
    $ttlDays = max(1, (int)($cfg['session_ttl_days'] ?? 60));
    $expires = $now + ($ttlDays * 86400 * 1000);
    $stmt = $pdo->prepare('INSERT INTO sessions (user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)');
    $stmt->execute([$userId, $hash, $expires, $now]);
    if (random_int(1, 50) === 1) {
        $pdo->prepare('DELETE FROM sessions WHERE expires_at < ?')->execute([$now]);
    }
    return $token;
}

function require_auth(PDO $pdo, array $body): array
{
    $token = extract_bearer_token($body);
    if ($token === '') {
        json_out(['ok' => false, 'error' => 'unauthorized'], 401);
    }
    $hash = hash('sha256', $token);
    $stmt = $pdo->prepare(
        'SELECT s.id AS session_id, s.expires_at, u.id, u.username, u.public_key_json, u.encrypted_private_key_json
         FROM sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? LIMIT 1'
    );
    $stmt->execute([$hash]);
    $row = $stmt->fetch();
    if (!$row || (int)$row['expires_at'] < now_ms()) {
        if ($row) {
            $pdo->prepare('DELETE FROM sessions WHERE id = ?')->execute([(int)$row['session_id']]);
        }
        json_out(['ok' => false, 'error' => 'unauthorized'], 401);
    }
    return $row;
}

function enforce_rate_limit(PDO $pdo, array $cfg, string $scope, ?int $maxOverride = null): void
{
    $ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
    $bucket = substr($scope . ':' . hash('sha256', $ip), 0, 96);
    $max = $maxOverride ?? (int)($cfg['rate_limit']['auth_max_attempts'] ?? 20);
    $window = (int)($cfg['rate_limit']['auth_window_sec'] ?? 900);
    $now = time();

    if (random_int(1, 50) === 1) {
        $pdo->prepare('DELETE FROM rate_limits WHERE window_start < ?')->execute([$now - $window]);
    }

    $stmt = $pdo->prepare('SELECT attempts, window_start FROM rate_limits WHERE bucket = ? LIMIT 1');
    $stmt->execute([$bucket]);
    $row = $stmt->fetch();
    if (!$row || ($now - (int)$row['window_start']) >= $window) {
        $pdo->prepare('REPLACE INTO rate_limits (bucket, attempts, window_start) VALUES (?, 1, ?)')->execute([$bucket, $now]);
        return;
    }
    if ((int)$row['attempts'] >= $max) {
        json_out(['ok' => false, 'error' => 'rate_limited'], 429);
    }
    $pdo->prepare('UPDATE rate_limits SET attempts = attempts + 1 WHERE bucket = ?')->execute([$bucket]);
}
