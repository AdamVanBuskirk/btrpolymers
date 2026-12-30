import React from 'react';
import {History} from 'lucide-react';
import './legacy-pipeline-snapshot.scss';
type Cell={header:string;value:string};
export interface LegacyPipelineSnapshotData{
 source_kind:string;source_worksheet:string;source_filename:string;source_record:number;snapshot_on:string;imported_at:string;
 reviewed_settings:Record<string,unknown>;legacy_values:Record<string,string>;raw_cells:Cell[];reviewer_note:string;
 bdr_evidence:{worksheet:string;filename:string;record:number;kind:string;raw:Cell[]}[];
}
const labels:Record<string,string>={prospector:'Legacy prospector',stage:'Source stage',grade:'Grade',type:'Type',contact:'Contact',material:'Material',volume:'Monthly volume (raw)',buy:'Buy price (raw)',freight:'Freight / WH (raw)',sell:'Sell price (raw)',probability_60_day:'60-day probability (raw)',date_created:'Created',date_won:'Date won (source)',first_load:'First load (source)',latest_load:'Most recent load (source)',date_lost:'Date lost',last_advance:'Last advance',last_advance_date:'Last advance date',last_contact:'Last contact',next_contact:'Next contact',desired_advance:'Desired next advance',notes:'Original notes'};
const states:Record<string,string>={ae_targets:'Target',open:'Open',won:'Won',ongoing:'Ongoing',lost:'Lost'};
const Raw=({cells}:{cells:Cell[]})=><dl className="legacy-pipeline-values">{cells.filter(x=>x.value.trim()).map((x,i)=><React.Fragment key={i}><dt>{x.header}</dt><dd>{x.value}</dd></React.Fragment>)}</dl>;
export default function LegacyPipelineSnapshot({snapshot:s}:{snapshot:LegacyPipelineSnapshotData}){
 const created=s.reviewed_settings.date_created;
 return <section className="commercial-panel legacy-pipeline-snapshot">
  <div className="commercial-section-heading"><h2><History size={17}/> Legacy pipeline history</h2><span className="legacy-pipeline-badge">Read-only</span></div>
  <p className="commercial-muted">{s.source_worksheet} · CSV record {s.source_record} · {states[s.source_kind]||s.source_kind} as of {s.snapshot_on}</p>
  <p className="commercial-muted">Imported historical context is not new creation, win or activity credit. Date-only source milestones use noon Eastern internally for aging; the original time is unknown. {created?'Pipeline creation date comes from the reviewed source.':'Original creation date unavailable; pipeline age starts at import.'}</p>
  <details><summary>Review source history &amp; migration settings</summary>
   <dl className="legacy-pipeline-values">{Object.keys(labels).filter(k=>!!s.legacy_values[k]).map(k=><React.Fragment key={k}><dt>{labels[k]}</dt><dd>{s.legacy_values[k]}</dd></React.Fragment>)}{s.reviewer_note&&<><dt>Reviewer note</dt><dd>{s.reviewer_note}</dd></>}</dl>
   <p className="commercial-muted">{s.source_filename} · Imported {new Date(s.imported_at).toLocaleDateString('en-US',{timeZone:'America/New_York'})}</p>
   <details><summary>All source cells</summary><Raw cells={s.raw_cells}/></details>
   {!!s.bdr_evidence.length&&<><h3>Reviewed BDR handoff evidence ({s.bdr_evidence.length})</h3><p className="commercial-muted">Evidence only; no historical handoff or KPI event was created.</p>{s.bdr_evidence.map((e,i)=><details key={i}><summary>{e.worksheet} · CSV {e.record}</summary><Raw cells={e.raw}/></details>)}</>}
  </details>
 </section>;
}
