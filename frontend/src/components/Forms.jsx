import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { message } from '../services/api'

export function Field({ label, name, type = 'text', icon: Icon, hint, ...props }) {
  const [visible, setVisible] = useState(false)
  const password = type === 'password'
  const Toggle = visible ? EyeOff : Eye
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <div className="relative">
        {Icon && <Icon className="fieldIcon" size={17} />}
        <input
          id={name}
          name={name}
          type={visible ? 'text' : type}
          required
          className={(Icon ? 'withIcon ' : '') + (password ? 'secret' : '')}
          aria-describedby={hint ? name + '-hint' : undefined}
          {...props}
        />
        {password && (
          <button
            type="button"
            aria-label={(visible ? 'Hide ' : 'Show ') + label.toLowerCase()}
            className="reveal"
            onClick={() => setVisible(!visible)}
          >
            <Toggle size={18} />
          </button>
        )}
      </div>
      {hint && <small id={name + '-hint'}>{hint}</small>}
    </div>
  )
}
export function Password({ label = 'Password' }) {
  return (
    <Field
      label={label}
      name="password"
      type="password"
      autoComplete="new-password"
      minLength={12}
      maxLength={128}
      hint="Use 12 to 128 characters."
    />
  )
}
export function Identity({ user }) {
  return (
    <>
      <Field
        label="Full name"
        name="fullName"
        minLength={2}
        maxLength={90}
        autoComplete="name"
        defaultValue={user?.fullName}
      />
      {!user && (
        <Field
          label="Work email"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          placeholder="you@company.com"
        />
      )}
      <Field
        label="Department (optional)"
        name="department"
        required={false}
        defaultValue={user?.department}
        autoComplete="organization"
        maxLength={80}
      />
    </>
  )
}
export function Form({ onSave, submit, children, success, icon: Icon }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  async function send(event) {
    event.preventDefault()
    if (busy) return
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setDone(false)
    setError('')
    try {
      if ('confirm' in fields) {
        if (fields.confirm !== fields.password) {
          setError('Passwords do not match.')
          return
        }
        delete fields.confirm
      }
      await onSave(fields)
      setDone(true)
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="stack" onSubmit={send} onChange={() => setDone(false)}>
      <fieldset className="stack" disabled={busy}>
        {children}
      </fieldset>
      {error && (
        <p role="alert" className="alert rounded-control">
          {error}
        </p>
      )}
      {done && success && (
        <p role="status" className="notice">
          {success}
        </p>
      )}
      <button disabled={busy} className="btn primary" type="submit">
        {busy ? 'Please wait…' : submit}
        {Icon && <Icon size={17} />}
      </button>
    </form>
  )
}
export function Avatar({ user }) {
  return (
    <span aria-hidden className={'avatar ' + (user.avatar || 'blue')}>
      {user.fullName
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => word[0])
        .join('')
        .toUpperCase()}
    </span>
  )
}
