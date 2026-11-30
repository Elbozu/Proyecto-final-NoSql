import { AppError } from '../utils/AppError.js';

/**
 * Validates request body, params, and/or query against Zod schemas.
 */
export function validate({ body, params, query } = {}) {
  return (req, _res, next) => {
    try {
      if (params) {
        const result = params.safeParse(req.params);
        if (!result.success) {
          return next(
            new AppError('Parámetros de ruta inválidos', 400, formatZodErrors(result.error))
          );
        }
        req.validatedParams = result.data;
      }

      if (query) {
        const result = query.safeParse(req.query);
        if (!result.success) {
          return next(
            new AppError('Parámetros de consulta inválidos', 400, formatZodErrors(result.error))
          );
        }
        req.validatedQuery = result.data;
      }

      if (body) {
        const result = body.safeParse(req.body);
        if (!result.success) {
          return next(
            new AppError('Datos de entrada inválidos', 400, formatZodErrors(result.error))
          );
        }
        req.validatedBody = result.data;
      }

      return next();
    } catch (err) {
      return next(err);
    }
  };
}

function formatZodErrors(zodError) {
  return zodError.issues.map((issue) => ({
    field: issue.path.join('.') || 'body',
    message: issue.message
  }));
}
