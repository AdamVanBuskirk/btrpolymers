import { Router, Response } from 'express';

import {
  salesDb,
} from '../middleware/salesAuth';

import salesMaterialAttributesRouter
  from './salesMaterialAttributes';

import salesMaterialKnowledgeRouter 
  from './salesMaterialKnowledge';

import salesMaterialExamplesRouter 
  from './salesMaterialExamples';

import salesMaterialMediaRouter 
  from './salesMaterialMedia';

import salesMaterialIdentificationRouter 
  from './salesMaterialIdentification';

import suppliersRouter from './salesSuppliers';
const router = Router();
router.use('/suppliers', suppliersRouter);

const familyTable = 'sales_material_families';
const gradeTable = 'sales_material_grades';

const materialFields =
  'id,code,name,description,sort_order,is_active,created_at,updated_at';

const gradeFields =
  `family_id,${materialFields}`;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;


// =====================================================
// Types
// =====================================================

interface MaterialInput {
  code: string;
  name: string;
  description: string;
  sort_order: number;
  is_active: boolean;
}

interface GradeInput extends MaterialInput {
  family_id: string;
}

interface DatabaseError {
  code?: string;
  message?: string;
}


// =====================================================
// Validation
// =====================================================

function parseMaterialInput(
  body: unknown
): MaterialInput | null {

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body)
  ) {
    return null;
  }

  const {
    code,
    name,
    description,
    sort_order,
    is_active,
  } = body as Record<string, unknown>;

  if (
    typeof code !== 'string' ||
    typeof name !== 'string' ||
    typeof description !== 'string' ||
    typeof sort_order !== 'number' ||
    typeof is_active !== 'boolean'
  ) {
    return null;
  }

  const normalizedCode =
    code.trim().toUpperCase();

  const normalizedName =
    name.trim();

  const normalizedDescription =
    description.trim();

  if (
    normalizedCode.length < 1 ||
    normalizedCode.length > 30 ||
    normalizedName.length < 1 ||
    normalizedName.length > 150 ||
    normalizedDescription.length > 10000 ||
    !Number.isInteger(sort_order) ||
    sort_order < 0 ||
    sort_order > 2147483647
  ) {
    return null;
  }

  return {
    code: normalizedCode,
    name: normalizedName,
    description: normalizedDescription,
    sort_order,
    is_active,
  };
}


function parseGradeInput(
  body: unknown
): GradeInput | null {

  const material = parseMaterialInput(body);

  if (!material) {
    return null;
  }

  const { family_id } =
    body as Record<string, unknown>;

  if (
    typeof family_id !== 'string' ||
    !uuidPattern.test(family_id)
  ) {
    return null;
  }

  return {
    ...material,
    family_id,
  };
}


// =====================================================
// Error Handling
// =====================================================

function serverError(
  res: Response,
  error?: unknown
) {
  console.error('Sales Materials API error:', error);

  return res.status(500).json({
    message: 'Unable to complete material request.',
  });
}


function databaseError(
  res: Response,
  error: DatabaseError
) {

  if (error.code === '23505') {
    return res.status(409).json({
      message:
        'A material with this code already exists.',
    });
  }

  if (error.code === '23503') {
    return res.status(400).json({
      message:
        'The selected resin family does not exist.',
    });
  }

  if (
    error.code === '23514' ||
    error.code === '23502' ||
    error.code === '22003'
  ) {
    return res.status(400).json({
      message: 'Invalid material information.',
    });
  }

  return serverError(res, error);
}


// =====================================================
// RESIN FAMILIES
// =====================================================


// List all resin families.

router.get('/families', async (_req, res) => {

  try {

    const { data, error } = await salesDb
      .from(familyTable)
      .select(materialFields)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true })
      .order('id', { ascending: true });

    if (error) {
      return databaseError(res, error);
    }

    return res.json(data || []);

  } catch (error) {

    return serverError(res, error);

  }

});


// Create a resin family.

router.post('/families', async (req, res) => {

  try {

    const input =
      parseMaterialInput(req.body);

    if (!input) {
      return res.status(400).json({
        message: 'Invalid resin family information.',
      });
    }

    const { data, error } = await salesDb
      .from(familyTable)
      .insert(input)
      .select(materialFields)
      .single();

    if (error) {
      return databaseError(res, error);
    }

    return res.status(201).json(data);

  } catch (error) {

    return serverError(res, error);

  }

});


// Update a resin family.

router.patch('/families/:id', async (req, res) => {

  try {

    const { id } = req.params;

    if (!uuidPattern.test(id)) {
      return res.status(400).json({
        message: 'Invalid resin family ID.',
      });
    }

    const input =
      parseMaterialInput(req.body);

    if (!input) {
      return res.status(400).json({
        message: 'Invalid resin family information.',
      });
    }

    const { data, error } = await salesDb
      .from(familyTable)
      .update(input)
      .eq('id', id)
      .select(materialFields)
      .maybeSingle();

    if (error) {
      return databaseError(res, error);
    }

    if (!data) {
      return res.status(404).json({
        message: 'Resin family not found.',
      });
    }

    return res.json(data);

  } catch (error) {

    return serverError(res, error);

  }

});


// =====================================================
// MATERIAL GRADES
// =====================================================


// List all material grades.
// Optionally filter by resin family.

router.get('/grades', async (req, res) => {

  try {

    const { family_id } = req.query;

    if (
      family_id !== undefined &&
      (
        typeof family_id !== 'string' ||
        !uuidPattern.test(family_id)
      )
    ) {
      return res.status(400).json({
        message: 'Invalid resin family ID.',
      });
    }

    let query = salesDb
      .from(gradeTable)
      .select(gradeFields)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true })
      .order('id', { ascending: true });

    if (typeof family_id === 'string') {
      query = query.eq('family_id', family_id);
    }

    const { data, error } = await query;

    if (error) {
      return databaseError(res, error);
    }

    return res.json(data || []);

  } catch (error) {

    return serverError(res, error);

  }

});


// Create a material grade.

router.post('/grades', async (req, res) => {

  try {

    const input =
      parseGradeInput(req.body);

    if (!input) {
      return res.status(400).json({
        message: 'Invalid material grade information.',
      });
    }

    const { data, error } = await salesDb
      .from(gradeTable)
      .insert(input)
      .select(gradeFields)
      .single();

    if (error) {
      return databaseError(res, error);
    }

    return res.status(201).json(data);

  } catch (error) {

    return serverError(res, error);

  }

});


// Update a material grade.

router.patch('/grades/:id', async (req, res) => {

  try {

    const { id } = req.params;

    if (!uuidPattern.test(id)) {
      return res.status(400).json({
        message: 'Invalid material grade ID.',
      });
    }

    const input =
      parseGradeInput(req.body);

    if (!input) {
      return res.status(400).json({
        message: 'Invalid material grade information.',
      });
    }

    const { data, error } = await salesDb
      .from(gradeTable)
      .update(input)
      .eq('id', id)
      .select(gradeFields)
      .maybeSingle();

    if (error) {
      return databaseError(res, error);
    }

    if (!data) {
      return res.status(404).json({
        message: 'Material grade not found.',
      });
    }

    return res.json(data);

  } catch (error) {

    return serverError(res, error);

  }

});

// Material Attribute Administration

router.use('/', salesMaterialAttributesRouter);
router.use('/', salesMaterialKnowledgeRouter);
router.use('/', salesMaterialExamplesRouter);
router.use('/', salesMaterialMediaRouter);
router.use('/', salesMaterialIdentificationRouter);

export default router;