import MarkdownIt from 'markdown-it';
import katex from 'katex';

const md = new MarkdownIt({html:false,linkify:true,breaks:false,typographer:false,highlight(source,lang){
  if(!/^(js|javascript|ts|typescript|json|py|python|java|c|cpp|css|bash|sh|sql|html|xml|yaml|yml)$/i.test(lang)||source.length>40000)return '';
  const pattern=/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\/[^\n]*|#[^\n]*|\b(?:const|let|var|function|class|return|if|else|for|while|import|export|async|await|new|def|from|public|private|static|try|catch|throw|true|false|null|None|True|False|SELECT|FROM|WHERE)\b|\b\d+(?:\.\d+)?\b)/g;
  const esc=md.utils.escapeHtml;let out='',last=0;
  for(const m of source.matchAll(pattern)){out+=esc(source.slice(last,m.index));const t=m[0],kind=/^['"]/.test(t)?'string':/^(\/\/|#)/.test(t)?'comment':/^\d/.test(t)?'number':'keyword';out+='<span class="syntax-'+kind+'">'+esc(t)+'</span>';last=m.index+t.length;}
  return out+esc(source.slice(last));
}});
const escape = md.utils.escapeHtml;
const mathOptions = {throwOnError:false,trust:false,strict:'ignore',maxExpand:300,maxSize:20,output:'htmlAndMathml'};

function equation(source, display){
  if(source.length>12000) return '<code>'+escape(source)+'</code>';
  try { return katex.renderToString(source,{...mathOptions,displayMode:display}); }
  catch { return '<code>'+escape(source)+'</code>'; }
}

// Parse delimiters before Markdown's escape rule eats the backslashes.
md.inline.ruler.before('escape','ngp_math',(state,silent)=>{
  const pos=state.pos, src=state.src;
  const pair=src.startsWith('\\(',pos)?['\\(','\\)',false]:
    src.startsWith('\\[',pos)?['\\[','\\]',true]:
    src.startsWith('$$',pos)?['$$','$$',true]:
    src[pos]==='$'&&!/\s|\d/.test(src[pos+1]||' ')?['$','$',false]:null;
  if(!pair)return false;
  const [open,close,display]=pair;
  let end=src.indexOf(close,pos+open.length);
  while(end>=0&&close==='$'&&src[end-1]==='\\')end=src.indexOf(close,end+1);
  if(end<0||end===pos+open.length||end+close.length>state.posMax)return false;
  const value=src.slice(pos+open.length,end);
  if(open==='$'&&(/\s$|\n/.test(value)||/\d/.test(src[end+1]||'')))return false;
  if(!silent){const t=state.push('ngp_math','',0);t.content=value;t.meta={display};}
  state.pos=end+close.length;return true;
});
md.renderer.rules.ngp_math=(tokens,i)=>equation(tokens[i].content,tokens[i].meta.display);

md.block.ruler.before('paragraph','ngp_math_block',(state,start,end,silent)=>{
  const first=state.src.slice(state.bMarks[start]+state.tShift[start],state.eMarks[start]).trim();
  const open=first.startsWith('\\[')?'\\[':first.startsWith('$$')?'$$':null;
  if(!open)return false;
  const close=open==='$$'?'$$':'\\]';
  let source=first.slice(open.length),line=start;
  for(;line<end;line++){
    if(line!==start)source+='\n'+state.src.slice(state.bMarks[line]+state.tShift[line],state.eMarks[line]);
    const idx=source.indexOf(close);
    if(idx!==-1){
      if(source.slice(idx+close.length).trim())return false;
      if(silent)return true;
      const token=state.push('ngp_math_block','',0);token.block=true;token.content=source.slice(0,idx).trim();token.map=[start,line+1];
      state.line=line+1;return true;
    }
    if(source.length>12000)return false;
  }
  return false;
},{alt:['paragraph','reference','blockquote']});
md.renderer.rules.ngp_math_block=(tokens,i)=>'<div class="equation" tabindex="0" aria-label="Equation">'+equation(tokens[i].content,true)+'</div>\n';

const fence=md.renderer.rules.fence;
md.renderer.rules.fence=(tokens,i,options,env,self)=>{
  const lang=tokens[i].info.trim().split(/\s+/)[0]||'Code';
  return '<div class="codebox"><div class="codehead"><span>'+escape(lang)+'</span><button type="button" data-copy-code>Copy code</button></div>'+fence(tokens,i,options,env,self)+'</div>';
};
const renderLink=md.renderer.rules.link_open || ((tokens,i,options,env,self)=>self.renderToken(tokens,i,options));
md.renderer.rules.link_open=(tokens,i,options,env,self)=>{
  tokens[i].attrSet('rel','noopener noreferrer nofollow');
  return renderLink(tokens,i,options,env,self);
};
// Never fetch arbitrary images from model output (tracking pixels, etc.).
md.renderer.rules.image=(tokens,i)=>escape(tokens[i].content||'Image');
const tableOpen=md.renderer.rules.table_open;
md.renderer.rules.table_open=(tokens,i,options,env,self)=>'<div class="table-wrap" tabindex="0" aria-label="Table">'+(tableOpen?tableOpen(tokens,i,options,env,self):self.renderToken(tokens,i,options));
md.renderer.rules.table_close=()=>'</table></div>';
export function renderMarkdown(source){return md.render(String(source??''));}
