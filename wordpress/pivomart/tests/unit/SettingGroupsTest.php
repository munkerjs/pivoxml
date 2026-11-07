<?php
use Pivomart\SettingGroups;

function test_setting_groups_assign_orders_by_group() {
	$fields = array( array( 'path' => 'b' ), array( 'path' => 'a1' ), array( 'path' => 'a2' ) );
	$out    = SettingGroups::assign( $fields, array( 'A' => array( 'a2', 'a1' ), 'B' => array( 'b' ) ) );
	t_eq( array( 'a1', 'a2', 'b' ), array_column( $out, 'path' ), 'bölüm sırası + bölüm içinde şema sırası' );
	t_eq( array( 'A', 'A', 'B' ), array_column( $out, 'group' ), 'bölüm adı yazılır' );
}

function test_setting_groups_unknown_field_is_not_lost() {
	$out = SettingGroups::assign( array( array( 'path' => 'yeni' ), array( 'path' => 'a' ) ), array( 'A' => array( 'a' ) ) );
	t_eq( array( 'a', 'yeni' ), array_column( $out, 'path' ), 'listede olmayan alan sona gider, kaybolmaz' );
	t_eq( SettingGroups::OTHER, $out[1]['group'], 'listede olmayan alan: Diğer' );
}

function test_setting_groups_empty_group_keeps_fields() {
	$out = SettingGroups::assign( array( array( 'path' => 'a' ) ), array( 'Boş' => array( 'yok' ), 'A' => array( 'a' ) ) );
	t_eq( array( 'a' ), array_column( $out, 'path' ), 'boş bölüm alan düşürmez' );
}

/** Şemadaki her ayar tam bir bölümde, bölümlerde şemada olmayan ayar yok. */
function test_setting_groups_cover_schema() {
	$src = (string) file_get_contents( PM_DIR . '/inc/admin/settings.php' );
	foreach ( array( 'PRODUCT' => '/\$f\( \'(product\.[a-z_.]+)\'/', 'CATALOG' => '/\$f\( \'((?:card|archive)\.[a-z_.]+)\'/' ) as $name => $re ) {
		preg_match_all( $re, $src, $m );
		$schema = $m[1];
		$listed = array_merge( ...array_values( constant( SettingGroups::class . '::' . $name ) ) );
		sort( $schema );
		$sorted = $listed;
		sort( $sorted );
		t_eq( $schema, $sorted, "{$name}: şema ile bölüm listesi aynı" );
		t_eq( count( $listed ), count( array_unique( $listed ) ), "{$name}: ayar iki bölümde olamaz" );
	}
}
