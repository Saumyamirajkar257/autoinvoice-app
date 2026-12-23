function sanitizeInput(req, res, next) {
  function validate(value, depth) {
    if (depth > 15) throw Error()
    if (value && typeof value === 'object') {
      for (const k of Object.keys(value)) {
        if (['constructor', 'prototype', '__proto__'].includes(k)) throw Error()
        validate(value[k], depth + 1)
      }
    }
  }
  try {
    validate(req.body, 0)
  } catch {
    return res.status(400).json({ error: 'Invalid JSON structure' })
  }
  next()
}
module.exports = { sanitizeInput }
