import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {buildAssessmentSheet,answerFieldText,unitChoices}=require('../.test-build/lib/preparation/assessment.js');
const {loadXlsx}=require('../.test-build/lib/preparation/xlsx.js');
const template=readFileSync(new URL('../templates/scs-410ap-v1.0.1.xlsx',import.meta.url));
const at='2026-12-13T00:00:00Z';
const preparation={assessmentId:'a',target:3,revision:1,canEdit:true,documents:[],
 items:[{id:'1-2-1-1',level:3},{id:'1-2-1-3',level:3},{id:'1-2-3-2',level:3},{id:'4-1-2-8',level:3},{id:'1-3-1-1',level:3}],
 answers:[
  {itemId:'1-2-1-1',status:'done',details:{texts:['情報セキュリティ管理規程 第3条']},updatedAt:at},
  {itemId:'1-2-1-3',status:'done',details:{frequency:'年1回',lastDate:'2026-04-15'},updatedAt:at},
  {itemId:'1-2-3-2',status:'na',details:{reason:'社外要員を受け入れていない'},updatedAt:at},
  {itemId:'4-1-2-8',status:'done',details:{texts:['担当者1名','システム管理者2名']},updatedAt:at},
  {itemId:'1-3-1-1',status:'todo',details:{},updatedAt:at},
 ]};
const scope={unit:'corporation',answers:{'2':'全社（12名）','7':'顧客名簿'}};
test('回答欄の文字列：頻度と直近日の質問はまとめ、それ以外は質問ごとの答え',()=>{
 assert.equal(answerFieldText('点検について以下を回答\n- 実施頻度\n- 直近の実施日',0,{frequency:'年1回',lastDate:'2026-04-15'}),'実施頻度：年1回\n直近の実施日：2026-04-15');
 assert.equal(answerFieldText('文書名を回答',1,{texts:['a','b']}),'b');
 assert.equal(answerFieldText('文書名を回答',0,undefined),'');
});
test('公式アセスメントシートに、適合/不適合・対象外と理由・回答欄・適用範囲・組織情報を書き込む',async()=>{
 const {buffer}=await buildAssessmentSheet({template,companyName:'株式会社テスト',preparation,scope});
 const book=await loadXlsx(buffer);
 const s=await book.sheet('【★3用】アセスメントシート');
 const scopeSheet=await book.sheet('【★3・★4共通】適用範囲に関する質問事項');
 const rowsOf=id=>[...s.cells].filter(([r,c])=>/^I\d+$/.test(r)&&c.text.trim()===id).map(([r])=>Number(r.slice(1))).sort((a,b)=>a-b);
 const v=ref=>s.cells.get(ref)?.text||'';
 const [r1,r1b]=rowsOf('1-2-1-1');
 assert.equal(v('P'+r1),'適合');assert.equal(v('P'+r1b),'適合');assert.equal(v('R'+r1),'情報セキュリティ管理規程 第3条');
 assert.equal(v('R'+rowsOf('1-2-1-3')[0]),'実施頻度：年1回\n直近の実施日：2026-04-15');
 const na=rowsOf('1-2-3-2')[0];
 assert.equal(v('L'+na),'○');assert.equal(v('M'+na),'社外要員を受け入れていない');assert.equal(v('P'+na),'');assert.equal(v('R'+na),'');
 const q2=rowsOf('4-1-2-8');assert.deepEqual(q2.map(r=>v('R'+r)).filter(Boolean),['担当者1名','システム管理者2名']);
 assert.equal(v('P'+rowsOf('1-3-1-1')[0]),'不適合');
 assert.equal(v('P'+rowsOf('2-1-1-1')[0]),'');
 assert.equal(v('P2'),'株式会社テスト');assert.equal(v('P4'),unitChoices.corporation);assert.equal(v('P5'),'全社（12名）');
 for(const ref of ['P7','P8','P9','P10','P12','P15','P16'])assert.equal(v(ref),'',ref+'は署名・宣言する人が書く欄');
 const sv=ref=>scopeSheet.cells.get(ref)?.text||'';
 assert.equal(sv('D3'),'a.法人全体');assert.equal(sv('D7'),'全社（12名）');assert.equal(sv('D12'),'顧客名簿');assert.equal(sv('D4'),'');
});
test('目標★4は★4用シートに書き込む（★3の基準も★4で増える基準も入る）',async()=>{
 const p4={...preparation,target:4,answers:[...preparation.answers,{itemId:'3-1-2-3',status:'done',details:{texts:['社内ネットワーク構成図（2026年11月版）']},updatedAt:at},{itemId:'3-2-1-5',status:'done',details:{frequency:'月1回',lastDate:'2026-11-30'},updatedAt:at}]};
 const {buffer}=await buildAssessmentSheet({template,companyName:'株式会社テスト',preparation:p4,scope});
 const book=await loadXlsx(buffer);
 const s=await book.sheet('【★4用】アセスメントシート');
 const s3=await book.sheet('【★3用】アセスメントシート');
 const rowsOf=id=>[...s.cells].filter(([r,c])=>/^I\d+$/.test(r)&&c.text.trim()===id).map(([r])=>Number(r.slice(1))).sort((a,b)=>a-b);
 const v=ref=>s.cells.get(ref)?.text||'';
 assert.equal(v('P'+rowsOf('1-2-1-1')[0]),'適合');
 assert.equal(v('R'+rowsOf('3-1-2-3')[0]),'社内ネットワーク構成図（2026年11月版）');
 assert.deepEqual(rowsOf('3-2-1-5').map(r=>v('R'+r)).filter(Boolean),['実施頻度：月1回\n直近の実施日：2026-11-30']);
 assert.equal(v('P2'),'株式会社テスト');
 assert.match(v('P8'),/要求事項・評価基準/);assert.match(v('P9'),/自己評価等ガイド/);
 for(const ref of ['P10','P11','P12'])assert.equal(v(ref),'',ref+'は空けておく欄');
 assert.equal(s3.cells.get('P2')?.text||'','','★3用シートには書かない');
});
test('目標が★1・★2は書き出さない',async()=>{
 await assert.rejects(buildAssessmentSheet({template,companyName:'x',preparation:{...preparation,target:2},scope}));
});
test('回答欄の形：頻度・日付と一緒に聞かれる項目は文章欄も出す、2つ目の頻度・日付の質問は文章欄',()=>{
 const {answerFieldKind,answerFieldValue,guidanceFor}=require('../.test-build/lib/preparation/guidance.js');
 const q1=guidanceFor('2-1-3-1').official.questions;
 assert.equal(answerFieldKind(q1,0).kind,'scheduleWithText');
 assert.match(answerFieldKind(q1,0).extra,/取組の内容/);assert.match(answerFieldKind(q1,0).extra,/文書名/);
 assert.equal(answerFieldValue(q1,0,{texts:['チェックシートで確認／確認結果一覧'],frequency:'年1回',lastDate:'2026-10-15'}),'チェックシートで確認／確認結果一覧\n実施頻度：年1回\n直近の実施日：2026-10-15');
 const q2=guidanceFor('4-1-9-3').official.questions;
 assert.equal(q2.length,2);
 assert.equal(answerFieldKind(q2,0).kind,'schedule');assert.equal(answerFieldKind(q2,1).kind,'text');
 assert.equal(answerFieldValue(q2,1,{texts:['','年1回／直近：2026年10月20日'],frequency:'年1回'}),'年1回／直近：2026年10月20日');
 assert.equal(answerFieldKind(guidanceFor('1-2-1-3').official.questions,0).kind,'schedule');
});
