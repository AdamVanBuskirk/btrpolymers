import { salesRequest } from '../../core/api/salesApi';
import type {Home,FamilyDetail,GradeDetail,ExampleDetail} from './libraryTypes';
export const libraryApi={home:()=>salesRequest<Home>('/materials'),family:(id:string)=>salesRequest<FamilyDetail>(`/materials/families/${encodeURIComponent(id)}`),grade:(id:string)=>salesRequest<GradeDetail>(`/materials/grades/${encodeURIComponent(id)}`),example:(id:string)=>salesRequest<ExampleDetail>(`/materials/examples/${encodeURIComponent(id)}`)};
