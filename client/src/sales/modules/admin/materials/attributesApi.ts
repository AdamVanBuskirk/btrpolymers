import { salesRequest } from '../../../core/api/salesApi';
import { AttributeGroup, AttributeGroupInput, AttributeValue, AttributeValueInput } from './attributeTypes';
const base = '/admin/materials';
function resource<T, I>(path: string) {
  return {
    list: () => salesRequest<T[]>(`${base}/${path}`),
    create: (input: I) => salesRequest<T>(`${base}/${path}`, { method: 'POST', body: JSON.stringify(input) }),
    update: (id: string, input: I) => salesRequest<T>(`${base}/${path}/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),
  };
}
export const attributesApi = {
  groups: resource<AttributeGroup, AttributeGroupInput>('attribute-groups'),
  values: resource<AttributeValue, AttributeValueInput>('attribute-values'),
};
