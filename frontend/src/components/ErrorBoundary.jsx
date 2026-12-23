import React from 'react'
export default class ErrorBoundary extends React.Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <main role="alert">
        <h1>Unable to open this view</h1>
        <p>Reload the page to retry. Check the latest saved version before submitting again.</p>
        <button onClick={() => location.reload()}>Reload</button> <a href="/dashboard">Dashboard</a>
      </main>
    ) : (
      this.props.children
    )
  }
}
