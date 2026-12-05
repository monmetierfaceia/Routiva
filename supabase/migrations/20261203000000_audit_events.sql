-- Routiva Audit : collecte des signaux anonymes opt-in (--share-anonymous-stats).
-- Ne contient AUCUNE donnée de session : uniquement des tranches et des booléens.
-- À appliquer sur le projet Supabase gratuit quand le point de collecte sera ouvert.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
end $$;

create table if not exists public.audit_events (
  id bigint generated always as identity primary key,
  received_at timestamptz not null default now(),
  schema smallint not null,
  event text not null check (event in ('audit_completed')),
  install_id uuid not null,
  version text not null,
  os text,
  sources text[] not null default '{}',
  billing_modes text[] not null default '{}',
  calls_bucket text not null,
  sessions_bucket text,
  api_value_bucket_usd text,
  saving_pct_bucket text,
  diagnostics text[] not null default '{}',
  config_written boolean not null default false,
  compare_run boolean not null default false,
  reco_applied boolean not null default false,
  days_since_config_bucket text,
  second_opinion_recommended boolean not null default false,
  second_opinion_profiles text[] not null default '{}',
  second_opinion_params_source text,
  review_tool_detected boolean not null default false,
  verification_rule text check (verification_rule in ('too-few', 'add-verification', 'conditional-review')),  -- conseil « une IA + vérification »
  so_applied boolean not null default false,
  loops_trend text check (loops_trend in ('baisse', 'stable', 'hausse')),
  errors_trend text check (errors_trend in ('baisse', 'stable', 'hausse')),
  council_waitlist_shown boolean not null default false,
  report_delivered boolean not null default false,
  meets_min_calls boolean not null default false,
  internal boolean not null default false
);

-- Le CLI n'a qu'un droit : insérer. Personne ne peut lire avec la clé publique.
alter table public.audit_events enable row level security;
revoke all on public.audit_events from anon, authenticated;
grant insert on public.audit_events to anon;

drop policy if exists "insertion anonyme" on public.audit_events;
create policy "insertion anonyme" on public.audit_events
  for insert to anon
  with check (
    event = 'audit_completed'
    and schema = 1
    and char_length(version) <= 20
    and coalesce(array_length(diagnostics, 1), 0) <= 20
    and coalesce(array_length(second_opinion_profiles, 1), 0) <= 10
  );

-- Utilisation qualifiée (objectif 1 000) : audit externe abouti sur des journaux réels
-- (>= 20 appels de modèle), rapport délivré. Au plus une par installation et par jour,
-- pour qu'une relance en boucle ne gonfle pas le compteur. Les usages internes sont exclus.
create or replace view public.qualified_usages
with (security_invoker = true) as
select
  install_id,
  (received_at at time zone 'Europe/Paris')::date as jour,
  min(received_at) as premier_signal,
  bool_or(config_written) as config_generee,
  bool_or(compare_run) as mesure_avant_apres,
  bool_or(reco_applied) as reco_appliquee,
  bool_or(second_opinion_recommended) as seconde_opinion_recommandee,
  bool_or(council_waitlist_shown) as liste_council_affichee
from public.audit_events
where internal = false
  and report_delivered = true
  and meets_min_calls = true
group by install_id, (received_at at time zone 'Europe/Paris')::date;

create or replace view public.kpi_audit
with (security_invoker = true) as
select
  (select count(*) from public.qualified_usages) as utilisations_qualifiees,
  (select count(distinct install_id) from public.qualified_usages) as installations_qualifiees,
  (select count(*) from (select install_id from public.qualified_usages group by install_id having count(*) > 1) r) as installations_revenues,
  (select count(*) from public.qualified_usages where config_generee) as configs_generees,
  (select count(*) from public.qualified_usages where mesure_avant_apres) as mesures_avant_apres,
  (select count(*) from public.audit_events where internal) as signaux_internes_exclus,
  -- Test de demande Council : à rapprocher des clics comptés par la page de liste d'attente.
  (select count(distinct install_id) from public.qualified_usages where seconde_opinion_recommandee) as installations_seconde_opinion,
  (select count(distinct install_id) from public.qualified_usages where liste_council_affichee) as installations_lien_council_affiche;

-- Critère d'arrêt (étude de positionnement du 03/12/2026) : sur les 100 premières
-- installations qualifiées, au moins 20 % appliquent une recommandation et au moins
-- 25 % reviennent à J+7 ou plus. Mesure opt-in : elle ne voit que ceux qui partagent.
create or replace view public.critere_arret
with (security_invoker = true) as
with premieres as (
  select install_id, min(jour) as premier_jour
  from public.qualified_usages
  group by install_id
  order by min(premier_signal)
  limit 100
),
suivi as (
  select
    p.install_id,
    bool_or(q.reco_appliquee) as a_applique,
    bool_or(q.jour >= p.premier_jour + 7) as revenu_j7
  from premieres p
  join public.qualified_usages q using (install_id)
  group by p.install_id
)
select
  count(*) as installations_suivies,
  round(100.0 * count(*) filter (where a_applique) / nullif(count(*), 0), 1) as pct_reco_appliquee,
  round(100.0 * count(*) filter (where revenu_j7) / nullif(count(*), 0), 1) as pct_retour_j7,
  (count(*) >= 100
    and count(*) filter (where a_applique) >= 0.20 * count(*)
    and count(*) filter (where revenu_j7) >= 0.25 * count(*)) as critere_atteint
from suivi;

-- Les vues ne sont lisibles qu'avec la clé de service (équipe), jamais avec la clé publique.
revoke all on public.qualified_usages, public.kpi_audit, public.critere_arret from anon, authenticated;

-- Validation de l'angle « seconde opinion » sur des sessions réelles (opt-in) : parmi les mesures
-- avant/après significatives, sens de la variation des boucles et des erreurs selon que la revue
-- a été adoptée ou non. Corrélation observée, pas causalité.
create or replace view public.validation_seconde_opinion
with (security_invoker = true) as
select
  so_applied as revue_adoptee,
  count(*) as mesures,
  count(*) filter (where loops_trend = 'baisse') as boucles_en_baisse,
  count(*) filter (where loops_trend = 'hausse') as boucles_en_hausse,
  count(*) filter (where errors_trend = 'baisse') as erreurs_en_baisse,
  count(*) filter (where errors_trend = 'hausse') as erreurs_en_hausse
from public.audit_events
where internal = false and compare_run and loops_trend is not null
group by so_applied;

revoke all on public.validation_seconde_opinion from anon, authenticated;
