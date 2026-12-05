
export interface MaterialInput {
  code: string;
  name: string;
  description: string;
  sort_order: number;
  is_active: boolean;
}

export interface MaterialFamilyInput
  extends MaterialInput {}

export interface MaterialGradeInput
  extends MaterialInput {
  family_id: string;
}

export interface MaterialFamily
  extends MaterialFamilyInput {
  id: string;
  created_at: string;
  updated_at: string;
}

export interface MaterialGrade
  extends MaterialGradeInput {
  id: string;
  created_at: string;
  updated_at: string;
}

export type MaterialStatusFilter =
  | 'all'
  | 'active'
  | 'inactive';

export type MaterialAdminTab =
  | 'families'
  | 'grades';
