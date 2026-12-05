import type { JSONContent } from '@tiptap/core';
export type Scope = 'family' | 'grade';
export type KnowledgeStatus = 'draft' | 'published';
export interface SectionInput { code: string; name: string; description: string; applies_to: Scope | 'both'; sort_order: number; is_active: boolean; }
export interface KnowledgeSection extends SectionInput { id: string; created_at: string; updated_at: string; }
export interface ContentInput { section_id: string; family_id: string | null; grade_id: string | null; content: JSONContent; status: KnowledgeStatus; }
export interface KnowledgeContent extends ContentInput { id: string; created_at: string; updated_at: string; }
