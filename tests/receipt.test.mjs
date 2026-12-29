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

test('explicit zero and unavailable statuses never become stock, including unknown amounts',()=>{
  const rows=parseReceipt('Qty 0 0.5 oz Thyme Leaves\nThyme Leaves 0.5 oz — Out of stock\nThyme Leaves 0.5 oz — Item not fulfilled\nRefunded: 1 × 0.5 oz Thyme Leaves\nParsley Flakes 0.25 oz\nQty 0\n0 x 8 oz Cream\nCheese 8 oz x 0');
  assert.equal(rows.length,7);
  for(const row of rows){
    assert.equal(row.receiptStatus,'unavailable');
    assert.equal(row.count,0);
    for(const unknown of [false,true])assert.throws(()=>reviewedReceiptRow({...row,unknown,confirmedReceived:true,location:'pantry'}),/not received/i);
  }
});
test('order status sections and replacement require review; delivered section resets',()=>{
  const rows=parseReceipt('Out of stock:\nThyme Leaves 0.5 oz\nReplacement: Oregano 3/4 oz\nDelivered:\n2 x Parsley ¾ oz\nOriginal: Cream 8 oz\nSubstituted with cream 16 oz');
  assert.equal(rows[0].receiptStatus,'unavailable');
  // An explicit replacement line after the unavailable group is itself ambiguous.
  assert.equal(rows[1].receiptStatus,'confirm');
  assert.throws(()=>reviewedReceiptRow({...rows[1],location:'pantry'}),/confirm/i);
  assert.deepEqual(reviewedReceiptRow({...rows[1],confirmedReceived:true,location:'pantry'}),{name:'Oregano',qty:.75,unit:'oz',location:'pantry'});
  assert.equal(rows[2].receiptStatus,undefined);
  assert.equal(rows[2].size,.75);
  assert.equal(rows[3].receiptStatus,'confirm');
  assert.equal(rows[4].receiptStatus,'confirm');
});
test('fraction and detail sizes preserve conflicting evidence without creating fake foods',()=>{
  const rows=parseReceipt('Dried Thyme Leaves ¾ oz $3.29\nDried Thyme Leaves 3/4 oz $3.29\nDried Thyme Leaves .5 oz $3.29\nThyme Leaves 0.5 oz\nSize 1 oz\nSize 2 oz\nParsley\nNet wt: 1 1/2 oz\nSpice 1 - 2 oz\nOriginal potato chips 8 oz');
  assert.deepEqual(rows.map(x=>x.size),[.75,.75,.5,null,1.5,null,8]);
  assert.equal(rows[3].sizeConflict,true);
  assert.match(rows[3].evidence,/Size 1 oz\nSize 2 oz/);
  assert.equal(rows[5].sizeConflict,true);
  assert.equal(rows[6].receiptStatus,undefined);
  assert.equal(parseReceipt('Size: 1 oz')[0],undefined);
});
