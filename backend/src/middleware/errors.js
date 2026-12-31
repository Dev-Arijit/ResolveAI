import { ZodError } from 'zod'
export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export function notFound(_req, res) {
  res.status(404).json({ success: false, error: { message: 'Route not found' } })
}
export function handleError(error, _req, res, next) {
  if (res.headersSent) return next(error)
  let status = 500,
    message = 'Internal server error'
  if (error instanceof HttpError) {
    status = error.status
    message = error.message
  } else if (error instanceof ZodError) {
    status = 400
    const issue = error.issues[0]
    message =
      issue.code === 'custom' || issue.code === 'too_small' || issue.code === 'invalid_format'
        ? issue.message
        : 'Check your input and remove unexpected fields.'
  } else if (error.code === 11000) {
    status = 409
    message = 'An account with that email already exists.'
  } else if (error.status === 413) {
    status = 413
    message = 'Request too large'
  } else if (error.status === 400) {
    status = 400
    message = 'Invalid request'
  } else console.error('Unhandled request error')
  res.status(status).json({ success: false, error: { message } })
}
