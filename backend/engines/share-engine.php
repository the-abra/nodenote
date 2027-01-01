<?php
declare(strict_types=1);

// Shared note engine: create/update encrypted shared notes and manage collaborators.
function handle_share_note(PDO $pdo, array $user, array $body): void
{
    $userId = (int)$user['id'];
    $username = (string)$user['username'];
    $sharedId = trim((string)($body['shared_id'] ?? ''));
    $recipientId = (int)($body['recipient_id'] ?? 0);
    $ownerWrapped = $body['owner_wrapped_key'] ?? null;
    $peerWrapped = $body['recipient_wrapped_key'] ?? null;
    $cipher = valid_cipher_payload($body['payload'] ?? null);

    $ownerWrappedJson = is_array($ownerWrapped) ? json_encode($ownerWrapped, JSON_UNESCAPED_SLASHES) : '';
    $peerWrappedJson = is_array($peerWrapped) ? json_encode($peerWrapped, JSON_UNESCAPED_SLASHES) : '';

    if (
        !preg_match('/^[a-zA-Z0-9_-]{6,64}$/', $sharedId) ||
        $recipientId <= 0 ||
        $recipientId === $userId ||
        $ownerWrappedJson === '' || strlen($ownerWrappedJson) > 4096 ||
        $peerWrappedJson === '' || strlen($peerWrappedJson) > 4096 ||
        !$cipher
    ) {
        json_out(['ok' => false, 'error' => 'invalid_payload'], 400);
    }

    $recCheck = $pdo->prepare('SELECT id FROM users WHERE id = ? LIMIT 1');
    $recCheck->execute([$recipientId]);
    if (!$recCheck->fetch()) {
        json_out(['ok' => false, 'error' => 'user_not_found'], 404);
    }

    $now = now_ms();
    $media = null;
    $pdo->beginTransaction();
    try {
        $noteStmt = $pdo->prepare('SELECT owner_id, version FROM shared_notes WHERE id = ? LIMIT 1 FOR UPDATE');
        $noteStmt->execute([$sharedId]);
        $existing = $noteStmt->fetch();

        if (!$existing) {
            $ins = $pdo->prepare(
                'INSERT INTO shared_notes (id, owner_id, version, iv, ciphertext, updated_at, updated_by)
                 VALUES (?, ?, 1, ?, ?, ?, ?)'
            );
            $ins->execute([$sharedId, $userId, $cipher['iv'], $cipher['ct'], $now, $username]);
            $version = 1;
            $ownerId = $userId;
        } else {
            $mem = $pdo->prepare('SELECT 1 FROM shared_note_members WHERE shared_note_id = ? AND user_id = ? LIMIT 1');
            $mem->execute([$sharedId, $userId]);
            if (!$mem->fetch()) {
                $pdo->rollBack();
                json_out(['ok' => false, 'error' => 'forbidden'], 403);
            }
            if (isset($body['media']) && (int)($body['base_version'] ?? 0) !== (int)$existing['version']) {
                $pdo->rollBack();
                json_out(['ok' => false, 'error' => 'share_conflict'], 409);
            }
            $version = (int)$existing['version'] + 1;
            $ownerId = (int)$existing['owner_id'];
            $upd = $pdo->prepare('UPDATE shared_notes SET version = ?, iv = ?, ciphertext = ?, updated_at = ?, updated_by = ? WHERE id = ?');
            $upd->execute([$version, $cipher['iv'], $cipher['ct'], $now, $username, $sharedId]);
        }

        if (array_key_exists('media', $body)) {
            $media = save_media($pdo, true, $sharedId, $body['media']);
        }
        $upsertMember = $pdo->prepare(
            'INSERT INTO shared_note_members (shared_note_id, user_id, wrapped_key_json, added_at)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE wrapped_key_json = VALUES(wrapped_key_json)'
        );
        $upsertMember->execute([$sharedId, $userId, $ownerWrappedJson, $now]);
        $upsertMember->execute([$sharedId, $recipientId, $peerWrappedJson, $now]);
        $pdo->commit();
    } catch (InvalidArgumentException $e) {
        $pdo->rollBack();
        json_out(['ok' => false, 'error' => 'invalid_media'], 400);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }

    $ownerStmt = $pdo->prepare('SELECT username FROM users WHERE id = ? LIMIT 1');
    $ownerStmt->execute([$ownerId]);
    $ownerName = (string)($ownerStmt->fetchColumn() ?: $username);
    $members = fetch_shared_members($pdo, [$sharedId])[$sharedId] ?? [];

    json_out([
        'ok' => true,
        'shared_id' => $sharedId,
        'version' => $version,
        'owner_username' => $ownerName,
        'members' => $members,
        'media_state' => $media,
    ]);
}

function handle_unshare_note(PDO $pdo, array $user, array $body): void
{
    $userId = (int)$user['id'];
    $sharedId = trim((string)($body['shared_id'] ?? ''));
    $targetName = normalize_username((string)($body['username'] ?? ''));

    $noteStmt = $pdo->prepare('SELECT owner_id FROM shared_notes WHERE id = ? LIMIT 1');
    $noteStmt->execute([$sharedId]);
    $note = $noteStmt->fetch();
    if (!$note) {
        json_out(['ok' => false, 'error' => 'not_found'], 404);
    }

    $targetStmt = $pdo->prepare('SELECT id FROM users WHERE username = ? LIMIT 1');
    $targetStmt->execute([$targetName]);
    $targetId = (int)$targetStmt->fetchColumn();
    if ($targetId <= 0) {
        json_out(['ok' => false, 'error' => 'user_not_found'], 404);
    }

    // Only owner can remove others; collaborators can always leave themselves.
    if ((int)$note['owner_id'] !== $userId && $targetId !== $userId) {
        json_out(['ok' => false, 'error' => 'forbidden'], 403);
    }

    $pdo->beginTransaction();
    try {
        $pdo->prepare('DELETE FROM shared_note_members WHERE shared_note_id = ? AND user_id = ?')->execute([$sharedId, $targetId]);
        $members = fetch_shared_members($pdo, [$sharedId])[$sharedId] ?? [];
        if (!$members) {
            $pdo->prepare('DELETE FROM shared_notes WHERE id = ?')->execute([$sharedId]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
    json_out(['ok' => true, 'members' => $members]);
}
