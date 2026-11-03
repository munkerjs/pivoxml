<?php
// Bağımsız (WordPress'siz) birim test koşucusu: tests/*Test.php içindeki test_* fonksiyonları, inc/core/*.php üzerinde.
// Kullanım: php tests/run.php [Dosya]   → "geçen: N  kalan: 0" (kalan > 0 ise çıkış kodu 1).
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
foreach (glob(dirname(__DIR__) . '/inc/core/*.php') as $f) {
	require_once $f;
}
$only = $argv[1] ?? '';
foreach (glob(__DIR__ . '/*Test.php') as $f) {
	if ('' === $only || str_contains(basename($f), $only)) {
		require_once $f;
	}
}
foreach (get_defined_functions()['user'] as $fn) {
	if (str_starts_with($fn, 'test_')) {
		$fn();
	}
}
echo "geçen: {$GLOBALS['pa_pass']}  kalan: {$GLOBALS['pa_fail']}\n";
exit($GLOBALS['pa_fail'] ? 1 : 0);
