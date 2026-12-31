<?php
declare(strict_types=1);

// Account engine: register, salt lookup, login, logout and collaborator lookup.
function handle_register(PDO $pdo, array $cfg, array $body): void
{
    enforce_rate_limit($pdo, $cfg, 'register');
    $username = normalize_username((string)($body['username'] ?? ''));
    $authSecret = (string)($body['auth_secret'] ?? '');
    $encSalt = (string)($body['enc_salt'] ?? '');
    $pubKey = $body['public_key'] ?? null;
    $encPriv = valid_cipher_payload($body['encrypted_private_key'] ?? null);

    if (strlen($authSecret) < 16 || strlen($encSalt) < 12 || !is_array($pubKey) || !$encPriv) {
        json_out(['ok' => false, 'error' => 'invalid_payload'], 400);
    }

    $check = $pdo->prepare('SELECT id FROM users WHERE username = ? LIMIT 1');
    $check->execute([$username]);
    if ($check->fetch()) {
        json_out(['ok' => false, 'error' => 'username_taken'], 409);
    }

    $hash = password_hash($authSecret, PASSWORD_DEFAULT);
    $stmt = $pdo->prepare(
        'INSERT INTO users (username, password_hash, enc_salt, public_key_json, encrypted_private_key_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)'
    );
    try {
        $stmt->execute([
            $username,
            $hash,
            $encSalt,
            json_encode($pubKey, JSON_UNESCAPED_SLASHES),
            json_encode($encPriv, JSON_UNESCAPED_SLASHES),
            now_ms(),
        ]);
    } catch (PDOException $e) {
        if ($e->getCode() === '23000') {
            json_out(['ok' => false, 'error' => 'username_taken'], 409);
        }
        throw $e;
    }
    $userId = (int)$pdo->lastInsertId();
    $token = issue_session($pdo, $cfg, $userId);

    json_out([
        'ok' => true,
        'token' => $token,
        'user' => ['id' => $userId, 'username' => $username],
    ], 201);
}

function handle_salt(PDO $pdo, array $cfg, array $body): void
{
    enforce_rate_limit($pdo, $cfg, 'salt');
    $username = normalize_username((string)($body['username'] ?? ''));
    $stmt = $pdo->prepare('SELECT enc_salt FROM users WHERE username = ? LIMIT 1');
    $stmt->execute([$username]);
    $row = $stmt->fetch();
    if (!$row) {
        json_out(['ok' => false, 'error' => 'invalid_credentials'], 401);
    }
    json_out(['ok' => true, 'enc_salt' => $row['enc_salt']]);
}

function handle_login(PDO $pdo, array $cfg, array $body): void
{
    enforce_rate_limit($pdo, $cfg, 'login');
    $username = normalize_username((string)($body['username'] ?? ''));
    $authSecret = (string)($body['auth_secret'] ?? '');
    if ($authSecret === '') {
        json_out(['ok' => false, 'error' => 'invalid_credentials'], 401);
    }

    $stmt = $pdo->prepare(
        'SELECT id, username, password_hash, public_key_json, encrypted_private_key_json
         FROM users WHERE username = ? LIMIT 1'
    );
    $stmt->execute([$username]);
    $row = $stmt->fetch();
    if (!$row || !password_verify($authSecret, (string)$row['password_hash'])) {
        json_out(['ok' => false, 'error' => 'invalid_credentials'], 401);
    }

    $token = issue_session($pdo, $cfg, (int)$row['id']);
    json_out([
        'ok' => true,
        'token' => $token,
        'user' => [
            'id' => (int)$row['id'],
            'username' => $row['username'],
            'public_key' => json_decode((string)$row['public_key_json'], true),
            'encrypted_private_key' => json_decode((string)$row['encrypted_private_key_json'], true),
        ],
    ]);
}

function handle_logout(PDO $pdo, array $user): void
{
    $pdo->prepare('DELETE FROM sessions WHERE id = ?')->execute([(int)$user['session_id']]);
    json_out(['ok' => true]);
}

function handle_lookup_user(PDO $pdo, array $cfg, array $body): void
{
    enforce_rate_limit($pdo, $cfg, 'lookup', 60);
    $username = normalize_username((string)($body['username'] ?? ''));
    $stmt = $pdo->prepare('SELECT id, username, public_key_json FROM users WHERE username = ? LIMIT 1');
    $stmt->execute([$username]);
    $row = $stmt->fetch();
    if (!$row) {
        json_out(['ok' => false, 'error' => 'user_not_found'], 404);
    }
    json_out([
        'ok' => true,
        'user' => [
            'id' => (int)$row['id'],
            'username' => $row['username'],
            'public_key' => json_decode((string)$row['public_key_json'], true),
        ],
    ]);
}
