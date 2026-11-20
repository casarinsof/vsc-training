"use client";

export default function SectionError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="content">
      <section className="panel empty-state" role="alert">
        <h2>Qualcosa non ha funzionato</h2>
        <p>Non siamo riusciti a caricare questa pagina. Riprova tra qualche istante.</p>
        <button className="secondary-button" onClick={reset}>Riprova</button>
      </section>
    </div>
  );
}
