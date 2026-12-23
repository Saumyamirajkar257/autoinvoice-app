import React from 'react'
import { Link } from 'react-router-dom'
import { useDesk } from './ui'
export default function Mail() {
  const { data } = useDesk()
  return (
    <section className="block stack">
      <small>Signed in as</small>
      <h3>{data.user.email}</h3>
      <Link to="/profile">Business, tax and numbering</Link>
      <Link to="/templates">Brand and invoice templates</Link>
      <Link to="/recurring">Recurring schedules</Link>
      <p>
        Share invoices with clients using <strong>Download PDF</strong> or a{' '}
        <strong>private customer link</strong>. Draft suggestions use local text rules; you review
        every change.
      </p>
    </section>
  )
}
