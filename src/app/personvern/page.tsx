import { Icon } from "@/components/icon";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Personvern – Matplan" };

/** Kontaktadresse for personvern. Settes i Vercel med NEXT_PUBLIC_PRIVACY_EMAIL. */
const CONTACT = process.env.NEXT_PUBLIC_PRIVACY_EMAIL;
const UPDATED = "20. desember 2026";

export default function PrivacyPage() {
  return (
    <main className="pt-safe pb-safe mx-auto w-full max-w-2xl px-5 py-8 text-stone-800">
      <Link href="/" className="text-sm text-brand-700">
        <Icon name="left" size={20} /> Til Matplan
      </Link>
      <h1 className="mt-4 text-[2.125rem] leading-[1.2] font-bold tracking-[-0.022em]">Personvernerklæring for Matplan</h1>
      <p className="mt-1 text-sm text-stone-500">Sist oppdatert {UPDATED}</p>

      <div className="mt-6 space-y-6 leading-relaxed [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1">
        <section>
          <h2>Hvem er ansvarlig</h2>
          <p>
            Matplan lages og driftes av Devsmia (enkeltpersonforetak), som er behandlingsansvarlig for opplysningene i
            appen.{" "}
            {CONTACT ? (
              <>
                Spørsmål om personvern sender du til <a className="text-brand-700 underline" href={`mailto:${CONTACT}`}>{CONTACT}</a>.
              </>
            ) : (
              <>Spørsmål om personvern kan du sende til Devsmia.</>
            )}
          </p>
        </section>

        <section>
          <h2>Hva vi lagrer, og hvorfor</h2>
          <ul>
            <li>
              <strong>Konto:</strong> e-postadressen din og PIN-en, så du kan logge inn. PIN-en lagres aldri i klartekst.
            </li>
            <li>
              <strong>Familien:</strong> navn på familien og medlemmene, roller, og det dere selv skriver inn om allergier,
              diett, hva dere liker og ikke liker. Det brukes til å planlegge middager og foreslå retter som passer.
            </li>
            <li>
              <strong>Middager og handleliste:</strong> menyen, retter, ingredienser, handlelisten, stjerner, favoritter,
              basisvarer, faste merker og dagskommentarer.
            </li>
            <li>
              <strong>Tilkoblinger:</strong> når du kobler Matplan til din egen AI-assistent (MCP) eller til Oda, lagrer vi
              tilgangen som trengs for å utføre det du ber om.
            </li>
          </ul>
          <p className="mt-2">
            Allergier og dietter kan være helseopplysninger. De lagres bare fordi dere selv skriver dem inn, og brukes bare
            til å unngå mat som ikke passer. Du kan endre eller slette dem når som helst under Familie.
          </p>
          <p className="mt-2">
            Varer som legges i produktregisteret (navn, merke, EAN) er felles for alle som bruker Matplan, men de sier ikke
            hvem som har lagt dem i handlelisten sin.
          </p>
        </section>

        <section>
          <h2>Grunnlaget for behandlingen</h2>
          <p>
            Vi behandler opplysningene for å levere tjenesten du har bedt om (avtale). Allergier og dietter behandles fordi
            dere selv har valgt å registrere dem (samtykke), og du kan trekke det tilbake ved å slette dem.
          </p>
        </section>

        <section>
          <h2>Hvor opplysningene lagres</h2>
          <ul>
            <li>
              <strong>Supabase</strong> (database og innlogging) med servere i Stockholm, Sverige.
            </li>
            <li>
              <strong>Vercel</strong> drifter selve appen. Forespørsler kan gå via servere utenfor EU/EØS, og da gjelder EUs
              standard personvernbestemmelser.
            </li>
            <li>
              <strong>Resend</strong> sender e-poster med innloggingskoder og invitasjoner.
            </li>
          </ul>
        </section>

        <section>
          <h2>Hvem vi deler med</h2>
          <ul>
            <li>
              <strong>Familien din:</strong> medlemmene i samme familie ser menyen, handlelisten og hverandres preferanser.
            </li>
            <li>
              <strong>Oda:</strong> når du trykker «Send til Oda», sender vi varenavnene og antallet fra handlelisten til Oda
              for å finne varene og legge dem i handlekurven din. Du logger inn hos Oda selv, og vi får aldri passordet ditt.
              Tilgangen fra Oda lagres kryptert på serveren og slettes med en gang du kobler fra. Vi lagrer ikke Odas
              varekatalog eller priser. Matplan fungerer med Oda, men er ikke laget av Oda, og Oda svarer ikke for appen.
            </li>
            <li>
              <strong>Kassalapp:</strong> når du søker etter varer, sendes søkeordet til Kassalapp for å finne varer og
              dagens priser. Ingen opplysninger om deg sendes med.
            </li>
            <li>
              <strong>Oppskriftssider:</strong> når du limer inn en oppskriftslenke, henter vi siden for å lese ingrediensene.
            </li>
            <li>
              <strong>Din egen AI-assistent:</strong> kobler du til for eksempel Claude, kan assistenten lese og endre
              familiens meny og handleliste på vegne av deg. Da gjelder også personvernvilkårene til den du kobler til.
            </li>
          </ul>
          <p className="mt-2">Vi selger aldri opplysninger, og vi bruker dem ikke til reklame.</p>
        </section>

        <section>
          <h2>Hvor lenge</h2>
          <p>
            Opplysningene lagres så lenge du har en konto. Kobler du fra Oda eller en AI-assistent, slettes tilgangen med en
            gang. Ber du om å få slettet kontoen, sletter vi opplysningene dine innen 30 dager.
          </p>
        </section>

        <section>
          <h2>Dine rettigheter</h2>
          <p>
            Du kan be om innsyn i, retting av og sletting av opplysningene dine, og om å få dem utlevert. Mye kan du gjøre selv
            under Familie. For resten tar du kontakt med Devsmia
            {CONTACT ? (
              <>
                {" "}på <a className="text-brand-700 underline" href={`mailto:${CONTACT}`}>{CONTACT}</a>
              </>
            ) : null}
            . Mener du at vi behandler opplysningene feil, kan du klage til{" "}
            <a className="text-brand-700 underline" href="https://www.datatilsynet.no" target="_blank" rel="noreferrer">
              Datatilsynet
            </a>
            .
          </p>
        </section>

        <section>
          <h2>Informasjonskapsler</h2>
          <p>
            Matplan bruker bare kapsler som trengs for at du skal være logget inn, og for å koble til Oda trygt. Vi bruker
            ikke sporing eller analyseverktøy fra tredjeparter.
          </p>
        </section>
      </div>
    </main>
  );
}
