import type { AthleteInviteItem } from "@/components/AthletesInvitePanel";
import { AthleteDetail } from "@/components/AthleteDetail";
import { MessagesView } from "@/components/MessagesView";
import { unreadCount } from "@/lib/messages-repository";
import { AgendaView } from "@/components/AgendaView";
import { AthletesRoster } from "@/components/AthletesRoster";
import { DashboardView } from "@/components/DashboardView";
import { loadDashboard, type DashboardData } from "@/lib/dashboard-repository";
import {
  loadAssignmentOptions,
  loadAthleteDetail,
  loadProgramAthletes,
  loadRoster,
  type AthleteDetailData
} from "@/lib/athlete-repository";
import { uuidRe } from "@/lib/api-guard";
import { todayInRome, type AthleteOption, type ProgramOption, type RosterAthlete } from "@/lib/athlete-types";
import { CoachShell } from "@/components/CoachShell";
import { CoachProfileSettings } from "@/components/CoachProfileSettings";
import { ProgramEditor } from "@/components/ProgramEditor";
import { getServerSupabaseClient, hasSupabaseAuthConfig } from "@/lib/supabase-auth-server";
import type { Metadata } from "next";
import { requireCoach } from "@/lib/require-coach";
import { loadProgramsForEditor } from "@/lib/program-repository";
import { Dumbbell, Plus } from "lucide-react";
import { redirect } from "next/navigation";
import Link from "next/link";

const sectionData: Record<string, { title: string; description: string }> = {
  atleti: { title: "Atleti", description: "Gestisci profili, obiettivi e andamento dei tuoi atleti." },
  programmi: { title: "Programmi", description: "Crea, duplica e assegna i tuoi programmi di allenamento." },
  esercizi: { title: "Libreria esercizi", description: "Organizza esercizi, video e indicazioni tecniche." },
  calendario: { title: "Calendario", description: "Pianifica allenamenti, check-in e appuntamenti." },
  messaggi: { title: "Messaggi", description: "Resta in contatto con gli atleti e rispondi ai feedback." },
  impostazioni: { title: "Impostazioni", description: "Personalizza account, team e preferenze di VSC Training." }
};

function GenericSection({ section }: { section: string }) {
  const content = sectionData[section] ?? sectionData.atleti;
  return (
    <>
      <header className="page-header"><div><p className="eyebrow">VSC TRAINING</p><h1>{content.title}</h1><p>{content.description}</p></div><button className="primary-button"><Plus size={18} /> Nuovo elemento</button></header>
      <section className="panel empty-state"><Dumbbell size={42} /><h2>Area {content.title.toLowerCase()}</h2><p>La struttura è pronta per collegare i dati Supabase. Nell’MVP puoi già esplorare il flusso e il design.</p><button className="secondary-button">Configura sezione</button></section>
    </>
  );
}

// Titolo della scheda del browser: con più atleti aperti in schede diverse si riconoscono dal nome.
export async function generateMetadata({ params }: { params: Promise<{ section?: string[] }> }): Promise<Metadata> {
  const [route, athleteId] = (await params).section ?? [];
  if (route !== "atleti" || !athleteId || !uuidRe.test(athleteId)) return {};
  try {
    const supabase = await getServerSupabaseClient();
    if (!supabase) return {};
    const { data } = await supabase.from("profiles").select("full_name").eq("id", athleteId).maybeSingle();
    const name = (data as { full_name?: string | null } | null)?.full_name?.trim();
    return name ? { title: `${name} | VSC Training` } : {};
  } catch {
    return {};
  }
}

export default async function Page({
  params,
  searchParams
}: {
  params: Promise<{ section?: string[] }>;
  searchParams: Promise<{ data?: string; atleta?: string }>;
}) {
  const segments = (await params).section ?? [];
  const query = await searchParams;
  const initialDate = query.data;
  const route = segments[0] ?? "dashboard";
  const athleteId = route === "atleti" ? segments[1] : undefined;
  let roster: RosterAthlete[] = [];
  let rosterError = false;
  let detail: AthleteDetailData | null = null;
  let detailError = false;
  let dashboard: DashboardData | null = null;
  let unreadMessages = 0;
  let assignOptions: { programs: ProgramOption[]; athletes: AthleteOption[] } | undefined;
  let initialPrograms = undefined;
  let programAthletes: Record<string, Array<{ id: string; name: string }>> | undefined;
  let initialInvites: AthleteInviteItem[] = [];
  let syncEnabled = false;
  let coachName = "Francesco Coach";
  let coachEmail = "";
  let coachAvatarUrl = "";

  if (!hasSupabaseAuthConfig) {
    if (route === "programmi") {
      initialPrograms = await loadProgramsForEditor();
    }
  } else {
    const auth = await requireCoach();
    if (!auth.ok && auth.reason === "unauthenticated") {
      redirect(route === "dashboard" ? "/login" : `/login?next=/${route}`);
    }
    if (!auth.ok && auth.reason === "not_coach") {
      redirect("/login?error=not_coach");
    }
    if (!auth.ok) {
      if (route === "programmi") {
        initialPrograms = await loadProgramsForEditor();
      }
    } else {
      const { supabase, user } = auth;
      coachEmail = user.email ?? "";
      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name,avatar_url")
        .eq("id", user.id)
        .maybeSingle<{ full_name: string; avatar_url: string | null }>();
      if (profile?.full_name) coachName = profile.full_name;
      if (profile?.avatar_url) coachAvatarUrl = profile.avatar_url;

      if (route === "dashboard") {
        try {
          dashboard = await loadDashboard(supabase, user.id, todayInRome());
          unreadMessages = await unreadCount(supabase).catch(() => 0);
        } catch (error) {
          console.error("[dashboard] load failed:", error);
        }
      }

      if (route === "atleti" && athleteId) {
        if (uuidRe.test(athleteId)) {
          try {
            detail = await loadAthleteDetail(supabase, user.id, athleteId);
          } catch (error) {
            console.error("[athlete detail] load failed:", error);
            detailError = true;
          }
        }
      } else if (route === "atleti") {
        try {
          roster = await loadRoster(supabase, user.id);
        } catch (error) {
          console.error("[roster] load failed:", error);
          rosterError = true;
        }
        const { data: invites } = await supabase
          .from("athlete_invites")
          .select("id,athlete_email,athlete_name,status,created_at")
          .eq("coach_id", user.id)
          .order("created_at", { ascending: false })
          .limit(20)
          .returns<AthleteInviteItem[]>();
        initialInvites = invites ?? [];
      }

      if (route === "programmi") {
        initialPrograms = await loadProgramsForEditor({ supabase, coachId: user.id });
        syncEnabled = true;
        try {
          assignOptions = await loadAssignmentOptions(supabase, user.id);
          programAthletes = await loadProgramAthletes(supabase, user.id);
        } catch (error) {
          console.error("[assign options] load failed:", error);
        }
      }
    }
  }

  return (
    <CoachShell
      route={route}
      wide={route === "programmi"}
      coachName={coachName}
      coachEmail={coachEmail}
      coachAvatarUrl={coachAvatarUrl}
    >
      {route === "dashboard" && <DashboardView data={dashboard} coachName={coachName} unreadMessages={unreadMessages} />}
      {route === "messaggi" && <MessagesView initialAthleteId={uuidRe.test(query.atleta ?? "") ? query.atleta : undefined} />}
      {route === "calendario" && <AgendaView />}
      {route === "atleti" && !athleteId && (
        <AthletesRoster athletes={roster} invites={initialInvites} loadError={rosterError} />
      )}
      {route === "atleti" && athleteId && detail && <AthleteDetail athlete={detail} initialDate={/^\d{4}-\d{2}-\d{2}$/.test(initialDate ?? "") ? initialDate : undefined} />}
      {route === "atleti" && athleteId && !detail && (
        <section className="panel empty-state">
          <Dumbbell size={42} />
          <h2>{detailError ? "Non riesco a caricare l’atleta" : "Atleta non trovato"}</h2>
          <p>{detailError ? "Riprova tra qualche istante." : "Questo atleta non fa parte del tuo roster."}</p>
          <Link className="secondary-button" href="/atleti">Torna agli atleti</Link>
        </section>
      )}
      {route === "programmi" && (
        <ProgramEditor initialPrograms={initialPrograms} syncEnabled={syncEnabled} assignOptions={assignOptions} programAthletes={programAthletes} />
      )}
      {route === "impostazioni" && (
        <>
          <header className="page-header">
            <div>
              <p className="eyebrow">VSC TRAINING</p>
              <h1>Impostazioni</h1>
              <p>Gestisci profilo, preferenze e configurazione account.</p>
            </div>
          </header>
          <CoachProfileSettings
            initialFullName={coachName}
            initialEmail={coachEmail}
            initialAvatarUrl={coachAvatarUrl}
          />
        </>
      )}
      {route !== "dashboard" && route !== "messaggi" && route !== "calendario" && route !== "programmi" && route !== "impostazioni" && route !== "atleti" && (
        <GenericSection section={route} />
      )}
    </CoachShell>
  );
}