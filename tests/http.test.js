import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { strict as assert } from "node:assert";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = fileURLToPath(new URL("..",import.meta.url));
const types = {".html":"text/html",".js":"text/javascript",".css":"text/css"};
const server=createServer(async(req,res)=>{
  try {
    const filename=path.join(root,new URL(req.url,"http://localhost").pathname.replace(/^\//,"")||"index.html");
    res.setHeader("Content-Type",(types[path.extname(filename)]||"text/plain")+"; charset=utf-8");
    res.end(await readFile(filename));
  } catch {res.statusCode=404;res.end("Not found");}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
try{
  const base="http://127.0.0.1:"+server.address().port+"/";
  const files=["index.html","css/style.css"];
  async function walk(dir){
    for(const f of await readdir(path.join(root,dir),{withFileTypes:true})){
      const rel=dir+"/"+f.name;
      if(f.isDirectory())await walk(rel);else files.push(rel);
    }
  }
  await walk("templates");await walk("js");
  for(const f of files){
    const res=await fetch(base+f);assert.equal(res.status,200,f);
    assert(res.headers.get("content-type").includes(types[path.extname(f)]));assert((await res.text()).length>0);
  }
  console.log("PASS HTTP static delivery, "+files.length+" HTML/CSS/JS files and correct MIME types");
}finally{await new Promise(resolve=>server.close(resolve));}
