<?php
/**
 * @package Pivomart
 */

use Pivomart\Facts;
use Pivomart\Render;
use Pivomart\Settings;

defined( 'ABSPATH' ) || exit;
Render::variant( $component, $variant, array( 'p' => $props, 'f' => Facts::all(), 'social' => (array) Settings::get( 'footer.props.social', array() ) ) );
