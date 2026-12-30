import {
	House, LayoutDashboard, ChartLine, ChartBar, ChartPie, Users, UserPlus, Globe, FileText, MousePointerClick,
	Zap, Target, ShoppingCart, Settings, Search, Calendar, Layers, Table, Activity, Compass, Megaphone, List,
	Eye, Clock, Filter, Flag, Signpost, TrendingUp, Database, Inbox, Monitor, Smartphone, Tablet, MapPin, ShoppingBag,
	ChevronRight, ChevronDown, Compass as CompassAlt,
} from 'lucide-vue-next';

// One neutral open icon set (Lucide, ISC) for every skin. skin.yml refers to icons by these names;
// the skin validator rejects names that are not listed here.
export const ICONS = {
	home: House, dashboard: LayoutDashboard, 'chart-line': ChartLine, 'chart-bar': ChartBar, 'chart-pie': ChartPie,
	users: Users, 'user-plus': UserPlus, globe: Globe, page: FileText, click: MousePointerClick, zap: Zap,
	target: Target, cart: ShoppingCart, settings: Settings, search: Search, calendar: Calendar, layers: Layers,
	table: Table, activity: Activity, compass: Compass, megaphone: Megaphone, list: List, eye: Eye, clock: Clock,
	filter: Filter, flag: Flag, signpost: Signpost, trend: TrendingUp, database: Database, inbox: Inbox,
	desktop: Monitor, mobile: Smartphone, tablet: Tablet, pin: MapPin, order: ShoppingBag, 'chevron-right': ChevronRight,
	'chevron-down': ChevronDown, explore: CompassAlt,
};
