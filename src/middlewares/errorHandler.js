import { AppError } from '../utils/AppError.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(`Ruta no encontrada: ${req.method} ${req.originalUrl}`, 404));
}

export function errorHandler(err, _req, res, _next) {
  // MongoDB duplicate key error (e.g., unique email)
  if (err?.code === 11000) {
    const duplicateFields = Object.keys(err.keyPattern || {});
    return res.status(409).json({
      success: false,
      error: {
        message: 'Ya existe un contacto registrado con ese correo electrónico',
        fields: duplicateFields
      }
    });
  }

  // Mongoose validation error
  if (err?.name === 'ValidationError') {
    const details = Object.values(err.errors).map((item) => ({
      field: item.path,
      message: item.message
    }));
    return res.status(400).json({
      success: false,
      error: {
        message: 'Error de validación en el modelo de datos',
        details
      }
    });
  }

  // Mongoose invalid ObjectId cast error
  if (err?.name === 'CastError') {
    return res.status(400).json({
      success: false,
      error: {
        message: `Valor inválido para el campo "${err.path}"`
      }
    });
  }

  // Malformed JSON payload
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: {
        message: 'JSON mal formado en el cuerpo de la petición'
      }
    });
  }

  const statusCode = err instanceof AppError ? err.statusCode : 500;
  const response = {
    success: false,
    error: {
      message: statusCode === 500 ? 'Error interno del servidor' : err.message
    }
  };

  if (err instanceof AppError && err.details) {
    response.error.details = err.details;
  }

  if (statusCode === 500) {
    console.error('[Unhandled Error]', err);
  }

  return res.status(statusCode).json(response);
}
