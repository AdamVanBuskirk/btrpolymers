import React from 'react';
import MaterialFamilyForm, { MaterialFormProps } from './MaterialFamilyForm';
export default function MaterialGradeForm(props: Omit<MaterialFormProps, 'grade'>) {
  return <MaterialFamilyForm {...props} grade />;
}
