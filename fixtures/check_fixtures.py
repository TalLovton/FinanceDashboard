"""Offline integrity check for the bundled synthetic data, not a product test."""
import json,csv,openpyxl,collections
from pathlib import Path
from decimal import Decimal
p=Path(__file__).resolve().parent
def read(n):
 with (p/n).open(encoding='utf-8-sig') as f:return list(csv.DictReader(f))
s=openpyxl.load_workbook(p/'card.xlsx',read_only=True).active
it=iter(s.values); keys=next(it); rows=read('bank.csv')+[dict(zip(keys,r)) for r in it]
def money(r):return int(Decimal(str(r['amount_ils']))*100)
def month(m):return [r for r in rows if str(r['date'])[5:7]==m]
def costs(m):
 c=collections.Counter()
 for r in month(m):
  if r['kind'] in ('expense','refund'):c[r['category']]-=money(r)
 return c
exp=json.loads((p/'expected.json').read_text())
m=json.loads((p/'manifest.json').read_text())
now=month('12'); a=costs('12'); b=costs('11'); total=sum(a.values());prior=sum(b.values())
assert len(set(r['id'] for r in rows))==len(rows)==exp['rows']
assert total==exp['expense'] and prior==exp['priorComparable']
assert round((total/prior-1)*100,1)==exp['changePct'] and round(total/15)==exp['averageDaily']
assert dict((a-b).most_common(3))==exp['topIncreases']
assert sum(money(r) for r in now if r['source']=='B1')==exp['netCashflow']
assert -sum(money(r) for r in now if r['source']=='C1')==exp['cardNet']
assert sum(r['kind']=='expense' for r in now)==exp['topExpenseCount']
assert sum(v==2 for v in collections.Counter((str(r['date']),r['alias'],money(r)) for r in now).values())==exp['duplicatePairs']
assert sum(r['category']=='subscriptions' for r in rows)==3
budget=m['plannedIncomeAgorot']-m['savingsTargetAgorot']
assert budget-total==exp['remainingBudget']
for cyc in ['C1-10','C1-11']:
 assert sum(money(r)*(1 if r['kind']=='settlement' else -1) for r in rows if r['cycle']==cyc)==0
rows.extend(read('delta.csv'))
assert sum(costs('12').values())==exp['afterDelta']['expense']
assert budget-sum(costs('12').values())==exp['afterDelta']['remainingBudget']
print('Demo data verified: 31 rows + 1 delta, two settlements, 5960 -> 6000 ILS')
