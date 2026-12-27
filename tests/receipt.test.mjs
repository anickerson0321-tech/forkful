import test from 'node:test';
import assert from 'node:assert/strict';
import {parseReceipt,reviewedReceiptRow} from '../js/receipt.js';
test('explicit package sizing and weighted products are distinguished from prices',()=>{
  const rows=parseReceipt(`WALMART
2 x Parsley Flakes 0.75 oz $5.98
THYME 0.5 oz 2.49
MILK 1 GAL 3.50
CHICKEN BREAST
1.25 lb @ $2.99/lb 3.74
EGGS 12 CT 4.00
GROUND BEEF 4.99
Subtotal 20.00
Visa 1111 20.00
Thank you`);
  assert.equal(rows.length,6);
  assert.deepEqual(rows.map(x=>[x.name,x.count,x.size,x.unit]),[
    ['Parsley Flakes',2,.75,'oz'],['THYME',1,.5,'oz'],['MILK',1,1,'gallon'],
    ['CHICKEN BREAST',1,1.25,'lb'],['EGGS',1,12,'piece'],['GROUND BEEF',1,null,null],
  ]);
});
test('order text separate quantity and package size lines',()=>{
  const rows=parseReceipt(`Spice Blend
Net wt 40 g
Qty: 3
Cream 8 fl oz
Qty: 2
Sour Cream 3.99
Qty: 1
Card ending 1234
Order date 01/02/2026`);
  assert.deepEqual(rows.map(x=>[x.name,x.count,x.size,x.unit]),[
    ['Spice Blend',3,40,'g'],['Cream',2,8,'floz'],['Sour Cream',1,null,null]
  ]);
});
test('missing and conflicting sizes require review, and totals are excluded',()=>{
  const rows=parseReceipt('Pasta 12 oz (340 g) $1.25\nPORK 5.99\n3.99\nTOTAL 8.20\nAMEX ****1234\n25.35\nSales tax 0.25');
  assert.equal(rows.length,2);assert.equal(rows[0].size,null);assert.equal(rows[1].size,null);
  assert.throws(()=>reviewedReceiptRow({...rows[1],location:'fridge'}));
});
test('only reviewed known measurement or explicit unknown becomes pantry data',()=>{
  assert.deepEqual(reviewedReceiptRow({name:'Parsley',count:'2',size:'.75',unit:'oz',location:'pantry'}),{name:'Parsley',qty:1.5,unit:'oz',location:'pantry'});
  assert.deepEqual(reviewedReceiptRow({name:'Eggs',count:2,size:12,unit:'piece',location:'fridge'}),{name:'Eggs',qty:24,unit:null,location:'fridge'});
  assert.deepEqual(reviewedReceiptRow({name:'Thyme',unknown:true,location:'pantry'}),{name:'Thyme',qty:null,unit:null,location:'pantry'});
  for(const value of ['0','-1','1.2',''])assert.throws(()=>reviewedReceiptRow({name:'Thyme',count:value,size:1,unit:'g',location:'pantry'}));
  assert.throws(()=>reviewedReceiptRow({name:'Thyme',count:1,size:0,unit:'g',location:'pantry'}));
  assert.throws(()=>reviewedReceiptRow({name:'Thyme',count:1,size:1,unit:'',location:'pantry'}));
  assert.throws(()=>reviewedReceiptRow({name:'Visa 1234',unknown:true,location:'pantry'}));
});
