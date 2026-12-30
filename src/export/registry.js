import { getCurrentInstance, inject, onBeforeUnmount, provide, shallowReactive } from 'vue';

// Each widget registers what it shows, so its frame's export menu can turn it into a file without
// knowing the widget. A widget may register several sources (a KPI strip queries the metrics a
// selection reaches apart from the others): the frame exports them as one table.
// A source is a ref/computed of:
//   { kind: 'query', widget, runs: [{ segment, queries, results }] }   (useWidgetData)
//   { kind: 'table', columns: [label], rows: [[value]] }               (widgets with their own data)

const KEY = Symbol('widget-export');
const lists = new WeakMap();

export function registerExport(source) {
	const inst = getCurrentInstance();
	if (!inst) return;
	let list = lists.get(inst);
	if (!list) {
		list = shallowReactive([]);
		lists.set(inst, list);
		provide(KEY, list);
	}
	list.push(source);
	onBeforeUnmount(() => {
		const i = list.indexOf(source);
		if (i >= 0) list.splice(i, 1);
	});
}

/** The export sources of the widget this frame belongs to (null outside a widget). */
export function useExports() {
	return inject(KEY, null);
}
