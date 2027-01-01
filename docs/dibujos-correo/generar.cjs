/*
 * Genera las imágenes de los correos (backend/src/main/resources/correo): {figura}-{situacion}.gif, {figura}.png.
 * El logo lo genera docs/marca/generar.cjs. Las figuras están en figuras.cjs. Necesita Playwright, Google Chrome y ffmpeg; tarda cerca de un minuto:
 *   node docs/dibujos-correo/generar.cjs backend/src/main/resources/correo
 */
const {chromium}=require('playwright'),fs=require('fs'),os=require('os'),path=require('path'),{execFile}=require('child_process'),F=require('./figuras.cjs')
const OUT=process.argv[2],TMP=fs.mkdtempSync(path.join(os.tmpdir(),'dibujos-'));fs.mkdirSync(OUT,{recursive:true})
const W=500,H=462,N=16,run=a=>new Promise((s,n)=>execFile('ffmpeg',['-y','-loglevel','error',...a],(e,o,r)=>e?n(r):s()))
const FIRMAN=Object.keys(F.firma),sin=['linea']
const L=Object.keys(F.llano).flatMap(f=>Object.keys(F.SIT).filter(s=>s!=='firmar'||FIRMAN.includes(f)||['servidor','proyector','modem','ups'].includes(f)).map(s=>[f,s]))
/*
 * Alrededor del anillo no hay fondo: en modo oscuro el correo cambia el de la franja y se vería el recuadro. Se dibuja
 * con un color clave que se vuelve transparente solo en el primer cuadro; los demás no lo tocan. Con transparencia en
 * todos, ffmpeg guarda cada cuadro entero y pesa cuatro veces más.
 */
const CLAVE='0xFF00FE'
function sinFondo(ruta){const g=fs.readFileSync(ruta),n=2<<(g[10]&7);let c=-1,mejor=99;for(let i=0;i<n;i++){const o=13+i*3,d=Math.abs(g[o]-255)+g[o+1]+Math.abs(g[o+2]-254);if(d<mejor){mejor=d;c=i}}
const e=g.indexOf(Buffer.from([0x21,0xf9,4]));if(c<0||e<0)throw Error('Sin color clave: '+ruta);g[e+3]|=1;g[e+6]=c;fs.writeFileSync(ruta,g)}
;(async()=>{const b=await chromium.launch({channel:'chrome'})
const cola=[...L],conv=[]
const suave=t=>1-Math.pow(1-t,3)
await Promise.all([0,1].map(async()=>{const p=await b.newPage({viewport:{width:W*N,height:H}});let x
while(x=cola.pop()){const [f,s]=x,[c,v]=F.SIT[s]
await p.setContent(`<body style="margin:0;display:flex">`+Array.from({length:N},(_,i)=>`<svg width="${W}" height="${H}" viewBox="0 0 260 240" preserveAspectRatio="xMidYMid slice"><circle cx="130" cy="120" r="104.6" fill="${c}"/>${F.anillo(i===0||i===N-1?v:v*suave(i/(N-1)),'g'+i)}${F.dibujo(f,s)}</svg>`).join(''))
const t=path.join(TMP,f+'-'+s+'.png');await p.screenshot({path:t,omitBackground:true})
await run(['-i',t,'-filter_complex',`format=rgba,lut=a='if(gt(val,127),255,0)'[d];color=${CLAVE}:s=${W*N}x${H}[k];[k][d]overlay=shortest=1:format=rgb,untile=${N}x1,setpts='(N*0.06+if(gt(N,0),0.9,0))/TB',split[a][b];[a]palettegen=max_colors=48:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`,'-loop','-1',path.join(OUT,f+'-'+s+'.gif')]);sinFondo(path.join(OUT,f+'-'+s+'.gif'))}}))
const p=await b.newPage({viewport:{width:152,height:128}})
for(const f of Object.keys(F.llano)){await p.setContent(`<body style="margin:0;background:#fff"><svg style="position:absolute;left:14px;top:13px" width="124" height="102" viewBox="35 40 190 156">${F.llano[f]}</svg>`);await p.screenshot({path:path.join(TMP,'m.png')});await run(['-i',path.join(TMP,'m.png'),'-vf','split[a][b];[a]palettegen=max_colors=32[p];[b][p]paletteuse=dither=none',path.join(OUT,f+'.png')])}
await b.close();const s=fs.readdirSync(OUT).map(f=>[f,fs.statSync(path.join(OUT,f)).size]).sort((a,b)=>b[1]-a[1]);console.log(s.length,Math.round(s.reduce((a,x)=>a+x[1],0)/1024)+' KB',s.slice(0,4))})().catch(e=>{console.error(e);process.exit(1)})
