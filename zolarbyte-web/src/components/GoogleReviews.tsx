import { GOOGLE_REVIEWS as R } from "@/lib/reviews";

const STAR = "M10 1.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.5 7.7l5.9-.9z";

/** Fünf Sterne, anteilig gefüllt (z. B. 4,5) */
function Stars({ value, label }: { value: number; label?: string }) {
  return (
    <span className="stars" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <svg key={i} viewBox="0 0 20 20" focusable="false">
            <path d={STAR} className="stars__bg" />
            <path d={STAR} className="stars__fg" style={{ clipPath: `inset(0 ${100 - fill * 100}% 0 0)` }} />
          </svg>
        );
      })}
    </span>
  );
}

const de = (n: number) => n.toLocaleString("de-DE", { minimumFractionDigits: 1 });

/** Google-Bewertungen: Gesamtnote, Auswahl im Wortlaut, Link zu allen */
export function GoogleReviews() {
  return (
    <section id="bewertungen" className="reviews" aria-labelledby="reviews-title">
      <div className="container reviews__inner">
        <div className="reviews__score">
          <h2 id="reviews-title" className="reviews__title">
            Bewertungen auf Google
          </h2>
          <p className="reviews__big">
            <span>{de(R.rating)}</span>
            <Stars value={R.rating} label={`${de(R.rating)} von 5 Sternen`} />
          </p>
          <p className="reviews__count">
            aus {R.count} Bewertungen · Stand {R.stand}
          </p>
          <a href={R.url} target="_blank" rel="noopener" className="text-link">
            Alle Bewertungen auf Google
            <span className="visually-hidden"> (öffnet Google Maps)</span>
          </a>
          <p className="reviews__note">
            Auswahl von Google übernommen, Texte im Wortlaut. Google prüft nicht, ob Rezensenten Kunden sind; wir haben
            die Echtheit ebenfalls nicht geprüft.
          </p>
        </div>

        <ul className="reviews__list">
          {R.items.map((r) => (
            <li key={r.author} className="review">
              <blockquote>
                <p>{r.text}</p>
              </blockquote>
              <p className="review__meta">
                <Stars value={r.stars} label={`${r.stars} von 5 Sternen`} />
                <span className="review__who">{r.author}</span>
                <span className="review__when">{r.when}</span>
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
