import {mkdir,cp,copyFile} from 'node:fs/promises';
import {build} from 'esbuild';
await mkdir('public/vendor',{recursive:true});
await build({entryPoints:['src/format.js'],bundle:true,format:'esm',minify:true,legalComments:'linked',outfile:'public/vendor/format.js',target:['chrome100','firefox100','safari16']});
await copyFile('node_modules/katex/dist/katex.min.css','public/vendor/katex.min.css');
await cp('node_modules/katex/dist/fonts','public/vendor/fonts',{recursive:true});

// The optional browser engine is not downloaded during normal cloud chats.
for(const entry of ['browser-client','browser-worker']){
  await build({entryPoints:['src/'+entry+'.js'],bundle:true,format:'esm',minify:true,legalComments:'linked',outfile:'public/vendor/'+entry+'.js',target:'es2022',platform:'browser'});
}
