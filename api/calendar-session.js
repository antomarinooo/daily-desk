// One encrypted, host-only Google grant per browser. Never send a refresh token to JS.
const {randomBytes,hkdfSync,createCipheriv,createDecipheriv}=require('node:crypto');
const origin='https://dailydeskcalendar.vercel.app';
const client='1036422747620-gkirtv4sdof9a87um2kmm5ffq1lai8s2.apps.googleusercontent.com';
const cookie='__Host-dd-calendar';
const lifetime=90*86400;
function seal(key,refresh){
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  const encrypted=Buffer.concat([cipher.update(JSON.stringify({refresh,until:Date.now()+lifetime*1000})),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64url');
}
function unseal(key,value){
  try{
    const b=Buffer.from(value,'base64url');
    const cipher=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));
    cipher.setAuthTag(b.subarray(12,28));
    const data=JSON.parse(Buffer.concat([cipher.update(b.subarray(28)),cipher.final()]));
    if(data.until>Date.now())return data.refresh;
  }catch{}
}
module.exports=async function(req,res){
  res.setHeader('Cache-Control','private, no-store');
  const fail=(status,error)=>res.status(status).json({error});
  if(req.method!=='POST'||req.headers.origin!==origin||req.headers['x-requested-with']!=='DailyDesk')return fail(403,'forbidden');
  const {action,code}=req.body||{};
  const write=value=>res.setHeader('Set-Cookie',cookie+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+(value?lifetime:0));
  if(action==='disconnect'){write('');return res.json({ok:true})}
  const secret=process.env.GOOGLE_CLIENT_SECRET;
  if(!secret)return res.json({available:false});
  const key=hkdfSync('sha256',secret,client,'daily-desk-google-v1',32);
  const stored=(req.headers.cookie||'').split(/;\s*/).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1);
  const refresh=unseal(key,stored);
  if(action==='status')return res.json({available:true,connected:!!refresh});
  if(!['refresh','exchange'].includes(action))return fail(400,'invalid_action');
  if(action==='refresh'&&!refresh)return fail(401,'reconnect');
  if(action==='exchange'&&(typeof code!=='string'||!code||code.length>4096))return fail(400,'invalid_code');
  const grant=action==='exchange'?{grant_type:'authorization_code',code,redirect_uri:origin}:{grant_type:'refresh_token',refresh_token:refresh};
  try{
    const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',
      body:new URLSearchParams({...grant,client_id:client,client_secret:secret}),signal:AbortSignal.timeout(12000)});
    const data=await response.json();
    if(data.error==='invalid_grant'){
      if(action==='refresh')write('');
      return fail(401,'reconnect');
    }
    if(!response.ok||!data.access_token)return fail(502,'unavailable');
    const next=data.refresh_token||(action==='refresh'&&refresh);
    write(next?seal(key,next):'');
    return res.json({available:true,access_token:data.access_token,expires_in:data.expires_in,renewable:!!next});
  }catch{return fail(503,'unavailable')}
};
