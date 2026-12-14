import test from 'node:test';
import assert from 'node:assert/strict';
import {makeIndex,spreadFromHash,filterEntries} from './model.js';

test('directory skips blanks but keeps original offsets and date links',()=>{
  const entries=[
    {date:'2031-12-30',id:'a',title:'冬天'},
    {date:'2031-12-31',id:'b',isBlank:true},
    {date:'2032-01-01',id:'c',title:'2032-01-01 日记',summary:'第一场雪。'},
    {date:'2032-01-02',id:'d',title:'晴天'}
  ];
  const {spreads,volumes,offset,written}=makeIndex(entries);
  assert.equal(written.length,3);
  assert.equal(spreadFromHash('#contents=2031',spreads),3);
  assert.equal(spreadFromHash('#contents=1999',spreads),null);
  assert.equal(spreadFromHash('#entry=c',spreads),offset+volumes[0].months[0].start+1);
  assert.equal(volumes[0].months[0].title,'第一场雪');
  assert.equal(volumes[0].months[0].count,2);
  assert.deepEqual(filterEntries({entries},{date:'2031-12-31'}),[entries[1]]);
});
test('empty libraries still have front matter and both covers',()=>{
  const {spreads,volumes}=makeIndex([]);
  assert.equal(volumes.length,0);
  assert.deepEqual(['#cover','#intro','#contents','#back'].map(hash=>spreadFromHash(hash,spreads)),[0,1,2,3]);
});
