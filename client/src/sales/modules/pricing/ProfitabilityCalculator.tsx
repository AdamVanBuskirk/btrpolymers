import React, {useState} from 'react';

export interface CalculatorSeed {name:string; buy:string; sell:string; basis:string}
const initial={weight:'40000',buy:'',sell:'',inbound:'0',outbound:'0',handling:'0',other:'0',target:''};
type Field=keyof typeof initial;
const money=(n:number)=>n.toLocaleString('en-US',{style:'currency',currency:'USD'});
const perLb=(n:number)=>`${n<0?'-':''}$${Math.abs(n).toLocaleString('en-US',{maximumFractionDigits:3,minimumFractionDigits:2})}/lb`;
const numeric=(s:string)=>s.trim()!==''&&Number.isFinite(Number(s));
export default function ProfitabilityCalculator({seed}:{seed:CalculatorSeed|null}){
 const [v,setV]=useState(()=>({...initial,buy:seed?.buy||'',sell:seed?.sell||''}));
 const [freightBasis,setFreightBasis]=useState<'load'|'lb'>('load');
 const [mode,setMode]=useState<'actual'|'target'>('actual');
 const [solve,setSolve]=useState<'buy'|'sell'>('buy');
 const [targetBasis,setTargetBasis]=useState<'lb'|'percent'>('lb');
 const w=Number(v.weight), weightValid=numeric(v.weight)&&w>0;
 const changeFreightBasis=(next:'load'|'lb')=>{
  if(next===freightBasis||!weightValid)return;
  const factor=next==='lb'?1/w:w;
  const convert=(s:string)=>s.trim()===''?'':String(Number((Number(s)*factor).toPrecision(15)));
  setV(old=>({...old,inbound:convert(old.inbound),outbound:convert(old.outbound)}));setFreightBasis(next);
 };
 const target=Number(v.target), isTarget=mode==='target', percent=targetBasis==='percent', margin=target/100;
 const inbound=Number(v.inbound)*(freightBasis==='lb'?w:1),outbound=Number(v.outbound)*(freightBasis==='lb'?w:1);
 const freight=inbound+outbound,handling=Number(v.handling),other=Number(v.other),extra=freight+handling+other,extraPerLb=extra/w;
 const knownBuy=Number(v.buy),knownSell=Number(v.sell);
 const buy=isTarget&&solve==='buy'?(percent?knownSell*(1-margin)-extraPerLb:knownSell-extraPerLb-target):knownBuy;
 const sell=isTarget&&solve==='sell'?(percent?(knownBuy+extraPerLb)/(1-margin):knownBuy+extraPerLb+target):knownSell;
 const revenue=w*sell,purchase=w*buy,cost=purchase+extra,profit=revenue-cost;
 const valid=weightValid&&(['inbound','outbound','handling','other'] as Field[]).every(k=>numeric(v[k])&&Number(v[k])>=0)&&(!isTarget||solve==='sell'?numeric(v.buy):true)&&(!isTarget||solve==='buy'?numeric(v.sell):true)&&(!isTarget||(numeric(v.target)&&target>=0&&(!percent||(target<100&&revenue>0))))&&[buy,sell,revenue,purchase,cost,profit,extraPerLb].every(Number.isFinite);
 const input=(key:Field,label:string,signed=false)=><label>{label}<input type="number" step="any" min={signed?undefined:0} value={v[key]} onChange={e=>setV(old=>({...old,[key]:e.target.value}))}/></label>;
 const row=(label:string,value:string,total=false)=><React.Fragment key={label}><dt style={total?{borderTop:'1px solid #d8e0e8',paddingTop:10,fontWeight:700}:undefined}>{label}</dt><dd style={total?{borderTop:'1px solid #d8e0e8',paddingTop:10,fontWeight:700}:undefined}>{value}</dd></React.Fragment>;
 const section=(label:string)=><dt style={{gridColumn:'1 / -1',fontWeight:700,color:'#64748b',fontSize:12,textTransform:'uppercase',letterSpacing:'.04em',marginTop:8}}>{label}</dt>;
 return <section className="ml-panel pl-calculator" id="profitability-calculator">
 <div className="pl-calc-heading"><h2>Load Profitability Calculator</h2><button type="button" onClick={()=>{setV({...initial});setFreightBasis('load');setMode('actual');setSolve('buy');setTargetBasis('lb');}}>Reset inputs</button></div>
 {seed&&<p className="pl-note">Selected profile: {seed.name}. Guidance basis: {seed.basis}. Midpoint estimates were prefilled where available; confirm actual terms before quoting.</p>}
 <div className="ml-filters" style={{marginBottom:12}}><label>Calculator mode<select value={mode} onChange={e=>setMode(e.target.value==='target'?'target':'actual')}><option value="actual">Calculate profitability</option><option value="target">Target profitability</option></select></label></div>
 <p className="pl-note">{isTarget?'Choose which price to solve for, enter the other price and your desired gross profit. The calculated price is not an input.':'Enter both buy and sell prices to calculate estimated gross profit and margin.'} Prices are in $/lb (0.05 means five cents). Include only costs BTR pays that are not already included in the prices.</p>
 <div className="pl-calc-layout"><div className="ml-filters pl-calc-inputs">
 {isTarget&&<><label style={{gridColumn:'1 / -1'}}>Solve for<select value={solve} onChange={e=>setSolve(e.target.value==='sell'?'sell':'buy')}><option value="buy">Maximum supplier purchase price</option><option value="sell">Minimum customer selling price</option></select></label><label>Target type<select value={targetBasis} onChange={e=>{setTargetBasis(e.target.value==='percent'?'percent':'lb');setV(old=>({...old,target:''}));}}><option value="lb">Gross profit ($/lb)</option><option value="percent">Gross margin (%)</option></select></label>{input('target',percent?'Target gross margin (%)':'Target gross profit ($/lb)')}</>}
 {input('weight','Load weight (lb)')}
 {(!isTarget||solve==='sell')&&input('buy','Supplier purchase price ($/lb)',true)}
 {(!isTarget||solve==='buy')&&input('sell','Customer selling price ($/lb)',true)}
 <label style={{gridColumn:'1 / -1'}}>Freight pricing basis<select value={freightBasis} disabled={!weightValid} onChange={e=>changeFreightBasis(e.target.value==='lb'?'lb':'load')}><option value="load">$ per load</option><option value="lb">$ per lb</option></select></label>
 {input('inbound',`Inbound / direct freight (${freightBasis==='lb'?'$/lb':'$/load'})`)}{input('outbound',`Outbound freight (${freightBasis==='lb'?'$/lb':'$/load'})`)}
 {input('handling','Handling / processing ($/load)')}{input('other','Other direct costs ($/load)')}
 </div><div className="pl-calc-results" aria-live="polite">{valid?<>
 <div className={`pl-profit ${!isTarget&&profit<0?'pl-loss':''}`}><small>{isTarget?(solve==='buy'?'Maximum supplier purchase price':'Minimum customer selling price'):'Estimated gross profit per load'}</small><strong>{isTarget?perLb(solve==='buy'?buy:sell):money(profit)}</strong><span>{isTarget?`${money(profit)} gross profit per load`:perLb(profit/w)}</span></div>
 <dl>{section('Revenue')}{row('Sales revenue',money(revenue),true)}
 {section('Direct costs')}{row('Material purchase cost',money(purchase))}{row('Inbound / direct freight',money(inbound))}{row('Outbound freight',money(outbound))}{row('Total freight',money(freight))}{row('Freight per pound',perLb(freight/w))}{row('Handling / processing',money(handling))}{row('Other direct costs',money(other))}{row('Total direct cost',money(cost),true)}
 {section('Profitability')}{row('Gross profit per load',money(profit),true)}{row('Gross profit per pound',perLb(profit/w))}{row('Gross margin',revenue>0?`${(profit/revenue*100).toFixed(2)}%`:'N/A')}
 {section('Pricing reference')}{row('Supplier purchase price',perLb(buy))}{row('Customer selling price',perLb(sell))}{row('Break-even sell price',perLb(buy+extraPerLb))}</dl>
 </>:<p>Enter a positive load weight, the required price(s), and nonnegative direct costs. {isTarget&&'Enter a nonnegative target. Percentage targets must be below 100% and produce positive sales revenue.'}</p>}</div></div>
 <p className="pl-note">For direct shipments use one freight field; for warehouse shipments enter both legs as applicable. Freight subtotals are informational and counted only once. Gross margin is gross profit divided by sales revenue. Assumes equal purchased and sold weight, no yield loss, and excludes overhead and taxes. Estimates are not saved.</p></section>;
}
