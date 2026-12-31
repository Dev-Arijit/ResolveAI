export function notFound(_req, res) {
  res.status(404).json({ success: false, error: { message: 'Route not found' } })
}

export function handleError(error, _req, res, next) {
  if (res.headersSent) return next(error)
  const status = error.status >= 400 && error.status < 500 ? error.status : 500
  if (status === 500) console.error('Unhandled request error', error.name)
  const message =
    status === 500
      ? 'Internal server error'
      : status === 413
        ? 'Request too large'
        : 'Invalid request'
  res.status(status).json({ success: false, error: { message } })
}
