const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);}
const files=['src','test','scripts'].flatMap(walk).filter(f=>f.endsWith('.js'));
for(const file of files){const result=spawnSync(process.execPath,['--check',file],{stdio:'inherit'});if(result.status!==0)process.exit(result.status||1);}
console.log(`Syntax checks passed for ${files.length} JavaScript files.`);
