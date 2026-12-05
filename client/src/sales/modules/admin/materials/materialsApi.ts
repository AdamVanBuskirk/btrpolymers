
import {
  salesRequest,
} from '../../../core/api/salesApi';

import {
  MaterialFamily,
  MaterialFamilyInput,
  MaterialGrade,
  MaterialGradeInput,
} from './materialsTypes';

const basePath = '/admin/materials';

export const materialsApi = {

  families: {

    list: () =>
      salesRequest<MaterialFamily[]>(
        `${basePath}/families`
      ),

    create: (input: MaterialFamilyInput) =>
      salesRequest<MaterialFamily>(
        `${basePath}/families`,
        {
          method: 'POST',
          body: JSON.stringify(input),
        }
      ),

    update: (
      id: string,
      input: MaterialFamilyInput
    ) =>
      salesRequest<MaterialFamily>(
        `${basePath}/families/${id}`,
        {
          method: 'PATCH',
          body: JSON.stringify(input),
        }
      ),

  },

  grades: {

    list: (familyId?: string) =>
      salesRequest<MaterialGrade[]>(
        familyId
          ? `${basePath}/grades?family_id=${encodeURIComponent(familyId)}`
          : `${basePath}/grades`
      ),

    create: (input: MaterialGradeInput) =>
      salesRequest<MaterialGrade>(
        `${basePath}/grades`,
        {
          method: 'POST',
          body: JSON.stringify(input),
        }
      ),

    update: (
      id: string,
      input: MaterialGradeInput
    ) =>
      salesRequest<MaterialGrade>(
        `${basePath}/grades/${id}`,
        {
          method: 'PATCH',
          body: JSON.stringify(input),
        }
      ),

  },

};
