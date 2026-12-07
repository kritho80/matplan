import { NextResponse, type NextRequest } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { createSupabaseServer } from "@/lib/supabase/server";
import { seal } from "@/lib/server/secret-box";

/**
 * Lagrer (eller fjerner) husstandens egen Anthropic-nøkkel. Nøkkelen sjekkes mot API-et,
 * krypteres her på serveren og sendes aldri tilbake til nettleseren.
 * Bare familieadmin kan lagre (RLS på family_ai_settings).
 */
export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json({ error: "Ikke innlogget" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as {
    familyId?: string;
    apiKey?: string | null;
  } | null;
  const familyId = body?.familyId;
  if (!familyId)
    return NextResponse.json({ error: "Mangler familie" }, { status: 400 });

  const { data: admin } = await supabase.rpc("is_family_admin", {
    fid: familyId,
  });
  if (!admin)
    return NextResponse.json(
      { error: "Bare familieadmin kan endre nøkkelen" },
      { status: 403 },
    );

  const apiKey = body?.apiKey?.trim().replace(/^["']|["']$/g, "");
  if (!apiKey) {
    const { error } = await supabase
      .from("family_ai_settings")
      .delete()
      .eq("family_id", familyId);
    if (error)
      return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, hint: null });
  }

  // Sjekk at nøkkelen virker før vi lagrer den
  try {
    await new Anthropic({ apiKey }).models.retrieve("claude-opus-5-5");
  } catch (e) {
    if (
      e instanceof Anthropic.AuthenticationError ||
      e instanceof Anthropic.PermissionDeniedError
    )
      return NextResponse.json(
        { error: "Nøkkelen ble ikke godtatt av Anthropic." },
        { status: 400 },
      );
    if (e instanceof Anthropic.APIError)
      return NextResponse.json(
        { error: `Anthropic svarte ${e.status}. Prøv igjen.` },
        { status: 502 },
      );
    return NextResponse.json(
      { error: "Fikk ikke kontakt med Anthropic." },
      { status: 502 },
    );
  }

  let sealed: string;
  try {
    sealed = seal(apiKey);
  } catch {
    return NextResponse.json(
      { error: "Serveren mangler oppsett for å lagre nøkler (AI_KEY_SECRET)." },
      { status: 500 },
    );
  }
  const { data: member } = await supabase
    .from("family_members")
    .select("id")
    .eq("family_id", familyId)
    .eq("user_id", user.id)
    .single();
  const hint = apiKey.slice(-4);
  const { error } = await supabase.from("family_ai_settings").upsert(
    {
      family_id: familyId,
      provider: "anthropic",
      key_ciphertext: sealed,
      key_hint: hint,
      updated_by: member?.id ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "family_id" },
  );
  if (error)
    return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, hint });
}
