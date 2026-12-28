/**
 * A QR code for one short link, without a package: version 4, error level L, bytes, one mask.
 * shortcut: at most 78 bytes and always mask 0, enough for a WhatsApp link; use a library when longer text is needed.
 */
const SIZE=33,DATA=80,EC=20;
const EXP=new Uint8Array(510),LOG=new Uint8Array(256);
for(let i=0,x=1;i<255;i++){EXP[i]=EXP[i+255]=x;LOG[x]=i;x<<=1;if(x&256)x^=0x11d}
const times=(a:number,b:number)=>a&&b?EXP[LOG[a]+LOG[b]]:0;

/** The 20 correction bytes of the message (Reed-Solomon over GF(256)). */
function correction(data:readonly number[]):number[]{
  let poly=[1];
  for(let i=0;i<EC;i++){const next=[...poly,0];poly.forEach((value,at)=>{next[at+1]^=times(value,EXP[i])});poly=next}
  const rest=[...data,...Array<number>(EC).fill(0)];
  for(let i=0;i<data.length;i++){const lead=rest[i];if(lead)poly.forEach((value,at)=>{rest[i+at]^=times(value,lead)})}
  return rest.slice(data.length);
}

/** Rows of dark (true) and light modules, without the white border. */
export function qrModules(text:string):boolean[][]{
  const bytes=[...new TextEncoder().encode(text)];
  if(bytes.length>DATA-2)throw new RangeError('QR_TOO_LONG');
  const bits=[4,...[bytes.length>>4,bytes.length&15],...bytes.flatMap(byte=>[byte>>4,byte&15]),0];
  const data:number[]=[];
  for(let i=0;i<bits.length;i+=2)data.push(bits[i]<<4|(bits[i+1]??0));
  for(let pad=0xec;data.length<DATA;pad^=0xec^0x11)data.push(pad);
  const words=[...data,...correction(data)];

  const grid:(boolean|null)[][]=Array.from({length:SIZE},()=>Array<boolean|null>(SIZE).fill(null));
  const square=(row:number,col:number,reach:number,dark:(ring:number)=>boolean)=>{
    for(let y=-reach;y<=reach;y++)for(let x=-reach;x<=reach;x++)if(grid[row+y]?.[col+x]!==undefined)grid[row+y][col+x]=dark(Math.max(Math.abs(x),Math.abs(y)));
  };
  for(const [row,col] of [[3,3],[3,SIZE-4],[SIZE-4,3]])square(row,col,4,ring=>ring!==2&&ring!==4);
  square(26,26,2,ring=>ring!==1);
  for(let i=8;i<SIZE-8;i++)grid[6][i]=grid[i][6]=i%2===0;
  // Level L with mask 0, and the one module that is always dark.
  const format=0b111011111000100;
  for(let i=0;i<15;i++){
    const on=(format>>i&1)===1;
    grid[i<6?i:i<8?i+1:SIZE-15+i][8]=on;
    grid[8][i<8?SIZE-1-i:i===8?7:14-i]=on;
  }
  grid[SIZE-8][8]=true;

  let at=0;
  for(let right=SIZE-1,up=true;right>0;right-=2,up=!up){
    if(right===6)right--;
    for(let step=0;step<SIZE;step++){
      const row=up?SIZE-1-step:step;
      for(const col of [right,right-1]){
        if(grid[row][col]!==null)continue;
        const bit=at<words.length*8&&(words[at>>3]>>(7-(at&7))&1)===1;at++;
        grid[row][col]=bit!==((row+col)%2===0);
      }
    }
  }
  return grid as boolean[][];
}
/** The dark modules as one SVG path, one unit each, inside a white border of four. */
export const QR_BOX=SIZE+8;
export const qrPath=(text:string):string=>qrModules(text).flatMap((row,y)=>row.map((dark,x)=>dark?`M${x+4} ${y+4}h1v1h-1z`:'')).join('');
