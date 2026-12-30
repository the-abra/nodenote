<?php
/**
 * Nodenote InfinityFree Backend Configuration Example
 *
 * 1. Copy this file to: backend/config.php
 * 2. Fill in your InfinityFree MySQL credentials from vPanel -> MySQL Databases.
 * 3. NEVER commit backend/config.php to Git (it is listed in .gitignore).
 */

return [
    'db' => [
        // Found in InfinityFree Control Panel -> MySQL Databases
        'host'    => 'sql305.infinityfree.com',
        'port'    => 3306,
        'name'    => 'if0_38123456_nodenote',
        'user'    => 'if0_38123456',
        'pass'    => 'REPLACE_WITH_YOUR_VPANEL_PASSWORD',
        'charset' => 'utf8mb4',
    ],

    // Allowed frontend origins (your GitHub Pages URL + local Vite dev server)
    'cors_origins' => [
        'https://the-abra.github.io',
        'http://localhost:3000',
        'http://127.0.0.1:4179',
    ],

    // Free-tier safety limits
    'max_payload_bytes' => 4 * 1024 * 1024, // 4 MB max request body
    'session_ttl_days'  => 60,
    'rate_limit' => [
        'auth_max_attempts' => 20,
        'auth_window_sec'   => 900, // 15 minutes
    ],

    // Set false in production
    'debug' => false,
];
