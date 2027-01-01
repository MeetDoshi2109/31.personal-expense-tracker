/* ==========================================================================
   Spendly — SVG chart engine
   Hand-rolled, dependency-free. Every chart ships:
     · a second visual channel beside hue (dash pattern / value label), and
     · a visible data-table fallback, per the skill's accessible-chart rows.
   ========================================================================== */
(function (global) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uid(prefix) {
    return prefix + Math.random().toString(36).slice(2, 9);
  }

  /* Pretty axis ticks: 0 / half / max, rounded to something readable. */
  function niceMax(value) {
    if (!value || value <= 0) return 10;
    var exp = Math.floor(Math.log10(value));
    var base = Math.pow(10, exp);
    var scaled = value / base;
    var step = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 2.5 ? 2.5 : scaled <= 5 ? 5 : 10;
    return step * base;
  }

  /* ------------------------------------------------------- 1. Trend (area) */
  /* Type: Trend Over Time — line/area. Accessibility Risk: low.
     Fallback: visible data table + concise trend summary. */
  function trendChart(opts) {
    var points = opts.points || [];
    var money = opts.money;
    var label = opts.label || 'Spending trend';
    var w = 360;
    var h = 150;
    var padL = 6;
    var padR = 6;
    var padT = 14;
    var padB = 22;
    var plotW = w - padL - padR;
    var plotH = h - padT - padB;

    if (points.length < 2) {
      return (
        '<figure class="card" style="padding:16px">' +
        '<div class="empty"><p class="empty__title">Not enough data for a trend</p>' +
        '<p class="empty__text">Add a few expenses in this month and the daily trend will appear here.</p></div>' +
        '</figure>'
      );
    }

    var max = niceMax(
      points.reduce(function (m, p) { return Math.max(m, p.cumulative); }, 0)
    );
    var mid = max / 2;

    function xAt(i) {
      return padL + (plotW * i) / (points.length - 1);
    }
    function yAt(v) {
      return padT + plotH - (plotH * v) / max;
    }

    var linePath = points
      .map(function (p, i) { return (i === 0 ? 'M' : 'L') + xAt(i).toFixed(2) + ' ' + yAt(p.cumulative).toFixed(2); })
      .join(' ');
    var areaPath = linePath + ' L' + xAt(points.length - 1).toFixed(2) + ' ' + (padT + plotH) + ' L' + xAt(0).toFixed(2) + ' ' + (padT + plotH) + ' Z';

    var gradId = uid('grad');
    var last = points[points.length - 1];
    var first = points[0];

    var gridlines = [0, 1, 2]
      .map(function (i) {
        var v = (max / 2) * i;
        var y = yAt(v);
        return (
          '<line x1="' + padL + '" x2="' + (w - padR) + '" y1="' + y.toFixed(2) + '" y2="' + y.toFixed(2) +
          '" stroke="var(--color-border)" stroke-width="1" />' +
          '<text x="' + padL + '" y="' + (y - 3).toFixed(2) + '" font-size="9" fill="var(--color-muted-foreground)">' +
          esc(money(v, { zeroDecimals: true })) +
          '</text>'
        );
      })
      .join('');

    var xTicks = '';
    var tickIdx = points.length > 1 ? [0, Math.floor((points.length - 1) / 2), points.length - 1] : [0];
    tickIdx.forEach(function (i) {
      if (!points[i]) return;
      var anchor = i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle';
      xTicks +=
        '<text x="' + xAt(i).toFixed(2) + '" y="' + (h - 6) + '" text-anchor="' + anchor +
        '" font-size="9" fill="var(--color-muted-foreground)">Day ' + points[i].day + '</text>';
    });

    var lastDot =
      '<circle cx="' + xAt(points.length - 1).toFixed(2) + '" cy="' + yAt(last.cumulative).toFixed(2) +
      '" r="4" fill="var(--color-accent)" stroke="var(--color-background)" stroke-width="2" />';
    var firstDot =
      '<circle cx="' + xAt(0).toFixed(2) + '" cy="' + yAt(first.cumulative).toFixed(2) +
      '" r="3" fill="var(--chart-1)" stroke="var(--color-background)" stroke-width="2" />';

    var avgPerDay = opts.daysElapsed ? last.cumulative / opts.daysElapsed : 0;

    var svg =
      '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' +
      esc(label + ': cumulative spending reached ' + money(last.cumulative) + ' by day ' + last.day + '.') + '">' +
      '<defs><linearGradient id="' + gradId + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="var(--chart-1)" stop-opacity="0.45" />' +
      '<stop offset="100%" stop-color="var(--chart-1)" stop-opacity="0.02" />' +
      '</linearGradient></defs>' +
      gridlines +
      '<path d="' + areaPath + '" fill="url(#' + gradId + ')" />' +
      '<path d="' + linePath + '" fill="none" stroke="var(--chart-1)" stroke-width="2.5" ' +
      'stroke-linecap="round" stroke-linejoin="round" />' +
      firstDot +
      lastDot +
      xTicks +
      '</svg>';

    var step = Math.max(1, Math.ceil(points.length / 8));
    var rows = points
      .filter(function (p, i) { return i % step === 0 || i === points.length - 1; })
      .map(function (p) {
        return '<tr><td>Day ' + p.day + '</td><td>' + esc(money(p.amount)) + '</td><td>' + esc(money(p.cumulative)) + '</td></tr>';
      })
      .join('');

    var table =
      '<table class="dtable"><caption>' + esc(label) + ' — cumulative total per day of the month</caption>' +
      '<thead><tr><th scope="col">Day</th><th scope="col">Spent that day</th><th scope="col">Running total</th></tr></thead>' +
      '<tbody>' + rows + '</tbody>' +
      '<tfoot><tr><td colspan="2">Total</td><td>' + esc(money(last.cumulative)) + '</td></tr></tfoot></table>';

    var summary =
      '<p class="text-xs muted">Average <strong class="tnum">' + esc(money(avgPerDay)) + '</strong> per day across ' +
      esc(String(opts.daysElapsed || points.length)) + ' days.</p>';

    return (
      '<figure class="card chart" style="gap:10px">' +
      '<figcaption class="row row--between"><span class="section__title">' + esc(label) + '</span>' +
      '<span class="text-xs muted tnum">' + esc(money(last.cumulative)) + '</span></figcaption>' +
      svg + summary +
      '<button type="button" class="btn btn--secondary btn--sm chart-toggle" aria-expanded="false" data-chart-table>' +
      'Show data table</button>' +
      '<div class="chart-table" hidden>' + table + '</div>' +
      '</figure>'
    );
  }

  /* ------------------------------------------------------ 2. Donut (share) */
  /* Type: Proportional / Percentage. Fallback: percentage table + summary. */
  function donutChart(opts) {
    var rows = opts.rows || [];
    var money = opts.money;
    var label = opts.label || 'Category breakdown';
    var total = opts.total || 0;

    if (!rows.length || total <= 0) {
      return (
        '<figure class="card">' +
        '<div class="empty"><p class="empty__title">No spending recorded</p>' +
        '<p class="empty__text">Once you log an expense, its category share shows up here.</p></div></figure>'
      );
    }

    var size = 132;
    var r = 52;
    var cx = size / 2;
    var cy = size / 2;
    var stroke = 16;
    var circumference = 2 * Math.PI * r;
    var offset = 0;
    var palette = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)', 'var(--chart-7)', 'var(--chart-8)'];

    var segments = rows.slice(0, 8).map(function (row, i) {
      var share = total > 0 ? row.total / total : 0;
      var len = share * circumference;
      var color = row.category.color || palette[i % palette.length];
      var seg =
        '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + color +
        '" stroke-width="' + stroke + '" stroke-dasharray="' + len.toFixed(2) + ' ' + (circumference - len).toFixed(2) +
        '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')" />';
      offset += len;
      return seg;
    });

    var svg =
      '<svg viewBox="0 0 ' + size + ' ' + size + '" role="img" aria-label="' +
      esc(label + ': ' + rows[0].category.name + ' is the largest share at ' + Math.round((rows[0].total / total) * 100) + ' percent of ' + money(total) + '.') + '">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--color-muted)" stroke-width="' + stroke + '" />' +
      segments.join('') +
      '<text x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" font-size="11" fill="var(--color-muted-foreground)">Total</text>' +
      '<text x="' + cx + '" y="' + (cy + 14) + '" text-anchor="middle" font-size="14" font-weight="700" fill="var(--color-foreground)">' +
      esc(money(total, { zeroDecimals: true })) + '</text>' +
      '</svg>';

    /* The list beside the donut doubles as the legend and the accessible reading. */
    var list = rows
      .slice(0, 6)
      .map(function (row, i) {
        var pct = total > 0 ? (row.total / total) * 100 : 0;
        var color = row.category.color || palette[i % palette.length];
        return (
          '<li><span class="chart__swatch" style="background:' + color + '" aria-hidden="true"></span>' +
          '<span class="grow nowrap" style="overflow:hidden;text-overflow:ellipsis">' + esc(row.category.name) + '</span>' +
          '<span class="tnum muted">' + pct.toFixed(0) + '%</span>' +
          '<span class="tnum" style="font-weight:600;min-width:62px;text-align:right">' + esc(money(row.total)) + '</span></li>'
        );
      })
      .join('');

    var tableRows = rows
      .map(function (row) {
        var pct = total > 0 ? (row.total / total) * 100 : 0;
        return '<tr><td>' + esc(row.category.name) + '</td><td>' + pct.toFixed(1) + '%</td><td>' + esc(money(row.total)) + '</td></tr>';
      })
      .join('');

    var table =
      '<table class="dtable"><caption>' + esc(label) + ' — share of ' + esc(money(total)) + '</caption>' +
      '<thead><tr><th scope="col">Category</th><th scope="col">Share</th><th scope="col">Amount</th></tr></thead>' +
      '<tbody>' + tableRows + '</tbody>' +
      '<tfoot><tr><td colspan="2">Total</td><td>' + esc(money(total)) + '</td></tr></tfoot></table>';

    return (
      '<figure class="card chart" style="gap:12px">' +
      '<figcaption class="section__title">' + esc(label) + '</figcaption>' +
      '<div class="donut-wrap">' +
      '<div class="donut-wrap__chart">' + svg + '</div>' +
      '<ul class="chart__legend donut-wrap__side" style="flex-direction:column;align-items:stretch;gap:8px">' + list + '</ul>' +
      '</div>' +
      '<button type="button" class="btn btn--secondary btn--sm chart-toggle" aria-expanded="false" data-chart-table>' +
      'Show data table</button>' +
      '<div class="chart-table" hidden>' + table + '</div>' +
      '</figure>'
    );
  }

  /* ------------------------------------------------- 3. Monthly comparison */
  /* Type: Compare Categories / groups — grouped bars, sorted by period.
     Income carries a hatch pattern so the two series never rely on hue alone. */
  function monthlyBars(opts) {
    var series = opts.series || [];
    var money = opts.money;
    var label = opts.label || 'Monthly comparison';
    var w = 360;
    var h = 150;
    var padL = 6;
    var padR = 6;
    var padT = 16;
    var padB = 24;
    var plotW = w - padL - padR;
    var plotH = h - padT - padB;

    if (!series.length) {
      return '<figure class="card"><div class="empty"><p class="empty__title">No history yet</p></div></figure>';
    }

    var max = niceMax(
      series.reduce(function (m, s) { return Math.max(m, s.expense, s.income); }, 0)
    );

    var groupW = plotW / series.length;
    var barW = Math.min(16, (groupW - 12) / 2);
    var hatchId = uid('hatch');

    var bars = series
      .map(function (s, i) {
        var gx = padL + groupW * i;
        var base = gx + groupW / 2;
        var expH = (plotH * s.expense) / max;
        var incH = (plotH * s.income) / max;
        var expX = base - barW - 2;
        var incX = base + 2;
        return (
          '<rect x="' + expX.toFixed(2) + '" y="' + (padT + plotH - expH).toFixed(2) + '" width="' + barW +
          '" height="' + Math.max(expH, 1).toFixed(2) + '" rx="3" fill="var(--chart-1)">' +
          '<title>' + esc(s.label + ' expenses: ' + money(s.expense)) + '</title></rect>' +
          '<rect x="' + incX.toFixed(2) + '" y="' + (padT + plotH - incH).toFixed(2) + '" width="' + barW +
          '" height="' + Math.max(incH, 1).toFixed(2) + '" rx="3" fill="url(#' + hatchId + ')" stroke="var(--chart-2)" stroke-width="1.5">' +
          '<title>' + esc(s.label + ' income: ' + money(s.income)) + '</title></rect>' +
          '<text x="' + base.toFixed(2) + '" y="' + (h - 8) + '" text-anchor="middle" font-size="9" fill="var(--color-muted-foreground)">' +
          esc(s.label) + '</text>'
        );
      })
      .join('');

    var svg =
      '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' +
      esc(label + '. ' + series.map(function (s) { return s.label + ': spent ' + money(s.expense) + ', received ' + money(s.income); }).join('. ')) + '">' +
      '<defs><pattern id="' + hatchId + '" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
      '<rect width="6" height="6" fill="color-mix(in srgb, var(--chart-2) 22%, transparent)" />' +
      '<line x1="0" y1="0" x2="0" y2="6" stroke="var(--chart-2)" stroke-width="2" /></pattern></defs>' +
      '<line x1="' + padL + '" x2="' + (w - padR) + '" y1="' + (padT + plotH) + '" y2="' + (padT + plotH) +
      '" stroke="var(--color-border)" stroke-width="1" />' +
      bars +
      '</svg>';

    var legend =
      '<ul class="chart__legend"><li><span class="chart__swatch" style="background:var(--chart-1)" aria-hidden="true"></span>Expenses</li>' +
      '<li><span class="chart__swatch" style="background:repeating-linear-gradient(45deg, var(--chart-2) 0 2px, transparent 2px 5px);border:1px solid var(--chart-2)" aria-hidden="true"></span>Income</li></ul>';

    var tableRows = series
      .map(function (s) {
        return (
          '<tr><td>' + esc(s.label) + '</td><td>' + esc(money(s.expense)) + '</td><td>' + esc(money(s.income)) +
          '</td><td class="' + (s.net >= 0 ? 'pos' : 'neg') + '">' + esc(money(s.net, { signed: true })) + '</td></tr>'
        );
      })
      .join('');

    var table =
      '<table class="dtable"><caption>' + esc(label) + '</caption>' +
      '<thead><tr><th scope="col">Month</th><th scope="col">Expenses</th><th scope="col">Income</th><th scope="col">Net</th></tr></thead>' +
      '<tbody>' + tableRows + '</tbody></table>';

    return (
      '<figure class="card chart" style="gap:10px">' +
      '<figcaption class="section__title">' + esc(label) + '</figcaption>' +
      svg + legend +
      '<button type="button" class="btn btn--secondary btn--sm chart-toggle" aria-expanded="false" data-chart-table>' +
      'Show data table</button>' +
      '<div class="chart-table" hidden>' + table + '</div>' +
      '</figure>'
    );
  }

  /* ------------------------------------------- 4. Horizontal category bars */
  function categoryBars(opts) {
    var rows = opts.rows || [];
    var money = opts.money;
    var label = opts.label || 'Where the money went';

    if (!rows.length) {
      return '<figure class="card"><div class="empty"><p class="empty__title">Nothing to compare yet</p></div></figure>';
    }

    var max = rows.reduce(function (m, r) { return Math.max(m, r.total); }, 0) || 1;

    var bars = rows
      .slice(0, 8)
      .map(function (r) {
        var pct = (r.total / max) * 100;
        var color = r.category.color || 'var(--chart-1)';
        return (
          '<div class="progress-row">' +
          '<div class="progress-row__meta">' +
          '<span class="progress-row__name">' + esc(r.category.name) + '</span>' +
          '<span class="progress-row__amount tnum">' + esc(money(r.total)) + '</span>' +
          '</div>' +
          '<div class="progress" role="img" aria-label="' + esc(r.category.name + ': ' + money(r.total)) + '">' +
          '<div class="progress__bar" style="width:' + Math.max(pct, 2).toFixed(1) + '%;background:' + color + '"></div>' +
          '</div></div>'
        );
      })
      .join('');

    var tableRows = rows
      .map(function (r) {
        return '<tr><td>' + esc(r.category.name) + '</td><td>' + esc(String(r.count || '')) + '</td><td>' + esc(money(r.total)) + '</td></tr>';
      })
      .join('');

    var table =
      '<table class="dtable"><caption>' + esc(label) + '</caption>' +
      '<thead><tr><th scope="col">Category</th><th scope="col">Txns</th><th scope="col">Amount</th></tr></thead>' +
      '<tbody>' + tableRows + '</tbody></table>';

    return (
      '<figure class="card chart" style="gap:12px">' +
      '<figcaption class="section__title">' + esc(label) + '</figcaption>' +
      '<div style="display:flex;flex-direction:column;gap:12px">' + bars + '</div>' +
      '<button type="button" class="btn btn--secondary btn--sm chart-toggle" aria-expanded="false" data-chart-table>' +
      'Show data table</button>' +
      '<div class="chart-table" hidden>' + table + '</div>' +
      '</figure>'
    );
  }

  /* ------------------------------------------------ 5. Tiny inline sparkline */
  function sparkline(values, color) {
    if (!values || values.length < 2) return '';
    var w = 90;
    var h = 28;
    var max = Math.max.apply(null, values) || 1;
    var min = Math.min.apply(null, values);
    var span = max - min || 1;
    var d = values
      .map(function (v, i) {
        var x = (w * i) / (values.length - 1);
        var y = h - ((h - 4) * (v - min)) / span - 2;
        return (i === 0 ? 'M' : 'L') + x.toFixed(2) + ' ' + y.toFixed(2);
      })
      .join(' ');
    return (
      '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" aria-hidden="true" focusable="false">' +
      '<path d="' + d + '" fill="none" stroke="' + (color || 'var(--chart-1)') + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />' +
      '</svg>'
    );
  }

  global.Charts = {
    esc: esc,
    trendChart: trendChart,
    donutChart: donutChart,
    monthlyBars: monthlyBars,
    categoryBars: categoryBars,
    sparkline: sparkline,
    niceMax: niceMax
  };
})(window);
