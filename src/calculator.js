// Small bounded arithmetic parser. Never evaluates code or arbitrary expressions.
export function calculatePrompt(prompt){
  // Bare dates and numeric identifiers are not subtraction requests.
  if(/^\d{4}-\d{1,2}-\d{1,2}$/.test(prompt.trim()))return null;
  const expr=prompt.trim().replace(/^(?:what is|calculate|compute|evaluate)\s+/i,'').replace(/[?=]\s*$/,'').trim().replace(/×/g,'*').replace(/÷/g,'/').replace(/−/g,'-');
  if(expr.length>160||!/[+*/^%-]/.test(expr)||!/^[0-9.\s()+*/^%-]+$/.test(expr))return null;
  let i=0;
  const skip=()=>{while(/\s/.test(expr[i]||'')&&i<expr.length)i++;};
  const take=s=>{skip();if(expr.startsWith(s,i)){i+=s.length;return true;}return false;};
  function atom(){if(take('(')){const n=sum();if(!take(')'))throw Error();return n;}
    skip();const m=/^(?:\d+(?:\.\d*)?|\.\d+)/.exec(expr.slice(i));if(!m)throw Error();i+=m[0].length;return Number(m[0]);}
  function power(){const n=atom();return take('^')?n**unary():n;}
  function unary(){if(take('+'))return unary();if(take('-'))return -unary();return power();}
  function product(){let n=unary();for(;;){if(take('*'))n*=unary();else if(take('/'))n/=unary();else if(take('%'))n%=unary();else return n;}}
  function sum(){let n=product();for(;;){if(take('+'))n+=product();else if(take('-'))n-=product();else return n;}}
  try{const n=sum();skip();if(i!==expr.length||!Number.isFinite(n)||Math.abs(n)>1e15)return null;const rounded=Number(n.toPrecision(12));return (rounded===n?'Calculated result: **':'Calculated result (approximately): **')+rounded.toString()+'**.';}catch{return null;}
}
