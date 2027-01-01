<?php
declare(strict_types=1);

// The caller has locked and successfully versioned the owning vault or shared
// note. Never reconcile an absent manifest, a denied update or a stale write.
function save_media(PDO $pdo, bool $shared, $owner, $manifest): array
{
    if (!is_array($manifest) || !is_array($manifest['keep'] ?? null) || !is_array($manifest['put'] ?? null)) {
        throw new InvalidArgumentException('invalid_media');
    }
    $keep = [];
    foreach ($manifest['keep'] as $id) {
        if (!is_string($id) || !preg_match('/^[a-f0-9]{64}$/D', $id)) {
            throw new InvalidArgumentException('invalid_media');
        }
        $keep[$id] = true;
    }
    // Names are selected exclusively by the server, never from request data.
    [$table, $column] = $shared ? ['shared_media', 'shared_note_id'] : ['vault_media', 'user_id'];
    $select = $pdo->prepare(
        "SELECT media_id, part_count, COUNT(*) AS received FROM $table
         WHERE $column = ? GROUP BY media_id, part_count"
    );
    $select->execute([$owner]);
    $state = [];
    $removed = [];
    foreach ($select->fetchAll() as $row) {
        $id = $row['media_id'];
        if (isset($keep[$id])) {
            $state[$id] = [(int)$row['part_count'], (int)$row['received']];
        } else {
            $removed[] = $id;
        }
    }
    foreach (array_chunk($removed, 250) as $ids) {
        $parameters = implode(',', array_fill(0, count($ids), '?'));
        $delete = $pdo->prepare("DELETE FROM $table WHERE $column = ? AND media_id IN ($parameters)");
        $delete->execute(array_merge([$owner], $ids));
    }
    if (!$manifest['put']) return $state;

    $insert = $pdo->prepare(
        "INSERT INTO $table ($column, media_id, part_index, part_count, iv, ciphertext) VALUES (?, ?, ?, ?, ?, ?)"
    );
    foreach ($manifest['put'] as $part) {
        $id = $part['id'] ?? null;
        $index = $part['index'] ?? null;
        $count = $part['count'] ?? null;
        if (!is_string($id) || !isset($keep[$id]) || !is_int($count) || $count < 1 || $count > 65535 ||
            !is_int($index) || $index < 0 || $index >= $count ||
            !is_string($part['iv'] ?? null) || !is_string($part['ct'] ?? null)) {
            throw new InvalidArgumentException('invalid_media');
        }
        $iv = base64_decode($part['iv'], true);
        $ct = base64_decode($part['ct'], true);
        if ($iv === false || strlen($iv) !== 12 || $ct === false || strlen($ct) < 18 || strlen($ct) > 262400) {
            throw new InvalidArgumentException('invalid_media');
        }
        [$expected, $next] = $state[$id] ?? [$count, 0];
        if ($expected !== $count || $index > $next) throw new InvalidArgumentException('invalid_media');
        if ($index < $next) continue; // Idempotent retry after a lost acknowledgement.
        $insert->execute([$owner, $id, $index, $count, $iv, $ct]);
        $state[$id] = [$count, $next + 1];
    }
    return $state;
}

// Return a compact inventory and at most ten 256 KiB chunks. Incomplete
// server-side uploads are never exposed as playable or complete files.
function fetch_media(PDO $pdo, int $userId, array $known): array
{
    $inventory = $pdo->prepare(
        "SELECT '' AS scope, media_id, part_count, COUNT(*) AS received
         FROM vault_media WHERE user_id = ? GROUP BY media_id, part_count
         UNION ALL
         SELECT a.shared_note_id, a.media_id, a.part_count, COUNT(*)
         FROM shared_media a INNER JOIN shared_note_members m ON m.shared_note_id = a.shared_note_id
         WHERE m.user_id = ? GROUP BY a.shared_note_id, a.media_id, a.part_count"
    );
    $inventory->execute([$userId, $userId]);
    $state = [];
    $chunks = [];
    $more = false;
    foreach ($inventory->fetchAll() as $row) {
        $scope = $row['scope'];
        $id = $row['media_id'];
        $count = (int)$row['part_count'];
        $received = (int)$row['received'];
        $state[$id] = [$count, $received];
        $start = (int)($known[$id] ?? 0);
        if ($start < 0 || $received !== $count || $start >= $count) continue;
        $remaining = 10 - count($chunks);
        if ($start + $remaining < $count) $more = true;
        if (!$remaining) continue;

        if ($scope === '') {
            $get = $pdo->prepare(
                "SELECT part_index, iv, ciphertext FROM vault_media
                 WHERE user_id = ? AND media_id = ? AND part_index >= ? ORDER BY part_index LIMIT $remaining"
            );
            $get->execute([$userId, $id, $start]);
        } else {
            $get = $pdo->prepare(
                "SELECT a.part_index, a.iv, a.ciphertext FROM shared_media a
                 INNER JOIN shared_note_members m ON m.shared_note_id = a.shared_note_id
                 WHERE m.user_id = ? AND a.shared_note_id = ? AND a.media_id = ? AND a.part_index >= ?
                 ORDER BY a.part_index LIMIT $remaining"
            );
            $get->execute([$userId, $scope, $id, $start]);
        }
        while ($cipher = $get->fetch()) {
            $chunks[] = [
                'id' => $id, 'index' => (int)$cipher['part_index'], 'count' => $count,
                'iv' => base64_encode($cipher['iv']), 'ct' => base64_encode($cipher['ciphertext'])
            ];
        }
    }
    return ['state' => $state, 'chunks' => $chunks, 'more' => $more];
}

