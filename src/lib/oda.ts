/** Typer for «Send til Oda» (deles av klient og server). */
export type OdaSendLine = { id: string; name: string; query: string; quantity: number };

export type OdaSendResult = {
  /** Handlekurven på oda.com */
  url: string;
  added: { id: string; name: string; quantity: number; oda: string; brand: string | null; price: string | null; thumbnail: string | null }[];
  missing: { id: string; name: string }[];
};
