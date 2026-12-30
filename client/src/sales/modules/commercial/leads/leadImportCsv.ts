export const importHeaders=['Assigned To Prospector?','Type','Source','Company','City','State','Phone','Email','Website','Plants','Estimated Materials','End Markets','Account Type','Regional Priority','Material Priority'];
export type ImportRow={row_number:number;cells:string[]};
export type ImportPlan={company_id:string|null;facility_id:string|null;account_id:string|null;industry:string|null;source_id:string};
export type ImportResult={row_number:number;status:'ready'|'review'|'imported';message:string;plan?:ImportPlan|null;priority?:string;industry?:string|null;country?:string;lead_id?:string|null};

/** RFC 4180-style CSV with CRLF, embedded quotes/newlines and optional BOM. */
export function parseLeadCsv(text:string):ImportRow[] {
  const input=text.replace(/^\uFEFF/,'');
  const records:string[][]=[];let record:string[]=[];let value='';let quoted=false;let closed=false;
  const field=()=>{record.push(value);value='';closed=false;};
  const line=()=>{field();records.push(record);record=[];if(records.length>5001)throw new Error('Maximum 5,000 CSV records per import.');};
  for(let i=0;i<input.length;i++){
    const c=input[i];
    if(quoted){
      if(c==='"'){if(input[i+1]==='"'){value+='"';i++;}else{quoted=false;closed=true;}}
      else value+=c;
    }else if(c===',')field();
    else if(c==='\r'||c==='\n'){if(c==='\r'&&input[i+1]==='\n')i++;line();}
    else if(c==='"'&&!value&&!closed)quoted=true;
    else if(closed||c==='"')throw new Error('Invalid CSV quotes in record '+(records.length+1)+'. Export the worksheet again.');
    else value+=c;
    if(value.length>10000)throw new Error('CSV cell exceeds 10,000 characters in record '+(records.length+1)+'.');
  }
  if(quoted)throw new Error('CSV contains an unclosed quoted field.');
  if(value||record.length||closed)line();
  const header=records.shift();
  if(!header)throw new Error('The CSV is empty.');
  const names=header.map(h=>h.trim().toLowerCase());
  const columns=importHeaders.map(h=>{
    const k=h.toLowerCase(),index=names.indexOf(k);
    if(index===-1)throw new Error('Missing CSV column: '+h+'. Export the Plastic News worksheet with its header row.');
    if(names.lastIndexOf(k)!==index)throw new Error('Duplicate CSV header: '+h+'.');
    return index;
  });
  const rows:ImportRow[]=[];
  records.forEach((r,i)=>{
    if(!r.some(x=>x.trim()))return;
    if(r.length!==header.length)throw new Error('Wrong column count in CSV record '+(i+2)+'. Export the worksheet again.');
    rows.push({row_number:i+2,cells:columns.map(j=>r[j])});
  });
  if(!rows.length)throw new Error('No data records were found.');
  return rows;
}
export function reviewCsv(rows:ImportRow[],results:ImportResult[]):string {
  // Escape spreadsheet formula starters in report cells.
  const csv=(s:string)=>'"'+(/^[\s]*[=+@-]/.test(s)?"'"+s:s).replace(/"/g,'""')+'"';
  const map=new Map(rows.map(r=>[r.row_number,r]));
  return [['CSV record','Status','Reason',...importHeaders].map(csv).join(','),
    ...results.filter(r=>r.status==='review').map(r=>[String(r.row_number),r.status,r.message,...(map.get(r.row_number)?.cells||[])].map(csv).join(','))].join('\r\n');
}
