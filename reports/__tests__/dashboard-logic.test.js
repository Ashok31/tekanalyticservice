const {
  titleCase,
  cleanRegion,
  cleanChannel,
  excelSerialToDate,
  monthLabel,
  processRows,
  distinctSorted,
  applyFilters,
  computeKpis,
  buildMonthlyTrendData,
  buildRegionAttainmentData,
  buildCategoryDonutData,
  buildChannelReturnData
} = require('../dashboard-logic');

function makeRawRow(overrides) {
  return Object.assign(
    {
      Order_ID: 'ORD-1',
      Region_Raw: 'North',
      Sales_Channel_Raw: 'Online',
      Product_Category: 'Technology',
      Return_Flag: 'No',
      Net_Revenue: '1000',
      Profit: '300',
      Month_Start: '45658',
      Include_In_Analysis: 'Yes'
    },
    overrides
  );
}

describe('titleCase', () => {
  it('should trim whitespace and title-case a single word', () => {
    expect(titleCase(' north ')).toBe('North');
  });

  it('should title-case each word when there are multiple', () => {
    expect(titleCase('DIRECT SALES')).toBe('Direct Sales');
  });

  it('should collapse repeated internal whitespace', () => {
    expect(titleCase('east   coast')).toBe('East Coast');
  });
});

describe('cleanRegion', () => {
  it('should expand single-letter region abbreviations', () => {
    expect(cleanRegion('E')).toBe('East');
    expect(cleanRegion('N')).toBe('North');
    expect(cleanRegion('S')).toBe('South');
    expect(cleanRegion('W')).toBe('West');
  });

  it('should normalize whitespace and casing variants to the same value', () => {
    expect(cleanRegion(' north ')).toBe('North');
    expect(cleanRegion('NORTH')).toBe('North');
    expect(cleanRegion('North')).toBe('North');
  });
});

describe('cleanChannel', () => {
  it('should map known synonyms to the canonical channel', () => {
    expect(cleanChannel('Direct Sales')).toBe('Direct');
    expect(cleanChannel('Reseller')).toBe('Partner');
    expect(cleanChannel('E-commerce')).toBe('Online');
  });

  it('should normalize whitespace and casing for already-canonical values', () => {
    expect(cleanChannel(' online ')).toBe('Online');
    expect(cleanChannel('PARTNER')).toBe('Partner');
  });
});

describe('excelSerialToDate / monthLabel', () => {
  it('should convert an Excel serial date to the correct calendar date', () => {
    // 45658 = 2025-01-01 (Excel epoch 1899-12-30)
    const d = excelSerialToDate(45658);
    expect(d.getUTCFullYear()).toBe(2025);
    expect(d.getUTCMonth()).toBe(0);
    expect(d.getUTCDate()).toBe(1);
  });

  it('should format the month label as "MMM YYYY"', () => {
    expect(monthLabel(45658)).toBe('Jan 2025');
  });
});

describe('processRows', () => {
  it('should include a well-formed row with Include_In_Analysis = Yes', () => {
    const { rows, skipped } = processRows([makeRawRow()]);
    expect(rows).toHaveLength(1);
    expect(skipped).toBe(0);
    expect(rows[0]).toMatchObject({
      orderId: 'ORD-1',
      region: 'North',
      channel: 'Online',
      category: 'Technology',
      netRevenue: 1000,
      profit: 300,
      returned: false,
      monthSerial: 45658
    });
  });

  it('should exclude and count a row flagged Include_In_Analysis = No', () => {
    const { rows, skipped } = processRows([makeRawRow({ Include_In_Analysis: 'No' })]);
    expect(rows).toHaveLength(0);
    expect(skipped).toBe(1);
  });

  it('should exclude and count a row with a non-numeric Net_Revenue even if flagged Yes', () => {
    const { rows, skipped } = processRows([makeRawRow({ Net_Revenue: '' })]);
    expect(rows).toHaveLength(0);
    expect(skipped).toBe(1);
  });

  it('should exclude a row with an invalid Return_Flag value', () => {
    const { rows, skipped } = processRows([makeRawRow({ Return_Flag: 'Maybe' })]);
    expect(rows).toHaveLength(0);
    expect(skipped).toBe(1);
  });

  it('should clean Region_Raw/Sales_Channel_Raw while processing', () => {
    const { rows } = processRows([
      makeRawRow({ Region_Raw: ' e ', Sales_Channel_Raw: 'RESELLER' })
    ]);
    expect(rows[0].region).toBe('East');
    expect(rows[0].channel).toBe('Partner');
  });

  it('should mark Return_Flag = Yes as returned', () => {
    const { rows } = processRows([makeRawRow({ Return_Flag: 'Yes' })]);
    expect(rows[0].returned).toBe(true);
  });
});

describe('distinctSorted', () => {
  it('should return distinct values sorted alphabetically', () => {
    const rows = [{ region: 'West' }, { region: 'East' }, { region: 'East' }, { region: 'North' }];
    expect(distinctSorted(rows, 'region')).toEqual(['East', 'North', 'West']);
  });
});

describe('applyFilters', () => {
  const rows = [
    { region: 'North', category: 'Technology', channel: 'Online' },
    { region: 'South', category: 'Furniture', channel: 'Direct' },
    { region: 'North', category: 'Furniture', channel: 'Partner' }
  ];

  it('should return all rows when every filter is "All"', () => {
    expect(applyFilters(rows, { region: 'All', category: 'All', channel: 'All' })).toHaveLength(3);
  });

  it('should filter by a single dimension', () => {
    const result = applyFilters(rows, { region: 'North', category: 'All', channel: 'All' });
    expect(result).toHaveLength(2);
  });

  it('should filter by multiple dimensions combined', () => {
    const result = applyFilters(rows, { region: 'North', category: 'Furniture', channel: 'All' });
    expect(result).toHaveLength(1);
    expect(result[0].channel).toBe('Partner');
  });

  it('should return an empty array when no row matches all filters', () => {
    const result = applyFilters(rows, { region: 'South', category: 'Technology', channel: 'All' });
    expect(result).toHaveLength(0);
  });
});

describe('computeKpis', () => {
  it('should sum revenue/profit, count distinct orders, and compute return rate', () => {
    const rows = [
      { orderId: 'A', netRevenue: 100, profit: 30, returned: false },
      { orderId: 'B', netRevenue: 200, profit: 50, returned: true },
      { orderId: 'A', netRevenue: 100, profit: 30, returned: false } // duplicate order id
    ];
    const kpis = computeKpis(rows);
    expect(kpis.netRevenue).toBe(400);
    expect(kpis.profit).toBe(110);
    expect(kpis.orders).toBe(2); // distinct order ids, not row count
    expect(kpis.returnRate).toBeCloseTo((1 / 3) * 100, 5);
  });

  it('should return a return rate of 0 for an empty row set', () => {
    expect(computeKpis([]).returnRate).toBe(0);
  });
});

describe('buildMonthlyTrendData', () => {
  it('should group revenue by month and sort chronologically by the underlying serial', () => {
    const rows = [
      { monthSerial: 45689, netRevenue: 50 }, // Feb 2025
      { monthSerial: 45658, netRevenue: 100 }, // Jan 2025
      { monthSerial: 45658, netRevenue: 25 } // Jan 2025 again
    ];
    const result = buildMonthlyTrendData(rows);
    expect(result.labels).toEqual(['Jan 2025', 'Feb 2025']);
    expect(result.values).toEqual([125, 50]);
  });
});

describe('buildRegionAttainmentData', () => {
  it('should compute actual from filtered rows and target from the full dataset average', () => {
    const allIncluded = [
      { region: 'North', netRevenue: 100, monthSerial: 45658 },
      { region: 'North', netRevenue: 200, monthSerial: 45689 },
      { region: 'South', netRevenue: 50, monthSerial: 45658 }
    ];
    // Filtered view only shows North (e.g. region filter applied)
    const filtered = allIncluded.filter(r => r.region === 'North');

    const result = buildRegionAttainmentData(filtered, allIncluded);
    expect(result.labels).toEqual(['North']);
    expect(result.actual).toEqual([300]);
    expect(result.target).toEqual([150]); // (100 + 200) / 2 months
  });
});

describe('buildCategoryDonutData', () => {
  it('should sum revenue per category, sorted alphabetically', () => {
    const rows = [
      { category: 'Technology', netRevenue: 100 },
      { category: 'Furniture', netRevenue: 50 },
      { category: 'Technology', netRevenue: 25 }
    ];
    const result = buildCategoryDonutData(rows);
    expect(result.labels).toEqual(['Furniture', 'Technology']);
    expect(result.values).toEqual([50, 125]);
  });
});

describe('buildChannelReturnData', () => {
  it('should compute the return-rate percentage per channel', () => {
    const rows = [
      { channel: 'Online', returned: true },
      { channel: 'Online', returned: false },
      { channel: 'Partner', returned: false }
    ];
    const result = buildChannelReturnData(rows);
    const online = result.labels.indexOf('Online');
    const partner = result.labels.indexOf('Partner');
    expect(result.values[online]).toBeCloseTo(50, 5);
    expect(result.values[partner]).toBe(0);
  });
});
