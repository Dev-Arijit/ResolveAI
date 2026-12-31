import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Mail, LockKeyhole } from 'lucide-react'
import { useAuth } from '../context/Auth'
import { api } from '../services/api'
import { Field, Identity, Form, Password } from '../components/Forms'
import layers from '../assets/layers.svg'

export default function SignIn({ register = false }) {
  const navigate = useNavigate()
  const { state } = useLocation()
  const { setUser } = useAuth()
  async function submit(fields) {
    if (register) {
      await api.post('/auth/register', fields)
      navigate('/login', {
        replace: true,
        state: { notice: 'Account created. Sign in to continue.' },
      })
    } else {
      const res = await api.post('/auth/login', fields)
      setUser(res.data.data.user)
    }
  }
  return (
    <div className="authScreen">
      <aside>
        <div className="brand">
          <img src="/mark.svg" width="34" alt="" />
          ResolveAI
        </div>
        <div className="brandCopy">
          <img alt="" src={layers} />
          <h2>
            Intelligent enterprise
            <br />
            support.
          </h2>
          <p>One workspace for employees, support agents and administrators.</p>
        </div>
      </aside>
      <main>
        <div className="brand">
          <img src="/mark.svg" width="30" alt="" />
          ResolveAI
        </div>
        <h1>{register ? 'Create your account' : 'Welcome back'}</h1>
        <p>
          {register
            ? 'Register as an employee with your work email.'
            : 'Sign in to your ResolveAI workspace.'}
        </p>
        {!register && state?.notice && (
          <p className="notice" role="status">
            {state.notice}
          </p>
        )}
        <Form
          key={String(register)}
          onSave={submit}
          submit={register ? 'Create account' : 'Sign in'}
          icon={ArrowRight}
        >
          {register ? (
            <>
              <Identity />
              <Password />
              <Field
                label="Confirm password"
                type="password"
                name="confirm"
                autoComplete="new-password"
              />
            </>
          ) : (
            <>
              <Field
                label="Work email"
                name="email"
                type="email"
                autoComplete="username"
                maxLength={254}
                icon={Mail}
                placeholder="you@company.com"
              />
              <Field
                label="Password"
                name="password"
                type="password"
                autoComplete="current-password"
                icon={LockKeyhole}
                placeholder="Enter your password"
                maxLength={128}
              />
            </>
          )}
        </Form>
        <div className="switch">
          {register ? 'Already have an account?' : 'New to ResolveAI?'}{' '}
          <Link to={register ? '/login' : '/register'}>
            {register ? 'Sign in' : 'Create an account'}
          </Link>
        </div>
      </main>
    </div>
  )
}
