import {cookies} from 'next/headers';
import {nativeAction,sealNativeCookie,openNativeCookie} from './native-login';
import {authConfig,cookieName,cookieOptions,requestMatches} from './config';
import {KagimoClient} from './oidc';
import type {NextRequest} from 'next/server';
export async function nativeLogin(request:NextRequest){
 try{
 const c=authConfig(process.env),jar=await cookies();
 if(!requestMatches(request.nextUrl,request.headers.get('host'),request.headers.get('origin'),c,true))return Response.json({error:'送信元を確認してください。'},{status:403});
 const name=(type:string)=>`${c.secure?'__Host-':''}milqa_${type}`;
 return nativeAction(request,{origin:c.origin,issuer:c.issuer,callback:c.callback,clientId:c.clientId,
 start:async()=>{const start=await new KagimoClient(c).begin();jar.set(cookieName(c,'flow'),start.cookie,cookieOptions(c,600));return start.url;},
 finish:async url=>{const flow=jar.get(cookieName(c,'flow'))?.value;if(!flow)throw Error('missing_flow');const result=await new KagimoClient(c).finish(new URL(url),flow);jar.set(cookieName(c,'identity'),result.cookie,cookieOptions(c,result.ttl));jar.set(cookieName(c,'flow'),'',cookieOptions(c,0));},
 read:async()=>jar.get(name('native'))?.value,write:async(value,ttl)=>{jar.set(name('native'),value,cookieOptions(c,ttl));},
 protect:value=>sealNativeCookie(value,c.secret,c.origin),reveal:value=>openNativeCookie(value,c.secret,c.origin),
 markPopup:async state=>{jar.set(name('popup'),state,cookieOptions(c,600));}
 });
 }catch{return Response.json({error:'ログイン連携の設定を確認してください。'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
