import type { JSONContent } from '@tiptap/core';
export interface Family {id:string;code:string;name:string;description:string;sort_order:number}
export interface Grade extends Family {family_id:string;example_count?:number;supplier_count?:number}
export interface AttributeGroup {id:string;name:string;values:{id:string;name:string}[]}
export interface Example {supplier_id?:string|null;supplier_name?:string|null;thumbnail_url?:string|null;thumbnail_caption?:string;attribute_value_ids?:string[];attribute_labels?:string[];id:string;grade_id:string;title:string;description:string;identification_confidence:string;identification_evidence?:string;identification_notes?:string;purchasing_notes?:string;selling_notes?:string;quality_notes?:string}
export interface Knowledge {id:string;name:string;content:JSONContent}
export interface Observation {id:string;name:string;category:string;unit:string;observation:{value:string|number|string[]|{min:number;max:number};source_type:string;source_reference:string;notes:string}}
export interface Media {embed_provider?:'youtube'|'vimeo'|null;id:string;media_type:'image'|'video';caption:string;is_primary:boolean;signed_url:string|null}
export interface Home {attribute_groups:AttributeGroup[];families:Family[];grades:Grade[];examples:Example[]}
export interface FamilyDetail {family:Family;grades:Grade[];knowledge:Knowledge[]}
export interface GradeDetail {attribute_groups:AttributeGroup[];family:Family;grade:Grade;knowledge:Knowledge[];observations:Observation[];examples:Example[]}
export interface ExampleDetail {family:Family;grade:Grade;example:Example;attributes:{id:string;name:string;values:{id:string;name:string}[]}[];media:Media[];observations:Observation[]}
