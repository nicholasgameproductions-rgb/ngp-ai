const enc=new TextEncoder(),dec=new TextDecoder();
function base64(bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
function unbase64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
async function derive(pass,salt){
  if(typeof pass!=='string'||pass.length<12)throw Error('Use a sync passphrase with at least 12 characters.');
  const material=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function encryptBackup(data,pass){
  const plain=enc.encode(JSON.stringify(data));if(plain.length>650000)throw Error('Encrypted sync supports up to 650 KB of conversation data. Use a downloaded backup for larger archives.');
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},await derive(pass,salt),plain);
  return {version:1,salt:base64(salt),iv:base64(iv),ciphertext:base64(new Uint8Array(encrypted))};
}
export async function decryptBackup(data,pass){
  if(data?.version!==1||typeof data.ciphertext!=='string'||data.ciphertext.length>900000)throw Error('Invalid encrypted backup.');
  try{const salt=unbase64(data.salt),iv=unbase64(data.iv);if(salt.length!==16||iv.length!==12)throw Error();const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv},await derive(pass,salt),unbase64(data.ciphertext));return JSON.parse(dec.decode(plain));}
  catch{throw Error('Wrong passphrase or damaged encrypted backup.');}
}
