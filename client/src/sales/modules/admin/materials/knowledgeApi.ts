import { salesRequest } from '../../../core/api/salesApi';
import { ContentInput, KnowledgeContent, KnowledgeSection, Scope, SectionInput } from './knowledgeTypes';
const base = '/admin/materials';
export const knowledgeApi = {
 sections: () => salesRequest<KnowledgeSection[]>(`${base}/knowledge-sections`),
 create: (input: SectionInput) => salesRequest<KnowledgeSection>(`${base}/knowledge-sections`, {method:'POST',body:JSON.stringify(input)}),
 update: (id: string,input: SectionInput) => salesRequest<KnowledgeSection>(`${base}/knowledge-sections/${id}`, {method:'PATCH',body:JSON.stringify(input)}),
 content: (scope: Scope,id: string) => salesRequest<KnowledgeContent[]>(`${base}/knowledge-content?${scope}_id=${encodeURIComponent(id)}`),
 save: (input: ContentInput) => salesRequest<KnowledgeContent>(`${base}/knowledge-content`, {method:'PUT',body:JSON.stringify(input)}),
};
