import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
export default function Preview({ item: { title, icon: Icon, tone = 'blue', detail } }) {
  return (
    <section className="card preview">
      <div className="flex items-center gap-4">
        <span className={'tile ' + tone}>
          <Icon />
        </span>
        <span className="tag">Coming soon</span>
      </div>
      <h1>{title}</h1>
      <p>{detail}</p>
      <Link className="btn" to="/">
        <ArrowLeft size={16} />
        Back to overview
      </Link>
    </section>
  )
}
