import { MaterialInput } from './materialsTypes';
export interface AttributeGroupInput extends MaterialInput { selection_type: 'single' | 'multiple'; }
export interface AttributeValueInput extends MaterialInput { attribute_group_id: string; }
export interface AttributeGroup extends AttributeGroupInput { id: string; created_at: string; updated_at: string; }
export interface AttributeValue extends AttributeValueInput { id: string; created_at: string; updated_at: string; }
