(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.DashboardLogic = api;
  }
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  var REGION_ALIASES = { E: 'East', N: 'North', S: 'South', W: 'West' };
  var CHANNEL_ALIASES = { 'Direct Sales': 'Direct', Reseller: 'Partner', 'E-commerce': 'Online' };

  function titleCase(raw) {
    return String(raw)
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
      .map(function (word) { return word.charAt(0).toUpperCase() + word.slice(1); })
      .join(' ');
  }

  function cleanRegion(raw) {
    var titled = titleCase(raw);
    return REGION_ALIASES[titled] || titled;
  }

  function cleanChannel(raw) {
    var titled = titleCase(raw);
    return CHANNEL_ALIASES[titled] || titled;
  }

  function excelSerialToDate(serial) {
    var epochUtcMs = Date.UTC(1899, 11, 30);
    return new Date(epochUtcMs + Number(serial) * 86400000);
  }

  function monthLabel(serial) {
    var d = excelSerialToDate(serial);
    return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  }

  function isNonEmptyNumeric(raw) {
    if (raw === undefined || raw === null) return false;
    var str = String(raw).trim();
    return str !== '' && Number.isFinite(Number(str));
  }

  function processRows(rawRows) {
    var rows = [];
    var skipped = 0;

    rawRows.forEach(function (r) {
      var included = r.Include_In_Analysis === 'Yes';
      var returnFlagValid = r.Return_Flag === 'Yes' || r.Return_Flag === 'No';

      var hasRequiredFields = Boolean(r.Order_ID) &&
        Boolean(r.Region_Raw) &&
        Boolean(r.Sales_Channel_Raw) &&
        Boolean(r.Product_Category) &&
        isNonEmptyNumeric(r.Net_Revenue) &&
        isNonEmptyNumeric(r.Profit) &&
        isNonEmptyNumeric(r.Month_Start) &&
        returnFlagValid;

      var netRevenue = Number(r.Net_Revenue);
      var profit = Number(r.Profit);
      var monthSerial = Number(r.Month_Start);

      if (!included || !hasRequiredFields) {
        skipped += 1;
        return;
      }

      rows.push({
        orderId: r.Order_ID,
        region: cleanRegion(r.Region_Raw),
        channel: cleanChannel(r.Sales_Channel_Raw),
        category: String(r.Product_Category).trim(),
        netRevenue: netRevenue,
        profit: profit,
        returned: r.Return_Flag === 'Yes',
        monthSerial: monthSerial
      });
    });

    return { rows: rows, skipped: skipped };
  }

  function distinctSorted(rows, key) {
    var set = new Set(rows.map(function (r) { return r[key]; }));
    return Array.from(set).sort();
  }

  function applyFilters(rows, filters) {
    return rows.filter(function (r) {
      return (filters.region === 'All' || r.region === filters.region) &&
        (filters.category === 'All' || r.category === filters.category) &&
        (filters.channel === 'All' || r.channel === filters.channel);
    });
  }

  function computeKpis(rows) {
    var netRevenue = 0;
    var profit = 0;
    var returns = 0;
    var orderIds = new Set();

    rows.forEach(function (r) {
      netRevenue += r.netRevenue;
      profit += r.profit;
      if (r.returned) returns += 1;
      orderIds.add(r.orderId);
    });

    return {
      netRevenue: netRevenue,
      profit: profit,
      orders: orderIds.size,
      returnRate: rows.length ? (returns / rows.length) * 100 : 0
    };
  }

  function groupSum(rows, key, valueFn) {
    var totals = {};
    rows.forEach(function (r) {
      var k = r[key];
      totals[k] = (totals[k] || 0) + valueFn(r);
    });
    return totals;
  }

  function buildMonthlyTrendData(rows) {
    var totals = {};
    rows.forEach(function (r) {
      totals[r.monthSerial] = (totals[r.monthSerial] || 0) + r.netRevenue;
    });
    var serials = Object.keys(totals).map(Number).sort(function (a, b) { return a - b; });
    return {
      labels: serials.map(monthLabel),
      values: serials.map(function (s) { return totals[s]; })
    };
  }

  function buildRegionAttainmentData(filteredRows, allIncludedRows) {
    var actualTotals = groupSum(filteredRows, 'region', function (r) { return r.netRevenue; });
    var regions = Object.keys(actualTotals).sort();

    // Target is computed from the full included dataset (independent of active
    // filters) so it stays a stable benchmark rather than shifting per filter.
    var fullRegionTotals = {};
    var fullRegionMonths = {};
    allIncludedRows.forEach(function (r) {
      fullRegionTotals[r.region] = (fullRegionTotals[r.region] || 0) + r.netRevenue;
      fullRegionMonths[r.region] = fullRegionMonths[r.region] || new Set();
      fullRegionMonths[r.region].add(r.monthSerial);
    });

    var targets = regions.map(function (region) {
      var monthCount = fullRegionMonths[region] ? fullRegionMonths[region].size : 0;
      return monthCount ? fullRegionTotals[region] / monthCount : 0;
    });

    return {
      labels: regions,
      actual: regions.map(function (r) { return actualTotals[r]; }),
      target: targets
    };
  }

  function buildCategoryDonutData(rows) {
    var totals = groupSum(rows, 'category', function (r) { return r.netRevenue; });
    var categories = Object.keys(totals).sort();
    return { labels: categories, values: categories.map(function (c) { return totals[c]; }) };
  }

  function buildChannelReturnData(rows) {
    var byChannel = {};
    rows.forEach(function (r) {
      var k = r.channel;
      byChannel[k] = byChannel[k] || { total: 0, returned: 0 };
      byChannel[k].total += 1;
      if (r.returned) byChannel[k].returned += 1;
    });
    var channels = Object.keys(byChannel).sort();
    return {
      labels: channels,
      values: channels.map(function (c) {
        var d = byChannel[c];
        return d.total ? (d.returned / d.total) * 100 : 0;
      })
    };
  }

  return {
    titleCase: titleCase,
    cleanRegion: cleanRegion,
    cleanChannel: cleanChannel,
    excelSerialToDate: excelSerialToDate,
    monthLabel: monthLabel,
    processRows: processRows,
    distinctSorted: distinctSorted,
    applyFilters: applyFilters,
    computeKpis: computeKpis,
    groupSum: groupSum,
    buildMonthlyTrendData: buildMonthlyTrendData,
    buildRegionAttainmentData: buildRegionAttainmentData,
    buildCategoryDonutData: buildCategoryDonutData,
    buildChannelReturnData: buildChannelReturnData
  };
});
