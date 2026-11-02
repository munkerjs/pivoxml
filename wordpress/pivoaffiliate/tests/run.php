<?php
// Bağımlılıksız test koşucusu (Pivomart ile aynı tarz): tests/*Test.php içindeki test_* fonksiyonları.
declare(strict_types=1);

$GLOBALS['pa_fail'] = 0;
$GLOBALS['pa_pass'] = 0;

function t_eq($exp, $act, string $msg = ''): void {
	if ($exp === $act) {
		$GLOBALS['pa_pass']++;
		return;
	}
	$GLOBALS['pa_fail']++;
	$where = debug_backtrace(DEBUG_BACKTRACE_IGNORE_ARGS, 2)[1]['function'] ?? '?';
	fwrite(STDERR, "FAIL [{$where}] {$msg}\n  beklenen: " . var_export($exp, true) . "\n  gelen:    " . var_export($act, true) . "\n");
}

define('ABSPATH', __DIR__ . '/');
require_once dirname(__DIR__) . '/inc/data.php';
require_once dirname(__DIR__) . '/inc/i18n.php';
foreach (glob(__DIR__ . '/*Test.php') as $f) {
	require_once $f;
}
foreach (get_defined_functions()['user'] as $fn) {
	if (str_starts_with($fn, 'test_')) {
		$fn();
	}
}
echo "geçen: {$GLOBALS['pa_pass']}  kalan: {$GLOBALS['pa_fail']}\n";
exit($GLOBALS['pa_fail'] ? 1 : 0);
