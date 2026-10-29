<?php
// Bağımlılıksız test koşucusu: tests/unit/*Test.php içindeki test_* fonksiyonlarını çalıştırır.
declare(strict_types=1);

$GLOBALS['pm_fail'] = 0;
$GLOBALS['pm_pass'] = 0;

function t_eq($exp, $act, string $msg = ''): void {
	if ($exp === $act) {
		$GLOBALS['pm_pass']++;
		return;
	}
	$GLOBALS['pm_fail']++;
	$where = debug_backtrace(DEBUG_BACKTRACE_IGNORE_ARGS, 2)[1]['function'] ?? '?';
	fwrite(STDERR, "FAIL [{$where}] {$msg}\n  beklenen: " . var_export($exp, true) . "\n  gelen:    " . var_export($act, true) . "\n");
}

function t_true($c, string $msg = ''): void {
	t_eq(true, (bool) $c, $msg);
}

define('PM_TESTING', true);
define('ABSPATH', __DIR__ . '/');
define('PM_DIR', dirname(__DIR__, 2) . '/theme/pivomart');

foreach (glob(PM_DIR . '/inc/core/*.php') as $f) {
	require_once $f;
}
foreach (glob(__DIR__ . '/*Test.php') as $f) {
	require_once $f;
}
$only = $argv[1] ?? '';
foreach (get_defined_functions()['user'] as $fn) {
	if (str_starts_with($fn, 'test_') && ('' === $only || str_contains($fn, $only))) {
		$fn();
	}
}
echo "geçen: {$GLOBALS['pm_pass']}  kalan: {$GLOBALS['pm_fail']}\n";
exit($GLOBALS['pm_fail'] ? 1 : 0);
