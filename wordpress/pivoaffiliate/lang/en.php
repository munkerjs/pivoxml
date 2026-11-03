<?php
/**
 * English pack — SOURCE of the text keys (pa_text_keys). Every key here must exist in tr.php too (tests check it).
 * PivoXML Store Builder translates this pack for other languages (scripts/build-pivoaffiliate.sh →
 * apps/web/src/lib/affiliate/themeTexts.en.generated.json). Keep {placeholders}.
 *
 * @package PivoAffiliate
 */

defined( 'ABSPATH' ) || exit;

return array(
	// Genel (header / footer / gezinme).
	'skip_link'          => 'Skip to content',
	'menu'               => 'Menu',
	'menu_close'         => 'Close menu',
	'nav_label'          => 'Main menu',
	'search'             => 'Search',
	'search_placeholder' => 'Search products and reviews…',
	'search_title'       => 'Search results for “{arama}”',
	'search_count'       => '{sayi} results',
	'search_empty'       => 'Nothing matched your search. Try another word or browse the categories.',
	'home'               => 'Home',
	'breadcrumb_label'   => 'Breadcrumb',
	'pagination_label'   => 'Pages',
	'pagination_prev'    => 'Previous',
	'pagination_next'    => 'Next',
	'footer_links'       => 'Links',
	'footer_disclosure'  => 'Affiliate disclosure',
	'copyright'          => '© {yil} {site}. All rights reserved.',
	'not_found_title'    => 'Page not found',
	'not_found_text'     => 'The page you are looking for may have moved or been removed. Try a search or browse our latest reviews.',
	'archive_empty'      => 'Nothing here yet.',

	// Ana sayfa / listeler.
	'featured_title'     => 'Featured reviews',
	'latest_title'       => 'Latest reviews',
	'categories_title'   => 'Browse by category',
	'posts_title'        => 'From the blog',
	'view_all'           => 'View all',
	'reviews_count'      => '{sayi} reviews',
	'read_review'        => 'Read review',
	'read_more'          => 'Read more',
	'subcategories'      => 'Subcategories',
	'blog_title'         => 'Blog',
	'type_review'        => 'Review',
	'type_post'          => 'Article',
	'type_page'          => 'Page',

	// Yazı / sayfa.
	'updated_on'         => 'Updated {tarih}',
	'published_on'       => 'Published {tarih}',
	'reading_time'       => '{dakika} min read',
	'toc'                => 'Contents',
	'on_this_page'       => 'On this page',
	'tags'               => 'Tags',
	'related_posts'      => 'You may also like',

	// Ürün (inceleme) sayfası.
	'pa_buy'             => 'Buy on {platform}',
	'pa_buy_note'        => 'Current price, availability and delivery details are shown on {platform}.',
	'pa_card_buy'        => 'View on {platform}',
	'pa_sticky_buy'      => 'View on {platform}',
	'pa_offer_view'      => 'View on {platform}',
	'pa_buy_note_multi'  => 'Current price, availability and delivery details are shown on each platform.',
	'pa_other_platforms' => 'Also available on:',
	'pa_where_to_buy'    => 'Where to buy',
	'pa_where_to_buy_note' => 'This product is listed on more than one platform. Compare the current price, delivery and return terms on each platform before you buy.',
	'pa_disclosure'      => 'Some links on this site are affiliate links: we may earn a commission from qualifying purchases, at no extra cost to you.',
	'pa_disclosure_amazon' => 'As an Amazon Associate we earn from qualifying purchases.',
	'pa_updated'         => 'Last updated: {tarih}',
	'pa_verdict'         => 'Our verdict',
	'pa_best_for'        => 'Best for',
	'pa_brand'           => 'Brand',
	'pa_gallery'         => 'Product images',
	'pa_image_n'         => 'Image {sayi}',
	'pa_highlights'      => 'What customers say',
	'pa_highlights_note' => 'A summary of overall customer feedback, written by us — not verbatim reviews.',
	'pa_tone_positive'   => 'Praised',
	'pa_tone_mixed'      => 'Mixed opinions',
	'pa_tone_negative'   => 'Watch out',
	'pa_pros'            => 'Pros',
	'pa_cons'            => 'Cons',
	'pa_review'          => 'Full review',
	'pa_compare'         => 'Comparison',
	'pa_compare_intro'   => 'How it compares with similar products in the same category.',
	'pa_compare_feature' => 'Feature',
	'pa_this_product'    => 'This product',
	'pa_specs'           => 'Specifications',
	'pa_videos'          => 'Videos',
	'pa_play_video'      => 'Play video',
	'pa_watch_on'        => 'Watch on {platform}',
	'pa_faq'             => 'Frequently asked questions',
	'pa_related'         => 'Similar products',
	'pa_unavailable'     => 'This product currently appears to be unavailable on {platform}. You can check its status and similar options there.',

	// Bakım modu.
	'mt_title'           => 'Coming soon',
	'mt_text'            => 'We are preparing the site. Please check back shortly.',
);
