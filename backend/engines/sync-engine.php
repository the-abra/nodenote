<?php
declare(strict_types=1);

// Batched sync engine: single POST request handles vault push/pull and shared notes push/pull.
function fetch_shared_members(PDO $pdo, array $noteIds): array
{
    if (!$noteIds) {
        return [];
    }
    $placeholders = implode(',', array_fill(0, count($noteIds), '?'));
    $stmt = $pdo->prepare(
        "SELECT m.shared_note_id, u.username
         FROM shared_note_members m
         INNER JOIN users u ON u.id = m.user_id
         WHERE m.shared_note_id IN ($placeholders)
         ORDER BY u.username ASC"
    );
    $stmt->execute($noteIds);
    $map = [];
    foreach ($stmt->fetchAll() as $row) {
        $map[$row['shared_note_id']][] = $row['username'];
    }
    return $map;
}

function handle_sync(PDO $pdo, array $user, array $body): void
{
    $userId = (int)$user['id'];
    $username = (string)$user['username'];
    $now = now_ms();

    // 1. Personal encrypted vault push/pull with optimistic version check
    $vaultReq = is_array($body['vault'] ?? null) ? $body['vault'] : [];
    $baseVersion = (int)($vaultReq['base_version'] ?? $body['known_vault_version'] ?? 0);
    $pushPayload = valid_cipher_payload($vaultReq['payload'] ?? null);

    $stmt = $pdo->prepare('SELECT version, iv, ciphertext, updated_at FROM vaults WHERE user_id = ? LIMIT 1');
    $stmt->execute([$userId]);
    $existing = $stmt->fetch();
    $vaultResp = ['version' => 0, 'conflict' => false, 'payload' => null];

    if ($pushPayload) {
        if (!$existing) {
            $ins = $pdo->prepare('INSERT INTO vaults (user_id, version, iv, ciphertext, updated_at) VALUES (?, 1, ?, ?, ?)');
            $ins->execute([$userId, $pushPayload['iv'], $pushPayload['ct'], $now]);
            $vaultResp = ['version' => 1, 'conflict' => false, 'payload' => null];
        } elseif ((int)$existing['version'] === $baseVersion || $baseVersion === 0) {
            $nextVer = (int)$existing['version'] + 1;
            $upd = $pdo->prepare('UPDATE vaults SET version = ?, iv = ?, ciphertext = ?, updated_at = ? WHERE user_id = ?');
            $upd->execute([$nextVer, $pushPayload['iv'], $pushPayload['ct'], $now, $userId]);
            $vaultResp = ['version' => $nextVer, 'conflict' => false, 'payload' => null];
        } else {
            // Conflict: return server ciphertext so the client can decrypt and LWW-merge safely.
            $vaultResp = [
                'version' => (int)$existing['version'],
                'conflict' => true,
                'payload' => ['iv' => $existing['iv'], 'ct' => $existing['ciphertext']],
            ];
        }
    } elseif ($existing) {
        $vaultResp['version'] = (int)$existing['version'];
        if ((int)$existing['version'] > $baseVersion) {
            $vaultResp['payload'] = ['iv' => $existing['iv'], 'ct' => $existing['ciphertext']];
        }
    }

    // 2. Apply batched shared note updates from this client (if member)
    $sharedUpdates = is_array($body['shared_updates'] ?? null) ? $body['shared_updates'] : [];
    foreach ($sharedUpdates as $upd) {
        if (!is_array($upd)) continue;
        $sid = substr(trim((string)($upd['id'] ?? '')), 0, 64);
        $cipher = valid_cipher_payload($upd['payload'] ?? null);
        if ($sid === '' || !$cipher) continue;
        $mem = $pdo->prepare('SELECT 1 FROM shared_note_members WHERE shared_note_id = ? AND user_id = ? LIMIT 1');
        $mem->execute([$sid, $userId]);
        if (!$mem->fetch()) continue;
        $u = $pdo->prepare(
            'UPDATE shared_notes SET version = version + 1, iv = ?, ciphertext = ?, updated_at = ?, updated_by = ? WHERE id = ?'
        );
        $u->execute([$cipher['iv'], $cipher['ct'], $now, $username, $sid]);
    }

    // 3. Return all shared notes visible to this user (encrypted payload + their wrapped key)
    $snStmt = $pdo->prepare(
        'SELECT n.id, n.version, n.iv, n.ciphertext, n.updated_at, n.updated_by,
                o.username AS owner_username, m.wrapped_key_json
         FROM shared_note_members m
         INNER JOIN shared_notes n ON n.id = m.shared_note_id
         INNER JOIN users o ON o.id = n.owner_id
         WHERE m.user_id = ?
         ORDER BY n.updated_at DESC'
    );
    $snStmt->execute([$userId]);
    $rows = $snStmt->fetchAll();
    $memberMap = fetch_shared_members($pdo, array_column($rows, 'id'));

    $sharedList = [];
    foreach ($rows as $row) {
        $sharedList[] = [
            'id' => $row['id'],
            'version' => (int)$row['version'],
            'owner_username' => $row['owner_username'],
            'members' => $memberMap[$row['id']] ?? [],
            'updated_at' => (int)$row['updated_at'],
            'updated_by' => $row['updated_by'],
            'wrapped_key' => json_decode((string)$row['wrapped_key_json'], true),
            'payload' => ['iv' => $row['iv'], 'ct' => $row['ciphertext']],
        ];
    }

    json_out([
        'ok' => true,
        'server_time' => $now,
        'vault' => $vaultResp,
        'shared_notes' => $sharedList,
    ]);
}
