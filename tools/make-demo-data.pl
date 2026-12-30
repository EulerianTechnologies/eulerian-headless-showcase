#!/usr/bin/env perl
# Synthetic demo data for eulerian-headless-showcase.
#
# Generates every session of a fictional e-commerce store, then writes them at hit level
# (visits.json): every visit with its pages, sales and leads. The browser computes any
# cross from that one file with Eulerian's scope rules, so the session log, every skin and
# the headless view agree to the unit. Core Perl + JSON::PP only. Deterministic: same seed,
# same files.
#
# Usage: perl tools/make-demo-data.pl [--out DIR]   (default: public/demo-data)

use strict;
use warnings;
use utf8;
use FindBin qw($Bin);
use File::Path qw(make_path);
use File::Spec;
use Getopt::Long;
use JSON::PP;
use Time::Local qw(timegm);
binmode STDOUT, ":utf8";

my $OUT = File::Spec->catdir($Bin, '..', 'public', 'demo-data');
GetOptions('out=s' => \$OUT) or die "usage: $0 [--out DIR]\n";

use constant {
	SEED                 => 20260930,
	END_DATE             => '2026-09-30',
	DAYS                 => 90,
	TARGET_SESSIONS      => 50_000,
	PREEXISTING_VISITORS => 16_000,    # visitors first seen before the window
	RETURNING_SHARE      => 0.38,
	SESSION_LOG_SIZE     => 2000,
	SESSION_PAGE_SIZE    => 500,
	STORE_NAME           => 'Atelier Boréal',
	CURRENCY             => 'EUR',
};

# ---------------------------------------------------------------------------
# Deterministic PRNG: xorshift128 on 32-bit words.
# Perl's rand() depends on the build, and transcendental functions (log, sin, exp)
# can differ in the last bit across libm versions. Everything below uses only
# integer ops and IEEE +,-,*,/ so output is identical on every platform.
# ---------------------------------------------------------------------------
my @S = (SEED, 362436069, 521288629, 88675123);

sub rnd {
	my $t = ($S[0] ^ ($S[0] << 11)) & 0xFFFFFFFF;
	@S[0 .. 2] = @S[1 .. 3];
	$S[3] = ($S[3] ^ ($S[3] >> 19) ^ ($t ^ ($t >> 8))) & 0xFFFFFFFF;
	return $S[3] / 4294967296;
}
rnd() for 1 .. 64;    # warm up away from the low-entropy seed state

sub randint { int(rnd() * $_[0]) }
sub chance  { rnd() < $_[0] }

# Approximately normal noise around 0 (Irwin-Hall, sd ~0.58) without log/sqrt.
sub noise { rnd() + rnd() + rnd() + rnd() - 2 }

# Weighted choice over [value, weight] pairs. Returns a closure for speed.
sub picker {
	my @pairs = @_;
	my $total = 0;
	$total += $_->[1] for @pairs;
	return sub {
		my $r = rnd() * $total;
		for my $p (@pairs) {
			return $p->[0] if ($r -= $p->[1]) < 0;
		}
		return $pairs[-1][0];
	};
}

# ---------------------------------------------------------------------------
# Calendar
# ---------------------------------------------------------------------------
my ($EY, $EM, $ED) = split /-/, END_DATE;
my $END_EPOCH = timegm(0, 0, 0, $ED, $EM - 1, $EY);
my @DAY_EPOCH = map { $END_EPOCH - (DAYS - 1 - $_) * 86400 } 0 .. DAYS - 1;
my @DATES     = map { ymd($_) } @DAY_EPOCH;

sub ymd {
	my @t = gmtime shift;
	sprintf '%04d-%02d-%02d', $t[5] + 1900, $t[4] + 1, $t[3];
}

sub iso {
	my @t = gmtime shift;
	sprintf '%04d-%02d-%02dT%02d:%02d:%02dZ', $t[5] + 1900, $t[4] + 1, $t[3], $t[2], $t[1], $t[0];
}

# Commercial calendar of the store: summer sale, August holidays, back-to-school push.
sub period_of {
	my $d = shift;
	return 'summer_sale' if $d le '2026-07-19';
	return 'holidays'    if $d ge '2026-08-01' && $d le '2026-08-24';
	return 'rentree'     if $d ge '2026-09-01' && $d le '2026-09-15';
	return 'normal';
}

my %SEASON  = (summer_sale => 1.18, holidays => 0.78, rentree => 1.20, normal => 1.0);
my @WEEKDAY = (1.10, 1.06, 1.03, 1.00, 0.98, 0.90, 0.88);    # Sun..Sat
# Autumn ramp: knitwear demand grows through September.
sub autumn_ramp { my $d = shift; $d ge '2026-09-16' ? 1.08 : $d ge '2026-08-25' ? 0.95 : 1.0 }

# ---------------------------------------------------------------------------
# Catalog and site map
# ---------------------------------------------------------------------------
# [sku, slug, category, price in cents, popularity]
my @PRODUCTS = (
	[qw(A01 merino-crew-sweater sweaters 12900 9)],   [qw(A02 cable-knit-sweater sweaters 14900 7)],
	[qw(A03 alpaca-turtleneck sweaters 18900 5)],     [qw(A04 fisherman-sweater sweaters 15900 6)],
	[qw(A05 lambswool-v-neck sweaters 9900 6)],       [qw(A06 nordic-pattern-sweater sweaters 16900 5)],
	[qw(B01 shawl-collar-cardigan cardigans 17900 4)], [qw(B02 merino-cardigan cardigans 13900 5)],
	[qw(B03 chunky-cardigan cardigans 19900 3)],      [qw(B04 cropped-cardigan cardigans 11900 3)],
	[qw(C01 ribbed-beanie beanies-scarves 3900 8)],   [qw(C02 pompom-beanie beanies-scarves 4500 5)],
	[qw(C03 merino-scarf beanies-scarves 5900 6)],    [qw(C04 cashmere-scarf beanies-scarves 12900 3)],
	[qw(C05 snood beanies-scarves 4900 3)],           [qw(C06 balaclava beanies-scarves 4200 2)],
	[qw(D01 wool-hiking-socks socks 1900 7)],         [qw(D02 cabin-socks socks 2400 5)],
	[qw(D03 merino-dress-socks socks 2200 4)],        [qw(D04 sock-gift-box socks 5900 2)],
	[qw(E01 waxed-field-jacket jackets 28900 3)],     [qw(E02 quilted-vest jackets 14900 4)],
	[qw(E03 wool-overshirt jackets 15900 4)],         [qw(E04 down-parka jackets 34900 3)],
	[qw(F01 knit-mittens accessories 3500 4)],        [qw(F02 leather-gloves accessories 6900 3)],
	[qw(F03 wool-blanket accessories 11900 3)],       [qw(F04 care-kit accessories 2500 2)],
	[qw(F05 tote-bag accessories 2900 2)],            [qw(F06 gift-card accessories 5000 2)],
);
my @CATEGORIES = qw(sweaters cardigans beanies-scarves socks jackets accessories);
my %PRODUCTS_BY_CAT;
push @{ $PRODUCTS_BY_CAT{ $_->[2] } }, $_ for @PRODUCTS;

my $pick_product = picker(map { [$_, $_->[4]] } @PRODUCTS);
my %pick_product_in = map {
	my $c = $_;
	($c => picker(map { [$_, $_->[4]] } @{ $PRODUCTS_BY_CAT{$c} }))
} @CATEGORIES;
my $pick_category = picker([sweaters => 30], [cardigans => 15], ['beanies-scarves' => 20], [socks => 12], [jackets => 14], [accessories => 9]);
my $pick_content  = picker(['content::our-story' => 3], ['content::size-guide' => 4], ['content::delivery-returns' => 3]);

my %CONTENT_URL = (
	'content::our-story'        => '/our-story',
	'content::size-guide'       => '/size-guide',
	'content::delivery-returns' => '/delivery-returns',
);

# A page is { name, url, type, sku?, cat? }.
sub page_home     { { name => 'home', url => '/', type => 'home' } }
sub page_search   { { name => 'search', url => '/search', type => 'search' } }
sub page_cart     { { name => 'cart', url => '/cart', type => 'cart' } }
sub page_login    { { name => 'account::login', url => '/account/login', type => 'account' } }
sub page_checkout { my $s = shift; { name => "checkout::$s", url => "/checkout/$s", type => "checkout_$s" } }
# Custom-order quote form: the lead path (Eulerian "estimate"). The lead fires on the confirmation.
sub page_quote    { my $s = shift; { name => "quote::$s", url => "/custom-order/$s", type => "quote_$s" } }
sub page_category { my $c = shift // $pick_category->(); { name => "category::$c", url => "/c/$c", type => 'category', cat => $c } }
sub page_content  { my $n = $pick_content->(); { name => $n, url => $CONTENT_URL{$n}, type => 'content' } }

sub page_product {
	my $cat = shift;
	my $p = $cat ? $pick_product_in{$cat}->() : $pick_product->();
	return { name => "product::$p->[1]", url => '/p/' . lc($p->[0]) . "-$p->[1]", type => 'product', sku => $p->[0], cat => $p->[2], price => $p->[3] };
}

my @SEARCH_TERMS = ('pull laine', 'bonnet', 'chaussettes', 'cardigan', 'merino', 'parka', 'écharpe', 'gants', 'cadeau', 'alpaga', 'plaid', 'mitaines', 'veste', 'col roulé', 'soldes');
my @FILTER_TYPES = qw(size color price material);

# ---------------------------------------------------------------------------
# Audience
# ---------------------------------------------------------------------------
my $pick_country = picker([FR => 62], [CA => 25], [BE => 5], [CH => 4], [US => 2], [DE => 1], [GB => 1]);
my %pick_city = (
	FR => picker([Paris => 30], [Lyon => 12], [Marseille => 10], [Toulouse => 8], [Bordeaux => 8], [Nantes => 7], [Lille => 7], [Rennes => 6], [Strasbourg => 6], [Montpellier => 6]),
	CA => picker(['Montréal' => 45], ['Québec' => 18], [Toronto => 15], [Vancouver => 8], [Ottawa => 7], [Sherbrooke => 7]),
	BE => picker([Bruxelles => 60], ['Liège' => 25], [Namur => 15]),
	CH => picker(['Genève' => 55], [Lausanne => 45]),
	US => picker(['New York' => 60], [Boston => 40]),
	DE => picker([Berlin => 100]),
	GB => picker([London => 100]),
);
# UTC offset (hours) in this summer window, used to place visits at plausible local times.
my %UTC_OFFSET = (FR => 2, BE => 2, CH => 2, DE => 2, GB => 1, CA => -4, US => -4);
my %CITY_OFFSET = (Vancouver => -7);

my $pick_device = picker([desktop => 40], [mobile => 52], [tablet => 8]);
my %pick_tech = (
	desktop => picker([['Chrome', 'Windows'] => 45], [['Edge', 'Windows'] => 15], [['Safari', 'macOS'] => 15], [['Chrome', 'macOS'] => 12], [['Firefox', 'Windows'] => 8], [['Firefox', 'Linux'] => 3], [['Chrome', 'Linux'] => 2]),
	mobile  => picker([['Safari', 'iOS'] => 55], [['Chrome', 'Android'] => 38], [['Samsung Internet', 'Android'] => 7]),
	tablet  => picker([['Safari', 'iPadOS'] => 70], [['Chrome', 'Android'] => 30]),
);

# Local-time traffic profile, hours 0..23: evening peak, quiet nights.
my @LOCAL_HOUR = (1.0, 0.6, 0.4, 0.3, 0.3, 0.4, 0.8, 1.5, 2.5, 3.2, 3.5, 3.6, 3.8, 3.6, 3.4, 3.4, 3.5, 3.8, 4.2, 4.8, 5.2, 5.0, 3.8, 2.2);
my $pick_local_hour = picker(map { [$_, $LOCAL_HOUR[$_]] } 0 .. 23);

my @visitors;    # index = visitor number - 1

sub new_visitor {
	my $country = $pick_country->();
	my $device  = $pick_device->();
	my ($browser, $os) = @{ $pick_tech{$device}->() };
	my $v = { id => scalar(@visitors) + 1, country => $country, city => $pick_city{$country}->(), device => $device, browser => $browser, os => $os };
	push @visitors, $v;
	return $v;
}

# ---------------------------------------------------------------------------
# Acquisition
# ---------------------------------------------------------------------------
my @CHANNELS = qw(SEO SEA Direct Social Emailing Affiliation Display Referral);
my %CHANNEL_W_NEW = (SEO => 32, SEA => 18, Direct => 15, Social => 12, Emailing => 2, Affiliation => 7, Display => 8, Referral => 6);
my %CHANNEL_W_RET = (SEO => 20, SEA => 10, Direct => 35, Social => 7, Emailing => 18, Affiliation => 4, Display => 3, Referral => 3);

sub channel_picker {
	my ($returning, $date, $wday) = @_;
	my %w = %{ $returning ? \%CHANNEL_W_RET : \%CHANNEL_W_NEW };
	my $period = period_of($date);
	$w{Emailing} *= 3 if $wday == 2 || $wday == 4;    # newsletter sends on Tuesday and Thursday
	if ($period eq 'summer_sale' || $period eq 'rentree') {
		$w{Emailing} *= 1.5;
		$w{SEA}      *= 1.2;
		$w{Display}  *= 1.5;
	}
	return picker(map { [$_, $w{$_}] } @CHANNELS);
}

my %pick_source = (
	SEO         => picker([google => 85], [bing => 8], [qwant => 4], [duckduckgo => 3]),
	SEA         => picker([google => 88], [bing => 12]),
	Direct      => picker(['(direct)' => 1]),
	Social      => picker([instagram => 45], [facebook => 30], [pinterest => 20], [linkedin => 5]),
	Emailing    => picker([newsletter => 1]),
	Affiliation => picker(['cashback-partner' => 55], ['fashion-comparator' => 45]),
	Display     => picker(['programmatic' => 1]),
	Referral    => picker(['knitting-forum.example' => 40], ['outdoor-blog.example' => 35], ['gift-guide.example' => 25]),
);

sub campaign_for {
	my ($channel, $date) = @_;
	my $period = period_of($date);
	my $seasonal = $period eq 'summer_sale' ? 'summer-sale-2026' : $period eq 'rentree' ? 'rentree-2026' : undef;
	if ($channel eq 'SEA') {
		return $seasonal if $seasonal && chance(0.35);
		return chance(0.5) ? 'brand' : 'generic-knitwear';
	}
	if ($channel eq 'Emailing') {
		return $seasonal if $seasonal && chance(0.6);
		return 'newsletter-weekly';
	}
	if ($channel eq 'Display') {
		return $seasonal if $seasonal && chance(0.4);
		return chance(0.6) ? 'retargeting' : 'prospecting';
	}
	if ($channel eq 'Social') {
		return 'autumn-influence' if $date ge '2026-09-01' && chance(0.3);
		return undef;
	}
	return undef;
}

# ---------------------------------------------------------------------------
# Session behaviour
# ---------------------------------------------------------------------------
my %pick_landing = (
	Direct      => picker([home => 70], [category => 10], [product => 12], [account => 8]),
	SEO         => picker([home => 15], [category => 30], [product => 45], [content => 10]),
	SEA         => picker([home => 25], [category => 35], [product => 40]),
	Social      => picker([product => 60], [category => 20], [home => 15], [content => 5]),
	Emailing    => picker([category => 50], [product => 30], [home => 20]),
	Affiliation => picker([product => 70], [category => 20], [home => 10]),
	Display     => picker([product => 45], [category => 35], [home => 20]),
	Referral    => picker([home => 30], [content => 30], [product => 25], [category => 15]),
);
my %BOUNCE = (Direct => .32, SEO => .45, SEA => .40, Social => .62, Emailing => .36, Affiliation => .48, Display => .66, Referral => .50);
my %BUY    = (Direct => .022, SEO => .014, SEA => .019, Social => .006, Emailing => .028, Affiliation => .024, Display => .007, Referral => .012);
my %DEVICE_BUY = (desktop => 1.25, tablet => 1.0, mobile => 0.75);
# Quote requests for custom knitwear and corporate gifts: mostly desktop, from search and referrals.
my %LEAD = (Direct => .006, SEO => .007, SEA => .005, Social => .002, Emailing => .006, Affiliation => .002, Display => .002, Referral => .012);
my %DEVICE_LEAD = (desktop => 1.5, tablet => 1.0, mobile => 0.6);

# Page group (Eulerian "pagegroup"): the page type, with funnel steps folded together.
sub page_group {
	my $type = shift;
	return 'checkout' if $type =~ /^checkout_/;
	return 'quote'    if $type =~ /^quote_/;
	return $type;
}

# Browsing transitions for sessions that do not convert.
my %pick_next = (
	home       => picker([category => 45], [product => 20], [search => 20], [content => 10], [account => 5]),
	category   => picker([product => 60], [category => 20], [search => 10], [home => 10]),
	product    => picker([product => 40], [category => 25], [search => 10], [home => 7], [content => 10], [cart => 8]),
	search     => picker([product => 70], [search => 15], [category => 15]),
	cart       => picker([checkout_shipping => 30], [product => 40], [category => 30]),
	checkout_shipping => picker([checkout_payment => 40], [cart => 60]),
	checkout_payment  => picker([cart => 100]),
	content    => picker([home => 40], [category => 40], [product => 20]),
	account    => picker([home => 50], [category => 30], [cart => 20]),
);

sub make_page {
	my ($type, $from) = @_;
	return page_home()                 if $type eq 'home';
	return page_search()               if $type eq 'search';
	return page_cart()                 if $type eq 'cart';
	return page_login()                if $type eq 'account';
	return page_content()              if $type eq 'content';
	return page_checkout('shipping')   if $type eq 'checkout_shipping';
	return page_checkout('payment')    if $type eq 'checkout_payment';
	return page_category()             if $type eq 'category';
	# Products reached from a category page mostly stay in that category.
	return page_product($from && $from->{cat} && chance(0.6) ? $from->{cat} : undef) if $type eq 'product';
	die "unknown page type $type";
}

sub dwell {
	my $type = shift;
	return 20 + randint(60) if $type =~ /^(cart|checkout_)/;
	my $u = rnd();
	return 8 + int(170 * $u * $u);    # skewed: most pages are glanced at, a few are read
}

# Builds the event list of one session.
# Returns (events, revenue cents, page list, lead cents, seconds spent on each page).
sub journey {
	my ($channel, $device, $returning) = @_;
	my @pages;
	my $landing = make_page($pick_landing{$channel}->());
	push @pages, $landing;

	my $p_bounce = $BOUNCE{$channel} + ($device eq 'mobile' ? 0.05 : 0) - ($returning ? 0.07 : 0);
	my $bounce = chance($p_bounce);
	my $buy = !$bounce && chance($BUY{$channel} * ($returning ? 1.7 : 1) * $DEVICE_BUY{$device} / (1 - $p_bounce));
	my $lead = !$bounce && !$buy && chance($LEAD{$channel} * $DEVICE_LEAD{$device} / (1 - $p_bounce));

	my (@cart, %actions_on);    # actions keyed by page index
	if ($buy) {
		# Converting path: browse, add 1-3 items, then the checkout funnel.
		my $items = 1 + (chance(0.35) ? 1 : 0) + (chance(0.12) ? 1 : 0);
		my $browse = 1 + randint(5);
		for (1 .. $browse) {
			push @pages, make_page(chance(0.7) ? 'product' : 'category', $pages[-1]);
		}
		for (1 .. $items) {
			my $p = $pages[-1]{type} eq 'product' ? $pages[-1] : make_page('product', $pages[-1]);
			push @pages, $p unless $p == $pages[-1];
			push @{ $actions_on{$#pages} }, { name => 'add_to_cart', params => { sku => $p->{sku} } };
			push @cart, $p->{price};
			push @pages, make_page('product', $p) if $_ < $items;
		}
		push @pages, page_cart();
		push @pages, page_login() if $returning && chance(0.5);
		push @pages, page_checkout('shipping'), page_checkout('payment'), page_checkout('confirmation');
	}
	elsif ($lead) {
		# Lead path: a little browsing, then the custom-order form and its confirmation.
		for (1 .. randint(4)) {
			push @pages, make_page($pick_next{ $pages[-1]{type} }->(), $pages[-1]);
		}
		push @pages, page_quote('request'), page_quote('confirmation');
	}
	elsif (!$bounce) {
		my $max = 2 + randint(18);
		while (@pages < $max) {
			my $next = $pick_next{ $pages[-1]{type} }->();
			push @pages, make_page($next, $pages[-1]);
			last unless chance(0.70);
		}
	}

	# Page-level actions for every path (add_to_cart already placed on converting paths).
	for my $i (0 .. $#pages) {
		my $p = $pages[$i];
		my $a = $actions_on{$i} //= [];
		if ($p->{type} eq 'product') {
			unshift @$a, { name => 'view_item', params => { sku => $p->{sku} } };
			push @$a, { name => 'add_to_cart', params => { sku => $p->{sku} } } if !$buy && chance(0.07);
		}
		push @$a, { name => 'search', params => { search_term => $SEARCH_TERMS[ randint(scalar @SEARCH_TERMS) ] } } if $p->{type} eq 'search';
		push @$a, { name => 'filter', params => { filter_type => $FILTER_TYPES[ randint(scalar @FILTER_TYPES) ] } } if $p->{type} eq 'category' && chance(0.25);
		push @$a, { name => 'newsletter_signup' } if $p->{type} eq 'home' && chance(0.01);
		push @$a, { name => 'begin_checkout' } if $p->{type} eq 'checkout_shipping';
	}

	my $revenue = 0;
	if ($buy) {
		$revenue += $_ for @cart;
		$revenue += 590 if $revenue < 9000;    # shipping below the free-delivery threshold
	}

	# Estimated value of the custom order, EUR 250 to 2,500 in steps of 10.
	my $lead_cents = $lead ? (25 + randint(226)) * 1000 : 0;

	my (@events, @time_on, $t);
	$t = 0;
	for my $i (0 .. $#pages) {
		my $p = $pages[$i];
		push @events, { t => $t, type => 'page', name => $p->{name}, url => $p->{url} };
		my $d = dwell($p->{type});
		my $at = $t;
		for my $a (@{ $actions_on{$i} }) {
			$at += 1 + int($d * 0.4 * rnd());
			my $e = { t => $at, type => 'action', name => $a->{name} };
			$e->{params} = $a->{params} if $a->{params};
			push @events, $e;
		}
		if ($p->{name} eq 'checkout::confirmation') {
			push @events, { t => $at + 1, type => 'order', name => 'purchase', revenue => $revenue / 100, currency => CURRENCY, _cents => $revenue };
		}
		if ($p->{name} eq 'quote::confirmation') {
			push @events, { t => $at + 1, type => 'lead', name => 'quote_request', amount => $lead_cents / 100, currency => CURRENCY };
		}
		my $next = ($at > $t ? $at : $t) + $d;
		push @time_on, $next - $t;    # time on page: until the next page (or the end of the visit)
		$t = $next;
	}
	return (\@events, $revenue, \@pages, $lead_cents, \@time_on);
}

# ---------------------------------------------------------------------------
# Generate sessions, day by day
# ---------------------------------------------------------------------------
new_visitor() for 1 .. PREEXISTING_VISITORS;

my @day_weight = map {
	my $wday = (gmtime $DAY_EPOCH[$_])[6];
	$WEEKDAY[$wday] * $SEASON{ period_of($DATES[$_]) } * autumn_ramp($DATES[$_]) * (1 + 0.1 * noise());
} 0 .. DAYS - 1;
my $weight_sum = 0;
$weight_sum += $_ for @day_weight;

my @sessions;
for my $di (0 .. DAYS - 1) {
	my $date = $DATES[$di];
	my $wday = (gmtime $DAY_EPOCH[$di])[6];
	my $n = int(TARGET_SESSIONS * $day_weight[$di] / $weight_sum + 0.5);
	my $known = scalar @visitors;    # returning visits only pick visitors seen before today
	my %pick_channel = (0 => channel_picker(0, $date, $wday), 1 => channel_picker(1, $date, $wday));
	my @day;
	for my $k (1 .. $n) {
		my $returning = chance(RETURNING_SHARE) ? 1 : 0;
		my $v = $returning ? $visitors[ randint($known) ] : new_visitor();
		my $channel = $pick_channel{$returning}->();
		my ($events, $revenue, $pages, $lead_cents, $time_on) = journey($channel, $v->{device}, $returning);

		my $offset = $CITY_OFFSET{ $v->{city} } // $UTC_OFFSET{ $v->{country} };
		my $hour = ($pick_local_hour->() - $offset) % 24;
		my $start = $DAY_EPOCH[$di] + $hour * 3600 + randint(3600);

		push @day, {
			_order => $k, _start => $start, _revenue => $revenue, _lead => $lead_cents, _pages => $pages, _time_on => $time_on, _date => $date,
			visitor_id => sprintf('v_%06d', $v->{id}), _vid => $v->{id},
			start => iso($start), device => $v->{device}, browser => $v->{browser}, os => $v->{os},
			country => $v->{country}, city => $v->{city},
			channel => $channel, source => $pick_source{$channel}->(), campaign => campaign_for($channel, $date),
			returning => $returning ? JSON::PP::true : JSON::PP::false, _returning => $returning,
			events => $events,
		};
	}
	# Chronological ids; generation order breaks ties so the sort is total.
	push @sessions, sort { $a->{_start} <=> $b->{_start} || $a->{_order} <=> $b->{_order} } @day;
}
$sessions[$_]{session_id} = sprintf('s_%06d', $_ + 1) for 0 .. $#sessions;

# ---------------------------------------------------------------------------
# Hit-level visit table: one row per visit, with its pages, sales and leads
# ---------------------------------------------------------------------------
# Row: [date, channel, source, campaign, device, browser, os, country, city, visitor,
#       [page, ...], [[hit, cents], ...] sales, [[hit, cents], ...] leads, [seconds on page, ...]]
# Dimensions are indexes into `dict`; `hit` is the position of the page in the visit.
# Visit dimensions are captured at the start of the visit (Eulerian "_s" dimensions).
my @VISIT_DIMS = qw(date channel source campaign device browser os country city);

my $JSON = JSON::PP->new->canonical(1)->utf8(1);

# Sort with nulls first, then by string; keeps dictionaries stable across runs.
sub dict_sort { (defined $a ? 1 : 0) <=> (defined $b ? 1 : 0) || ($a // '') cmp ($b // '') }

my (%values, %group_of_page);
for my $s (@sessions) {
	$values{$_}{ $s->{$_} // "\x00" } = $s->{$_} for grep { $_ ne 'date' } @VISIT_DIMS;
	for my $p (@{ $s->{_pages} }) {
		$values{page}{ $p->{name} } = $p->{name};
		$group_of_page{ $p->{name} } = page_group($p->{type});
	}
}
my %dict = (date => \@DATES);
$dict{$_} = [sort dict_sort values %{ $values{$_} }] for grep { $_ ne 'date' } @VISIT_DIMS, 'page';
$dict{page_group} = [sort { $a cmp $b } keys %{ { map { $_ => 1 } values %group_of_page } }];
my %index;
for my $dim (keys %dict) {
	my $vals = $dict{$dim};
	$index{$dim} = { map { (($vals->[$_] // "\x00") => $_) } 0 .. $#$vals };
}
my @page_group_of = map { $index{page_group}{ $group_of_page{$_} } } @{ $dict{page} };

my @rows;
for my $s (@sessions) {
	my @pages = @{ $s->{_pages} };
	my ($sale_hit) = grep { $pages[$_]{name} eq 'checkout::confirmation' } 0 .. $#pages;
	my ($lead_hit) = grep { $pages[$_]{name} eq 'quote::confirmation' } 0 .. $#pages;
	push @rows, [
		(map { $index{$_}{ ($_ eq 'date' ? $s->{_date} : $s->{$_}) // "\x00" } } @VISIT_DIMS),
		$s->{_vid},
		[map { $index{page}{ $_->{name} } } @pages],
		$s->{_revenue} ? [[$sale_hit, $s->{_revenue}]] : [],
		$s->{_lead} ? [[$lead_hit, $s->{_lead}]] : [],
		$s->{_time_on},
	];
}

# ---------------------------------------------------------------------------
# Raw totals straight from the sessions (not from the rows), for the self-check and tests
# ---------------------------------------------------------------------------
# Unique visitors are bound to the calendar month (Eulerian "visitor"): a period's figure is
# the sum of each month's distinct visitors. Daily visitors ("dvisitor") are bound to the day.
my $month = sub { substr $_[0], 0, 7 };
my %raw = map { $_ => 0 } qw(sessions pageviews bounces conversions revenue_cents leads lead_revenue_cents entrances exits time_on_page);
my (%month_visitors, %day_visitors, %raw_by_channel, %raw_by_date, %raw_by_device_pv, %raw_by_group_pv, %sept_by_device, %sessions_with_page);
for my $s (@sessions) {
	my @ev = @{ $s->{events} };
	my $pv = grep { $_->{type} eq 'page' } @ev;
	$raw{sessions}++;
	$raw{pageviews} += $pv;
	$raw{bounces}++ if $pv == 1;
	$raw{conversions} += grep { $_->{type} eq 'order' } @ev;
	$raw{revenue_cents} += $s->{_revenue};
	$raw{leads} += grep { $_->{type} eq 'lead' } @ev;
	$raw{lead_revenue_cents} += $s->{_lead};
	$raw{entrances}++;
	$raw{exits}++;
	$raw{time_on_page} += $_ for @{ $s->{_time_on} };
	$month_visitors{ $month->($s->{_date}) }{ $s->{_vid} } = 1;
	$day_visitors{ $s->{_date} }{ $s->{_vid} } = 1;
	$raw_by_channel{ $s->{channel} }{sessions}++;
	$raw_by_channel{ $s->{channel} }{revenue_cents} += $s->{_revenue};
	$raw_by_date{ $s->{_date} }++;
	$raw_by_device_pv{ $s->{device} } += $pv;
	my %seen;
	for my $p (@{ $s->{_pages} }) {
		$raw_by_group_pv{ page_group($p->{type}) }++;
		$sessions_with_page{ $p->{name} }++ unless $seen{ $p->{name} }++;
	}
	$sept_by_device{ $s->{device} }{ $s->{_vid} } = 1 if $s->{_date} ge '2026-09-01';
}
my $sum_sizes = sub { my $h = shift; my $n = 0; $n += keys %{ $h->{$_} } for keys %$h; $n };
my $raw_users = $sum_sizes->(\%month_visitors);
my $raw_daily = $sum_sizes->(\%day_visitors);

# ---------------------------------------------------------------------------
# Self-check: the encoded rows must reproduce the raw totals exactly
# ---------------------------------------------------------------------------
{
	my %t = map { $_ => 0 } keys %raw;
	my (%mv, %dv);
	for my $r (@rows) {
		my ($date, $vid, $pages, $sales, $leads, $times) = ($dict{date}[ $r->[0] ], @$r[9 .. 13]);
		$t{sessions}++;
		$t{pageviews} += @$pages;
		$t{bounces}++ if @$pages == 1;
		$t{conversions} += @$sales;
		$t{revenue_cents} += $_->[1] for @$sales;
		$t{leads} += @$leads;
		$t{lead_revenue_cents} += $_->[1] for @$leads;
		$t{entrances}++;
		$t{exits}++;
		$t{time_on_page} += $_ for @$times;
		$mv{ $month->($date) }{$vid} = 1;
		$dv{$date}{$vid} = 1;
	}
	my @errors = map { "$_: rows=$t{$_} raw=$raw{$_}" } grep { $t{$_} != $raw{$_} } sort keys %raw;
	push @errors, 'users: rows=' . $sum_sizes->(\%mv) . " raw=$raw_users" if $sum_sizes->(\%mv) != $raw_users;
	push @errors, 'daily_users: rows=' . $sum_sizes->(\%dv) . " raw=$raw_daily" if $sum_sizes->(\%dv) != $raw_daily;
	die "Self-check failed:\n  " . join("\n  ", @errors) . "\n" if @errors;
}

# ---------------------------------------------------------------------------
# Write files
# ---------------------------------------------------------------------------
make_path(File::Spec->catdir($OUT, 'sessions'));
unlink glob(File::Spec->catfile($OUT, 'sessions', 'page-*.json'));
unlink map { File::Spec->catfile($OUT, $_) } qw(facts_sessions.json facts_pages.json facts_events.json);

sub write_file {
	my ($rel, $content) = @_;
	my $path = File::Spec->catfile($OUT, split m{/}, $rel);
	open my $fh, '>:raw', $path or die "$path: $!";
	print $fh $content;
	close $fh;
}

# One row per line for readable diffs.
{
	my $header = $JSON->encode({
		columns => [@VISIT_DIMS, qw(visitor pages sales leads times)],
		dimensions => \@VISIT_DIMS, dict => \%dict, page_group_of => \@page_group_of,
	});
	$header =~ s/\}$//;
	write_file('visits.json', $header . ",\"rows\":[\n" . join(",\n", map { $JSON->encode($_) } @rows) . "\n]}\n");
}

# Session log: the most recent sessions, newest first, Appendix B shape (private _fields dropped).
my @recent = reverse @sessions[ -SESSION_LOG_SIZE .. -1 ];
my $pages = SESSION_LOG_SIZE / SESSION_PAGE_SIZE;
for my $p (0 .. $pages - 1) {
	my @chunk = map {
		my $s = $_;
		my %r = map { $_ => $s->{$_} } grep { !/^_/ } keys %$s;
		$r{events} = [map { my $e = $_; +{ map { $_ => $e->{$_} } grep { !/^_/ } keys %$e } } @{ $s->{events} }];
		\%r;
	} @recent[ $p * SESSION_PAGE_SIZE .. ($p + 1) * SESSION_PAGE_SIZE - 1 ];
	write_file(sprintf('sessions/page-%03d.json', $p + 1), "[\n" . join(",\n", map { $JSON->encode($_) } @chunk) . "\n]\n");
}

# Dataset description and generator-side totals. Tests compare demoSource against these.
my $all_visitors = scalar keys %{ { map { %$_ } values %month_visitors } };
my $meta = {
	dataset => {
		store => STORE_NAME, currency => CURRENCY, seed => SEED,
		from => $DATES[0], to => $DATES[-1], days => DAYS,
		sessions => scalar @sessions, visitors => $all_visitors,
		session_log => { files => $pages, per_file => SESSION_PAGE_SIZE, newest_first => JSON::PP::true },
	},
	totals => { %raw, users => $raw_users, daily_users => $raw_daily },
	checks => {
		sessions_by_channel     => \%raw_by_channel,
		sessions_by_date        => \%raw_by_date,
		pageviews_by_device     => \%raw_by_device_pv,
		pageviews_by_page_group => \%raw_by_group_pv,
		sessions_with_page      => { map { $_ => $sessions_with_page{$_} } qw(cart checkout::confirmation quote::confirmation home) },
		users_by_month          => { map { $_ => scalar keys %{ $month_visitors{$_} } } keys %month_visitors },
		september => {
			from => '2026-09-01', to => '2026-09-30',
			users => scalar keys %{ $month_visitors{'2026-09'} },
			users_by_device => { map { $_ => scalar keys %{ $sept_by_device{$_} } } keys %sept_by_device },
		},
	},
};
write_file('meta.json', JSON::PP->new->canonical(1)->utf8(1)->pretty->indent_length(2)->encode($meta));

printf "%s: %d sessions, %d visitors, %d leads, %d days (%s to %s). Self-check passed.\n",
	STORE_NAME, scalar @sessions, $all_visitors, $raw{leads}, DAYS, $DATES[0], $DATES[-1];
