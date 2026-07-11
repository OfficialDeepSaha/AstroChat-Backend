/**
 * Centralised error handler — turns thrown / next(err) into JSON responses.
 */
export const notFound = (req, res) =>
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });

export const errorHandler = (err, req, res, _next) => {
  // Log full stack on server
  console.error('💥', err);

  // Postgres unique-violation
  if (err.code === '23505') {
    const detail = err.detail || '';
    if (detail.includes('email'))    return res.status(409).json({ error: 'Email already in use' });
    if (detail.includes('username')) return res.status(409).json({ error: 'Username already taken' });
    return res.status(409).json({ error: 'Duplicate value', detail });
  }
  if (err.code === '23503') return res.status(400).json({ error: 'Referenced record not found' });

  const status = err.status || err.statusCode || 500;
  return res.status(status).json({
    error: err.message || 'Internal server error',
  });
};

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
