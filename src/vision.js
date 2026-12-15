// Only bounded, inline JPEG input from the composer. No remote image URL fetch.
export function validateImage(value){
  return typeof value==='string'&&value.length<=600000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value)&&((value.length-'data:image/jpeg;base64,'.length)%4===0);
}
export function visionMessages(messages,image){
  return messages.map((m,i)=>i===messages.length-1?{role:'user',content:[{type:'text',text:m.content},{type:'image_url',image_url:{url:image}}]}:m);
}
