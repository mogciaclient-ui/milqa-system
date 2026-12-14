import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {localDevelopment,localRequest}=require('../.test-build/lib/auth/local-development.js');
const env={NODE_ENV:'development',MILQA_LOCAL_DEVELOPMENT:'1',MILQA_LOCAL_DATABASE_URL:'postgresql://postgres@127.0.0.1:55432/milqa_development'};
test('login bypass is limited to explicit local development and a local database',()=>{
 assert.equal(localDevelopment(env),true);
 for(const patch of [{NODE_ENV:'production'},{MILQA_LOCAL_DEVELOPMENT:'0'},{K_SERVICE:'milqa'},{VERCEL:'1'},{MILQA_LOCAL_DATABASE_URL:'postgresql://postgres@db.example.com:55432/milqa_development'},{MILQA_LOCAL_DATABASE_URL:'postgresql://postgres@127.0.0.1:55432/postgres'}]) assert.equal(localDevelopment({...env,...patch}),false);
});
test('local bypass rejects foreign origins, hosts and forwarded hosts',()=>{
 const old={...process.env};Object.assign(process.env,env);delete process.env.K_SERVICE;delete process.env.VERCEL;
 try{
 const req=(host,origin,forward)=>({nextUrl:new URL('http://127.0.0.1:3030/api/preparation'),headers:new Headers({host,...origin?{origin}:{},...forward?{'x-forwarded-host':forward}:{}})});
 assert.equal(localRequest(req('127.0.0.1:3030','http://127.0.0.1:3030'),true),true);
 assert.equal(localRequest(req('127.0.0.1:3030','https://evil.example'),true),false);
 assert.equal(localRequest(req('evil.example'),false),false);
 assert.equal(localRequest(req('127.0.0.1:3030',null,'evil.example')),false);
 }finally{for(const key of Object.keys(process.env))if(!(key in old))delete process.env[key];Object.assign(process.env,old);}
});
