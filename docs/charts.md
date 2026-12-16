# World Sim charts

Use `dataChart(options)` from `src/game-ui/chart.js` in a management panel, inspector, or campaign setup preview. The component handles the theme, responsive axes, hover/tap inspection, and keyboard navigation. It doesn't calculate simulation metrics or choose how to aggregate them.

- **Columns** (default) compare buckets such as years of age or education levels. **Line** is for equally spaced snapshots, such as a monthly health series. Pass `null` as a value to show missing observations; the line breaks at gaps.
- Supply a plain-language title, axis labels with units, and ordered `{label, value}` points. For percentages, pass the same unit throughout (e.g. 0–100) and use `formatTick` and `formatValue` to include the percent sign. Supply `formatPoint` when the readout needs context beyond the point’s label.
- Use optional `breakdown` rows for complementary totals, not a repeat of the plot. Numeric `tone` values 0–3 are shades of the player's accent; always label the groups in text. Prefer a collapsed table when exact observations matter.

```js
panel.append(dataChart({
 title:'School enrolment',
 kind:'line',
 xLabel:'Month',
 yLabel:'Enrolled residents',
 points:[
  {label:'January',value:23},
  {label:'February',value:null},
  {label:'March',value:28},
 ],
 table:{label:'Monthly counts',columns:['Month','Residents']},
}));
```

The age-distribution wrapper in `src/game-ui/economy.js` shows how to compute the median, group counts and percentage shares separately from the chart.
