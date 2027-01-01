export function SoonCanvas({ tool }: { tool: string }) {
  return (
    <div className="cw-video cw-video-soon">
      <section className="cw-video-card">
        <span className="cw-video-tag">Coming soon</span>
        <h2 className="cw-video-title">{tool.replace(/-/g, " ")}</h2>
        <p className="cw-video-note">Choose an available video tool to keep working with this character.</p>
      </section>
    </div>
  );
}
