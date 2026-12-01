const capabilities = [
  ["Network visibility", "A unified operational view of infrastructure and service health."],
  ["Incident response", "Coordinate outages, ownership, escalation, and restoration."],
  ["Field operations", "Connect dispatch, technicians, work orders, and service commitments."],
  ["Service assurance", "Measure SLA performance and identify reliability trends."]
];

export default function App() {
  return (
    <main className="shell">
      <nav className="topbar"><a className="brand" href="/">TELCOPULSE</a><span>NETWORK OPERATIONS PLATFORM</span></nav>
      <section className="hero">
        <p className="eyebrow">ENTERPRISE SERVICE ASSURANCE</p>
        <h1>Operational clarity for <em>always-on</em> networks.</h1>
        <p className="intro">A unified workspace for network assets, service incidents, field operations, and reliability performance.</p>
        <div className="status"><i /> Platform foundation initialized <span>·</span> M1</div>
      </section>
      <section className="grid">
        {capabilities.map(([title, description], index) => <article className="tile" key={title}>
          <small>0{index + 1}</small><h2>{title}</h2><p>{description}</p>
        </article>)}
      </section>
      <footer>TelcoPulse · Enterprise telecom operations</footer>
    </main>
  );
}
