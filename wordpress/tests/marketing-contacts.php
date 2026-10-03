<?php
// php wordpress/tests/marketing-contacts.php — ağ ve WordPress gerektirmeyen davranış testleri.
define( 'ABSPATH', __DIR__ . '/' );
define( 'MINUTE_IN_SECONDS', 60 );
function is_email($v) { return filter_var($v, FILTER_VALIDATE_EMAIL); }
function wp_unslash($v) { return stripslashes($v); }
function wp_salt($v) { return 'test-secret-' . $v; }
function get_current_blog_id() { return $GLOBALS['blog_id'] ?? 1; }
function admin_url($v) { return 'https://store.example/wp-admin/' . $v; }
function add_query_arg($args, $url) { return $url . '?' . http_build_query($args); }
function get_option($key) { return '1'; }
function current_time($type, $gmt = false) { check($gmt, 'UTC timestamps'); return '2026-10-01 12:00:00'; }
function wp_verify_nonce($nonce, $action) { return $nonce === 'valid'; }
function get_transient($key) { return $GLOBALS['transients'][$key] ?? 0; }
function set_transient($key, $value, $ttl) { $GLOBALS['transients'][$key] = $value; }
function wp_die($message, $title = '', $args = []) { throw new DieResult($message, $args['response'] ?? 500); }
function nocache_headers() {}
function absint($v) { return abs((int)$v); }
function esc_url($v) { return htmlspecialchars($v, ENT_QUOTES); }
function esc_attr($v) { return htmlspecialchars($v, ENT_QUOTES); }
function wp_nonce_field($action, $name, $referer = true, $echo = true) { return '<input name="' . $name . '" value="valid">'; }
function current_user_can($cap) { return $GLOBALS['admin'] ?? false; }
function check_admin_referer($action) { if (!($GLOBALS['admin_nonce'] ?? false)) wp_die('Bad nonce', '', ['response'=>403]); }
class DieResult extends Exception {}
function check($ok, $message) { if (!$ok) throw new Exception($message); }
function expect_status($code, $callback) {
 try { $callback(); throw new Exception('Expected wp_die'); }
 catch (DieResult $e) { check($e->getCode() === $code, 'Expected status ' . $code . ', got ' . $e->getCode()); return $e->getMessage(); }
}
class FakeContactsDB {
 public $prefix = 'wp_2_'; public $rows = []; public $queries = []; public $updates = 0; public $args;
 function prepare($sql, ...$args) { $this->args = $args; return $sql; }
 function query($sql) {
  $this->queries[] = $sql;
  list($email,$hash,$status,$source,$version,$text,$time) = $this->args;
  if (!isset($this->rows[$email])) $this->rows[$email] = (object)['id'=>count($this->rows)+1,'email'=>$email,'status'=>$status,'source'=>$source,'consent_version'=>$version,'consent_text'=>$text,'consented_at'=>$time];
  return 1;
 }
 function get_row($sql) { foreach($this->rows as $row) if($row->id === $this->args[0]) return $row; return null; }
 function get_var($sql) { return count($this->rows); }
 function get_results($sql) {
  check(strpos($sql, "status='subscribed'") !== false, 'export only subscribed');
  return array_slice(array_values(array_filter($this->rows, function($row) { return $row->status === 'subscribed' && $row->id > $this->args[0] && $row->id <= $this->args[1]; })),0,500);
 }
 function update($table, $data, $where) {
  $this->updates++;
  foreach($this->rows as $row) if($row->id === $where['id'] && $row->status === $where['status']) foreach($data as $k=>$v) $row->$k=$v;
  return 1;
 }
}
require __DIR__ . '/../velocity-storefront/includes/class-vst-marketing-contacts.php';
if (in_array('--export-fixture', $argv, true)) {
 $GLOBALS['wpdb']=new FakeContactsDB(); $GLOBALS['admin']=true; $GLOBALS['admin_nonce']=true; $_SERVER['REQUEST_METHOD']='POST';
 for($i=1;$i<=503;$i++) $GLOBALS['wpdb']->rows[$i]=(object)['id'=>$i,'email'=>$i===1?'=formula@example.com':'person'.$i.'@example.com','status'=>$i===2?'unsubscribed':'subscribed','source'=>'newsletter_shortcode','consented_at'=>'2026-10-01 12:00:00','consent_version'=>'2026-10-01','consent_text'=>'İzin, "açık"'];
 VST_Marketing_Contacts::export();
}
check(VST_Marketing_Contacts::normalize_email(' Person@Example.COM ') === 'person@example.com', 'normalization');
foreach(['a\nb@example.com', 'bad', ['email'], str_repeat('a',255).'@example.com'] as $bad) check(VST_Marketing_Contacts::normalize_email($bad) === '', 'invalid email rejected');
foreach(['=cmd()', '+SUM(1)', '-2', '@payload', "\t=cmd()", '   =cmd()', "\rcmd"] as $bad) check(substr(VST_Marketing_Contacts::csv_cell($bad),0,1) === "'", 'CSV injection neutralized');
check(VST_Marketing_Contacts::csv_cell('person@example.com') === 'person@example.com', 'ordinary CSV intact');
$GLOBALS['wpdb'] = new FakeContactsDB();
$_SERVER['REQUEST_METHOD']='POST'; $_SERVER['REMOTE_ADDR']='127.0.0.1';
$_POST=['vst_nonce'=>'valid','email'=>'person@example.com'];
expect_status(400, ['VST_Marketing_Contacts','subscribe']);
check(count($GLOBALS['wpdb']->rows) === 0, 'no consent means no insert');
$_POST['consent']='1'; $_POST['vst_nonce']='invalid';
expect_status(403, ['VST_Marketing_Contacts','subscribe']);
check(count($GLOBALS['wpdb']->rows) === 0, 'bad nonce no insert');
$_POST['vst_nonce']='valid';
expect_status(200, ['VST_Marketing_Contacts','subscribe']);
$row=$GLOBALS['wpdb']->rows['person@example.com'];
check($row->consent_text === VST_Marketing_Contacts::CONSENT_TEXT && $row->source === 'newsletter_shortcode', 'consent evidence saved');
check(strpos($GLOBALS['wpdb']->queries[0], 'wp_2_vst_marketing_contacts') !== false, 'site table prefix used');
expect_status(200, ['VST_Marketing_Contacts','subscribe']);
check(count($GLOBALS['wpdb']->rows) === 1, 'duplicate email idempotent');
$url=VST_Marketing_Contacts::unsubscribe_url($row);
parse_str(parse_url($url,PHP_URL_QUERY),$query);
$GLOBALS['blog_id']=2;
check(VST_Marketing_Contacts::unsubscribe_url($row) !== $url, 'unsubscribe token site bound');
$GLOBALS['blog_id']=1;
$_SERVER['REQUEST_METHOD']='GET'; $_GET=$query;
$html=expect_status(200,['VST_Marketing_Contacts','unsubscribe']);
check(strpos($html, 'method="post"') !== false && $GLOBALS['wpdb']->updates === 0, 'GET scanners do not unsubscribe');
$_SERVER['REQUEST_METHOD']='POST'; $_POST=$query+['vst_nonce'=>'valid'];
$_POST['token']='forged'; expect_status(404,['VST_Marketing_Contacts','unsubscribe']);
check($GLOBALS['wpdb']->updates === 0, 'bad unsubscribe token no write');
$_POST['token']=$query['token']; expect_status(200,['VST_Marketing_Contacts','unsubscribe']);
check($row->status === 'unsubscribed', 'valid confirmation withdraws');
$_POST=['email'=>'person@example.com','consent'=>'1','vst_nonce'=>'valid'];
expect_status(200,['VST_Marketing_Contacts','subscribe']);
check($row->status === 'unsubscribed', 'public form cannot reactivate withdrawn email');
expect_status(200,['VST_Marketing_Contacts','subscribe']);
expect_status(429,['VST_Marketing_Contacts','subscribe']);
expect_status(403,['VST_Marketing_Contacts','export']);
$GLOBALS['admin']=true;
expect_status(403,['VST_Marketing_Contacts','export']);
expect_status(403,['VST_Marketing_Contacts','update']);
$_SERVER['REQUEST_METHOD']='GET'; expect_status(405,['VST_Marketing_Contacts','subscribe']);
$csv=shell_exec(escapeshellarg(PHP_BINARY).' '.escapeshellarg(__FILE__).' --export-fixture');
check(substr($csv,0,3) === "\xEF\xBB\xBF", 'UTF8 BOM');
$stream=fopen('php://temp','r+'); fwrite($stream,substr($csv,3)); rewind($stream);
$csvRows=[]; while(($r=fgetcsv($stream,0,',','"','')) !== false) $csvRows[]=$r;
check(count($csvRows) === 503, '502 subscribed rows across batch boundary plus header');
check($csvRows[1][0] === "'=formula@example.com", 'export neutralizes formula');
check($csvRows[1][5] === 'İzin, "açık"', 'CSV quotes and UTF8 round trip');
check($csvRows[2][0] === 'person3@example.com', 'withdrawn omitted');
check($csvRows[502][0] === 'person503@example.com', 'last batch preserved');
echo "marketing-contacts behavior tests passed\n";
