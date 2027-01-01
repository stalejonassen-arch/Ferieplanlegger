-- Nye prosjekter og kunder som opprettes i appen, havner i brukerens egen bedrift.
-- Uten dette fikk de bedrift 1 (standardverdien), og alle andre bedrifter ble avvist av tilgangsreglene:
-- de kunne ikke opprette prosjekter eller kunder for hånd. Synk fra Visma og Tripletex setter bedriften selv
-- (ingen innlogget bruker), og røres ikke av vakten.
drop trigger if exists prosjekter_bedrift on public.prosjekter;
create trigger prosjekter_bedrift before insert on public.prosjekter for each row execute function public.bedrift_vakt();
drop trigger if exists kunder_bedrift on public.kunder;
create trigger kunder_bedrift before insert on public.kunder for each row execute function public.bedrift_vakt();
