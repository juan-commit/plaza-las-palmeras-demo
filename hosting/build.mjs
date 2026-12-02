import { mkdir,readFile,writeFile } from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const dist=new URL('dist/',root);
for(const folder of ['server/','.openai/']) await mkdir(new URL(folder,dist),{recursive:true});
const routes={
 '/':['index.html','text/html; charset=utf-8'], '/panel':['panel.html','text/html; charset=utf-8'],
 '/styles.css':['styles.css','text/css; charset=utf-8'], '/main.js':['main.js','text/javascript; charset=utf-8'],
 '/assets/logo.png':['assets/logo.png','image/png'], ...Object.fromEntries(['barberia','futbol','autolavado'].map(x=>['/assets/'+x+'.webp',['assets/'+x+'.webp','image/webp']]))
};
const encoded={};
for(const [path,[file,type]] of Object.entries(routes)) encoded[path]=[type,(await readFile(new URL('public/'+file,root))).toString('base64')];
await writeFile(new URL('server/assets.mjs',dist),'export const assets = '+JSON.stringify(encoded)+';\n');
await writeFile(new URL('server/index.js',dist),await readFile(new URL('./worker.mjs',import.meta.url)));
await writeFile(new URL('.openai/hosting.json',dist),await readFile(new URL('.openai/hosting.json',root)));
