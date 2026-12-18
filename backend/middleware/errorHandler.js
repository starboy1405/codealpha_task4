function errorHandler(err, _req, res, _next) {
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'File exceeds the maximum allowed size (25MB).' });
  }
  if (err && err.message && err.message.includes('not permitted')) {
    return res.status(400).json({ error: err.message });
  }
  if (err && err.message && err.message.includes('Unsupported file format')) {
    return res.status(400).json({ error: err.message });
  }

  console.error('[CircleNet Error]', err);
  const status = err.status || 500;
  res.status(status).json({
    error: status === 500 ? 'An internal server error occurred.' : err.message
  });
}

module.exports = errorHandler;
