import { Link, useNavigate } from 'react-router-dom'
import { api } from '../services/api'
import { useAuth } from '../context/Auth'
import { Form, Field, Identity, Password, Avatar } from '../components/Forms'

export function Profile() {
  const { user, setUser } = useAuth()
  async function save(fields) {
    const res = await api.patch('/auth/profile', fields)
    setUser(res.data.data.user)
  }
  return (
    <section className="card account">
      <h1>Your profile</h1>
      <div className="flex gap-3 items-center">
        <Avatar user={user} />
        <div className="min-w-0 break-all">
          <strong>{user.email}</strong>
          <p>{user.role}</p>
        </div>
      </div>
      <Form onSave={save} submit="Save changes" success="Profile updated.">
        <Identity user={user} />
        <fieldset>
          <legend>Avatar color</legend>
          <div className="flex gap-4 mt-2 flex-wrap">
            {['blue', 'teal', 'violet'].map((color) => (
              <label key={color} className="flex gap-2 items-center capitalize">
                <input
                  type="radio"
                  name="avatar"
                  value={color}
                  defaultChecked={(user.avatar || 'blue') === color}
                />
                {color}
              </label>
            ))}
          </div>
        </fieldset>
      </Form>
      <Link className="btn" to="/password">
        Change password
      </Link>
    </section>
  )
}
export function ChangePassword() {
  const { setUser } = useAuth()
  const navigate = useNavigate()
  async function change(fields) {
    await api.patch('/auth/password', fields)
    navigate('/login', {
      replace: true,
      state: { notice: 'Password changed. Sign in with your new password.' },
    })
    setUser(null)
  }
  return (
    <section className="card account">
      <h1>Change password</h1>
      <p>Changing your password signs you out on all devices.</p>
      <Form onSave={change} submit="Change password">
        <Field
          label="Current password"
          type="password"
          name="currentPassword"
          autoComplete="current-password"
          maxLength={128}
        />
        <Password label="New password" />
        <Field
          label="Confirm new password"
          type="password"
          name="confirm"
          autoComplete="new-password"
        />
      </Form>
      <Link className="btn" to="/profile">
        Cancel
      </Link>
    </section>
  )
}
