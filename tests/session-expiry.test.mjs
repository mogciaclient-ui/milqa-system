import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),React=require('react');
const {useMilqaActivity}=require('../.test-build/lib/auth/use-activity.js');
async function harness(run){
 const keys=['window','document','fetch','setTimeout','clearTimeout','setInterval','clearInterval'];
 const old=Object.fromEntries(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 const oldEffect=React.useEffect,oldNow=Date.now;
 let cleanup,now=1000,id=0,response={authenticated:true,expiresAt:5000},status=200;
 const timers=new Map(),intervals=new Map(),listeners={},redirects=[];
 React.useEffect=f=>{cleanup=f();};Date.now=()=>now;
 Object.assign(globalThis,{
 window:{location:{replace:path=>redirects.push(path)},addEventListener:(n,f)=>listeners[n]=f,removeEventListener:n=>delete listeners[n]},
 document:{visibilityState:'visible',addEventListener:(n,f)=>listeners[n]=f,removeEventListener:n=>delete listeners[n]},
 fetch:async()=>({status,ok:status===200,json:async()=>response}),
 setTimeout:(fn,delay)=>{timers.set(++id,{fn,delay});return id;},clearTimeout:n=>timers.delete(n),
 setInterval:fn=>{intervals.set(++id,fn);return id;},clearInterval:n=>intervals.delete(n),
 });
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 try{useMilqaActivity();await flush();await run({timers,intervals,listeners,redirects,flush,setResponse:r=>response=r,setStatus:s=>status=s,setNow:n=>now=n});}
 finally{cleanup?.();React.useEffect=oldEffect;Date.now=oldNow;for(const k of keys){if(old[k])Object.defineProperty(globalThis,k,old[k]);else delete globalThis[k];}}
}
test('absolute login deadline cannot slide forward on focus, and expiry returns to login',()=>harness(async h=>{
 assert.equal([...h.timers.values()][0].delay,4000);
 h.setNow(2000);h.setResponse({authenticated:true,expiresAt:9000});h.listeners.focus();await h.flush();
 assert.equal([...h.timers.values()][0].delay,3000);
 h.setNow(5000);h.listeners.visibilitychange();await h.flush();
 assert.deepEqual(h.redirects,['/?login=expired']);
}));
test('revoked sessions return to login on the periodic check',()=>harness(async h=>{
 h.setStatus(401);[...h.intervals.values()][0]();await h.flush();
 assert.deepEqual(h.redirects,['/?login=expired']);
}));
test('local development keeps its explicitly enabled login bypass',()=>harness(async h=>{
 h.setResponse({authenticated:true,development:true});h.listeners.focus();await h.flush();
 h.setNow(9000);[...h.intervals.values()][0]();await h.flush();assert.deepEqual(h.redirects,[]);
}));
