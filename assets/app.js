"use strict";
/* PixelConvert core — all processing local in browser via Canvas. */
function formatBytes(n){if(!isFinite(n))return"—";if(n<1024)return n+" B";if(n<1048576)return (n/1024).toFixed(1)+" KB";return (n/1048576).toFixed(2)+" MB";}
function pctSaved(a,b){if(!a)return 0;return Math.round((1-b/a)*1000)/10;}
/* CRC32 + store-only ZIP (vanilla, no CDN) */
var CRC_TABLE=null;
function crc32(bytes){if(!CRC_TABLE){CRC_TABLE=[];for(var n=0;n<256;n++){var c=n;for(var k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;CRC_TABLE[n]=c>>>0;}}var crc=0xFFFFFFFF;for(var i=0;i<bytes.length;i++)crc=CRC_TABLE[(crc^bytes[i])&0xFF]^(crc>>>8);return (crc^0xFFFFFFFF)>>>0;}
function zipStore(files){ /* files: [{name, bytes:Uint8Array}] -> Blob parts via Uint8Array */
  var enc=new TextEncoder(),chunks=[],central=[],offset=0;
  function u16(v){return new Uint8Array([v&255,(v>>8)&255]);}
  function u32(v){return new Uint8Array([v&255,(v>>8)&255,(v>>16)&255,(v>>24)&255]);}
  function push(a){chunks.push(a);offset+=a.length;}
  files.forEach(function(f){
    var name=enc.encode(f.name),crc=crc32(f.bytes),start=offset;
    [u32(0x04034b50),u16(20),u16(0x0800),u16(0),u16(0),u16(0x21),u32(crc),u32(f.bytes.length),u32(f.bytes.length),u16(name.length),u16(0),name,f.bytes].forEach(push);
    central.push({name:name,crc:crc,size:f.bytes.length,start:start});
  });
  var cdStart=offset;
  central.forEach(function(c){
    [u32(0x02014b50),u16(20),u16(20),u16(0x0800),u16(0),u16(0),u16(0x21),u32(c.crc),u32(c.size),u32(c.size),u16(c.name.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(c.start),c.name].forEach(push);
  });
  var cdSize=offset-cdStart;
  [u32(0x06054b50),u16(0),u16(0),u16(central.length),u16(central.length),u32(cdSize),u32(cdStart),u16(0)].forEach(push);
  var total=chunks.reduce(function(s,c){return s+c.length;},0),out=new Uint8Array(total),p=0;
  chunks.forEach(function(c){out.set(c,p);p+=c.length;});
  return out;
}
/* Binary-search quality to hit target bytes. encode(q,scale)->Promise<{size,...}> */
async function findTargetSize(encode,targetBytes){
  var scale=1,best=null;
  for(var round=0;round<6;round++){
    var lo=0.05,hi=0.95,found=null;
    for(var i=0;i<9;i++){
      var q=(lo+hi)/2,r=await encode(q,scale);
      if(r.size<=targetBytes){found=r;lo=q;}else{hi=q;if(!best||r.size<best.size)best=r;}
    }
    if(found)return found;
    scale*=0.8; /* shrink dimensions and retry */
  }
  return best;
}
if(typeof module!=="undefined"&&module.exports){module.exports={formatBytes:formatBytes,pctSaved:pctSaved,crc32:crc32,zipStore:zipStore,findTargetSize:findTargetSize};}

if(typeof document!=="undefined"){
document.addEventListener("DOMContentLoaded",function(){
  /* theme + nav */
  var saved=localStorage.getItem("pc-theme");
  if(saved)document.documentElement.setAttribute("data-theme",saved);
  else if(matchMedia("(prefers-color-scheme: dark)").matches)document.documentElement.setAttribute("data-theme","dark");
  var tb=document.getElementById("themeBtn");
  if(tb)tb.onclick=function(){var d=document.documentElement.getAttribute("data-theme")==="dark"?"light":"dark";document.documentElement.setAttribute("data-theme",d);localStorage.setItem("pc-theme",d);};
  var burger=document.getElementById("burger"),menu=document.getElementById("menu");
  if(burger)burger.onclick=function(){menu.classList.toggle("open");burger.setAttribute("aria-expanded",menu.classList.contains("open"));};
  /* homepage search */
  var search=document.getElementById("toolSearch");
  if(search)search.addEventListener("input",function(){
    var q=search.value.toLowerCase();
    document.querySelectorAll("[data-search]").forEach(function(c){c.style.display=c.dataset.search.toLowerCase().includes(q)?"":"none";});
  });
  var cfg=window.TOOL; if(!cfg)return;
  if(cfg.id==="base64"){var w=document.getElementById("work");if(w)w.style.display="block";}
  initTool(cfg);
});

function $(id){return document.getElementById(id);}
function initTool(cfg){
  var drop=$("drop"),fileInput=$("file"),msg=$("msg"),bar=$("progress"),barFill=$("progressFill");
  var state={file:null,img:null,url:null,outBlob:null,outUrl:null,batch:[]};
  function showMsg(t,ok){msg.textContent=t;msg.className="msg "+(ok?"ok":"err");}
  function clearMsg(){msg.className="msg";msg.textContent="";}
  function progress(p){bar.style.display=p==null?"none":"block";if(p!=null)barFill.style.width=p+"%";}
  function val(id,def){var e=$(id);return e?e.value:def;}
  function num(id,def){var v=parseFloat(val(id,def));return isFinite(v)?v:def;}

  drop.addEventListener("click",function(){fileInput.click();});
  drop.addEventListener("keydown",function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();fileInput.click();}});
  ["dragover","dragenter"].forEach(function(ev){drop.addEventListener(ev,function(e){e.preventDefault();drop.classList.add("over");});});
  ["dragleave","drop"].forEach(function(ev){drop.addEventListener(ev,function(e){e.preventDefault();drop.classList.remove("over");});});
  drop.addEventListener("drop",function(e){handleFiles(e.dataTransfer.files);});
  fileInput.addEventListener("change",function(){handleFiles(fileInput.files);});

  async function handleFiles(files){
    clearMsg();
    if(!files||!files.length)return;
    if(cfg.id==="batch"){await loadBatch(Array.from(files));return;}
    var f=files[0];
    if(!/^image\//.test(f.type)){showMsg("Please choose an image file (JPG, PNG, WebP, GIF or BMP).");return;}
    if(f.size>40*1048576){showMsg("That image is over 40 MB. Please choose a smaller file.");return;}
    try{
      progress(15);
      state.file=f;
      if(state.url)URL.revokeObjectURL(state.url);
      state.url=URL.createObjectURL(f);
      state.img=await loadImage(state.url);
      progress(35);
      $("beforeImg").src=state.url;
      $("beforeCap").textContent=f.name+" • "+state.img.naturalWidth+"×"+state.img.naturalHeight+" • "+formatBytes(f.size);
      $("work").style.display="block";
      if(cfg.id==="resizer"){$("width").value=state.img.naturalWidth;$("height").value=state.img.naturalHeight;}
      if(cfg.id==="cropper")setupCrop();
      if(cfg.id==="metadata")await showMetadata(f);
      if(cfg.id==="base64")await toBase64(f);
      progress(null);
      if(cfg.auto)await process();
    }catch(err){progress(null);showMsg("Could not read that image. It may be corrupted or in an unsupported format.");}
  }
  function loadImage(src){return new Promise(function(res,rej){var i=new Image();i.onload=function(){res(i);};i.onerror=rej;i.src=src;});}

  function encode(img,opts){
    /* opts: {type,quality,width,height,sx,sy,sw,sh,bg} */
    return new Promise(function(res,rej){
      var w=Math.max(1,Math.round(opts.width||img.naturalWidth)),h=Math.max(1,Math.round(opts.height||img.naturalHeight));
      var c=document.createElement("canvas");c.width=w;c.height=h;
      var ctx=c.getContext("2d");
      if(opts.type==="image/jpeg"||opts.bg){ctx.fillStyle=opts.bg||"#ffffff";ctx.fillRect(0,0,w,h);}
      ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
      if(opts.sw)ctx.drawImage(img,opts.sx,opts.sy,opts.sw,opts.sh,0,0,w,h);
      else ctx.drawImage(img,0,0,w,h);
      c.toBlob(function(b){b?res(b):rej(new Error("encode failed"));},opts.type,opts.quality);
    });
  }
  function extFor(type){return type==="image/png"?"png":type==="image/webp"?"webp":"jpg";}
  function outName(suffix,type){var base=(state.file?state.file.name.replace(/\.[^.]+$/,""):"image");return base+suffix+"."+extFor(type);}

  function showResult(blob,type,label){
    state.outBlob=blob;
    if(state.outUrl)URL.revokeObjectURL(state.outUrl);
    state.outUrl=URL.createObjectURL(blob);
    $("afterImg").src=state.outUrl;
    $("afterCap").textContent=label+" • "+formatBytes(blob.size);
    $("result").style.display="block";
    var saved=pctSaved(state.file.size,blob.size);
    $("stats").innerHTML=
      '<div class="stat"><b>'+formatBytes(state.file.size)+'</b><span>Original size</span></div>'+
      '<div class="stat"><b>'+formatBytes(blob.size)+'</b><span>Output size</span></div>'+
      '<div class="stat"><b>'+(saved>=0?saved+"% smaller":Math.abs(saved)+"% larger")+'</b><span>Size change</span></div>';
    var dl=$("download");dl.href=state.outUrl;dl.download=outName(cfg.suffix||"-pixelconvert",type);
  }

  async function process(){
    if(!state.img){showMsg("Choose an image first.");return;}
    clearMsg();progress(50);
    try{
      var q=num("quality",80)/100,blob,type=cfg.outType;
      if(cfg.id==="compressor"){
        type=val("format","image/jpeg");
        var mw=num("maxWidth",0),w=state.img.naturalWidth,h=state.img.naturalHeight;
        if(mw>0&&w>mw){h=Math.round(h*mw/w);w=mw;}
        blob=await encode(state.img,{type:type,quality:q,width:w,height:h});
      }else if(cfg.id==="resizer"){
        type=val("format","image/png");
        blob=await encode(state.img,{type:type,quality:q,width:num("width",state.img.naturalWidth),height:num("height",state.img.naturalHeight)});
      }else if(cfg.id==="quality"){
        type=val("format","image/jpeg");
        blob=await encode(state.img,{type:type,quality:q});
      }else if(cfg.id==="reducer"){
        type=val("format","image/jpeg");
        var target=num("targetKB",100)*1024;
        if(target<1024){showMsg("Enter a target size of at least 1 KB.");progress(null);return;}
        var img=state.img;
        var r=await findTargetSize(async function(qq,scale){
          var b=await encode(img,{type:type,quality:qq,width:img.naturalWidth*scale,height:img.naturalHeight*scale});
          progress(50+Math.min(45,Math.round((1-scale)*60)));
          return {size:b.size,blob:b};
        },target);
        blob=r.blob;
        if(blob.size>target)showMsg("Closest result is "+formatBytes(blob.size)+" — this image cannot reach "+formatBytes(target)+" without destroying it. Try a larger target.",false);
        else showMsg("Done — output is "+formatBytes(blob.size)+", within your "+formatBytes(target)+" target.",true);
      }else if(cfg.id==="cropper"){
        type=val("format","image/png");
        var box=cropPixels();
        blob=await encode(state.img,{type:type,quality:q,sx:box.x,sy:box.y,sw:box.w,sh:box.h,width:box.w,height:box.h});
      }else if(cfg.id==="metadata"){
        type=["image/png","image/webp"].includes(state.file.type)?state.file.type:"image/jpeg";
        blob=await encode(state.img,{type:type,quality:0.92});
        showMsg("Metadata removed. The output is a freshly re-encoded image with no EXIF, GPS or text chunks.",true);
      }else{ /* converters */
        blob=await encode(state.img,{type:type,quality:q});
      }
      progress(100);
      showResult(blob,type,cfg.outLabel||"Output");
      setTimeout(function(){progress(null);},400);
    }catch(err){progress(null);showMsg("Processing failed in your browser. Try a smaller image or a different format.");}
  }
  var pb=$("process"); if(pb)pb.onclick=process;
  ["quality","format"].forEach(function(id){var e=$(id);if(e&&cfg.id==="quality")e.addEventListener("input",function(){if(state.img)process();});});
  var qEl=$("quality"),qOut=$("qualityOut");
  if(qEl&&qOut)qEl.addEventListener("input",function(){qOut.textContent=qEl.value+"%";});
  var reset=$("reset");
  if(reset)reset.onclick=function(){
    state={file:null,img:null,url:null,outBlob:null,outUrl:null,batch:[]};
    fileInput.value="";$("work").style.display="none";var r=$("result");if(r)r.style.display="none";clearMsg();progress(null);
    var bl=$("batchList");if(bl)bl.innerHTML="";
    window.scrollTo({top:0,behavior:"smooth"});
  };

  /* resizer helpers */
  if(cfg.id==="resizer"){
    var lock=$("lock"),W=$("width"),H=$("height");
    W.addEventListener("input",function(){if(lock.checked&&state.img)H.value=Math.round(W.value*state.img.naturalHeight/state.img.naturalWidth);});
    H.addEventListener("input",function(){if(lock.checked&&state.img)W.value=Math.round(H.value*state.img.naturalWidth/state.img.naturalHeight);});
    document.querySelectorAll("[data-pct]").forEach(function(b){b.onclick=function(){if(!state.img)return;var p=+b.dataset.pct/100;W.value=Math.round(state.img.naturalWidth*p);H.value=Math.round(state.img.naturalHeight*p);};});
  }

  /* cropper */
  var crop={x:0.1,y:0.1,w:0.8,h:0.8};
  function setupCrop(){
    var stage=$("cropStage"),img=$("cropImg"),box=$("cropBox");
    img.src=state.url;stage.style.display="inline-block";
    crop={x:0.1,y:0.1,w:0.8,h:0.8};drawCrop();
    var drag=null;
    box.addEventListener("pointerdown",function(e){
      drag={mode:e.target.classList.contains("crophandle")?"resize":"move",sx:e.clientX,sy:e.clientY,c:Object.assign({},crop)};
      box.setPointerCapture(e.pointerId);e.preventDefault();
    });
    box.addEventListener("pointermove",function(e){
      if(!drag)return;
      var r=img.getBoundingClientRect(),dx=(e.clientX-drag.sx)/r.width,dy=(e.clientY-drag.sy)/r.height;
      var aspect=parseFloat(val("aspect","0"));
      if(drag.mode==="move"){crop.x=clamp(drag.c.x+dx,0,1-crop.w);crop.y=clamp(drag.c.y+dy,0,1-crop.h);}
      else{
        crop.w=clamp(drag.c.w+dx,0.05,1-crop.x);
        crop.h=aspect?clamp(crop.w*r.width/aspect/r.height,0.05,1-crop.y):clamp(drag.c.h+dy,0.05,1-crop.y);
      }
      drawCrop();
    });
    box.addEventListener("pointerup",function(){drag=null;});
    $("aspect").addEventListener("change",function(){
      var aspect=parseFloat(val("aspect","0"));if(!aspect)return;
      var r=img.getBoundingClientRect();
      crop.h=clamp(crop.w*r.width/aspect/r.height,0.05,1-crop.y);drawCrop();
    });
    function drawCrop(){
      box.style.left=crop.x*100+"%";box.style.top=crop.y*100+"%";
      box.style.width=crop.w*100+"%";box.style.height=crop.h*100+"%";
      var p=cropPixels();
      $("cropInfo").textContent="Crop size: "+p.w+" × "+p.h+" px";
    }
    window.__drawCrop=drawCrop;
  }
  function clamp(v,a,b){return Math.min(b,Math.max(a,v));}
  function cropPixels(){
    var W=state.img.naturalWidth,H=state.img.naturalHeight;
    return {x:Math.round(crop.x*W),y:Math.round(crop.y*H),w:Math.max(1,Math.round(crop.w*W)),h:Math.max(1,Math.round(crop.h*H))};
  }

  /* base64 */
  async function toBase64(f){
    var buf=await f.arrayBuffer(),bytes=new Uint8Array(buf),bin="";
    for(var i=0;i<bytes.length;i+=32768)bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+32768));
    var b64=btoa(bin);
    $("b64out").value="data:"+f.type+";base64,"+b64;
    $("b64info").textContent="Base64 length: "+b64.length.toLocaleString()+" characters • Original: "+formatBytes(f.size);
    $("result").style.display="block";
    var dl=$("download");
    dl.href=URL.createObjectURL(new Blob([$("b64out").value],{type:"text/plain"}));
    dl.download=f.name.replace(/\.[^.]+$/,"")+"-base64.txt";
    $("stats").innerHTML='<div class="stat"><b>'+formatBytes(f.size)+'</b><span>Original size</span></div><div class="stat"><b>'+b64.length.toLocaleString()+'</b><span>Base64 characters</span></div>';
  }
  if(cfg.id==="base64"){
    $("copyB64").onclick=function(){navigator.clipboard.writeText($("b64out").value).then(function(){showMsg("Base64 copied to clipboard.",true);});};
    $("decodeBtn").onclick=async function(){
      var t=$("b64in").value.trim();clearMsg();
      if(!t){showMsg("Paste a Base64 string or data URL first.");return;}
      var src=t.startsWith("data:")?t:"data:image/png;base64,"+t.replace(/\s/g,"");
      try{
        var img=await loadImage(src);
        $("afterImg").src=src;$("afterCap").textContent="Decoded image • "+img.naturalWidth+"×"+img.naturalHeight;
        $("result").style.display="block";
        var dl=$("download");dl.href=src;dl.download="decoded-image.png";
        showMsg("Image decoded successfully.",true);
      }catch(e){showMsg("That Base64 could not be decoded as an image. Check for missing characters.");}
    };
  }

  /* metadata parse (basic, honest) */
  async function showMetadata(f){
    var buf=new Uint8Array(await f.arrayBuffer()),items=[];
    items.push("File: "+f.name+" ("+formatBytes(f.size)+", "+(f.type||"unknown type")+")");
    items.push("Dimensions: "+state.img.naturalWidth+"×"+state.img.naturalHeight);
    if(f.type==="image/jpeg"){
      var exif=parseJpegExif(buf);
      if(exif.length)items=items.concat(exif);else items.push("EXIF: no readable EXIF block found in this JPEG.");
    }else if(f.type==="image/png"){
      var chunks=parsePngChunks(buf);
      items.push("PNG chunks found: "+(chunks.join(", ")||"none"));
      if(chunks.some(function(c){return["tEXt","iTXt","zTXt","eXIf"].includes(c);}))items.push("Text/EXIF chunks present — they will be removed in the output.");
    }else items.push("Detailed metadata parsing is available for JPEG EXIF and PNG chunks; re-encoding still strips metadata from this format.");
    $("metaList").innerHTML=items.map(function(i){return "<div>• "+i.replace(/</g,"&lt;")+"</div>";}).join("");
  }
  function parsePngChunks(b){
    var out=[],p=8;
    while(p+8<=b.length){var len=(b[p]<<24)|(b[p+1]<<16)|(b[p+2]<<8)|b[p+3];var type=String.fromCharCode(b[p+4],b[p+5],b[p+6],b[p+7]);out.push(type);p+=12+len;if(type==="IEND")break;}
    return out;
  }
  function parseJpegExif(b){
    var out=[];if(b[0]!==0xFF||b[1]!==0xD8)return out;
    var p=2;
    while(p+4<b.length){
      if(b[p]!==0xFF)break;
      var marker=b[p+1],len=(b[p+2]<<8)|b[p+3];
      if(marker===0xE1&&String.fromCharCode(b[p+4],b[p+5],b[p+6],b[p+7])==="Exif"){
        out.push("EXIF block present ("+len+" bytes) — camera, date and possibly GPS data may be inside.");
        var txt=new TextDecoder("latin1").decode(b.subarray(p,p+len));
        var m=txt.match(/(Canon|NIKON|SONY|Apple|Samsung|Xiaomi|Google|HUAWEI|OPPO|vivo|OnePlus)[ -~]{0,30}/);
        if(m)out.push("Camera make hint: "+m[0].trim());
        var d=txt.match(/\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}/);
        if(d)out.push("Date/time in EXIF: "+d[0]);
        if(/GPS/.test(txt))out.push("GPS tags appear to be present.");
        break;
      }
      if(marker===0xDA)break;
      p+=2+len;
    }
    return out;
  }

  /* batch */
  async function loadBatch(files){
    var imgs=files.filter(function(f){return /^image\//.test(f.type);});
    if(!imgs.length){showMsg("Choose at least one image file.");return;}
    if(imgs.length>50){showMsg("Maximum 50 images per batch.");return;}
    state.batch=imgs;$("work").style.display="block";
    $("batchList").innerHTML=imgs.map(function(f){return '<div class="batchitem"><b>'+f.name.replace(/</g,"&lt;")+'</b><span>'+formatBytes(f.size)+'</span></div>';}).join("");
    showMsg(imgs.length+" image(s) ready. Choose format and quality, then convert all.",true);
  }
  if(cfg.id==="batch"){
    $("process").onclick=async function(){
      if(!state.batch.length){showMsg("Choose images first.");return;}
      clearMsg();var type=val("format","image/webp"),q=num("quality",82)/100,mw=num("maxWidth",0);
      var results=[],list=$("batchList");list.innerHTML="";
      for(var i=0;i<state.batch.length;i++){
        var f=state.batch[i];progress(Math.round(i/state.batch.length*100));
        try{
          var url=URL.createObjectURL(f),img=await loadImage(url);
          var w=img.naturalWidth,h=img.naturalHeight;
          if(mw>0&&w>mw){h=Math.round(h*mw/w);w=mw;}
          var blob=await encode(img,{type:type,quality:q,width:w,height:h});
          var name=f.name.replace(/\.[^.]+$/,"")+"-pixelconvert."+extFor(type);
          results.push({name:name,blob:blob});
          var ourl=URL.createObjectURL(blob);
          list.innerHTML+='<div class="batchitem"><img src="'+ourl+'" alt=""><b>'+name+'</b><span>'+formatBytes(f.size)+' → '+formatBytes(blob.size)+' ('+pctSaved(f.size,blob.size)+'% smaller)</span><a class="btn ghost" href="'+ourl+'" download="'+name+'">Download</a></div>';
          URL.revokeObjectURL(url);
        }catch(e){
          list.innerHTML+='<div class="batchitem"><b>'+f.name.replace(/</g,"&lt;")+'</b><span>Failed — unsupported or corrupted image.</span></div>';
        }
      }
      progress(100);setTimeout(function(){progress(null);},400);
      if(results.length){
        var zipBtn=$("zipDownload");zipBtn.style.display="inline-block";
        zipBtn.onclick=async function(){
          var files=[];
          for(var j=0;j<results.length;j++)files.push({name:results[j].name,bytes:new Uint8Array(await results[j].blob.arrayBuffer())});
          var z=new Blob([zipStore(files)],{type:"application/zip"});
          var a=document.createElement("a");a.href=URL.createObjectURL(z);a.download="pixelconvert-images.zip";a.click();
        };
        showMsg(results.length+" image(s) converted. Download individually or as one ZIP.",true);
      }
    };
  }
}
}
