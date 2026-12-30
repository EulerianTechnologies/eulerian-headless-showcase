import { defineAsyncComponent } from 'vue';

// Widget names usable as `component:` in skin.yml. Adding a skin never touches this file;
// adding a new kind of widget (a generic capability every skin can use) does.
export const WIDGETS = {
	KpiTile: defineAsyncComponent(() => import('./widgets/KpiTile.vue')),
	TimeSeriesChart: defineAsyncComponent(() => import('./widgets/TimeSeriesChart.vue')),
	BreakdownChart: defineAsyncComponent(() => import('./widgets/BreakdownChart.vue')),
	DataTable: defineAsyncComponent(() => import('./widgets/DataTable.vue')),
	FreeformTable: defineAsyncComponent(() => import('./widgets/FreeformTable.vue')),
	SessionLog: defineAsyncComponent(() => import('./widgets/SessionLog.vue')),
	QueryBuilder: defineAsyncComponent(() => import('./widgets/QueryBuilder.vue')),
	FunnelChart: defineAsyncComponent(() => import('./widgets/FunnelChart.vue')),
};
