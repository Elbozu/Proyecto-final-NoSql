import * as contactService from '../services/contact.service.js';

export async function listContacts(req, res, next) {
  try {
    const result = await contactService.listContacts(req.validatedQuery);
    res.set('X-Cache', result.cacheStatus);
    return res.status(200).json({
      success: true,
      cache: result.cacheStatus,
      pagination: result.pagination,
      data: result.data
    });
  } catch (err) {
    return next(err);
  }
}

export async function getContactById(req, res, next) {
  try {
    const result = await contactService.getContactById(req.validatedParams.id);
    res.set('X-Cache', result.cacheStatus);
    return res.status(200).json({
      success: true,
      cache: result.cacheStatus,
      data: result.data
    });
  } catch (err) {
    return next(err);
  }
}

export async function createContact(req, res, next) {
  try {
    const contact = await contactService.createContact(req.validatedBody);
    return res.status(201).json({
      success: true,
      message: 'Contacto creado exitosamente',
      data: contact
    });
  } catch (err) {
    return next(err);
  }
}

export async function replaceContact(req, res, next) {
  try {
    const contact = await contactService.updateContact(
      req.validatedParams.id,
      req.validatedBody,
      { replace: true }
    );
    return res.status(200).json({
      success: true,
      message: 'Contacto reemplazado exitosamente',
      data: contact
    });
  } catch (err) {
    return next(err);
  }
}

export async function patchContact(req, res, next) {
  try {
    const contact = await contactService.updateContact(
      req.validatedParams.id,
      req.validatedBody,
      { replace: false }
    );
    return res.status(200).json({
      success: true,
      message: 'Contacto actualizado exitosamente',
      data: contact
    });
  } catch (err) {
    return next(err);
  }
}

export async function toggleFavorite(req, res, next) {
  try {
    const contact = await contactService.toggleFavorite(req.validatedParams.id);
    return res.status(200).json({
      success: true,
      message: 'Estado de favorito actualizado',
      data: contact
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteContact(req, res, next) {
  try {
    const contact = await contactService.deleteContact(req.validatedParams.id);
    return res.status(200).json({
      success: true,
      message: 'Contacto eliminado exitosamente',
      data: contact
    });
  } catch (err) {
    return next(err);
  }
}

export async function getStatsByCategory(_req, res, next) {
  try {
    const result = await contactService.getStatsByCategory();
    res.set('X-Cache', result.cacheStatus);
    return res.status(200).json({
      success: true,
      cache: result.cacheStatus,
      data: result.data
    });
  } catch (err) {
    return next(err);
  }
}

export async function getTopTags(req, res, next) {
  try {
    const limit = req.query.limit ? Number.parseInt(req.query.limit, 10) : 10;
    const result = await contactService.getTopTags(limit);
    res.set('X-Cache', result.cacheStatus);
    return res.status(200).json({
      success: true,
      cache: result.cacheStatus,
      data: result.data
    });
  } catch (err) {
    return next(err);
  }
}

export async function getSummaryStats(_req, res, next) {
  try {
    const result = await contactService.getSummaryStats();
    res.set('X-Cache', result.cacheStatus);
    return res.status(200).json({
      success: true,
      cache: result.cacheStatus,
      data: result.data
    });
  } catch (err) {
    return next(err);
  }
}
