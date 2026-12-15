// Dedicated Hub authorization. Never treat a Hub identity as the owner access key.
const ORIGIN='https://ai.nicholasgp.lol',HUB='https://nicholasgp.lol/api/account/features/ai/';
const SESSION='__Host-ngp_ai_session',FLOW='__Host-ngp_ai_flow',HEX=/^[a-f0-9]{64}$/;
const USER=/^[a-z0-9][a-z0-9_-]{2,23}$/;
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
const cookie=(req,name)=>(req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||'';
const setCookie=(name,value,age)=>name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age;
const store=env=>env.BUDGET.get(env.BUDGET.idFromName('ngp-ai-hub-sessions'));
const call=(env,body)=>store(env).fetch('https://budget.internal/hub-session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const redirect=(url,cookies=[])=>{const headers=new Headers({Location:url,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});for(const value of cookies)headers.append('Set-Cookie',value);return new Response(null,{status:303,headers});};
export function hubEnabled(request,env){return env.NGP_AI_SSO_ENABLED==='1'&&!!env.BUDGET&&new URL(request.url).origin===ORIGIN;}
export async function hubSession(request,env){
  if(!hubEnabled(request,env))return null;
  const token=cookie(request,SESSION);if(!HEX.test(token))return null;
  try{const res=await call(env,{action:'get',key:await hash(token)});if(!res.ok)return null;const id=await res.json();return HEX.test(id.subject||'')&&USER.test(id.username||'')?id:null;}catch{return null;}
}
export async function hubAuth(request,env,fetcher=fetch){
  if(!hubEnabled(request,env))return new Response('Account linking unavailable',{status:404});
  const url=new URL(request.url),path=url.pathname;
  const fail=()=>redirect('/?ngp=error',[setCookie(FLOW,'',0)]);
  if(path.endsWith('/start')&&request.method==='GET'){
    const state=random(),verifier=random(),target=new URL(HUB+'authorize');
    target.searchParams.set('state',state);target.searchParams.set('challenge',await hash(verifier));
    return redirect(target.href,[setCookie(FLOW,state+'.'+verifier,600)]);
  }
  if(path.endsWith('/logout')&&request.method==='POST'){
    if(request.headers.get('Origin')!==ORIGIN)return new Response(null,{status:403});
    const token=cookie(request,SESSION);
    if(HEX.test(token)){try{const res=await call(env,{action:'delete',key:await hash(token)});if(!res.ok)throw Error();}catch{return Response.json({error:'Could not revoke session. Retry.'},{status:503});}}
    return new Response(null,{status:204,headers:{'Set-Cookie':setCookie(SESSION,'',0),'Cache-Control':'no-store'}});
  }
  if(path.endsWith('/callback')&&request.method==='GET'){
    const state=url.searchParams.get('state')||'',code=url.searchParams.get('code')||'',flow=cookie(request,FLOW).split('.');
    if(flow.length!==2||!HEX.test(state)||!HEX.test(code)||!HEX.test(flow[1])||state!==flow[0])return fail();
    try{
      const response=await fetcher(HUB+'redeem',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,verifier:flow[1]}),signal:AbortSignal.timeout(8000)});
      if(!response.ok)return fail();
      const id=await response.json();if(!HEX.test(id.subject||'')||!USER.test(id.username||''))return fail();
      const token=random(),key=await hash(token),old=cookie(request,SESSION);
      if(HEX.test(old))await call(env,{action:'delete',key:await hash(old)});
      const saved=await call(env,{action:'put',key,subject:id.subject,username:id.username});
      if(!saved.ok)return fail();
      return redirect('/?ngp=linked',[setCookie(FLOW,'',0),setCookie(SESSION,token,28800)]);
    }catch{return fail();}
  }
  return new Response('Not found',{status:404});
}
export function accountBackup(env,identity){return env.BUDGET.get(env.BUDGET.idFromName('ngp-ai-account:'+identity.subject));}
