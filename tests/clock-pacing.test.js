import test from 'node:test';
import assert from 'node:assert/strict';
import {Clock,advance,preferredDayDuration,dayPacingChoices} from '../src/simulation/clock.js';
const bounded={maxDays:1,retainedDays:1};

test('pacing choices retain campaign rules by default and preserve fractional progress',()=>{
 assert.deepEqual(dayPacingChoices,[1000,2000,5000]);
 for(const value of [null,undefined,0,3000,'2000',NaN])assert.equal(preferredDayDuration(value,730),730);
 assert.equal(preferredDayDuration(2000,730),2000);
 const clock=new Clock(1000);clock.resume(0);
 assert.equal(clock.poll(400,bounded),0);clock.setDuration(2000);
 assert.equal(clock.partial,800);
 clock.setSpeed(5);
 assert.equal(clock.poll(639,bounded),0);
 assert.equal(clock.poll(640,bounded),1);
 assert.equal(clock.partial,0);
});

test('100ms polling can deliver requested 10x cadence: one simulated day in each callback',()=>{
 for(const duration of [1000,2000,5000]){
  const clock=new Clock(duration);clock.resume(0);clock.setSpeed(10);
  let state={day:0,playerId:'player'};
  for(let now=100;now<=10000;now+=100){
   const due=clock.poll(now,bounded);
   assert.ok(due===0||due===1);state=advance(state,due);
  }
  assert.equal(state.day,100000/duration);
 }
});

test('catch-up retains at most one additional day and drops excess elapsed demand; pause never replays debt',()=>{
 const clock=new Clock(1000);clock.resume(0);clock.setSpeed(10);
 assert.equal(clock.poll(1750,bounded),1);
 assert.equal(clock.partial,1500); // one due day plus half a day
 assert.equal(clock.poll(1750,bounded),1);
 assert.equal(clock.partial,500);
 assert.equal(clock.poll(1750,bounded),0);
 assert.equal(clock.poll(1900,bounded),1);
 assert.equal(clock.partial,1000);
 clock.pause();assert.equal(clock.partial,0);
 clock.resume(99999);assert.equal(clock.poll(99999,bounded),0);
 assert.equal(clock.poll(100049,bounded),0);assert.equal(clock.partial,500);
 assert.equal(clock.poll(103050,bounded),0);assert.equal(clock.partial,500);
 assert.equal(clock.poll(103100,bounded),1);assert.equal(clock.partial,0);
});

test('crisis pause cannot process a second overdue day or skip a simulation date',()=>{
 const clock=new Clock(1000);clock.resume(0);clock.setSpeed(10);
 let state={day:0,playerId:'player'};
 const seen=[];
 state=advance(state,clock.poll(1900,bounded),{daily:next=>{seen.push(next.day);return next;}},()=>true);
 clock.pause();
 assert.deepEqual(seen,[1]);assert.equal(state.day,1);
 clock.resume(2000);
 state=advance(state,clock.poll(2100,bounded),{daily:next=>{seen.push(next.day);return next;}});
 assert.equal(state.day,2);assert.deepEqual(seen,[1,2]);
});


test('explicit pause accounts fractional elapsed without consuming an overdue day',()=>{
 const clock=new Clock(1000);clock.resume(0);clock.setSpeed(10);
 assert.equal(clock.poll(150,bounded),1);
 assert.equal(clock.poll(275,{maxDays:0}),0);
 assert.equal(clock.partial,750);
 clock.pause();clock.resume(10000);
 assert.equal(clock.poll(10024,bounded),0);
 assert.equal(clock.poll(10025,bounded),1);
});
