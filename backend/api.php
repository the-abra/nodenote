<?php
declare(strict_types=1);

// Single-entrypoint API router for InfinityFree PHP hosting (no mod_rewrite required).
require_once __DIR__ . '/kernel/bootstrap.php';
require_once __DIR__ . '/kernel/db.php';
require_once __DIR__ . '/kernel/auth.php';
require_once __DIR__ . '/engines/account-engine.php';
require_once __DIR__ . '/engines/media-engine.php';
require_once __DIR__ . '/engines/sync-engine.php';
require_once __DIR__ . '/engines/share-engine.php';

$cfg = load_config();
apply_cors($cfg);

$action = strtolower(trim((string)($_GET['action'] ?? 'health')));
if ($action === 'health') {
    json_out(['ok' => true, 'service' => 'nodenote-sync', 'time' => now_ms()]);
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    json_out(['ok' => false, 'error' => 'method_not_allowed'], 405);
}

$body = read_json_body($cfg);
$pdo = get_db($cfg);

switch ($action) {
    case 'register':
        handle_register($pdo, $cfg, $body);
        break;
    case 'salt':
        handle_salt($pdo, $cfg, $body);
        break;
    case 'login':
        handle_login($pdo, $cfg, $body);
        break;
    case 'logout':
        handle_logout($pdo, require_auth($pdo, $body));
        break;
    case 'lookup_user':
        require_auth($pdo, $body);
        handle_lookup_user($pdo, $cfg, $body);
        break;
    case 'sync':
        handle_sync($pdo, require_auth($pdo, $body), $body);
        break;
    case 'share_note':
        handle_share_note($pdo, require_auth($pdo, $body), $body);
        break;
    case 'unshare_note':
        handle_unshare_note($pdo, require_auth($pdo, $body), $body);
        break;
    default:
        json_out(['ok' => false, 'error' => 'unknown_action'], 404);
}
