import type {CommercialAccess} from '../../core/auth/CommercialAccessProvider';
export type WorkspaceView='prospecting'|'pipeline'|'knowledge';
export type WorkScope='mine'|'team';
export type QueueKind='target'|'opportunity';
export function workspaceViews(access:CommercialAccess|null):WorkspaceView[]{
 const views:WorkspaceView[]=[];
 if(access&&(access.can_work_prospects||access.can_view_prospect_team))views.push('prospecting');
 if(access?.can_view_targets)views.push('pipeline');
 views.push('knowledge');return views;
}
export function chooseWorkspace(access:CommercialAccess|null,requested:string|null):WorkspaceView{
 const views=workspaceViews(access);
 if(requested&&views.includes(requested as WorkspaceView))return requested as WorkspaceView;
 if(access?.can_work_prospects)return 'prospecting';
 if(access?.can_view_targets)return 'pipeline';
 return views[0];
}
export function workspaceScopes(access:CommercialAccess,view:'prospecting'|'pipeline'):{mine:boolean;team:boolean}{
 return view==='prospecting'?{mine:access.can_work_prospects,team:access.can_view_prospect_team}:{mine:access.can_view_targets&&access.roles.includes('ae'),team:access.can_view_targets&&access.can_manage_handoffs};
}
export function chooseWorkspaceScope(access:CommercialAccess,view:'prospecting'|'pipeline',requested:string|null):WorkScope{
 const allowed=workspaceScopes(access,view);
 if(requested==='team'&&allowed.team)return 'team';
 if(requested==='mine'&&allowed.mine)return 'mine';
 return allowed.mine?'mine':allowed.team?'team':'mine';
}
export function aeQueueScope(access:CommercialAccess|null,params:URLSearchParams):WorkScope{
 if(!access?.can_manage_handoffs)return 'mine';
 const s=params.get('scope');
 if(s==='team'||!access.roles.includes('ae'))return 'team';
 return 'mine';
}
const choice=(value:string|null,options:string[],fallback:string)=>value&&options.includes(value)?value:fallback;
export function queueParams(kind:QueueKind,scope:WorkScope,params:URLSearchParams):URLSearchParams{
 const status=choice(params.get('status'),kind==='target'?['open','qualified','closed','all']:['open','won','ongoing','lost','all'],'open');
 const due=choice(params.get('due'),['all','overdue','today','upcoming','none','review_due'],'all');
 const q=(params.get('q')||'').slice(0,200);
 const page=Math.max(1,Math.min(100000,Math.floor(Number(params.get('page'))||1)));
 const values:Record<string,string>={scope,status:due==='review_due'?(kind==='target'?'closed':'lost'):status,due,q,page:String(page),page_size:'30'};
 if(kind==='opportunity')values.need=choice(params.get('need'),['all','counterparty','requirements','overdue_requirements','no_advance'],'all');
 return new URLSearchParams(values);
}
export const queueRoot=(kind:QueueKind)=>kind==='target'?'/sales/targets':'/sales/opportunities';
export function queueReturn(kind:QueueKind,scope:WorkScope,params:URLSearchParams){return queueRoot(kind)+'?'+queueParams(kind,scope,params).toString();}
export function queueDetail(kind:QueueKind,id:string,scope:WorkScope,params:URLSearchParams){return queueRoot(kind)+(kind==='target'?'/work/':'/')+encodeURIComponent(id)+'?'+queueParams(kind,scope,params).toString();}
export function queueLink(kind:QueueKind,scope:WorkScope,values:Record<string,string>={}){return queueReturn(kind,scope,new URLSearchParams(values));}
export function wantRowOpen(target:EventTarget|null,selection:string):boolean{
 if(selection||!target||typeof (target as Element).closest!=='function')return false;
 return !(target as Element).closest('a, button, input, select, textarea, label, [role="button"], [role="link"], [contenteditable="true"]');
}
