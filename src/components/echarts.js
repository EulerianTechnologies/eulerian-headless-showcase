// Tree-shaken ECharts registration for vue-echarts. Add chart types here as widgets need them;
// importing the full 'echarts' bundle would add ~1 MB to the build.
import { use } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { LineChart, BarChart, PieChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent, AriaComponent } from 'echarts/components';

// AriaComponent: with `aria.enabled` in a chart's option, the canvas gets an aria-label that
// describes its series and values (charts are otherwise silent to screen readers).
use([CanvasRenderer, LineChart, BarChart, PieChart, GridComponent, TooltipComponent, LegendComponent, AriaComponent]);

export { default as VChart } from 'vue-echarts';
