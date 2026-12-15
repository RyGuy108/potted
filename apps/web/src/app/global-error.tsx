"use client";

/** Last resort when even the site's frame fails. Plain HTML, since the styles may not have loaded. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ background: "#17120e", color: "#ece5da", fontFamily: "system-ui, sans-serif", textAlign: "center", padding: "15vh 20px" }}>
        <h1 style={{ fontSize: "2rem", margin: "0 0 12px" }}>Potted is having trouble</h1>
        <p style={{ color: "#a69c8f" }}>Your pledges and balances are safe. Try again in a moment.</p>
        {error.digest && <p style={{ color: "#8c8276", fontSize: 13 }}>Error code {error.digest}</p>}
        <p style={{ marginTop: 24 }}>
          <button type="button" onClick={() => reset()} style={{ padding: "10px 18px", borderRadius: 6, border: 0, background: "#8fc488", color: "#17120e", fontWeight: 600, cursor: "pointer" }}>
            Try again
          </button>
        </p>
      </body>
    </html>
  );
}
