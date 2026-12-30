// Tree-shaken ECharts registration for vue-echarts. Add chart types here as widgets need them;
// importing the full 'echarts' bundle would add ~1 MB to the build.
import { use } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { LineChart, BarChart, PieChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent } from 'echarts/components';

use([CanvasRenderer, LineChart, BarChart, PieChart, GridComponent, TooltipComponent, LegendComponent]);

export { default as VChart } from 'vue-echarts';
