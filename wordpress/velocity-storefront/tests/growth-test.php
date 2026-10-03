<?php
// WordPress bağımsız sözleşme testi: php tests/growth-test.php
define('ABSPATH', '/');
$GLOBALS['opts']=[];$GLOBALS['allowed']=false;
function register_rest_route($ns,$path,$args){$GLOBALS['routes'][$path]=$args;}
function current_user_can($v){return $GLOBALS['allowed'];}
function get_option($k,$d=false){return $GLOBALS['opts'][$k]??$d;}
function update_option($k,$v,$autoload=false){$GLOBALS['opts'][$k]=$v;return true;}
function add_option($k,$v,$a='',$b=false){if(isset($GLOBALS['opts'][$k]))return false;$GLOBALS['opts'][$k]=$v;return true;}
function delete_option($k){unset($GLOBALS['opts'][$k]);}
function wp_cache_delete(...$a){}
function wp_hash($v){return hash('sha256',$v);}
function wp_salt(){return 'test-salt';}
function get_transient($k){return get_option($k);}
function set_transient($k,$v,$ttl){return update_option($k,$v);}
function sanitize_text_field($v){return strip_tags($v);}
function sanitize_textarea_field($v){return strip_tags($v);}
function wp_parse_url($v,$c=-1){return parse_url($v,$c);}
function home_url($v=''){return 'https://shop.example'.$v;}
function esc_url_raw($v){return $v;}
function is_wp_error($v){return $v instanceof WP_Error;}
class VST_Live_Shopping{static function settings(){return ['enabled'=>true,'consent_required'=>false];}static function consent_denied(){return false;}}
class WP_Error{function __construct(...$args){}}
require __DIR__.'/../includes/class-vst-growth.php';
function check($v,$label){if(!$v)throw new Exception($label);}
VST_Growth::routes();
foreach($GLOBALS['routes'] as $path=>$route){if(str_ends_with($path,'/event')||str_ends_with($path,'/display'))continue;foreach(isset($route['methods'])?[$route]:$route as $endpoint){check($endpoint['permission_callback']===[VST_Growth::class,'permission'],'private route permission');}}
check(!VST_Growth::permission(),'anonymous forbidden');$GLOBALS['allowed']=true;check(VST_Growth::permission(),'admin allowed');
$spec=['title'=>'<b>Merhaba</b>','body'=>'Açıklama','buttonText'=>'İncele','url'=>'/shop','imageUrl'=>'','kind'=>'banner','audience'=>'all','placement'=>'shortcode','productIds'=>[],'couponCode'=>'','endsAt'=>gmdate('c',time()+86400),'enabled'=>true];
$n=VST_Growth::normalize($spec);check(!is_wp_error($n)&&$n['title']==='Merhaba','content sanitized');
foreach(['javascript:alert(1)','https://evil.example','//evil.example'] as $url){check(is_wp_error(VST_Growth::normalize(array_merge($spec,['url'=>$url]))),'local URL only');}
check(is_wp_error(VST_Growth::normalize(array_merge($spec,['endsAt'=>'yesterday']))),'strict expiry');check(is_wp_error(VST_Growth::normalize(array_merge($spec,['endsAt'=>gmdate('c',time()+91*86400)]))),'90 day cap');check(!is_wp_error(VST_Growth::normalize(array_merge($spec,['body'=>str_repeat('x',1500),'buttonText'=>str_repeat('x',60)]))),'panel text limits');check(is_wp_error(VST_Growth::normalize(array_merge($spec,['body'=>str_repeat('x',1501)]))),'body limit enforced');
check(is_wp_error(VST_Growth::normalize(array_merge($spec,['kind'=>'php']))),'kind allowlist');
$id='11111111-1111-4111-8111-111111111111';$request=['id'=>$id,'spec'=>$spec];
class Request implements ArrayAccess{private $v;function __construct($v){$this->v=$v;}function get_json_params(){return $this->v['spec'];}function offsetExists($k):bool{return isset($this->v[$k]);}function offsetGet($k):mixed{return $this->v[$k]??null;}function offsetSet($k,$v):void{}function offsetUnset($k):void{}}
$r=new Request($request);$one=VST_Growth::put($r);$two=VST_Growth::put($r);check($one===$two,'idempotent put');check(count(array_filter(array_keys($GLOBALS['opts']),fn($k)=>preg_match('/^vst_growth_[a-f0-9-]{36}$/',$k)))===1,'single campaign after retry');check($one['active'],'active campaign');
$stopped=VST_Growth::stop($r);check(!$stopped['active'],'stopped');check(VST_Growth::stop($r)===$stopped,'idempotent stop');
$expired=['spec'=>array_merge($spec,['endsAt'=>gmdate('c',time()-1)])];check(!VST_Growth::active($expired),'expired hidden');
VST_Growth::put($r);$GLOBALS['allowed']=false;
$event=new Request(['id'=>$id,'spec'=>['kind'=>'views','session'=>str_repeat('a',32),'token'=>wp_hash($id.'|'.gmdate('Y-m-d'))]]);
check(VST_Growth::event($event)===['ok'=>true],'first view');VST_Growth::event($event);
check(VST_Growth::get($r)['stats']['views']===1,'duplicate view not counted');
$bad=new Request(['id'=>$id,'spec'=>['kind'=>'views','session'=>str_repeat('a',32),'token'=>'wrong']]);check(is_wp_error(VST_Growth::event($bad)),'bad event token');
VST_Growth::stop($r);check(is_wp_error(VST_Growth::event($event)),'stopped campaign rejects event');
echo "Growth permission/validation/idempotency/expiry/event deduplication tests passed\n";
