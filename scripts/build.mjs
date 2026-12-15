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

// Serve the CPU runtime from our own origin rather than a second JS CDN.
await mkdir('public/vendor/cpu',{recursive:true});
for(const file of ['transformers.min.js','ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.wasm']){
  await copyFile('node_modules/@huggingface/transformers/dist/'+file,'public/vendor/cpu/'+file);
}

// Cloudflare serves static assets up to 25 MiB each. Catch oversize files before deploy.
const {readdir,stat}=await import('node:fs/promises');
async function checkAssets(dir){for(const entry of await readdir(dir,{withFileTypes:true})){const path=dir+'/'+entry.name;if(entry.isDirectory())await checkAssets(path);else if((await stat(path)).size>25*1024*1024)throw Error('Asset exceeds Cloudflare limit: '+path);}}
await checkAssets('public');
